#include "common/dma_buf_sync.hpp"
#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "inference/npu_pool.hpp"
#include "inference/rknn_detector.hpp"
#include "inference/rknn_segmenter.hpp"
#include "kernels/mask_gemm.hpp"
#include "kernels/opencl_mask_gemm.hpp"
#include "preprocess/rga_processor.hpp"

#include <opencv2/core.hpp>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <rknn_api.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <numeric>
#include <string>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

struct Stats {
    double p50 = 0.0;
    double p95 = 0.0;
    double p99 = 0.0;
    double mean = 0.0;
};

Stats summarize(std::vector<double> vals) {
    Stats s;
    if (vals.empty()) return s;
    std::sort(vals.begin(), vals.end());
    const double sum = std::accumulate(vals.begin(), vals.end(), 0.0);
    s.mean = sum / static_cast<double>(vals.size());
    auto pct = [&](double p) {
        const std::size_t idx = std::min(vals.size() - 1,
            static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
        return vals[idx];
    };
    s.p50 = pct(0.50);
    s.p95 = pct(0.95);
    s.p99 = pct(0.99);
    return s;
}

double cpu_seconds() {
    rusage ru{};
    if (getrusage(RUSAGE_SELF, &ru) != 0) return 0.0;
    return static_cast<double>(ru.ru_utime.tv_sec + ru.ru_stime.tv_sec) +
           static_cast<double>(ru.ru_utime.tv_usec + ru.ru_stime.tv_usec) * 1e-6;
}

float det_iou(const ev::Detection& a, const ev::Detection& b) {
    const float ix = std::max(0.0f, std::min(a.x2, b.x2) - std::max(a.x1, b.x1));
    const float iy = std::max(0.0f, std::min(a.y2, b.y2) - std::max(a.y1, b.y1));
    const float inter = ix * iy;
    const float area_a = std::max(0.0f, a.x2 - a.x1) * std::max(0.0f, a.y2 - a.y1);
    const float area_b = std::max(0.0f, b.x2 - b.x1) * std::max(0.0f, b.y2 - b.y1);
    const float denom = area_a + area_b - inter;
    return denom > 0.0f ? inter / denom : 0.0f;
}

double mask_cosine(const float* a, const float* b, std::size_t n) {
    double dot = 0.0, na = 0.0, nb = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        dot += static_cast<double>(a[i]) * b[i];
        na += static_cast<double>(a[i]) * a[i];
        nb += static_cast<double>(b[i]) * b[i];
    }
    const double d = std::sqrt(na * nb);
    return d > 0.0 ? dot / d : 1.0;
}

double mask_iou(const float* a, const float* b, std::size_t n, float thr = 0.5f) {
    std::size_t inter = 0, uni = 0;
    for (std::size_t i = 0; i < n; ++i) {
        const bool pa = a[i] > thr;
        const bool pb = b[i] > thr;
        if (pa && pb) ++inter;
        if (pa || pb) ++uni;
    }
    return uni > 0 ? static_cast<double>(inter) / static_cast<double>(uni) : 1.0;
}

