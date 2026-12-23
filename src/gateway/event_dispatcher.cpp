#include "gateway/event_dispatcher.hpp"

#include <sys/socket.h>
#include <sys/syscall.h>
#include <unistd.h>

#include <algorithm>
#include <cstring>
#include <utility>

namespace ev {
namespace {

std::uint32_t current_tid() noexcept {
    return static_cast<std::uint32_t>(::syscall(SYS_gettid));
}

}  // namespace

EventDispatcher::EventDispatcher(std::size_t lease_capacity, FlightRecorder* recorder)
    : lease_capacity_(lease_capacity), recorder_(recorder), lease_pool_(lease_capacity) {}

EventDispatcher::~EventDispatcher() {
    stop();
}

void EventDispatcher::fill_payload(const GatewayEvent& event, std::uint64_t lease_id,
                                   EventIpcPayload& out) noexcept {
    out = {};
    out.magic = kEventPayloadMagic;
    out.rule_type = static_cast<std::uint32_t>(event.type);
    out.lease_id = lease_id;
    out.event_id = event.event_id;
    out.frame_id = event.frame_id;
    out.track_id = event.track_id;
    out.timestamp_us = event.timestamp_us;
    out.class_id = event.class_id;
    out.score = event.score;
    out.x1 = event.x1;
    out.y1 = event.y1;
    out.x2 = event.x2;
    out.y2 = event.y2;
    out.crossing_count = event.crossing_count;
    out.dwell_s = event.dwell_s;
    const std::size_t n = std::min(event.rule_id.size(), sizeof(out.rule_id) - 1);
    std::memcpy(out.rule_id, event.rule_id.data(), n);
    out.rule_id[n] = '\0';
}

bool EventDispatcher::start(UnixFd connected_sock) {
    std::lock_guard<std::mutex> lock(lifecycle_mutex_);
    if (running_.load(std::memory_order_acquire) || !connected_sock.valid()) return false;
    sock_ = std::move(connected_sock);
    stopping_.store(false, std::memory_order_release);
    running_.store(true, std::memory_order_release);
    sender_ = std::thread(&EventDispatcher::sender_loop, this);
    ack_reader_ = std::thread(&EventDispatcher::ack_loop, this);
    return true;
}

void EventDispatcher::stop() {
    std::lock_guard<std::mutex> lock(lifecycle_mutex_);
    stopping_.store(true, std::memory_order_release);
    running_.store(false, std::memory_order_release);
    if (sock_.valid()) {
        ::shutdown(sock_.get(), SHUT_RDWR);
    }
    queue_cv_.notify_all();
    if (sender_.joinable()) sender_.join();
    if (ack_reader_.joinable()) ack_reader_.join();
    sock_.reset();

    std::deque<PendingItem> leftover;
    {
        std::lock_guard<std::mutex> qlock(queue_mutex_);
        leftover.swap(queue_);
    }
    leftover.clear();
    lease_pool_.release_all();
}

bool EventDispatcher::submit(const GatewayEvent& event, std::shared_ptr<const FrameBuffer> frame) {
    if (!running_.load(std::memory_order_acquire) || !frame || frame->dma_fd < 0) {
        dropped_queue_.fetch_add(1, std::memory_order_relaxed);
        return false;
    }
    const auto lease_id = lease_pool_.try_acquire(frame);
    if (!lease_id) {
        dropped_pool_.fetch_add(1, std::memory_order_relaxed);
        return false;
    }
    PendingItem item;
    item.lease_id = *lease_id;
    fill_payload(event, *lease_id, item.payload);
    item.frame = std::move(frame);

    bool queue_full = false;
    {
        std::lock_guard<std::mutex> lock(queue_mutex_);
        if (stopping_.load(std::memory_order_relaxed) || queue_.size() >= lease_capacity_) {
            queue_full = true;
        } else {
            queue_.push_back(std::move(item));
        }
    }
    if (queue_full) {
        dropped_queue_.fetch_add(1, std::memory_order_relaxed);
        item.frame.reset();
        lease_pool_.release(*lease_id);
        return false;
    }
    submitted_.fetch_add(1, std::memory_order_relaxed);
    queue_cv_.notify_one();
    return true;
}

void EventDispatcher::sender_loop() {
    const std::uint32_t pid = static_cast<std::uint32_t>(::getpid());
    const std::uint32_t tid = current_tid();
    for (;;) {
        PendingItem item;
        {
            std::unique_lock<std::mutex> lock(queue_mutex_);
            queue_cv_.wait(lock, [this] {
                return stopping_.load(std::memory_order_acquire) || !queue_.empty();
            });
            if (queue_.empty()) break;
            item = std::move(queue_.front());
            queue_.pop_front();
        }
        if (stopping_.load(std::memory_order_acquire)) {
            item.frame.reset();
            lease_pool_.release(item.lease_id);
            continue;
        }

        const std::uint64_t t0 = FlightRecorder::monotonic_ns();
        FrameIpcHeader hdr;
        hdr.magic = kFrameIpcMagic;
        hdr.version = kFrameIpcVersion;
        hdr.frame_id = item.frame->frame_id;
        hdr.channel_id = item.frame->channel_id;
        hdr.pixel_format = static_cast<std::uint32_t>(item.frame->format);
        hdr.timestamp_us = item.frame->timestamp_us;
        hdr.width = item.frame->width;
        hdr.height = item.frame->height;
        hdr.hor_stride = item.frame->hor_stride;
        hdr.ver_stride = item.frame->ver_stride;
        hdr.size = item.frame->size;
        hdr.payload_crc32 = 0;
        hdr.alert_score = item.payload.score;

        const bool ok = send_frame_fd(sock_.get(), hdr, item.frame->dma_fd) &&
                        send_all(sock_.get(), &item.payload, sizeof(item.payload));
        const std::uint64_t t1 = FlightRecorder::monotonic_ns();
        if (recorder_ && recorder_->is_open()) {
            const auto dur_us = static_cast<std::uint32_t>((t1 - t0) / 1000ull);
            recorder_->record_span(t0, dur_us, TraceTrack::Perception, pid, tid,
                                   "Event_Dispatch", static_cast<std::int64_t>(item.payload.event_id));
        }

        // Release our local queue reference; lease_pool_ keeps the FrameBuffer alive until ACK.
        item.frame.reset();
        if (ok) {
            sent_.fetch_add(1, std::memory_order_relaxed);
        } else {
            send_errors_.fetch_add(1, std::memory_order_relaxed);
            lease_pool_.release(item.lease_id);
        }
    }
}

void EventDispatcher::ack_loop() {
    LeaseReleaseAck ack{};
    while (!stopping_.load(std::memory_order_acquire)) {
        if (!recv_all(sock_.get(), &ack, sizeof(ack))) break;
        if (ack.magic != kLeaseAckMagic) {
            invalid_acks_.fetch_add(1, std::memory_order_relaxed);
            continue;
        }
        acks_received_.fetch_add(1, std::memory_order_relaxed);
        lease_pool_.release(ack.lease_id);
    }
}

EventDispatcherStats EventDispatcher::stats() const {
    return {
        submitted_.load(std::memory_order_relaxed),
        sent_.load(std::memory_order_relaxed),
        dropped_pool_.load(std::memory_order_relaxed),
        dropped_queue_.load(std::memory_order_relaxed),
        send_errors_.load(std::memory_order_relaxed),
        acks_received_.load(std::memory_order_relaxed),
        invalid_acks_.load(std::memory_order_relaxed),
        lease_pool_.stats(),
    };
}

}  // namespace ev
