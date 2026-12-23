#include "gateway/event_engine.hpp"

#include <cstdlib>
#include <iostream>
#include <vector>

#define CHECK(expr)                                                                    \
    do {                                                                               \
        if (!(expr)) {                                                                 \
            std::cerr << "CHECK failed at " << __FILE__ << ":" << __LINE__ << ": "     \
                      << #expr << "\n";                                                \
            std::exit(1);                                                              \
        }                                                                              \
    } while (0)

namespace {

ev::TrackedObject make_track(std::uint64_t id, int cls, float cx, float y2, float score = 0.9f) {
    ev::TrackedObject t;
    t.track_id = id;
    t.class_id = cls;
    t.score = score;
    t.x1 = cx - 20.0f;
    t.x2 = cx + 20.0f;
    t.y1 = y2 - 80.0f;
    t.y2 = y2;
    t.age = 5;
    t.hits = 5;
    return t;
}

void test_geometry() {
    const std::vector<ev::Point2f> rect{{100, 100}, {300, 100}, {300, 300}, {100, 300}};
    CHECK(ev::point_in_polygon({200, 200}, rect));
    CHECK(!ev::point_in_polygon({50, 200}, rect));
    CHECK(!ev::point_in_polygon({200, 350}, rect));
    CHECK(!ev::point_in_polygon({200, 200}, {{0, 0}, {10, 10}}));  // degenerate

    CHECK(ev::segments_intersect({0, 5}, {10, 5}, {5, 0}, {5, 10}));
    CHECK(!ev::segments_intersect({0, 5}, {10, 5}, {20, 0}, {20, 10}));
}

void test_intrusion_and_debounce() {
    ev::EventRule rule;
    rule.id = "zone_a";
    rule.type = ev::EventRuleType::Intrusion;
    rule.classes = {0};  // person only
    rule.polygon = {{100, 100}, {400, 100}, {400, 400}, {100, 400}};
    rule.debounce_s = 5.0;

    ev::EventEngine engine({rule});

    // Outside
    auto e = engine.update(1, 1'000'000, {make_track(1, 0, 50, 200)});
    CHECK(e.empty());

    // Wrong class inside -> ignored
    e = engine.update(2, 1'100'000, {make_track(2, 2, 200, 200)});
    CHECK(e.empty());

    // Person enters -> fires once
    e = engine.update(3, 2'000'000, {make_track(1, 0, 200, 200)});
    CHECK(e.size() == 1);
    CHECK(e[0].rule_id == "zone_a");
    CHECK(e[0].type == ev::EventRuleType::Intrusion);
    CHECK(e[0].track_id == 1);

    // Stays inside -> does not re-fire
    e = engine.update(4, 3'000'000, {make_track(1, 0, 220, 220)});
    CHECK(e.empty());

    // Leaves and re-enters within debounce window -> suppressed
    e = engine.update(5, 4'000'000, {make_track(1, 0, 50, 200)});
    CHECK(e.empty());
    e = engine.update(6, 5'000'000, {make_track(1, 0, 200, 200)});
    CHECK(e.empty());

    // Leaves and re-enters after debounce window -> fires again
    e = engine.update(7, 7'500'000, {make_track(1, 0, 50, 200)});
    CHECK(e.empty());
    e = engine.update(8, 8'000'000, {make_track(1, 0, 200, 200)});
    CHECK(e.size() == 1);

    // Removal cleans state
    CHECK(engine.active_state_count() > 0);
    engine.update(9, 9'000'000, {}, {make_track(1, 0, 200, 200), make_track(2, 2, 200, 200)});
    CHECK(engine.active_state_count() == 0);
}

void test_loitering() {
    ev::EventRule rule;
    rule.id = "loiter_1";
    rule.type = ev::EventRuleType::Loitering;
    rule.classes = {0};
    rule.polygon = {{100, 100}, {300, 100}, {300, 300}, {100, 300}};
    rule.dwell_s = 3.0;
    rule.debounce_s = 10.0;

    ev::EventEngine engine({rule});
    CHECK(engine.update(1, 0, {make_track(7, 0, 200, 200)}).empty());
    CHECK(engine.update(2, 2'900'000, {make_track(7, 0, 205, 205)}).empty());

    auto e = engine.update(3, 3'100'000, {make_track(7, 0, 210, 210)});
    CHECK(e.size() == 1);
    CHECK(e[0].type == ev::EventRuleType::Loitering);
    CHECK(e[0].dwell_s >= 3.0);

    // Debounced while staying
    CHECK(engine.update(4, 5'000'000, {make_track(7, 0, 210, 210)}).empty());
    // Leaves -> resets dwell timer
    CHECK(engine.update(5, 6'000'000, {make_track(7, 0, 50, 50)}).empty());
    CHECK(engine.update(6, 13'500'000, {make_track(7, 0, 200, 200)}).empty());
    // Reaches dwell again after debounce
    e = engine.update(7, 16'600'000, {make_track(7, 0, 200, 200)});
    CHECK(e.size() == 1);
}

void test_line_crossing() {
    ev::EventRule rule;
    rule.id = "gate_line";
    rule.type = ev::EventRuleType::LineCrossing;
    rule.line_a = {500, 100};
    rule.line_b = {500, 600};
    rule.direction = ev::LineDirection::Negative;  // (0, +500) x (+dx, dy) = -500*dx < 0 -> moving right (+dx)
    rule.debounce_s = 2.0;

    ev::EventEngine engine({rule});
    // Left -> right crosses line (Negative cross product)
    CHECK(engine.update(1, 1'000'000, {make_track(10, 0, 480, 300)}).empty());
    auto e = engine.update(2, 1'100'000, {make_track(10, 0, 520, 300)});
    CHECK(e.size() == 1);
    CHECK(e[0].crossing_count == 1);
    CHECK(engine.line_count("gate_line") == 1);

    // Right -> left ignored due to direction filter
    CHECK(engine.update(3, 5'000'000, {make_track(10, 0, 480, 300)}).empty());
    CHECK(engine.line_count("gate_line") == 1);

    // Passing outside segment endpoints does not trigger
    CHECK(engine.update(4, 6'000'000, {make_track(11, 2, 480, 750)}).empty());
    CHECK(engine.update(5, 6'100'000, {make_track(11, 2, 520, 750)}).empty());
    CHECK(engine.line_count("gate_line") == 1);

    // Another valid crossing increments count
    CHECK(engine.update(6, 7'000'000, {make_track(12, 2, 480, 400)}).empty());
    e = engine.update(7, 7'100'000, {make_track(12, 2, 520, 400)});
    CHECK(e.size() == 1);
    CHECK(e[0].crossing_count == 2);
}

}  // namespace

int main() {
    test_geometry();
    test_intrusion_and_debounce();
    test_loitering();
    test_line_crossing();
    std::cout << "test_event_engine: PASS\n";
    return 0;
}
