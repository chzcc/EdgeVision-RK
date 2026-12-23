#include "probe/flight_recorder.hpp"

#include <fcntl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <new>

namespace ev {

namespace {

bool is_power_of_two(std::size_t x) {
    return x >= 64 && (x & (x - 1)) == 0;
}

void copy_name(char dst[16], const char* src) noexcept {
    if (!src) {
        dst[0] = '\0';
        return;
    }
    std::size_t i = 0;
    while (i < 15 && src[i] != '\0') {
        dst[i] = src[i];
        ++i;
    }
    dst[i] = '\0';
}

std::size_t ring_bytes(std::size_t capacity) {
    return sizeof(FlightRingHeader) + capacity * sizeof(FlightSlot);
}

std::string json_escape_name(const char name[16]) {
    std::string out;
    out.reserve(16);
    for (std::size_t i = 0; i < 16 && name[i] != '\0'; ++i) {
        const char c = name[i];
        if (c == '"' || c == '\\') out.push_back('\\');
        out.push_back(c);
    }
    return out;
}

bool is_key_marker_span(const char* name) noexcept {
    if (!name) return false;
    return std::strcmp(name, "E2E_Frame") == 0 ||
           std::strcmp(name, "NPU_Run") == 0 ||
           std::strcmp(name, "LLM_Decode_Step") == 0 ||
           std::strcmp(name, "LLM_Pace_Sleep") == 0 ||
           std::strcmp(name, "LLM_Prefill") == 0;
}

}  // namespace

std::uint64_t FlightRecorder::monotonic_ns() noexcept {
    struct timespec ts{};
    ::clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<std::uint64_t>(ts.tv_sec) * 1000000000ull +
           static_cast<std::uint64_t>(ts.tv_nsec);
}

FlightRecorder::~FlightRecorder() {
    close(false);
}

bool FlightRecorder::create(const std::string& shm_name, std::size_t capacity) {
    close(false);
    if (!is_power_of_two(capacity)) return false;

    const std::size_t bytes = ring_bytes(capacity);
    void* mem = nullptr;
    bool use_shm = !shm_name.empty() && shm_name.rfind("local:", 0) != 0;

    if (use_shm) {
        const std::string name = (shm_name[0] == '/') ? shm_name : ("/" + shm_name);
        ::shm_unlink(name.c_str());
        const int fd = ::shm_open(name.c_str(), O_CREAT | O_EXCL | O_RDWR, 0600);
        if (fd < 0) return false;
        if (::ftruncate(fd, static_cast<off_t>(bytes)) != 0) {
            ::close(fd);
            ::shm_unlink(name.c_str());
            return false;
        }
        mem = ::mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
        ::close(fd);
        if (mem == MAP_FAILED) {
            ::shm_unlink(name.c_str());
            return false;
        }
        shm_name_ = name;
        is_shm_ = true;
    } else {
        mem = ::mmap(nullptr, bytes, PROT_READ | PROT_WRITE,
                     MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (mem == MAP_FAILED) return false;
        shm_name_ = shm_name;
        is_shm_ = false;
    }

    auto* hdr = static_cast<FlightRingHeader*>(mem);
    new (hdr) FlightRingHeader();
    hdr->magic = kFlightMagic;
    hdr->version = kFlightVersion;
    hdr->capacity = static_cast<std::uint32_t>(capacity);
    hdr->reserved = 0;
    hdr->write_idx.store(0, std::memory_order_relaxed);
    hdr->dropped_events.store(0, std::memory_order_relaxed);

    auto* slots = reinterpret_cast<FlightSlot*>(
        static_cast<std::uint8_t*>(mem) + sizeof(FlightRingHeader));
    for (std::size_t i = 0; i < capacity; ++i) {
        new (&slots[i]) FlightSlot();
    }

    header_ = hdr;
    slots_ = slots;
    mapped_bytes_ = bytes;
    owner_ = true;
    return true;
}

bool FlightRecorder::attach(const std::string& shm_name) {
    close(false);
    if (shm_name.empty()) return false;
    const std::string name = (shm_name[0] == '/') ? shm_name : ("/" + shm_name);
    const int fd = ::shm_open(name.c_str(), O_RDWR, 0600);
    if (fd < 0) return false;

    FlightRingHeader probe{};
    const ssize_t n = ::pread(fd, &probe, sizeof(probe), 0);
    if (n != static_cast<ssize_t>(sizeof(probe)) ||
        probe.magic != kFlightMagic || probe.version != kFlightVersion ||
        !is_power_of_two(probe.capacity)) {
        ::close(fd);
        return false;
    }

    const std::size_t bytes = ring_bytes(probe.capacity);
    void* mem = ::mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    ::close(fd);
    if (mem == MAP_FAILED) return false;

    header_ = static_cast<FlightRingHeader*>(mem);
    slots_ = reinterpret_cast<FlightSlot*>(
        static_cast<std::uint8_t*>(mem) + sizeof(FlightRingHeader));
    mapped_bytes_ = bytes;
    shm_name_ = name;
    is_shm_ = true;
    owner_ = false;
    return true;
}

void FlightRecorder::close(bool unlink_shm) {
    if (trace_marker_fd_ >= 0) {
        ::close(trace_marker_fd_);
        trace_marker_fd_ = -1;
    }
    if (header_ != nullptr && mapped_bytes_ > 0) {
        ::munmap(header_, mapped_bytes_);
    }
    if (is_shm_ && (unlink_shm || owner_) && !shm_name_.empty()) {
        if (unlink_shm) {
            ::shm_unlink(shm_name_.c_str());
        }
    }
    header_ = nullptr;
    slots_ = nullptr;
    mapped_bytes_ = 0;
    shm_name_.clear();
    is_shm_ = false;
    owner_ = false;
}

void FlightRecorder::record(const TraceEvent& ev) noexcept {
    if (!header_ || !slots_) return;
    const std::uint64_t idx = header_->write_idx.fetch_add(1, std::memory_order_relaxed);
    const std::uint32_t cap = header_->capacity;
    FlightSlot& slot = slots_[idx & (cap - 1u)];

    // Non-blocking exclusive claim: if another writer currently owns this wrapped slot, drop rather than tear/block.
    std::uint64_t cur = slot.seq.load(std::memory_order_acquire);
    if ((cur & 1ull) != 0) {
        header_->dropped_events.fetch_add(1, std::memory_order_relaxed);
        return;
    }
    const std::uint64_t write_seq = (idx << 1) | 1ull;
    if (!slot.seq.compare_exchange_strong(cur, write_seq, std::memory_order_acq_rel,
                                          std::memory_order_relaxed)) {
        header_->dropped_events.fetch_add(1, std::memory_order_relaxed);
        return;
    }

    std::uint64_t raw[6];
    std::memcpy(raw, &ev, sizeof(raw));
    for (std::size_t w = 0; w < 6; ++w) {
        slot.words[w].store(raw[w], std::memory_order_relaxed);
    }
    const std::uint64_t commit_seq = (idx + 1ull) << 1;
    slot.seq.store(commit_seq, std::memory_order_release);
}

bool FlightRecorder::enable_trace_marker(const std::string& path) {
    if (trace_marker_fd_ >= 0) {
        ::close(trace_marker_fd_);
        trace_marker_fd_ = -1;
    }
    const int fd = ::open(path.c_str(), O_WRONLY | O_CLOEXEC | O_APPEND);
    if (fd < 0) {
        std::cerr << "WARN: FlightRecorder trace_marker unavailable (" << path
                  << "): " << std::strerror(errno) << "; continuing without kernel marker\n";
        return false;
    }
    trace_marker_fd_ = fd;
    return true;
}

void FlightRecorder::maybe_emit_trace_marker(const char* name, std::uint64_t start_ns,
                                             std::uint32_t dur_us, std::uint32_t pid,
                                             std::uint32_t tid, std::int64_t val_i64) noexcept {
    if (trace_marker_fd_ < 0 || !is_key_marker_span(name)) return;
    char buf[160];
    const int len = std::snprintf(
        buf, sizeof(buf), "EV_SPAN name=%s start_ns=%llu dur_us=%u pid=%u tid=%u val=%lld\n",
        name, static_cast<unsigned long long>(start_ns), dur_us, pid, tid,
        static_cast<long long>(val_i64));
    if (len > 0) {
        const std::size_t n = std::min<std::size_t>(static_cast<std::size_t>(len), sizeof(buf) - 1);
        const ssize_t wr = ::write(trace_marker_fd_, buf, n);
        (void)wr;
    }
}

void FlightRecorder::record_span(std::uint64_t start_ns, std::uint32_t dur_us,
                                 TraceTrack track, std::uint32_t pid, std::uint32_t tid,
                                 const char* name, std::int64_t val_i64) noexcept {
    TraceEvent ev{};
    ev.ts_ns = start_ns;
    ev.dur_us = dur_us;
    ev.pid = pid;
    ev.tid = tid;
    ev.track_id = static_cast<std::uint16_t>(track);
    ev.event_type = 'X';
    ev.val_i64 = val_i64;
    copy_name(ev.name, name);
    record(ev);
    maybe_emit_trace_marker(name, start_ns, dur_us, pid, tid, val_i64);
}

void FlightRecorder::record_counter(std::uint64_t ts_ns, TraceTrack track,
                                    std::uint32_t pid, const char* name,
                                    std::int64_t value) noexcept {
    TraceEvent ev{};
    ev.ts_ns = ts_ns;
    ev.pid = pid;
    ev.tid = 0;
    ev.track_id = static_cast<std::uint16_t>(track);
    ev.event_type = 'C';
    ev.val_i64 = value;
    copy_name(ev.name, name);
    record(ev);
}

void FlightRecorder::record_instant(std::uint64_t ts_ns, TraceTrack track,
                                    std::uint32_t pid, std::uint32_t tid,
                                    const char* name, std::int64_t val_i64) noexcept {
    TraceEvent ev{};
    ev.ts_ns = ts_ns;
    ev.pid = pid;
    ev.tid = tid;
    ev.track_id = static_cast<std::uint16_t>(track);
    ev.event_type = 'i';
    ev.val_i64 = val_i64;
    copy_name(ev.name, name);
    record(ev);
}

std::vector<TraceEvent> FlightRecorder::snapshot_window(std::uint64_t start_ns,
                                                        std::uint64_t end_ns) const {
    std::vector<TraceEvent> out;
    if (!header_ || !slots_) return out;

    const std::uint32_t cap = header_->capacity;
    const std::uint64_t widx = header_->write_idx.load(std::memory_order_acquire);
    const std::uint64_t avail = std::min<std::uint64_t>(widx, cap);
    out.reserve(static_cast<std::size_t>(avail));

    const std::uint64_t first = (widx > cap) ? (widx - cap) : 0ull;
    for (std::uint64_t i = first; i < widx; ++i) {
        const FlightSlot& slot = slots_[i & (cap - 1u)];
        const std::uint64_t s1 = slot.seq.load(std::memory_order_acquire);
        if (s1 == 0 || (s1 & 1ull) != 0) continue;  // Never committed or currently being written.
        std::uint64_t raw[6];
        for (std::size_t w = 0; w < 6; ++w) {
            raw[w] = slot.words[w].load(std::memory_order_relaxed);
        }
        const std::uint64_t s2 = slot.seq.load(std::memory_order_acquire);
        if (s1 != s2) continue;  // Overwritten mid-read; skip torn sample.
        TraceEvent ev{};
        std::memcpy(&ev, raw, sizeof(raw));
        if (ev.ts_ns >= start_ns && ev.ts_ns <= end_ns) {
            out.push_back(ev);
        }
    }

    std::sort(out.begin(), out.end(), [](const TraceEvent& a, const TraceEvent& b) {
        return a.ts_ns < b.ts_ns;
    });
    return out;
}

bool FlightRecorder::dump_jsonl(const std::string& path, std::uint64_t start_ns,
                                std::uint64_t end_ns) const {
    const auto events = snapshot_window(start_ns, end_ns);
    std::ofstream ofs(path, std::ios::trunc);
    if (!ofs) return false;
    for (const auto& e : events) {
        ofs << "{\"ts_ns\":" << e.ts_ns
            << ",\"dur_us\":" << e.dur_us
            << ",\"pid\":" << e.pid
            << ",\"tid\":" << e.tid
            << ",\"track\":" << e.track_id
            << ",\"ph\":\"" << static_cast<char>(e.event_type) << "\""
            << ",\"val\":" << e.val_i64
            << ",\"name\":\"" << json_escape_name(e.name) << "\"}\n";
    }
    return ofs.good();
}

bool is_key_marker_span(const char* name) noexcept {
    if (!name) return false;
    return std::strcmp(name, "E2E_Frame") == 0 ||
           std::strcmp(name, "NPU_Run") == 0 ||
           std::strcmp(name, "LLM_Decode_Step") == 0 ||
           std::strcmp(name, "LLM_Pace_Sleep") == 0 ||
           std::strcmp(name, "LLM_Prefill") == 0;
}

}  // namespace ev
