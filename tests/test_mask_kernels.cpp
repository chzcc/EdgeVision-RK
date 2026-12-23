#include "kernels/mask_gemm.hpp"
#include "kernels/neon_postprocess.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <random>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

constexpr int kProtoC = 32;
constexpr int kProtoH = 160;
constexpr int kProtoW = 160;
constexpr std::size_t kProtoHW = static_cast<std::size_t>(kProtoH) * kProtoW;

void expect(bool cond, const std::string& msg) {
    if (!cond) {
        throw std::runtime_error(msg);
    }
}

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

struct MaskParityStats {
    double cosine = 0.0;
    float max_abs_err = 0.0f;
    double bin_iou = 0.0;
};

MaskParityStats compute_mask_parity(const float* a, const float* b, std::size_t count) {
    double dot = 0.0;
    double norm_a = 0.0;
    double norm_b = 0.0;
    float max_err = 0.0f;
    std::size_t inter = 0;
    std::size_t uni = 0;

    for (std::size_t i = 0; i < count; ++i) {
        const double va = a[i];
        const double vb = b[i];
        dot += va * vb;
        norm_a += va * va;
        norm_b += vb * vb;
        max_err = std::max(max_err, std::abs(a[i] - b[i]));
        const bool ba = a[i] > 0.5f;
        const bool bb = b[i] > 0.5f;
        if (ba && bb) ++inter;
        if (ba || bb) ++uni;
    }

    MaskParityStats stats;
    stats.cosine = (norm_a > 0.0 && norm_b > 0.0) ? dot / (std::sqrt(norm_a) * std::sqrt(norm_b)) : 0.0;
    stats.max_abs_err = max_err;
    stats.bin_iou = uni > 0 ? static_cast<double>(inter) / static_cast<double>(uni) : 1.0;
    return stats;
}

std::vector<float> make_random_floats(std::mt19937& rng, std::size_t n, float lo, float hi) {
    std::uniform_real_distribution<float> dist(lo, hi);
    std::vector<float> v(n);
    for (float& x : v) {
        x = dist(rng);
    }
    return v;
}

