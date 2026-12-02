#include "inference/reorder_buffer.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>
#include <utility>

namespace ev {

ReorderBuffer::ReorderBuffer(std::uint64_t first_frame_id, std::uint64_t window)
    : window_(window), next_(first_frame_id) {
    if (window_ == 0) {
        throw std::invalid_argument("Reorder window must be positive");
    }
}

bool ReorderBuffer::push(InferenceResult result) {
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (closed_ || exhausted_ || result.frame_id < next_ ||
            !pending_.try_emplace(result.frame_id, std::move(result)).second) {
            return false;
        }
        advance();
    }
    ready_changed_.notify_all();
    return true;
}

bool ReorderBuffer::try_pop(InferenceResult& out) {
    std::unique_lock<std::mutex> lock(mutex_);
    return take(lock, out);
}

bool ReorderBuffer::pop(InferenceResult& out) {
    std::unique_lock<std::mutex> lock(mutex_);
    ready_changed_.wait(lock, [this] { return closed_ || exhausted_ || !ready_.empty(); });
    return take(lock, out);
}

bool ReorderBuffer::take(std::unique_lock<std::mutex>& lock, InferenceResult& out) {
    if (ready_.empty()) {
        return false;
    }
    auto result = std::move(ready_.front());
    ready_.pop_front();
    lock.unlock();
    out = std::move(result);
    return true;
}

void ReorderBuffer::close() {
    {
        std::lock_guard<std::mutex> lock(mutex_);
        closed_ = true;
        advance();
    }
    ready_changed_.notify_all();
}

std::uint64_t ReorderBuffer::skipped_count() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return skipped_;
}

std::size_t ReorderBuffer::size() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return pending_.size() + ready_.size();
}

void ReorderBuffer::advance() {
    while (!pending_.empty()) {
        const auto first = pending_.begin();
        if (first->first == next_) {
            ready_.push_back(std::move(first->second));
            pending_.erase(first);
            if (next_ == std::numeric_limits<std::uint64_t>::max()) {
                exhausted_ = true;
                return;
            }
            ++next_;
            continue;
        }
        const auto newest = pending_.rbegin()->first;
        if (!closed_ && newest - next_ < window_) {
            return;
        }
        const auto resume = closed_ ? first->first : std::min(first->first, newest - window_ + 1);
        skipped_ += resume - next_;
        next_ = resume;
    }
}

}  // namespace ev
