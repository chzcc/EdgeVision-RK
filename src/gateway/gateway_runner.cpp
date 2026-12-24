#include "gateway/gateway_runner.hpp"

#include "codec/h264_packet.hpp"
#include "codec/mpp_decoder.hpp"
#include "codec/mpp_encoder.hpp"
#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "common/thread_scheduling.hpp"
#include "gateway/event_dispatcher.hpp"
#include "gateway/event_engine.hpp"
#include "gateway/gateway_config.hpp"
#include "gateway/multimodal_worker.hpp"
#include "inference/npu_pool.hpp"
#include "output/osd_drawer.hpp"
#include "probe/flight_recorder.hpp"
#include "probe/soc_probe.hpp"
#include "preprocess/rga_processor.hpp"
#include "stream/rtsp_publisher.hpp"
#include "stream/rtsp_source.hpp"
#include "tracking/byte_tracker.hpp"

#include <dirent.h>
#include <pthread.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <thread>
#include <tuple>
#include <unordered_map>
#include <utility>
#include <vector>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
using Layout = std::tuple<int, int, int, int>;

std::uint32_t current_tid() noexcept {
    return static_cast<std::uint32_t>(::syscall(SYS_gettid));
}

Layout layout_of(const FrameBuffer& f) {
    return {f.width, f.height, f.hor_stride, f.ver_stride};
}

int count_open_fds() {
    auto* dir = ::opendir("/proc/self/fd");
    if (!dir) return -1;
    int count = -1;
    while (const auto* ent = ::readdir(dir)) {
        if (ent->d_name[0] != '.') ++count;
    }
    ::closedir(dir);
    return count;
}

void dump_open_fds(const char* label) {
    auto* dir = ::opendir("/proc/self/fd");
    if (!dir) return;
    const int dir_fd = ::dirfd(dir);
    std::vector<std::pair<int, std::string>> entries;
    while (const auto* ent = ::readdir(dir)) {
        if (ent->d_name[0] == '.') continue;
        const int fd = std::atoi(ent->d_name);
        if (fd == dir_fd) continue;
        std::string proc_path = std::string("/proc/self/fd/") + ent->d_name;
        char target[512];
        const ssize_t n = ::readlink(proc_path.c_str(), target, sizeof(target) - 1);
        if (n >= 0) {
            target[n] = '\0';
            entries.emplace_back(fd, std::string(target, static_cast<std::size_t>(n)));
        } else {
            entries.emplace_back(fd, "<unreadable>");
        }
    }
    ::closedir(dir);
    std::sort(entries.begin(), entries.end());
    std::cout << "gateway_fd_snapshot label=" << label << " count=" << entries.size() << '\n';
    for (const auto& [fd, path] : entries) {
        std::cout << "  fd=" << fd << " -> " << path << '\n';
    }
}

struct FrameStageTimestamps {
    std::int64_t pkt_submit_us = 0;
    std::int64_t dec_out_us = 0;
};

double read_cpu_s() {
    rusage u{};
    if (::getrusage(RUSAGE_SELF, &u) != 0) return 0.0;
    return static_cast<double>(u.ru_utime.tv_sec + u.ru_stime.tv_sec) +
           static_cast<double>(u.ru_utime.tv_usec + u.ru_stime.tv_usec) / 1e6;
}

double percentile(std::vector<double> v, double p) {
    if (v.empty()) return 0.0;
    std::sort(v.begin(), v.end());
    const std::size_t idx = std::min(v.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(v.size() - 1))));
    return v[idx];
}

std::vector<H264Packet> load_h264_annexb(const std::string& path) {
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
    std::vector<H264Packet> packets;
    H264Packet cur;
    std::uint64_t next_id = 0;
    for (std::size_t s = 0; s < starts.size(); ++s) {
        const std::size_t beg = starts[s];
        const std::size_t end = (s + 1 < starts.size()) ? starts[s + 1] : data.size();
        const std::size_t hdr = (data[beg + 2] == 1) ? 3 : 4;
        if (beg + hdr >= end) continue;
        const std::uint8_t nal_type = data[beg + hdr] & 0x1fu;
        cur.annex_b.insert(cur.annex_b.end(),
                           data.begin() + static_cast<std::ptrdiff_t>(beg),
                           data.begin() + static_cast<std::ptrdiff_t>(end));
        if (nal_type == 5) cur.keyframe = true;
        if (nal_type == 1 || nal_type == 5) {
            cur.frame_id = next_id++;
            packets.push_back(std::move(cur));
            cur = {};
        }
    }
    return packets;
}

class OsdSurface {
public:
    OsdSurface() = default;
    ~OsdSurface() { reset(); }
    OsdSurface(const OsdSurface&) = delete;
    OsdSurface& operator=(const OsdSurface&) = delete;

