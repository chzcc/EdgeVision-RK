#pragma once

#include "codec/h264_packet.hpp"

#include <memory>
#include <string>

namespace ev {

struct RtspPublisherConfig {
    std::string url;
    int width;
    int height;
    int fps = 15;
    int bitrate = 5'000'000;
};

class RtspPublisher {
public:
    RtspPublisher();
    ~RtspPublisher();
    RtspPublisher(const RtspPublisher&) = delete;
    RtspPublisher& operator=(const RtspPublisher&) = delete;

    // Connections and reconnections begin when publish() receives an IDR.
    bool open(const RtspPublisherConfig& config, const std::vector<std::uint8_t>& headers);
    bool publish(const H264Packet& packet);

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
