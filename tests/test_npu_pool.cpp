#include "inference/npu_pool.hpp"

#include <atomic>
#include <chrono>
#include <cstdlib>
#include <future>
#include <iostream>
#include <stdexcept>

namespace {

void expect(bool condition, const char* message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

std::shared_ptr<ev::FrameBuffer> frame(std::uint64_t id, std::atomic<int>& released) {
    auto value = std::make_shared<ev::FrameBuffer>();
    value->frame_id = id;
    value->release_cb = [&] { ++released; };
    return value;
}

void check_drain_and_failures() {
    constexpr std::uint64_t count = 60;
    std::atomic<int> released{0};
    ev::NpuPool pool(4, count);
    const auto infer = [](const ev::FrameBuffer& input, ev::InferenceResult&) {
        if (input.frame_id == 19) {
            throw std::runtime_error("synthetic processor failure");
        }
        return input.frame_id != 7;
    };
    expect(!pool.submit(frame(0, released)), "Accepted before start");
    expect(!pool.start(ev::NpuPool::Processors{}), "Accepted empty processors");
    expect(pool.start({infer, infer, infer}), "Could not start pool");
    expect(!pool.start({infer, infer, infer}), "Pool started twice");
    expect(!pool.submit(nullptr), "Accepted a null frame");
    for (std::uint64_t id = 0; id < count; ++id) {
        expect(pool.submit(frame(id, released)), "Live pool rejected a frame");
    }
    pool.stop();
    pool.stop();
    expect(!pool.submit(frame(count, released)), "Stopped pool accepted a frame");
    expect(released == 2, "Result frames released before consumption");
    ev::InferenceResult out;
    for (std::uint64_t id = 0; id < count; ++id) {
        expect(pool.pop(out) && out.frame_id == id && out.frame && out.frame->frame_id == id,
               "Accepted frame was lost or out of order");
        expect(out.ok == (id != 7 && id != 19), "Processor failure was not reported for the frame");
    }
    out = {};
    expect(!pool.pop(out) && pool.skipped_count() == 0 && released == static_cast<int>(count) + 2,
           "Stopped pool did not drain results and release frames");
}

void check_stop_and_blocked_submit() {
    using namespace std::chrono_literals;
    std::atomic<int> released{0};
    ev::NpuPool pool(1, 8);
    std::promise<void> unwind_workers;
    const auto gate = unwind_workers.get_future().share();
    std::array<std::promise<void>, 3> entered;
    ev::NpuPool::Processors processors;
    for (std::size_t i = 0; i < processors.size(); ++i) {
        processors[i] = [&, i](const ev::FrameBuffer& input, ev::InferenceResult&) {
            if (input.frame_id < 3) {
                entered[i].set_value();
                gate.wait();
            }
            return true;
        };
    }
    expect(pool.start(std::move(processors)), "Could not start gated workers");
    for (int i = 0; i < 3; ++i) {
        pool.submit(frame(i, released));
    }
    for (auto& worker : entered) {
        worker.get_future().wait();
    }
    pool.submit(frame(3, released));
    std::promise<void> submitting;
    auto producer = std::async(std::launch::async, [&] {
        submitting.set_value();
        return pool.submit(frame(4, released));
    });
    submitting.get_future().wait();
    const bool initially_blocked = producer.wait_for(20ms) == std::future_status::timeout;
    auto consumer = std::async(std::launch::async, [&] {
        std::uint64_t count = 0;
        ev::InferenceResult out;
        while (pool.pop(out)) {
            if (out.frame_id != count++ || !out.ok) {
                return std::uint64_t{0};
            }
        }
        return count;
    });
    auto stop = std::async(std::launch::async, [&] { pool.stop(); });
    const bool rejected_while_workers_busy = producer.wait_for(5s) == std::future_status::ready;
    unwind_workers.set_value();
    stop.get();
    expect(initially_blocked && rejected_while_workers_busy && !producer.get(), "Stop failed to wake a blocked submitter");
    expect(consumer.get() == 4 && released == 5, "Concurrent stop failed to drain the input queue");
}

}  // namespace

int main() {
    try {
        check_drain_and_failures();
        check_stop_and_blocked_submit();
        return EXIT_SUCCESS;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
}
