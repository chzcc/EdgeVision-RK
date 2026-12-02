#pragma once

#include "codec/h264_packet.hpp"
#include "common/frame_buffer.hpp"

#include <memory>

namespace ev {

struct MppEncoderConfig {
    int width;
    int height;
    int hor_stride;
    int ver_stride;
    int fps = 15;
    int bitrate = 5'000'000;
};

// One synchronous H.264 access unit per submitted NV12 frame.
class MppEncoder {
public:
    MppEncoder();
    ~MppEncoder();
    MppEncoder(const MppEncoder&) = delete;
    MppEncoder& operator=(const MppEncoder&) = delete;

    bool open(const MppEncoderConfig& config);
    const std::vector<std::uint8_t>& headers() const;
    bool encode(const FrameBuffer& input, H264Packet& output);

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
