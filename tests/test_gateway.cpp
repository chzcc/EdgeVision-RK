#include "pipeline/gateway_inference.hpp"

#include <array>
#include <chrono>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <thread>

namespace {

using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

template <class Predicate>
bool until(Predicate predicate, Clock::duration timeout = 4s) {
    const auto deadline = Clock::now() + timeout;
    do {
        if (predicate()) return true;
        std::this_thread::sleep_for(1ms);
    } while (Clock::now() < deadline);
    return false;
}

void test_gateway() {
    std::atomic<int> leases{0}, workers_seen{0};
    ev::InferenceChannels channels({2, 9, 15});
    auto& stalled = channels.channel(2);
    auto& healthy = channels.channel(9);
    auto& empty = channels.channel(15);
    std::atomic<int> started{0};
    std::atomic<bool> release_followers{false}, release_stall{false};

    auto frame = [&] {
        auto input = std::make_shared<ev::FrameBuffer>();
        input->frame_id = 99;
        input->channel_id = 99;
        input->timestamp_us = 123;
        input->width = 1920;
        input->height = 1080;
        input->hor_stride = 1920;
        input->ver_stride = 1088;
        ++leases;
        input->release_cb = [&] { --leases; };
        return input;
    };

    ev::NpuPool pool(channels.queue_capacity(), 4, 0, 3,
                     [&](ev::InferenceResult result) { channels.route(std::move(result)); });
    ev::NpuPool::Processors processors;
    for (std::size_t core = 0; core < processors.size(); ++core) {
        processors[core] = [&, core](const ev::FrameBuffer& input, ev::InferenceResult& result) {
            result.core_mask = 1 << core;
            workers_seen.fetch_or(result.core_mask);
            if (input.channel_id == 2 && input.frame_id < 3) {
                ++started;
                return until([&] {
                    return (input.frame_id == 0 ? release_stall : release_followers).load();
                }, 8s);
            }
            return true;
        };
    }
    check(pool.start(std::move(processors)), "Could not start three workers");
    for (int i = 0; i < 5; ++i) check(stalled.submit(pool, frame()), "Channel submit failed");
    check(until([&] { return started == 3; }), "Three workers did not start");
    check(workers_seen == 7 && stalled.in_flight() == 4 && stalled.backpressure_drops() == 1 && leases == 4,
          "Three-core routing or per-channel cap failed");
    release_followers = true;

    for (int i = 0; i < 2; ++i) check(healthy.submit(pool, frame()), "Healthy submit failed");
    auto expect = [&](ev::ChannelInference& channel, int id, std::uint64_t seq) {
        ev::InferenceResult result;
        check(until([&] { return channel.results().try_pop(result); }), "Channel did not receive an ordered result");
        check(result.ok && result.channel_id == id && result.frame_id == seq && result.frame &&
              result.frame->channel_id == id && result.frame->frame_id == seq && result.frame->ver_stride == 1088 &&
              result.frame->timestamp_us == 123, "Result lost channel or frame metadata");
    };
    expect(healthy, 9, 0);
    expect(healthy, 9, 1);
    for (std::uint64_t id = 1; id < 4; ++id) expect(stalled, 2, id);
    check(stalled.results().skipped_count() == 1 && healthy.results().skipped_count() == 0 &&
          empty.results().size() == 0 && stalled.in_flight() == 1 && healthy.in_flight() == 0 && leases == 1,
          "Stalled and missing channels interfered with healthy results or leaked leases");

    release_stall = true;
    check(until([&] { return stalled.in_flight() == 0; }), "Late result kept its reservation");
    check(stalled.submit(pool, frame()), "Channel did not resume after its stalled frame");
    expect(stalled, 2, 4);
    std::atomic<bool> drained{false};
    std::thread waiter([&] {
        ev::InferenceResult result;
        drained = !empty.results().pop(result);
    });
    pool.stop();
    channels.close();
    waiter.join();
    check(drained && leases == 0 && pool.input_depth() == 0, "Shutdown failed to wake consumer or release frames");
}

}  // namespace

int main() {
    try {
        test_gateway();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
    std::cout << "Shared three-core routing, per-channel cap, stall isolation and shutdown passed\n";
    return EXIT_SUCCESS;
}
