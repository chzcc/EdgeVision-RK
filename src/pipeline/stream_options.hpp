#pragma once

#include "common/thread_scheduling.hpp"
#include "output/mqtt_reporter.hpp"
#include "tracking/byte_tracker.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace ev {

struct ChannelOptions {
    int id;
    std::string source;
    std::string output;
};

struct StreamOptions {
    std::vector<ChannelOptions> channels;
    std::string model;
    int workers = 3;
    int bitrate = 5'000'000;
    std::uint64_t frames = 0;
    bool multi = false;
    bool tracking = false;
    ByteTrackConfig tracker;
    MqttReporterConfig mqtt;
    ThreadScheduling scheduling;
};

StreamOptions parse_stream_options(int argc, const char* const* argv);

}  // namespace ev
