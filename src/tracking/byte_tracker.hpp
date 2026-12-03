#pragma once

#include "inference/detection.hpp"

#include <cstdint>
#include <vector>

namespace ev {

struct TrackedObject {
    std::uint64_t track_id = 0;
    int class_id = -1;
    float score = 0;
    float x1 = 0, y1 = 0, x2 = 0, y2 = 0;
    std::uint32_t age = 0;
    std::uint32_t hits = 0;
};

struct ByteTrackConfig {
    float track_high_thresh = 0.50f;
    float track_low_thresh = 0.10f;
    float new_track_thresh = 0.60f;
    float match_thresh = 0.80f;      // Maximum 1 - IoU cost.
    float low_match_thresh = 0.50f;  // Minimum IoU.
    int track_buffer = 30;
    int min_hits = 2;
};

class ByteTracker {
public:
    explicit ByteTracker(ByteTrackConfig config = {});
    ~ByteTracker();
    ByteTracker(const ByteTracker&) = delete;
    ByteTracker& operator=(const ByteTracker&) = delete;

    // Only confirmed tracks observed in this frame are returned.
    std::vector<TrackedObject> update(const std::vector<Detection>& detections);
    // Confirmed tracks that expired during the most recent update.
    const std::vector<TrackedObject>& removed() const { return removed_; }

private:
    struct Track;
    ByteTrackConfig config_;
    std::vector<Track> tracks_;
    std::vector<TrackedObject> removed_;
    std::uint64_t frame_ = 0;
    std::uint64_t next_id_ = 1;
};

}  // namespace ev
