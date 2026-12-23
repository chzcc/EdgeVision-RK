#include "gateway/event_engine.hpp"

#include <algorithm>
#include <cmath>
#include <utility>

namespace ev {
namespace {

constexpr double kEps = 1e-6;

Point2f foot_point(const TrackedObject& obj) noexcept {
    return {(obj.x1 + obj.x2) * 0.5f, obj.y2};
}

double cross(Point2f a, Point2f b, Point2f c) noexcept {
    return static_cast<double>(b.x - a.x) * static_cast<double>(c.y - a.y) -
           static_cast<double>(b.y - a.y) * static_cast<double>(c.x - a.x);
}

bool on_segment(Point2f a, Point2f b, Point2f p) noexcept {
    return p.x >= std::min(a.x, b.x) - kEps && p.x <= std::max(a.x, b.x) + kEps &&
           p.y >= std::min(a.y, b.y) - kEps && p.y <= std::max(a.y, b.y) + kEps;
}

}  // namespace

const char* event_rule_type_name(EventRuleType type) noexcept {
    switch (type) {
    case EventRuleType::Intrusion: return "intrusion";
    case EventRuleType::Loitering: return "loitering";
    case EventRuleType::LineCrossing: return "line_crossing";
    }
    return "unknown";
}

bool point_in_polygon(Point2f pt, const std::vector<Point2f>& polygon) noexcept {
    if (polygon.size() < 3) return false;
    bool inside = false;
    const std::size_t n = polygon.size();
    for (std::size_t i = 0, j = n - 1; i < n; j = i++) {
        const Point2f a = polygon[i];
        const Point2f b = polygon[j];
        const bool straddles = ((a.y > pt.y) != (b.y > pt.y));
        if (straddles) {
            const double x_int = static_cast<double>(b.x - a.x) * (pt.y - a.y) /
                                 static_cast<double>(b.y - a.y) + a.x;
            if (pt.x < x_int) inside = !inside;
        }
    }
    return inside;
}

bool segments_intersect(Point2f p1, Point2f p2, Point2f q1, Point2f q2) noexcept {
    const double d1 = cross(q1, q2, p1);
    const double d2 = cross(q1, q2, p2);
    const double d3 = cross(p1, p2, q1);
    const double d4 = cross(p1, p2, q2);

    if (((d1 > kEps && d2 < -kEps) || (d1 < -kEps && d2 > kEps)) &&
        ((d3 > kEps && d4 < -kEps) || (d3 < -kEps && d4 > kEps))) {
        return true;
    }
    if (std::fabs(d1) <= kEps && on_segment(q1, q2, p1)) return true;
    if (std::fabs(d2) <= kEps && on_segment(q1, q2, p2)) return true;
    if (std::fabs(d3) <= kEps && on_segment(p1, p2, q1)) return true;
    if (std::fabs(d4) <= kEps && on_segment(p1, p2, q2)) return true;
    return false;
}

EventEngine::EventEngine(std::vector<EventRule> rules) : rules_(std::move(rules)) {
    for (const auto& rule : rules_) {
        if (rule.type == EventRuleType::LineCrossing) {
            line_counts_[rule.id] = 0;
        }
    }
}

bool EventEngine::matches_class(const EventRule& rule, int class_id) const noexcept {
    if (rule.classes.empty()) return true;
    return std::find(rule.classes.begin(), rule.classes.end(), class_id) != rule.classes.end();
}

bool EventEngine::can_fire(const EventRule& rule, const TrackRuleState& state,
                           std::int64_t timestamp_us) const noexcept {
    if (!state.has_fired) return true;
    if (rule.debounce_s <= 0.0) return true;
    const auto debounce_us = static_cast<std::int64_t>(rule.debounce_s * 1e6);
    return (timestamp_us - state.last_fire_ts_us) >= debounce_us;
}

GatewayEvent EventEngine::make_event(const EventRule& rule, const TrackedObject& track,
                                     std::uint64_t frame_id, std::int64_t timestamp_us,
                                     std::uint64_t crossing_count, double dwell_s) {
    GatewayEvent ev;
    ev.event_id = next_event_id_++;
    ev.rule_id = rule.id;
    ev.type = rule.type;
    ev.track_id = track.track_id;
    ev.class_id = track.class_id;
    ev.score = track.score;
    ev.x1 = track.x1;
    ev.y1 = track.y1;
    ev.x2 = track.x2;
    ev.y2 = track.y2;
    ev.frame_id = frame_id;
    ev.timestamp_us = timestamp_us;
    ev.crossing_count = crossing_count;
    ev.dwell_s = dwell_s;
    return ev;
}

std::vector<GatewayEvent> EventEngine::update(std::uint64_t frame_id, std::int64_t timestamp_us,
                                              const std::vector<TrackedObject>& active,
                                              const std::vector<TrackedObject>& removed) {
    std::vector<GatewayEvent> emitted;
    for (const auto& track : active) {
        const Point2f pt = foot_point(track);
        for (std::size_t r = 0; r < rules_.size(); ++r) {
            const auto& rule = rules_[r];
            if (!matches_class(rule, track.class_id)) continue;
            auto& state = track_rule_states_[{track.track_id, r}];

            if (rule.type == EventRuleType::Intrusion) {
                const bool inside = point_in_polygon(pt, rule.polygon);
                if (inside && !state.in_zone && can_fire(rule, state, timestamp_us)) {
                    state.has_fired = true;
                    state.last_fire_ts_us = timestamp_us;
                    emitted.push_back(make_event(rule, track, frame_id, timestamp_us, 0, 0.0));
                }
                state.in_zone = inside;
            } else if (rule.type == EventRuleType::Loitering) {
                const bool inside = point_in_polygon(pt, rule.polygon);
                if (inside) {
                    if (!state.in_zone) {
                        state.in_zone = true;
                        state.enter_ts_us = timestamp_us;
                    }
                    const double dwell = static_cast<double>(timestamp_us - state.enter_ts_us) / 1e6;
                    if (dwell >= rule.dwell_s && can_fire(rule, state, timestamp_us)) {
                        state.has_fired = true;
                        state.last_fire_ts_us = timestamp_us;
                        emitted.push_back(make_event(rule, track, frame_id, timestamp_us, 0, dwell));
                    }
                } else {
                    state.in_zone = false;
                    state.enter_ts_us = 0;
                }
            } else if (rule.type == EventRuleType::LineCrossing) {
                if (state.has_prev) {
                    const double prev_side = cross(rule.line_a, rule.line_b, state.prev_pt);
                    const double cur_side = cross(rule.line_a, rule.line_b, pt);
                    const bool crossed_pos = (prev_side <= 0.0 && cur_side > 0.0);
                    const bool crossed_neg = (prev_side >= 0.0 && cur_side < 0.0);
                    const bool dir_ok =
                        (rule.direction == LineDirection::Both && (crossed_pos || crossed_neg)) ||
                        (rule.direction == LineDirection::Positive && crossed_pos) ||
                        (rule.direction == LineDirection::Negative && crossed_neg);
                    if (dir_ok && segments_intersect(state.prev_pt, pt, rule.line_a, rule.line_b) &&
                        can_fire(rule, state, timestamp_us)) {
                        state.has_fired = true;
                        state.last_fire_ts_us = timestamp_us;
                        const std::uint64_t count = ++line_counts_[rule.id];
                        emitted.push_back(make_event(rule, track, frame_id, timestamp_us, count, 0.0));
                    }
                }
            }

            state.prev_pt = pt;
            state.has_prev = true;
        }
    }

    for (const auto& track : removed) {
        for (std::size_t r = 0; r < rules_.size(); ++r) {
            track_rule_states_.erase({track.track_id, r});
        }
    }
    return emitted;
}

std::uint64_t EventEngine::line_count(const std::string& rule_id) const {
    const auto it = line_counts_.find(rule_id);
    return it == line_counts_.end() ? 0 : it->second;
}

}  // namespace ev
