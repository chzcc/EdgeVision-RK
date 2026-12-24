#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

enum class MaskBackend { Scalar, Neon, OpenCL };

struct ProtoBoxRoi {
    int x1 = 0;  // inclusive in [0, proto_w)
    int y1 = 0;  // inclusive in [0, proto_h)
    int x2 = 0;  // exclusive in (x1, proto_w]
    int y2 = 0;  // exclusive in (y1, proto_h]
};

struct MaskTimings {
    double total_ms = 0.0;
    double dispatch_or_map_ms = 0.0;
    double compute_ms = 0.0;        // CPU loop time or OpenCL device kernel time
    double import_ms = 0.0;         // Pure clImportMemoryARM time on cold miss (0 on cache hit)
    bool dmabuf_cache_hit = false;
    bool device_timed = false;
};

// Compute Masks[N, proto_h * proto_w] = sigmoid(Coeffs[N, 32] * Proto[32, proto_h * proto_w])
// proto layout: contiguous [32, proto_h * proto_w] float32.
// coeffs layout: contiguous [N, 32] float32.
// out_masks layout: contiguous [N, proto_h * proto_w] float32 in (0, 1).
bool synthesize_masks_full(const float* coeffs, std::size_t n_obj,
                           const float* proto, int proto_c, int proto_h, int proto_w,
                           float* out_masks, MaskBackend backend,
                           MaskTimings* timings = nullptr);

// Same as above, but only evaluates inside each detection's bbox ROI in proto space
// (pixels outside ROI are zeroed), dramatically cutting FLOPs for small/medium objects.
bool synthesize_masks_roi(const float* coeffs, const ProtoBoxRoi* rois, std::size_t n_obj,
                          const float* proto, int proto_c, int proto_h, int proto_w,
                          float* out_masks, MaskBackend backend,
                          MaskTimings* timings = nullptr);

// Helper to convert an RKNN proto tensor (INT8/FP16/FP32, NC1HWC2 or NCHW) into contiguous
// float32 [32, proto_h * proto_w] (with NEON FP16->FP32 / INT8 dequant on aarch64).
bool unpack_proto_to_f32(const void* src, int c, int h, int w, int c2, int w_stride,
                         bool is_nc1hwc2, bool is_int8, bool is_fp16,
                         std::int32_t zp, float scale, float* dst);

// Check whether Mali-G610 OpenCL mask backend is available at runtime.
bool opencl_mask_available();

struct MaskBackendChoice {
    MaskBackend backend = MaskBackend::Neon;
    bool use_roi = false;
    bool use_dmabuf = false;
};

// Selects the optimal mask synthesis backend across Scalar/NEON/OpenCL based on
// object count, ROI availability, and zero-copy OpenCL DMA-BUF support.
MaskBackendChoice select_mask_backend(std::size_t n_obj, bool has_roi,
                                      bool opencl_dmabuf_available) noexcept;

}  // namespace ev