void test_full_mask_gemm() {
    std::mt19937 rng(0x20261222u);
    const std::vector<float> proto = make_random_floats(rng, static_cast<std::size_t>(kProtoC) * kProtoHW, -0.6f, 0.6f);

    for (const std::size_t n_obj : {std::size_t{1}, std::size_t{4}, std::size_t{7}, std::size_t{15}}) {
        const std::vector<float> coeffs = make_random_floats(rng, n_obj * kProtoC, -0.6f, 0.6f);
        std::vector<float> out_scalar(n_obj * kProtoHW, -1.0f);
        std::vector<float> out_neon(n_obj * kProtoHW, -1.0f);

        ev::MaskTimings t_scalar, t_neon;
        expect(ev::synthesize_masks_full(coeffs.data(), n_obj, proto.data(), kProtoC, kProtoH, kProtoW,
                                         out_scalar.data(), ev::MaskBackend::Scalar, &t_scalar),
               "synthesize_masks_full(Scalar) failed for N=" + std::to_string(n_obj));
        expect(ev::synthesize_masks_full(coeffs.data(), n_obj, proto.data(), kProtoC, kProtoH, kProtoW,
                                         out_neon.data(), ev::MaskBackend::Neon, &t_neon),
               "synthesize_masks_full(Neon) failed for N=" + std::to_string(n_obj));

        for (std::size_t i = 0; i < n_obj; ++i) {
            const auto s = compute_mask_parity(out_scalar.data() + i * kProtoHW,
                                               out_neon.data() + i * kProtoHW, kProtoHW);
            expect(s.cosine > 0.99999,
                   "Full mask cosine similarity too low for N=" + std::to_string(n_obj) +
                       " obj=" + std::to_string(i) + ": " + std::to_string(s.cosine));
            expect(s.max_abs_err < 1e-3f,
                   "Full mask max abs err too high for N=" + std::to_string(n_obj) +
                       " obj=" + std::to_string(i) + ": " + std::to_string(s.max_abs_err));
            expect(s.bin_iou >= 0.999,
                   "Full mask binary IoU too low for N=" + std::to_string(n_obj) +
                       " obj=" + std::to_string(i) + ": " + std::to_string(s.bin_iou));
        }

        const auto overall = compute_mask_parity(out_scalar.data(), out_neon.data(), n_obj * kProtoHW);
        expect(overall.cosine > 0.99999 && overall.max_abs_err < 1e-3f && overall.bin_iou >= 0.999,
               "Overall full mask parity failed for N=" + std::to_string(n_obj));
    }

    // Exercise non-16-aligned spatial tail (hw = 7 * 19 = 133).
    {
        constexpr int kTailH = 7;
        constexpr int kTailW = 19;
        constexpr std::size_t kTailHW = static_cast<std::size_t>(kTailH) * kTailW;
        constexpr std::size_t kTailN = 5;
        const auto tail_proto = make_random_floats(rng, static_cast<std::size_t>(kProtoC) * kTailHW, -0.5f, 0.5f);
        const auto tail_coeffs = make_random_floats(rng, kTailN * kProtoC, -0.5f, 0.5f);
        std::vector<float> s_out(kTailN * kTailHW, 0.0f);
        std::vector<float> n_out(kTailN * kTailHW, 0.0f);
        expect(ev::synthesize_masks_full(tail_coeffs.data(), kTailN, tail_proto.data(), kProtoC, kTailH, kTailW,
                                         s_out.data(), ev::MaskBackend::Scalar),
               "Tail Scalar full mask failed");
        expect(ev::synthesize_masks_full(tail_coeffs.data(), kTailN, tail_proto.data(), kProtoC, kTailH, kTailW,
                                         n_out.data(), ev::MaskBackend::Neon),
               "Tail Neon full mask failed");
        const auto stats = compute_mask_parity(s_out.data(), n_out.data(), kTailN * kTailHW);
        expect(stats.cosine > 0.99999 && stats.max_abs_err < 1e-3f && stats.bin_iou >= 0.999,
               "Non-16-aligned spatial tail parity failed");
    }

    // Optional OpenCL backend parity on N=7.
    if (ev::opencl_mask_available()) {
        constexpr std::size_t kClN = 7;
        const auto coeffs = make_random_floats(rng, kClN * kProtoC, -0.6f, 0.6f);
        std::vector<float> out_scalar(kClN * kProtoHW, 0.0f);
        std::vector<float> out_cl(kClN * kProtoHW, 0.0f);
        expect(ev::synthesize_masks_full(coeffs.data(), kClN, proto.data(), kProtoC, kProtoH, kProtoW,
                                         out_scalar.data(), ev::MaskBackend::Scalar),
               "Scalar baseline failed before OpenCL test");
        expect(ev::synthesize_masks_full(coeffs.data(), kClN, proto.data(), kProtoC, kProtoH, kProtoW,
                                         out_cl.data(), ev::MaskBackend::OpenCL),
               "synthesize_masks_full(OpenCL) failed despite opencl_mask_available() == true");
        const auto stats = compute_mask_parity(out_scalar.data(), out_cl.data(), kClN * kProtoHW);
        expect(stats.cosine > 0.999 && stats.bin_iou >= 0.99,
               "OpenCL mask parity failed: cosine=" + std::to_string(stats.cosine) +
                   " iou=" + std::to_string(stats.bin_iou));
    } else {
        std::cout << "[SKIP] OpenCL mask backend unavailable on this host\n";
    }
}

