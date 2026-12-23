#include "probe/soc_probe.hpp"

#include <fcntl.h>
#include <sys/epoll.h>
#include <sys/resource.h>
#include <sys/timerfd.h>
#include <unistd.h>

#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <iostream>

namespace ev {

namespace {

int open_ro(const char* path) noexcept {
    return ::open(path, O_RDONLY | O_CLOEXEC);
}

double self_cpu_seconds() noexcept {
    struct rusage ru{};
#ifdef RUSAGE_THREAD
    if (::getrusage(RUSAGE_THREAD, &ru) != 0) return 0.0;
#else
    if (::getrusage(RUSAGE_SELF, &ru) != 0) return 0.0;
#endif
    return static_cast<double>(ru.ru_utime.tv_sec + ru.ru_stime.tv_sec) +
           static_cast<double>(ru.ru_utime.tv_usec + ru.ru_stime.tv_usec) * 1e-6;
}

const char* skip_ws(const char* p) noexcept {
    while (*p == ' ' || *p == '\t') ++p;
    return p;
}

std::uint64_t parse_u64(const char*& p) noexcept {
    p = skip_ws(p);
    std::uint64_t v = 0;
    while (*p >= '0' && *p <= '9') {
        v = v * 10u + static_cast<std::uint64_t>(*p - '0');
        ++p;
    }
    return v;
}

int parse_int_after(const char* buf, const char* key) noexcept {
    const char* p = std::strstr(buf, key);
    if (!p) return 0;
    p += std::strlen(key);
    while (*p != '\0' && (*p < '0' || *p > '9')) ++p;
    return static_cast<int>(parse_u64(p));
}

}  // namespace

SoCProbe::SoCProbe(std::string rknpu_load_path)
    : rknpu_load_path_(std::move(rknpu_load_path)) {
    open_sources();
}

SoCProbe::~SoCProbe() {
    close_sources();
}

bool SoCProbe::open_sources() {
    close_sources();
    fd_stat_ = open_ro("/proc/stat");
    fd_rknpu_load_ = open_ro(rknpu_load_path_.c_str());
    if (fd_rknpu_load_ < 0) {
        std::cerr << "WARN: SoCProbe cannot read " << rknpu_load_path_
                  << " (" << std::strerror(errno)
                  << "); degrading gracefully with NPU core load counters disabled\n";
    }
    fd_dmc_load_ = open_ro("/sys/class/devfreq/dmc/load");
    fd_npu_freq_ = open_ro("/sys/class/devfreq/fdab0000.npu/cur_freq");
    fd_temp_ = open_ro("/sys/class/thermal/thermal_zone0/temp");
    fd_meminfo_ = open_ro("/proc/meminfo");
    return fd_stat_ >= 0;
}

void SoCProbe::close_sources() noexcept {
    auto close_one = [](int& fd) noexcept {
        if (fd >= 0) {
            ::close(fd);
            fd = -1;
        }
    };
    close_one(fd_stat_);
    close_one(fd_rknpu_load_);
    close_one(fd_dmc_load_);
    close_one(fd_npu_freq_);
    close_one(fd_temp_);
    close_one(fd_meminfo_);
}

ssize_t SoCProbe::pread_all0(int fd, char* buf, std::size_t cap) noexcept {
    if (fd < 0 || cap < 2) return -1;
    const ssize_t n = ::pread(fd, buf, cap - 1, 0);
    if (n <= 0) {
        buf[0] = '\0';
        return n;
    }
    buf[n] = '\0';
    return n;
}

bool SoCProbe::sample_once(SoCSample& out, bool include_slow) {
    out = {};
    out.ts_ns = FlightRecorder::monotonic_ns();
    char buf[512];

    // 1. /proc/stat aggregate CPU utilization delta (expensive kernel show_stat(): ~220 us/read).
    if (include_slow && pread_all0(fd_stat_, buf, sizeof(buf)) > 0 && std::strncmp(buf, "cpu ", 4) == 0) {
        const char* p = buf + 4;
        const std::uint64_t user = parse_u64(p);
        const std::uint64_t nice = parse_u64(p);
        const std::uint64_t sys = parse_u64(p);
        const std::uint64_t idle = parse_u64(p);
        const std::uint64_t iowait = parse_u64(p);
        const std::uint64_t irq = parse_u64(p);
        const std::uint64_t softirq = parse_u64(p);
        const std::uint64_t steal = parse_u64(p);
        const std::uint64_t total = user + nice + sys + idle + iowait + irq + softirq + steal;
        const std::uint64_t idle_all = idle + iowait;
        if (has_prev_cpu_ && total > prev_cpu_total_) {
            const std::uint64_t dt = total - prev_cpu_total_;
            const std::uint64_t di = (idle_all >= prev_cpu_idle_) ? (idle_all - prev_cpu_idle_) : 0u;
            last_cpu_pct_ = static_cast<int>(((dt - di) * 100u) / dt);
        }
        prev_cpu_total_ = total;
        prev_cpu_idle_ = idle_all;
        has_prev_cpu_ = true;
    }
    out.cpu_pct = last_cpu_pct_;

    // 2. Fast NPU load (~8.7 us/read): "NPU load:  Core0:  0%, Core1:  0%, Core2:  0%,"
    // Degrades cleanly with npu_load_valid=false / -1 when debugfs requires root.
    if (fd_rknpu_load_ >= 0 && pread_all0(fd_rknpu_load_, buf, sizeof(buf)) > 0) {
        out.npu_load_valid = true;
        out.npu_core0_pct = parse_int_after(buf, "Core0:");
        out.npu_core1_pct = parse_int_after(buf, "Core1:");
        out.npu_core2_pct = parse_int_after(buf, "Core2:");
    } else {
        out.npu_load_valid = false;
        out.npu_core0_pct = -1;
        out.npu_core1_pct = -1;
        out.npu_core2_pct = -1;
    }

    // 3. Fast DMC load (~7.2 us/read): "12@1848000000Hz"
    if (pread_all0(fd_dmc_load_, buf, sizeof(buf)) > 0) {
        const char* p = buf;
        out.dmc_load_pct = static_cast<int>(parse_u64(p));
        if (*p == '@') {
            ++p;
            out.dmc_freq_mhz = static_cast<int>(parse_u64(p) / 1000000u);
        }
    }

    if (include_slow) {
        // 4. NPU cur_freq
        if (pread_all0(fd_npu_freq_, buf, sizeof(buf)) > 0) {
            const char* p = buf;
            last_npu_freq_mhz_ = static_cast<int>(parse_u64(p) / 1000000u);
        }
        // 5. SoC thermal zone (millidegrees C)
        if (pread_all0(fd_temp_, buf, sizeof(buf)) > 0) {
            const char* p = buf;
            last_temp_mc_ = static_cast<int>(parse_u64(p));
        }
        // 6. /proc/meminfo MemAvailable
        if (pread_all0(fd_meminfo_, buf, sizeof(buf)) > 0) {
            last_mem_avail_mb_ = parse_int_after(buf, "MemAvailable:") / 1024;
        }
    }
    out.npu_freq_mhz = last_npu_freq_mhz_;
    out.temp_mc = last_temp_mc_;
    out.mem_avail_mb = last_mem_avail_mb_;

    return true;
}

SoCProbeStats SoCProbe::run(int interval_ms, int duration_ms, FlightRecorder* recorder,
                            std::atomic<bool>& stop_flag, std::uint32_t counter_pid) {
    SoCProbeStats stats{};
    if (interval_ms <= 0) interval_ms = 20;

    const int tfd = ::timerfd_create(CLOCK_MONOTONIC, TFD_NONBLOCK | TFD_CLOEXEC);
    const int epfd = ::epoll_create1(EPOLL_CLOEXEC);
    if (tfd < 0 || epfd < 0) {
        if (tfd >= 0) ::close(tfd);
        if (epfd >= 0) ::close(epfd);
        return stats;
    }

    struct itimerspec its{};
    its.it_value.tv_sec = interval_ms / 1000;
    its.it_value.tv_nsec = static_cast<long>(interval_ms % 1000) * 1000000L;
    its.it_interval = its.it_value;
    ::timerfd_settime(tfd, 0, &its, nullptr);

    struct epoll_event ev{};
    ev.events = EPOLLIN;
    ev.data.fd = tfd;
    ::epoll_ctl(epfd, EPOLL_CTL_ADD, tfd, &ev);

    const std::uint64_t t_start = FlightRecorder::monotonic_ns();
    const std::uint64_t t_end =
        (duration_ms > 0) ? (t_start + static_cast<std::uint64_t>(duration_ms) * 1000000ull)
                          : UINT64_MAX;
    const double cpu_start = self_cpu_seconds();

    // Prime CPU delta baseline before loop.
    SoCSample sample{};
    sample_once(sample, true);
    // Sample /proc/stat + thermal + meminfo at ~5 Hz (every 200 ms) while keeping NPU/DMC at full rate.
    const std::uint64_t slow_div = static_cast<std::uint64_t>(std::max(1, 200 / interval_ms));

    struct epoll_event events[1];
    while (!stop_flag.load(std::memory_order_relaxed)) {
        const int n = ::epoll_wait(epfd, events, 1, 50);
        if (n > 0) {
            std::uint64_t expirations = 0;
            const ssize_t r = ::read(tfd, &expirations, sizeof(expirations));
            (void)r;
            const bool do_slow = ((stats.samples % slow_div) == 0);
            sample_once(sample, do_slow);
            ++stats.samples;
            if (recorder && recorder->is_open()) {
                if (sample.npu_load_valid) {
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "NPU_C0_Pct", sample.npu_core0_pct);
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "NPU_C1_Pct", sample.npu_core1_pct);
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "NPU_C2_Pct", sample.npu_core2_pct);
                }
                recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                         "DMC_Load_Pct", sample.dmc_load_pct);
                recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                         "DMC_MHz", sample.dmc_freq_mhz);
                if (do_slow) {
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "CPU_Pct", sample.cpu_pct);
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "NPU_MHz", sample.npu_freq_mhz);
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "Temp_C", sample.temp_mc / 1000);
                    recorder->record_counter(sample.ts_ns, TraceTrack::SoCCounters, counter_pid,
                                             "MemAvail_MB", sample.mem_avail_mb);
                }
            }
        }
        if (FlightRecorder::monotonic_ns() >= t_end) break;
    }

    const double cpu_end = self_cpu_seconds();
    const std::uint64_t t_now = FlightRecorder::monotonic_ns();
    stats.elapsed_s = static_cast<double>(t_now - t_start) * 1e-9;
    stats.self_cpu_s = (cpu_end >= cpu_start) ? (cpu_end - cpu_start) : 0.0;
    stats.self_cpu_pct_single_core =
        (stats.elapsed_s > 0.0) ? (stats.self_cpu_s * 100.0 / stats.elapsed_s) : 0.0;

    ::close(epfd);
    ::close(tfd);
    return stats;
}

}  // namespace ev
