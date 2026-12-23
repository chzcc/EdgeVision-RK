#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace ev {

constexpr std::uint32_t kFlightMagic = 0x45564652u;  // "EVFR"
constexpr std::uint32_t kFlightVersion = 1u;
constexpr std::size_t kDefaultFlightCapacity = 65536u;

enum class TraceTrack : std::uint16_t {
    SoCCounters = 0,
    Perception = 1,
    Rkllm = 2,
    Scheduler = 3,
};

struct TraceEvent {
    std::uint64_t ts_ns = 0;    // CLOCK_MONOTONIC timestamp in nanoseconds
    std::uint32_t dur_us = 0;   // Duration for complete ('X') events
    std::uint32_t pid = 0;
    std::uint32_t tid = 0;
    std::uint16_t track_id = 0;
    std::uint8_t event_type = 'X';  // 'X' complete span, 'C' counter, 'i' instant
    std::uint8_t flags = 0;
    std::int64_t val_i64 = 0;   // Counter value or auxiliary metadata
    char name[16] = {};
};

static_assert(sizeof(TraceEvent) == 48, "TraceEvent must remain fixed 48 bytes");

struct alignas(64) FlightSlot {
    std::atomic<std::uint64_t> seq{0};  // Odd while writing, ((idx + 1) << 1) when committed.
    std::atomic<std::uint64_t> words[6]{};  // 48-byte TraceEvent stored atomically for TSan-clean seqlock reads.
};

struct alignas(64) FlightRingHeader {
    std::uint32_t magic = 0;
    std::uint32_t version = 0;
    std::uint32_t capacity = 0;
    std::uint32_t reserved = 0;
    alignas(64) std::atomic<std::uint64_t> write_idx{0};
    alignas(64) std::atomic<std::uint64_t> dropped_events{0};
};

// Lock-free multi-producer ring buffer backed by POSIX shared memory (shm_open)
// or process-local anonymous heap memory (when shm_name starts with "local:" or is empty).
class FlightRecorder {
public:
    FlightRecorder() = default;
    ~FlightRecorder();

    FlightRecorder(const FlightRecorder&) = delete;
    FlightRecorder& operator=(const FlightRecorder&) = delete;

    // Creates and initializes a new ring buffer (capacity must be a power of two).
    bool create(const std::string& shm_name, std::size_t capacity = kDefaultFlightCapacity);
    // Attaches read/write to an existing POSIX shm ring buffer created by another process.
    bool attach(const std::string& shm_name);
    void close(bool unlink_shm = false);

    bool is_open() const noexcept { return header_ != nullptr && slots_ != nullptr; }
    const std::string& shm_name() const noexcept { return shm_name_; }
    std::uint32_t capacity() const noexcept { return header_ ? header_->capacity : 0u; }
    std::uint64_t total_written() const noexcept {
        return header_ ? header_->write_idx.load(std::memory_order_acquire) : 0u;
    }

    // Lock-free append safe to call concurrently from hot inference/probe threads.
    void record(const TraceEvent& ev) noexcept;
    void record_span(std::uint64_t start_ns, std::uint32_t dur_us, TraceTrack track,
                     std::uint32_t pid, std::uint32_t tid, const char* name,
                     std::int64_t val_i64 = 0) noexcept;
    void record_counter(std::uint64_t ts_ns, TraceTrack track,
                        std::uint32_t pid, const char* name, std::int64_t value) noexcept;
    void record_instant(std::uint64_t ts_ns, TraceTrack track,
                        std::uint32_t pid, std::uint32_t tid, const char* name,
                        std::int64_t val_i64 = 0) noexcept;

    // Copies committed events in [start_ns, end_ns] (0, UINT64_MAX = all available) sorted by ts_ns.
    std::vector<TraceEvent> snapshot_window(std::uint64_t start_ns, std::uint64_t end_ns) const;

    // Writes snapshot_window events as JSONL suitable for tools/to_perfetto.py.
    bool dump_jsonl(const std::string& path, std::uint64_t start_ns = 0,
                    std::uint64_t end_ns = UINT64_MAX) const;

    // Optionally mirrors key spans (E2E_Frame, NPU_Run, LLM_Decode_Step, LLM_Pace_Sleep, LLM_Prefill)
    // to Linux ftrace trace_marker so user-space spans align with sched_switch/sched_wakeup.
    // Returns false and degrades gracefully when path is unwritable.
    bool enable_trace_marker(const std::string& path = "/sys/kernel/tracing/trace_marker");
    bool trace_marker_enabled() const noexcept { return trace_marker_fd_ >= 0; }

    static std::uint64_t monotonic_ns() noexcept;

private:
    void maybe_emit_trace_marker(const char* name, std::uint64_t start_ns, std::uint32_t dur_us,
                                 std::uint32_t pid, std::uint32_t tid, std::int64_t val_i64) noexcept;

    FlightRingHeader* header_ = nullptr;
    FlightSlot* slots_ = nullptr;
    std::size_t mapped_bytes_ = 0;
    std::string shm_name_;
    int trace_marker_fd_ = -1;
    bool is_shm_ = false;
    bool owner_ = false;
};

}  // namespace ev
