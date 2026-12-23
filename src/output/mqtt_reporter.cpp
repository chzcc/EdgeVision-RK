#include "output/mqtt_reporter.hpp"

#include "inference/coco_names.hpp"

#include <fcntl.h>
#include <poll.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cmath>
#include <deque>
#include <locale>
#include <map>
#include <mutex>
#include <sstream>
#include <stdexcept>
#include <system_error>
#include <thread>
#include <utility>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
using namespace std::chrono_literals;

class WakePipe {
public:
    WakePipe() {
        if (pipe(fds_) != 0) throw std::system_error(errno, std::generic_category(), "MQTT reporter wake pipe");
        for (int fd : fds_) {
            if (fcntl(fd, F_SETFD, FD_CLOEXEC) == 0 && fcntl(fd, F_SETFL, O_NONBLOCK) == 0) continue;
            const int error = errno;
            close(fds_[0]);
            close(fds_[1]);
            throw std::system_error(error, std::generic_category(), "Configure MQTT reporter wake pipe");
        }
    }

    ~WakePipe() {
        close(fds_[0]);
        close(fds_[1]);
    }

    WakePipe(const WakePipe&) = delete;
    WakePipe& operator=(const WakePipe&) = delete;

    void notify() const {
        const char byte = 1;
        while (write(fds_[1], &byte, sizeof(byte)) < 0 && errno == EINTR) {}
        // A full pipe is already readable.
    }

    bool wait(Clock::time_point deadline) const {
        pollfd descriptor{fds_[0], POLLIN, 0};
        for (;;) {
            const auto remaining = std::chrono::ceil<std::chrono::milliseconds>(deadline - Clock::now());
            if (remaining <= 0ms) return false;
            const int status = poll(&descriptor, 1, static_cast<int>(remaining.count()));
            if (status < 0 && errno == EINTR) continue;
            if (status <= 0 || !(descriptor.revents & POLLIN)) return false;

            char pending[64];
            if (read(fds_[0], pending, sizeof(pending)) < 0 && errno == EINTR) continue;
            return true;
        }
    }

private:
    int fds_[2];
};

struct Alert {
    const char* event = "";
    int channel = 0;
    std::uint64_t frame = 0;
    std::int64_t timestamp = 0;
    TrackedObject track{};
    std::string raw_payload;
};

void json_string(std::ostream& out, std::string_view value) {
    constexpr char hex[] = "0123456789abcdef";
    out << '"';
    for (unsigned char byte : value) {
        if (byte == '"' || byte == '\\') out << '\\' << static_cast<char>(byte);
        else if (byte < 0x20) out << "\\u00" << hex[byte >> 4] << hex[byte & 0xf];
        else out << static_cast<char>(byte);
    }
    out << '"';
}

std::string json(const Alert& alert, const std::vector<std::string>& names) {
    const auto& object = alert.track;
    const auto id = static_cast<std::size_t>(object.class_id);
    const auto finite = [](float value) { return std::isfinite(value) ? value : 0.0f; };
    std::ostringstream out;
    out.imbue(std::locale::classic());
    out << "{\"schema\":\"ev.alert.v1\",\"event\":";
    json_string(out, alert.event);
    out << ",\"channel_id\":" << alert.channel << ",\"frame_id\":" << alert.frame
        << ",\"timestamp_us\":" << alert.timestamp << ",\"track_id\":" << object.track_id
        << ",\"class_id\":" << object.class_id << ",\"class_name\":";
    const auto fallback = id < coco_names.size() ? coco_names[id] : "class";
    json_string(out, id < names.size() && !names[id].empty() ? std::string_view(names[id]) : fallback);
    out << ",\"score\":" << finite(object.score) << ",\"bbox\":[" << finite(object.x1) << ','
        << finite(object.y1) << ',' << finite(object.x2) << ',' << finite(object.y2) << "]}";
    return out.str();
}

}  // namespace

struct MqttReporter::Impl {
    explicit Impl(MqttReporterConfig settings) : config(std::move(settings)), client(config.connection) {
        if (!config.capacity || config.cooldown.count() < 0 || config.topic.empty() ||
            config.topic.size() > 65535 || config.topic.find_first_of("+#") != std::string::npos ||
            config.topic.find('\0') != std::string::npos) throw std::invalid_argument("Invalid MQTT reporter configuration");
        worker = std::thread(&Impl::run, this);
    }

