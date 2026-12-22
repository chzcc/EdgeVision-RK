// Single-board deterministic 1080P H.264 Annex-B replay benchmark:
//   Local .h264 -> MppDecoder (NV12 DMA-BUF) -> RGA3 Letterbox -> NpuPool (1 or 3 cores)
// Compares baseline (rknn_outputs_get + Scalar) vs zero-copy native NC1HWC2 + ARMv8.2 NEON.

#include "codec/h264_packet.hpp"
#include "codec/mpp_decoder.hpp"
#include "common/logger.hpp"
#include "inference/npu_pool.hpp"

#include <sys/resource.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <string>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

double cpu_seconds() {
    rusage ru{};
    if (getrusage(RUSAGE_SELF, &ru) != 0) return 0.0;
    return static_cast<double>(ru.ru_utime.tv_sec + ru.ru_stime.tv_sec) +
           static_cast<double>(ru.ru_utime.tv_usec + ru.ru_stime.tv_usec) * 1e-6;
}

double pct(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

// Split an Annex-B H.264 byte stream into frame-level access unit packets.
std::vector<ev::H264Packet> load_h264_packets(const std::string& path) {
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    if (!in) return {};
    const auto sz = static_cast<std::size_t>(in.tellg());
    in.seekg(0);
    std::vector<std::uint8_t> data(sz);
    if (!in.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(sz))) {
        return {};
    }

    std::vector<std::size_t> starts;
    for (std::size_t i = 0; i + 3 < data.size(); ++i) {
        if (data[i] == 0 && data[i + 1] == 0 && data[i + 2] == 1) {
            starts.push_back((i > 0 && data[i - 1] == 0) ? i - 1 : i);
            i += 2;
        }
    }
    if (starts.empty()) return {};

    std::vector<ev::H264Packet> packets;
    ev::H264Packet cur;
    std::uint64_t next_id = 0;
    for (std::size_t s = 0; s < starts.size(); ++s) {
        const std::size_t beg = starts[s];
        const std::size_t end = (s + 1 < starts.size()) ? starts[s + 1] : data.size();
        const std::size_t hdr = (data[beg + 2] == 1) ? 3 : 4;
        if (beg + hdr >= end) continue;
        const std::uint8_t nal_type = data[beg + hdr] & 0x1f;
        const bool is_vcl = (nal_type == 1 || nal_type == 5);
        cur.annex_b.insert(cur.annex_b.end(), data.begin() + static_cast<std::ptrdiff_t>(beg),
                           data.begin() + static_cast<std::ptrdiff_t>(end));
        if (nal_type == 5) cur.keyframe = true;
        if (is_vcl) {
            cur.frame_id = next_id;
            cur.timestamp_us = static_cast<std::int64_t>(next_id + 1) * 33333;
            ++next_id;
            packets.push_back(std::move(cur));
            cur = {};
        }
    }
    return packets;
}

