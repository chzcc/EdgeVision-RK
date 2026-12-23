#include "probe/flight_recorder.hpp"
#include "probe/soc_probe.hpp"

#include <atomic>
#include <csignal>
#include <iomanip>
#include <iostream>
#include <string>

namespace {
std::atomic<bool> g_stop{false};
void on_signal(int) {
    g_stop.store(true, std::memory_order_relaxed);
}
}  // namespace

int main(int argc, char** argv) {
    int interval_ms = 20;
    int duration_ms = 5000;
    std::string shm_name;
    std::string dump_path;
    bool create_shm = false;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        if (a == "--interval-ms" && i + 1 < argc) interval_ms = std::stoi(argv[++i]);
        else if (a == "--duration-ms" && i + 1 < argc) duration_ms = std::stoi(argv[++i]);
        else if (a == "--shm" && i + 1 < argc) shm_name = argv[++i];
        else if (a == "--dump" && i + 1 < argc) dump_path = argv[++i];
        else if (a == "--create-shm") create_shm = true;
    }

    std::signal(SIGINT, on_signal);
    std::signal(SIGTERM, on_signal);

    ev::FlightRecorder recorder;
    if (!shm_name.empty()) {
        if (create_shm) {
            if (!recorder.create(shm_name)) {
                std::cerr << "ev_probe: failed to create shm " << shm_name << "\n";
                return 1;
            }
        } else {
            if (!recorder.attach(shm_name)) {
                std::cerr << "ev_probe: failed to attach shm " << shm_name << "\n";
                return 1;
            }
        }
    }

    ev::SoCProbe probe;
    const auto stats = probe.run(interval_ms, duration_ms,
                                 recorder.is_open() ? &recorder : nullptr, g_stop, 1);

    if (!dump_path.empty() && recorder.is_open()) {
        if (!recorder.dump_jsonl(dump_path)) {
            std::cerr << "ev_probe: failed to dump " << dump_path << "\n";
            return 2;
        }
    }
    if (recorder.is_open()) {
        recorder.close(create_shm);
    }

    std::cout << std::fixed << std::setprecision(4)
              << "EV_PROBE interval_ms=" << interval_ms
              << " elapsed_s=" << stats.elapsed_s
              << " samples=" << stats.samples
              << " self_cpu_s=" << stats.self_cpu_s
              << " single_core_cpu_pct=" << stats.self_cpu_pct_single_core << "%\n";
    return 0;
}
