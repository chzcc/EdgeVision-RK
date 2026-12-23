// Single-chip RK3588 heterogeneous QoS co-location benchmark (M10):
//   Parent process: SoCProbe (timerfd+epoll, 50Hz) + Real-Time 60 FPS 1080P YOLOv8n 6-out pipeline
//   Child process:  Isolated RKLLM Qwen2.5-1.5B worker (optional, coordinated via POSIX shm)
// Supports modes: solo_rt, solo_llm, policy_a, policy_b, policy_c_fixed, policy_c_adaptive.

#include "codec/h264_packet.hpp"
#include "codec/mpp_decoder.hpp"
#include "common/logger.hpp"
#include "inference/npu_pool.hpp"
#include "inference/rkllm_runner.hpp"
#include "probe/flight_recorder.hpp"
#include "probe/soc_probe.hpp"

#include <pthread.h>
#include <sched.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <csignal>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

struct SharedQoS {
    std::atomic<bool> stop{false};
    std::atomic<bool> llm_in_prefill{false};
    std::atomic<std::uint64_t> rt_ewma_us{0};
    std::atomic<std::uint64_t> llm_ready{0};
    std::atomic<std::uint64_t> llm_reqs{0};
    std::atomic<std::uint64_t> llm_gen_tokens{0};
    std::atomic<std::uint64_t> llm_gen_us{0};
    std::atomic<std::uint64_t> llm_prefill_us{0};
    std::atomic<std::uint64_t> llm_pace_us{0};
    std::atomic<int> llm_rc{0};
};

std::uint32_t current_os_tid() noexcept {
    return static_cast<std::uint32_t>(::syscall(SYS_gettid));
}

double pct(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

void pin_current_thread_cpus(const std::vector<int>& cpus, bool try_fifo, int prio) {
    if (!cpus.empty()) {
        cpu_set_t set;
        CPU_ZERO(&set);
        for (int c : cpus) {
            if (c >= 0 && c < CPU_SETSIZE) CPU_SET(c, &set);
        }
        pthread_setaffinity_np(pthread_self(), sizeof(set), &set);
    }
    if (try_fifo) {
        struct sched_param sp{};
        sp.sched_priority = prio;
        if (pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp) != 0) {
            // Non-root fallback leaves SCHED_OTHER active and reports via stderr.
            std::cerr << "WARN: SCHED_FIFO prio=" << prio << " unavailable, continuing SCHED_OTHER\n";
        }
    }
}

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
    std::vector<ev::H264Packet> packets;
    ev::H264Packet cur;
    std::uint64_t next_id = 0;
    for (std::size_t s = 0; s < starts.size(); ++s) {
        const std::size_t beg = starts[s];
        const std::size_t end = (s + 1 < starts.size()) ? starts[s + 1] : data.size();
        const std::size_t hdr = (data[beg + 2] == 1) ? 3 : 4;
        if (beg + hdr >= end) continue;
        const std::uint8_t nal_type = data[beg + hdr] & 0x1f;
        cur.annex_b.insert(cur.annex_b.end(), data.begin() + static_cast<std::ptrdiff_t>(beg),
                           data.begin() + static_cast<std::ptrdiff_t>(end));
        if (nal_type == 5) cur.keyframe = true;
        if (nal_type == 1 || nal_type == 5) {
            cur.frame_id = next_id;
            cur.timestamp_us = static_cast<std::int64_t>(next_id + 1) * 16667;
            ++next_id;
            packets.push_back(std::move(cur));
            cur = {};
        }
    }
    return packets;
}

double read_soc_temp_c() {
    std::ifstream ifs("/sys/class/thermal/thermal_zone0/temp");
    double mc = 0.0;
    if (ifs >> mc) return mc / 1000.0;
    return 0.0;
}

std::string make_llm_prompt() {
    return "On an embedded RK3588 camera system, YOLOv8 detection reported a person crossing "
           "a restricted perimeter while LPDDR4X memory load is elevated. Summarize the risk "
           "and recommend one concise real-time scheduling action in two sentences.";
}

