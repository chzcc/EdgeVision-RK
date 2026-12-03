#include "output/mqtt_reporter.hpp"

#include <arpa/inet.h>
#include <dirent.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstdlib>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <thread>
#include <vector>

namespace {

using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

template <typename Predicate>
bool until(Predicate predicate) {
    const auto deadline = Clock::now() + 4s;
    do {
        if (predicate()) return true;
        std::this_thread::sleep_for(5ms);
    } while (Clock::now() < deadline);
    return false;
}

class Fd {
public:
    explicit Fd(int fd) : fd_(fd) {}
    ~Fd() { if (fd_ >= 0) close(fd_); }
    Fd(const Fd&) = delete;
    Fd& operator=(const Fd&) = delete;
    int get() const { return fd_; }
private:
    int fd_;
};

bool readable(int fd, int ms) {
    pollfd entry{fd, POLLIN, 0};
    return poll(&entry, 1, ms) > 0;
}

#ifdef MSG_NOSIGNAL
constexpr int send_flags = MSG_NOSIGNAL;
#else
constexpr int send_flags = 0;
#endif

class Broker {
public:
    Broker() : server_(socket(AF_INET, SOCK_STREAM, 0)) {
        check(server_.get() >= 0, "Mock socket failed");
        sockaddr_in address{};
        address.sin_family = AF_INET;
        address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        check(bind(server_.get(), reinterpret_cast<sockaddr*>(&address), sizeof(address)) == 0 &&
              listen(server_.get(), 4) == 0, "Mock bind/listen failed");
        socklen_t length = sizeof(address);
        check(getsockname(server_.get(), reinterpret_cast<sockaddr*>(&address), &length) == 0,
              "Mock getsockname failed");
        port = ntohs(address.sin_port);
        worker_ = std::thread(&Broker::run, this);
    }

    ~Broker() {
        stopped_ = true;
        worker_.join();
    }

    std::vector<std::string> payloads() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return payloads_;
    }

    std::uint16_t port = 0;
    std::atomic<bool> hold_connack{false}, cut_connection{false}, protocol_error{false};
    std::atomic<int> connects{0}, pings{0}, disconnects{0};

private:
    bool read(int fd, std::uint8_t* bytes, std::size_t size) const {
        const auto deadline = Clock::now() + 2s;
        while (size && !stopped_ && Clock::now() < deadline) {
            if (!readable(fd, 20)) continue;
            const auto received = recv(fd, bytes, size, 0);
            if (received <= 0) return false;
            bytes += received;
            size -= static_cast<std::size_t>(received);
        }
        return size == 0;
    }

    bool packet(int fd, std::uint8_t& type, std::vector<std::uint8_t>& payload) const {
        if (!read(fd, &type, 1)) return false;
        std::size_t size = 0;
        for (unsigned shift = 0; shift <= 21; shift += 7) {
            std::uint8_t digit = 0;
            if (!read(fd, &digit, 1)) return false;
            size += static_cast<std::size_t>(digit & 0x7f) << shift;
            if (!(digit & 0x80) && size <= 65536) {
                payload.resize(size);
                return read(fd, payload.data(), size);
            }
        }
        return false;
    }

    void serve(int fd) {
#ifdef SO_NOSIGPIPE
        const int yes = 1;
        if (setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, sizeof(yes)) != 0) {
            protocol_error = true;
            return;
        }
#endif
        std::uint8_t type = 0;
        std::vector<std::uint8_t> payload;
        if (!packet(fd, type, payload)) return;
        const std::vector<std::uint8_t> expected{
            0, 4, 'M', 'Q', 'T', 'T', 4, 2, 0, 1, 0, 4, 't', 'e', 's', 't'
        };
        if (type != 0x10 || payload != expected) {
            protocol_error = true;
            return;
        }
        ++connects;
        while (hold_connack && !stopped_) std::this_thread::sleep_for(5ms);
        if (stopped_) return;

        constexpr std::uint8_t connack[]{0x20, 2, 0, 0};
        if (send(fd, connack, sizeof(connack), send_flags) != static_cast<ssize_t>(sizeof(connack))) return;
        while (!stopped_) {
            if (cut_connection.exchange(false)) return;
            if (!readable(fd, 20)) continue;
            if (!packet(fd, type, payload)) return;
            if (type == 0xc0 && payload.empty()) {
                constexpr std::uint8_t pong[]{0xd0, 0};
                if (send(fd, pong, sizeof(pong), send_flags) != static_cast<ssize_t>(sizeof(pong))) return;
                ++pings;
            } else if (type == 0xe0 && payload.empty()) {
                ++disconnects;
                return;
            } else if (type == 0x30 && payload.size() > 2) {
                const std::size_t topic_length = (static_cast<unsigned>(payload[0]) << 8) | payload[1];
                if (topic_length > payload.size() - 2 ||
                    std::string(payload.begin() + 2, payload.begin() + 2 + topic_length) != "edgevision/alerts") {
                    protocol_error = true;
                    return;
                }
                std::lock_guard<std::mutex> lock(mutex_);
                payloads_.emplace_back(payload.begin() + 2 + topic_length, payload.end());
            } else {
                protocol_error = true;
                return;
            }
        }
    }

    void run() {
        while (!stopped_) {
            if (!readable(server_.get(), 20)) continue;
            const Fd connection(accept(server_.get(), nullptr, nullptr));
            if (connection.get() >= 0) serve(connection.get());
        }
    }

    Fd server_;
    std::atomic<bool> stopped_{false};
    mutable std::mutex mutex_;
    std::vector<std::string> payloads_;
    std::thread worker_;
};

