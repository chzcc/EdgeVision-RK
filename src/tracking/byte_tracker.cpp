#include "tracking/byte_tracker.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <stdexcept>

namespace ev {
namespace {

constexpr std::size_t dimensions = 4;
constexpr std::size_t states = 2 * dimensions;
using Measurement = std::array<double, dimensions>;
using State = std::array<double, states>;
using Covariance = std::array<State, states>;
using Box = std::array<double, 4>;

Box box(const Detection& d) { return {d.x1, d.y1, d.x2, d.y2}; }

Measurement measure(const Detection& d) {
    const auto b = box(d);
    const double height = b[3] - b[1];
    return {(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / height, height};
}

double iou(const Box& a, const Box& b) {
    const auto w = std::max(0.0, std::min(a[2], b[2]) - std::max(a[0], b[0]));
    const auto h = std::max(0.0, std::min(a[3], b[3]) - std::max(a[1], b[1]));
    const auto intersection = w * h;
    return intersection / ((a[2] - a[0]) * (a[3] - a[1]) +
                           (b[2] - b[0]) * (b[3] - b[1]) - intersection);
}

class Kalman {
public:
    explicit Kalman(const Detection& detection) {
        const auto z = measure(detection);
        std::copy(z.begin(), z.end(), mean_.begin());
        const double p = std::max(1.0, z[3]) / 20;
        const double v = std::max(1.0, z[3]) / 160;
        // Velocity is unobserved until the second detection.
        const State deviations{2 * p, 2 * p, 1e-2, 2 * p, 20 * v, 20 * v, 1e-5, 20 * v};
        for (std::size_t i = 0; i < states; ++i) covariance_[i][i] = deviations[i] * deviations[i];
    }

    void predict(bool lost) {
        if (lost) mean_[7] = 0;
        const double p = std::max(1.0, mean_[3]) / 20;
        const double v = std::max(1.0, mean_[3]) / 160;
        const State deviations{p, p, 1e-2, p, v, v, 1e-5, v};
        for (std::size_t i = 0; i < dimensions; ++i) mean_[i] += mean_[i + dimensions];
        // F = [I I; 0 I], so compute F P F^T directly.
        Covariance predicted = covariance_;
        for (std::size_t i = 0; i < states; ++i) {
            for (std::size_t j = 0; j < states; ++j) {
                if (i < dimensions) predicted[i][j] += covariance_[i + dimensions][j];
                if (j < dimensions) predicted[i][j] += covariance_[i][j + dimensions];
                if (i < dimensions && j < dimensions) predicted[i][j] += covariance_[i + dimensions][j + dimensions];
            }
            predicted[i][i] += deviations[i] * deviations[i];
        }
        covariance_ = predicted;
    }

    void correct(const Detection& detection, bool initialize_motion) {
        const auto z = measure(detection);
        const double p = std::max(1.0, mean_[3]) / 20;
        const Measurement noise{p * p, p * p, 0.01, p * p};
        // Factor the innovation covariance S = H P H^T + R.
        std::array<Measurement, dimensions> lower{};
        for (std::size_t i = 0; i < dimensions; ++i) {
            for (std::size_t j = 0; j <= i; ++j) {
                double value = covariance_[i][j] + (i == j ? noise[i] : 0);
                for (std::size_t k = 0; k < j; ++k) value -= lower[i][k] * lower[j][k];
                lower[i][j] = i == j ? std::sqrt(value) : value / lower[j][j];
            }
        }
        Measurement residual{};
        for (std::size_t j = 0; j < dimensions; ++j) residual[j] = z[j] - mean_[j];
        std::array<Measurement, states> gain{};
        for (std::size_t i = 0; i < states; ++i) {
            // Solve S K_i^T = (P H^T)_i^T through two triangular solves.
            auto& row = gain[i];
            for (std::size_t j = 0; j < dimensions; ++j) {
                double value = covariance_[i][j];
                for (std::size_t k = 0; k < j; ++k) value -= lower[j][k] * row[k];
                row[j] = value / lower[j][j];
            }
            for (std::size_t j = dimensions; j-- > 0;) {
                double value = row[j];
                for (std::size_t k = j + 1; k < dimensions; ++k) value -= lower[k][j] * row[k];
                row[j] = value / lower[j][j];
                mean_[i] += row[j] * residual[j];
            }
        }
        auto updated = covariance_;
        for (std::size_t i = 0; i < states; ++i) {
            for (std::size_t j = 0; j <= i; ++j) {
                for (std::size_t k = 0; k < dimensions; ++k) updated[i][j] -= gain[i][k] * covariance_[k][j];
                updated[j][i] = updated[i][j];
            }
        }
        covariance_ = updated;
        if (initialize_motion) {
            // The first two centers are one frame apart. Their difference
            // initializes velocity without the lag of a zero-velocity prior.
            for (std::size_t axis = 0; axis < 2; ++axis) {
                const auto velocity = axis + dimensions;
                mean_[axis] = z[axis];
                mean_[velocity] = residual[axis];
                // For independent center observations with variance R,
                // Var(z2 - z1) = 2R and Cov(z2, z2 - z1) = R.
                covariance_[axis][axis] = noise[axis];
                covariance_[axis][velocity] = covariance_[velocity][axis] = noise[axis];
                covariance_[velocity][velocity] = 2 * noise[axis];
            }
        }
    }

    Box bounds() const {
        const double h = std::max(mean_[3], 1e-6);
        const double w = std::max(mean_[2], 1e-6) * h;
        return {mean_[0] - w / 2, mean_[1] - h / 2, mean_[0] + w / 2, mean_[1] + h / 2};
    }

private:
    State mean_{};
    Covariance covariance_{};
};

// Rectangular shortest augmenting path form of the Hungarian algorithm.
// There is one dummy column per row. Its penalty makes feasible match count
// take precedence over total IoU cost, and forbidden edges cost more than a dummy.
template <class Cost>
std::vector<std::size_t> assign(std::size_t rows, std::size_t real_columns, Cost cost) {
    const auto columns = real_columns + rows;
    const double dummy = static_cast<double>(rows) + 1;
    std::vector<double> u(rows + 1), v(columns + 1), distance(columns + 1);
    std::vector<std::size_t> owner(columns + 1), previous(columns + 1);
    std::vector<bool> visited(columns + 1);
    for (std::size_t row = 1; row <= rows; ++row) {
        owner[0] = row;
        std::fill(distance.begin(), distance.end(), std::numeric_limits<double>::infinity());
        std::fill(visited.begin(), visited.end(), false);
        std::size_t column = 0;
        do {
            visited[column] = true;
            const auto current = owner[column];
            double delta = std::numeric_limits<double>::infinity();
            std::size_t next = 0;
            for (std::size_t j = 1; j <= columns; ++j) {
                if (visited[j]) continue;
                const double edge = j <= real_columns ? cost(current - 1, j - 1, 2 * dummy) : dummy;
                const double reduced = edge - u[current] - v[j];
                if (reduced < distance[j]) {
                    distance[j] = reduced;
                    previous[j] = column;
                }
                if (distance[j] < delta) {
                    delta = distance[j];
                    next = j;
                }
            }
            for (std::size_t j = 0; j <= columns; ++j) {
                if (visited[j]) {
                    u[owner[j]] += delta;
                    v[j] -= delta;
                } else {
                    distance[j] -= delta;
                }
            }
            column = next;
        } while (owner[column]);
        do {
            const auto next = previous[column];
            owner[column] = owner[next];
            column = next;
        } while (column);
    }
    std::vector<std::size_t> matches(rows, real_columns);
    for (std::size_t j = 1; j <= real_columns; ++j) {
        if (owner[j]) matches[owner[j] - 1] = j - 1;
    }
    return matches;
}

}  // namespace

struct ByteTracker::Track {
    Kalman filter;
    TrackedObject object;
    std::uint64_t last_seen;
    bool confirmed;