void run_llm_child(SharedQoS* qos, const std::string& shm_name, const std::string& llm_model,
                   int max_new_tokens, std::uint32_t llm_cpu_mask, int llm_cpus,
                   int llm_domain, int fixed_pace_ms, bool adaptive_pace,
                   int adaptive_thresh_us, int adaptive_max_pace_ms,
                   bool use_trace_marker) {
    ev::FlightRecorder recorder;
    recorder.attach(shm_name);
    if (use_trace_marker) {
        recorder.enable_trace_marker();
    }

    ev::RkllmConfig cfg;
    cfg.model_path = llm_model;
    cfg.max_context_len = 512;
    cfg.max_new_tokens = max_new_tokens;
    cfg.enabled_cpus_num = static_cast<std::int8_t>(llm_cpus);
    cfg.enabled_cpus_mask = llm_cpu_mask;
    cfg.base_domain_id = llm_domain;

    ev::RkllmRunner runner;
    if (!runner.init(cfg)) {
        qos->llm_rc.store(1, std::memory_order_release);
        qos->llm_ready.store(2, std::memory_order_release);
        return;
    }
    qos->llm_ready.store(1, std::memory_order_release);

    const std::string prompt = make_llm_prompt();
    const std::uint32_t pid = static_cast<std::uint32_t>(::getpid());

    while (!qos->stop.load(std::memory_order_acquire)) {
        ev::RkllmRunMetrics m;
        ev::RkllmRunner::TokenPacingHook hook;
        if (fixed_pace_ms > 0) {
            const auto sleep_us = static_cast<std::uint32_t>(fixed_pace_ms * 1000);
            hook = [sleep_us](int, std::uint32_t) -> std::uint32_t { return sleep_us; };
        } else if (adaptive_pace) {
            hook = [qos, adaptive_thresh_us, adaptive_max_pace_ms](int, std::uint32_t) -> std::uint32_t {
                const std::uint64_t ewma = qos->rt_ewma_us.load(std::memory_order_relaxed);
                if (ewma <= static_cast<std::uint64_t>(adaptive_thresh_us)) return 0u;
                const std::uint64_t excess = ewma - static_cast<std::uint64_t>(adaptive_thresh_us);
                // Proportional closed-loop back-off capped at adaptive_max_pace_ms.
                const std::uint64_t scaled = excess * 3u;
                const std::uint64_t cap = static_cast<std::uint64_t>(adaptive_max_pace_ms) * 1000ull;
                return static_cast<std::uint32_t>(std::min(scaled, cap));
            };
        }

        qos->llm_in_prefill.store(true, std::memory_order_release);
        auto decode_hook = [qos](bool starting) {
            qos->llm_in_prefill.store(!starting, std::memory_order_release);
        };
        if (!runner.run_prompt(prompt, m, true, true, hook, decode_hook)) {
            qos->llm_in_prefill.store(false, std::memory_order_release);
            qos->llm_rc.store(2, std::memory_order_release);
            break;
        }
        qos->llm_in_prefill.store(false, std::memory_order_release);
        qos->llm_reqs.fetch_add(1, std::memory_order_relaxed);
        qos->llm_gen_tokens.fetch_add(static_cast<std::uint64_t>(m.generate_tokens),
                                      std::memory_order_relaxed);
        qos->llm_gen_us.fetch_add(static_cast<std::uint64_t>(std::max(0.0, m.generate_ms * 1000.0)),
                                  std::memory_order_relaxed);
        qos->llm_prefill_us.fetch_add(static_cast<std::uint64_t>(std::max(0.0, m.prefill_ms * 1000.0)),
                                      std::memory_order_relaxed);
        qos->llm_pace_us.fetch_add(static_cast<std::uint64_t>(std::max(0.0, m.pace_total_ms * 1000.0)),
                                   std::memory_order_relaxed);

        if (recorder.is_open()) {
            for (const auto& ev : m.step_events) {
                recorder.record_span(ev.start_ns, ev.dur_us, ev::TraceTrack::Rkllm,
                                     pid, ev.is_prefill ? 1 : 2,
                                     ev.is_prefill ? "LLM_Prefill" : "LLM_Decode_Step",
                                     static_cast<std::int64_t>(ev.pace_sleep_us));
                if (ev.pace_sleep_us > 0) {
                    recorder.record_span(ev.start_ns + static_cast<std::uint64_t>(ev.dur_us) * 1000ull,
                                         ev.pace_sleep_us, ev::TraceTrack::Scheduler,
                                         pid, 3, "LLM_Pace_Sleep",
                                         static_cast<std::int64_t>(ev.pace_sleep_us));
                }
            }
        }
    }
    recorder.close(false);
}

}  // namespace

