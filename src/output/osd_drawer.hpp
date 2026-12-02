#pragma once

#include "common/frame_buffer.hpp"
#include "inference/detection.hpp"

#include <vector>

namespace ev {

class OsdDrawer {
public:
    // The caller must have exclusive pixel access until the CPU write completes.
    bool draw(const FrameBuffer& frame, const std::vector<Detection>& detections) const;
};

}  // namespace ev
