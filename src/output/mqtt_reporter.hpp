#pragma once

#include "common/thread_scheduling.hpp"

#include "output/mqtt_client.hpp"
#include "tracking/byte_tracker.hpp"

#include <cstddef>
#include <memory>
#include <vector>

namespace ev {

struct MqttReporterConfig {
    MqttClientConfig connection;
    std::string topic = "edgevision/alerts";
    std::chrono::milliseconds cooldown{5000};
    std::size_t capacity = 256;
    std::vector<std::string> class_names;  // Empty entries use the COCO default.
    ThreadScheduling scheduling;
};

struct MqttReporterStats {
    bool connected = false;
    std::uint64_t sent = 0;
    std::uint64_t drops = 0;
    std::uint64_t reconnects = 0;
};

class MqttReporter {
public:
    explicit MqttReporter(MqttReporterConfig config);
    ~MqttReporter();
    MqttReporter(const MqttReporter&) = delete;
    MqttReporter& operator=(const MqttReporter&) = delete;

    // Copies event data without waiting for socket I/O. A track_lost event is
    // generated only when ByteTracker expires a previously confirmed track.
    void report(int channel_id, std::uint64_t frame_id, std::int64_t timestamp_us,
                const std::vector<TrackedObject>& active, const std::vector<TrackedObject>& removed);
    // Enqueues a pre-formatted JSON payload without blocking on socket I/O.
    void publish_raw(std::string payload);
    MqttReporterStats stats() const;
    void stop();

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
