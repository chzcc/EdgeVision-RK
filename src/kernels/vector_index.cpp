#include "kernels/vector_index.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <stdexcept>

#if defined(__aarch64__)
#include <arm_neon.h>
#endif

namespace ev {
namespace {

inline std::uint16_t f32_to_fp16_scalar(float value) noexcept {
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

inline float fp16_to_f32_scalar(std::uint16_t bits) noexcept {
    const std::uint32_t sign = static_cast<std::uint32_t>(bits & 0x8000u) << 16;
    const std::uint32_t exp = (bits >> 10) & 0x1fu;
    const std::uint32_t mant = bits & 0x03ffu;
    std::uint32_t out = 0;

    if (exp == 0u) {
        if (mant == 0u) {
            out = sign;
        } else {
            int shift = 0;
            std::uint32_t m = mant;
            while ((m & 0x0400u) == 0u) {
                m <<= 1;
                ++shift;
            }
            const std::uint32_t f_exp = static_cast<std::uint32_t>(127 - 14 - shift) << 23;
            const std::uint32_t f_mant = (m & 0x03ffu) << 13;
            out = sign | f_exp | f_mant;
        }
    } else if (exp == 0x1fu) {
        out = sign | 0x7f800000u | (mant << 13);
    } else {
        out = sign | ((exp + 112u) << 23) | (mant << 13);
    }

    float val = 0.0f;
    std::memcpy(&val, &out, sizeof(val));
    return val;
}

bool normalize_l2(const float* src, std::size_t dim, float* dst) noexcept {
    if (!src || !dst || dim == 0) {
        return false;
    }
    double norm_sq = 0.0;
    for (std::size_t i = 0; i < dim; ++i) {
        const float v = src[i];
        if (!std::isfinite(v)) {
            return false;
        }
        const double dv = static_cast<double>(v);
        norm_sq += dv * dv;
    }
    if (!std::isfinite(norm_sq)) {
        return false;
    }
    if (norm_sq <= 0.0) {
        std::fill(dst, dst + dim, 0.0f);
        return true;
    }
    const double inv_norm = 1.0 / std::sqrt(norm_sq);
    for (std::size_t i = 0; i < dim; ++i) {
        dst[i] = static_cast<float>(static_cast<double>(src[i]) * inv_norm);
    }
    return true;
}

void quantize_fp16(const float* src, std::size_t dim, std::uint16_t* dst) noexcept {
    std::size_t i = 0;
#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    for (; i + 8 <= dim; i += 8) {
        const float16x4_t lo = vcvt_f16_f32(vld1q_f32(src + i));
        const float16x4_t hi = vcvt_f16_f32(vld1q_f32(src + i + 4));
        vst1_u16(dst + i, vreinterpret_u16_f16(lo));
        vst1_u16(dst + i + 4, vreinterpret_u16_f16(hi));
    }
#endif
    for (; i < dim; ++i) {
        dst[i] = f32_to_fp16_scalar(src[i]);
    }
}

float quantize_sym_i8(const float* src, std::size_t dim, std::int8_t* dst) noexcept {
    float max_abs = 0.0f;
    for (std::size_t i = 0; i < dim; ++i) {
        max_abs = std::max(max_abs, std::abs(src[i]));
    }
    if (max_abs <= 0.0f) {
        std::fill(dst, dst + dim, std::int8_t{0});
        return 0.0f;
    }
    const float scale = max_abs / 127.0f;
    const double inv_scale = 127.0 / static_cast<double>(max_abs);
    for (std::size_t i = 0; i < dim; ++i) {
        const long q = std::lround(static_cast<double>(src[i]) * inv_scale);
        dst[i] = static_cast<std::int8_t>(std::clamp(q, -127L, 127L));
    }
    return scale;
}

float dot_scalar_fp32(const float* a, const float* b, std::size_t dim) noexcept {
    float sum = 0.0f;
    for (std::size_t i = 0; i < dim; ++i) {
        sum += a[i] * b[i];
    }
    return sum;
}

float dot_neon_fp32(const float* a, const float* b, std::size_t dim) noexcept {
#if defined(__aarch64__)
    float32x4_t acc0 = vdupq_n_f32(0.0f);
    float32x4_t acc1 = vdupq_n_f32(0.0f);
    float32x4_t acc2 = vdupq_n_f32(0.0f);
    float32x4_t acc3 = vdupq_n_f32(0.0f);
    std::size_t i = 0;
    for (; i + 16 <= dim; i += 16) {
        acc0 = vfmaq_f32(acc0, vld1q_f32(a + i), vld1q_f32(b + i));
        acc1 = vfmaq_f32(acc1, vld1q_f32(a + i + 4), vld1q_f32(b + i + 4));
        acc2 = vfmaq_f32(acc2, vld1q_f32(a + i + 8), vld1q_f32(b + i + 8));
        acc3 = vfmaq_f32(acc3, vld1q_f32(a + i + 12), vld1q_f32(b + i + 12));
    }
    const float32x4_t sum4 = vaddq_f32(vaddq_f32(acc0, acc1), vaddq_f32(acc2, acc3));
    float sum = vaddvq_f32(sum4);
    for (; i < dim; ++i) {
        sum += a[i] * b[i];
    }
    return sum;
#else
    return dot_scalar_fp32(a, b, dim);
#endif
}

float dot_neon_fp16(const std::uint16_t* a, const std::uint16_t* b, std::size_t dim) noexcept {
#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    // Accumulate pair products in FP32 every 16 elements to avoid FP16 drift/underflow.
    float32x4_t acc0 = vdupq_n_f32(0.0f);
    float32x4_t acc1 = vdupq_n_f32(0.0f);
    std::size_t i = 0;
    for (; i + 16 <= dim; i += 16) {
        const float16x8_t a0 = vreinterpretq_f16_u16(vld1q_u16(a + i));
        const float16x8_t b0 = vreinterpretq_f16_u16(vld1q_u16(b + i));
        const float16x8_t a1 = vreinterpretq_f16_u16(vld1q_u16(a + i + 8));
        const float16x8_t b1 = vreinterpretq_f16_u16(vld1q_u16(b + i + 8));
        float16x8_t prod = vmulq_f16(a0, b0);
        prod = vfmaq_f16(prod, a1, b1);
        acc0 = vaddq_f32(acc0, vcvt_f32_f16(vget_low_f16(prod)));
        acc1 = vaddq_f32(acc1, vcvt_f32_f16(vget_high_f16(prod)));
    }
    float sum = vaddvq_f32(vaddq_f32(acc0, acc1));
    for (; i < dim; ++i) {
        sum += fp16_to_f32_scalar(a[i]) * fp16_to_f32_scalar(b[i]);
    }
    return sum;
#else
    float sum = 0.0f;
    for (std::size_t i = 0; i < dim; ++i) {
        sum += fp16_to_f32_scalar(a[i]) * fp16_to_f32_scalar(b[i]);
    }
    return sum;
#endif
}

std::int32_t dot_neon_i8(const std::int8_t* a, const std::int8_t* b, std::size_t dim) noexcept {
#if defined(__aarch64__) && defined(__ARM_FEATURE_DOTPROD)
    int32x4_t acc0 = vdupq_n_s32(0);
    int32x4_t acc1 = vdupq_n_s32(0);
    int32x4_t acc2 = vdupq_n_s32(0);
    int32x4_t acc3 = vdupq_n_s32(0);
    std::size_t i = 0;
    for (; i + 64 <= dim; i += 64) {
        acc0 = vdotq_s32(acc0, vld1q_s8(a + i), vld1q_s8(b + i));
        acc1 = vdotq_s32(acc1, vld1q_s8(a + i + 16), vld1q_s8(b + i + 16));
        acc2 = vdotq_s32(acc2, vld1q_s8(a + i + 32), vld1q_s8(b + i + 32));
        acc3 = vdotq_s32(acc3, vld1q_s8(a + i + 48), vld1q_s8(b + i + 48));
    }
    for (; i + 16 <= dim; i += 16) {
        acc0 = vdotq_s32(acc0, vld1q_s8(a + i), vld1q_s8(b + i));
    }
    const int32x4_t sum4 = vaddq_s32(vaddq_s32(acc0, acc1), vaddq_s32(acc2, acc3));
    std::int32_t sum = vaddvq_s32(sum4);
    for (; i < dim; ++i) {
        sum += static_cast<std::int32_t>(a[i]) * static_cast<std::int32_t>(b[i]);
    }
    return sum;
#else
    std::int32_t sum = 0;
    for (std::size_t i = 0; i < dim; ++i) {
        sum += static_cast<std::int32_t>(a[i]) * static_cast<std::int32_t>(b[i]);
    }
    return sum;
#endif
}

inline bool hit_better(const SearchHit& a, const SearchHit& b) noexcept {
    if (a.score != b.score) {
        return a.score > b.score;
    }
    return a.id < b.id;
}

template <typename ScoreFn>
void collect_top_k(const std::vector<std::size_t>& ids, std::size_t k,
                   std::vector<SearchHit>& out, ScoreFn&& score_fn) {
    const std::size_t n = ids.size();
    const std::size_t keep = std::min(k, n);
    out.reserve(keep);

    for (std::size_t idx = 0; idx < keep; ++idx) {
        out.push_back(SearchHit{ids[idx], score_fn(idx)});
    }
    std::make_heap(out.begin(), out.end(), hit_better);

    for (std::size_t idx = keep; idx < n; ++idx) {
        const SearchHit candidate{ids[idx], score_fn(idx)};
        if (hit_better(candidate, out.front())) {
            std::pop_heap(out.begin(), out.end(), hit_better);
            out.back() = candidate;
            std::push_heap(out.begin(), out.end(), hit_better);
        }
    }
    std::sort_heap(out.begin(), out.end(), hit_better);
}

}  // namespace

bool has_native_fp16() noexcept {
#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
    return true;
#else
    return false;
#endif
}

bool has_native_dotprod() noexcept {
#if defined(__aarch64__) && defined(__ARM_FEATURE_DOTPROD)
    return true;
#else
    return false;
#endif
}

VectorIndex::VectorIndex(std::size_t dim) : dim_(dim) {
    if (dim_ == 0 || (dim_ % 16) != 0) {
        throw std::invalid_argument("VectorIndex dim must be > 0 and divisible by 16");
    }
}

void VectorIndex::reserve(std::size_t count) {
    ids_.reserve(count);
    fp32_data_.reserve(count * dim_);
    fp16_data_.reserve(count * dim_);
    i8_data_.reserve(count * dim_);
    i8_scales_.reserve(count);
}

bool VectorIndex::add(std::size_t id, const float* vec) {
    if (!vec || dim_ == 0 || (dim_ % 16) != 0) {
        return false;
    }

    std::vector<float> norm(dim_);
    if (!normalize_l2(vec, dim_, norm.data())) {
        return false;
    }

    std::vector<std::uint16_t> fp16(dim_);
    quantize_fp16(norm.data(), dim_, fp16.data());

    std::vector<std::int8_t> i8(dim_);
    const float scale = quantize_sym_i8(norm.data(), dim_, i8.data());

    ids_.push_back(id);
    fp32_data_.insert(fp32_data_.end(), norm.begin(), norm.end());
    fp16_data_.insert(fp16_data_.end(), fp16.begin(), fp16.end());
    i8_data_.insert(i8_data_.end(), i8.begin(), i8.end());
    i8_scales_.push_back(scale);
    return true;
}

std::size_t VectorIndex::size() const noexcept {
    return ids_.size();
}

std::size_t VectorIndex::dim() const noexcept {
    return dim_;
}

std::size_t VectorIndex::memory_bytes(SearchBackend backend) const noexcept {
    const std::size_t n = ids_.size();
    switch (backend) {
        case SearchBackend::ScalarFp32:
        case SearchBackend::NeonFp32:
            return n * dim_ * sizeof(float);
        case SearchBackend::NeonFp16:
            return n * dim_ * sizeof(std::uint16_t);
        case SearchBackend::NeonDotProdI8:
            return n * dim_ * sizeof(std::int8_t) + n * sizeof(float);
    }
    return 0;
}

bool VectorIndex::top_k(const float* query, std::size_t k, SearchBackend backend,
                        std::vector<SearchHit>& out) const {
    out.clear();
    if (!query || dim_ == 0 || (dim_ % 16) != 0) {
        return false;
    }

    std::vector<float> q_fp32(dim_);
    if (!normalize_l2(query, dim_, q_fp32.data())) {
        return false;
    }

    if (k == 0 || ids_.empty()) {
        return true;
    }

    switch (backend) {
        case SearchBackend::ScalarFp32: {
            collect_top_k(ids_, k, out, [&](std::size_t idx) {
                return dot_scalar_fp32(q_fp32.data(), &fp32_data_[idx * dim_], dim_);
            });
            return true;
        }
        case SearchBackend::NeonFp32: {
            collect_top_k(ids_, k, out, [&](std::size_t idx) {
                return dot_neon_fp32(q_fp32.data(), &fp32_data_[idx * dim_], dim_);
            });
            return true;
        }
        case SearchBackend::NeonFp16: {
            std::vector<std::uint16_t> q_fp16(dim_);
            quantize_fp16(q_fp32.data(), dim_, q_fp16.data());
            collect_top_k(ids_, k, out, [&](std::size_t idx) {
                return dot_neon_fp16(q_fp16.data(), &fp16_data_[idx * dim_], dim_);
            });
            return true;
        }
        case SearchBackend::NeonDotProdI8: {
            std::vector<std::int8_t> q_i8(dim_);
            const float q_scale = quantize_sym_i8(q_fp32.data(), dim_, q_i8.data());
            collect_top_k(ids_, k, out, [&](std::size_t idx) {
                const float db_scale = i8_scales_[idx];
                if (q_scale == 0.0f || db_scale == 0.0f) {
                    return 0.0f;
                }
                const std::int32_t acc = dot_neon_i8(q_i8.data(), &i8_data_[idx * dim_], dim_);
                return static_cast<float>(acc) * q_scale * db_scale;
            });
            return true;
        }
    }
    return false;
}

}  // namespace ev
