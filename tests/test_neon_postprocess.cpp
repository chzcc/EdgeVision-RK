#include "inference/yolo_postprocess.hpp"
#include "kernels/neon_postprocess.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

constexpr int kDflBins = 16;
constexpr int kBoxCh = kDflBins * 4;
constexpr int kClassCh = 80;
constexpr int kMaskCh = 32;
constexpr std::array<int, 3> kGridSizes{80, 40, 20};

void expect(bool cond, const std::string& msg) {
    if (!cond) {
        throw std::runtime_error(msg);
    }
}

float iou_of(const ev::Detection& a, const ev::Detection& b) {
    const float ix = std::max(0.0f, std::min(a.x2, b.x2) - std::max(a.x1, b.x1));
    const float iy = std::max(0.0f, std::min(a.y2, b.y2) - std::max(a.y1, b.y1));
    const float inter = ix * iy;
    const float area_a = std::max(0.0f, a.x2 - a.x1) * std::max(0.0f, a.y2 - a.y1);
    const float area_b = std::max(0.0f, b.x2 - b.x1) * std::max(0.0f, b.y2 - b.y1);
    const float denom = area_a + area_b - inter;
    return denom > 0.0f ? inter / denom : 0.0f;
}

// IEEE-754 float32 -> binary16 (round-to-nearest-even) for synthetic FP16 tensors.
std::uint16_t f32_to_fp16_bits(float value) {
    std::uint32_t bits = 0;
    std::memcpy(&bits, &value, sizeof(bits));
    const std::uint32_t sign = (bits >> 16) & 0x8000u;
    const std::uint32_t exp = (bits >> 23) & 0xffu;
    const std::uint32_t mant = bits & 0x7fffffu;

    if (exp == 0xffu) {
        if (mant == 0u) {
            return static_cast<std::uint16_t>(sign | 0x7c00u);
        }
        return static_cast<std::uint16_t>(sign | 0x7e00u | (mant >> 13));
    }

    const int new_exp = static_cast<int>(exp) - 127 + 15;
    if (new_exp >= 31) {
        return static_cast<std::uint16_t>(sign | 0x7c00u);
    }
    if (new_exp <= 0) {
        if (new_exp < -10) {
            return static_cast<std::uint16_t>(sign);
        }
        const std::uint32_t sig = mant | 0x800000u;
        const int shift = 14 - new_exp;
        std::uint32_t half_mant = sig >> shift;
        const std::uint32_t rem = sig & ((1u << shift) - 1u);
        const std::uint32_t half_bit = 1u << (shift - 1);
        if (rem > half_bit || (rem == half_bit && (half_mant & 1u) != 0u)) {
            ++half_mant;
        }
        return static_cast<std::uint16_t>(sign | half_mant);
    }

    std::uint32_t half_exp = static_cast<std::uint32_t>(new_exp);
    std::uint32_t half_mant = mant >> 13;
    const std::uint32_t rem = mant & 0x1fffu;
    if (rem > 0x1000u || (rem == 0x1000u && (half_mant & 1u) != 0u)) {
        ++half_mant;
        if (half_mant == 0x400u) {
            half_mant = 0u;
            ++half_exp;
            if (half_exp >= 31u) {
                return static_cast<std::uint16_t>(sign | 0x7c00u);
            }
        }
    }
    return static_cast<std::uint16_t>(sign | (half_exp << 10) | half_mant);
}

std::int8_t quantize_i8(float val, std::int32_t zp, float scale) {
    const double q = std::llround(static_cast<double>(val) / scale) + zp;
    const double clamped = std::clamp(q, -128.0, 127.0);
    return static_cast<std::int8_t>(clamped);
}

