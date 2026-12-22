#include "kernels/opencl_mask_gemm.hpp"
#include "kernels/opencl_minimal.hpp"

#include <chrono>
#include <cstring>
#include <mutex>
#include <string>
#include <vector>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

constexpr const char* kMaskKernelFp32 = R"CLC(
__kernel void mask_gemm_sigmoid(
    __global const float* coeffs,
    __global const float* proto,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int hw)
{
    const int p4 = get_global_id(0) * 4;
    const int row = get_global_id(1);
    if (p4 >= hw || row >= n_obj) return;
    const __global float* c_row = coeffs + row * proto_c;
    if (p4 + 4 <= hw) {
        float4 acc = (float4)(0.0f);
        for (int k = 0; k < proto_c; ++k) {
            const float4 pv = vload4(0, proto + k * hw + p4);
            acc = fma((float4)(c_row[k]), pv, acc);
        }
        const float4 res = (float4)(1.0f) / ((float4)(1.0f) + native_exp(-acc));
        vstore4(res, 0, out_masks + row * hw + p4);
    } else {
        for (int p = p4; p < hw; ++p) {
            float acc = 0.0f;
            for (int k = 0; k < proto_c; ++k) {
                acc = fma(c_row[k], proto[k * hw + p], acc);
            }
            out_masks[row * hw + p] = 1.0f / (1.0f + native_exp(-acc));
        }
    }
}
)CLC";

constexpr const char* kMaskKernelFp16 = R"CLC(
#pragma OPENCL EXTENSION cl_khr_fp16 : enable
__kernel void mask_gemm_sigmoid(
    __global const float* coeffs,
    __global const float* proto,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int hw)
{
    const int p4 = get_global_id(0) * 4;
    const int row = get_global_id(1);
    if (p4 >= hw || row >= n_obj) return;
    const __global float* c_row = coeffs + row * proto_c;
    if (p4 + 4 <= hw) {
        half4 acc = (half4)(0.0h);
        for (int k = 0; k < proto_c; ++k) {
            const float4 pv = vload4(0, proto + k * hw + p4);
            acc = fma((half4)((half)c_row[k]), convert_half4(pv), acc);
        }
        const float4 res = (float4)(1.0f) / ((float4)(1.0f) + native_exp(-convert_float4(acc)));
        vstore4(res, 0, out_masks + row * hw + p4);
    } else {
        for (int p = p4; p < hw; ++p) {
            half acc = (half)0.0h;
            for (int k = 0; k < proto_c; ++k) {
                acc = fma((half)c_row[k], (half)proto[k * hw + p], acc);
            }
            out_masks[row * hw + p] = 1.0f / (1.0f + native_exp(-(float)acc));
        }
    }
}
)CLC";

}  // namespace

struct OpenClMaskGemm::Impl {
    const cl::OpenClApi& api = cl::load_opencl_api();
    bool ready = false;
    bool has_fp16 = false;
    std::string dev_name;
    cl::cl_device_id device = nullptr;
    cl::ScopedContext ctx;
    cl::ScopedCommandQueue queue;
    cl::ScopedProgram program;
    cl::ScopedKernel kernel;
    std::mutex mu;

    cl::ScopedMem buf_coeffs;
    std::size_t cap_coeffs = 0;
    cl::ScopedMem buf_proto;
    std::size_t cap_proto = 0;
    cl::ScopedMem buf_out;
    std::size_t cap_out = 0;

    Impl() { init(); }

