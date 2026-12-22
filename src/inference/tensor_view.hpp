#pragma once

#include "inference/detection.hpp"
#include "preprocess/letterbox.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

enum class TensorType { Int8, Float16, Float32 };
enum class TensorLayout { Nchw, Nhwc, Nc1hwc2 };
enum class PostprocessBackend { Auto, Scalar, Neon };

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

// Describes an RKNN hardware-native tensor buffer (primarily NC1HWC2).
// For NC1HWC2, element (c, h, w) with c1 = c / c2 and c2_idx = c % c2 lives at:
//   index = (((c1 * h_dim + h) * w_stride) + w) * c2 + c2_idx
// When layout is Nchw or Nhwc, c1 == valid_channels, c2 == 1, and w_stride == w
// (unless w_stride > w for padded rows).
struct NativeTensorView {
    const void* data = nullptr;
    std::size_t bytes = 0;
    int c1 = 0;
    int h = 0;
    int w = 0;
    int c2 = 1;
    int valid_channels = 0;
    int w_stride = 0;
    TensorType type = TensorType::Int8;
    TensorLayout layout = TensorLayout::Nc1hwc2;
    std::int32_t zero_point = 0;
    float scale = 1.0f;
};

// Rockchip YOLOv8 split head with 4×16 DFL logits, sigmoid class scores,
// and an optional clipped sum of scores as a prefilter.
struct YoloHead {
    TensorView boxes;
    TensorView scores;
    TensorView score_sum;
};

// Native zero-copy head (supports NC1HWC2 directly without rknn_outputs_get repack).
struct NativeYoloHead {
    NativeTensorView boxes;
    NativeTensorView scores;
    NativeTensorView score_sum;
    NativeTensorView mask_coeff;  // Optional: 32-channel mask coefficients for YOLOv8-seg.
};

struct PostprocessCounts {
    std::size_t cells = 0;
    std::size_t after_score_sum = 0;
    std::size_t after_confidence = 0;
    std::size_t before_nms = 0;
    std::size_t after_nms = 0;
};

struct SegDetection {
    Detection box;
    std::array<float, 32> mask_coeff{};
};

}  // namespace ev
