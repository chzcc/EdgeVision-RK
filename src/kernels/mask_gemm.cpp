#include "kernels/mask_gemm.hpp"
#include "kernels/neon_postprocess.hpp"
#include "kernels/opencl_mask_gemm.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#if defined(__aarch64__)
#include <arm_neon.h>
#endif

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

inline float scalar_sigmoid(float x) {
    return 1.0f / (1.0f + std::exp(-x));
}

#if defined(__aarch64__)
// Fast accurate exp(x) for x in [-87, 87], max rel error < 1e-6.
inline float32x4_t neon_exp_f32x4(float32x4_t x) {
    x = vmaxq_f32(vminq_f32(x, vdupq_n_f32(87.0f)), vdupq_n_f32(-87.0f));
    const float32x4_t log2e = vdupq_n_f32(1.4426950408889634f);
    const float32x4_t ln2_hi = vdupq_n_f32(0.693145751953125f);
    const float32x4_t ln2_lo = vdupq_n_f32(1.428606765330187e-6f);
    float32x4_t z = vrndnq_f32(vmulq_f32(x, log2e));
    float32x4_t r = vfmsq_f32(x, z, ln2_hi);
    r = vfmsq_f32(r, z, ln2_lo);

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

inline float32x4_t neon_sigmoid_f32x4(float32x4_t x) {
    const float32x4_t one = vdupq_n_f32(1.0f);
    const float32x4_t denom = vaddq_f32(one, neon_exp_f32x4(vnegq_f32(x)));
    // Newton-Raphson refined reciprocal estimate (error < 1e-6).
    float32x4_t inv = vrecpeq_f32(denom);
    inv = vmulq_f32(vrecpsq_f32(denom, inv), inv);
    inv = vmulq_f32(vrecpsq_f32(denom, inv), inv);
    return inv;
}

// Compute 1 row of full mask (hw elements) using 16-wide accumulators.
void gemm_row_neon(const float* coeff, const float* proto, int proto_c, std::size_t hw, float* out) {
    std::size_t p = 0;
    for (; p + 16 <= hw; p += 16) {
        float32x4_t a0 = vdupq_n_f32(0.0f);
        float32x4_t a1 = vdupq_n_f32(0.0f);
        float32x4_t a2 = vdupq_n_f32(0.0f);
        float32x4_t a3 = vdupq_n_f32(0.0f);
        for (int k = 0; k < proto_c; ++k) {
            const float ck = coeff[k];
            const float* pr = proto + static_cast<std::size_t>(k) * hw + p;
            a0 = vfmaq_n_f32(a0, vld1q_f32(pr), ck);
            a1 = vfmaq_n_f32(a1, vld1q_f32(pr + 4), ck);
            a2 = vfmaq_n_f32(a2, vld1q_f32(pr + 8), ck);
            a3 = vfmaq_n_f32(a3, vld1q_f32(pr + 12), ck);
        }
        vst1q_f32(out + p, neon_sigmoid_f32x4(a0));
        vst1q_f32(out + p + 4, neon_sigmoid_f32x4(a1));
        vst1q_f32(out + p + 8, neon_sigmoid_f32x4(a2));
        vst1q_f32(out + p + 12, neon_sigmoid_f32x4(a3));
    }
    for (; p + 4 <= hw; p += 4) {
        float32x4_t a0 = vdupq_n_f32(0.0f);
        for (int k = 0; k < proto_c; ++k) {
            a0 = vfmaq_n_f32(a0, vld1q_f32(proto + static_cast<std::size_t>(k) * hw + p), coeff[k]);
        }
        vst1q_f32(out + p, neon_sigmoid_f32x4(a0));
    }
    for (; p < hw; ++p) {
        float acc = 0.0f;
        for (int k = 0; k < proto_c; ++k) {
            acc += coeff[k] * proto[static_cast<std::size_t>(k) * hw + p];
        }
        out[p] = scalar_sigmoid(acc);
    }
}

// 4-object x 8-pixel tiled GEMM: loads proto once per 4 objects to cut L1/L2 bandwidth 4x!
void gemm_4rows_neon(const float* coeffs, int proto_c, const float* proto, std::size_t hw, float* out) {
    const float* c0 = coeffs;
    const float* c1 = coeffs + proto_c;
    const float* c2 = coeffs + proto_c * 2;
    const float* c3 = coeffs + proto_c * 3;
    float* o0 = out;
    float* o1 = out + hw;
    float* o2 = out + hw * 2;
    float* o3 = out + hw * 3;
    std::size_t p = 0;
    for (; p + 8 <= hw; p += 8) {
        float32x4_t a00 = vdupq_n_f32(0.0f), a01 = vdupq_n_f32(0.0f);
        float32x4_t a10 = vdupq_n_f32(0.0f), a11 = vdupq_n_f32(0.0f);
        float32x4_t a20 = vdupq_n_f32(0.0f), a21 = vdupq_n_f32(0.0f);
        float32x4_t a30 = vdupq_n_f32(0.0f), a31 = vdupq_n_f32(0.0f);
        for (int k = 0; k < proto_c; ++k) {
            const float* pr = proto + static_cast<std::size_t>(k) * hw + p;
            const float32x4_t p0 = vld1q_f32(pr);
            const float32x4_t p1 = vld1q_f32(pr + 4);
            a00 = vfmaq_n_f32(a00, p0, c0[k]);
            a01 = vfmaq_n_f32(a01, p1, c0[k]);
            a10 = vfmaq_n_f32(a10, p0, c1[k]);
            a11 = vfmaq_n_f32(a11, p1, c1[k]);
            a20 = vfmaq_n_f32(a20, p0, c2[k]);
            a21 = vfmaq_n_f32(a21, p1, c2[k]);
            a30 = vfmaq_n_f32(a30, p0, c3[k]);
            a31 = vfmaq_n_f32(a31, p1, c3[k]);
        }
        vst1q_f32(o0 + p, neon_sigmoid_f32x4(a00));
        vst1q_f32(o0 + p + 4, neon_sigmoid_f32x4(a01));
        vst1q_f32(o1 + p, neon_sigmoid_f32x4(a10));
        vst1q_f32(o1 + p + 4, neon_sigmoid_f32x4(a11));
        vst1q_f32(o2 + p, neon_sigmoid_f32x4(a20));
        vst1q_f32(o2 + p + 4, neon_sigmoid_f32x4(a21));
        vst1q_f32(o3 + p, neon_sigmoid_f32x4(a30));
        vst1q_f32(o3 + p + 4, neon_sigmoid_f32x4(a31));
    }
    for (; p < hw; ++p) {
        float s0 = 0.0f, s1 = 0.0f, s2 = 0.0f, s3 = 0.0f;
        for (int k = 0; k < proto_c; ++k) {
            const float pv = proto[static_cast<std::size_t>(k) * hw + p];
            s0 += c0[k] * pv;
            s1 += c1[k] * pv;
            s2 += c2[k] * pv;
            s3 += c3[k] * pv;
        }
        o0[p] = scalar_sigmoid(s0);
        o1[p] = scalar_sigmoid(s1);
        o2[p] = scalar_sigmoid(s2);
        o3[p] = scalar_sigmoid(s3);
    }
}
#endif

}  // namespace

