#include "output/mqtt_client.hpp"

#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cerrno>
#include <limits>
#include <stdexcept>
#include <system_error>
#include <utility>
#include <vector>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;

class Fd {
public:
    explicit Fd(int fd = -1) : fd_(fd) {}
    ~Fd() { reset(); }
    Fd(const Fd&) = delete;
    Fd& operator=(const Fd&) = delete;
    int get() const { return fd_; }
    void reset(int fd = -1) {
        if (fd_ >= 0) close(fd_);
        fd_ = fd;
    }

private:
    int fd_;
};

bool configure_fd(int fd) {
    return fcntl(fd, F_SETFD, FD_CLOEXEC) == 0 && fcntl(fd, F_SETFL, O_NONBLOCK) == 0;
}

int tcp_socket(const addrinfo& address) {
    const int fd = socket(address.ai_family, address.ai_socktype, address.ai_protocol);
    if (fd < 0) return -1;
    if (!configure_fd(fd)) {
        close(fd);
        return -1;
    }
#ifdef SO_NOSIGPIPE
    const int yes = 1;
    if (setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, sizeof(yes)) != 0) {
        close(fd);
        return -1;
    }
#endif
    return fd;
}

#ifdef MSG_NOSIGNAL
constexpr int send_flags = MSG_NOSIGNAL;
#else
constexpr int send_flags = 0;
#endif

constexpr std::size_t max_string = 65535;
constexpr std::size_t max_remaining = 268435455;

void append_string(std::vector<std::uint8_t>& bytes, std::string_view value) {
    bytes.push_back(static_cast<std::uint8_t>(value.size() >> 8));
    bytes.push_back(static_cast<std::uint8_t>(value.size()));
    bytes.insert(bytes.end(), value.begin(), value.end());
}

std::vector<std::uint8_t> header(std::uint8_t type, std::size_t remaining) {
    std::vector<std::uint8_t> bytes{type};
    do {
        auto digit = static_cast<std::uint8_t>(remaining % 128);
        remaining /= 128;
        if (remaining) digit |= 0x80;
        bytes.push_back(digit);
    } while (remaining);
    return bytes;
}

}  // namespace

struct MqttClient::Impl {
    explicit Impl(MqttClientConfig settings) : config(std::move(settings)), addresses(nullptr, freeaddrinfo) {
        if (config.host.empty() || config.port == 0 || config.client_id.empty() ||
            config.client_id.size() > max_string || config.client_id.find('\0') != std::string::npos ||
            config.timeout.count() <= 0 || config.keepalive_seconds == 0) {
            throw std::invalid_argument("Invalid MQTT connection configuration");
        }
        int wake[2];
        if (pipe(wake) != 0) throw std::system_error(errno, std::generic_category(), "MQTT wake pipe");
        wake_read.reset(wake[0]);
        wake_write.reset(wake[1]);
        if (!configure_fd(wake[0]) || !configure_fd(wake[1])) {
            throw std::system_error(errno, std::generic_category(), "Configure MQTT wake pipe");
        }

        addrinfo hints{};
        hints.ai_family = AF_UNSPEC;
        hints.ai_socktype = SOCK_STREAM;
        hints.ai_flags = AI_NUMERICSERV;
        addrinfo* found = nullptr;
        const int resolved = getaddrinfo(config.host.c_str(), std::to_string(config.port).c_str(), &hints, &found);
        if (resolved != 0) throw std::invalid_argument(std::string("MQTT endpoint: ") + gai_strerror(resolved));
        addresses.reset(found);
    }

    bool wait(short events, Clock::time_point deadline) const {
        pollfd descriptors[]{{socket_fd.get(), events, 0}, {wake_read.get(), POLLIN, 0}};
        while (!stopping) {
            const auto left = std::chrono::ceil<std::chrono::milliseconds>(deadline - Clock::now()).count();
            if (left <= 0) return false;
            const auto timeout = static_cast<int>(std::min<long long>(left, std::numeric_limits<int>::max()));
            const int status = poll(descriptors, 2, timeout);
            if (status < 0 && errno == EINTR) continue;
            return status > 0 && !descriptors[1].revents && (descriptors[0].revents & events);
        }
        return false;
    }

    bool send_all(const std::uint8_t* bytes, std::size_t size, Clock::time_point deadline) {
        std::size_t sent = 0;
        while (sent < size) {
            if (sent && (stopping || Clock::now() >= deadline)) {
                socket_fd.reset();
                return false;
            }
            const auto count = send(socket_fd.get(), bytes + sent, size - sent, send_flags);
            if (count > 0) {
                sent += static_cast<std::size_t>(count);
                continue;
            }
            if (count < 0 && errno == EINTR && Clock::now() < deadline) continue;
            if (count < 0 && (errno == EAGAIN || errno == EWOULDBLOCK) && wait(POLLOUT, deadline)) continue;
            // After a partially written packet, appending DISCONNECT would corrupt the stream.
            if (sent || !stopping) socket_fd.reset();
            return false;
        }
        last_write = Clock::now();
        return true;
    }

