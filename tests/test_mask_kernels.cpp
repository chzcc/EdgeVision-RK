#include "kernels/mask_gemm.hpp"
#include "kernels/neon_postprocess.hpp"
#include "kernels/opencl_mask_gemm.hpp"

#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#if defined(__linux__) && !defined(__SANITIZE_THREAD__)
#include <linux/dma-heap.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#endif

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

void test_dmabuf_cache_fd_reuse() {
    // 1. Deterministic POSIX (st_dev, st_ino) + bounded LRU + fd-reuse test (runs on Release/ASan/TSan).
    // Keep temp files linked until function exit so /tmp (e.g. tmpfs on Ubuntu 26.04) cannot recycle
    // fd_a's inode immediately upon close(fd_a) while fd_b still reuses fd_a's integer descriptor.
    struct TempFileGuard {
        std::vector<std::string> paths;
        ~TempFileGuard() {
            for (const auto& p : paths) {
                ::unlink(p.c_str());
            }
        }
    } temp_files;

    auto make_temp_fd = [&temp_files]() -> int {
        char tmpl[] = "/tmp/ev_dmabuf_cache_test_XXXXXX";
        const int fd = ::mkstemp(tmpl);
        if (fd >= 0) {
            temp_files.paths.emplace_back(tmpl);
            const char zero[16] = {};
            const ssize_t w = ::write(fd, zero, sizeof(zero));
            (void)w;
        }
        return fd;
    };

    const int fd_a = make_temp_fd();
    expect(fd_a >= 0, "mkstemp fd_a failed");
    ev::DmabufFileId id_a{};
    expect(ev::fstat_dmabuf_id(fd_a, id_a), "fstat_dmabuf_id(fd_a) failed");

    ev::LruDmabufCache<int> cache(2);
    const ev::DmabufCacheKey key_a{id_a, 4096, 1};
    expect(cache.find(key_a) == nullptr, "initial lookup should miss");
    cache.put(key_a, 101);
    int* hit_a = cache.find(key_a);
    expect(hit_a && *hit_a == 101, "expected hit for key_a");

    // Close fd_a and immediately allocate fd_b so kernel reuses the exact same fd number.
    ::close(fd_a);
    const int fd_b = make_temp_fd();
    expect(fd_b >= 0, "mkstemp fd_b failed");
    expect(fd_b == fd_a, "expected kernel to reuse fd integer after close");

    ev::DmabufFileId id_b{};
    expect(ev::fstat_dmabuf_id(fd_b, id_b), "fstat_dmabuf_id(fd_b) failed");
    expect(!(id_a == id_b), "distinct files must have distinct (st_dev, st_ino)");

    const ev::DmabufCacheKey key_b{id_b, 4096, 1};
    expect(cache.find(key_b) == nullptr, "reused fd number must NOT hit old cache entry");
    cache.put(key_b, 202);

    // LRU capacity = 2: inserting key_c must evict least-recently-used key_a (not key_b).
    const int fd_c = make_temp_fd();
    expect(fd_c >= 0, "mkstemp fd_c failed");
    ev::DmabufFileId id_c{};
    expect(ev::fstat_dmabuf_id(fd_c, id_c), "fstat_dmabuf_id(fd_c) failed");
    const ev::DmabufCacheKey key_c{id_c, 4096, 1};
    cache.put(key_c, 303);

    auto st = cache.stats();
    expect(st.entries == 2 && st.evictions == 1, "LRU eviction count mismatch");
    expect(cache.find(key_a) == nullptr, "LRU should have evicted key_a");
    expect(cache.find(key_b) != nullptr && *cache.find(key_b) == 202, "key_b should remain cached");
    expect(cache.erase_file_id(id_b) == 1, "explicit erase_file_id should remove key_b");
    expect(cache.find(key_b) == nullptr, "key_b must miss after explicit invalidation");

    ::close(fd_b);
    ::close(fd_c);

#if defined(__linux__) && !defined(__SANITIZE_THREAD__)
    // 2. On-board hardware OpenCL cl_arm_import_memory_dma_buf fd-reuse regression test.
    auto alloc_heap = [](std::size_t bytes) -> int {
        for (const char* path : {"/dev/dma_heap/system-uncached", "/dev/dma_heap/system"}) {
            const int heap = ::open(path, O_RDONLY | O_CLOEXEC);
            if (heap < 0) continue;
            dma_heap_allocation_data alloc{};
            alloc.len = bytes;
            alloc.fd_flags = O_RDWR | O_CLOEXEC;
            const int rc = ::ioctl(heap, DMA_HEAP_IOCTL_ALLOC, &alloc);
            ::close(heap);
            if (rc == 0) return static_cast<int>(alloc.fd);
        }
        return -1;
    };

    auto& cl_gemm = ev::OpenClMaskGemm::instance();
    if (cl_gemm.supports_dmabuf_import()) {
        constexpr int kC = 32, kH = 16, kW = 16;
        constexpr std::size_t kHW = kH * kW;
        constexpr std::size_t kN = 4;
        const std::size_t proto_bytes = static_cast<std::size_t>(kC) * kH * kW * sizeof(float);
        const std::size_t out_bytes = kN * kHW * sizeof(float);
        const int pfd_a = alloc_heap(proto_bytes);
        const int ofd_a = alloc_heap(out_bytes);
        if (pfd_a >= 0 && ofd_a >= 0) {
            auto fill_f32 = [](int fd, std::size_t bytes, float val) {
                void* ptr = ::mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
                expect(ptr != MAP_FAILED, "mmap dma-buf failed");
                auto* f = static_cast<float*>(ptr);
                std::fill(f, f + bytes / sizeof(float), val);
                ::munmap(ptr, bytes);
            };
            fill_f32(pfd_a, proto_bytes, 1.0f);
            std::vector<float> coeffs(kN * kC, 0.0f);
            for (std::size_t i = 0; i < kN; ++i) coeffs[i * kC] = 1.0f;

            cl_gemm.clear_dmabuf_cache();
            cl_gemm.reset_dmabuf_cache_stats();
            ev::ProtoDmabufDesc pd{};
            pd.fd = pfd_a;
            pd.bytes = proto_bytes;
            pd.c = kC;
            pd.h = kH;
            pd.w = kW;
            pd.c2 = 1;
            pd.w_stride = kW;
            pd.is_nc1hwc2 = false;
            pd.is_int8 = false;
            pd.is_fp16 = false;

            ev::MaskTimings mt1{};
            expect(cl_gemm.run_full_dmabuf(coeffs.data(), kN, pd, ofd_a, out_bytes, &mt1),
                   "first run_full_dmabuf failed");
            auto cs1 = cl_gemm.dmabuf_cache_stats();
            expect(cs1.misses == 2 && cs1.hits == 0, "first run should miss twice (proto + out)");

            // Close output DMA-BUF A and allocate B immediately (same size, same fd number!).
            ::close(ofd_a);
            const int ofd_b = alloc_heap(out_bytes);
            expect(ofd_b >= 0, "alloc out dma-buf B failed");
            expect(ofd_b == ofd_a, "expected DMA-BUF fd reuse (ofd_b == ofd_a)");

            fill_f32(ofd_b, out_bytes, -99.0f);
            fill_f32(pfd_a, proto_bytes, 2.0f);
            ev::MaskTimings mt2{};
            expect(cl_gemm.run_full_dmabuf(coeffs.data(), kN, pd, ofd_b, out_bytes, &mt2),
                   "second run_full_dmabuf failed");
            auto cs2 = cl_gemm.dmabuf_cache_stats();
            expect(cs2.misses == 3 && cs2.hits == 1,
                   "reused DMA-BUF fd B must MISS cache (not reuse A's cl_mem)");

            // Verify GPU actually wrote sigmoid(2.0) into B.
            void* out_ptr = ::mmap(nullptr, out_bytes, PROT_READ, MAP_SHARED, ofd_b, 0);
            expect(out_ptr != MAP_FAILED, "mmap out_b failed");
            const float expected = 1.0f / (1.0f + std::exp(-2.0f));
            const float got0 = static_cast<const float*>(out_ptr)[0];
            ::munmap(out_ptr, out_bytes);
            expect(std::abs(got0 - expected) < 0.02f, "output DMA-BUF B value mismatch");

            cl_gemm.release_dmabuf(ofd_b);
            cl_gemm.release_dmabuf(pfd_a);
            auto cs3 = cl_gemm.dmabuf_cache_stats();
            // Only the already-closed ofd_a entry remains (awaiting LRU eviction), proving
            // ofd_a and ofd_b had distinct (st_dev, st_ino) keys despite sharing the same fd int.
            expect(cs3.entries == 1, "expected only closed ofd_a entry to remain after releasing ofd_b and pfd_a");
            cl_gemm.clear_dmabuf_cache();
            expect(cl_gemm.dmabuf_cache_stats().entries == 0, "clear_dmabuf_cache should empty cache");
            ::close(ofd_b);
            ::close(pfd_a);
            std::cout << "test_dmabuf_cache_fd_reuse (OpenCL HW) PASSED\n";
        } else {
            if (pfd_a >= 0) ::close(pfd_a);
            if (ofd_a >= 0) ::close(ofd_a);
        }
    }
#endif
}

}  // namespace

int main() {
    try {
        test_full_mask_gemm();
        test_roi_mask_gemm();
        test_unpack_proto();
        test_backend_selector();
        test_dmabuf_cache_fd_reuse();
    } catch (const std::exception& err) {
        std::cerr << "test_mask_kernels FAILED: " << err.what() << '\n';
        return EXIT_FAILURE;
    }
    std::cout << "test_mask_kernels PASSED\n";
    return EXIT_SUCCESS;
}
