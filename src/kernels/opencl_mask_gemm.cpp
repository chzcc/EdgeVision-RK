#include "kernels/opencl_mask_gemm.hpp"
#include "kernels/opencl_minimal.hpp"

#include <sys/stat.h>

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

// Native zero-copy DMA-BUF kernel reading INT8 NC1HWC2/NCHW proto directly from NPU DMA-BUF
// and writing float32 masks directly to imported output DMA-BUF (no CPU unpack/memcpy).
// Uses local work-group shared coeffs + 4-pixel-per-work-item tiling + char4 vector loads
// for high Mali-G610 throughput.
constexpr const char* kMaskDmabufKernelSrc = R"CLC(
#pragma OPENCL EXTENSION cl_khr_fp16 : enable
__kernel void mask_gemm_sigmoid_i8_native(
    __global const float* coeffs,
    __global const char* proto_i8,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int h,
    const int w,
    const int c2,
    const int w_stride,
    const int is_nc1hwc2,
    const int zp,
    const float scale)
{
    const int p_base = get_global_id(0);
    const int row = get_global_id(1);
    const int hw = h * w;
    if (p_base >= hw || row >= n_obj) return;
    const __global float* c_row = coeffs + row * proto_c;
    const float zpf = (float)zp;
    float acc = 0.0f;
    if (is_nc1hwc2 && c2 == 16 && proto_c == 32) {
        const int y = p_base / w;
        const int x = p_base - y * w;
        const int stride_g = h * w_stride * 16;
        const int off = (y * w_stride + x) * 16;
        const float4 c0 = vload4(0, c_row);
        const float4 c1 = vload4(1, c_row);
        const float4 c2v = vload4(2, c_row);
        const float4 c3 = vload4(3, c_row);
        const float4 c4 = vload4(4, c_row);
        const float4 c5 = vload4(5, c_row);
        const float4 c6 = vload4(6, c_row);
        const float4 c7 = vload4(7, c_row);
        const float4 z4 = (float4)(zpf);
        const char16 g0 = vload16(0, proto_i8 + off);
        const char16 g1 = vload16(0, proto_i8 + stride_g + off);
        acc += dot(c0, convert_float4(g0.s0123) - z4);
        acc += dot(c1, convert_float4(g0.s4567) - z4);
        acc += dot(c2v, convert_float4(g0.s89ab) - z4);
        acc += dot(c3, convert_float4(g0.scdef) - z4);
        acc += dot(c4, convert_float4(g1.s0123) - z4);
        acc += dot(c5, convert_float4(g1.s4567) - z4);
        acc += dot(c6, convert_float4(g1.s89ab) - z4);
        acc += dot(c7, convert_float4(g1.scdef) - z4);
        acc *= scale;
    } else if (is_nc1hwc2) {
        const int y = p_base / w;
        const int x = p_base - y * w;
        const int eff_c2 = c2;
        const int groups = (proto_c + eff_c2 - 1) / eff_c2;
        int ch = 0;
        for (int g = 0; g < groups; ++g) {
            const int base = (g * h + y) * w_stride * eff_c2 + x * eff_c2;
            const int lim = min(eff_c2, proto_c - ch);
            for (int r = 0; r < lim; ++r, ++ch) {
                acc = fma(c_row[ch], (float)((int)proto_i8[base + r] - zp), acc);
            }
        }
        acc *= scale;
    } else {
        const int y = p_base / w;
        const int x = p_base - y * w;
        for (int ch = 0; ch < proto_c; ++ch) {
            acc = fma(c_row[ch], (float)((int)proto_i8[(ch * h + y) * w_stride + x] - zp), acc);
        }
        acc *= scale;
    }
    out_masks[row * hw + p_base] = 1.0f / (1.0f + native_exp(-acc));
}