    const FrameBuffer* prepare(const FrameBuffer& frame) {
        if (buffer_.virt_addr && layout_of(buffer_) == layout_of(frame)) {
            buffer_.frame_id = frame.frame_id;
            buffer_.channel_id = frame.channel_id;
            buffer_.timestamp_us = frame.timestamp_us;
            return &buffer_;
        }
        reset();
        std::tie(buffer_.width, buffer_.height, buffer_.hor_stride, buffer_.ver_stride) = layout_of(frame);
        const std::size_t y = static_cast<std::size_t>(buffer_.hor_stride) * buffer_.ver_stride;
        buffer_.size = y + y / 2;
        for (const char* heap : {"/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached"}) {
            const int fd = allocate_dma_heap(heap, buffer_.size);
            if (fd < 0) continue;
            void* addr = ::mmap(nullptr, buffer_.size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            if (addr == MAP_FAILED) {
                ::close(fd);
                continue;
            }
            buffer_.dma_fd = fd;
            buffer_.virt_addr = addr;
            buffer_.frame_id = frame.frame_id;
            buffer_.channel_id = frame.channel_id;
            buffer_.timestamp_us = frame.timestamp_us;
            return &buffer_;
        }
        return nullptr;
    }

private:
    void reset() {
        if (buffer_.virt_addr) ::munmap(buffer_.virt_addr, buffer_.size);
        if (buffer_.dma_fd >= 0) ::close(buffer_.dma_fd);
        buffer_.virt_addr = nullptr;
        buffer_.dma_fd = -1;
    }

    FrameBuffer buffer_;
};

void pin_rt_worker(int prio, bool pin_a76, const char* name) {
    ::pthread_setname_np(::pthread_self(), name);
    if (pin_a76) {
        cpu_set_t set;
        CPU_ZERO(&set);
        CPU_SET(4, &set);
        CPU_SET(5, &set);
        ::pthread_setaffinity_np(::pthread_self(), sizeof(set), &set);
    }
    if (prio > 0) {
        sched_param sp{};
        sp.sched_priority = prio;
        if (::pthread_setschedparam(::pthread_self(), SCHED_FIFO, &sp) != 0) {
            EV_LOG_WARN(name, " SCHED_FIFO prio=", prio, " unavailable, using SCHED_OTHER");
        }
    }
}

}  // namespace