// Allocate an NV12 DMA-BUF from system-uncached-dma32 (never CMA).
struct OwnedNv12 {
    ev::FrameBuffer fb;
    ~OwnedNv12() {
        if (fb.virt_addr) munmap(fb.virt_addr, fb.size);
        if (fb.dma_fd >= 0) close(fb.dma_fd);
    }
    bool allocate_from_bgr(const cv::Mat& bgr) {
        const int w = (bgr.cols / 2) * 2;
        const int h = (bgr.rows / 2) * 2;
        cv::Mat resized;
        if (w != bgr.cols || h != bgr.rows) {
            cv::resize(bgr, resized, cv::Size(w, h));
        } else {
            resized = bgr;
        }
        cv::Mat yuv;
        cv::cvtColor(resized, yuv, cv::COLOR_BGR2YUV_I420);
        const int stride = (w + 15) & ~15;
        const std::size_t y_bytes = static_cast<std::size_t>(stride) * h;
        const std::size_t size = y_bytes + y_bytes / 2;
        for (const char* heap : {"/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached"}) {
            const int fd = ev::allocate_dma_heap(heap, size);
            if (fd < 0) continue;
            void* addr = mmap(nullptr, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            if (addr == MAP_FAILED) {
                close(fd);
                continue;
            }
            fb.dma_fd = fd;
            fb.virt_addr = addr;
            fb.size = size;
            break;
        }
        if (fb.dma_fd < 0) return false;
        fb.width = w;
        fb.height = h;
        fb.hor_stride = stride;
        fb.ver_stride = h;
        fb.format = ev::PixelFormat::NV12;
        std::memset(fb.virt_addr, 0, size);
        auto* dst_y = static_cast<std::uint8_t*>(fb.virt_addr);
        auto* dst_uv = dst_y + y_bytes;
        const std::uint8_t* src_y = yuv.data;
        const std::uint8_t* src_u = src_y + static_cast<std::size_t>(w) * h;
        const std::uint8_t* src_v = src_u + static_cast<std::size_t>(w / 2) * (h / 2);
        for (int r = 0; r < h; ++r) {
            std::memcpy(dst_y + r * stride, src_y + r * w, w);
        }
        for (int r = 0; r < h / 2; ++r) {
            std::uint8_t* out_row = dst_uv + r * stride;
            const std::uint8_t* u_row = src_u + r * (w / 2);
            const std::uint8_t* v_row = src_v + r * (w / 2);
            for (int c = 0; c < w / 2; ++c) {
                out_row[c * 2] = u_row[c];
                out_row[c * 2 + 1] = v_row[c];
            }
        }
        return true;
    }
};

cv::Mat make_synthetic_bgr() {
    cv::Mat img(1080, 1920, CV_8UC3, cv::Scalar(114, 114, 114));
    cv::rectangle(img, cv::Rect(200, 180, 320, 620), cv::Scalar(80, 140, 220), cv::FILLED);
    cv::circle(img, cv::Point(960, 540), 180, cv::Scalar(200, 90, 60), cv::FILLED);
    cv::rectangle(img, cv::Rect(1300, 300, 420, 480), cv::Scalar(70, 200, 100), cv::FILLED);
    return img;
}

struct Args {
    std::string mode = "det";
    std::string model;
    std::string image;
    std::string image_list;
    int warmup = 10;
    int iters = 100;
    int pool_workers = 3;
    float conf = 0.25f;
    float nms = 0.45f;
    bool raw_fp16 = false;
    bool zero_copy = false;
    std::string backend = "neon";
    std::string csv_out;
};

Args parse_args(int argc, char** argv) {
    Args a;
    for (int i = 1; i < argc; ++i) {
        std::string k = argv[i];
        auto next = [&]() -> std::string {
            if (i + 1 >= argc) throw std::runtime_error("Missing value for " + k);
            return argv[++i];
        };
        if (k == "--mode") a.mode = next();
        else if (k == "--model") a.model = next();
        else if (k == "--image") a.image = next();
        else if (k == "--image-list") a.image_list = next();
        else if (k == "--warmup") a.warmup = std::stoi(next());
        else if (k == "--iters") a.iters = std::stoi(next());
        else if (k == "--pool") a.pool_workers = std::stoi(next());
        else if (k == "--conf") a.conf = std::stof(next());
        else if (k == "--nms") a.nms = std::stof(next());
        else if (k == "--raw-fp16") a.raw_fp16 = true;
        else if (k == "--zero-copy-output") a.zero_copy = true;
        else if (k == "--backend") a.backend = next();
        else if (k == "--csv") a.csv_out = next();
        else throw std::runtime_error("Unknown arg: " + k);
    }
    return a;
}

ev::PostprocessBackend parse_pp_backend(const std::string& s) {
    if (s == "scalar") return ev::PostprocessBackend::Scalar;
    if (s == "neon") return ev::PostprocessBackend::Neon;
    return ev::PostprocessBackend::Auto;
}

int run_det(const Args& args) {
    cv::Mat bgr = args.image.empty() ? make_synthetic_bgr() : cv::imread(args.image, cv::IMREAD_COLOR);
    if (bgr.empty()) {
        std::cerr << "Failed to load image\n";
        return 1;
    }
    OwnedNv12 nv12;
    if (!nv12.allocate_from_bgr(bgr)) {
        std::cerr << "Failed to allocate NV12 DMA-BUF\n";
        return 1;
    }

    auto bench_variant = [&](const char* name, bool zc_out, bool raw_fp16, ev::PostprocessBackend bk,
                             std::vector<ev::Detection>& sample_dets) -> bool {
        ev::RknnDetectorConfig cfg;
        cfg.model_path = args.model;
        cfg.core_mask = RKNN_NPU_CORE_0;
        cfg.dma_input = true;
        cfg.conf_threshold = args.conf;
        cfg.nms_threshold = args.nms;
        cfg.raw_fp16_output = raw_fp16;
        cfg.zero_copy_output = zc_out;
        cfg.postprocess_backend = bk;

        ev::RknnDetector det(cfg);
        if (!det.init()) return false;
        ev::RgaProcessor rga;
        ev::RgaRgbTarget target(*det.dma_input());
        ev::LetterboxInfo lb;
        if (!rga.letterbox_nv12_to_rgb(nv12.fb, target, lb)) return false;

        std::vector<ev::Detection> dets;
        ev::InferTimings tm;
        for (int i = 0; i < args.warmup; ++i) {
            if (!det.infer_dma_input(lb, dets, &tm)) return false;
        }
        std::vector<double> run_ms, sdk_ms, out_ms, post_ms, tot_ms;
        run_ms.reserve(args.iters);
        sdk_ms.reserve(args.iters);
        out_ms.reserve(args.iters);
        post_ms.reserve(args.iters);
        tot_ms.reserve(args.iters);

        const double cpu0 = cpu_seconds();
        const auto wall0 = Clock::now();
        for (int i = 0; i < args.iters; ++i) {
            if (!det.infer_dma_input(lb, dets, &tm)) return false;
            run_ms.push_back(tm.run_ms);
            if (tm.sdk_run_available) sdk_ms.push_back(tm.sdk_run_ms);
            out_ms.push_back(tm.output_ms);
            post_ms.push_back(tm.postprocess_ms);
            tot_ms.push_back(tm.run_ms + tm.output_ms + tm.postprocess_ms);
        }
        const double wall_s = std::chrono::duration<double>(Clock::now() - wall0).count();
        const double cpu_pct = wall_s > 0 ? 100.0 * (cpu_seconds() - cpu0) / wall_s : 0.0;
        sample_dets = dets;

        const auto sr = summarize(run_ms);
        const auto ss = summarize(sdk_ms);
        const auto so = summarize(out_ms);
        const auto sp = summarize(post_ms);
        const auto st = summarize(tot_ms);
        std::cout << std::fixed << std::setprecision(3)
                  << "DET variant=" << name
                  << " iters=" << args.iters
                  << " dets=" << dets.size()
                  << " after_sum=" << tm.postprocess.after_score_sum
                  << " after_conf=" << tm.postprocess.after_confidence
                  << " run_p50=" << sr.p50 << " run_p99=" << sr.p99
                  << " sdk_p50=" << ss.p50
                  << " out_p50=" << so.p50 << " out_p99=" << so.p99
                  << " post_p50=" << sp.p50 << " post_p99=" << sp.p99
                  << " total_p50=" << st.p50 << " total_p99=" << st.p99
                  << " fps=" << (args.iters / wall_s)
                  << " cpu_pct=" << cpu_pct << "\n";
        return true;
    };

    std::vector<ev::Detection> base_dets, zc_s_dets, zc_n_dets;
    if (!bench_variant("outputs_get_default", false, args.raw_fp16, ev::PostprocessBackend::Scalar, base_dets)) return 1;
    if (!bench_variant("zerocopy_nc1hwc2_scalar", true, args.raw_fp16, ev::PostprocessBackend::Scalar, zc_s_dets)) return 1;
    if (!bench_variant("zerocopy_nc1hwc2_neon", true, args.raw_fp16, ev::PostprocessBackend::Neon, zc_n_dets)) return 1;

    auto check_parity = [&](const char* label, const std::vector<ev::Detection>& cand) {
        double min_iou = 1.0, max_score_diff = 0.0;
        const std::size_t n = std::min(base_dets.size(), cand.size());
        for (std::size_t i = 0; i < n; ++i) {
            min_iou = std::min(min_iou, static_cast<double>(det_iou(base_dets[i], cand[i])));
            max_score_diff = std::max(max_score_diff, static_cast<double>(std::fabs(base_dets[i].score - cand[i].score)));
        }
        std::cout << std::fixed << std::setprecision(6)
                  << "PARITY " << label << " base_n=" << base_dets.size()
                  << " cand_n=" << cand.size()
                  << " min_iou=" << min_iou
                  << " max_score_diff=" << max_score_diff << "\n";
    };
    check_parity("zc_scalar_vs_base", zc_s_dets);
    check_parity("zc_neon_vs_base", zc_n_dets);
    return 0;
}

int run_det_pool(const Args& args) {
    cv::Mat bgr = args.image.empty() ? make_synthetic_bgr() : cv::imread(args.image, cv::IMREAD_COLOR);
    if (bgr.empty()) return 1;
    OwnedNv12 nv12;
    if (!nv12.allocate_from_bgr(bgr)) return 1;
    auto frame = std::shared_ptr<const ev::FrameBuffer>(&nv12.fb, [](const ev::FrameBuffer*) {});

    auto bench_pool = [&](const char* name, bool zc_out, ev::PostprocessBackend bk) -> bool {
        ev::RknnDetectorConfig cfg;
        cfg.model_path = args.model;
        cfg.dma_input = true;
        cfg.conf_threshold = args.conf;
        cfg.nms_threshold = args.nms;
        cfg.raw_fp16_output = args.raw_fp16;
        cfg.zero_copy_output = zc_out;
        cfg.postprocess_backend = bk;

        std::mutex mu;
        std::condition_variable cv;
        int inflight = 0;
        int seen = 0;
        int received = 0;
        bool failed = false;
        std::vector<double> out_ms, post_ms, tot_ms;
        out_ms.reserve(args.iters);
        post_ms.reserve(args.iters);
        tot_ms.reserve(args.iters);
        double cpu0 = 0.0;
        Clock::time_point wall0, wall1;

        ev::NpuPool pool(static_cast<std::size_t>(args.pool_workers * 2),
                         static_cast<std::size_t>(args.pool_workers * 2), 0,
                         static_cast<std::size_t>(args.pool_workers),
                         [&](ev::InferenceResult res) {
                             std::lock_guard<std::mutex> lock(mu);
                             --inflight;
                             if (!res.ok) {
                                 failed = true;
                                 cv.notify_all();
                                 return;
                             }
                             ++seen;
                             if (seen == args.warmup) {
                                 cpu0 = cpu_seconds();
                                 wall0 = Clock::now();
                             } else if (seen > args.warmup && received < args.iters) {
                                 ++received;
                                 out_ms.push_back(res.timings.output_ms);
                                 post_ms.push_back(res.timings.postprocess_ms);
                                 tot_ms.push_back(res.preprocess_ms + res.timings.infer_ms + res.timings.postprocess_ms);
                                 if (received == args.iters) wall1 = Clock::now();
                             }
                             cv.notify_all();
                         });
        if (!pool.start(cfg, *frame)) return false;

        const int total_submit = args.warmup + args.iters;
        for (int i = 0; i < total_submit; ++i) {
            {
                std::unique_lock<std::mutex> lock(mu);
                cv.wait(lock, [&] { return failed || inflight < args.pool_workers * 2; });
                if (failed) return false;
                ++inflight;
            }
            auto f = std::make_shared<ev::FrameBuffer>();
            f->frame_id = static_cast<std::uint64_t>(i);
            f->width = nv12.fb.width;
            f->height = nv12.fb.height;
            f->hor_stride = nv12.fb.hor_stride;
            f->ver_stride = nv12.fb.ver_stride;
            f->format = nv12.fb.format;
            f->dma_fd = nv12.fb.dma_fd;
            f->virt_addr = nv12.fb.virt_addr;
            f->size = nv12.fb.size;
            if (!pool.submit(std::move(f))) return false;
        }
        pool.stop();
        if (failed || received < args.iters) return false;
        const double wall_s = std::chrono::duration<double>(wall1 - wall0).count();
        const double cpu_pct = wall_s > 0 ? 100.0 * (cpu_seconds() - cpu0) / wall_s : 0.0;

        const auto so = summarize(out_ms);
        const auto sp = summarize(post_ms);
        const auto st = summarize(tot_ms);
        std::cout << std::fixed << std::setprecision(3)
                  << "POOL variant=" << name
                  << " workers=" << args.pool_workers
                  << " iters=" << args.iters
                  << " fps=" << (args.iters / wall_s)
                  << " out_p50=" << so.p50
                  << " post_p50=" << sp.p50
                  << " frame_p50=" << st.p50 << " frame_p99=" << st.p99
                  << " cpu_pct=" << cpu_pct << "\n";
        return true;
    };

    if (!bench_pool("outputs_get_scalar", false, ev::PostprocessBackend::Scalar)) return 1;
    if (!bench_pool("zerocopy_nc1hwc2_neon", true, ev::PostprocessBackend::Neon)) return 1;
    return 0;
}

int run_seg(const Args& args) {
    cv::Mat bgr = args.image.empty() ? make_synthetic_bgr() : cv::imread(args.image, cv::IMREAD_COLOR);
    if (bgr.empty()) return 1;
    OwnedNv12 nv12;
    if (!nv12.allocate_from_bgr(bgr)) return 1;

    ev::RknnSegmenterConfig cfg;
    cfg.model_path = args.model;
    cfg.core_mask = RKNN_NPU_CORE_0;
    cfg.conf_threshold = args.conf;
    cfg.nms_threshold = args.nms;
    cfg.postprocess_backend = parse_pp_backend(args.backend);
    cfg.mask_backend = ev::MaskBackend::Neon;
    ev::RknnSegmenter seg(cfg);
    if (!seg.init()) return 1;

    ev::RgaProcessor rga;
    ev::RgaRgbTarget target(*seg.dma_input());
    ev::LetterboxInfo lb;
    if (!rga.letterbox_nv12_to_rgb(nv12.fb, target, lb)) return 1;

    std::vector<ev::SegDetection> dets;
    std::vector<float> masks;
    ev::SegTimings tm;
    for (int i = 0; i < args.warmup; ++i) {
        if (!seg.infer_dma_input(lb, dets, masks, &tm, false)) return 1;
    }
    std::vector<double> run_ms, sync_ms, post_ms, unpack_ms, mask_ms;
    for (int i = 0; i < args.iters; ++i) {
        if (!seg.infer_dma_input(lb, dets, masks, &tm, false)) return 1;
        run_ms.push_back(tm.run_ms);
        sync_ms.push_back(tm.output_sync_ms);
        post_ms.push_back(tm.postprocess_ms);
        unpack_ms.push_back(tm.proto_unpack_ms);
        mask_ms.push_back(tm.mask_total_ms);
    }
    std::cout << std::fixed << std::setprecision(3)
              << "SEG_E2E dets=" << dets.size()
              << " run_p50=" << summarize(run_ms).p50
              << " sync_p50=" << summarize(sync_ms).p50
              << " post_p50=" << summarize(post_ms).p50
              << " proto_unpack_p50=" << summarize(unpack_ms).p50
              << " mask_neon_p50=" << summarize(mask_ms).p50
              << " opencl_avail=" << ev::opencl_mask_available()
              << " opencl_dev=\"" << ev::OpenClMaskGemm::instance().device_name() << "\""
              << " opencl_fp16=" << ev::OpenClMaskGemm::instance().supports_fp16()
              << " opencl_dmabuf=" << ev::OpenClMaskGemm::instance().supports_dmabuf_import() << "\n";
    std::cout << "OPENCL_EXT " << ev::OpenClMaskGemm::instance().extensions() << "\n";

    // Always unpack the real NPU proto tensor before running controlled mask microbenchmarks
    // (in case the test image yielded 0 detections above conf threshold).
    seg.unpack_proto_now();
    // Controlled mask-synthesis microbenchmark across N = {1, 5, 15, 30} using real NPU proto.
    const int pc = seg.proto_c(), ph = seg.proto_h(), pw = seg.proto_w();
    const std::size_t hw = static_cast<std::size_t>(ph) * pw;
    const auto& proto = seg.last_proto_f32();
    const auto proto_dmabuf = seg.proto_dmabuf_desc();
    std::cout << "PROTO_DMABUF fd=" << proto_dmabuf.fd << " bytes=" << proto_dmabuf.bytes
              << " c=" << proto_dmabuf.c << " h=" << proto_dmabuf.h << " w=" << proto_dmabuf.w
              << " c2=" << proto_dmabuf.c2 << " w_stride=" << proto_dmabuf.w_stride
              << " nc1hwc2=" << proto_dmabuf.is_nc1hwc2 << " i8=" << proto_dmabuf.is_int8
              << " fp16=" << proto_dmabuf.is_fp16 << " zp=" << proto_dmabuf.zp
              << " scale=" << proto_dmabuf.scale << "\n";
    const std::array<int, 4> counts{1, 5, 15, 30};

    // Allocate reusable output DMA-BUF for OpenCL zero-copy mask synthesis (max N=30).
    int out_dmabuf_fd = -1;
    void* out_dmabuf_ptr = nullptr;
    const std::size_t out_dmabuf_bytes = 30u * hw * sizeof(float);
    if (ev::OpenClMaskGemm::instance().supports_dmabuf_import() && proto_dmabuf.fd >= 0) {
        for (const char* heap : {"/dev/dma_heap/system", "/dev/dma_heap/system-uncached"}) {
            const int fd = ev::allocate_dma_heap(heap, out_dmabuf_bytes);
            if (fd < 0) continue;
            void* ptr = mmap(nullptr, out_dmabuf_bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            if (ptr == MAP_FAILED) {
                close(fd);
                continue;
            }
            out_dmabuf_fd = fd;
            out_dmabuf_ptr = ptr;
            break;
        }
    }

    std::ofstream csv;
    if (!args.csv_out.empty()) {
        csv.open(args.csv_out);
        csv << "n_obj,backend,mode,total_p50_ms,compute_p50_ms,dispatch_p50_ms,cos_vs_scalar,iou_vs_scalar\n";
    }

    for (int n : counts) {
        std::vector<float> coeffs(static_cast<std::size_t>(n) * pc);
        std::vector<ev::ProtoBoxRoi> rois(static_cast<std::size_t>(n));
        // Deterministic realistic mix of coefficients and medium-sized bbox ROIs (~15% area each).
        for (int i = 0; i < n; ++i) {
            for (int k = 0; k < pc; ++k) {
                coeffs[i * pc + k] = std::sin(static_cast<float>(i * 37 + k * 13) * 0.17f) * 0.6f;
            }
            const int rw = 48 + (i * 19) % 48;  // 48..95 in 160x160 proto space
            const int rh = 48 + (i * 23) % 48;
            const int x1 = (i * 29) % (pw - rw);
            const int y1 = (i * 31) % (ph - rh);
            rois[i] = {x1, y1, x1 + rw, y1 + rh};
        }

        std::vector<float> ref_masks(static_cast<std::size_t>(n) * hw);
        std::vector<float> out_masks(static_cast<std::size_t>(n) * hw);

        auto bench_mask = [&](const char* label, ev::MaskBackend bk, bool roi) {
            if (bk == ev::MaskBackend::OpenCL && !ev::opencl_mask_available()) return;
            ev::MaskTimings mt;
            const int reps = (bk == ev::MaskBackend::Scalar && n >= 15) ? 20 : 50;
            for (int r = 0; r < 5; ++r) {
                if (roi) ev::synthesize_masks_roi(coeffs.data(), rois.data(), n, proto.data(), pc, ph, pw, out_masks.data(), bk, &mt);
                else ev::synthesize_masks_full(coeffs.data(), n, proto.data(), pc, ph, pw, out_masks.data(), bk, &mt);
            }
            std::vector<double> tot, cmp, dsp;
            for (int r = 0; r < reps; ++r) {
                if (roi) ev::synthesize_masks_roi(coeffs.data(), rois.data(), n, proto.data(), pc, ph, pw, out_masks.data(), bk, &mt);
                else ev::synthesize_masks_full(coeffs.data(), n, proto.data(), pc, ph, pw, out_masks.data(), bk, &mt);
                tot.push_back(mt.total_ms);
                cmp.push_back(mt.compute_ms);
                dsp.push_back(mt.dispatch_or_map_ms);
            }
            if (!roi && bk == ev::MaskBackend::Scalar) {
                ref_masks = out_masks;
            }
            const double cos_v = roi ? 1.0 : mask_cosine(ref_masks.data(), out_masks.data(), ref_masks.size());
            const double iou_v = roi ? 1.0 : mask_iou(ref_masks.data(), out_masks.data(), ref_masks.size());
            const auto st = summarize(tot), sc = summarize(cmp), sd = summarize(dsp);
            std::cout << std::fixed << std::setprecision(4)
                      << "MASK n=" << n << " backend=" << label
                      << " mode=" << (roi ? "roi" : "full")
                      << " total_p50=" << st.p50 << " compute_p50=" << sc.p50
                      << " dispatch_p50=" << sd.p50
                      << " dev_timed=" << mt.device_timed
                      << " cos=" << cos_v << " iou=" << iou_v << "\n";
            if (csv.is_open()) {
                csv << n << "," << label << "," << (roi ? "roi" : "full") << ","
                    << st.p50 << "," << sc.p50 << "," << sd.p50 << "," << cos_v << "," << iou_v << "\n";
            }
        };

        bench_mask("scalar", ev::MaskBackend::Scalar, false);
        bench_mask("neon", ev::MaskBackend::Neon, false);
        bench_mask("opencl", ev::MaskBackend::OpenCL, false);
        if (out_dmabuf_fd >= 0 && ev::OpenClMaskGemm::instance().supports_dmabuf_import()) {
            ev::MaskTimings mt;
            bool ok_zc = true;
            for (int r = 0; r < 5 && ok_zc; ++r) {
                ok_zc = ev::OpenClMaskGemm::instance().run_full_dmabuf(
                    coeffs.data(), n, proto_dmabuf, out_dmabuf_fd, out_dmabuf_bytes, &mt);
            }
            if (ok_zc) {
                std::vector<double> tot, cmp, dsp;
                for (int r = 0; r < 50; ++r) {
                    if (!ev::OpenClMaskGemm::instance().run_full_dmabuf(
                            coeffs.data(), n, proto_dmabuf, out_dmabuf_fd, out_dmabuf_bytes, &mt)) {
                        ok_zc = false;
                        break;
                    }
                    tot.push_back(mt.total_ms);
                    cmp.push_back(mt.compute_ms);
                    dsp.push_back(mt.dispatch_or_map_ms);
                }
                if (ok_zc) {
                    // Sync DMA-BUF for CPU readback verification (outside kernel timing).
                    ev::sync_dma_buf(out_dmabuf_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
                    const auto* out_f32 = static_cast<const float*>(out_dmabuf_ptr);
                    const double cos_v = mask_cosine(ref_masks.data(), out_f32, ref_masks.size());
                    const double iou_v = mask_iou(ref_masks.data(), out_f32, ref_masks.size());
                    ev::sync_dma_buf(out_dmabuf_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
                    const auto st = summarize(tot), sc = summarize(cmp), sd = summarize(dsp);
                    std::cout << std::fixed << std::setprecision(4)
                              << "MASK n=" << n << " backend=opencl_dmabuf mode=full"
                              << " total_p50=" << st.p50 << " compute_p50=" << sc.p50
                              << " dispatch_p50=" << sd.p50
                              << " dev_timed=" << mt.device_timed
                              << " cos=" << cos_v << " iou=" << iou_v << "\n";
                    if (csv.is_open()) {
                        csv << n << ",opencl_dmabuf,full,"
                            << st.p50 << "," << sc.p50 << "," << sd.p50 << ","
                            << cos_v << "," << iou_v << "\n";
                    }
                }
            }
            if (!ok_zc) {
                std::cout << "MASK n=" << n << " backend=opencl_dmabuf mode=full status=FAILED\n";
            }
        }
        bench_mask("scalar", ev::MaskBackend::Scalar, true);
        bench_mask("neon", ev::MaskBackend::Neon, true);
    }
    // B2-2: Measure cold clImportMemoryARM cost separately (N=30, cache cleared before each run).
    if (out_dmabuf_fd >= 0 && ev::OpenClMaskGemm::instance().supports_dmabuf_import()) {
        constexpr std::size_t kColdN = 30;
        constexpr int kColdIters = 30;
        std::vector<float> cold_coeffs(kColdN * static_cast<std::size_t>(pc));
        for (std::size_t i = 0; i < cold_coeffs.size(); ++i) {
            cold_coeffs[i] = static_cast<float>(static_cast<int>(i % 19) - 9) * 0.04f;
        }
        std::vector<double> imp_ms, tot_cold_ms;
        imp_ms.reserve(kColdIters);
        tot_cold_ms.reserve(kColdIters);
        bool cold_ok = true;
        for (int r = 0; r < kColdIters; ++r) {
            ev::OpenClMaskGemm::instance().clear_dmabuf_cache();
            ev::MaskTimings mt;
            if (!ev::OpenClMaskGemm::instance().run_full_dmabuf(
                    cold_coeffs.data(), kColdN, proto_dmabuf, out_dmabuf_fd, out_dmabuf_bytes, &mt)) {
                cold_ok = false;
                break;
            }
            if (mt.dmabuf_cache_hit) {
                cold_ok = false;
                break;
            }
            imp_ms.push_back(mt.import_ms);
            tot_cold_ms.push_back(mt.total_ms);
        }
        if (cold_ok && !imp_ms.empty()) {
            const auto si = summarize(imp_ms);
            const auto st = summarize(tot_cold_ms);
            std::cout << std::fixed << std::setprecision(4)
                      << "OPENCL_DMABUF_COLD_IMPORT n=" << kColdN
                      << " iters=" << kColdIters
                      << " import_p50_ms=" << si.p50
                      << " import_p99_ms=" << si.p99
                      << " total_cold_p50_ms=" << st.p50
                      << " total_cold_p99_ms=" << st.p99 << "\n";
        } else {
            std::cout << "OPENCL_DMABUF_COLD_IMPORT status=FAILED\n";
        }
    }
    ev::OpenClMaskGemm::instance().clear_dmabuf_cache();
    if (out_dmabuf_ptr) munmap(out_dmabuf_ptr, out_dmabuf_bytes);
    if (out_dmabuf_fd >= 0) close(out_dmabuf_fd);
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    try {
        cv::setNumThreads(0);
        const auto args = parse_args(argc, argv);
        if (args.model.empty()) {
            std::cerr << "Usage: ev_seg_bench --mode det|det_pool|seg --model MODEL [--image IMG] [--warmup N] [--iters N] [--pool 1|3] [--raw-fp16] [--csv OUT]\n";
            return 1;
        }
        if (args.mode == "det") return run_det(args);
        if (args.mode == "det_pool") return run_det_pool(args);
        if (args.mode == "seg") return run_seg(args);
        std::cerr << "Unknown mode: " << args.mode << "\n";
        return 1;
    } catch (const std::exception& e) {
        std::cerr << "Error: " << e.what() << "\n";
        return 1;
    }
}
