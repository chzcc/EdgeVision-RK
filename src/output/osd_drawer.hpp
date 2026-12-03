#pragma once

#include "common/frame_buffer.hpp"
#include "inference/detection.hpp"
#include "tracking/byte_tracker.hpp"

#include <initializer_list>

#include <vector>

namespace ev {

class OsdDrawer {
public:
    // The caller must have exclusive pixel access until the CPU write completes.
    bool draw(const FrameBuffer& frame, const std::vector<Detection>& detections) const;
    bool draw(const FrameBuffer& frame, std::initializer_list<Detection> detections) const {
        return draw(frame, std::vector<Detection>(detections));
    }
    bool draw(const FrameBuffer& frame, const std::vector<TrackedObject>& tracks, int channel_id = -1) const;
};

}  // namespace ev
