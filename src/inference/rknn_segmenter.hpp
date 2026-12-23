#pragma once

#include "common/frame_buffer.hpp"
#include "inference/tensor_view.hpp"
#include "kernels/mask_gemm.hpp"
#include "kernels/opencl_mask_gemm.hpp"
#include "preprocess/letterbox.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace ev {

struct RknnSegmenterConfig {
    std::string model_path;
    int core_mask = 0;  // 0=AUTO, 1=CORE_0, 2=CORE_1, 4=CORE_2
    float conf_threshold = 0.25f;
    float nms_threshold = 0.45f;
    std::size_t max_det = 100;
    bool dma_input = true;
    PostprocessBackend postprocess_backend = PostprocessBackend::Neon;
    MaskBackend mask_backend = MaskBackend::Neon;
    bool roi_crop_masks = false;
};

struct SegTimings {
    double input_ms = 0.0;
    double run_ms = 0.0;
    double sdk_run_ms = 0.0;
    bool sdk_run_available = false;
    double output_sync_ms = 0.0;
    double postprocess_ms = 0.0;
    double proto_unpack_ms = 0.0;
    double mask_total_ms = 0.0;
    double mask_compute_ms = 0.0;
    double mask_dispatch_ms = 0.0;
    bool mask_device_timed = false;
    PostprocessCounts postprocess;
};

class RknnSegmenter {
public:
    explicit RknnSegmenter(RknnSegmenterConfig config);
    ~RknnSegmenter();
    RknnSegmenter(const RknnSegmenter&) = delete;
    RknnSegmenter& operator=(const RknnSegmenter&) = delete;

    bool init();
    const FrameBuffer* dma_input() const;

    int proto_c() const;
    int proto_h() const;
    int proto_w() const;

    bool infer_dma_input(const LetterboxInfo& lb,
                         std::vector<SegDetection>& detections,
                         std::vector<float>& masks_out,
                         SegTimings* timings = nullptr,
                         bool skip_masks = false);

    // Expose unpacked proto tensor and raw NPU DMA-BUF descriptor for mask-backend microbenchmarks.
    const std::vector<float>& last_proto_f32() const;
    bool unpack_proto_now();
    ProtoDmabufDesc proto_dmabuf_desc() const;

private:
    struct Impl;
    RknnSegmenterConfig config_;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
