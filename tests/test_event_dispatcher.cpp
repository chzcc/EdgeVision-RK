#include "gateway/event_dispatcher.hpp"

#include <fcntl.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstdlib>
#include <cstring>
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

int make_temp_payload_fd(const char* text) {
    char tmpl[] = "/tmp/ev_disp_test_XXXXXX";
    const int fd = ::mkstemp(tmpl);
    CHECK(fd >= 0);
    ::unlink(tmpl);
    const std::size_t n = std::strlen(text);
    CHECK(::write(fd, text, n) == static_cast<ssize_t>(n));
    CHECK(::lseek(fd, 0, SEEK_SET) == 0);
    return fd;
}

void test_dispatch_ack_and_exhaustion() {
    int sv[2] = {-1, -1};
    CHECK(::socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, sv) == 0);
    ev::UnixFd producer_sock(sv[0]);
    ev::UnixFd consumer_sock(sv[1]);

    ev::FlightRecorder recorder;
    CHECK(recorder.create("local:disp_test", 128));

    ev::EventDispatcher dispatcher(2, &recorder);
    CHECK(dispatcher.start(std::move(producer_sock)));

    std::atomic<int> released{0};
    auto make_frame = [&](std::uint64_t id, const char* tag) {
        auto fb = std::make_shared<ev::FrameBuffer>();
        fb->frame_id = id;
        fb->width = 64;
        fb->height = 64;
        fb->hor_stride = 64;
        fb->ver_stride = 64;
        fb->size = std::strlen(tag);
        fb->dma_fd = make_temp_payload_fd(tag);
        fb->release_cb = [fd = fb->dma_fd, &released] {
            ::close(fd);
            released.fetch_add(1, std::memory_order_release);
        };
        return fb;
    };

    std::atomic<bool> consumer_ok{true};
    std::thread consumer([&] {
        for (int i = 0; i < 2; ++i) {
            ev::FrameIpcHeader hdr{};
            ev::UnixFd rx_fd;
            if (!ev::recv_frame_fd(consumer_sock.get(), hdr, rx_fd)) {
                consumer_ok = false;
                return;
            }
            ev::EventIpcPayload payload{};
            if (!ev::recv_all(consumer_sock.get(), &payload, sizeof(payload)) ||
                payload.magic != ev::kEventPayloadMagic) {
                consumer_ok = false;
                return;
            }
            char buf[32] = {};
            const ssize_t r = ::pread(rx_fd.get(), buf, sizeof(buf) - 1, 0);
            if (r <= 0) {
                consumer_ok = false;
                return;
            }
            // Hold briefly to verify producer lease stays alive before ACK.
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
            ev::LeaseReleaseAck ack;
            ack.lease_id = payload.lease_id;
            ack.event_id = payload.event_id;
            if (!ev::send_all(consumer_sock.get(), &ack, sizeof(ack))) {
                consumer_ok = false;
                return;
            }
        }
    });

    ev::GatewayEvent e1;
    e1.event_id = 101;
    e1.rule_id = "zone_a";
    e1.type = ev::EventRuleType::Intrusion;
    e1.track_id = 7;
    e1.score = 0.88f;

    auto e2 = e1;
    e2.event_id = 102;
    auto e3 = e1;
    e3.event_id = 103;

    auto f1 = make_frame(1, "frame-one");
    auto f2 = make_frame(2, "frame-two");
    auto f3 = make_frame(3, "frame-three");

    CHECK(dispatcher.submit(e1, f1));
    CHECK(dispatcher.submit(e2, f2));
    // Lease pool capacity is 2 -> third event dropped non-blockingly while consumer hasn't ACKed.
    CHECK(!dispatcher.submit(e3, f3));

    f1.reset();
    f2.reset();
    f3.reset();

    consumer.join();
    CHECK(consumer_ok.load());

    // Wait briefly for ack_reader thread to process ACKs.
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(2);
    while (dispatcher.stats().acks_received < 2 && std::chrono::steady_clock::now() < deadline) {
        std::this_thread::sleep_for(std::chrono::milliseconds(5));
    }

    dispatcher.stop();
    consumer_sock.reset();

    const auto st = dispatcher.stats();
    CHECK(st.submitted == 2);
    CHECK(st.sent == 2);
    CHECK(st.dropped_pool == 1);
    CHECK(st.acks_received == 2);
    CHECK(st.send_errors == 0);
    CHECK(st.pool.active == 0);
    CHECK(released.load() == 3);
    CHECK(recorder.total_written() >= 2);
}

}  // namespace

int main() {
    test_dispatch_ack_and_exhaustion();
    std::cout << "test_event_dispatcher: PASS\n";
    return 0;
}