bool run_variant(const char* name, const std::vector<ev::H264Packet>& packets,
                 const std::string& model, int workers, int frames,
                 bool zero_copy_out, ev::PostprocessBackend backend,
                 bool raw_fp16) {
    if (packets.empty()) return false;
    ev::MppDecoder decoder;
    if (!decoder.open()) {
        std::cerr << "MppDecoder::open failed\n";
        return false;
    }

    ev::RknnDetectorConfig cfg;
    cfg.model_path = model;
    cfg.dma_input = true;
    cfg.zero_copy_output = zero_copy_out;
    cfg.postprocess_backend = backend;
    cfg.raw_fp16_output = raw_fp16;

    std::mutex mu;
    std::condition_variable cv;
    int inflight = 0;
    int received = 0;
    int seen_total = 0;
    bool failed = false;
    std::vector<double> prep_ms, run_ms, out_ms, post_ms, e2e_ms;
    prep_ms.reserve(frames);
    run_ms.reserve(frames);
    out_ms.reserve(frames);
    post_ms.reserve(frames);
    e2e_ms.reserve(frames);

    const int warmup = std::min(15, frames / 4 + 1);
    double cpu0 = 0.0;
    Clock::time_point wall0;
    Clock::time_point wall1;

    ev::NpuPool pool(static_cast<std::size_t>(workers * 2),
                     static_cast<std::size_t>(workers * 2), 0,
                     static_cast<std::size_t>(workers),
                     [&](ev::InferenceResult res) {
                         std::lock_guard<std::mutex> lock(mu);
                         --inflight;
                         if (!res.ok) {
                             failed = true;
                             cv.notify_all();
                             return;
                         }
                         ++seen_total;
                         if (seen_total == warmup) {
                             cpu0 = cpu_seconds();
                             wall0 = Clock::now();
                         } else if (seen_total > warmup && received < frames) {
                             ++received;
                             prep_ms.push_back(res.preprocess_ms);
                             run_ms.push_back(res.timings.run_ms);
                             out_ms.push_back(res.timings.output_ms);
                             post_ms.push_back(res.timings.postprocess_ms);
                             e2e_ms.push_back(res.preprocess_ms + res.timings.infer_ms + res.timings.postprocess_ms);
                             if (received == frames) {
                                 wall1 = Clock::now();
                             }
                         }
                         cv.notify_all();
                     });
    bool pool_started = false;
    int submitted = 0;
    std::size_t pkt_idx = 0;
    const int target_submit = frames + warmup;
    while (submitted < target_submit) {
        {
            std::lock_guard<std::mutex> lock(mu);
            if (failed) return false;
        }
        if (!decoder.submit(packets[pkt_idx])) {
            return false;
        }
        pkt_idx = (pkt_idx + 1) % packets.size();
        std::shared_ptr<const ev::FrameBuffer> frame;
        bool wait = true;
        for (;;) {
            const auto st = decoder.receive(frame, wait);
            wait = false;
            if (st == ev::MppDecoder::ReceiveResult::Empty) break;
            if (st == ev::MppDecoder::ReceiveResult::Error) return false;
            if (st == ev::MppDecoder::ReceiveResult::Discarded) continue;
            if (!pool_started) {
                if (!pool.start(cfg, *frame)) return false;
                pool_started = true;
            }
            {
                std::unique_lock<std::mutex> lock(mu);
                cv.wait(lock, [&] { return failed || inflight < workers * 2; });
                if (failed) return false;
                ++inflight;
            }
            if (!pool.submit(std::move(frame))) return false;
            ++submitted;
            if (submitted >= target_submit) break;
        }
    }
    pool.stop();
    if (failed || received < frames) return false;
    const double wall_s = std::chrono::duration<double>(wall1 - wall0).count();
    const double cpu_pct = wall_s > 0.0 ? 100.0 * (cpu_seconds() - cpu0) / wall_s : 0.0;

    std::cout << std::fixed << std::setprecision(3)
              << "REPLAY variant=" << name
              << " workers=" << workers
              << " frames=" << received
              << " fps=" << (received / wall_s)
              << " prep_p50=" << pct(prep_ms, 0.50)
              << " run_p50=" << pct(run_ms, 0.50)
              << " out_p50=" << pct(out_ms, 0.50)
              << " post_p50=" << pct(post_ms, 0.50)
              << " e2e_p50=" << pct(e2e_ms, 0.50)
              << " e2e_p99=" << pct(e2e_ms, 0.99)
              << " cpu_pct=" << cpu_pct << "\n";
    return true;
}

}  // namespace

int main(int argc, char** argv) {
    std::string video, model;
    int workers = 3, frames = 300;
    bool raw_fp16 = false;
    for (int i = 1; i < argc; ++i) {
        std::string k = argv[i];
        auto next = [&]() -> std::string { return argv[++i]; };
        if (k == "--video" && i + 1 < argc) video = next();
        else if (k == "--model" && i + 1 < argc) model = next();
        else if (k == "--pool" && i + 1 < argc) workers = std::stoi(next());
        else if (k == "--frames" && i + 1 < argc) frames = std::stoi(next());
        else if (k == "--raw-fp16") raw_fp16 = true;
    }
    if (video.empty() || model.empty()) {
        std::cerr << "Usage: ev_replay_bench --video FILE.h264 --model MODEL.rknn [--pool 1|3] [--frames N] [--raw-fp16]\n";
        return 1;
    }
    const auto packets = load_h264_packets(video);
    if (packets.empty()) {
        std::cerr << "Failed to parse Annex-B H.264 packets from " << video << "\n";
        return 1;
    }
    std::cout << "Loaded " << packets.size() << " H.264 frames from " << video << "\n";
    if (!run_variant("outputs_get_scalar", packets, model, workers, frames, false,
                     ev::PostprocessBackend::Scalar, raw_fp16)) return 1;
    if (!run_variant("zerocopy_nc1hwc2_neon", packets, model, workers, frames, true,
                     ev::PostprocessBackend::Neon, raw_fp16)) return 1;
    return 0;
}
