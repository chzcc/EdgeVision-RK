#pragma once

#include "codec/h264_packet.hpp"

#include <memory>
#include <string>

namespace ev {

class RtspSource {
public:
    explicit RtspSource(std::string url);
    ~RtspSource();
    RtspSource(const RtspSource&) = delete;
    RtspSource& operator=(const RtspSource&) = delete;

    // Runs on the ingest thread. Reconnects and waits for an independently decodable IDR.
    bool read(H264Packet& packet);
    void stop();
    std::uint64_t generation() const;
    std::uint64_t discarded() const;
    int fps() const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
