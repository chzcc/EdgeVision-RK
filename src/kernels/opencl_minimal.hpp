#pragma once

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <dlfcn.h>
#include <string>
#include <utility>

namespace ev::cl {

// Standard OpenCL 1.2 / 2.0 ABI scalar and bitfield types.
using cl_int = std::int32_t;
using cl_uint = std::uint32_t;
using cl_ulong = std::uint64_t;
using cl_bool = cl_uint;
using cl_bitfield = cl_ulong;
using cl_context_properties = std::intptr_t;

// Standard OpenCL opaque handle types.
using cl_platform_id = struct _cl_platform_id*;
using cl_device_id = struct _cl_device_id*;
using cl_context = struct _cl_context*;
using cl_command_queue = struct _cl_command_queue*;
using cl_mem = struct _cl_mem*;
using cl_program = struct _cl_program*;
using cl_kernel = struct _cl_kernel*;
using cl_event = struct _cl_event*;

// Standard OpenCL bitfield / enum aliases.
using cl_device_type = cl_bitfield;
using cl_mem_flags = cl_bitfield;
using cl_map_flags = cl_bitfield;
using cl_command_queue_properties = cl_bitfield;
using cl_device_info = cl_uint;
using cl_program_build_info = cl_uint;
using cl_profiling_info = cl_uint;
using cl_import_properties_arm = std::intptr_t;

// cl_arm_import_memory / cl_arm_import_memory_dma_buf constants.
inline constexpr cl_import_properties_arm CL_IMPORT_TYPE_ARM = 0x40B2;
inline constexpr cl_import_properties_arm CL_IMPORT_TYPE_DMA_BUF_ARM = 0x40B4;
inline constexpr cl_import_properties_arm CL_IMPORT_DMA_BUF_DATA_CONSISTENCY_WITH_HOST_ARM = 0x41E3;

using clImportMemoryARM_fn = cl_mem (*)(cl_context context,
                                        cl_mem_flags flags,
                                        const cl_import_properties_arm* properties,
                                        void* memory,
                                        std::size_t size,
                                        cl_int* errcode_ret);

// Error and boolean constants.
inline constexpr cl_int CL_SUCCESS = 0;
inline constexpr cl_bool CL_FALSE = 0;
inline constexpr cl_bool CL_TRUE = 1;

// Device types and device info queries.
inline constexpr cl_device_type CL_DEVICE_TYPE_GPU = 4;
inline constexpr cl_device_info CL_DEVICE_MAX_COMPUTE_UNITS = 0x1002;
inline constexpr cl_device_info CL_DEVICE_MAX_WORK_GROUP_SIZE = 0x1004;
inline constexpr cl_device_info CL_DEVICE_GLOBAL_MEM_SIZE = 0x1010;
inline constexpr cl_device_info CL_DEVICE_NAME = 0x102B;
inline constexpr cl_device_info CL_DEVICE_VERSION = 0x102F;
inline constexpr cl_device_info CL_DEVICE_EXTENSIONS = 0x1030;

// Memory flags.
inline constexpr cl_mem_flags CL_MEM_READ_WRITE = (1ULL << 0);
inline constexpr cl_mem_flags CL_MEM_WRITE_ONLY = (1ULL << 1);
inline constexpr cl_mem_flags CL_MEM_READ_ONLY = (1ULL << 2);
inline constexpr cl_mem_flags CL_MEM_USE_HOST_PTR = (1ULL << 3);
inline constexpr cl_mem_flags CL_MEM_ALLOC_HOST_PTR = (1ULL << 4);
inline constexpr cl_mem_flags CL_MEM_COPY_HOST_PTR = (1ULL << 5);

// Map flags.
inline constexpr cl_map_flags CL_MAP_READ = (1ULL << 0);
inline constexpr cl_map_flags CL_MAP_WRITE = (1ULL << 1);

// Command queue properties.
inline constexpr cl_command_queue_properties CL_QUEUE_PROFILING_ENABLE = (1ULL << 1);

// Program build info queries.
inline constexpr cl_program_build_info CL_PROGRAM_BUILD_LOG = 0x1183;

// Event profiling info queries.
inline constexpr cl_profiling_info CL_PROFILING_COMMAND_START = 0x1282;
inline constexpr cl_profiling_info CL_PROFILING_COMMAND_END = 0x1283;

/// Dynamically loaded OpenCL 1.2/2.0 runtime entry points from `libOpenCL.so.1`.
struct OpenClApi {
    void* handle = nullptr;