template <typename T>
void poison_nc1hwc2_padding(std::vector<std::uint8_t>& buf, int c, int h, int w, int c2, int w_stride, T poison) {
    const int c1 = (c + c2 - 1) / c2;
    for (int g = 0; g < c1; ++g) {
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w_stride; ++x) {
                for (int r = 0; r < c2; ++r) {
                    const int ch = g * c2 + r;
                    if (x >= w || ch >= c) {
                        const std::size_t idx =
                            (((static_cast<std::size_t>(g) * h + y) * w_stride + x) * c2 + r) * sizeof(T);
                        std::memcpy(buf.data() + idx, &poison, sizeof(T));
                    }
                }
            }
        }
    }
}

struct PlantedDetection {
    int head_idx = 0;
    int x = 0;
    int y = 0;
    int class_id = 0;
    float score = 0.0f;
    std::array<float, 4> dfl_mu{};
};

std::array<PlantedDetection, 3> make_planted_detections() {
    return {{
        {0, 25, 30, 0, 0.915f, {3.2f, 4.7f, 2.8f, 5.1f}},
        {1, 28, 20, 17, 0.805f, {2.4f, 3.6f, 4.2f, 2.9f}},
        {2, 12, 10, 67, 0.675f, {1.7f, 2.3f, 2.9f, 1.8f}},
    }};
}

void write_dfl_logits_f32(std::vector<float>& nchw, int h, int w, int cell_x, int cell_y,
                          const std::array<float, 4>& mus) {
    const std::size_t cells = static_cast<std::size_t>(h) * w;
    const std::size_t cell = static_cast<std::size_t>(cell_y) * w + cell_x;
    for (int side = 0; side < 4; ++side) {
        for (int bin = 0; bin < kDflBins; ++bin) {
            const float diff = static_cast<float>(bin) - mus[side];
            const float logit = 3.0f - 0.6f * diff * diff;
            nchw[static_cast<std::size_t>(side * kDflBins + bin) * cells + cell] = logit;
        }
    }
}

void compare_detections(const std::vector<ev::Detection>& a, const std::vector<ev::Detection>& b,
                        float max_score_diff, float min_iou, const char* label) {
    expect(a.size() == b.size(), std::string(label) + ": detection count mismatch (" +
                                       std::to_string(a.size()) + " vs " + std::to_string(b.size()) + ")");
    for (std::size_t i = 0; i < a.size(); ++i) {
        expect(a[i].class_id == b[i].class_id,
               std::string(label) + ": class_id mismatch at idx " + std::to_string(i));
        const float sdiff = std::abs(a[i].score - b[i].score);
        expect(sdiff < max_score_diff,
               std::string(label) + ": score diff " + std::to_string(sdiff) + " >= threshold");
        const float iou = iou_of(a[i], b[i]);
        expect(iou >= min_iou,
               std::string(label) + ": box IoU " + std::to_string(iou) + " < threshold");
    }
}

