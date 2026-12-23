#include "gateway/frame_lease_pool.hpp"

#include <atomic>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <thread>
#include <vector>

#define CHECK(expr)                                                                    \
    do {                                                                               \
        if (!(expr)) {                                                                 \
            std::cerr << "CHECK failed at " << __FILE__ << ":" << __LINE__ << ": "     \
                      << #expr << "\n";                                                \
            std::exit(1);                                                              \
        }                                                                              \
    } while (0)

namespace {

std::shared_ptr<ev::FrameBuffer> make_frame(std::uint64_t id, std::atomic<int>& releases) {
    auto fb = std::make_shared<ev::FrameBuffer>();
    fb->frame_id = id;
    fb->release_cb = [&releases] { releases.fetch_add(1, std::memory_order_relaxed); };
    return fb;
}

void test_basic_and_exhaustion() {
    std::atomic<int> releases{0};
    ev::FrameLeasePool pool(2);

    auto f1 = make_frame(1, releases);
    auto f2 = make_frame(2, releases);
    auto f3 = make_frame(3, releases);

    const auto l1 = pool.try_acquire(f1);
    const auto l2 = pool.try_acquire(f2);
    CHECK(l1.has_value() && l2.has_value());
    CHECK(!pool.try_acquire(f3).has_value());  // exhausted, non-blocking
    CHECK(!pool.try_acquire(nullptr).has_value());

    f1.reset();
    f2.reset();
    f3.reset();
    // f3 released immediately; f1 and f2 held by pool leases
    CHECK(releases.load() == 1);

    CHECK(pool.release(*l1));
    CHECK(releases.load() == 2);
    CHECK(!pool.release(*l1));  // double release rejected

    auto s = pool.stats();
    CHECK(s.active == 1);
    CHECK(s.peak_active == 2);
    CHECK(s.acquired == 2);
    CHECK(s.released == 1);
    CHECK(s.exhausted_drops == 2);
    CHECK(s.invalid_releases == 1);

    CHECK(pool.release_all() == 1);
    CHECK(releases.load() == 3);
}

void test_concurrent_acquire_release() {
    std::atomic<int> releases{0};
    std::atomic<int> created{0};
    ev::FrameLeasePool pool(8);

    std::vector<std::thread> threads;
    for (int t = 0; t < 4; ++t) {
        threads.emplace_back([&, t] {
            for (int i = 0; i < 200; ++i) {
                created.fetch_add(1, std::memory_order_relaxed);
                auto fb = make_frame(static_cast<std::uint64_t>(t * 1000 + i), releases);
                if (const auto id = pool.try_acquire(std::move(fb))) {
                    std::this_thread::yield();
                    CHECK(pool.release(*id));
                }
            }
        });
    }
    for (auto& th : threads) th.join();

    const auto s = pool.stats();
    CHECK(s.active == 0);
    CHECK(s.acquired == s.released);
    CHECK(s.invalid_releases == 0);
    CHECK(releases.load() == created.load());
}

}  // namespace

int main() {
    test_basic_and_exhaustion();
    test_concurrent_acquire_release();
    std::cout << "test_frame_lease_pool: PASS\n";
    return 0;
}
