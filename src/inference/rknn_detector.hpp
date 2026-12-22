#pragma once

#include "common/frame_buffer.hpp"
#include "inference/yolo_postprocess.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace ev {

struct RknnDetectorConfig {
    std::string model_path;
    int core_mask = 0;  // SDK bitmask: 0=AUTO, 1=CORE_0, 2=CORE_1, 4=CORE_2.
    float conf_threshold = 0.25f;
    float nms_threshold = 0.45f;
    bool dma_input = false;
    std::size_t max_det = 0;
    bool collect_perf_detail = false;
    bool raw_fp16_output = false;
    bool zero_copy_output = false;  // Bind native NC1HWC2 outputs via rknn_set_io_mem.
    PostprocessBackend postprocess_backend = PostprocessBackend::Auto;
};

struct InferTimings {
    double infer_ms = 0;
    double input_ms = 0;
    double run_ms = 0;
    double output_ms = 0;
    double sdk_run_ms = 0;
    bool sdk_run_available = false;
    double postprocess_ms = 0;
    PostprocessCounts postprocess;
};

class RknnDetector {
public:
    explicit RknnDetector(RknnDetectorConfig config);
    ~RknnDetector();
    RknnDetector(const RknnDetector&) = delete;
    RknnDetector& operator=(const RknnDetector&) = delete;
    RknnDetector(RknnDetector&&) noexcept;
    RknnDetector& operator=(RknnDetector&&) noexcept;

    bool init();
    // Call while primary is idle. The duplicate inherits its settings and owns
    // its own I/O buffers. The shared weights stay alive with the duplicate.
    bool init_from(const RknnDetector& primary, int core_mask);
    // Copy the Runtime-owned report for the preceding inference.
    bool query_perf_detail(std::string& out) const;
    // The descriptor and its fd are borrowed until this detector is destroyed.
    const FrameBuffer* dma_input() const;
    bool infer_dma_input(const LetterboxInfo& lb, std::vector<Detection>& out,
                         InferTimings* timings = nullptr);
    // An instance owns one context and is used serially.
    bool infer(const std::uint8_t* rgb_input, std::size_t input_size, const LetterboxInfo& lb,
               std::vector<Detection>& out, InferTimings* timings = nullptr);

private:
    bool infer_frame(const std::uint8_t* rgb_input, std::size_t input_size, bool dma,
                     const LetterboxInfo& lb, std::vector<Detection>& out, InferTimings* timings);
    struct Impl;
    bool configure(std::shared_ptr<Impl> state, const RknnDetectorConfig& config);
    RknnDetectorConfig config_;
    std::shared_ptr<Impl> impl_;
};

}  // namespace ev
