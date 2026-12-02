#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

struct H264Packet {
    std::vector<std::uint8_t> annex_b;
    std::int64_t timestamp_us = 0;
    std::uint64_t frame_id = 0;
    bool keyframe = false;
};

struct H264NalTypes {
    bool idr = false;
    bool sps = false;
    bool pps = false;
};

inline H264NalTypes h264_nal_types(const std::uint8_t* data, std::size_t size) {
    H264NalTypes result;
    if (size < 4) {
        return result;
    }
    for (std::size_t i = 0; i < size - 3; ++i) {
        if (data[i] == 0 && data[i + 1] == 0 && data[i + 2] == 1) {
            const auto type = data[i + 3] & 0x1f;
            result.idr |= type == 5;
            result.sps |= type == 7;
            result.pps |= type == 8;
            i += 3;
        }
    }
    return result;
}

}  // namespace ev