    cl_int (*clGetPlatformIDs)(cl_uint num_entries,
                               cl_platform_id* platforms,
                               cl_uint* num_platforms) = nullptr;

    cl_int (*clGetDeviceIDs)(cl_platform_id platform,
                             cl_device_type device_type,
                             cl_uint num_entries,
                             cl_device_id* devices,
                             cl_uint* num_devices) = nullptr;

    cl_int (*clGetDeviceInfo)(cl_device_id device,
                              cl_device_info param_name,
                              std::size_t param_value_size,
                              void* param_value,
                              std::size_t* param_value_size_ret) = nullptr;

    cl_context (*clCreateContext)(const cl_context_properties* properties,
                                  cl_uint num_devices,
                                  const cl_device_id* devices,
                                  void (*pfn_notify)(const char*, const void*, std::size_t, void*),
                                  void* user_data,
                                  cl_int* errcode_ret) = nullptr;

    cl_int (*clReleaseContext)(cl_context context) = nullptr;

    cl_command_queue (*clCreateCommandQueue)(cl_context context,
                                             cl_device_id device,
                                             cl_command_queue_properties properties,
                                             cl_int* errcode_ret) = nullptr;

    cl_int (*clReleaseCommandQueue)(cl_command_queue command_queue) = nullptr;

    cl_program (*clCreateProgramWithSource)(cl_context context,
                                            cl_uint count,
                                            const char** strings,
                                            const std::size_t* lengths,
                                            cl_int* errcode_ret) = nullptr;

    cl_int (*clBuildProgram)(cl_program program,
                             cl_uint num_devices,
                             const cl_device_id* device_list,
                             const char* options,
                             void (*pfn_notify)(cl_program, void*),
                             void* user_data) = nullptr;

    cl_int (*clGetProgramBuildInfo)(cl_program program,
                                    cl_device_id device,
                                    cl_program_build_info param_name,
                                    std::size_t param_value_size,
                                    void* param_value,
                                    std::size_t* param_value_size_ret) = nullptr;

    cl_int (*clReleaseProgram)(cl_program program) = nullptr;

    cl_kernel (*clCreateKernel)(cl_program program,
                                const char* kernel_name,
                                cl_int* errcode_ret) = nullptr;

    cl_int (*clReleaseKernel)(cl_kernel kernel) = nullptr;

    cl_mem (*clCreateBuffer)(cl_context context,
                             cl_mem_flags flags,
                             std::size_t size,
                             void* host_ptr,
                             cl_int* errcode_ret) = nullptr;

    cl_int (*clReleaseMemObject)(cl_mem memobj) = nullptr;

    cl_int (*clSetKernelArg)(cl_kernel kernel,
                             cl_uint arg_index,
                             std::size_t arg_size,
                             const void* arg_value) = nullptr;

    cl_int (*clEnqueueReadBuffer)(cl_command_queue command_queue,
                                  cl_mem buffer,
                                  cl_bool blocking_read,
                                  std::size_t offset,
                                  std::size_t size,
                                  void* ptr,
                                  cl_uint num_events_in_wait_list,
                                  const cl_event* event_wait_list,
                                  cl_event* event) = nullptr;

    cl_int (*clEnqueueWriteBuffer)(cl_command_queue command_queue,
                                   cl_mem buffer,
                                   cl_bool blocking_write,
                                   std::size_t offset,
                                   std::size_t size,
                                   const void* ptr,
                                   cl_uint num_events_in_wait_list,
                                   const cl_event* event_wait_list,
                                   cl_event* event) = nullptr;

    void* (*clEnqueueMapBuffer)(cl_command_queue command_queue,
                                cl_mem buffer,
                                cl_bool blocking_map,
                                cl_map_flags map_flags,
                                std::size_t offset,
                                std::size_t size,
                                cl_uint num_events_in_wait_list,
                                const cl_event* event_wait_list,
                                cl_event* event,
                                cl_int* errcode_ret) = nullptr;

    cl_int (*clEnqueueUnmapMemObject)(cl_command_queue command_queue,
                                      cl_mem memobj,
                                      void* mapped_ptr,
                                      cl_uint num_events_in_wait_list,
                                      const cl_event* event_wait_list,
                                      cl_event* event) = nullptr;

