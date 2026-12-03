#include "tracking/byte_tracker.hpp"

#include <cstdlib>
#include <iostream>
#include <stdexcept>

namespace {

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

ev::Detection detection(float x, float score = 0.9f, int cls = 0) {
    return {x, 10, x + 40, 90, score, cls};
}

void steady_and_low() {
    ev::ByteTracker tracker;
    const auto first = tracker.update({detection(40)});
    check(first.size() == 1, "The first frame should confirm its high-score track");
    const auto id = first.front().track_id;
    for (int frame = 1; frame <= 16; ++frame) {
        const auto tracks = tracker.update({detection(40 + frame * 3, frame == 6 ? 0.2f : 0.9f)});
        check(tracks.size() == 1 && tracks[0].track_id == id, "Steady motion or low score changed ID");
        check(tracks[0].hits == static_cast<unsigned>(frame + 1) && tracks[0].age == tracks[0].hits,
              "Unexpected age or hit count");
    }
    check(tracker.update({detection(91), detection(300, 0.3f)}).size() == 1, "Low scores must not spawn tracks");
}

void crossing(float separation) {
    ev::ByteTracker tracker;
    const auto first = tracker.update({detection(0), detection(separation)});
    check(first.size() == 2, "Two initial tracks expected");
    for (int i = 1; i <= 13; ++i) {
        const float a = i * 9;
        const float b = separation - i * 9;
        // Alternate detection order while the two same-class boxes cross.
        const auto active = i % 2 ? tracker.update({detection(b), detection(a)})
                                  : tracker.update({detection(a), detection(b)});
        check(active.size() == 2, "Crossing lost a track");
        check(active[0].track_id == first[0].track_id && active[0].x1 == a &&
              active[1].track_id == first[1].track_id && active[1].x1 == b, "Crossing swapped track IDs");
    }
}

void global_assignment() {
    ev::ByteTracker tracker;
    const auto first = tracker.update({detection(20), detection(0)});
    check(first.size() == 2, "Two assignment candidates expected");
    // Track at x=20 has the best edge to x=18 but is also the only track
    // that can match x=46. A greedy match of the strongest edge loses a track.
    const auto tracks = tracker.update({detection(18), detection(46)});
    check(tracks.size() == 2 && tracks[0].track_id == first[0].track_id && tracks[0].x1 == 46 &&
          tracks[1].track_id == first[1].track_id && tracks[1].x1 == 18, "Assignment was not global");
}

void occlusion_and_gating() {
    ev::ByteTrackConfig config;
    config.track_buffer = 2;
    ev::ByteTracker tracker(config);
    const auto first = tracker.update({detection(30)});
    check(first.size() == 1, "Missing initial track");
    const auto id = first.front().track_id;
    check(tracker.update({}).empty() && tracker.removed().empty(), "Short occlusion removed the track");
    check(tracker.update({detection(30, 0.3f)}).empty(), "Low scores must not revive lost tracks");
    const auto recovered = tracker.update({detection(30)});
    check(recovered.size() == 1 && recovered[0].track_id == id, "High-score occlusion recovery changed ID");

    check(tracker.update({detection(30, 0.9f, 2)}).empty(), "Class mismatch reused a confirmed track");
    const auto other_class = tracker.update({detection(30, 0.9f, 2)});
    check(other_class.size() == 1 && other_class[0].track_id != id && other_class[0].class_id == 2,
          "Tentative track did not confirm under its own class");
    tracker.update({});
    check(tracker.removed().size() == 1 && tracker.removed()[0].track_id == id,
          "Expired track must emit one removal after the grace period");
    tracker.update({});
    check(tracker.removed().empty(), "Track expiry was repeated");
    check(tracker.update({detection(30)}).empty(), "A returning expired track should start tentative");
    const auto returned = tracker.update({detection(30)});
    check(returned.size() == 1 && returned[0].track_id != id, "An expired ID was reused");
}

void isolated_instances() {
    ev::ByteTracker a, b;
    const auto left = a.update({detection(10)});
    const auto right = b.update({detection(500, 0.9f, 2)});
    check(left.size() == 1 && right.size() == 1 && left[0].track_id == 1 &&
          right[0].track_id == 1 && right[0].class_id == 2, "Tracker instances share state");
    a.update({});
    const auto next = b.update({detection(503, 0.9f, 2)});
    check(next.size() == 1 && next[0].age == 2 && next[0].track_id == 1,
          "Missing frames in one instance affected another");
}

}  // namespace

int main() {
    try {
        steady_and_low();
        crossing(104);
        crossing(34);  // Cross on the first prediction after velocity becomes observable.
        global_assignment();
        occlusion_and_gating();
        isolated_instances();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
    std::cout << "ByteTrack motion, crossing, global assignment, low scores, expiry, class gating and isolation passed\n";
    return EXIT_SUCCESS;
}