int main(int argc, char** argv) {
    std::string mode = "policy_a";
    std::string tag;
    std::string h264_path = "/home/cat/edgeinfer-ws/assets/video/coco_real_1080p.h264";
    std::string det_model = "/home/cat/edgeinfer-ws/assets/models/yolov8n_6out_i8.rknn";
    std::string llm_model = "/home/cat/edgeinfer-ws/assets/models/Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm";
    std::string dump_jsonl;
    std::string csv_path;
    int duration_s = 60;
    int target_fps = 60;
    int max_new_tokens = 64;
    int fixed_pace_ms = 0;
    int adaptive_thresh_us = 12000;
    int adaptive_max_pace_ms = 20;
    int llm_cpus = 4;
    std::uint32_t llm_cpu_mask = 0xf0;
    int llm_domain = 0;
    int probe_interval_ms = 20;
    bool use_trace_marker = false;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--tag" && i + 1 < argc) tag = argv[++i];
        else if (a == "--h264" && i + 1 < argc) h264_path = argv[++i];
        else if (a == "--det-model" && i + 1 < argc) det_model = argv[++i];
        else if (a == "--llm-model" && i + 1 < argc) llm_model = argv[++i];
        else if (a == "--duration-s" && i + 1 < argc) duration_s = std::stoi(argv[++i]);
        else if (a == "--target-fps" && i + 1 < argc) target_fps = std::stoi(argv[++i]);
        else if (a == "--max-new-tokens" && i + 1 < argc) max_new_tokens = std::stoi(argv[++i]);
        else if (a == "--pace-ms" && i + 1 < argc) fixed_pace_ms = std::stoi(argv[++i]);
        else if (a == "--adaptive-thresh-us" && i + 1 < argc) adaptive_thresh_us = std::stoi(argv[++i]);
        else if (a == "--adaptive-max-pace-ms" && i + 1 < argc) adaptive_max_pace_ms = std::stoi(argv[++i]);
        else if (a == "--llm-cpus" && i + 1 < argc) llm_cpus = std::stoi(argv[++i]);
        else if (a == "--llm-cpu-mask" && i + 1 < argc) {
            llm_cpu_mask = static_cast<std::uint32_t>(std::stoul(argv[++i], nullptr, 0));
        } else if (a == "--llm-domain" && i + 1 < argc) llm_domain = std::stoi(argv[++i]);
        else if (a == "--probe-interval-ms" && i + 1 < argc) probe_interval_ms = std::stoi(argv[++i]);
        else if (a == "--trace-marker") use_trace_marker = true;
        else if (a == "--dump" && i + 1 < argc) dump_jsonl = argv[++i];
        else if (a == "--csv" && i + 1 < argc) csv_path = argv[++i];
    }

    if (tag.empty()) tag = mode;
    const bool run_rt = (mode != "solo_llm");
    const bool run_llm = (mode != "solo_rt" && mode != "solo_rt_2core");
    const bool is_partitioned = (mode == "solo_rt_2core" || mode == "policy_b" ||
                                 mode == "policy_c_fixed" || mode == "policy_c_adaptive" ||
                                 mode == "policy_d_exclusive" || mode == "policy_d_adaptive");
    const bool adaptive_pace = (mode == "policy_c_adaptive" || mode == "policy_d_adaptive");

    const std::string shm_name = "/ev_qos_flight_" + std::to_string(::getpid());
    ev::FlightRecorder recorder;
    if (!recorder.create(shm_name, 65536)) {
        std::cerr << "Failed to create FlightRecorder shm\n";
        return 1;
    }
    if (use_trace_marker) {
        const bool ok_tm = recorder.enable_trace_marker();
        std::cerr << "TRACE_MARKER enabled=" << (ok_tm ? 1 : 0) << "\n";
    }

    auto* qos = static_cast<SharedQoS*>(
        ::mmap(nullptr, sizeof(SharedQoS), PROT_READ | PROT_WRITE,
               MAP_SHARED | MAP_ANONYMOUS, -1, 0));
    if (qos == MAP_FAILED) {
        recorder.close(true);
        return 1;
    }
    new (qos) SharedQoS();

    pid_t child = -1;
    if (run_llm) {
        child = ::fork();
        if (child < 0) {
            std::cerr << "fork failed\n";
            return 1;
        }
        if (child == 0) {
            run_llm_child(qos, shm_name, llm_model, max_new_tokens,
                          llm_cpu_mask, llm_cpus, llm_domain,
                          fixed_pace_ms, adaptive_pace,
                          adaptive_thresh_us, adaptive_max_pace_ms,
                          use_trace_marker);
            _exit(qos->llm_rc.load());
        }
        // Wait until LLM model is loaded into memory before starting steady-state measurement window.
        while (qos->llm_ready.load(std::memory_order_acquire) == 0) {
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
        }
        if (qos->llm_ready.load(std::memory_order_acquire) != 1) {
            std::cerr << "LLM child failed to initialize (rc=" << qos->llm_rc.load() << ")\n";
            ::waitpid(child, nullptr, 0);
            recorder.close(true);
            return 2;
        }
    }

    // Start low-overhead SoC telemetry probe thread.
    std::atomic<bool> probe_stop{false};
    ev::SoCProbeStats probe_stats{};
    std::thread probe_thr([&]() {
        ev::SoCProbe probe;
        probe_stats = probe.run(probe_interval_ms, 0, &recorder, probe_stop, 0);
    });

    std::vector<double> e2e_ms, run_ms, post_ms;
    std::uint64_t submitted_frames = 0;
    std::uint64_t completed_frames = 0;
    std::uint64_t miss_16ms = 0;
    std::uint64_t miss_25ms = 0;
    std::uint64_t miss_25ms_prefill = 0;
    std::uint64_t miss_25ms_decode = 0;
    std::uint64_t dropped_frames = 0;

    const double temp_start_c = read_soc_temp_c();
    const auto win_start = Clock::now();
    const auto win_end = win_start + std::chrono::seconds(duration_s);

    if (run_rt) {
        const auto packets = load_h264_packets(h264_path);
        if (packets.empty()) {
            std::cerr << "Failed to load H.264 packets\n";
            qos->stop.store(true);
            probe_stop.store(true);
            probe_thr.join();
            if (child > 0) ::waitpid(child, nullptr, 0);
            recorder.close(true);
            return 3;
        }

        ev::MppDecoder decoder;
        if (!decoder.open()) {
            std::cerr << "MppDecoder::open failed\n";
            return 4;
        }

        ev::RknnDetectorConfig det_cfg;
        det_cfg.model_path = det_model;
        det_cfg.dma_input = true;
        det_cfg.zero_copy_output = true;
        det_cfg.postprocess_backend = ev::PostprocessBackend::Neon;

        const int workers = is_partitioned ? 2 : 3;
        ev::ThreadScheduling sched{};
        if (is_partitioned) {
            sched.pin_a76 = true;
            sched.rt_priority = 50;
        }
        std::mutex mu;
        std::condition_variable cv;
        int inflight = 0;

        ev::NpuPool pool(8, 16, 0, static_cast<std::size_t>(workers),
            [&](ev::InferenceResult r) {
                const double total = r.preprocess_ms + r.timings.infer_ms;
                const std::uint64_t total_us = static_cast<std::uint64_t>(std::max(0.0, total * 1000.0));
                const std::uint64_t prev = qos->rt_ewma_us.load(std::memory_order_relaxed);
                const std::uint64_t next = (prev == 0) ? total_us : ((prev * 7u + total_us) / 8u);
                qos->rt_ewma_us.store(next, std::memory_order_relaxed);

                const std::uint64_t now_ns = ev::FlightRecorder::monotonic_ns();
                const std::uint64_t start_ns = (now_ns > total_us * 1000ull) ? (now_ns - total_us * 1000ull) : 0ull;
                const std::uint32_t tid = use_trace_marker ? current_os_tid() : static_cast<std::uint32_t>(r.core_mask);
                const std::uint32_t pid = static_cast<std::uint32_t>(::getpid());
                recorder.record_span(start_ns, static_cast<std::uint32_t>(total_us),
                                     ev::TraceTrack::Perception, pid, tid,
                                     "E2E_Frame", static_cast<std::int64_t>(r.frame_id));
                recorder.record_span(
                    start_ns + static_cast<std::uint64_t>(r.preprocess_ms * 1000000.0),
                    static_cast<std::uint32_t>(std::max(0.0, r.timings.run_ms * 1000.0)),
                    ev::TraceTrack::Perception, pid, tid,
                    "NPU_Run", static_cast<std::int64_t>(r.frame_id));

                const bool in_prefill = qos->llm_in_prefill.load(std::memory_order_relaxed);
                {
                    std::lock_guard<std::mutex> lk(mu);
                    e2e_ms.push_back(total);
                    run_ms.push_back(r.timings.run_ms);
                    post_ms.push_back(r.timings.postprocess_ms);
                    if (total > 16.667) ++miss_16ms;
                    if (total > 25.0) {
                        ++miss_25ms;
                        if (in_prefill) ++miss_25ms_prefill;
                        else ++miss_25ms_decode;
                    }
                    ++completed_frames;
                    --inflight;
                }
                cv.notify_all();
            }, sched);

        // Prime NpuPool with the first decoded 1080P NV12 DMA-BUF frame.
        std::shared_ptr<const ev::FrameBuffer> init_frame;
        std::size_t init_idx = 0;
        for (int tries = 0; tries < 64 && !init_frame; ++tries) {
            ev::H264Packet p = packets[init_idx % packets.size()];
            p.frame_id = init_idx;
            p.timestamp_us = static_cast<std::int64_t>(init_idx + 1) * 16667;
            ++init_idx;
            if (!decoder.submit(p)) break;
            std::shared_ptr<const ev::FrameBuffer> f;
            if (decoder.receive(f, true) == ev::MppDecoder::ReceiveResult::Frame && f) {
                init_frame = std::move(f);
            }
        }
        if (!init_frame || !pool.start(det_cfg, *init_frame)) {
            std::cerr << "NpuPool::start failed\n";
            qos->stop.store(true);
            probe_stop.store(true);
            probe_thr.join();
            if (child > 0) ::waitpid(child, nullptr, 0);
            recorder.close(true);
            return 5;
        }
        init_frame.reset();

        if (is_partitioned) {
            pin_current_thread_cpus({4, 5}, true, 50);
        }

        const auto frame_period = std::chrono::microseconds(1000000 / std::max(1, target_fps));
        auto next_deadline = Clock::now();
        std::size_t pkt_idx = init_idx;
        std::uint64_t seq_id = 0;

        while (Clock::now() < win_end) {
            const auto& pkt = packets[pkt_idx % packets.size()];
            ++pkt_idx;
            ev::H264Packet paced = pkt;
            paced.frame_id = seq_id;
            paced.timestamp_us = static_cast<std::int64_t>(seq_id + init_idx + 1) * frame_period.count();
            ++seq_id;

            const std::uint64_t d0 = ev::FlightRecorder::monotonic_ns();
            if (decoder.submit(paced)) {
                std::shared_ptr<const ev::FrameBuffer> frame;
                if (decoder.receive(frame, true) == ev::MppDecoder::ReceiveResult::Frame && frame) {
                    const std::uint64_t d1 = ev::FlightRecorder::monotonic_ns();
                    recorder.record_span(d0, static_cast<std::uint32_t>((d1 - d0) / 1000ull),
                                         ev::TraceTrack::Perception, 1, 0, "MppDecode",
                                         static_cast<std::int64_t>(seq_id));
                    bool drop = false;
                    {
                        std::lock_guard<std::mutex> lk(mu);
                        if (inflight >= 4) {
                            drop = true;
                        } else {
                            ++inflight;
                        }
                    }
                    if (!drop) {
                        if (!pool.submit(frame)) {
                            std::lock_guard<std::mutex> lk(mu);
                            --inflight;
                            ++dropped_frames;
                        } else {
                            ++submitted_frames;
                        }
                    } else {
                        ++dropped_frames;
                    }
                }
            }

            next_deadline += frame_period;
            const auto now = Clock::now();
            if (next_deadline > now) {
                std::this_thread::sleep_until(next_deadline);
            } else if (now - next_deadline > std::chrono::milliseconds(100)) {
                next_deadline = now;
            }
        }

        {
            std::unique_lock<std::mutex> lk(mu);
            cv.wait_for(lk, std::chrono::seconds(5), [&]() { return inflight == 0; });
        }
        pool.stop();
    } else {
        // solo_llm: simply wait for measurement window to expire.
        std::this_thread::sleep_until(win_end);
    }

    const double elapsed_s = std::chrono::duration<double>(Clock::now() - win_start).count();
    const double temp_end_c = read_soc_temp_c();
    qos->stop.store(true, std::memory_order_release);
    probe_stop.store(true, std::memory_order_relaxed);
    probe_thr.join();

    if (child > 0) {
        int st = 0;
        ::waitpid(child, &st, 0);
    }

    const std::uint64_t reqs = qos->llm_reqs.load();
    const std::uint64_t gtok = qos->llm_gen_tokens.load();
    const double g_ms = static_cast<double>(qos->llm_gen_us.load()) * 1e-3;
    const double p_ms = static_cast<double>(qos->llm_prefill_us.load()) * 1e-3;
    const double pace_ms = static_cast<double>(qos->llm_pace_us.load()) * 1e-3;
    const double rt_fps = (elapsed_s > 0.0) ? (static_cast<double>(completed_frames) / elapsed_s) : 0.0;
    const double e2e_p50 = pct(e2e_ms, 0.50);
    const double e2e_p95 = pct(e2e_ms, 0.95);
    const double e2e_p99 = pct(e2e_ms, 0.99);
    const double e2e_max = e2e_ms.empty() ? 0.0 : *std::max_element(e2e_ms.begin(), e2e_ms.end());
    const double run_p50 = pct(run_ms, 0.50);
    const double run_p99 = pct(run_ms, 0.99);
    const double post_p50 = pct(post_ms, 0.50);
    const double miss16_pct = completed_frames > 0 ? (100.0 * miss_16ms / completed_frames) : 0.0;
    const double miss25_pct = completed_frames > 0 ? (100.0 * miss_25ms / completed_frames) : 0.0;
    const double llm_tok_s = (g_ms > 0.0) ? (static_cast<double>(gtok) * 1000.0 / g_ms) : 0.0;
    const double llm_avg_prefill_ms = reqs > 0 ? (p_ms / static_cast<double>(reqs)) : 0.0;

    std::cout << std::fixed << std::setprecision(3)
              << "QOS_RESULT mode=" << tag
              << " elapsed_s=" << elapsed_s
              << " rt_frames=" << completed_frames
              << " rt_dropped=" << dropped_frames
              << " rt_fps=" << rt_fps
              << " e2e_p50=" << e2e_p50
              << " e2e_p95=" << e2e_p95
              << " e2e_p99=" << e2e_p99
              << " e2e_max=" << e2e_max
              << " run_p50=" << run_p50
              << " run_p99=" << run_p99
              << " post_p50=" << post_p50
              << " miss16_pct=" << miss16_pct
              << " miss25_pct=" << miss25_pct
              << " miss25_prefill=" << miss_25ms_prefill
              << " miss25_decode=" << miss_25ms_decode
              << " llm_reqs=" << reqs
              << " llm_gen_tok=" << gtok
              << " llm_tok_s=" << llm_tok_s
              << " llm_prefill_ms=" << llm_avg_prefill_ms
              << " llm_pace_ms=" << pace_ms
              << " temp_start_c=" << temp_start_c
              << " temp_end_c=" << temp_end_c
              << " probe_samples=" << probe_stats.samples
              << " probe_cpu_pct=" << probe_stats.self_cpu_pct_single_core << "\n";

    if (!csv_path.empty()) {
        const bool exists = std::ifstream(csv_path).good();
        std::ofstream csv(csv_path, std::ios::app);
        if (!exists && csv) {
            csv << "mode,elapsed_s,rt_frames,rt_dropped,rt_fps,e2e_p50_ms,e2e_p95_ms,e2e_p99_ms,"
                   "e2e_max_ms,run_p50_ms,run_p99_ms,post_p50_ms,miss16_pct,miss25_pct,"
                   "llm_reqs,llm_gen_tok,llm_tok_s,llm_prefill_ms,llm_pace_ms,"
                   "temp_start_c,temp_end_c,probe_cpu_pct\n";
        }
        csv << std::fixed << std::setprecision(3)
            << tag << "," << elapsed_s << "," << completed_frames << "," << dropped_frames << ","
            << rt_fps << "," << e2e_p50 << "," << e2e_p95 << "," << e2e_p99 << "," << e2e_max << ","
            << run_p50 << "," << run_p99 << "," << post_p50 << "," << miss16_pct << "," << miss25_pct << ","
            << reqs << "," << gtok << "," << llm_tok_s << "," << llm_avg_prefill_ms << ","
            << pace_ms << "," << temp_start_c << "," << temp_end_c << ","
            << probe_stats.self_cpu_pct_single_core << "\n";
    }

    if (!dump_jsonl.empty()) {
        // Dump full window (or tail 15s for compact Perfetto files).
        const auto all = recorder.snapshot_window(0, UINT64_MAX);
        if (!all.empty()) {
            const std::uint64_t t_max = all.back().ts_ns;
            const std::uint64_t t_lo = (t_max > 15000000000ull) ? (t_max - 15000000000ull) : 0ull;
            recorder.dump_jsonl(dump_jsonl, t_lo, t_max);
        }
    }

    ::munmap(qos, sizeof(SharedQoS));
    recorder.close(true);
    return 0;
}
