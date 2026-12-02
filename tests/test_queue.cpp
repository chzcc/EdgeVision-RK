#include "common/bounded_queue.hpp"

#include <array>
#include <atomic>
#include <chrono>
#include <cstdlib>
#include <future>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace {

void expect(bool condition, const char* message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

void test_fifo() {
    // 用只能移动的 unique_ptr 测试，检查元素按入队顺序取出，停止后还能排空。
    ev::BoundedQueue<std::unique_ptr<int>> queue(3);
    for (int i = 0; i < 3; ++i) {
        expect(queue.push(std::make_unique<int>(i)), "FIFO push failed");
    }
    queue.stop();
    expect(!queue.push(std::make_unique<int>(3)), "Stopped FIFO accepted a push");

    std::unique_ptr<int> out;
    for (int i = 0; i < 3; ++i) {
        expect(queue.pop(out) && *out == i, "FIFO order or stop-and-drain failed");
    }
    expect(!queue.pop(out) && queue.size() == 0 && queue.dropped_count() == 0,
           "Drained FIFO has unexpected state");
}

void test_drop_oldest() {
    // 容量为 2，写入 1 到 5 后只应留下 4 和 5，共挤掉 3 个旧元素。
    ev::BoundedQueue<int> queue(2);
    for (int i = 1; i <= 5; ++i) {
        expect(queue.push(i), "DropOldest rejected a push");
    }
    expect(queue.size() == 2 && queue.dropped_count() == 3, "DropOldest accounting failed");

    int out = 0;
    expect(queue.pop(out) && out == 4, "Wrong oldest retained item");
    expect(queue.pop(out) && out == 5, "Wrong newest retained item");
}

void test_concurrent(ev::OverflowPolicy policy) {
    constexpr int producer_count = 4;
    constexpr int consumer_count = 4;
    constexpr int per_producer = 4000;
    constexpr int total = producer_count * per_producer;
    ev::BoundedQueue<int> queue(17, policy);
    // 每个元素有全局唯一编号。多个消费者同时用原子计数记录编号，便于发现重复出队。
    std::array<std::atomic<int>, total> seen;
    for (auto& count : seen) {
        std::atomic_init(&count, 0);
    }
    // 所有任务共享一个起跑信号，生产者和消费者尽量同时开始。
    std::promise<void> start;
    const auto ready = start.get_future().share();
    std::vector<std::future<bool>> consumers;
    std::vector<std::future<bool>> producers;

    for (int i = 0; i < consumer_count; ++i) {
        consumers.emplace_back(std::async(std::launch::async, [&] {
            ready.wait();
            int value = 0;
            bool valid = true;
            while (queue.pop(value)) {
                if (value < 0 || value >= total) {
                    valid = false;
                } else if (seen[value].fetch_add(1, std::memory_order_relaxed) != 0) {
                    valid = false;
                }
            }
            return valid;
        }));
    }
    for (int i = 0; i < producer_count; ++i) {
        producers.emplace_back(std::async(std::launch::async, [&, i] {
            ready.wait();
            for (int j = 0; j < per_producer; ++j) {
                if (!queue.push(i * per_producer + j)) {
                    return false;
                }
            }
            return true;
        }));
    }
    start.set_value();
    bool pushed = true;
    for (auto& producer : producers) {
        pushed = producer.get() && pushed;
    }
    // 等所有生产者写完再停止，消费者排空剩余元素后才能退出。
    queue.stop();
    expect(pushed, "A concurrent producer lost an input");
    for (auto& consumer : consumers) {
        expect(consumer.get(), "Concurrent consumers saw a duplicate or invalid item");
    }

    std::uint64_t consumed = 0;
    for (const auto& count : seen) {
        consumed += count.load(std::memory_order_relaxed);
    }
    // 每个输入要么被消费，要么被 DropOldest 计数，Block 策略的丢弃数必须为零。
    expect(queue.size() == 0 && consumed + queue.dropped_count() == total,
           "Concurrent consumption and drops do not account for every push");
    if (policy == ev::OverflowPolicy::Block) {
        expect(queue.dropped_count() == 0, "Blocking queue dropped an item");
    }
}

void test_stop_wakes_waiters() {
    using namespace std::chrono_literals;
    // 空队列让消费者等数据，已满的 Block 队列让生产者等空位。
    ev::BoundedQueue<int> empty(1);
    ev::BoundedQueue<int> full(1, ev::OverflowPolicy::Block);
    expect(full.push(7), "Blocking queue setup failed");

    auto pop = [&] {
        int out = 0;
        return empty.pop(out);
    };
    auto push = [&] { return full.push(8); };
    std::vector<std::future<bool>> workers;
    for (int i = 0; i < 3; ++i) {
        workers.emplace_back(std::async(std::launch::async, pop));
        workers.emplace_back(std::async(std::launch::async, push));
    }
    // 先确认各任务在 stop() 前未返回，再检查 stop() 后两类任务都能退出。
    bool blocked = true;
    for (auto& worker : workers) {
        blocked = (worker.wait_for(20ms) == std::future_status::timeout) && blocked;
    }
    empty.stop();
    full.stop();
    full.stop();
    expect(blocked, "Empty pop or full Block push did not wait");
    for (auto& worker : workers) {
        expect(worker.wait_for(2s) == std::future_status::ready && !worker.get(),
               "stop() failed to wake a blocked caller");
    }
    int out = 0;
    expect(full.pop(out) && out == 7 && !full.pop(out), "stop() changed the queued item");
}

}  // namespace

int main() {
    try {
        test_fifo();
        test_drop_oldest();
        test_concurrent(ev::OverflowPolicy::Block);
        test_concurrent(ev::OverflowPolicy::DropOldest);
        test_stop_wakes_waiters();
    } catch (const std::exception& error) {
        std::cerr << "test_queue: " << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
