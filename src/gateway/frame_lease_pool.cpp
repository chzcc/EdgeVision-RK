#include "gateway/frame_lease_pool.hpp"

#include <utility>

namespace ev {

FrameLeasePool::FrameLeasePool(std::size_t capacity) : capacity_(capacity) {
    active_.reserve(capacity_ > 0 ? capacity_ : 1);
}

FrameLeasePool::~FrameLeasePool() {
    release_all();
}

std::optional<std::uint64_t> FrameLeasePool::try_acquire(std::shared_ptr<const FrameBuffer> frame) {
    if (!frame || capacity_ == 0) {
        std::lock_guard<std::mutex> lock(mutex_);
        ++exhausted_drops_;
        return std::nullopt;
    }
    std::lock_guard<std::mutex> lock(mutex_);
    if (active_.size() >= capacity_) {
        ++exhausted_drops_;
        return std::nullopt;
    }
    const std::uint64_t id = next_lease_id_++;
    active_.emplace(id, std::move(frame));
    ++acquired_;
    if (active_.size() > peak_active_) {
        peak_active_ = active_.size();
    }
    return id;
}

bool FrameLeasePool::release(std::uint64_t lease_id) {
    std::shared_ptr<const FrameBuffer> dropped;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        const auto it = active_.find(lease_id);
        if (it == active_.end()) {
            ++invalid_releases_;
            return false;
        }
        dropped = std::move(it->second);
        active_.erase(it);
        ++released_;
    }
    dropped.reset();
    return true;
}

std::size_t FrameLeasePool::release_all() {
    std::vector<std::shared_ptr<const FrameBuffer>> dropped;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (active_.empty()) return 0;
        dropped.reserve(active_.size());
        for (auto& kv : active_) {
            dropped.push_back(std::move(kv.second));
            ++released_;
        }
        active_.clear();
    }
    const std::size_t count = dropped.size();
    dropped.clear();
    return count;
}

FrameLeasePoolStats FrameLeasePool::stats() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return {capacity_, active_.size(), peak_active_, acquired_, released_,
            exhausted_drops_, invalid_releases_};
}

}  // namespace ev