void test_int8_parity_and_mask_coeffs() {
    const ev::LetterboxInfo lb = ev::make_letterbox(1920, 1080, 640, 640);
    const auto planted = make_planted_detections();

    constexpr int kC2 = 16;
    constexpr int kStridePad = 7;
    constexpr std::int32_t kBoxZp = 30;
    constexpr float kBoxScale = 0.1f;
    constexpr std::int32_t kScoreZp = -128;
    constexpr float kScoreScale = 0.005f;
    constexpr std::int32_t kSumZp = -128;
    constexpr float kSumScale = 0.01f;
    constexpr std::int32_t kMaskZp = -11;
    constexpr float kMaskScale = 0.025f;

    std::array<std::vector<std::int8_t>, 3> nchw_boxes;
    std::array<std::vector<std::int8_t>, 3> nchw_scores;
    std::array<std::vector<std::int8_t>, 3> nchw_sums;
    std::array<std::vector<std::int8_t>, 3> nchw_masks;

    std::array<std::vector<std::uint8_t>, 3> nc1_boxes;
    std::array<std::vector<std::uint8_t>, 3> nc1_scores;
    std::array<std::vector<std::uint8_t>, 3> nc1_sums;
    std::array<std::vector<std::uint8_t>, 3> nc1_masks;

    std::array<ev::YoloHead, 3> ref_heads{};
    std::array<ev::NativeYoloHead, 3> native_heads{};
    std::array<std::array<float, kMaskCh>, 3> expected_coeffs{};

    for (std::size_t hi = 0; hi < 3; ++hi) {
        const int g = kGridSizes[hi];
        const std::size_t cells = static_cast<std::size_t>(g) * g;
        const int w_stride = g + kStridePad;

        std::vector<float> f32_boxes(static_cast<std::size_t>(kBoxCh) * cells, -9.0f);
        for (std::size_t cell = 0; cell < cells; ++cell) {
            for (int side = 0; side < 4; ++side) {
                f32_boxes[static_cast<std::size_t>(side * kDflBins) * cells + cell] = 2.0f;
            }
        }
        std::vector<float> f32_scores(static_cast<std::size_t>(kClassCh) * cells, 0.02f);
        std::vector<float> f32_sums(cells, 0.02f);
        // One near-threshold distractor cell that passes score_sum but fails class confidence.
        f32_scores[static_cast<std::size_t>(5) * cells + (1 * g + 1)] = 0.20f;
        f32_sums[1 * g + 1] = 0.27f;

        std::vector<std::int8_t> mask_q(static_cast<std::size_t>(kMaskCh) * cells, 0);

        for (std::size_t pi = 0; pi < planted.size(); ++pi) {
            const auto& p = planted[pi];
            if (p.head_idx != static_cast<int>(hi)) {
                continue;
            }
            const std::size_t cell = static_cast<std::size_t>(p.y) * g + p.x;
            write_dfl_logits_f32(f32_boxes, g, g, p.x, p.y, p.dfl_mu);
            f32_scores[static_cast<std::size_t>(p.class_id) * cells + cell] = p.score;
            f32_sums[cell] = p.score + 0.02f;

            for (int k = 0; k < kMaskCh; ++k) {
                const int q_val = -55 + static_cast<int>(pi) * 23 + k * 3;
                const std::int8_t q_clamped = static_cast<std::int8_t>(std::clamp(q_val, -128, 127));
                mask_q[static_cast<std::size_t>(k) * cells + cell] = q_clamped;
                expected_coeffs[pi][k] = static_cast<float>(q_clamped - kMaskZp) * kMaskScale;
            }
        }

        nchw_boxes[hi].resize(f32_boxes.size());
        for (std::size_t i = 0; i < f32_boxes.size(); ++i) {
            nchw_boxes[hi][i] = quantize_i8(f32_boxes[i], kBoxZp, kBoxScale);
        }
        nchw_scores[hi].resize(f32_scores.size());
        for (std::size_t i = 0; i < f32_scores.size(); ++i) {
            nchw_scores[hi][i] = quantize_i8(f32_scores[i], kScoreZp, kScoreScale);
        }
        nchw_sums[hi].resize(f32_sums.size());
        for (std::size_t i = 0; i < f32_sums.size(); ++i) {
            nchw_sums[hi][i] = quantize_i8(f32_sums[i], kSumZp, kSumScale);
        }
        nchw_masks[hi] = std::move(mask_q);

        nc1_boxes[hi] = ev::pack_nchw_to_nc1hwc2(nchw_boxes[hi].data(), kBoxCh, g, g, kC2, w_stride, 1);
        nc1_scores[hi] = ev::pack_nchw_to_nc1hwc2(nchw_scores[hi].data(), kClassCh, g, g, kC2, w_stride, 1);
        nc1_sums[hi] = ev::pack_nchw_to_nc1hwc2(nchw_sums[hi].data(), 1, g, g, kC2, w_stride, 1);
        nc1_masks[hi] = ev::pack_nchw_to_nc1hwc2(nchw_masks[hi].data(), kMaskCh, g, g, kC2, w_stride, 1);

        poison_nc1hwc2_padding<std::int8_t>(nc1_boxes[hi], kBoxCh, g, g, kC2, w_stride, 127);
        poison_nc1hwc2_padding<std::int8_t>(nc1_scores[hi], kClassCh, g, g, kC2, w_stride, 127);
        poison_nc1hwc2_padding<std::int8_t>(nc1_sums[hi], 1, g, g, kC2, w_stride, 127);
        poison_nc1hwc2_padding<std::int8_t>(nc1_masks[hi], kMaskCh, g, g, kC2, w_stride, 127);

        ref_heads[hi] = {
            {nchw_boxes[hi].data(), nchw_boxes[hi].size(), g, g, kBoxCh, ev::TensorType::Int8,
             ev::TensorLayout::Nchw, kBoxZp, kBoxScale},
            {nchw_scores[hi].data(), nchw_scores[hi].size(), g, g, kClassCh, ev::TensorType::Int8,
             ev::TensorLayout::Nchw, kScoreZp, kScoreScale},
            {nchw_sums[hi].data(), nchw_sums[hi].size(), g, g, 1, ev::TensorType::Int8,
             ev::TensorLayout::Nchw, kSumZp, kSumScale},
        };

        native_heads[hi] = {
            {nc1_boxes[hi].data(), nc1_boxes[hi].size(), kBoxCh / kC2, g, g, kC2, kBoxCh, w_stride,
             ev::TensorType::Int8, ev::TensorLayout::Nc1hwc2, kBoxZp, kBoxScale},
            {nc1_scores[hi].data(), nc1_scores[hi].size(), kClassCh / kC2, g, g, kC2, kClassCh, w_stride,
             ev::TensorType::Int8, ev::TensorLayout::Nc1hwc2, kScoreZp, kScoreScale},
            {nc1_sums[hi].data(), nc1_sums[hi].size(), 1, g, g, kC2, 1, w_stride,
             ev::TensorType::Int8, ev::TensorLayout::Nc1hwc2, kSumZp, kSumScale},
            {nc1_masks[hi].data(), nc1_masks[hi].size(), kMaskCh / kC2, g, g, kC2, kMaskCh, w_stride,
             ev::TensorType::Int8, ev::TensorLayout::Nc1hwc2, kMaskZp, kMaskScale},
        };
    }

    ev::YoloPostProcess ref_dec(0.25f, 0.45f, 0);
    ev::NativeYoloPostProcess scalar_dec(0.25f, 0.45f, 0, ev::PostprocessBackend::Scalar);
    ev::NativeYoloPostProcess neon_dec(0.25f, 0.45f, 0, ev::PostprocessBackend::Neon);

#if defined(__aarch64__)
    expect(!scalar_dec.using_neon(), "Scalar backend should report using_neon() == false");
    expect(neon_dec.using_neon(), "Neon backend should report using_neon() == true on aarch64");
#endif

    std::vector<ev::Detection> out_ref, out_scalar, out_neon;
    ev::PostprocessCounts cnt_ref, cnt_scalar, cnt_neon;

    expect(ref_dec.run(ref_heads, lb, out_ref, &cnt_ref), "YoloPostProcess INT8 run failed");
    expect(scalar_dec.run(native_heads, lb, out_scalar, &cnt_scalar),
           "NativeYoloPostProcess(Scalar) INT8 run failed");
    expect(neon_dec.run(native_heads, lb, out_neon, &cnt_neon),
           "NativeYoloPostProcess(Neon) INT8 run failed");

    expect(out_ref.size() == 3, "Expected exactly 3 INT8 detections, got " + std::to_string(out_ref.size()));
    for (std::size_t i = 0; i < 3; ++i) {
        expect(out_ref[i].class_id == planted[i].class_id,
               "Planted class_id mismatch at sorted rank " + std::to_string(i));
    }
    expect(cnt_ref.cells == 8400 && cnt_scalar.cells == 8400 && cnt_neon.cells == 8400,
           "Total cell count mismatch");
    expect(cnt_ref.after_confidence == 3 && cnt_scalar.after_confidence == 3 && cnt_neon.after_confidence == 3,
           "after_confidence count mismatch");
    expect(cnt_ref.after_score_sum == cnt_scalar.after_score_sum &&
               cnt_scalar.after_score_sum == cnt_neon.after_score_sum,
           "after_score_sum count mismatch across decoders");

    compare_detections(out_ref, out_scalar, 1e-5f, 0.9999f, "INT8 Ref vs NativeScalar");
    compare_detections(out_ref, out_neon, 1e-5f, 0.9999f, "INT8 Ref vs NativeNeon");
    compare_detections(out_scalar, out_neon, 1e-5f, 0.9999f, "INT8 NativeScalar vs NativeNeon");

    // Verify run_seg() extracts exact dequantized 32 mask coefficients on both Scalar and Neon.
    std::vector<ev::SegDetection> seg_scalar, seg_neon;
    expect(scalar_dec.run_seg(native_heads, lb, seg_scalar), "run_seg(Scalar) failed");
    expect(neon_dec.run_seg(native_heads, lb, seg_neon), "run_seg(Neon) failed");
    expect(seg_scalar.size() == 3 && seg_neon.size() == 3, "run_seg detection count mismatch");

    for (std::size_t i = 0; i < 3; ++i) {
        expect(seg_scalar[i].box.class_id == planted[i].class_id &&
                   seg_neon[i].box.class_id == planted[i].class_id,
               "Seg class_id mismatch");
        expect(iou_of(seg_scalar[i].box, out_ref[i]) >= 0.9999f &&
                   iou_of(seg_neon[i].box, out_ref[i]) >= 0.9999f,
               "Seg box IoU mismatch");
        for (int k = 0; k < kMaskCh; ++k) {
            const float diff_s = std::abs(seg_scalar[i].mask_coeff[k] - expected_coeffs[i][k]);
            const float diff_n = std::abs(seg_neon[i].mask_coeff[k] - expected_coeffs[i][k]);
            expect(diff_s <= 1e-6f && diff_n <= 1e-6f,
                   "Seg mask coeff mismatch at det " + std::to_string(i) + " ch " + std::to_string(k));
        }
    }

    // Negative check: missing mask_coeff must make run_seg() return false cleanly.
    auto bad_heads = native_heads;
    bad_heads[1].mask_coeff = {};
    expect(!neon_dec.run_seg(bad_heads, lb, seg_neon) && seg_neon.empty(),
           "run_seg must fail when mask_coeff is missing");
}