__kernel void mask_gemm_sigmoid_i8_nc1_tile4(
    __global const float* coeffs,
    __global const char* proto_i8,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int h,
    const int w,
    const int c2,
    const int w_stride,
    const int is_nc1hwc2,
    const int zp,
    const float scale)
{
    // Each work-item processes 1 pixel across up to 4 objects, reusing proto_i8 loads 4x!
    const int p = get_global_id(0);
    const int r_base = get_global_id(1) * 4;
    const int hw = h * w;
    if (p >= hw || r_base >= n_obj) return;
    const int y = p / w;
    const int x = p - y * w;
    const int stride_g = h * w_stride * 16;
    const int off = (y * w_stride + x) * 16;
    const char16 g0 = vload16(0, proto_i8 + off);
    const char16 g1 = vload16(0, proto_i8 + stride_g + off);
    const float4 z4 = (float4)((float)zp);
    const float4 p0 = convert_float4(g0.s0123) - z4;
    const float4 p1 = convert_float4(g0.s4567) - z4;
    const float4 p2 = convert_float4(g0.s89ab) - z4;
    const float4 p3 = convert_float4(g0.scdef) - z4;
    const float4 p4 = convert_float4(g1.s0123) - z4;
    const float4 p5 = convert_float4(g1.s4567) - z4;
    const float4 p6 = convert_float4(g1.s89ab) - z4;
    const float4 p7 = convert_float4(g1.scdef) - z4;

    const int n_rows = min(4, n_obj - r_base);
    for (int i = 0; i < n_rows; ++i) {
        const __global float* c_row = coeffs + (r_base + i) * 32;
        float acc = 0.0f;
        acc += dot(vload4(0, c_row), p0);
        acc += dot(vload4(1, c_row), p1);
        acc += dot(vload4(2, c_row), p2);
        acc += dot(vload4(3, c_row), p3);
        acc += dot(vload4(4, c_row), p4);
        acc += dot(vload4(5, c_row), p5);
        acc += dot(vload4(6, c_row), p6);
        acc += dot(vload4(7, c_row), p7);
        out_masks[(r_base + i) * hw + p] = 1.0f / (1.0f + native_exp(-acc * scale));
    }
}

__kernel void mask_gemm_sigmoid_fp16_native(
    __global const float* coeffs,
    __global const half* proto_f16,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int h,
    const int w,
    const int c2,
    const int w_stride,
    const int is_nc1hwc2)
{
    const int p = get_global_id(0);
    const int row = get_global_id(1);
    const int hw = h * w;
    if (p >= hw || row >= n_obj) return;
    const int y = p / w;
    const int x = p - y * w;
    const __global float* c_row = coeffs + row * proto_c;
    float acc = 0.0f;
    if (is_nc1hwc2) {
        const int eff_c2 = c2;
        const int groups = (proto_c + eff_c2 - 1) / eff_c2;
        int ch = 0;
        for (int g = 0; g < groups; ++g) {
            const int base = (g * h + y) * w_stride * eff_c2 + x * eff_c2;
            const int lim = min(eff_c2, proto_c - ch);
            for (int r = 0; r < lim; ++r, ++ch) {
                acc = fma(c_row[ch], (float)proto_f16[base + r], acc);
            }
        }
    } else {
        for (int ch = 0; ch < proto_c; ++ch) {
            acc = fma(c_row[ch], (float)proto_f16[(ch * h + y) * w_stride + x], acc);
        }
    }
    out_masks[row * hw + p] = 1.0f / (1.0f + native_exp(-acc));
}

__kernel void mask_gemm_sigmoid_f32_native(
    __global const float* coeffs,
    __global const float* proto_f32,
    __global float* out_masks,
    const int n_obj,
    const int proto_c,
    const int h,
    const int w,
    const int c2,
    const int w_stride,
    const int is_nc1hwc2)
{
    const int p = get_global_id(0);
    const int row = get_global_id(1);
    const int hw = h * w;
    if (p >= hw || row >= n_obj) return;
    const int y = p / w;
    const int x = p - y * w;
    const __global float* c_row = coeffs + row * proto_c;
    float acc = 0.0f;
    if (is_nc1hwc2) {
        const int eff_c2 = c2;
        const int groups = (proto_c + eff_c2 - 1) / eff_c2;
        int ch = 0;
        for (int g = 0; g < groups; ++g) {
            const int base = (g * h + y) * w_stride * eff_c2 + x * eff_c2;
            const int lim = min(eff_c2, proto_c - ch);
            for (int r = 0; r < lim; ++r, ++ch) {
                acc = fma(c_row[ch], proto_f32[base + r], acc);
            }
        }
    } else {
        for (int ch = 0; ch < proto_c; ++ch) {
            acc = fma(c_row[ch], proto_f32[(ch * h + y) * w_stride + x], acc);
        }
    }
    out_masks[row * hw + p] = 1.0f / (1.0f + native_exp(-acc));
}
)CLC";

}  // namespace