void test_backend_selector() {
    const auto roi_small = ev::select_mask_backend(5, true, true);
    expect(roi_small.backend == ev::MaskBackend::Neon && roi_small.use_roi && !roi_small.use_dmabuf,
           "Small ROI batch (N<=5) should select Neon ROI");
    const auto roi_large_zc = ev::select_mask_backend(6, true, true);
    expect(roi_large_zc.backend == ev::MaskBackend::OpenCL && roi_large_zc.use_dmabuf,
           "Larger batch (N>=6) with DMA-BUF should select OpenCL DMA-BUF");
    const auto full_small_zc = ev::select_mask_backend(1, false, true);
    expect(full_small_zc.backend == ev::MaskBackend::OpenCL && full_small_zc.use_dmabuf,
           "Full-mask batch with DMA-BUF should select OpenCL DMA-BUF for all N>=1");
    const auto full_large_nozc = ev::select_mask_backend(30, false, false);
    expect(full_large_nozc.backend == ev::MaskBackend::Neon && !full_large_nozc.use_dmabuf,
           "Full-mask batch without DMA-BUF should fall back to Neon");
    const auto roi_large_nozc = ev::select_mask_backend(30, true, false);
    expect(roi_large_nozc.backend == ev::MaskBackend::Neon && roi_large_nozc.use_roi && !roi_large_nozc.use_dmabuf,
           "ROI batch without DMA-BUF should fall back to Neon ROI");
}

void test_roi_mask_gemm() {
    std::mt19937 rng(0x99887766u);
    const auto proto = make_random_floats(rng, static_cast<std::size_t>(kProtoC) * kProtoHW, -0.6f, 0.6f);

    const std::array<ev::ProtoBoxRoi, 6> rois{{
        {17, 23, 54, 71},    // Odd width (37) -> exercises 8+4+1 NEON/tail paths
        {0, 0, 160, 45},     // Top & left/right edge-touching
        {-12, -8, 31, 29},   // Clipped negative top-left
        {133, 127, 195, 188},// Clipped bottom-right
        {80, 80, 81, 83},    // 1x3 narrow box
        {170, 170, 190, 190} // Completely out-of-bounds
    }};
    constexpr std::size_t kN = rois.size();
    const auto coeffs = make_random_floats(rng, kN * kProtoC, -0.6f, 0.6f);

    std::vector<float> full_scalar(kN * kProtoHW, 0.0f);
    std::vector<float> roi_scalar(kN * kProtoHW, 999.0f);
    std::vector<float> roi_neon(kN * kProtoHW, 999.0f);

    expect(ev::synthesize_masks_full(coeffs.data(), kN, proto.data(), kProtoC, kProtoH, kProtoW,
                                     full_scalar.data(), ev::MaskBackend::Scalar),
           "Full Scalar baseline failed for ROI test");
    expect(ev::synthesize_masks_roi(coeffs.data(), rois.data(), kN, proto.data(), kProtoC, kProtoH, kProtoW,
                                    roi_scalar.data(), ev::MaskBackend::Scalar),
           "synthesize_masks_roi(Scalar) failed");
    expect(ev::synthesize_masks_roi(coeffs.data(), rois.data(), kN, proto.data(), kProtoC, kProtoH, kProtoW,
                                    roi_neon.data(), ev::MaskBackend::Neon),
           "synthesize_masks_roi(Neon) failed");

    for (std::size_t i = 0; i < kN; ++i) {
        const int cx1 = std::clamp(rois[i].x1, 0, kProtoW);
        const int cy1 = std::clamp(rois[i].y1, 0, kProtoH);
        const int cx2 = std::clamp(rois[i].x2, cx1, kProtoW);
        const int cy2 = std::clamp(rois[i].y2, cy1, kProtoH);

        for (int y = 0; y < kProtoH; ++y) {
            for (int x = 0; x < kProtoW; ++x) {
                const std::size_t idx = i * kProtoHW + static_cast<std::size_t>(y) * kProtoW + x;
                const bool inside = (x >= cx1 && x < cx2 && y >= cy1 && y < cy2);
                if (!inside) {
                    expect(roi_scalar[idx] == 0.0f && roi_neon[idx] == 0.0f,
                           "Outside-ROI pixel is non-zero at obj=" + std::to_string(i));
                } else {
                    expect(std::abs(roi_scalar[idx] - full_scalar[idx]) < 1e-6f,
                           "ROI Scalar diverges from Full Scalar inside ROI at obj=" + std::to_string(i));
                    expect(std::abs(roi_neon[idx] - full_scalar[idx]) < 1e-3f,
                           "ROI Neon diverges from Full Scalar inside ROI at obj=" + std::to_string(i));
                }
            }
        }
    }
}

