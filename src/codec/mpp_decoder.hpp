#pragma once

#include "codec/h264_packet.hpp"
#include "common/frame_buffer.hpp"

#include <memory>

namespace ev {

struct MppDecoderOptions {
    bool immediate_out = false;
    int buffer_limit = 24;
};

class MppDecoder {
public:
    enum class ReceiveResult { Frame, Empty, Discarded, Error };

    MppDecoder();
    ~MppDecoder();
    MppDecoder(const MppDecoder&) = delete;
    MppDecoder& operator=(const MppDecoder&) = delete;

    // One ingest thread owns the decoder. Outstanding NV12 leases can
    // outlive a decoder reset and may be released on other threads.
    bool open();
    bool open(const MppDecoderOptions& options);
    bool submit(const H264Packet& packet);
    ReceiveResult receive(std::shared_ptr<const FrameBuffer>& frame, bool wait = true);

private:
    struct Impl;
    std::shared_ptr<Impl> impl_;
    std::uint64_t next_frame_id_ = 0;
};

}  // namespace ev
