#include "inference/yolo_postprocess.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>

namespace ev {
namespace {

constexpr int dfl_bins = 16;
constexpr int class_count = 80;
constexpr int class_bits = 7;
constexpr int class_rank_mask = (1 << class_bits) - 1;
constexpr std::array<int, 3> strides{8, 16, 32};

float fp16_to_float(std::uint16_t bits) {
#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    __fp16 h;
    std::memcpy(&h, &bits, sizeof(h));
    return static_cast<float>(h);
#else
    const int exponent = (bits >> 10) & 31;
    const int mantissa = bits & 1023;
    float value;
    if (exponent == 0) {
        value = std::ldexp(static_cast<float>(mantissa), -24);
    } else if (exponent == 31) {
        value = mantissa ? std::numeric_limits<float>::quiet_NaN()
                         : std::numeric_limits<float>::infinity();
    } else {
        value = std::ldexp(static_cast<float>(1024 + mantissa), exponent - 25);
    }
    return (bits & 0x8000) ? -value : value;
#endif
}

bool valid_tensor(const TensorView& tensor, int width, int height, int channels) {
    if (!tensor.data || tensor.width != width || tensor.height != height ||
        tensor.channels != channels) {
        return false;
    }
    std::size_t element_size = sizeof(float);
    if (tensor.type == TensorType::Int8) {
        if (!std::isfinite(tensor.scale) || tensor.scale <= 0 ||
            tensor.zero_point < -128 || tensor.zero_point > 127) {
            return false;
        }
        element_size = sizeof(std::int8_t);
    } else if (tensor.type == TensorType::Float16) {
        element_size = sizeof(std::uint16_t);
    }
    return tensor.bytes / element_size / channels / height >= static_cast<std::size_t>(width);
}

std::size_t offset(const TensorView& tensor, std::size_t cell, int channel) {
    if (tensor.layout == TensorLayout::Nhwc) {
        return cell * tensor.channels + channel;
    }
    return static_cast<std::size_t>(channel) * tensor.width * tensor.height + cell;
}

int read_i8(const TensorView& tensor, std::size_t cell, int channel) {
    return static_cast<const std::int8_t*>(tensor.data)[offset(tensor, cell, channel)];
}

float dequantize(const TensorView& tensor, int value) {
    return (value - tensor.zero_point) * tensor.scale;
}

int integer_threshold(const TensorView& tensor, float threshold) {
    const double cutoff = std::ceil(static_cast<double>(threshold) / tensor.scale) + tensor.zero_point;
    // 128 is a sentinel when even the largest representable value is too small.
    int result = static_cast<int>(std::clamp(cutoff, -128.0, 128.0));
    // Match the inclusive float comparison at a rounded quantization step.
    if (result > -128 && dequantize(tensor, result - 1) >= threshold) {
        --result;
    } else if (result < 128 && dequantize(tensor, result) < threshold) {
        ++result;
    }
    return result;
}

void reduce_i8_nchw_scores(const TensorView& scores, std::size_t cells,
                           std::vector<std::uint16_t>& best_scores_and_classes) {
    if (best_scores_and_classes.size() < cells) {
        best_scores_and_classes.resize(cells);
    }
    auto* best = best_scores_and_classes.data();
    std::fill_n(best, cells, 0);
    const auto* values = static_cast<const std::int8_t*>(scores.data);
    // A maximum of these keys selects both the signed score and the lower class ID on ties.
    // Each class plane is contiguous, and the inner loop is an element-wise maximum.
    for (int class_id = 0; class_id < class_count; ++class_id) {
        const auto* plane = values + static_cast<std::size_t>(class_id) * cells;
        const int rank = class_rank_mask - class_id;
        for (std::size_t cell = 0; cell < cells; ++cell) {
            const auto key = static_cast<std::uint16_t>(((plane[cell] + 128) << class_bits) | rank);
            best[cell] = std::max(best[cell], key);
        }
    }
}

float read_value(const TensorView& tensor, std::size_t cell, int channel) {
    const auto index = offset(tensor, cell, channel);
    const auto* bytes = static_cast<const unsigned char*>(tensor.data);
    if (tensor.type == TensorType::Float16) {
        std::uint16_t value;
        std::memcpy(&value, bytes + index * sizeof(value), sizeof(value));
        return fp16_to_float(value);
    }
    if (tensor.type == TensorType::Int8) {
        return dequantize(tensor, read_i8(tensor, cell, channel));
    }
    float value;
    std::memcpy(&value, bytes + index * sizeof(value), sizeof(value));
    return value;
}

float decode_distance(const TensorView& boxes, std::size_t cell, int side) {
    std::array<float, dfl_bins> logits;
    for (int bin = 0; bin < dfl_bins; ++bin) {
        logits[bin] = read_value(boxes, cell, side * dfl_bins + bin);
        if (!std::isfinite(logits[bin])) {
            return std::numeric_limits<float>::quiet_NaN();
        }
    }
    const float largest = *std::max_element(logits.begin(), logits.end());
    float total = 0.0f;
    float weighted = 0.0f;
    for (int bin = 0; bin < dfl_bins; ++bin) {
        const float weight = std::exp(logits[bin] - largest);
        total += weight;
        weighted += weight * bin;
    }
    return weighted / total;
}

float iou(const Detection& a, const Detection& b) {
    const float intersection = std::max(0.0f, std::min(a.x2, b.x2) - std::max(a.x1, b.x1)) *
                               std::max(0.0f, std::min(a.y2, b.y2) - std::max(a.y1, b.y1));
    const float area_a = (a.x2 - a.x1) * (a.y2 - a.y1);
    const float area_b = (b.x2 - b.x1) * (b.y2 - b.y1);
    return intersection / (area_a + area_b - intersection);
}

}  // namespace

YoloPostProcess::YoloPostProcess(float conf_threshold, float nms_threshold, std::size_t max_det)
    : conf_threshold_(conf_threshold), nms_threshold_(nms_threshold), max_det_(max_det) {}

bool YoloPostProcess::run(const std::array<YoloHead, 3>& heads, const LetterboxInfo& lb,
                          std::vector<Detection>& out, PostprocessCounts* counts) {
    out.clear();
    candidates_.clear();
    PostprocessCounts measured;
    if (counts) {
        *counts = {};
    }
    if (lb.src_width <= 0 || lb.src_height <= 0 || lb.dst_width <= 0 || lb.dst_height <= 0 ||
        !std::isfinite(lb.scale) || lb.scale <= 0 ||
        !(conf_threshold_ >= 0 && conf_threshold_ <= 1 && nms_threshold_ >= 0 && nms_threshold_ <= 1)) {
        return false;
    }

    const float scale_x = lb.resized_width > 0 ? static_cast<float>(lb.resized_width) / lb.src_width : lb.scale;
    const float scale_y = lb.resized_height > 0 ? static_cast<float>(lb.resized_height) / lb.src_height : lb.scale;
    for (std::size_t index = 0; index < heads.size(); ++index) {
        const auto& [boxes, scores, score_sum] = heads[index];
        const int stride = strides[index];
        const int width = lb.dst_width / stride;
        const int height = lb.dst_height / stride;
        if (width <= 0 || height <= 0 || lb.dst_width % stride || lb.dst_height % stride ||
            !valid_tensor(boxes, width, height, dfl_bins * 4) ||
            !valid_tensor(scores, width, height, class_count) ||
            (score_sum.data && !valid_tensor(score_sum, width, height, 1))) {
            return false;
        }
        const bool quantized_scores = scores.type == TensorType::Int8;
        const int score_cutoff = quantized_scores ? integer_threshold(scores, conf_threshold_) : 0;
        // An independently quantized sum can round down. The exact class cutoff
        // below decides whether a candidate is accepted.
        const float sum_threshold = conf_threshold_ -
            (score_sum.type == TensorType::Int8 ? score_sum.scale : 0.0f) -
            (quantized_scores ? scores.scale : 0.0f);
        // When the conservative cutoff is nonpositive, the sum supplies no
        // useful bound. Let the class scores decide, including at zero.
        const bool filter_sum = score_sum.data && sum_threshold > 0.0f;
        const int sum_cutoff = filter_sum && score_sum.type == TensorType::Int8
                                   ? integer_threshold(score_sum, sum_threshold) : 0;

        const auto cells = static_cast<std::size_t>(width) * height;
        measured.cells += cells;
        const bool channel_first_i8 = quantized_scores && scores.layout == TensorLayout::Nchw;
        if (channel_first_i8) {
            reduce_i8_nchw_scores(scores, cells, best_i8_scores_and_classes_);
        }
        for (std::size_t cell = 0; cell < cells; ++cell) {
            if (filter_sum && (score_sum.type == TensorType::Int8
                    ? read_i8(score_sum, cell, 0) < sum_cutoff
                    : read_value(score_sum, cell, 0) < sum_threshold)) {
                continue;
            }
            ++measured.after_score_sum;
            int best_class = -1;
            float best_score = -1.0f;
            if (channel_first_i8) {
                const auto key = best_i8_scores_and_classes_[cell];
                const int value = (key >> class_bits) - 128;
                if (value >= score_cutoff) {
                    best_class = class_rank_mask - (key & class_rank_mask);
                    best_score = dequantize(scores, value);
                }
            } else if (quantized_scores) {
                int best_quantized = score_cutoff - 1;
                for (int c = 0; c < class_count; ++c) {
                    const int value = read_i8(scores, cell, c);
                    if (value > best_quantized) {
                        best_class = c;
                        best_quantized = value;
                    }
                }
                if (best_class >= 0) {
                    best_score = dequantize(scores, best_quantized);
                }
            } else {
                for (int c = 0; c < class_count; ++c) {
                    const float value = read_value(scores, cell, c);
                    if (value >= conf_threshold_ && value > best_score && std::isfinite(value)) {
                        best_class = c;
                        best_score = value;
                    }
                }
            }
            if (best_class < 0 || !std::isfinite(best_score)) {
                continue;
            }
            ++measured.after_confidence;

            const float x = static_cast<float>(cell % width) + 0.5f;
            const float y = static_cast<float>(cell / width) + 0.5f;
            Detection box{
                ((x - decode_distance(boxes, cell, 0)) * stride - lb.pad_x) / scale_x,
                ((y - decode_distance(boxes, cell, 1)) * stride - lb.pad_y) / scale_y,
                ((x + decode_distance(boxes, cell, 2)) * stride - lb.pad_x) / scale_x,
                ((y + decode_distance(boxes, cell, 3)) * stride - lb.pad_y) / scale_y,
                best_score, best_class,
            };
            box.x1 = std::clamp(box.x1, 0.0f, static_cast<float>(lb.src_width));
            box.y1 = std::clamp(box.y1, 0.0f, static_cast<float>(lb.src_height));
            box.x2 = std::clamp(box.x2, 0.0f, static_cast<float>(lb.src_width));
            box.y2 = std::clamp(box.y2, 0.0f, static_cast<float>(lb.src_height));
            if (box.x1 < box.x2 && box.y1 < box.y2) {
                candidates_.push_back(box);
            }
        }
    }

    std::stable_sort(candidates_.begin(), candidates_.end(), [](const Detection& a, const Detection& b) {
        return a.score > b.score;
    });
    for (const auto& box : candidates_) {
        const bool suppressed = std::any_of(out.begin(), out.end(), [&](const Detection& kept) {
            return kept.class_id == box.class_id && iou(kept, box) > nms_threshold_;
        });
        if (!suppressed) {
            out.push_back(box);
            if (max_det_ != 0 && out.size() == max_det_) {
                break;
            }
        }
    }
    if (counts) {
        measured.before_nms = candidates_.size();
        measured.after_nms = out.size();
        *counts = measured;
    }
    return true;
}

}  // namespace ev
