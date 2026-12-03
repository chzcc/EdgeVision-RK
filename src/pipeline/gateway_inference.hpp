#pragma once

#include "inference/npu_pool.hpp"

#include <atomic>
#include <map>
#include <utility>
#include <vector>

namespace ev {

class ChannelInference {
public:
    static constexpr std::size_t capacity = 4;

    explicit ChannelInference(int id) : id_(id) {}

    // One producer per channel. A slot stays reserved while the decoder's frame
    // is queued, processed by the pool, retained for reordering or used by OSD.
    bool submit(NpuPool& pool, std::shared_ptr<const FrameBuffer> frame) {
        if (!frame) return false;
        if (*in_flight_ >= capacity) {
            ++backpressure_drops_;
            return true;
        }
        auto lease = std::make_shared<Lease>(std::move(frame), in_flight_);
        lease->view.frame_id = next_;
        lease->view.channel_id = id_;
        if (!pool.submit(std::shared_ptr<const FrameBuffer>(lease, &lease->view))) return false;
        // Only submitted frames consume an ID, so admission drops leave no gaps.
        ++next_;
        return true;
    }

    ReorderBuffer& results() { return results_; }
    std::size_t in_flight() const { return *in_flight_; }
    std::uint64_t backpressure_drops() const { return backpressure_drops_; }

private:
    struct Lease {
        Lease(std::shared_ptr<const FrameBuffer> original, std::shared_ptr<std::atomic<std::size_t>> count)
            : source(std::move(original)), slots(std::move(count)) {
            view.timestamp_us = source->timestamp_us;
            view.width = source->width;
            view.height = source->height;
            view.hor_stride = source->hor_stride;
            view.ver_stride = source->ver_stride;
            view.format = source->format;
            view.dma_fd = source->dma_fd;
            view.virt_addr = source->virt_addr;
            view.size = source->size;
            ++*slots;
        }

        ~Lease() {
            source.reset();
            --*slots;
        }

        std::shared_ptr<const FrameBuffer> source;
        std::shared_ptr<std::atomic<std::size_t>> slots;
        FrameBuffer view;
    };

    const int id_;
    std::uint64_t next_ = 0;
    // Skip a gap if the rest of this channel's admitted window has completed.
    ReorderBuffer results_{0, capacity - 1};
    std::shared_ptr<std::atomic<std::size_t>> in_flight_ = std::make_shared<std::atomic<std::size_t>>(0);
    std::atomic<std::uint64_t> backpressure_drops_{0};
};

class InferenceChannels {
public:
    explicit InferenceChannels(const std::vector<int>& ids) {
        for (int id : ids) channels_.try_emplace(id, id);
    }

    std::size_t queue_capacity() const { return channels_.size() * ChannelInference::capacity; }
    ChannelInference& channel(int id) { return channels_.at(id); }

    void route(InferenceResult result) {
        // Registration is fixed before worker startup. Only the reorder
        // buffers mutate concurrently with routing.
        const auto target = channels_.find(result.channel_id);
        if (target != channels_.end()) target->second.results().push(std::move(result));
    }

    void close() {
        for (auto& entry : channels_) entry.second.results().close();
    }

private:
    std::map<int, ChannelInference> channels_;
};

}  // namespace ev
