#include "kernels/neon_postprocess.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <limits>

#if defined(__aarch64__)
#include <arm_neon.h>
#endif

namespace ev {
namespace {

constexpr int kDflBins = 16;
constexpr int kClassCount = 80;
constexpr int kMaskCoeffs = 32;
constexpr std::array<int, 3> kStrides{8, 16, 32};

inline std::size_t elem_size_of(TensorType type) {
    switch (type) {
        case TensorType::Int8:
            return sizeof(std::int8_t);
        case TensorType::Float16:
            return sizeof(std::uint16_t);
        case TensorType::Float32:
            return sizeof(float);
    }
    return sizeof(float);
}

inline bool valid_native_tensor(const NativeTensorView& t, int h, int w, int channels) {
    if (!t.data || t.h != h || t.w != w || t.valid_channels != channels || t.c2 <= 0 || t.c1 <= 0) {
        return false;
    }
    if (t.w_stride < t.w) {
        return false;
    }
    if (t.layout == TensorLayout::Nc1hwc2) {
        if (t.c1 * t.c2 < channels) {
            return false;
        }
    } else if (t.c1 != channels || t.c2 != 1) {
        return false;
    }
    if (t.type == TensorType::Int8) {
        if (!std::isfinite(t.scale) || t.scale <= 0.0f || t.zero_point < -128 || t.zero_point > 127) {
            return false;
        }
    }
    const std::size_t needed =
        static_cast<std::size_t>(t.c1) * static_cast<std::size_t>(t.h) *
        static_cast<std::size_t>(t.w_stride) * static_cast<std::size_t>(t.c2) * elem_size_of(t.type);
    return t.bytes >= needed;
}

inline std::size_t native_index(const NativeTensorView& t, int c, int h, int w) {
    if (t.layout == TensorLayout::Nc1hwc2) {
        const int c1 = c / t.c2;
        const int c2_idx = c % t.c2;
        return ((static_cast<std::size_t>(c1) * t.h + h) * t.w_stride + w) * t.c2 + c2_idx;
    }
    if (t.layout == TensorLayout::Nhwc) {
        return (static_cast<std::size_t>(h) * t.w_stride + w) * t.valid_channels + c;
    }
    return (static_cast<std::size_t>(c) * t.h + h) * t.w_stride + w;
}

inline float dequant_i8(const NativeTensorView& t, int q) {
    return static_cast<float>(q - t.zero_point) * t.scale;
}

inline int compute_i8_cutoff(const NativeTensorView& t, float threshold) {
    const double cutoff = std::ceil(static_cast<double>(threshold) / t.scale) + t.zero_point;
    int result = static_cast<int>(std::clamp(cutoff, -128.0, 128.0));
    if (result > -128 && dequant_i8(t, result - 1) >= threshold) {
        --result;
    } else if (result < 128 && dequant_i8(t, result) < threshold) {
        ++result;
    }
    return result;
}

inline float read_native_f32(const NativeTensorView& t, int c, int h, int w) {
    const std::size_t idx = native_index(t, c, h, w);
    const auto* raw = static_cast<const std::uint8_t*>(t.data);
    if (t.type == TensorType::Int8) {
        return dequant_i8(t, static_cast<const std::int8_t*>(t.data)[idx]);
    }
    if (t.type == TensorType::Float16) {
        std::uint16_t bits = 0;
        std::memcpy(&bits, raw + idx * sizeof(bits), sizeof(bits));
        return fp16_bits_to_f32(bits);
    }
    float val = 0.0f;
    std::memcpy(&val, raw + idx * sizeof(val), sizeof(val));
    return val;
}

inline int read_native_i8(const NativeTensorView& t, int c, int h, int w) {
    return static_cast<const std::int8_t*>(t.data)[native_index(t, c, h, w)];
}

inline float iou_of(const Detection& a, const Detection& b) {
    const float ix = std::max(0.0f, std::min(a.x2, b.x2) - std::max(a.x1, b.x1));
    const float iy = std::max(0.0f, std::min(a.y2, b.y2) - std::max(a.y1, b.y1));
    const float inter = ix * iy;
    const float area_a = (a.x2 - a.x1) * (a.y2 - a.y1);
    const float area_b = (b.x2 - b.x1) * (b.y2 - b.y1);
    const float denom = area_a + area_b - inter;
    return denom > 0.0f ? inter / denom : 0.0f;
}

float decode_dfl_scalar(const NativeTensorView& boxes, int h, int w, int side) {
    std::array<float, kDflBins> logits{};
    const int base_c = side * kDflBins;
    for (int bin = 0; bin < kDflBins; ++bin) {
        const float v = read_native_f32(boxes, base_c + bin, h, w);
        if (!std::isfinite(v)) {
            return std::numeric_limits<float>::quiet_NaN();
        }
        logits[bin] = v;
    }
    const float largest = *std::max_element(logits.begin(), logits.end());
    float total = 0.0f;
    float weighted = 0.0f;
    for (int bin = 0; bin < kDflBins; ++bin) {
        const float weight = std::exp(logits[bin] - largest);
        total += weight;
        weighted += weight * static_cast<float>(bin);
    }
    return weighted / total;
}

#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
inline float32x4_t load_fp16x4_to_f32(const std::uint16_t* ptr) {
    float16x4_t h4;
    std::memcpy(&h4, ptr, sizeof(h4));
    return vcvt_f32_f16(h4);
}
#endif

#if defined(__aarch64__)
// Fast accurate exp(x) for x in [-88, 0] via Schraudolph/polynomial range reduction (max rel err < 1e-6).
inline float32x4_t fast_exp_neg_f32x4(float32x4_t x) {
    const float32x4_t min_x = vdupq_n_f32(-87.0f);
    x = vmaxq_f32(x, min_x);
    const float32x4_t log2e = vdupq_n_f32(1.4426950408889634f);
    const float32x4_t ln2_hi = vdupq_n_f32(0.693145751953125f);
    const float32x4_t ln2_lo = vdupq_n_f32(1.428606765330187e-6f);
    float32x4_t z = vrndnq_f32(vmulq_f32(x, log2e));
    float32x4_t r = vfmsq_f32(x, z, ln2_hi);
    r = vfmsq_f32(r, z, ln2_lo);

    // Degree-5 Taylor polynomial for exp(r), |r| <= ln(2)/2
    float32x4_t p = vdupq_n_f32(1.0f / 120.0f);
    p = vfmaq_f32(vdupq_n_f32(1.0f / 24.0f), p, r);
    p = vfmaq_f32(vdupq_n_f32(1.0f / 6.0f), p, r);
    p = vfmaq_f32(vdupq_n_f32(0.5f), p, r);
    p = vfmaq_f32(vdupq_n_f32(1.0f), p, r);
    p = vfmaq_f32(vdupq_n_f32(1.0f), p, r);

    int32x4_t n = vcvtq_s32_f32(z);
    int32x4_t pow2n = vshlq_n_s32(vaddq_s32(n, vdupq_n_s32(127)), 23);
    return vmulq_f32(p, vreinterpretq_f32_s32(pow2n));
}

inline float dfl_softmax_neon(float32x4_t v0, float32x4_t v1, float32x4_t v2, float32x4_t v3) {
    float32x4_t vmax4 = vmaxq_f32(vmaxq_f32(v0, v1), vmaxq_f32(v2, v3));
    const float max_val = vmaxvq_f32(vmax4);
    if (!std::isfinite(max_val)) {
        return std::numeric_limits<float>::quiet_NaN();
    }
    const float32x4_t m = vdupq_n_f32(max_val);
    const float32x4_t e0 = fast_exp_neg_f32x4(vsubq_f32(v0, m));
    const float32x4_t e1 = fast_exp_neg_f32x4(vsubq_f32(v1, m));
    const float32x4_t e2 = fast_exp_neg_f32x4(vsubq_f32(v2, m));
    const float32x4_t e3 = fast_exp_neg_f32x4(vsubq_f32(v3, m));

    const float32x4_t sum4 = vaddq_f32(vaddq_f32(e0, e1), vaddq_f32(e2, e3));
    const float32x4_t b0 = {0.f, 1.f, 2.f, 3.f};
    const float32x4_t b1 = {4.f, 5.f, 6.f, 7.f};
    const float32x4_t b2 = {8.f, 9.f, 10.f, 11.f};
    const float32x4_t b3 = {12.f, 13.f, 14.f, 15.f};
    float32x4_t wsum4 = vmulq_f32(e0, b0);
    wsum4 = vfmaq_f32(wsum4, e1, b1);
    wsum4 = vfmaq_f32(wsum4, e2, b2);
    wsum4 = vfmaq_f32(wsum4, e3, b3);
    const float total = vaddvq_f32(sum4);
    return total > 0.0f ? vaddvq_f32(wsum4) / total : std::numeric_limits<float>::quiet_NaN();
}

float decode_dfl_neon(const NativeTensorView& boxes, int h, int w, int side) {
    if (boxes.layout == TensorLayout::Nc1hwc2 && boxes.type == TensorType::Int8 && boxes.c2 == 16) {
        const std::size_t off = (static_cast<std::size_t>(side) * boxes.h + h) * boxes.w_stride * 16 +
                                static_cast<std::size_t>(w) * 16;
        const int8x16_t raw = vld1q_s8(static_cast<const std::int8_t*>(boxes.data) + off);
        const int16x8_t lo16 = vsubq_s16(vmovl_s8(vget_low_s8(raw)), vdupq_n_s16(static_cast<std::int16_t>(boxes.zero_point)));
        const int16x8_t hi16 = vsubq_s16(vmovl_s8(vget_high_s8(raw)), vdupq_n_s16(static_cast<std::int16_t>(boxes.zero_point)));
        const float32x4_t s = vdupq_n_f32(boxes.scale);
        const float32x4_t v0 = vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(lo16))), s);
        const float32x4_t v1 = vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(lo16))), s);
        const float32x4_t v2 = vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(hi16))), s);
        const float32x4_t v3 = vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(hi16))), s);
        return dfl_softmax_neon(v0, v1, v2, v3);
    }