    cl_int (*clEnqueueNDRangeKernel)(cl_command_queue command_queue,
                                     cl_kernel kernel,
                                     cl_uint work_dim,
                                     const std::size_t* global_work_offset,
                                     const std::size_t* global_work_size,
                                     const std::size_t* local_work_size,
                                     cl_uint num_events_in_wait_list,
                                     const cl_event* event_wait_list,
                                     cl_event* event) = nullptr;

    cl_int (*clFinish)(cl_command_queue command_queue) = nullptr;

    cl_int (*clWaitForEvents)(cl_uint num_events, const cl_event* event_list) = nullptr;

    cl_int (*clGetEventProfilingInfo)(cl_event event,
                                      cl_profiling_info param_name,
                                      std::size_t param_value_size,
                                      void* param_value,
                                      std::size_t* param_value_size_ret) = nullptr;

    cl_int (*clReleaseEvent)(cl_event event) = nullptr;

    void* (*clGetExtensionFunctionAddressForPlatform)(cl_platform_id platform,
                                                      const char* func_name) = nullptr;

    /// Returns true if `libOpenCL.so.1` and all required entry points loaded successfully.
    bool available() const noexcept {
        return handle != nullptr &&
               clGetPlatformIDs != nullptr &&
               clGetDeviceIDs != nullptr &&
               clGetDeviceInfo != nullptr &&
               clCreateContext != nullptr &&
               clReleaseContext != nullptr &&
               clCreateCommandQueue != nullptr &&
               clReleaseCommandQueue != nullptr &&
               clCreateProgramWithSource != nullptr &&
               clBuildProgram != nullptr &&
               clGetProgramBuildInfo != nullptr &&
               clReleaseProgram != nullptr &&
               clCreateKernel != nullptr &&
               clReleaseKernel != nullptr &&
               clCreateBuffer != nullptr &&
               clReleaseMemObject != nullptr &&
               clSetKernelArg != nullptr &&
               clEnqueueReadBuffer != nullptr &&
               clEnqueueWriteBuffer != nullptr &&
               clEnqueueMapBuffer != nullptr &&
               clEnqueueUnmapMemObject != nullptr &&
               clEnqueueNDRangeKernel != nullptr &&
               clFinish != nullptr &&
               clWaitForEvents != nullptr &&
               clGetEventProfilingInfo != nullptr &&
               clReleaseEvent != nullptr;
    }
};

namespace detail {

template <typename FnPtr>
inline bool load_symbol(void* handle, const char* name, FnPtr& out) noexcept {
    static_assert(sizeof(FnPtr) == sizeof(void*),
                  "OpenCL function pointer size must match void* for dlsym");
    void* sym = dlsym(handle, name);
    if (sym == nullptr) {
        out = nullptr;
        return false;
    }
    std::memcpy(&out, &sym, sizeof(out));
    return true;
}

}  // namespace detail

/// Loads `libOpenCL.so.1` once and keeps the shared object open for process lifetime.
inline const OpenClApi& load_opencl_api() {
    static const OpenClApi api = []() -> OpenClApi {
        OpenClApi loaded;
        void* handle = dlopen("libOpenCL.so.1", RTLD_LAZY | RTLD_LOCAL);
        if (handle == nullptr) {
            return loaded;
        }

        const bool ok =
            detail::load_symbol(handle, "clGetPlatformIDs", loaded.clGetPlatformIDs) &&
            detail::load_symbol(handle, "clGetDeviceIDs", loaded.clGetDeviceIDs) &&
            detail::load_symbol(handle, "clGetDeviceInfo", loaded.clGetDeviceInfo) &&
            detail::load_symbol(handle, "clCreateContext", loaded.clCreateContext) &&
            detail::load_symbol(handle, "clReleaseContext", loaded.clReleaseContext) &&
            detail::load_symbol(handle, "clCreateCommandQueue", loaded.clCreateCommandQueue) &&
            detail::load_symbol(handle, "clReleaseCommandQueue", loaded.clReleaseCommandQueue) &&
            detail::load_symbol(handle, "clCreateProgramWithSource", loaded.clCreateProgramWithSource) &&
            detail::load_symbol(handle, "clBuildProgram", loaded.clBuildProgram) &&
            detail::load_symbol(handle, "clGetProgramBuildInfo", loaded.clGetProgramBuildInfo) &&
            detail::load_symbol(handle, "clReleaseProgram", loaded.clReleaseProgram) &&
            detail::load_symbol(handle, "clCreateKernel", loaded.clCreateKernel) &&
            detail::load_symbol(handle, "clReleaseKernel", loaded.clReleaseKernel) &&
            detail::load_symbol(handle, "clCreateBuffer", loaded.clCreateBuffer) &&
            detail::load_symbol(handle, "clReleaseMemObject", loaded.clReleaseMemObject) &&
            detail::load_symbol(handle, "clSetKernelArg", loaded.clSetKernelArg) &&
            detail::load_symbol(handle, "clEnqueueReadBuffer", loaded.clEnqueueReadBuffer) &&
            detail::load_symbol(handle, "clEnqueueWriteBuffer", loaded.clEnqueueWriteBuffer) &&
            detail::load_symbol(handle, "clEnqueueMapBuffer", loaded.clEnqueueMapBuffer) &&
            detail::load_symbol(handle, "clEnqueueUnmapMemObject", loaded.clEnqueueUnmapMemObject) &&
            detail::load_symbol(handle, "clEnqueueNDRangeKernel", loaded.clEnqueueNDRangeKernel) &&
            detail::load_symbol(handle, "clFinish", loaded.clFinish) &&
            detail::load_symbol(handle, "clWaitForEvents", loaded.clWaitForEvents) &&
            detail::load_symbol(handle, "clGetEventProfilingInfo", loaded.clGetEventProfilingInfo) &&
            detail::load_symbol(handle, "clReleaseEvent", loaded.clReleaseEvent);

        if (!ok) {
            dlclose(handle);
            return OpenClApi{};
        }

        // Optional extension resolver (for cl_arm_import_memory_dma_buf).
        detail::load_symbol(handle, "clGetExtensionFunctionAddressForPlatform",
                            loaded.clGetExtensionFunctionAddressForPlatform);

        loaded.handle = handle;
        return loaded;
    }();
    return api;
}

/// Move-only RAII wrapper for OpenCL objects released via an `OpenClApi` member function.
template <typename Handle, cl_int (*OpenClApi::*ReleaseFn)(Handle)>
class OpenClHandle {
public:
    OpenClHandle() noexcept = default;

