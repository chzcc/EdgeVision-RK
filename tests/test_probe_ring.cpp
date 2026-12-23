#include "probe/flight_recorder.hpp"

#include <unistd.h>

#include <cstdlib>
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

    reader.close(false);
    writer.close(true);
    std::cout << "test_probe_ring: PASS (4x50k concurrent events, wrap-around=" << all_events.size()
              << ", window=" << win.size() << ")\n";
    return 0;
}
