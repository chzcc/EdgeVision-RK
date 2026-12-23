#pragma once

#include "gateway/event_engine.hpp"
#include "gateway/frame_lease_pool.hpp"
#include "ipc/dmabuf_ipc.hpp"
#include "probe/flight_recorder.hpp"

#include <atomic>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <memory>
#include <mutex>
#include <thread>

namespace ev {

constexpr std::uint32_t kEventPayloadMagic = 0x45564554u;  // "EVET"
constexpr std::uint32_t kLeaseAckMagic = 0x45564143u;      // "EVAC"

// Fixed-size POD event metadata transmitted right after FrameIpcHeader + DMA-BUF fd.
struct EventIpcPayload {
    std::uint32_t magic = kEventPayloadMagic;
    std::uint32_t rule_type = 0;  // Cast from EventRuleType
    std::uint64_t lease_id = 0;
    std::uint64_t event_id = 0;
    std::uint64_t frame_id = 0;
    std::uint64_t track_id = 0;
    std::int64_t timestamp_us = 0;
    std::int32_t class_id = -1;
    float score = 0.0f;
    float x1 = 0.0f;
    float y1 = 0.0f;
    float x2 = 0.0f;
    float y2 = 0.0f;
    std::uint64_t crossing_count = 0;
    double dwell_s = 0.0;
    char rule_id[40] = {};
};

static_assert(sizeof(EventIpcPayload) == 128, "EventIpcPayload must stay fixed 128 bytes");

struct LeaseReleaseAck {
    std::uint32_t magic = kLeaseAckMagic;
    std::uint32_t status = 0;
    std::uint64_t lease_id = 0;
    std::uint64_t event_id = 0;
};

static_assert(sizeof(LeaseReleaseAck) == 24, "LeaseReleaseAck must stay fixed 24 bytes");

struct EventDispatcherStats {
    std::uint64_t submitted = 0;
    std::uint64_t sent = 0;
    std::uint64_t dropped_pool = 0;
    std::uint64_t dropped_queue = 0;
    std::uint64_t send_errors = 0;
    std::uint64_t acks_received = 0;
    std::uint64_t invalid_acks = 0;
    FrameLeasePoolStats pool;
};

// Non-blocking producer-side zero-copy event dispatcher over an already connected AF_UNIX socket.
// Hot thread only acquires a lease and pushes metadata to a bounded queue; dedicated sender
// and ACK receiver threads perform SCM_RIGHTS send and lease release.
class EventDispatcher {
public:
    explicit EventDispatcher(std::size_t lease_capacity = 16, FlightRecorder* recorder = nullptr);
    ~EventDispatcher();

    EventDispatcher(const EventDispatcher&) = delete;
    EventDispatcher& operator=(const EventDispatcher&) = delete;

    // Takes ownership of a connected AF_UNIX socket fd and starts sender/ack threads.
    bool start(UnixFd connected_sock);
    void stop();

    // Non-blocking. Never copies pixels; retains frame lease until consumer ACKs.
    bool submit(const GatewayEvent& event, std::shared_ptr<const FrameBuffer> frame);

    bool is_running() const noexcept { return running_.load(std::memory_order_acquire); }
    EventDispatcherStats stats() const;

    static void fill_payload(const GatewayEvent& event, std::uint64_t lease_id,
                             EventIpcPayload& out) noexcept;

private:
    struct PendingItem {
        std::uint64_t lease_id = 0;
        EventIpcPayload payload;
        std::shared_ptr<const FrameBuffer> frame;
    };

    void sender_loop();
    void ack_loop();

    const std::size_t lease_capacity_;
    FlightRecorder* recorder_;
    FrameLeasePool lease_pool_;

    UnixFd sock_;
    std::mutex queue_mutex_;
    std::condition_variable queue_cv_;
    std::deque<PendingItem> queue_;
    std::atomic<bool> running_{false};
    std::atomic<bool> stopping_{false};

    std::atomic<std::uint64_t> submitted_{0};
    std::atomic<std::uint64_t> sent_{0};
    std::atomic<std::uint64_t> dropped_pool_{0};
    std::atomic<std::uint64_t> dropped_queue_{0};
    std::atomic<std::uint64_t> send_errors_{0};
    std::atomic<std::uint64_t> acks_received_{0};
    std::atomic<std::uint64_t> invalid_acks_{0};

    std::mutex lifecycle_mutex_;
    std::thread sender_;
    std::thread ack_reader_;
};

}  // namespace ev