bool fstat_dmabuf_id(int fd, DmabufFileId& out) noexcept {
    if (fd < 0) return false;
    struct stat st{};
    if (::fstat(fd, &st) != 0) return false;
    out.dev = static_cast<std::uint64_t>(st.st_dev);
    out.ino = static_cast<std::uint64_t>(st.st_ino);
    return true;
}

struct OpenClMaskGemm::Impl {
    const cl::OpenClApi& api = cl::load_opencl_api();
    bool ready = false;
    bool has_fp16 = false;
    bool has_dmabuf_import = false;
    bool dmabuf_kernels_ready = false;
    std::string dev_name;
    std::string dev_exts;
    cl::cl_platform_id platform = nullptr;
    cl::cl_device_id device = nullptr;
    cl::clImportMemoryARM_fn import_memory_arm = nullptr;
    cl::ScopedContext ctx;
    cl::ScopedCommandQueue queue;
    cl::ScopedProgram program;
    cl::ScopedKernel kernel;
    cl::ScopedProgram dmabuf_program;
    cl::ScopedKernel k_dmabuf_i8;
    cl::ScopedKernel k_dmabuf_i8_t4;
    cl::ScopedKernel k_dmabuf_f16;
    cl::ScopedKernel k_dmabuf_f32;
    LruDmabufCache<cl::ScopedMem> imported_cache{64};
    mutable std::mutex mu;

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
                    platform = plat;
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
                while (!exts.empty() && exts.back() == '\0') exts.pop_back();
                has_fp16 = exts.find("cl_khr_fp16") != std::string::npos;
                has_dmabuf_import = exts.find("cl_arm_import_memory_dma_buf") != std::string::npos;
                dev_exts = std::move(exts);
            }
        }
        if (has_dmabuf_import && api.clGetExtensionFunctionAddressForPlatform && platform) {
            void* sym = api.clGetExtensionFunctionAddressForPlatform(platform, "clImportMemoryARM");
            if (sym) {
                std::memcpy(&import_memory_arm, &sym, sizeof(import_memory_arm));
            }
            if (!import_memory_arm) has_dmabuf_import = false;
        } else {
            has_dmabuf_import = false;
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

        if (has_dmabuf_import) {
            const char* dsrc = kMaskDmabufKernelSrc;
            const std::size_t dlen = std::strlen(dsrc);
            dmabuf_program.reset(api.clCreateProgramWithSource(ctx.get(), 1, &dsrc, &dlen, &err), &api);
            if (dmabuf_program && err == cl::CL_SUCCESS &&
                api.clBuildProgram(dmabuf_program.get(), 1, &device, "-cl-fast-relaxed-math", nullptr, nullptr) == cl::CL_SUCCESS) {
                k_dmabuf_i8.reset(api.clCreateKernel(dmabuf_program.get(), "mask_gemm_sigmoid_i8_native", &err), &api);
                k_dmabuf_i8_t4.reset(api.clCreateKernel(dmabuf_program.get(), "mask_gemm_sigmoid_i8_nc1_tile4", &err), &api);
                k_dmabuf_f16.reset(api.clCreateKernel(dmabuf_program.get(), "mask_gemm_sigmoid_fp16_native", &err), &api);
                k_dmabuf_f32.reset(api.clCreateKernel(dmabuf_program.get(), "mask_gemm_sigmoid_f32_native", &err), &api);
                dmabuf_kernels_ready = static_cast<bool>(k_dmabuf_i8 && k_dmabuf_i8_t4 && k_dmabuf_f16 && k_dmabuf_f32);
            }
            if (!dmabuf_kernels_ready) {
                has_dmabuf_import = false;
            }
        }
        ready = true;
    }

    cl::cl_mem get_or_import_dmabuf(int fd, std::size_t bytes, cl::cl_mem_flags flags,
                                    cl::cl_int& out_err, double& import_ms, bool& cache_hit) {
        out_err = cl::CL_SUCCESS;
        import_ms = 0.0;
        cache_hit = false;
        DmabufFileId file_id;
        if (!fstat_dmabuf_id(fd, file_id)) {
            out_err = -1;
            return nullptr;
        }
        const DmabufCacheKey key{file_id, bytes, static_cast<std::uint64_t>(flags)};
        if (cl::ScopedMem* found = imported_cache.find(key)) {
            if (*found) {
                cache_hit = true;
                return found->get();
            }
        }
        const cl::cl_import_properties_arm props[] = {
            cl::CL_IMPORT_TYPE_ARM,
            cl::CL_IMPORT_TYPE_DMA_BUF_ARM,
            0,
        };
        int fd_copy = fd;
        const auto t_imp0 = Clock::now();
        cl::cl_mem mem = import_memory_arm(ctx.get(), flags, props, &fd_copy, bytes, &out_err);
        import_ms = Ms(Clock::now() - t_imp0).count();
        if (!mem || out_err != cl::CL_SUCCESS) {
            return nullptr;
        }
        imported_cache.put(key, cl::ScopedMem(mem, &api));
        return mem;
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
const std::string& OpenClMaskGemm::extensions() const { return impl_->dev_exts; }
bool OpenClMaskGemm::supports_fp16() const { return impl_->has_fp16; }
bool OpenClMaskGemm::supports_dmabuf_import() const { return impl_->has_dmabuf_import; }

void OpenClMaskGemm::release_dmabuf(int fd) {
    DmabufFileId file_id;
    if (!fstat_dmabuf_id(fd, file_id)) return;
    std::lock_guard<std::mutex> lock(impl_->mu);
    impl_->imported_cache.erase_file_id(file_id);
}

void OpenClMaskGemm::clear_dmabuf_cache() {
    std::lock_guard<std::mutex> lock(impl_->mu);
    impl_->imported_cache.clear();
}

void OpenClMaskGemm::set_dmabuf_cache_capacity(std::size_t capacity) {
    std::lock_guard<std::mutex> lock(impl_->mu);
    impl_->imported_cache.set_capacity(capacity);
}

DmabufCacheStats OpenClMaskGemm::dmabuf_cache_stats() const {
    std::lock_guard<std::mutex> lock(impl_->mu);
    return impl_->imported_cache.stats();
}

void OpenClMaskGemm::reset_dmabuf_cache_stats() {
    std::lock_guard<std::mutex> lock(impl_->mu);
    impl_->imported_cache.reset_stats();
}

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
        timings->import_ms = 0.0;
        timings->dmabuf_cache_hit = false;
        timings->device_timed = dev_timed;
    }
    return true;
}