    void init() {
        if (!api.available()) return;
        cl::cl_uint n_plat = 0;
        if (api.clGetPlatformIDs(0, nullptr, &n_plat) != cl::CL_SUCCESS || n_plat == 0) return;
        std::vector<cl::cl_platform_id> plats(n_plat);
        if (api.clGetPlatformIDs(n_plat, plats.data(), nullptr) != cl::CL_SUCCESS) return;

        for (auto plat : plats) {
            cl::cl_uint n_dev = 0;
            if (api.clGetDeviceIDs(plat, cl::CL_DEVICE_TYPE_GPU, 0, nullptr, &n_dev) == cl::CL_SUCCESS && n_dev > 0) {
                std::vector<cl::cl_device_id> devs(n_dev);
                if (api.clGetDeviceIDs(plat, cl::CL_DEVICE_TYPE_GPU, n_dev, devs.data(), nullptr) == cl::CL_SUCCESS) {
                    device = devs[0];
                    break;
                }
            }
        }
        if (!device) return;

        std::size_t sz = 0;
        if (api.clGetDeviceInfo(device, cl::CL_DEVICE_NAME, 0, nullptr, &sz) == cl::CL_SUCCESS && sz > 0) {
            std::string name(sz, '\0');
            if (api.clGetDeviceInfo(device, cl::CL_DEVICE_NAME, sz, name.data(), nullptr) == cl::CL_SUCCESS) {
                while (!name.empty() && name.back() == '\0') name.pop_back();
                dev_name = std::move(name);
            }
        }
        if (api.clGetDeviceInfo(device, cl::CL_DEVICE_EXTENSIONS, 0, nullptr, &sz) == cl::CL_SUCCESS && sz > 0) {
            std::string exts(sz, '\0');
            if (api.clGetDeviceInfo(device, cl::CL_DEVICE_EXTENSIONS, sz, exts.data(), nullptr) == cl::CL_SUCCESS) {
                has_fp16 = exts.find("cl_khr_fp16") != std::string::npos;
            }
        }

        cl::cl_int err = 0;
        ctx.reset(api.clCreateContext(nullptr, 1, &device, nullptr, nullptr, &err), &api);
        if (!ctx || err != cl::CL_SUCCESS) return;

        queue.reset(api.clCreateCommandQueue(ctx.get(), device, cl::CL_QUEUE_PROFILING_ENABLE, &err), &api);
        if (!queue || err != cl::CL_SUCCESS) return;

        const char* src = has_fp16 ? kMaskKernelFp16 : kMaskKernelFp32;
        std::size_t len = std::strlen(src);
        program.reset(api.clCreateProgramWithSource(ctx.get(), 1, &src, &len, &err), &api);
        if (!program || err != cl::CL_SUCCESS) return;

        err = api.clBuildProgram(program.get(), 1, &device, "-cl-fast-relaxed-math", nullptr, nullptr);
        if (err != cl::CL_SUCCESS && has_fp16) {
            // Fall back to FP32 kernel if device compiler rejects FP16 pragma.
            has_fp16 = false;
            src = kMaskKernelFp32;
            len = std::strlen(src);
            program.reset(api.clCreateProgramWithSource(ctx.get(), 1, &src, &len, &err), &api);
            if (!program || err != cl::CL_SUCCESS) return;
            err = api.clBuildProgram(program.get(), 1, &device, "-cl-fast-relaxed-math", nullptr, nullptr);
        }
        if (err != cl::CL_SUCCESS) return;

        kernel.reset(api.clCreateKernel(program.get(), "mask_gemm_sigmoid", &err), &api);
        if (!kernel || err != cl::CL_SUCCESS) return;
        ready = true;
    }

    bool ensure_buf(cl::ScopedMem& mem, std::size_t& cap, std::size_t bytes, cl::cl_mem_flags flags) {
        if (mem && cap >= bytes) return true;
        cl::cl_int err = 0;
        mem.reset(api.clCreateBuffer(ctx.get(), flags | cl::CL_MEM_ALLOC_HOST_PTR, bytes, nullptr, &err), &api);
        if (!mem || err != cl::CL_SUCCESS) {
            cap = 0;
            return false;
        }
        cap = bytes;
        return true;
    }
};

OpenClMaskGemm& OpenClMaskGemm::instance() {
    static OpenClMaskGemm inst;
    return inst;
}

OpenClMaskGemm::OpenClMaskGemm() : impl_(new Impl()) {}
OpenClMaskGemm::~OpenClMaskGemm() { delete impl_; }

bool OpenClMaskGemm::available() const { return impl_->ready; }
const std::string& OpenClMaskGemm::device_name() const { return impl_->dev_name; }
bool OpenClMaskGemm::supports_fp16() const { return impl_->has_fp16; }