bool synthesize_masks_full(const float* coeffs, std::size_t n_obj,
                           const float* proto, int proto_c, int proto_h, int proto_w,
                           float* out_masks, MaskBackend backend,
                           MaskTimings* timings) {
    if (timings) *timings = {};
    if (n_obj == 0) return true;
    if (!coeffs || !proto || !out_masks || proto_c <= 0 || proto_h <= 0 || proto_w <= 0) {
        return false;
    }
    const std::size_t hw = static_cast<std::size_t>(proto_h) * proto_w;
    if (backend == MaskBackend::OpenCL) {
        return OpenClMaskGemm::instance().run_full(coeffs, n_obj, proto, proto_c, proto_h, proto_w,
                                                   out_masks, timings);
    }

    const auto t0 = Clock::now();
    if (backend == MaskBackend::Neon) {
#if defined(__aarch64__)
        std::size_t i = 0;
        for (; i + 4 <= n_obj; i += 4) {
            gemm_4rows_neon(coeffs + i * proto_c, proto_c, proto, hw, out_masks + i * hw);
        }
        for (; i < n_obj; ++i) {
            gemm_row_neon(coeffs + i * proto_c, proto, proto_c, hw, out_masks + i * hw);
        }
        const double ms = Ms(Clock::now() - t0).count();
        if (timings) {
            timings->total_ms = ms;
            timings->compute_ms = ms;
        }
        return true;
#endif
    }

    // Scalar reference path.
    for (std::size_t i = 0; i < n_obj; ++i) {
        const float* ci = coeffs + i * proto_c;
        float* oi = out_masks + i * hw;
        for (std::size_t p = 0; p < hw; ++p) {
            float acc = 0.0f;
            for (int k = 0; k < proto_c; ++k) {
                acc += ci[k] * proto[static_cast<std::size_t>(k) * hw + p];
            }
            oi[p] = scalar_sigmoid(acc);
        }
    }
    const double ms = Ms(Clock::now() - t0).count();
    if (timings) {
        timings->total_ms = ms;
        timings->compute_ms = ms;
    }
    return true;
}