ev::MqttReporterConfig settings(std::uint16_t port) {
    ev::MqttReporterConfig config;
    config.connection.host = "127.0.0.1";
    config.connection.port = port;
    config.connection.keepalive_seconds = 1;
    config.connection.client_id = "test";
    config.connection.timeout = 10s;
    config.cooldown = 300ms;
    config.capacity = 3;
    config.class_names = {"per\"son\\line\n\x01"};
    return config;
}

void report_and_reconnect() {
    Broker broker;
    ev::MqttReporter reporter(settings(broker.port));
    check(until([&] { return reporter.stats().connected; }) && broker.connects == 1, "CONNECT/CONNACK failed");

    const ev::TrackedObject object{7, 0, 0.89f, 184, 290, 1502, 1074, 2, 2};
    reporter.report(0, 1234, 1733200000000000, {object}, {});
    reporter.report(0, 1235, 1733200000000001, {object}, {});
    reporter.report(1, 1236, 1733200000000002, {object}, {});
    check(until([&] { return broker.payloads().size() >= 2; }), "MQTT alerts did not arrive");
    const auto first = broker.payloads();
    const std::string expected = R"({"schema":"ev.alert.v1","event":"track_new","channel_id":0,"frame_id":1234,"timestamp_us":1733200000000000,"track_id":7,"class_id":0,"class_name":"per\"son\\line\u000a\u0001","score":0.89,"bbox":[184,290,1502,1074]})";
    check(first.size() == 2 && first[0] == expected &&
          first[1].find(R"("event":"track_new","channel_id":1,"frame_id":1236)") != std::string::npos,
          "Unexpected JSON, escaping, topic, or per-channel cooldown");

    std::this_thread::sleep_for(350ms);
    reporter.report(0, 1237, 1733200000000003, {object}, {});
    reporter.report(0, 1238, 1733200000000004, {}, {object});
    reporter.report(0, 1239, 1733200000000005, {}, {object});
    check(until([&] { return broker.payloads().size() >= 4; }), "Active or expiry event was not delivered");
    const auto lifecycle = broker.payloads();
    check(lifecycle.size() == 4 && lifecycle[2].find(R"("event":"track_active")") != std::string::npos &&
          lifecycle[3].find(R"("event":"track_lost")") != std::string::npos, "Track lifecycle or dedup failed");
    check(until([&] { return broker.pings >= 2; }), "No MQTT keepalive ping");
    check(reporter.stats().connected, "PINGRESP did not keep the session connected");

    broker.hold_connack = true;
    broker.cut_connection = true;
    check(until([&] { return broker.connects == 2 && !reporter.stats().connected; }),
          "Reporter did not detect and reconnect after broker disconnect");
    const auto begin = Clock::now();
    for (std::uint64_t id = 100; id < 120; ++id) {
        auto newer = object;
        newer.track_id = id;
        reporter.report(0, id, 0, {newer}, {});
    }
    check(Clock::now() - begin < 1s && reporter.stats().drops == 17, "Producer waited or queue did not drop oldest");
    broker.hold_connack = false;
    check(until([&] { return broker.payloads().size() >= 7; }), "Reconnect did not deliver queued events");
    const auto recovered = broker.payloads();
    for (std::size_t i = 0; i < 3; ++i) {
        check(recovered[4 + i].find("\"track_id\":" + std::to_string(117 + i) + ',') != std::string::npos,
              "Reconnect delivered the wrong end of the bounded queue");
    }
    reporter.stop();
    check(until([&] { return broker.disconnects == 1; }), "No clean MQTT DISCONNECT");
    const auto final = reporter.stats();
    check(!broker.protocol_error && !final.connected && final.reconnects == 1 && final.sent == 7 && final.drops == 17,
          "Unexpected MQTT teardown statistics");
}

void interrupt_connack() {
    Broker stalled;
    stalled.hold_connack = true;
    ev::MqttReporter reporter(settings(stalled.port));
    check(until([&] { return stalled.connects == 1; }), "Mock did not receive CONNECT");
    const auto begin = Clock::now();
    reporter.stop();
    check(Clock::now() - begin < 2s, "stop() failed to interrupt CONNACK wait");
}

int fd_count() {
    auto* directory = opendir("/proc/self/fd");
    if (!directory) return -1;
    int count = -1;
    while (const auto* entry = readdir(directory)) {
        if (entry->d_name[0] != '.') ++count;
    }
    closedir(directory);
    return count;
}

}  // namespace

int main() {
    try {
        const int before = fd_count();
        report_and_reconnect();
        interrupt_connack();
        const int after = fd_count();
#ifdef __linux__
        check(before >= 0 && after >= 0, "Could not inspect process descriptors");
#endif
        check(before == after, "MQTT leaked descriptors");
        std::cout << "MQTT protocol, escaped JSON, dedup, keepalive, backpressure, reconnect and shutdown passed"
                  << " (FDs before=" << before << ", after=" << after << ")\n";
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
