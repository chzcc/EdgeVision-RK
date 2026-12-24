#include "inference/npu_pool.hpp"

#include "common/logger.hpp"

#include <algorithm>
#include <chrono>
#include <exception>
#include <stdexcept>
#include <utility>

namespace ev {

NpuPool::NpuPool(std::size_t queue_capacity, std::uint64_t reorder_window, std::uint64_t first_frame_id,
                 std::size_t worker_count, ResultSink sink, ThreadScheduling scheduling)
    : input_(queue_capacity, OverflowPolicy::Block), output_(first_frame_id, reorder_window),
      worker_count_(worker_count), sink_(std::move(sink)), scheduling_(scheduling) {
    if (worker_count_ == 0 || worker_count_ > workers_.size()) {
        throw std::invalid_argument("NpuPool worker count must be between 1 and 3");
    }
}

NpuPool::~NpuPool() {
    stop();
}

bool NpuPool::start(Processors processors) {
    if (std::any_of(processors.begin(), processors.begin() + worker_count_,
                    [](const auto& processor) { return !processor; })) {
        return false;
    }
    std::unique_lock<std::mutex> lock(lifecycle_);
    if (started_or_stopped_) {
        return false;
    }
    started_or_stopped_ = true;
    processors_ = std::move(processors);
    try {
        for (std::size_t index = 0; index < worker_count_; ++index) {
            workers_[index] = std::thread(&NpuPool::process, this, std::cref(processors_[index]));
        }
    } catch (const std::exception& error) {
        lock.unlock();
        stop();
        EV_LOG_ERROR("Could not start NPU workers: ", error.what());
        return false;
    }
    accepting_ = true;
    return true;
}

bool NpuPool::submit(std::shared_ptr<const FrameBuffer> frame) {
    return frame && accepting_ && input_.push(std::move(frame));
}

bool NpuPool::pop(InferenceResult& out) {
    return !sink_ && output_.pop(out);
}

std::uint64_t NpuPool::skipped_count() const {
    return output_.skipped_count();
}

std::size_t NpuPool::input_depth() const { return input_.size(); }
std::size_t NpuPool::output_depth() const { return output_.size(); }

void NpuPool::stop() {
    std::lock_guard<std::mutex> lock(lifecycle_);
    started_or_stopped_ = true;
    accepting_ = false;
    input_.stop();
    for (auto& worker : workers_) {
        if (worker.joinable()) {
            worker.join();
        }
    }
    processors_ = {};
    output_.close();
}

void NpuPool::process(const Processor& processor) {
    configure_current_thread(ThreadRole::Inference, scheduling_);
    std::shared_ptr<const FrameBuffer> frame;
    while (input_.pop(frame)) {
        InferenceResult result;
        const auto t_start = std::chrono::steady_clock::now();
        result.worker_start_us = std::chrono::duration_cast<std::chrono::microseconds>(
            t_start.time_since_epoch()).count();
        try {
            result.ok = processor(*frame, result);
        } catch (const std::exception& error) {
            result.ok = false;
            EV_LOG_ERROR("NPU worker failed for frame ", frame->frame_id, ": ", error.what());
        } catch (...) {
            result.ok = false;
            EV_LOG_ERROR("NPU worker failed for frame ", frame->frame_id);
        }
        result.worker_done_us = std::chrono::duration_cast<std::chrono::microseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        if (!result.ok) {
            result.detections.clear();
        }
        result.frame_id = frame->frame_id;
        result.channel_id = frame->channel_id;
        result.frame = std::move(frame);
        if (sink_) sink_(std::move(result));
        else output_.push(std::move(result));
    }
}

}  // namespace ev
