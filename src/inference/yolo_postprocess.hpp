#pragma once

#include "inference/detection.hpp"
#include "preprocess/letterbox.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

enum class TensorType { Int8, Float16, Float32 };
enum class TensorLayout { Nchw, Nhwc };

struct TensorView {
    const void* data = nullptr;
    std::size_t bytes = 0;
    int width = 0;
    int height = 0;
    int channels = 0;
    TensorType type = TensorType::Float32;
    TensorLayout layout = TensorLayout::Nchw;
    int zero_point = 0;
    float scale = 1.0f;
};

// Rockchip YOLOv8 split head with 4×16 DFL logits, sigmoid class scores,
// and an optional clipped sum of scores as a prefilter.
struct YoloHead {
    TensorView boxes;
    TensorView scores;
    TensorView score_sum;
};

struct PostprocessCounts {
    std::size_t cells = 0;
    std::size_t after_score_sum = 0;
    std::size_t after_confidence = 0;
    std::size_t before_nms = 0;
    std::size_t after_nms = 0;
};

class YoloPostProcess {
public:
    explicit YoloPostProcess(float conf_threshold = 0.25f, float nms_threshold = 0.45f,
                             std::size_t max_det = 0);

    bool run(const std::array<YoloHead, 3>& heads, const LetterboxInfo& lb,
             std::vector<Detection>& out, PostprocessCounts* counts = nullptr);

private:
    float conf_threshold_;
    float nms_threshold_;
    std::size_t max_det_;
    std::vector<Detection> candidates_;
    std::vector<std::uint16_t> best_i8_scores_and_classes_;
};

}  // namespace ev
