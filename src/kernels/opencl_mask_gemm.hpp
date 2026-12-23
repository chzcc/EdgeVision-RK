#pragma once

#include "kernels/mask_gemm.hpp"

#include <cstddef>
#include <cstdint>
#include <string>

namespace ev {

// Raw NPU proto tensor descriptor for zero-copy OpenCL cl_arm_import_memory_dma_buf.
struct ProtoDmabufDesc {
    int fd = -1;
    std::size_t bytes = 0;
    int c = 32;
    int h = 160;
    int w = 160;
    int c2 = 16;
    int w_stride = 160;
    bool is_nc1hwc2 = true;
    bool is_int8 = true;
    bool is_fp16 = false;
    std::int32_t zp = 0;
    float scale = 1.0f;
};

// Singleton wrapper around Mali-G610 OpenCL FP16/FP32 tiled mask synthesis kernel.
// Supports both legacy unified-memory CL_MEM_ALLOC_HOST_PTR map/memcpy and zero-copy
// cl_arm_import_memory_dma_buf import directly from RKNN NPU proto DMA-BUF into an
// output mask DMA-BUF. Safe to call when OpenCL is unavailable (returns false).
class OpenClMaskGemm {
public:
    static OpenClMaskGemm& instance();

    bool available() const;
    const std::string& device_name() const;
    const std::string& extensions() const;
    bool supports_fp16() const;
    bool supports_dmabuf_import() const;

    bool run_full(const float* coeffs, std::size_t n_obj,
                  const float* proto, int proto_c, int proto_h, int proto_w,
                  float* out_masks, MaskTimings* timings);

    // Zero-copy DMA-BUF path: reads NPU native proto directly from proto.fd
    // (NC1HWC2/NCHW, INT8/FP16/FP32) and writes output masks directly into out_dmabuf_fd.
    // Eliminates CPU proto unpack and host map/memcpy for both proto and out_masks.
    bool run_full_dmabuf(const float* coeffs, std::size_t n_obj,
                         const ProtoDmabufDesc& proto,
                         int out_dmabuf_fd, std::size_t out_bytes,
                         MaskTimings* timings);

    // Releases cached imported cl_mem handles (call before closing underlying DMA-BUF FDs).
    void clear_dmabuf_cache();

private:
    OpenClMaskGemm();
    ~OpenClMaskGemm();
    OpenClMaskGemm(const OpenClMaskGemm&) = delete;
    OpenClMaskGemm& operator=(const OpenClMaskGemm&) = delete;

    struct Impl;
    Impl* impl_;
};

}  // namespace ev
