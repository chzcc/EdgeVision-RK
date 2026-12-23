#include "probe/flight_recorder.hpp"
#include "probe/soc_probe.hpp"

#include <unistd.h>

#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>
#include <vector>

#define EV_CHECK(cond)                                                              \
    do {                                                                            \
        if (!(cond)) {                                                              \
            std::cerr << "CHECK FAILED: " #cond " at line " << __LINE__ << "\n";    \
            std::exit(1);                                                           \
        }                                                                           \
    } while (0)

int main() {
    const std::string shm_name = "/ev_flight_test_" + std::to_string(::getpid());
    ev::FlightRecorder writer;
    EV_CHECK(writer.create(shm_name, 8192));

    constexpr int kThreads = 4;
    constexpr int kPerThread = 50000;
    std::vector<std::thread> threads;
    threads.reserve(kThreads);
    for (int t = 0; t < kThreads; ++t) {
        threads.emplace_back([&writer, t]() {
            const std::uint32_t tid = static_cast<std::uint32_t>(t + 1);
            for (int i = 0; i < kPerThread; ++i) {
                writer.record_span(
                    static_cast<std::uint64_t>(t * 1000000 + i),
                    static_cast<std::uint32_t>(100 + (i & 63)),
                    ev::TraceTrack::Perception, 100, tid, "NPU_Run", i);
            }
        });
    }
    for (auto& th : threads) th.join();

    EV_CHECK(writer.total_written() == static_cast<std::uint64_t>(kThreads * kPerThread));

    // Attach from a second handle to verify POSIX shared-memory visibility.
    ev::FlightRecorder reader;
    EV_CHECK(reader.attach(shm_name));
    const auto all_events = reader.snapshot_window(0, UINT64_MAX);
    EV_CHECK(!all_events.empty() && all_events.size() <= 8192);
    for (std::size_t i = 1; i < all_events.size(); ++i) {
        EV_CHECK(all_events[i - 1].ts_ns <= all_events[i].ts_ns);
    }

    // Verify bounded window filter.
    const std::uint64_t lo = all_events[all_events.size() / 4].ts_ns;
    const std::uint64_t hi = all_events[(all_events.size() * 3) / 4].ts_ns;
    const auto win = reader.snapshot_window(lo, hi);
    EV_CHECK(!win.empty());
    for (const auto& e : win) {
        EV_CHECK(e.ts_ns >= lo && e.ts_ns <= hi);
    }

    const std::string jsonl = "/tmp/ev_flight_test_" + std::to_string(::getpid()) + ".jsonl";
    EV_CHECK(reader.dump_jsonl(jsonl, lo, hi));
    ::unlink(jsonl.c_str());

    // B4: verify trace_marker graceful fallback and mirroring of key spans.
    EV_CHECK(!writer.enable_trace_marker("/nonexistent/ev_trace_marker_path"));
    const std::string marker_path = "/tmp/ev_marker_test_" + std::to_string(::getpid());
    ::unlink(marker_path.c_str());
    {
        std::ofstream touch(marker_path, std::ios::trunc);
        EV_CHECK(touch.good());
    }
    EV_CHECK(writer.enable_trace_marker(marker_path));
    writer.record_span(1000, 2500, ev::TraceTrack::Perception, 10, 20, "E2E_Frame", 42);
    writer.record_span(1200, 2100, ev::TraceTrack::Perception, 10, 20, "NPU_Run", 42);
    writer.record_span(1500, 900, ev::TraceTrack::Rkllm, 11, 21, "LLM_Decode_Step", 0);
    writer.record_span(2400, 500, ev::TraceTrack::Scheduler, 11, 22, "LLM_Pace_Sleep", 500);
    {
        std::ifstream ifs(marker_path);
        const std::string body((std::istreambuf_iterator<char>(ifs)),
                               std::istreambuf_iterator<char>());
        EV_CHECK(body.find("E2E_Frame") != std::string::npos);
        EV_CHECK(body.find("NPU_Run") != std::string::npos);
        EV_CHECK(body.find("LLM_Decode_Step") != std::string::npos);
        EV_CHECK(body.find("LLM_Pace_Sleep") != std::string::npos);
    }
    ::unlink(marker_path.c_str());

    // B4: verify SoCProbe graceful fallback when rknpu/load is unreadable.
    {
        ev::SoCProbe probe("/nonexistent/ev_rknpu_load");
        EV_CHECK(!probe.rknpu_load_available());
        ev::SoCSample s{};
        EV_CHECK(probe.sample_once(s, true));
        EV_CHECK(!s.npu_load_valid);
        EV_CHECK(s.npu_core0_pct == -1 && s.npu_core1_pct == -1 && s.npu_core2_pct == -1);
    }

    reader.close(false);
    writer.close(true);
    std::cout << "test_probe_ring: PASS (4x50k concurrent events, wrap-around=" << all_events.size()
              << ", window=" << win.size() << ", trace_marker+fallback OK)\n";
    return 0;
}