#if defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    if (boxes.layout == TensorLayout::Nc1hwc2 && boxes.type == TensorType::Float16 && boxes.c2 == 8) {
        const auto* base = static_cast<const std::uint16_t*>(boxes.data);
        const int c1_0 = side * 2;
        const int c1_1 = side * 2 + 1;
        const std::size_t off0 = (static_cast<std::size_t>(c1_0) * boxes.h + h) * boxes.w_stride * 8 +
                                 static_cast<std::size_t>(w) * 8;
        const std::size_t off1 = (static_cast<std::size_t>(c1_1) * boxes.h + h) * boxes.w_stride * 8 +
                                 static_cast<std::size_t>(w) * 8;
        const float32x4_t v0 = load_fp16x4_to_f32(base + off0);
        const float32x4_t v1 = load_fp16x4_to_f32(base + off0 + 4);
        const float32x4_t v2 = load_fp16x4_to_f32(base + off1);
        const float32x4_t v3 = load_fp16x4_to_f32(base + off1 + 4);
        return dfl_softmax_neon(v0, v1, v2, v3);
    }
#endif
    return decode_dfl_scalar(boxes, h, w, side);
}

// Fast argmax over 80 classes in INT8 NC1HWC2 (c1=5, c2=16) for a single cell (h, w).
inline bool scan_i8_nc1hwc2_c2_16_neon(const std::int8_t* data, int h_dim, int w_stride,
                                       int h, int w, int cutoff, int& best_class, int& best_q) {
    const std::size_t hw_off = (static_cast<std::size_t>(h) * w_stride + w) * 16;
    const std::size_t c1_step = static_cast<std::size_t>(h_dim) * w_stride * 16;
    const std::int8_t* ptr = data + hw_off;

    // Load 5 contiguous 16-byte slices covering classes [0..79].
    const int8x16_t v0 = vld1q_s8(ptr);
    const int8x16_t v1 = vld1q_s8(ptr + c1_step);
    const int8x16_t v2 = vld1q_s8(ptr + c1_step * 2);
    const int8x16_t v3 = vld1q_s8(ptr + c1_step * 3);
    const int8x16_t v4 = vld1q_s8(ptr + c1_step * 4);

    const int8x16_t mx = vmaxq_s8(vmaxq_s8(vmaxq_s8(v0, v1), vmaxq_s8(v2, v3)), v4);
    const int max_val = static_cast<int>(vmaxvq_s8(mx));
    if (max_val < cutoff) {
        return false;
    }

    best_q = max_val;
    best_class = -1;
    const int8_t target = static_cast<int8_t>(max_val);
    const std::array<int8x16_t, 5> vecs{v0, v1, v2, v3, v4};
    for (int c1 = 0; c1 < 5; ++c1) {
        const uint8x16_t eq = vceqq_s8(vecs[c1], vdupq_n_s8(target));
        if (vmaxvq_u8(eq) != 0) {
            alignas(16) std::uint8_t mask[16];
            vst1q_u8(mask, eq);
            for (int lane = 0; lane < 16; ++lane) {
                if (mask[lane]) {
                    best_class = c1 * 16 + lane;
                    return true;
                }
            }
        }
    }
    return false;
}