    void observe(const Detection& d, std::uint64_t frame, int min_hits) {
        // With a gap after creation the residual is not a one-frame displacement.
        filter.correct(d, object.hits == 1 && frame - last_seen == 1);
        object.score = d.score;
        object.x1 = d.x1;
        object.y1 = d.y1;
        object.x2 = d.x2;
        object.y2 = d.y2;
        ++object.hits;
        last_seen = frame;
        confirmed = confirmed || object.hits >= static_cast<unsigned>(min_hits);
    }
};

ByteTracker::ByteTracker(ByteTrackConfig config) : config_(config) {
    const auto probability = [](float value) { return value >= 0 && value <= 1; };
    if (!probability(config.track_high_thresh) || !probability(config.track_low_thresh) ||
        !probability(config.new_track_thresh) || !probability(config.match_thresh) ||
        !probability(config.low_match_thresh) || config.track_low_thresh > config.track_high_thresh ||
        config.track_buffer < 0 || config.min_hits < 1) {
        throw std::invalid_argument("Invalid ByteTrack configuration");
    }
}

ByteTracker::~ByteTracker() = default;

std::vector<TrackedObject> ByteTracker::update(const std::vector<Detection>& detections) {
    ++frame_;
    removed_.clear();
    std::vector<const Detection*> high, low;
    for (const auto& detection : detections) {
        const auto b = box(detection);
        if (!std::isfinite(detection.score) || detection.score < config_.track_low_thresh ||
            !std::all_of(b.begin(), b.end(), [](double value) { return std::isfinite(value); }) ||
            b[0] >= b[2] || b[1] >= b[3]) continue;
        (detection.score >= config_.track_high_thresh ? high : low).push_back(&detection);
    }

    std::vector<Track*> confirmed, tentative;
    for (auto& track : tracks_) {
        ++track.object.age;
        track.filter.predict(track.last_seen + 1 != frame_);
        (track.confirmed ? confirmed : tentative).push_back(&track);
    }

    const auto associate = [&](const std::vector<Track*>& candidates, std::vector<const Detection*>& boxes,
                               double max_cost) {
        if (candidates.empty() || boxes.empty()) return;
        const auto matches = assign(candidates.size(), boxes.size(),
            [&](std::size_t row, std::size_t column, double forbidden) {
                const auto& track = *candidates[row];
                const auto& detection = *boxes[column];
                if (track.object.class_id != detection.class_id) return forbidden;
                const auto cost = 1 - iou(track.filter.bounds(), box(detection));
                return cost <= max_cost ? cost : forbidden;
            });
        for (std::size_t i = 0; i < candidates.size(); ++i) {
            if (matches[i] == boxes.size()) continue;
            candidates[i]->observe(*boxes[matches[i]], frame_, config_.min_hits);
            boxes[matches[i]] = nullptr;
        }
        boxes.erase(std::remove(boxes.begin(), boxes.end(), nullptr), boxes.end());
    };
    associate(confirmed, high, config_.match_thresh);
    confirmed.erase(std::remove_if(confirmed.begin(), confirmed.end(), [&](const Track* track) {
        return track->last_seen + 1 != frame_;
    }), confirmed.end());
    associate(confirmed, low, 1.0 - config_.low_match_thresh);
    associate(tentative, high, std::min(0.7, static_cast<double>(config_.match_thresh)));

    tracks_.erase(std::remove_if(tracks_.begin(), tracks_.end(), [&](const Track& track) {
        if (track.last_seen == frame_) return false;
        if (!track.confirmed) return true;
        if (frame_ - track.last_seen <= static_cast<unsigned>(config_.track_buffer)) return false;
        removed_.push_back(track.object);
        return true;
    }), tracks_.end());
    for (const auto* detection : high) {
        const auto& d = *detection;
        if (d.score < config_.new_track_thresh) continue;
        tracks_.push_back({Kalman(d), {next_id_++, d.class_id, d.score, d.x1, d.y1, d.x2, d.y2, 1, 1},
                           frame_, frame_ == 1 || config_.min_hits == 1});
    }
    std::vector<TrackedObject> active;
    for (const auto& track : tracks_) {
        if (track.confirmed && track.last_seen == frame_) active.push_back(track.object);
    }
    return active;
}

}  // namespace ev