int run_gateway_from_config(const std::string& config_path) {
    const GatewayConfig cfg = load_gateway_config(config_path);

    sigset_t signals;
    sigemptyset(&signals);
    sigaddset(&signals, SIGINT);
    sigaddset(&signals, SIGTERM);
    if (::pthread_sigmask(SIG_BLOCK, &signals, nullptr) != 0 || std::signal(SIGPIPE, SIG_IGN) == SIG_ERR) {
        EV_LOG_ERROR("gateway: failed to configure signal mask");
        return EXIT_FAILURE;
    }

    const int fds_before = count_open_fds();
    dump_open_fds("before");
    const double cpu_before = read_cpu_s();
    const auto wall_start = Clock::now();
    bool failed_flag = false;
    {

    void* shm_ptr = ::mmap(nullptr, sizeof(SharedGatewayTelemetry), PROT_READ | PROT_WRITE,
                           MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    if (shm_ptr == MAP_FAILED) {
        EV_LOG_ERROR("gateway: mmap SharedGatewayTelemetry failed");
        return EXIT_FAILURE;
    }
    auto* telemetry = new (shm_ptr) SharedGatewayTelemetry();

    FlightRecorder recorder;
    if (!cfg.telemetry.shm_name.empty()) {
        if (!recorder.create(cfg.telemetry.shm_name, kDefaultFlightCapacity)) {
            EV_LOG_WARN("gateway: FlightRecorder shm create failed, using local ring");
            recorder.create("local:gateway", kDefaultFlightCapacity);
        }
        if (cfg.telemetry.enable_trace_marker) {
            recorder.enable_trace_marker();
        }
    }

    UnixFd parent_ipc;
    pid_t child_pid = -1;
    if (cfg.multimodal.enabled) {
        int sv[2] = {-1, -1};
        if (::socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, sv) != 0) {
            EV_LOG_ERROR("gateway: socketpair failed");
            telemetry->~SharedGatewayTelemetry();
            ::munmap(shm_ptr, sizeof(SharedGatewayTelemetry));
            return EXIT_FAILURE;
        }
        child_pid = ::fork();
        if (child_pid < 0) {
            ::close(sv[0]);
            ::close(sv[1]);
            EV_LOG_ERROR("gateway: fork failed");
            telemetry->~SharedGatewayTelemetry();
            ::munmap(shm_ptr, sizeof(SharedGatewayTelemetry));
            return EXIT_FAILURE;
        }
        if (child_pid == 0) {
            ::close(sv[0]);
            ::prctl(PR_SET_PDEATHSIG, SIGTERM);
            std::signal(SIGINT, SIG_DFL);
            std::signal(SIGTERM, SIG_DFL);
            ::pthread_sigmask(SIG_UNBLOCK, &signals, nullptr);
            const int rc = run_multimodal_worker(cfg, UnixFd(sv[1]), telemetry);
            ::_exit(rc);
        }
        ::close(sv[1]);
        parent_ipc.reset(sv[0]);

        // Wait up to 30s for multimodal worker (CLIP + RKLLM) to finish loading.
        const auto mm_deadline = Clock::now() + std::chrono::seconds(30);
        while (telemetry->mm_ready.load(std::memory_order_acquire) == 0 && Clock::now() < mm_deadline) {
            int st = 0;
            if (::waitpid(child_pid, &st, WNOHANG) == child_pid) {
                EV_LOG_ERROR("gateway: multimodal child exited prematurely status=", st);
                child_pid = -1;
                break;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
        }
        if (telemetry->mm_ready.load(std::memory_order_acquire) != 1) {
            EV_LOG_WARN("gateway: multimodal worker not ready (state=",
                        telemetry->mm_ready.load(std::memory_order_acquire),
                        "), continuing RT without multimodal dispatch");
            parent_ipc.reset();
        }
    }

    // Start embedded SoCProbe background thread when probe_interval_ms > 0.
    // Set probe_interval_ms: 0 when attaching an external resident ev_probe daemon to shm_name.
    std::atomic<bool> probe_stop{false};
    SoCProbe probe;
    std::thread probe_thread;
    if (cfg.telemetry.probe_interval_ms > 0) {
        probe_thread = std::thread([&] {
            ::pthread_setname_np(::pthread_self(), "ev-soc-probe");
            probe.run(cfg.telemetry.probe_interval_ms, 0, recorder.is_open() ? &recorder : nullptr,
                      probe_stop, static_cast<std::uint32_t>(::getpid()));
        });
    }

    EventDispatcher dispatcher(cfg.dispatch.lease_pool_size, recorder.is_open() ? &recorder : nullptr);
    if (parent_ipc.valid()) {
        dispatcher.start(std::move(parent_ipc));
    }

    ThreadScheduling sched{cfg.detector.pin_a76, cfg.detector.rt_priority};
    NpuPool pool(8, 16, 0, static_cast<std::size_t>(std::max(1, std::min(3, cfg.detector.pool_workers))),
                 {}, sched);

    std::atomic<bool> ingest_stop{false};
    std::atomic<bool> pool_failed{false};
    std::atomic<bool> failed{false};
    std::atomic<bool> pool_started{false};
    std::mutex start_mutex;
    std::atomic<std::uint64_t> frames_in{0};
    std::atomic<std::uint64_t> frames_out{0};
    std::atomic<std::uint64_t> events_emitted{0};
    std::atomic<std::uint64_t> events_submitted{0};
    std::atomic<std::uint64_t> events_dropped{0};
    std::atomic<std::uint64_t> miss25_count{0};
    std::atomic<std::uint64_t> infer_miss25_count{0};
    std::atomic<std::int64_t> stream_start_ns{0};
    std::atomic<std::int64_t> stream_end_ns{0};
    std::vector<double> e2e_samples;
    std::vector<double> infer_e2e_samples;
    std::vector<double> st_decode_ms, st_pool_q_ms, st_rga_ms, st_npu_ms, st_post_ms;
    std::vector<double> st_reorder_ms, st_track_ev_ms, st_osd_ms, st_enc_pub_ms;
    std::unordered_map<std::uint64_t, FrameStageTimestamps> stage_ts_map;
    std::mutex stage_ts_mutex;
    std::mutex stats_mutex;
    e2e_samples.reserve(4096);
    infer_e2e_samples.reserve(4096);
    st_decode_ms.reserve(4096);
    st_pool_q_ms.reserve(4096);
    st_rga_ms.reserve(4096);
    st_npu_ms.reserve(4096);
    st_post_ms.reserve(4096);
    st_reorder_ms.reserve(4096);
    st_track_ev_ms.reserve(4096);
    st_osd_ms.reserve(4096);
    st_enc_pub_ms.reserve(4096);

    auto ensure_pool = [&](const FrameBuffer& first_frame) -> bool {
        std::lock_guard<std::mutex> lock(start_mutex);
        if (pool_started.load() || pool_failed.load()) return pool_started.load();
        RknnDetectorConfig dcfg;
        dcfg.model_path = cfg.detector.model;
        dcfg.conf_threshold = cfg.tracker.track_low_thresh;
        dcfg.nms_threshold = cfg.detector.nms_threshold;
        dcfg.zero_copy_output = cfg.detector.zero_copy_output;
        dcfg.postprocess_backend = PostprocessBackend::Neon;
        const bool ok = pool.start(dcfg, first_frame);
        pool_started.store(ok);
        if (!ok) pool_failed.store(true);
        return ok;
    };

    std::unique_ptr<RtspSource> rtsp_source;
    if (!cfg.input.is_file) {
        rtsp_source = std::make_unique<RtspSource>(cfg.input.source);
    }

    std::thread output_thread([&] {
        try {
            pin_rt_worker(cfg.detector.rt_priority, cfg.detector.pin_a76, "ev-gw-out");
            RgaProcessor rga;
            OsdDrawer osd;
            OsdSurface surface;
            ByteTracker tracker(cfg.tracker);
            EventEngine engine(cfg.rules);
            std::unique_ptr<MppEncoder> encoder;
            std::unique_ptr<RtspPublisher> publisher;
            Layout active_layout{};
            const int fps = std::max(1, cfg.input.fps);
            const std::uint32_t pid = static_cast<std::uint32_t>(::getpid());
            const std::uint32_t tid = current_tid();
            H264Packet out_pkt;
            InferenceResult result;

            while (pool.pop(result)) {
                auto frame = std::move(result.frame);
                if (!result.ok || !frame) continue;

                const auto t_pop = Clock::now();
                const auto t_pop_us = std::chrono::duration_cast<std::chrono::microseconds>(
                    t_pop.time_since_epoch()).count();
                const auto now_ns = std::chrono::duration_cast<std::chrono::nanoseconds>(
                    t_pop.time_since_epoch()).count();
                std::int64_t expected_zero = 0;
                stream_start_ns.compare_exchange_strong(expected_zero, now_ns, std::memory_order_relaxed);
                stream_end_ns.store(now_ns, std::memory_order_relaxed);
                const auto origin = Clock::time_point(std::chrono::microseconds(frame->timestamp_us));
                // Sub-stage metric only (RGA + RKNN + postprocess). Primary metric is pipe_e2e_ms.
                const double infer_e2e_ms = result.preprocess_ms + result.timings.infer_ms;
                if (infer_e2e_ms > 25.0) infer_miss25_count.fetch_add(1, std::memory_order_relaxed);

                FrameStageTimestamps fts{};
                {
                    std::lock_guard<std::mutex> lock(stage_ts_mutex);
                    auto it = stage_ts_map.find(frame->frame_id);
                    if (it != stage_ts_map.end()) {
                        fts = it->second;
                        stage_ts_map.erase(it);
                    }
                }
                const double dec_ms = (fts.dec_out_us > 0 && fts.pkt_submit_us > 0 && fts.dec_out_us >= fts.pkt_submit_us)
                    ? static_cast<double>(fts.dec_out_us - fts.pkt_submit_us) / 1000.0 : 0.0;
                const double pool_q_ms = (fts.dec_out_us > 0 && result.worker_start_us >= fts.dec_out_us)
                    ? static_cast<double>(result.worker_start_us - fts.dec_out_us) / 1000.0 : 0.0;
                const double rga_ms = result.preprocess_ms;
                const double npu_ms = result.timings.run_ms;
                const double post_ms = result.timings.output_ms + result.timings.postprocess_ms;
                const double reorder_ms = (result.worker_done_us > 0 && t_pop_us >= result.worker_done_us)
                    ? static_cast<double>(t_pop_us - result.worker_done_us) / 1000.0 : 0.0;

                const Layout geom = layout_of(*frame);
                if (!cfg.output.rtsp_url.empty() && (!encoder || geom != active_layout)) {
                    publisher.reset();
                    encoder = std::make_unique<MppEncoder>();
                    publisher = std::make_unique<RtspPublisher>();
                    if (!encoder->open({frame->width, frame->height, frame->hor_stride, frame->ver_stride,
                                        fps, cfg.output.bitrate}) ||
                        !publisher->open({cfg.output.rtsp_url, frame->width, frame->height,
                                          fps, cfg.output.bitrate}, encoder->headers())) {
                        EV_LOG_WARN("gateway: RTSP output open failed url=", cfg.output.rtsp_url,
                                    ", continuing without RTSP publish");
                        publisher.reset();
                        encoder.reset();
                    }
                    active_layout = geom;
                }

                const auto t_trk0 = Clock::now();
                const auto tracks = tracker.update(result.detections);
                const auto wall_us = std::chrono::duration_cast<std::chrono::microseconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count();
                const auto ev_ts_us = cfg.input.is_file ? frame->timestamp_us : wall_us;
                const auto evs = engine.update(frame->frame_id, ev_ts_us, tracks, tracker.removed());
                for (const auto& ev : evs) {
                    events_emitted.fetch_add(1, std::memory_order_relaxed);
                    if (dispatcher.is_running()) {
                        if (dispatcher.submit(ev, frame)) {
                            events_submitted.fetch_add(1, std::memory_order_relaxed);
                        } else {
                            events_dropped.fetch_add(1, std::memory_order_relaxed);
                        }
                    }
                }
                const auto t_trk1 = Clock::now();
                const double track_ev_ms = std::chrono::duration<double, std::milli>(t_trk1 - t_trk0).count();

                double osd_ms = 0.0;
                double enc_pub_ms = 0.0;
                if (encoder && publisher) {
                    const FrameBuffer* enc_frame = frame.get();
                    if (!tracks.empty()) {
                        const auto t_osd0 = Clock::now();
                        const FrameBuffer* s = surface.prepare(*frame);
                        if (s && rga.copy_nv12(*frame, *s)) {
                            osd.draw(*s, tracks, -1);
                            enc_frame = s;
                        }
                        osd_ms = std::chrono::duration<double, std::milli>(Clock::now() - t_osd0).count();
                    }
                    const auto t_enc0 = Clock::now();
                    if (encoder->encode(*enc_frame, out_pkt)) {
                        publisher->publish(out_pkt);
                    }
                    enc_pub_ms = std::chrono::duration<double, std::milli>(Clock::now() - t_enc0).count();
                }

                const auto t_done = Clock::now();
                const double pipe_e2e_ms = std::chrono::duration<double, std::milli>(t_done - origin).count();
                const auto pipe_e2e_us = static_cast<std::uint64_t>(std::max(0.0, pipe_e2e_ms * 1000.0));
                const auto infer_e2e_us = static_cast<std::uint64_t>(std::max(0.0, infer_e2e_ms * 1000.0));
                // Keep EWMA pacing anchored to infer_e2e so fixed decoder reorder depth doesn't falsely saturate pacing.
                const std::uint64_t prev_ewma = telemetry->rt_ewma_us.load(std::memory_order_relaxed);
                const std::uint64_t next_ewma = prev_ewma == 0 ? infer_e2e_us : (prev_ewma * 7 + infer_e2e_us) / 8;
                telemetry->rt_ewma_us.store(next_ewma, std::memory_order_relaxed);

                if (pipe_e2e_ms > 25.0) miss25_count.fetch_add(1, std::memory_order_relaxed);
                if (recorder.is_open()) {
                    const std::uint64_t end_ns = FlightRecorder::monotonic_ns();
                    const std::uint64_t start_ns = end_ns > pipe_e2e_us * 1000ull ? end_ns - pipe_e2e_us * 1000ull : 0;
                    recorder.record_span(start_ns, static_cast<std::uint32_t>(pipe_e2e_us),
                                         TraceTrack::Perception, pid, tid, "E2E_Frame",
                                         static_cast<std::int64_t>(frame->frame_id));
                    const auto npu_us = static_cast<std::uint32_t>(std::max(0.0, result.timings.run_ms * 1000.0));
                    const std::uint64_t nstart = end_ns > static_cast<std::uint64_t>(npu_us) * 1000ull
                        ? end_ns - static_cast<std::uint64_t>(npu_us) * 1000ull : 0;
                    recorder.record_span(nstart, npu_us, TraceTrack::Perception, pid, tid, "NPU_Run",
                                         static_cast<std::int64_t>(frame->frame_id));
                }
                {
                    std::lock_guard<std::mutex> lock(stats_mutex);
                    if (e2e_samples.size() < 200000) {
                        e2e_samples.push_back(pipe_e2e_ms);
                        infer_e2e_samples.push_back(infer_e2e_ms);
                        st_decode_ms.push_back(dec_ms);
                        st_pool_q_ms.push_back(pool_q_ms);
                        st_rga_ms.push_back(rga_ms);
                        st_npu_ms.push_back(npu_ms);
                        st_post_ms.push_back(post_ms);
                        st_reorder_ms.push_back(reorder_ms);
                        st_track_ev_ms.push_back(track_ev_ms);
                        st_osd_ms.push_back(osd_ms);
                        st_enc_pub_ms.push_back(enc_pub_ms);
                    }
                }
                frames_out.fetch_add(1, std::memory_order_relaxed);
            }
        } catch (const std::exception& ex) {
            EV_LOG_ERROR("gateway output error: ", ex.what());
            failed.store(true);
            ingest_stop.store(true);
            if (rtsp_source) rtsp_source->stop();
        }
    });

    std::thread ingest_thread([&] {
        try {
            pin_rt_worker(0, false, "ev-gw-in");
            MppDecoder decoder;
            MppDecoderOptions dec_opts;
            dec_opts.immediate_out = cfg.input.decoder_immediate_out;
            dec_opts.buffer_limit = cfg.input.decoder_buffer_limit;
            if (!decoder.open(dec_opts)) {
                throw std::runtime_error("Could not open MppDecoder");
            }
            if (cfg.input.is_file) {
                const auto packets = load_h264_annexb(cfg.input.source);
                if (packets.empty()) {
                    throw std::runtime_error("No H.264 packets loaded from " + cfg.input.source);
                }
                EV_LOG_INFO("gateway: loaded ", packets.size(), " H.264 frames from ", cfg.input.source);
                const auto frame_period = std::chrono::microseconds(1'000'000 / std::max(1, cfg.input.fps));
                auto next_tick = Clock::now();
                std::uint64_t sent = 0;
                do {
                    for (const auto& base_pkt : packets) {
                        if (ingest_stop.load(std::memory_order_acquire)) break;
                        if (cfg.input.max_frames > 0 && sent >= cfg.input.max_frames) break;

                        H264Packet pkt = base_pkt;
                        pkt.frame_id = sent;
                        pkt.timestamp_us = std::chrono::duration_cast<std::chrono::microseconds>(
                            Clock::now().time_since_epoch()).count();
                        if (!decoder.submit(pkt)) {
                            continue;
                        }
                        frames_in.fetch_add(1, std::memory_order_relaxed);
                        ++sent;

                        std::shared_ptr<const FrameBuffer> frame;
                        bool wait = true;
                        for (;;) {
                            const auto st = decoder.receive(frame, wait);
                            wait = false;
                            if (st == MppDecoder::ReceiveResult::Empty) break;
                            if (st == MppDecoder::ReceiveResult::Error ||
                                st == MppDecoder::ReceiveResult::Discarded || !frame) {
                                continue;
                            }
                            if (!ensure_pool(*frame)) {
                                throw std::runtime_error("Could not start NpuPool");
                            }
                            const auto dec_out_us = std::chrono::duration_cast<std::chrono::microseconds>(
                                Clock::now().time_since_epoch()).count();
                            {
                                std::lock_guard<std::mutex> lock(stage_ts_mutex);
                                if (stage_ts_map.size() < 256) {
                                    stage_ts_map[frame->frame_id] = {frame->timestamp_us, dec_out_us};
                                }
                            }
                            if (!pool.submit(std::move(frame))) {
                                break;
                            }
                        }
                        next_tick += frame_period;
                        const auto now = Clock::now();
                        if (next_tick > now) {
                            std::this_thread::sleep_until(next_tick);
                        } else if (now - next_tick > frame_period * 4) {
                            next_tick = now;
                        }
                    }
                } while (cfg.input.loop && !ingest_stop.load(std::memory_order_acquire) &&
                         (cfg.input.max_frames == 0 || sent < cfg.input.max_frames));
            } else {
                H264Packet pkt;
                bool ready = false;
                std::uint64_t gen = 0;
                while (!ingest_stop.load(std::memory_order_acquire) && rtsp_source->read(pkt)) {
                    if (gen != rtsp_source->generation()) {
                        gen = rtsp_source->generation();
                        ready = false;
                    }
                    if (!ready) {
                        if (!pkt.keyframe) continue;
                        if (!decoder.open(dec_opts)) throw std::runtime_error("Could not reopen MppDecoder");
                        ready = true;
                    }
                    pkt.timestamp_us = std::chrono::duration_cast<std::chrono::microseconds>(
                        Clock::now().time_since_epoch()).count();
                    if (!decoder.submit(pkt)) {
                        ready = false;
                        continue;
                    }
                    frames_in.fetch_add(1, std::memory_order_relaxed);
                    std::shared_ptr<const FrameBuffer> frame;
                    bool wait = true;
                    for (;;) {
                        const auto st = decoder.receive(frame, wait);
                        wait = false;
                        if (st == MppDecoder::ReceiveResult::Empty) break;
                        if (st == MppDecoder::ReceiveResult::Error) {
                            ready = false;
                            break;
                        }
                        if (st == MppDecoder::ReceiveResult::Discarded || !frame) continue;
                        if (!ensure_pool(*frame)) throw std::runtime_error("Could not start NpuPool");
                        pool.submit(std::move(frame));
                    }
                    if (cfg.input.max_frames > 0 && frames_in.load() >= cfg.input.max_frames) break;
                }
            }
        } catch (const std::exception& ex) {
            EV_LOG_ERROR("gateway ingest error: ", ex.what());
            failed.store(true);
        }
        ingest_stop.store(true);
        pool.stop();
    });

    // Wait loop handling SIGINT/SIGTERM and printing 5s heartbeats
    auto last_report = wall_start;
    while (!ingest_stop.load(std::memory_order_acquire)) {
        const timespec ts{0, 200'000'000};
        const int sig = ::sigtimedwait(&signals, nullptr, &ts);
        if (sig == SIGINT || sig == SIGTERM) {
            EV_LOG_INFO("gateway received ", sig == SIGINT ? "SIGINT" : "SIGTERM");
            ingest_stop.store(true);
            if (rtsp_source) rtsp_source->stop();
            break;
        }
        const auto now = Clock::now();
        if (now - last_report >= std::chrono::seconds(5)) {
            const double elapsed = std::chrono::duration<double>(now - wall_start).count();
            const std::uint64_t out_n = frames_out.load();
            EV_LOG_INFO("gateway_stats elapsed_s=", std::fixed, std::setprecision(1), elapsed,
                        " fps=", out_n / std::max(0.001, elapsed),
                        " out=", out_n, " miss25=", miss25_count.load(),
                        " events=", events_emitted.load(),
                        " mm_done=", telemetry->mm_events_processed.load(),
                        " drop=", events_dropped.load());
            last_report = now;
        }
    }

    if (ingest_thread.joinable()) ingest_thread.join();
    pool.stop();
    if (output_thread.joinable()) output_thread.join();

    // Give multimodal worker time to flush pending dispatched events before optional EOF hold/shutdown.
    if (child_pid > 0) {
        const auto flush_deadline = Clock::now() + std::chrono::seconds(std::max(10, cfg.input.hold_after_eof_s));
        while (telemetry->mm_events_processed.load() + telemetry->mm_events_errors.load() <
                   dispatcher.stats().sent &&
               Clock::now() < flush_deadline) {
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
        }
        if (cfg.input.hold_after_eof_s > 0) {
            EV_LOG_INFO("gateway: EOF reached, holding HTTP query server for ", cfg.input.hold_after_eof_s, "s");
            const auto hold_end = Clock::now() + std::chrono::seconds(cfg.input.hold_after_eof_s);
            while (Clock::now() < hold_end) {
                const timespec ts{0, 200'000'000};
                const int sig = ::sigtimedwait(&signals, nullptr, &ts);
                if (sig == SIGINT || sig == SIGTERM) {
                    EV_LOG_INFO("gateway received ", sig == SIGINT ? "SIGINT" : "SIGTERM", " during hold");
                    break;
                }
            }
        }
    }

    const auto disp_stats = dispatcher.stats();
    telemetry->stop.store(true, std::memory_order_release);
    dispatcher.stop();

    if (child_pid > 0) {
        const auto wait_deadline = Clock::now() + std::chrono::seconds(3);
        bool reaped = false;
        while (Clock::now() < wait_deadline) {
            int st = 0;
            if (::waitpid(child_pid, &st, WNOHANG) == child_pid) {
                reaped = true;
                break;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
        }
        if (!reaped) {
            ::kill(child_pid, SIGTERM);
            int st = 0;
            ::waitpid(child_pid, &st, 0);
        }
    }

    probe_stop.store(true, std::memory_order_release);
    if (probe_thread.joinable()) probe_thread.join();

    if (!cfg.telemetry.trace_dump_path.empty() && recorder.is_open()) {
        recorder.dump_jsonl(cfg.telemetry.trace_dump_path);
        EV_LOG_INFO("gateway: dumped flight trace -> ", cfg.telemetry.trace_dump_path,
                    " events=", recorder.total_written());
    }
    recorder.close(true);

    const double wall_s = std::chrono::duration<double>(Clock::now() - wall_start).count();
    const std::int64_t ss = stream_start_ns.load(std::memory_order_relaxed);
    const std::int64_t se = stream_end_ns.load(std::memory_order_relaxed);
    const double stream_wall_s = (se > ss) ? static_cast<double>(se - ss) / 1e9 : wall_s;
    const double cpu_pct = (read_cpu_s() - cpu_before) * 100.0 / std::max(0.001, wall_s);
    const std::uint64_t out_n = frames_out.load();
    const std::uint64_t miss_n = miss25_count.load();
    const std::uint64_t imiss_n = infer_miss25_count.load();
    const double miss25_pct = out_n > 0 ? 100.0 * static_cast<double>(miss_n) / static_cast<double>(out_n) : 0.0;
    const double infer_miss25_pct = out_n > 0 ? 100.0 * static_cast<double>(imiss_n) / static_cast<double>(out_n) : 0.0;
    const double p50 = percentile(e2e_samples, 0.50);
    const double p99 = percentile(e2e_samples, 0.99);
    const double ip50 = percentile(infer_e2e_samples, 0.50);
    const double ip99 = percentile(infer_e2e_samples, 0.99);
    const std::uint64_t mm_done = telemetry->mm_events_processed.load();
    const double mm_avg_ms = mm_done > 0
        ? static_cast<double>(telemetry->mm_vlm_total_us.load()) / 1000.0 / static_cast<double>(mm_done)
        : 0.0;
    const double mm_throughput_epm = stream_wall_s > 0.0 ? static_cast<double>(mm_done) * 60.0 / stream_wall_s : 0.0;

    const std::uint64_t rga_crops = telemetry->crop_rga_ok.load();
    const std::uint64_t cpu_crops = telemetry->crop_cpu_fallback.load();
    const std::uint64_t total_crops = rga_crops + cpu_crops;
    const double crop_avg_ms = total_crops > 0
        ? static_cast<double>(telemetry->crop_total_us.load()) / 1000.0 / static_cast<double>(total_crops)
        : 0.0;

    std::cout << std::fixed << std::setprecision(3)
              << "gateway_summary wall_s=" << wall_s
              << " stream_wall_s=" << stream_wall_s
              << " frames_in=" << frames_in.load()
              << " frames_out=" << out_n
              << " rt_fps=" << (static_cast<double>(out_n) / std::max(0.001, stream_wall_s))
              << " dec_imm=" << (cfg.input.decoder_immediate_out ? 1 : 0)
              << " dec_buf=" << cfg.input.decoder_buffer_limit
              << " pipe_miss25_count=" << miss_n
              << " pipe_miss25_pct=" << miss25_pct
              << " pipe_e2e_p50_ms=" << p50
              << " pipe_e2e_p99_ms=" << p99
              << " infer_miss25_pct=" << infer_miss25_pct
              << " infer_e2e_p50_ms=" << ip50
              << " infer_e2e_p99_ms=" << ip99
              << " cpu_pct=" << cpu_pct
              << " events_emitted=" << events_emitted.load()
              << " events_submitted=" << events_submitted.load()
              << " events_dropped=" << events_dropped.load()
              << " disp_sent=" << disp_stats.sent
              << " disp_pool_drops=" << disp_stats.dropped_pool
              << " disp_acks=" << disp_stats.acks_received
              << " disp_active_leases=" << disp_stats.pool.active
              << " mm_processed=" << mm_done
              << " mm_errors=" << telemetry->mm_events_errors.load()
              << " mm_avg_e2e_ms=" << mm_avg_ms
              << " mm_epm=" << mm_throughput_epm
              << " crop_rga_ok=" << rga_crops
              << " crop_cpu_fallback=" << cpu_crops
              << " crop_avg_ms=" << crop_avg_ms
              << " mm_mqtt_sent=" << telemetry->mm_mqtt_sent.load()
              << " mm_mqtt_drops=" << telemetry->mm_mqtt_drops.load()
              << '\n'
              << "gateway_stage_breakdown"
              << " decode_p50=" << percentile(st_decode_ms, 0.50) << " decode_p99=" << percentile(st_decode_ms, 0.99)
              << " pool_q_p50=" << percentile(st_pool_q_ms, 0.50) << " pool_q_p99=" << percentile(st_pool_q_ms, 0.99)
              << " rga_p50=" << percentile(st_rga_ms, 0.50) << " rga_p99=" << percentile(st_rga_ms, 0.99)
              << " npu_p50=" << percentile(st_npu_ms, 0.50) << " npu_p99=" << percentile(st_npu_ms, 0.99)
              << " post_p50=" << percentile(st_post_ms, 0.50) << " post_p99=" << percentile(st_post_ms, 0.99)
              << " reorder_p50=" << percentile(st_reorder_ms, 0.50) << " reorder_p99=" << percentile(st_reorder_ms, 0.99)
              << " track_ev_p50=" << percentile(st_track_ev_ms, 0.50) << " track_ev_p99=" << percentile(st_track_ev_ms, 0.99)
              << " osd_p50=" << percentile(st_osd_ms, 0.50) << " osd_p99=" << percentile(st_osd_ms, 0.99)
              << " enc_pub_p50=" << percentile(st_enc_pub_ms, 0.50) << " enc_pub_p99=" << percentile(st_enc_pub_ms, 0.99)
              << '\n';

    telemetry->~SharedGatewayTelemetry();
    ::munmap(shm_ptr, sizeof(SharedGatewayTelemetry));
    failed_flag = failed.load();
    }
    dump_open_fds("after");
    std::cout << "gateway_fds before=" << fds_before << " after=" << count_open_fds() << '\n';
    return failed_flag ? EXIT_FAILURE : EXIT_SUCCESS;
}

}  // namespace ev