void test_unpack_proto() {
    // 1. INT8 NC1HWC2 (c2=16, w_stride=168)
    {
        constexpr int kC2 = 16;
        constexpr int kWStride = 168;
        constexpr std::int32_t kZp = -17;
        constexpr float kScale = 0.03125f;

        std::vector<std::int8_t> nchw_i8(static_cast<std::size_t>(kProtoC) * kProtoHW);
        std::vector<float> expected(nchw_i8.size());
        for (std::size_t i = 0; i < nchw_i8.size(); ++i) {
            const int q = static_cast<int>((i * 73u + 19u) % 256u) - 128;
            nchw_i8[i] = static_cast<std::int8_t>(q);
            expected[i] = static_cast<float>(q - kZp) * kScale;
        }

        std::vector<std::uint8_t> nc1 = ev::pack_nchw_to_nc1hwc2(
            nchw_i8.data(), kProtoC, kProtoH, kProtoW, kC2, kWStride, sizeof(std::int8_t));
        // Poison stride padding columns [kProtoW, kWStride).
        const int c1 = (kProtoC + kC2 - 1) / kC2;
        for (int g = 0; g < c1; ++g) {
            for (int y = 0; y < kProtoH; ++y) {
                for (int x = kProtoW; x < kWStride; ++x) {
                    for (int r = 0; r < kC2; ++r) {
                        const std::size_t off =
                            ((static_cast<std::size_t>(g) * kProtoH + y) * kWStride + x) * kC2 + r;
                        nc1[off] = static_cast<std::uint8_t>(127);
                    }
                }
            }
        }

        std::vector<float> actual(expected.size(), -999.0f);
        expect(ev::unpack_proto_to_f32(nc1.data(), kProtoC, kProtoH, kProtoW, kC2, kWStride,
                                       true, true, false, kZp, kScale, actual.data()),
               "unpack_proto_to_f32(INT8 NC1HWC2) failed");
        for (std::size_t i = 0; i < expected.size(); ++i) {
            expect(std::abs(actual[i] - expected[i]) <= 1e-6f,
                   "INT8 NC1HWC2 unpack mismatch at idx " + std::to_string(i));
        }
    }

    // 2. FP16 NCHW
    {
        std::vector<std::uint16_t> nchw_fp16(static_cast<std::size_t>(kProtoC) * kProtoHW);
        std::vector<float> expected(nchw_fp16.size());
        for (std::size_t i = 0; i < nchw_fp16.size(); ++i) {
            const float val = static_cast<float>(static_cast<int>(i % 401u) - 200) * 0.025f;
            nchw_fp16[i] = f32_to_fp16_bits(val);
            expected[i] = ev::fp16_bits_to_f32(nchw_fp16[i]);
        }

        std::vector<float> actual(expected.size(), -999.0f);
        expect(ev::unpack_proto_to_f32(nchw_fp16.data(), kProtoC, kProtoH, kProtoW, 1, kProtoW,
                                       false, false, true, 0, 1.0f, actual.data()),
               "unpack_proto_to_f32(FP16 NCHW) failed");
        for (std::size_t i = 0; i < expected.size(); ++i) {
            expect(std::abs(actual[i] - expected[i]) <= 1e-6f,
                   "FP16 NCHW unpack mismatch at idx " + std::to_string(i));
        }
    }
}

}  // namespace

int main() {
    try {
        test_full_mask_gemm();
        test_roi_mask_gemm();
        test_unpack_proto();
        test_backend_selector();
    } catch (const std::exception& err) {
        std::cerr << "test_mask_kernels FAILED: " << err.what() << '\n';
        return EXIT_FAILURE;
    }
    std::cout << "test_mask_kernels PASSED\n";
    return EXIT_SUCCESS;
}