#if defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
// Fast argmax over 80 classes in FP16 NC1HWC2 (c1=10, c2=8) for a single cell (h, w).
inline bool scan_fp16_nc1hwc2_c2_8_neon(const std::uint16_t* data, int h_dim, int w_stride,
                                        int h, int w, float conf_thresh, int& best_class, float& best_score) {
    const std::size_t hw_off = (static_cast<std::size_t>(h) * w_stride + w) * 8;
    const std::size_t c1_step = static_cast<std::size_t>(h_dim) * w_stride * 8;
    const std::uint16_t* ptr = data + hw_off;

    // Early max reduction in FP16 vector domain before touching float32 or lanes.
    float16x8_t max_h = vdupq_n_f16(static_cast<__fp16>(-65504.0f));
    for (int c1 = 0; c1 < 10; ++c1) {
        float16x8_t v;
        std::memcpy(&v, ptr + static_cast<std::size_t>(c1) * c1_step, sizeof(v));
        max_h = vmaxq_f16(max_h, v);
    }
    const float32x4_t m_lo = vcvt_f32_f16(vget_low_f16(max_h));
    const float32x4_t m_hi = vcvt_f32_f16(vget_high_f16(max_h));
    const float rough_max = vmaxvq_f32(vmaxq_f32(m_lo, m_hi));
    if (rough_max < conf_thresh) {
        return false;
    }

    best_class = -1;
    best_score = -1.0f;
    for (int c1 = 0; c1 < 10; ++c1) {
        const std::uint16_t* slice = ptr + static_cast<std::size_t>(c1) * c1_step;
        const float32x4_t lo = load_fp16x4_to_f32(slice);
        const float32x4_t hi = load_fp16x4_to_f32(slice + 4);
        const float slice_max = vmaxvq_f32(vmaxq_f32(lo, hi));
        if (slice_max >= conf_thresh && slice_max > best_score) {
            alignas(16) float vals[8];
            vst1q_f32(vals, lo);
            vst1q_f32(vals + 4, hi);
            for (int lane = 0; lane < 8; ++lane) {
                const float v = vals[lane];
                if (std::isfinite(v) && v >= conf_thresh && v > best_score) {
                    best_score = v;
                    best_class = c1 * 8 + lane;
                }
            }
        }
    }
    return best_class >= 0;
}
#endif
#endif  // __aarch64__