bool synthesize_masks_roi(const float* coeffs, const ProtoBoxRoi* rois, std::size_t n_obj,
                          const float* proto, int proto_c, int proto_h, int proto_w,
                          float* out_masks, MaskBackend backend,
                          MaskTimings* timings) {
    if (timings) *timings = {};
    if (n_obj == 0) return true;
    if (!coeffs || !rois || !proto || !out_masks || proto_c <= 0 || proto_h <= 0 || proto_w <= 0) {
        return false;
    }
    if (backend == MaskBackend::OpenCL) {
        return OpenClMaskGemm::instance().run_full(coeffs, n_obj, proto, proto_c, proto_h, proto_w,
                                                   out_masks, timings);
    }

    const std::size_t hw = static_cast<std::size_t>(proto_h) * proto_w;
    const auto t0 = Clock::now();
    std::memset(out_masks, 0, n_obj * hw * sizeof(float));

    for (std::size_t i = 0; i < n_obj; ++i) {
        const int x1 = std::clamp(rois[i].x1, 0, proto_w);
        const int y1 = std::clamp(rois[i].y1, 0, proto_h);
        const int x2 = std::clamp(rois[i].x2, x1, proto_w);
        const int y2 = std::clamp(rois[i].y2, y1, proto_h);
        const float* ci = coeffs + i * proto_c;
        float* oi = out_masks + i * hw;
        const std::size_t span = static_cast<std::size_t>(x2 - x1);
        if (span == 0 || y1 >= y2) continue;

        for (int y = y1; y < y2; ++y) {
            const std::size_t row_off = static_cast<std::size_t>(y) * proto_w + x1;
#if defined(__aarch64__)
            if (backend == MaskBackend::Neon) {
                std::size_t dx = 0;
                for (; dx + 8 <= span; dx += 8) {
                    float32x4_t a0 = vdupq_n_f32(0.0f);
                    float32x4_t a1 = vdupq_n_f32(0.0f);
                    for (int k = 0; k < proto_c; ++k) {
                        const float* pr = proto + static_cast<std::size_t>(k) * hw + row_off + dx;
                        a0 = vfmaq_n_f32(a0, vld1q_f32(pr), ci[k]);
                        a1 = vfmaq_n_f32(a1, vld1q_f32(pr + 4), ci[k]);
                    }
                    vst1q_f32(oi + row_off + dx, neon_sigmoid_f32x4(a0));
                    vst1q_f32(oi + row_off + dx + 4, neon_sigmoid_f32x4(a1));
                }
                for (; dx + 4 <= span; dx += 4) {
                    float32x4_t a0 = vdupq_n_f32(0.0f);
                    for (int k = 0; k < proto_c; ++k) {
                        const float* pr = proto + static_cast<std::size_t>(k) * hw + row_off + dx;
                        a0 = vfmaq_n_f32(a0, vld1q_f32(pr), ci[k]);
                    }
                    vst1q_f32(oi + row_off + dx, neon_sigmoid_f32x4(a0));
                }
                for (; dx < span; ++dx) {
                    float acc = 0.0f;
                    for (int k = 0; k < proto_c; ++k) {
                        acc += ci[k] * proto[static_cast<std::size_t>(k) * hw + row_off + dx];
                    }
                    oi[row_off + dx] = scalar_sigmoid(acc);
                }
                continue;
            }
#endif
            for (std::size_t dx = 0; dx < span; ++dx) {
                float acc = 0.0f;
                for (int k = 0; k < proto_c; ++k) {
                    acc += ci[k] * proto[static_cast<std::size_t>(k) * hw + row_off + dx];
                }
                oi[row_off + dx] = scalar_sigmoid(acc);
            }
        }
    }
    const double ms = Ms(Clock::now() - t0).count();
    if (timings) {
        timings->total_ms = ms;
        timings->compute_ms = ms;
    }
    return true;
}