    void enqueue(Alert alert) {
        queue.push_back(std::move(alert));
        if (queue.size() > config.capacity) {
            queue.pop_front();
            ++drops;
        }
    }

    void run() {
        configure_current_thread(ThreadRole::Mqtt, config.scheduling);
        bool connected_before = false;
        auto backoff = 500ms;
        while (!stopping) {
            if (!connected) {
                if (client.connect()) {
                    if (connected_before) ++reconnects;
                    connected_before = true;
                    connected = true;
                    backoff = 500ms;
                } else {
                    const auto retry_at = Clock::now() + backoff;
                    // Queue notifications must not shorten a reconnect backoff.
                    while (!stopping && changed.wait(retry_at)) {}
                    backoff = std::min(backoff * 2, 5000ms);
                    continue;
                }
            }
            if (!client.service()) {
                if (stopping) break;
                connected = false;
                continue;
            }
            std::unique_lock<std::mutex> lock(mutex);
            if (stopping) break;
            if (queue.empty()) {
                lock.unlock();
                changed.wait(Clock::now() + 50ms);
                continue;
            }
            auto alert = std::move(queue.front());
            queue.pop_front();
            lock.unlock();
            const std::string payload = alert.raw_payload.empty() ? json(alert, config.class_names) : alert.raw_payload;
            if (client.publish(config.topic, payload)) ++sent;
            else {
                ++drops;
                if (!stopping) connected = false;
            }
        }

        // stop() has interrupted blocking socket I/O and ended production.
        // Flush immediately writable events, accounting for any that cannot be sent.
        for (const auto& alert : queue) {
            const std::string payload = alert.raw_payload.empty() ? json(alert, config.class_names) : alert.raw_payload;
            if (connected && client.publish(config.topic, payload)) ++sent;
            else {
                connected = false;
                ++drops;
            }
        }
        queue.clear();
        client.disconnect();
        connected = false;
    }

    const MqttReporterConfig config;
    MqttClient client;
    std::mutex mutex;
    std::mutex lifecycle;
    WakePipe changed;
    std::deque<Alert> queue;
    std::map<std::pair<int, std::uint64_t>, Clock::time_point> last_report;
    std::atomic<bool> stopping{false}, connected{false};
    std::atomic<std::uint64_t> sent{0}, drops{0}, reconnects{0};
    std::thread worker;
};

MqttReporter::MqttReporter(MqttReporterConfig config) : impl_(std::make_unique<Impl>(std::move(config))) {}
MqttReporter::~MqttReporter() { stop(); }

void MqttReporter::report(int channel_id, std::uint64_t frame_id, std::int64_t timestamp_us,
                          const std::vector<TrackedObject>& active, const std::vector<TrackedObject>& removed) {
    auto& state = *impl_;
    const auto now = Clock::now();
    std::lock_guard<std::mutex> lock(state.mutex);
    if (state.stopping) return;
    const bool was_empty = state.queue.empty();
    for (const auto& track : active) {
        const auto [it, inserted] = state.last_report.try_emplace({channel_id, track.track_id}, now);
        if (inserted || now - it->second >= state.config.cooldown) {
            state.enqueue({inserted ? "track_new" : "track_active", channel_id, frame_id, timestamp_us, track, {}});
            it->second = now;
        }
    }
    for (const auto& track : removed) {
        if (state.last_report.erase({channel_id, track.track_id})) {
            state.enqueue({"track_lost", channel_id, frame_id, timestamp_us, track, {}});
        }
    }
    if (was_empty && !state.queue.empty()) state.changed.notify();
}

void MqttReporter::publish_raw(std::string payload) {
    auto& state = *impl_;
    std::lock_guard<std::mutex> lock(state.mutex);
    if (state.stopping) return;
    const bool was_empty = state.queue.empty();
    Alert alert;
    alert.raw_payload = std::move(payload);
    state.enqueue(std::move(alert));
    if (was_empty && !state.queue.empty()) state.changed.notify();
}

MqttReporterStats MqttReporter::stats() const {
    const auto& state = *impl_;
    return {state.connected, state.sent, state.drops, state.reconnects};
}

void MqttReporter::stop() {
    auto& state = *impl_;
    std::lock_guard<std::mutex> lifecycle(state.lifecycle);
    {
        std::lock_guard<std::mutex> lock(state.mutex);
        state.stopping = true;
    }
    state.client.stop();
    state.changed.notify();
    if (state.worker.joinable()) state.worker.join();
}

}  // namespace ev