void read_mask_coeffs(const NativeTensorView& mc, int h, int w, std::array<float, kMaskCoeffs>& out) {
#if defined(__aarch64__)
    if (mc.layout == TensorLayout::Nc1hwc2 && mc.type == TensorType::Int8 && mc.c2 == 16 && mc.c1 >= 2) {
        const std::size_t hw_off = (static_cast<std::size_t>(h) * mc.w_stride + w) * 16;
        const std::size_t c1_step = static_cast<std::size_t>(mc.h) * mc.w_stride * 16;
        const auto* base = static_cast<const std::int8_t*>(mc.data) + hw_off;
        const float32x4_t scale_v = vdupq_n_f32(mc.scale);
        const int16x8_t zp_v = vdupq_n_s16(static_cast<std::int16_t>(mc.zero_point));
        for (int c1 = 0; c1 < 2; ++c1) {
            const int8x16_t raw = vld1q_s8(base + c1 * c1_step);
            const int16x8_t lo = vsubq_s16(vmovl_s8(vget_low_s8(raw)), zp_v);
            const int16x8_t hi = vsubq_s16(vmovl_s8(vget_high_s8(raw)), zp_v);
            vst1q_f32(out.data() + c1 * 16 + 0, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(lo))), scale_v));
            vst1q_f32(out.data() + c1 * 16 + 4, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(lo))), scale_v));
            vst1q_f32(out.data() + c1 * 16 + 8, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(hi))), scale_v));
            vst1q_f32(out.data() + c1 * 16 + 12, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(hi))), scale_v));
        }
        return;
    }