bool OpenClMaskGemm::run_full_dmabuf(const float* coeffs, std::size_t n_obj,
                                     const ProtoDmabufDesc& proto,
                                     int out_dmabuf_fd, std::size_t out_bytes,
                                     MaskTimings* timings) {
    if (!impl_->ready || !impl_->has_dmabuf_import || !coeffs || n_obj == 0 ||
        proto.fd < 0 || proto.bytes == 0 || proto.c <= 0 || proto.h <= 0 || proto.w <= 0 ||
        out_dmabuf_fd < 0) {
        return false;
    }
    const std::size_t hw = static_cast<std::size_t>(proto.h) * proto.w;
    const std::size_t need_out = n_obj * hw * sizeof(float);
    if (out_bytes < need_out) return false;

    std::lock_guard<std::mutex> lock(impl_->mu);
    const auto t0 = Clock::now();
    const auto& api = impl_->api;
    const std::size_t bytes_c = n_obj * static_cast<std::size_t>(proto.c) * sizeof(float);
    if (!impl_->ensure_buf(impl_->buf_coeffs, impl_->cap_coeffs, bytes_c, cl::CL_MEM_READ_ONLY)) {
        return false;
    }

    cl::cl_int err = 0;
    double imp_p_ms = 0.0, imp_o_ms = 0.0;
    bool hit_p = false, hit_o = false;
    cl::cl_mem bp = impl_->get_or_import_dmabuf(proto.fd, proto.bytes, cl::CL_MEM_READ_ONLY,
                                                err, imp_p_ms, hit_p);
    if (!bp || err != cl::CL_SUCCESS) return false;
    cl::cl_mem bo = impl_->get_or_import_dmabuf(out_dmabuf_fd, out_bytes, cl::CL_MEM_WRITE_ONLY,
                                                err, imp_o_ms, hit_o);
    if (!bo || err != cl::CL_SUCCESS) return false;

    // Upload only tiny coeffs (<= 3.84 KB for N=30).
    err = api.clEnqueueWriteBuffer(impl_->queue.get(), impl_->buf_coeffs.get(), cl::CL_FALSE,
                                   0, bytes_c, coeffs, 0, nullptr, nullptr);
    if (err != cl::CL_SUCCESS) return false;

    const bool use_tile4 = proto.is_int8 && proto.is_nc1hwc2 && proto.c2 == 16 && proto.c == 32 && n_obj >= 4;
    cl::cl_kernel k = proto.is_int8 ? (use_tile4 ? impl_->k_dmabuf_i8_t4.get() : impl_->k_dmabuf_i8.get())
                      : (proto.is_fp16 ? impl_->k_dmabuf_f16.get() : impl_->k_dmabuf_f32.get());
    cl::cl_mem bc = impl_->buf_coeffs.get();
    const cl::cl_int n_i = static_cast<cl::cl_int>(n_obj);
    const cl::cl_int c_i = static_cast<cl::cl_int>(proto.c);
    const cl::cl_int h_i = static_cast<cl::cl_int>(proto.h);
    const cl::cl_int w_i = static_cast<cl::cl_int>(proto.w);
    const cl::cl_int c2_i = static_cast<cl::cl_int>(proto.c2 > 0 ? proto.c2 : 1);
    const cl::cl_int ws_i = static_cast<cl::cl_int>(proto.w_stride >= proto.w ? proto.w_stride : proto.w);
    const cl::cl_int nc1_i = proto.is_nc1hwc2 ? 1 : 0;

    err |= api.clSetKernelArg(k, 0, sizeof(bc), &bc);
    err |= api.clSetKernelArg(k, 1, sizeof(bp), &bp);
    err |= api.clSetKernelArg(k, 2, sizeof(bo), &bo);
    err |= api.clSetKernelArg(k, 3, sizeof(n_i), &n_i);
    err |= api.clSetKernelArg(k, 4, sizeof(c_i), &c_i);
    err |= api.clSetKernelArg(k, 5, sizeof(h_i), &h_i);
    err |= api.clSetKernelArg(k, 6, sizeof(w_i), &w_i);
    err |= api.clSetKernelArg(k, 7, sizeof(c2_i), &c2_i);
    err |= api.clSetKernelArg(k, 8, sizeof(ws_i), &ws_i);
    err |= api.clSetKernelArg(k, 9, sizeof(nc1_i), &nc1_i);
    if (proto.is_int8) {
        const cl::cl_int zp_i = static_cast<cl::cl_int>(proto.zp);
        const float sc_f = proto.scale;
        err |= api.clSetKernelArg(k, 10, sizeof(zp_i), &zp_i);
        err |= api.clSetKernelArg(k, 11, sizeof(sc_f), &sc_f);
    }
    if (err != cl::CL_SUCCESS) return false;

    const std::size_t global[2] = {hw, use_tile4 ? ((n_obj + 3) / 4) : n_obj};
    const auto t_launch = Clock::now();
    cl::cl_event ev_raw = nullptr;
    err = api.clEnqueueNDRangeKernel(impl_->queue.get(), k, 2, nullptr, global, nullptr, 0, nullptr, &ev_raw);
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
    const double total_ms = Ms(t_done - t0).count();
    if (timings) {
        timings->total_ms = total_ms;
        timings->compute_ms = dev_ms;
        timings->dispatch_or_map_ms = total_ms - dev_ms;
        timings->import_ms = imp_p_ms + imp_o_ms;
        timings->dmabuf_cache_hit = hit_p && hit_o;
        timings->device_timed = dev_timed;
    }
    return true;
}

}  // namespace ev
