#pragma once

#include "common/frame_buffer.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <mutex>
#include <optional>
#include <unordered_map>
#include <vector>

namespace ev {

struct FrameLeasePoolStats {
    std::size_t capacity = 0;
    std::size_t active = 0;
    std::size_t peak_active = 0;
    std::uint64_t acquired = 0;
    std::uint64_t released = 0;
    std::uint64_t exhausted_drops = 0;
    std::uint64_t invalid_releases = 0;
};

// Non-blocking fixed-capacity lease table keeping shared_ptr<const FrameBuffer> alive
// until an IPC consumer explicitly sends back a release ACK for the lease_id.
// All release_cb invocations happen outside the internal mutex.
class FrameLeasePool {
public:
    explicit FrameLeasePool(std::size_t capacity);
    ~FrameLeasePool();

    FrameLeasePool(const FrameLeasePool&) = delete;
    FrameLeasePool& operator=(const FrameLeasePool&) = delete;

    // Never blocks. Returns std::nullopt and increments exhausted_drops when full or frame is null.
    std::optional<std::uint64_t> try_acquire(std::shared_ptr<const FrameBuffer> frame);

    // Releases lease_id and drops the FrameBuffer shared_ptr outside the mutex.
    bool release(std::uint64_t lease_id);

    // Releases all currently held leases (outside the mutex) during shutdown.
    std::size_t release_all();

    FrameLeasePoolStats stats() const;

private:
    const std::size_t capacity_;
    mutable std::mutex mutex_;
    std::unordered_map<std::uint64_t, std::shared_ptr<const FrameBuffer>> active_;
    std::uint64_t next_lease_id_ = 1;
    std::size_t peak_active_ = 0;
    std::uint64_t acquired_ = 0;
    std::uint64_t released_ = 0;
    std::uint64_t exhausted_drops_ = 0;
    std::uint64_t invalid_releases_ = 0;
};

}  // namespace ev
