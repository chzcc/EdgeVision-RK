#pragma once

#include "common/bounded_queue.hpp"
#include "common/thread_scheduling.hpp"
#include "inference/reorder_buffer.hpp"

#include <array>
#include <atomic>
#include <functional>
#include <mutex>
#include <thread>

namespace ev {

class NpuPool {
public:
    // Each processor is called serially by one worker. Processors must not
    // call pool lifecycle methods. Tests can supply processors without RKNN.
    using Processor = std::function<bool(const FrameBuffer&, InferenceResult&)>;
    using Processors = std::array<Processor, 3>;
    // Called concurrently by workers. A sink must not block on consumption.
    using ResultSink = std::function<void(InferenceResult)>;

    NpuPool(std::size_t queue_capacity, std::uint64_t reorder_window, std::uint64_t first_frame_id = 0,
            std::size_t worker_count = 3, ResultSink sink = {}, ThreadScheduling scheduling = {});
    ~NpuPool();

    // One start per instance. All processors are ready before accepting frames.
    // Use the first source geometry to prime all RKNN inputs before starting workers.
    bool start(const RknnDetectorConfig& config, const FrameBuffer& initial_frame);
    bool start(Processors processors);
    bool submit(std::shared_ptr<const FrameBuffer> frame);

    // With no sink configured, use one consumer to read results in order. Results retain their frame lease.
    // Consume continuously during streaming to return upstream buffers promptly.
    bool pop(InferenceResult& out);
    std::uint64_t skipped_count() const;
    std::size_t input_depth() const;
    std::size_t output_depth() const;

    // Reject and wake submissions, process queued frames, and close results.
    // The consumer may drain remaining results after stop returns.
    void stop();

private:
    void process(const Processor& processor);

    BoundedQueue<std::shared_ptr<const FrameBuffer>> input_;
    ReorderBuffer output_;
    const std::size_t worker_count_;
    const ResultSink sink_;
    const ThreadScheduling scheduling_;
    std::mutex lifecycle_;
    bool started_or_stopped_ = false;
    std::atomic<bool> accepting_{false};
    Processors processors_;
    std::array<std::thread, 3> workers_;
};

}  // namespace ev
