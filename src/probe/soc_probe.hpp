#pragma once

#include "probe/flight_recorder.hpp"

#include <atomic>
#include <cstdint>
#include <string>

namespace ev {

struct SoCSample {
    std::uint64_t ts_ns = 0;
    int cpu_pct = 0;        // Total CPU % (0..100)
    bool npu_load_valid = false;
    int npu_core0_pct = -1;
    int npu_core1_pct = -1;
    int npu_core2_pct = -1;
    int dmc_load_pct = 0;
    int dmc_freq_mhz = 0;
    int npu_freq_mhz = 0;
    int temp_mc = 0;        // millidegrees Celsius (divide by 1000 for °C)
    int mem_avail_mb = 0;
};

struct SoCProbeStats {
    std::uint64_t samples = 0;
    double elapsed_s = 0.0;
    double self_cpu_s = 0.0;
    double self_cpu_pct_single_core = 0.0;
};

// Single-threaded timerfd + epoll SoC telemetry daemon with pre-opened FDs
// and zero heap allocation inside the sampling loop.
class SoCProbe {
public:
    explicit SoCProbe(std::string rknpu_load_path = "/sys/kernel/debug/rknpu/load");
    ~SoCProbe();

    bool rknpu_load_available() const noexcept { return fd_rknpu_load_ >= 0; }

    SoCProbe(const SoCProbe&) = delete;
    SoCProbe& operator=(const SoCProbe&) = delete;

    // Runs until stop_flag becomes true (or duration_ms > 0 expires).
    // If recorder != nullptr, emits TraceTrack::SoCCounters events directly into shm.
    SoCProbeStats run(int interval_ms, int duration_ms, FlightRecorder* recorder,
                      std::atomic<bool>& stop_flag, std::uint32_t counter_pid = 1);

    // Takes a single sample into out. When include_slow is false, skips expensive /proc/stat
    // (kernel show_stat() ~220 us/read) and low-bandwidth temp/meminfo reads, keeping previous values.
    bool sample_once(SoCSample& out, bool include_slow = true);

private:
    bool open_sources();
    void close_sources() noexcept;
    static ssize_t pread_all0(int fd, char* buf, std::size_t cap) noexcept;

    std::string rknpu_load_path_;
    int fd_stat_ = -1;
    int fd_rknpu_load_ = -1;
    int fd_dmc_load_ = -1;
    int fd_npu_freq_ = -1;
    int fd_temp_ = -1;
    int fd_meminfo_ = -1;

    std::uint64_t prev_cpu_total_ = 0;
    std::uint64_t prev_cpu_idle_ = 0;
    bool has_prev_cpu_ = false;
    int last_cpu_pct_ = 0;
    int last_npu_freq_mhz_ = 0;
    int last_temp_mc_ = 0;
    int last_mem_avail_mb_ = 0;
};

}  // namespace ev