    OpenClHandle(Handle handle, const OpenClApi* api) noexcept
        : handle_(handle), api_(api) {}

    OpenClHandle(const OpenClHandle&) = delete;
    OpenClHandle& operator=(const OpenClHandle&) = delete;

    OpenClHandle(OpenClHandle&& other) noexcept
        : handle_(std::exchange(other.handle_, nullptr)),
          api_(std::exchange(other.api_, nullptr)) {}

    OpenClHandle& operator=(OpenClHandle&& other) noexcept {
        if (this != &other) {
            reset();
            handle_ = std::exchange(other.handle_, nullptr);
            api_ = std::exchange(other.api_, nullptr);
        }
        return *this;
    }

    ~OpenClHandle() { reset(); }

    void reset() noexcept {
        if (handle_ != nullptr && api_ != nullptr && (api_->*ReleaseFn) != nullptr) {
            (api_->*ReleaseFn)(handle_);
        }
        handle_ = nullptr;
        api_ = nullptr;
    }

    void reset(Handle handle, const OpenClApi* api) noexcept {
        reset();
        handle_ = handle;
        api_ = api;
    }

    Handle* put(const OpenClApi* api) noexcept {
        reset();
        api_ = api;
        return &handle_;
    }

    Handle release() noexcept {
        api_ = nullptr;
        return std::exchange(handle_, nullptr);
    }

    Handle get() const noexcept { return handle_; }

    explicit operator bool() const noexcept { return handle_ != nullptr; }

private:
    Handle handle_ = nullptr;
    const OpenClApi* api_ = nullptr;
};

using ScopedContext = OpenClHandle<cl_context, &OpenClApi::clReleaseContext>;
using ScopedCommandQueue = OpenClHandle<cl_command_queue, &OpenClApi::clReleaseCommandQueue>;
using ScopedProgram = OpenClHandle<cl_program, &OpenClApi::clReleaseProgram>;
using ScopedKernel = OpenClHandle<cl_kernel, &OpenClApi::clReleaseKernel>;
using ScopedMem = OpenClHandle<cl_mem, &OpenClApi::clReleaseMemObject>;
using ScopedEvent = OpenClHandle<cl_event, &OpenClApi::clReleaseEvent>;

}  // namespace ev::cl
