#pragma once

#include "tracking/byte_tracker.hpp"

#include <cstdint>
#include <map>
#include <string>
#include <utility>
#include <vector>

namespace ev {

enum class EventRuleType {
    Intrusion,
    Loitering,
    LineCrossing,
};

enum class LineDirection {
    Both,
    Positive,
    Negative,
};

struct Point2f {
    float x = 0.0f;
    float y = 0.0f;
};

struct EventRule {
    std::string id;
    EventRuleType type = EventRuleType::Intrusion;
    std::vector<int> classes;        // Empty matches all classes.
    std::vector<Point2f> polygon;    // Used by Intrusion / Loitering (>= 3 points).
    double dwell_s = 3.0;            // Used by Loitering.
    Point2f line_a{};                // Used by LineCrossing.
    Point2f line_b{};                // Used by LineCrossing.
    LineDirection direction = LineDirection::Both;
    double debounce_s = 10.0;        // Minimum seconds between repeat alerts for same (track_id, rule_id).
};

struct GatewayEvent {
    std::uint64_t event_id = 0;
    std::string rule_id;
    EventRuleType type = EventRuleType::Intrusion;
    std::uint64_t track_id = 0;
    int class_id = -1;
    float score = 0.0f;
    float x1 = 0.0f;
    float y1 = 0.0f;
    float x2 = 0.0f;
    float y2 = 0.0f;
    std::uint64_t frame_id = 0;
    std::int64_t timestamp_us = 0;
    std::uint64_t crossing_count = 0;
    double dwell_s = 0.0;
};

const char* event_rule_type_name(EventRuleType type) noexcept;
bool point_in_polygon(Point2f pt, const std::vector<Point2f>& polygon) noexcept;
bool segments_intersect(Point2f p1, Point2f p2, Point2f q1, Point2f q2) noexcept;

class EventEngine {
public:
    explicit EventEngine(std::vector<EventRule> rules = {});

    std::vector<GatewayEvent> update(std::uint64_t frame_id, std::int64_t timestamp_us,
                                     const std::vector<TrackedObject>& active,
                                     const std::vector<TrackedObject>& removed = {});

    const std::vector<EventRule>& rules() const noexcept { return rules_; }
    std::uint64_t line_count(const std::string& rule_id) const;
    std::size_t active_state_count() const noexcept { return track_rule_states_.size(); }

private:
    struct TrackRuleState {
        bool has_prev = false;
        Point2f prev_pt{};
        bool in_zone = false;
        std::int64_t enter_ts_us = 0;
        bool has_fired = false;
        std::int64_t last_fire_ts_us = 0;
    };

    bool matches_class(const EventRule& rule, int class_id) const noexcept;
    bool can_fire(const EventRule& rule, const TrackRuleState& state, std::int64_t timestamp_us) const noexcept;
    GatewayEvent make_event(const EventRule& rule, const TrackedObject& track,
                            std::uint64_t frame_id, std::int64_t timestamp_us,
                            std::uint64_t crossing_count, double dwell_s);

    std::vector<EventRule> rules_;
    std::uint64_t next_event_id_ = 1;
    std::map<std::pair<std::uint64_t, std::size_t>, TrackRuleState> track_rule_states_;
    std::map<std::string, std::uint64_t> line_counts_;
};

}  // namespace ev