#if defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    if (mc.layout == TensorLayout::Nc1hwc2 && mc.type == TensorType::Float16 && mc.c2 == 8 && mc.c1 >= 4) {
        const std::size_t hw_off = (static_cast<std::size_t>(h) * mc.w_stride + w) * 8;
        const std::size_t c1_step = static_cast<std::size_t>(mc.h) * mc.w_stride * 8;
        const auto* base = static_cast<const std::uint16_t*>(mc.data) + hw_off;
        for (int c1 = 0; c1 < 4; ++c1) {
            vst1q_f32(out.data() + c1 * 8, load_fp16x4_to_f32(base + c1 * c1_step));
            vst1q_f32(out.data() + c1 * 8 + 4, load_fp16x4_to_f32(base + c1 * c1_step + 4));
        }
        return;
    }
#endif
#endif
    for (int k = 0; k < kMaskCoeffs; ++k) {
        out[k] = read_native_f32(mc, k, h, w);
    }
}

}  // namespace

float fp16_bits_to_f32(std::uint16_t bits) {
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

std::vector<std::uint8_t> pack_nchw_to_nc1hwc2(const void* src, int c, int h, int w,
                                                int c2, int w_stride, std::size_t elem_size) {
    const int c1 = (c + c2 - 1) / c2;
    const std::size_t total =
        static_cast<std::size_t>(c1) * h * w_stride * c2 * elem_size;
    std::vector<std::uint8_t> dst(total, 0);
    const auto* in = static_cast<const std::uint8_t*>(src);
    for (int ch = 0; ch < c; ++ch) {
        const int g = ch / c2;
        const int r = ch % c2;
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                const std::size_t s_off = ((static_cast<std::size_t>(ch) * h + y) * w + x) * elem_size;
                const std::size_t d_off = (((static_cast<std::size_t>(g) * h + y) * w_stride + x) * c2 + r) * elem_size;
                std::memcpy(dst.data() + d_off, in + s_off, elem_size);
            }
        }
    }
    return dst;
}

NativeYoloPostProcess::NativeYoloPostProcess(float conf_threshold, float nms_threshold,
                                             std::size_t max_det, PostprocessBackend backend)
    : conf_threshold_(conf_threshold), nms_threshold_(nms_threshold), max_det_(max_det), backend_(backend) {}

bool NativeYoloPostProcess::using_neon() const {
#if defined(__aarch64__)
    return backend_ != PostprocessBackend::Scalar;
#else
    return false;
#endif
}