bool OpenClMaskGemm::run_full(const float* coeffs, std::size_t n_obj,
                              const float* proto, int proto_c, int proto_h, int proto_w,
                              float* out_masks, MaskTimings* timings) {
    if (!impl_->ready || !coeffs || !proto || !out_masks || n_obj == 0 ||
        proto_c <= 0 || proto_h <= 0 || proto_w <= 0) {
        return false;
    }
    std::lock_guard<std::mutex> lock(impl_->mu);
    const auto t0 = Clock::now();
    const auto& api = impl_->api;
    const std::size_t hw = static_cast<std::size_t>(proto_h) * proto_w;
    const std::size_t bytes_c = n_obj * static_cast<std::size_t>(proto_c) * sizeof(float);
    const std::size_t bytes_p = static_cast<std::size_t>(proto_c) * hw * sizeof(float);
    const std::size_t bytes_o = n_obj * hw * sizeof(float);

    if (!impl_->ensure_buf(impl_->buf_coeffs, impl_->cap_coeffs, bytes_c, cl::CL_MEM_READ_ONLY) ||
        !impl_->ensure_buf(impl_->buf_proto, impl_->cap_proto, bytes_p, cl::CL_MEM_READ_ONLY) ||
        !impl_->ensure_buf(impl_->buf_out, impl_->cap_out, bytes_o, cl::CL_MEM_WRITE_ONLY)) {
        return false;
    }

    cl::cl_int err = 0;
    void* mc = api.clEnqueueMapBuffer(impl_->queue.get(), impl_->buf_coeffs.get(), cl::CL_TRUE,
                                      cl::CL_MAP_WRITE, 0, bytes_c, 0, nullptr, nullptr, &err);
    if (!mc || err != cl::CL_SUCCESS) return false;
    std::memcpy(mc, coeffs, bytes_c);
    api.clEnqueueUnmapMemObject(impl_->queue.get(), impl_->buf_coeffs.get(), mc, 0, nullptr, nullptr);

    void* mp = api.clEnqueueMapBuffer(impl_->queue.get(), impl_->buf_proto.get(), cl::CL_TRUE,
                                      cl::CL_MAP_WRITE, 0, bytes_p, 0, nullptr, nullptr, &err);
    if (!mp || err != cl::CL_SUCCESS) return false;
    std::memcpy(mp, proto, bytes_p);
    api.clEnqueueUnmapMemObject(impl_->queue.get(), impl_->buf_proto.get(), mp, 0, nullptr, nullptr);

    const cl::cl_int n_i = static_cast<cl::cl_int>(n_obj);
    const cl::cl_int c_i = static_cast<cl::cl_int>(proto_c);
    const cl::cl_int hw_i = static_cast<cl::cl_int>(hw);
    cl::cl_mem bc = impl_->buf_coeffs.get();
    cl::cl_mem bp = impl_->buf_proto.get();
    cl::cl_mem bo = impl_->buf_out.get();

    err |= api.clSetKernelArg(impl_->kernel.get(), 0, sizeof(bc), &bc);
    err |= api.clSetKernelArg(impl_->kernel.get(), 1, sizeof(bp), &bp);
    err |= api.clSetKernelArg(impl_->kernel.get(), 2, sizeof(bo), &bo);
    err |= api.clSetKernelArg(impl_->kernel.get(), 3, sizeof(n_i), &n_i);
    err |= api.clSetKernelArg(impl_->kernel.get(), 4, sizeof(c_i), &c_i);
    err |= api.clSetKernelArg(impl_->kernel.get(), 5, sizeof(hw_i), &hw_i);
    if (err != cl::CL_SUCCESS) return false;

    const std::size_t global[2] = {(hw + 3) / 4, n_obj};
    const auto t_launch = Clock::now();
    cl::cl_event ev_raw = nullptr;
    err = api.clEnqueueNDRangeKernel(impl_->queue.get(), impl_->kernel.get(), 2, nullptr,
                                     global, nullptr, 0, nullptr, &ev_raw);
    cl::ScopedEvent evt(ev_raw, &api);
    if (err != cl::CL_SUCCESS) return false;

    err = api.clFinish(impl_->queue.get());
    if (err != cl::CL_SUCCESS) return false;
    const auto t_done = Clock::now();

    double dev_ms = Ms(t_done - t_launch).count();
    bool dev_timed = false;
    if (evt) {
        cl::cl_ulong start_ns = 0, end_ns = 0;
        if (api.clGetEventProfilingInfo(evt.get(), cl::CL_PROFILING_COMMAND_START,
                                        sizeof(start_ns), &start_ns, nullptr) == cl::CL_SUCCESS &&
            api.clGetEventProfilingInfo(evt.get(), cl::CL_PROFILING_COMMAND_END,
                                        sizeof(end_ns), &end_ns, nullptr) == cl::CL_SUCCESS &&
            end_ns >= start_ns) {
            dev_ms = static_cast<double>(end_ns - start_ns) * 1e-6;
            dev_timed = true;
        }
    }

    void* mo = api.clEnqueueMapBuffer(impl_->queue.get(), impl_->buf_out.get(), cl::CL_TRUE,
                                      cl::CL_MAP_READ, 0, bytes_o, 0, nullptr, nullptr, &err);
    if (!mo || err != cl::CL_SUCCESS) return false;
    std::memcpy(out_masks, mo, bytes_o);
    api.clEnqueueUnmapMemObject(impl_->queue.get(), impl_->buf_out.get(), mo, 0, nullptr, nullptr);

    const double total_ms = Ms(Clock::now() - t0).count();
    if (timings) {
        timings->total_ms = total_ms;
        timings->compute_ms = dev_ms;
        timings->dispatch_or_map_ms = total_ms - dev_ms;
        timings->device_timed = dev_timed;
    }
    return true;
}

}  // namespace ev