    bool receive(std::uint8_t* bytes, std::size_t size, Clock::time_point deadline) {
        std::size_t received = 0;
        while (received < size && wait(POLLIN, deadline)) {
            const auto count = recv(socket_fd.get(), bytes + received, size - received, 0);
            if (count > 0) received += static_cast<std::size_t>(count);
            else if (count == 0 || (errno != EINTR && errno != EAGAIN && errno != EWOULDBLOCK)) break;
        }
        return received == size;
    }

    MqttClientConfig config;
    std::unique_ptr<addrinfo, decltype(&freeaddrinfo)> addresses;
    Fd socket_fd, wake_read, wake_write;
    Clock::time_point last_write{};
    std::atomic<bool> stopping{false};
};

MqttClient::MqttClient(MqttClientConfig config) : impl_(std::make_unique<Impl>(std::move(config))) {}
MqttClient::~MqttClient() = default;

bool MqttClient::connect() {
    auto& state = *impl_;
    if (state.stopping) return false;
    if (state.socket_fd.get() >= 0) return true;
    const auto deadline = Clock::now() + state.config.timeout;
    for (auto* address = state.addresses.get(); address && !state.stopping && Clock::now() < deadline;
         address = address->ai_next) {
        const int fd = tcp_socket(*address);
        if (fd < 0) continue;
        state.socket_fd.reset(fd);
        const int status = ::connect(fd, address->ai_addr, address->ai_addrlen);
        if (status == 0) break;
        if ((errno == EINPROGRESS || errno == EINTR) && state.wait(POLLOUT, deadline)) {
            int error = 0;
            socklen_t length = sizeof(error);
            if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &length) == 0 && error == 0) break;
        }
        state.socket_fd.reset();
    }
    if (state.socket_fd.get() < 0) return false;

    const auto seconds = state.config.keepalive_seconds;
    auto packet = header(0x10, 12 + state.config.client_id.size());
    packet.insert(packet.end(), {0, 4, 'M', 'Q', 'T', 'T', 4, 2,
                                 static_cast<std::uint8_t>(seconds >> 8), static_cast<std::uint8_t>(seconds)});
    append_string(packet, state.config.client_id);
    std::array<std::uint8_t, 4> response{};
    if (!state.stopping && state.send_all(packet.data(), packet.size(), deadline) &&
        state.receive(response.data(), response.size(), deadline) &&
        response == std::array<std::uint8_t, 4>{0x20, 2, 0, 0}) return true;
    state.socket_fd.reset();
    return false;
}

bool MqttClient::publish(std::string_view topic, std::string_view payload) {
    auto& state = *impl_;
    if (state.socket_fd.get() < 0 || topic.empty() || topic.size() > max_string ||
        topic.find_first_of("+#") != std::string_view::npos || topic.find('\0') != std::string_view::npos ||
        payload.size() > max_remaining - 2 - topic.size()) return false;
    auto packet = header(0x30, 2 + topic.size() + payload.size());
    packet.reserve(packet.size() + 2 + topic.size() + payload.size());
    append_string(packet, topic);
    packet.insert(packet.end(), payload.begin(), payload.end());
    return state.send_all(packet.data(), packet.size(), Clock::now() + state.config.timeout);
}

bool MqttClient::service() {
    auto& state = *impl_;
    if (state.socket_fd.get() < 0 || state.stopping) return false;
    pollfd descriptor{state.socket_fd.get(), POLLIN, 0};
    // QoS 0 and clean sessions have no unsolicited inbound packets.
    if (poll(&descriptor, 1, 0) > 0) {
        state.socket_fd.reset();
        return false;
    }
    const auto ping_after = std::chrono::seconds(state.config.keepalive_seconds) - std::chrono::milliseconds(100);
    if (Clock::now() - state.last_write < ping_after) return true;
    const std::array<std::uint8_t, 2> ping{0xc0, 0};
    std::array<std::uint8_t, 2> response{};
    const auto deadline = Clock::now() + state.config.timeout;
    if (state.send_all(ping.data(), ping.size(), deadline) &&
        state.receive(response.data(), response.size(), deadline) &&
        response == std::array<std::uint8_t, 2>{0xd0, 0}) return true;
    if (!state.stopping) state.socket_fd.reset();
    return false;
}

void MqttClient::disconnect() {
    auto& state = *impl_;
    if (state.socket_fd.get() < 0) return;
    const std::array<std::uint8_t, 2> packet{0xe0, 0};
    state.send_all(packet.data(), packet.size(), Clock::now() + state.config.timeout);
    state.socket_fd.reset();
}

void MqttClient::stop() {
    auto& state = *impl_;
    if (state.stopping.exchange(true)) return;
    const std::uint8_t wake = 1;
    while (write(state.wake_write.get(), &wake, 1) < 0 && errno == EINTR) {}
}

}  // namespace ev