bool NativeYoloPostProcess::run(const std::array<NativeYoloHead, 3>& heads, const LetterboxInfo& lb,
                                std::vector<Detection>& out, PostprocessCounts* counts) {
    out.clear();
    std::vector<SegDetection> dummy;
    candidates_.clear();
    PostprocessCounts measured;
    if (counts) *counts = {};

    if (lb.src_width <= 0 || lb.src_height <= 0 || lb.dst_width <= 0 || lb.dst_height <= 0 ||
        !std::isfinite(lb.scale) || lb.scale <= 0.0f ||
        !(conf_threshold_ >= 0.0f && conf_threshold_ <= 1.0f && nms_threshold_ >= 0.0f && nms_threshold_ <= 1.0f)) {
        return false;
    }

    const float scale_x = lb.resized_width > 0 ? static_cast<float>(lb.resized_width) / lb.src_width : lb.scale;
    const float scale_y = lb.resized_height > 0 ? static_cast<float>(lb.resized_height) / lb.src_height : lb.scale;
    const bool use_neon = using_neon();

    for (std::size_t hi = 0; hi < heads.size(); ++hi) {
        const auto& head = heads[hi];
        const int stride = kStrides[hi];
        const int width = lb.dst_width / stride;
        const int height = lb.dst_height / stride;
        if (width <= 0 || height <= 0 || lb.dst_width % stride || lb.dst_height % stride ||
            !valid_native_tensor(head.boxes, height, width, kDflBins * 4) ||
            !valid_native_tensor(head.scores, height, width, kClassCount) ||
            (head.score_sum.data && !valid_native_tensor(head.score_sum, height, width, 1))) {
            return false;
        }

        const bool q_scores = head.scores.type == TensorType::Int8;
        const int score_cutoff = q_scores ? compute_i8_cutoff(head.scores, conf_threshold_) : 0;
        const float sum_threshold = conf_threshold_ -
            (head.score_sum.type == TensorType::Int8 ? head.score_sum.scale : 0.0f) -
            (q_scores ? head.scores.scale : 0.0f);
        const bool filter_sum = head.score_sum.data && sum_threshold > 0.0f;
        const int sum_cutoff = filter_sum && head.score_sum.type == TensorType::Int8
                                   ? compute_i8_cutoff(head.score_sum, sum_threshold) : 0;

        measured.cells += static_cast<std::size_t>(width) * height;
#if defined(__aarch64__)
        const bool fast_i8_nc1 = use_neon && q_scores &&
                                 head.scores.layout == TensorLayout::Nc1hwc2 &&
                                 head.scores.c2 == 16 && head.scores.c1 >= 5;
#if defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
        const bool fast_fp16_nc1 = use_neon && head.scores.type == TensorType::Float16 &&
                                   head.scores.layout == TensorLayout::Nc1hwc2 &&
                                   head.scores.c2 == 8 && head.scores.c1 >= 10;
#endif
#endif

        for (int y = 0; y < height; ++y) {
            for (int x = 0; x < width; ++x) {
                if (filter_sum) {
                    const bool skip = head.score_sum.type == TensorType::Int8
                        ? read_native_i8(head.score_sum, 0, y, x) < sum_cutoff
                        : read_native_f32(head.score_sum, 0, y, x) < sum_threshold;
                    if (skip) continue;
                }
                ++measured.after_score_sum;

                int best_class = -1;
                float best_score = -1.0f;
                bool handled = false;
#if defined(__aarch64__)
                if (fast_i8_nc1) {
                    int best_q = -129;
                    if (scan_i8_nc1hwc2_c2_16_neon(static_cast<const std::int8_t*>(head.scores.data),
                                                   height, head.scores.w_stride, y, x,
                                                   score_cutoff, best_class, best_q)) {
                        best_score = dequant_i8(head.scores, best_q);
                    }
                    handled = true;
                }
#if defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
                else if (fast_fp16_nc1) {
                    scan_fp16_nc1hwc2_c2_8_neon(static_cast<const std::uint16_t*>(head.scores.data),
                                                height, head.scores.w_stride, y, x,
                                                conf_threshold_, best_class, best_score);
                    handled = true;
                }
#endif
#endif
                if (!handled) {
                    if (q_scores) {
                        int best_q = score_cutoff - 1;
                        for (int c = 0; c < kClassCount; ++c) {
                            const int q = read_native_i8(head.scores, c, y, x);
                            if (q > best_q) {
                                best_q = q;
                                best_class = c;
                            }
                        }
                        if (best_class >= 0) {
                            best_score = dequant_i8(head.scores, best_q);
                        }
                    } else {
                        for (int c = 0; c < kClassCount; ++c) {
                            const float v = read_native_f32(head.scores, c, y, x);
                            if (v >= conf_threshold_ && v > best_score && std::isfinite(v)) {
                                best_score = v;
                                best_class = c;
                            }
                        }
                    }
                }
                if (best_class < 0 || !std::isfinite(best_score)) {
                    continue;
                }
                ++measured.after_confidence;

                const float cx = static_cast<float>(x) + 0.5f;
                const float cy = static_cast<float>(y) + 0.5f;
#if defined(__aarch64__)
                const float d0 = use_neon ? decode_dfl_neon(head.boxes, y, x, 0) : decode_dfl_scalar(head.boxes, y, x, 0);
                const float d1 = use_neon ? decode_dfl_neon(head.boxes, y, x, 1) : decode_dfl_scalar(head.boxes, y, x, 1);
                const float d2 = use_neon ? decode_dfl_neon(head.boxes, y, x, 2) : decode_dfl_scalar(head.boxes, y, x, 2);
                const float d3 = use_neon ? decode_dfl_neon(head.boxes, y, x, 3) : decode_dfl_scalar(head.boxes, y, x, 3);
#else
                (void)use_neon;
                const float d0 = decode_dfl_scalar(head.boxes, y, x, 0);
                const float d1 = decode_dfl_scalar(head.boxes, y, x, 1);
                const float d2 = decode_dfl_scalar(head.boxes, y, x, 2);
                const float d3 = decode_dfl_scalar(head.boxes, y, x, 3);
#endif
                Detection box{
                    ((cx - d0) * stride - lb.pad_x) / scale_x,
                    ((cy - d1) * stride - lb.pad_y) / scale_y,
                    ((cx + d2) * stride - lb.pad_x) / scale_x,
                    ((cy + d3) * stride - lb.pad_y) / scale_y,
                    best_score, best_class,
                };
                box.x1 = std::clamp(box.x1, 0.0f, static_cast<float>(lb.src_width));
                box.y1 = std::clamp(box.y1, 0.0f, static_cast<float>(lb.src_height));
                box.x2 = std::clamp(box.x2, 0.0f, static_cast<float>(lb.src_width));
                box.y2 = std::clamp(box.y2, 0.0f, static_cast<float>(lb.src_height));
                if (box.x1 < box.x2 && box.y1 < box.y2) {
                    candidates_.push_back({box, static_cast<int>(hi), y, x});
                }
            }
        }
    }

    std::stable_sort(candidates_.begin(), candidates_.end(), [](const Candidate& a, const Candidate& b) {
        return a.box.score > b.box.score;
    });
    for (const auto& cand : candidates_) {
        const bool suppressed = std::any_of(out.begin(), out.end(), [&](const Detection& kept) {
            return kept.class_id == cand.box.class_id && iou_of(kept, cand.box) > nms_threshold_;
        });
        if (!suppressed) {
            out.push_back(cand.box);
            if (max_det_ != 0 && out.size() == max_det_) break;
        }
    }
    if (counts) {
        measured.before_nms = candidates_.size();
        measured.after_nms = out.size();
        *counts = measured;
    }
    return true;
}