void test_fp16_parity() {
    const ev::LetterboxInfo lb = ev::make_letterbox(1920, 1080, 640, 640);
    const auto planted = make_planted_detections();

    constexpr int kC2 = 8;
    constexpr int kStridePad = 5;

    std::array<std::vector<std::uint16_t>, 3> nchw_boxes;
    std::array<std::vector<std::uint16_t>, 3> nchw_scores;
    std::array<std::vector<std::uint8_t>, 3> nc1_boxes;
    std::array<std::vector<std::uint8_t>, 3> nc1_scores;
    std::array<ev::NativeYoloHead, 3> native_heads{};

    const std::uint16_t fp16_poison = f32_to_fp16_bits(999.0f);

    for (std::size_t hi = 0; hi < 3; ++hi) {
        const int g = kGridSizes[hi];
        const std::size_t cells = static_cast<std::size_t>(g) * g;
        const int w_stride = g + kStridePad;

        std::vector<float> f32_boxes(static_cast<std::size_t>(kBoxCh) * cells, -8.0f);
        for (std::size_t cell = 0; cell < cells; ++cell) {
            for (int side = 0; side < 4; ++side) {
                f32_boxes[static_cast<std::size_t>(side * kDflBins) * cells + cell] = 2.0f;
            }
        }
        std::vector<float> f32_scores(static_cast<std::size_t>(kClassCh) * cells, 0.01f);

        for (const auto& p : planted) {
            if (p.head_idx != static_cast<int>(hi)) {
                continue;
            }
            const std::size_t cell = static_cast<std::size_t>(p.y) * g + p.x;
            write_dfl_logits_f32(f32_boxes, g, g, p.x, p.y, p.dfl_mu);
            f32_scores[static_cast<std::size_t>(p.class_id) * cells + cell] = p.score;
        }

        nchw_boxes[hi].resize(f32_boxes.size());
        for (std::size_t i = 0; i < f32_boxes.size(); ++i) {
            nchw_boxes[hi][i] = f32_to_fp16_bits(f32_boxes[i]);
        }
        nchw_scores[hi].resize(f32_scores.size());
        for (std::size_t i = 0; i < f32_scores.size(); ++i) {
            nchw_scores[hi][i] = f32_to_fp16_bits(f32_scores[i]);
        }

        nc1_boxes[hi] = ev::pack_nchw_to_nc1hwc2(nchw_boxes[hi].data(), kBoxCh, g, g, kC2, w_stride,
                                                 sizeof(std::uint16_t));
        nc1_scores[hi] = ev::pack_nchw_to_nc1hwc2(nchw_scores[hi].data(), kClassCh, g, g, kC2, w_stride,
                                                  sizeof(std::uint16_t));

        poison_nc1hwc2_padding<std::uint16_t>(nc1_boxes[hi], kBoxCh, g, g, kC2, w_stride, fp16_poison);
        poison_nc1hwc2_padding<std::uint16_t>(nc1_scores[hi], kClassCh, g, g, kC2, w_stride, fp16_poison);

        native_heads[hi] = {
            {nc1_boxes[hi].data(), nc1_boxes[hi].size(), kBoxCh / kC2, g, g, kC2, kBoxCh, w_stride,
             ev::TensorType::Float16, ev::TensorLayout::Nc1hwc2, 0, 1.0f},
            {nc1_scores[hi].data(), nc1_scores[hi].size(), kClassCh / kC2, g, g, kC2, kClassCh, w_stride,
             ev::TensorType::Float16, ev::TensorLayout::Nc1hwc2, 0, 1.0f},
            {},  // Optional score_sum omitted.
            {},
        };
    }

    ev::NativeYoloPostProcess scalar_dec(0.25f, 0.45f, 0, ev::PostprocessBackend::Scalar);
    ev::NativeYoloPostProcess neon_dec(0.25f, 0.45f, 0, ev::PostprocessBackend::Neon);

    std::vector<ev::Detection> out_scalar, out_neon;
    expect(scalar_dec.run(native_heads, lb, out_scalar), "NativeYoloPostProcess(Scalar) FP16 run failed");
    expect(neon_dec.run(native_heads, lb, out_neon), "NativeYoloPostProcess(Neon) FP16 run failed");
    expect(out_scalar.size() == 3, "Expected 3 FP16 detections, got " + std::to_string(out_scalar.size()));
    for (std::size_t i = 0; i < 3; ++i) {
        expect(out_scalar[i].class_id == planted[i].class_id,
               "FP16 class_id mismatch at sorted rank " + std::to_string(i));
    }
    compare_detections(out_scalar, out_neon, 1e-3f, 0.999f, "FP16 NativeScalar vs NativeNeon");
}

}  // namespace

int main() {
    try {
        test_int8_parity_and_mask_coeffs();
        test_fp16_parity();
    } catch (const std::exception& err) {
        std::cerr << "test_neon_postprocess FAILED: " << err.what() << '\n';
        return EXIT_FAILURE;
    }
    std::cout << "test_neon_postprocess PASSED\n";
    return EXIT_SUCCESS;
}
