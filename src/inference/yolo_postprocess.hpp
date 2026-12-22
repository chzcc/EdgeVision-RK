#pragma once

#include "inference/detection.hpp"
#include "inference/tensor_view.hpp"
#include "preprocess/letterbox.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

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