bool NativeYoloPostProcess::run_seg(const std::array<NativeYoloHead, 3>& heads, const LetterboxInfo& lb,
                                    std::vector<SegDetection>& out, PostprocessCounts* counts) {
    out.clear();
    candidates_.clear();
    PostprocessCounts measured;
    if (counts) *counts = {};

    for (std::size_t hi = 0; hi < heads.size(); ++hi) {
        const int stride = kStrides[hi];
        const int width = lb.dst_width / stride;
        const int height = lb.dst_height / stride;
        if (!valid_native_tensor(heads[hi].mask_coeff, height, width, kMaskCoeffs)) {
            return false;
        }
    }

    // Reuse detection decoding while keeping candidate coordinates (head_idx, h, w).
    std::vector<Detection> boxes;
    if (!run(heads, lb, boxes, &measured)) {
        return false;
    }
    std::vector<std::size_t> kept_indices;
    kept_indices.reserve(boxes.size());
    for (std::size_t i = 0; i < candidates_.size(); ++i) {
        const auto& c = candidates_[i];
        const bool suppressed = std::any_of(kept_indices.begin(), kept_indices.end(), [&](std::size_t ki) {
            const auto& k = candidates_[ki].box;
            return k.class_id == c.box.class_id && iou_of(k, c.box) > nms_threshold_;
        });
        if (!suppressed) {
            kept_indices.push_back(i);
            SegDetection sd;
            sd.box = c.box;
            read_mask_coeffs(heads[c.head_idx].mask_coeff, c.h, c.w, sd.mask_coeff);
            out.push_back(sd);
            if (max_det_ != 0 && out.size() == max_det_) break;
        }
    }
    if (counts) *counts = measured;
    return true;
}

}  // namespace ev
