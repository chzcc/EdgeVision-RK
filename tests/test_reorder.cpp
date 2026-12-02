#include "inference/reorder_buffer.hpp"

#include <array>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <thread>

namespace {

void expect(bool condition, const char* message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

ev::InferenceResult result(std::uint64_t id) {
    ev::InferenceResult value;
    value.frame_id = id;
    return value;
}

void check_order_and_duplicates() {
    ev::ReorderBuffer buffer(10, 3);
    ev::InferenceResult out;
    expect(buffer.push(result(12)) && buffer.push(result(11)), "Could not queue out-of-order results");
    expect(!buffer.try_pop(out), "Emitted before the first ID arrived");
    expect(!buffer.push(result(12)), "Accepted a duplicate pending result");
    expect(buffer.push(result(10)), "Missing head was rejected inside the window");
    expect(!buffer.push(result(10)), "Accepted a duplicate already scheduled for output");
    for (std::uint64_t id = 10; id <= 12; ++id) {
        expect(buffer.try_pop(out) && out.frame_id == id, "Wrong output order");
    }
    expect(!buffer.try_pop(out) && !buffer.push(result(9)), "Accepted a stale result");
    expect(buffer.skipped_count() == 0, "In-window results were skipped");
}

void check_window_and_close() {
    ev::ReorderBuffer buffer(0, 3);
    ev::InferenceResult out;
    expect(buffer.push(result(1)) && buffer.push(result(3)), "Could not queue results");
    expect(buffer.try_pop(out) && out.frame_id == 1 && buffer.skipped_count() == 1,
           "Window did not skip the missing head");
    expect(!buffer.try_pop(out) && !buffer.push(result(0)), "Emitted a result ahead of a live gap");
    expect(buffer.push(result(4)), "Could not queue tail");
    buffer.close();
    expect(buffer.pop(out) && out.frame_id == 3 && buffer.pop(out) && out.frame_id == 4,
           "Close did not flush results across the final gap");
    expect(!buffer.pop(out) && !buffer.push(result(5)) && buffer.skipped_count() == 2,
           "Wrong closed state");

    const auto last = std::numeric_limits<std::uint64_t>::max();
    ev::ReorderBuffer sparse(0, 3);
    expect(sparse.push(result(last)) && sparse.skipped_count() == last - 2, "Large gap advanced incorrectly");
    sparse.close();
    expect(sparse.pop(out) && out.frame_id == last && !sparse.pop(out) &&
           !sparse.push(result(last)) && sparse.skipped_count() == last, "Frame ID wrapped at UINT64_MAX");
}

void check_concurrent_push_and_pop() {
    constexpr std::uint64_t count = 600;
    ev::ReorderBuffer buffer(0, count);
    std::array<std::thread, 3> publishers;
    for (std::size_t start = 0; start < publishers.size(); ++start) {
        publishers[start] = std::thread([&, start] {
            for (auto id = start; id < count; id += publishers.size()) {
                buffer.push(result(id));
            }
        });
    }
    std::uint64_t received = 0;
    bool in_order = true;
    std::thread consumer([&] {
        ev::InferenceResult out;
        while (buffer.pop(out)) {
            in_order &= out.frame_id == received++;
        }
    });
    for (auto& publisher : publishers) {
        publisher.join();
    }
    buffer.close();
    consumer.join();
    expect(in_order && received == count && buffer.skipped_count() == 0, "Concurrent results lost or out of order");
}

}  // namespace

int main() {
    try {
        check_order_and_duplicates();
        check_window_and_close();
        check_concurrent_push_and_pop();
        return EXIT_SUCCESS;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
}