bool unpack_proto_to_f32(const void* src, int c, int h, int w, int c2, int w_stride,
                         bool is_nc1hwc2, bool is_int8, bool is_fp16,
                         std::int32_t zp, float scale, float* dst) {
    if (!src || !dst || c <= 0 || h <= 0 || w <= 0 || c2 <= 0 || w_stride < w) {
        return false;
    }
    const std::size_t hw = static_cast<std::size_t>(h) * w;
    if (!is_nc1hwc2 && w_stride == w) {
        const std::size_t n = static_cast<std::size_t>(c) * hw;
        if (is_int8) {
            const auto* in = static_cast<const std::int8_t*>(src);
            std::size_t i = 0;
#if defined(__aarch64__)
            const float32x4_t sv = vdupq_n_f32(scale);
            const int16x8_t zv = vdupq_n_s16(static_cast<std::int16_t>(zp));
            for (; i + 16 <= n; i += 16) {
                const int8x16_t raw = vld1q_s8(in + i);
                const int16x8_t lo = vsubq_s16(vmovl_s8(vget_low_s8(raw)), zv);
                const int16x8_t hi = vsubq_s16(vmovl_s8(vget_high_s8(raw)), zv);
                vst1q_f32(dst + i + 0, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(lo))), sv));
                vst1q_f32(dst + i + 4, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(lo))), sv));
                vst1q_f32(dst + i + 8, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_low_s16(hi))), sv));
                vst1q_f32(dst + i + 12, vmulq_f32(vcvtq_f32_s32(vmovl_s16(vget_high_s16(hi))), sv));
            }
#endif
            for (; i < n; ++i) dst[i] = static_cast<float>(in[i] - zp) * scale;
            return true;
        }
        if (is_fp16) {
            const auto* in = static_cast<const std::uint16_t*>(src);
            std::size_t i = 0;
#if defined(__aarch64__) && defined(__ARM_FEATURE_FP16_VECTOR_ARITHMETIC)
            for (; i + 8 <= n; i += 8) {
                float16x8_t h8;
                std::memcpy(&h8, in + i, sizeof(h8));
                vst1q_f32(dst + i, vcvt_f32_f16(vget_low_f16(h8)));
                vst1q_f32(dst + i + 4, vcvt_f32_f16(vget_high_f16(h8)));
            }
#endif
            for (; i < n; ++i) dst[i] = fp16_bits_to_f32(in[i]);
            return true;
        }
        std::memcpy(dst, src, n * sizeof(float));
        return true;
    }

    // NC1HWC2 (or strided NCHW) unpack into contiguous [c, h, w] float32.
    for (int ch = 0; ch < c; ++ch) {
        const int g = is_nc1hwc2 ? ch / c2 : ch;
        const int r = is_nc1hwc2 ? ch % c2 : 0;
        const int eff_c2 = is_nc1hwc2 ? c2 : 1;
        for (int y = 0; y < h; ++y) {
            float* out_row = dst + (static_cast<std::size_t>(ch) * h + y) * w;
            const std::size_t base = (static_cast<std::size_t>(g) * h + y) * w_stride * eff_c2 + r;
            if (is_int8) {
                const auto* in = static_cast<const std::int8_t*>(src);
                for (int x = 0; x < w; ++x) {
                    out_row[x] = static_cast<float>(in[base + static_cast<std::size_t>(x) * eff_c2] - zp) * scale;
                }
            } else if (is_fp16) {
                const auto* in = static_cast<const std::uint16_t*>(src);
                for (int x = 0; x < w; ++x) {
                    out_row[x] = fp16_bits_to_f32(in[base + static_cast<std::size_t>(x) * eff_c2]);
                }
            } else {
                const auto* in = static_cast<const float*>(src);
                for (int x = 0; x < w; ++x) {
                    out_row[x] = in[base + static_cast<std::size_t>(x) * eff_c2];
                }
            }
        }
    }
    return true;
}

bool opencl_mask_available() {
    return OpenClMaskGemm::instance().available();
}

MaskBackendChoice select_mask_backend(std::size_t n_obj, bool has_roi,
                                      bool opencl_dmabuf_available) noexcept {
    // Calibrated against M11 B2 locked-GPU (DMC 1848 / NPU 1000 / GPU 1000 MHz) sweep:
    //   - opencl_dmabuf beats neon_full at all N >= 1 (0.452 vs 0.513 ms @ N=1; 1.361 vs 6.651 ms @ N=30).
    //   - neon_roi beats opencl_dmabuf for small batches (N=1: 0.086 vs 0.452 ms; N=5: 0.609 vs 0.633 ms).
    //   - opencl_dmabuf beats neon_roi from N >= 6 (N=15: 0.930 vs 1.882 ms; N=30: 1.361 vs 3.673 ms).
    if (opencl_dmabuf_available) {
        if (has_roi && n_obj <= 5) {
            return MaskBackendChoice{MaskBackend::Neon, true, false};
        }
        return MaskBackendChoice{MaskBackend::OpenCL, false, true};
    }
    return MaskBackendChoice{MaskBackend::Neon, has_roi, false};
}

}  // namespace ev
