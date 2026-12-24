#pragma once

#include "inference/rknn_detector.hpp"

#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <map>
#include <mutex>

namespace ev {

struct InferenceResult {
    std::uint64_t frame_id = 0;
    std::shared_ptr<const FrameBuffer> frame;
    int core_mask = 0;
    bool ok = false;
    std::vector<Detection> detections;
    double preprocess_ms = 0;
    InferTimings timings;
    std::int64_t worker_start_us = 0;
    std::int64_t worker_done_us = 0;
    int channel_id = 0;
};

class ReorderBuffer {
public:
    // When the newest received ID is at least window frames ahead of a
    // missing ID, that ID is skipped. IDs belong to one increasing sequence.
    explicit ReorderBuffer(std::uint64_t first_frame_id, std::uint64_t window);

    bool push(InferenceResult result);
    bool try_pop(InferenceResult& out);
    // Wait for an ordered result; false means the buffer is closed and drained.
    bool pop(InferenceResult& out);
    void close();
    std::uint64_t skipped_count() const;
    std::size_t size() const;

private:
    void advance();
    bool take(std::unique_lock<std::mutex>& lock, InferenceResult& out);

    const std::uint64_t window_;
    mutable std::mutex mutex_;
    std::condition_variable ready_changed_;
    std::uint64_t next_;
    std::uint64_t skipped_ = 0;
    bool exhausted_ = false;
    bool closed_ = false;
    std::map<std::uint64_t, InferenceResult> pending_;
    std::deque<InferenceResult> ready_;
};

}  // namespace ev
