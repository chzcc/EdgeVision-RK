#pragma once

#include "common/logger.hpp"

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <mutex>
#include <sstream>
#include <string>

namespace ev {

class StreamMetrics {
public:
    using Clock = std::chrono::steady_clock;
    enum Stage { Decode, Rga, Npu, RknnIo, Post, Blit, Osd, Encode, Publish, Latency, StageCount };
    enum Count { Input, Decoded, Encoded, Output, Annotated, DecodeDrop, InferDrop, StaleDrop, PublishDrop, CountCount };
    using Durations = std::array<double, StageCount>;

    void event(Count kind) {
        std::lock_guard<std::mutex> lock(mutex_);
        ++totals_[kind];
        ++window_[kind];
    }

    void decoded(double ms) {
        std::lock_guard<std::mutex> lock(mutex_);
        ++totals_[Decoded];
        ++window_[Decoded];
        add(Decode, ms);
    }

    void published(const Durations& durations, bool annotated) {
        std::lock_guard<std::mutex> lock(mutex_);
        ++totals_[Output];
        ++window_[Output];
        if (annotated) {
            ++totals_[Annotated];
            ++window_[Annotated];
        }
        for (unsigned index = Rga; index < StageCount; ++index) {
            add(static_cast<Stage>(index), durations[index]);
        }
    }

    struct Throughput { std::uint64_t input, output; };

    Throughput report(double wall_s, std::size_t input_depth, std::size_t output_depth,
                      std::uint64_t source_drops, std::uint64_t skipped, bool final,
                      double cpu_pct = 0, int channel = -1, std::uint64_t backpressure = 0,
                      std::size_t tracks = 0) {
        std::lock_guard<std::mutex> lock(mutex_);
        const auto& counts = final ? totals_ : window_;
        const auto& latency = final ? stages_[Latency] : stage_window_[Latency];
        const auto channel_label = channel < 0 ? std::string{} : " ch=" + std::to_string(channel);
        const Throughput throughput{counts[Input], counts[Output]};
        EV_LOG_INFO(final ? "stream_summary" : "stream_stats",
                    " elapsed_s=", wall_s, " input_fps=", counts[Input] / wall_s,
                    " output_fps=", counts[Output] / wall_s, " input=", counts[Input],
                    " decoded=", counts[Decoded], " encoded=", counts[Encoded], " published=", counts[Output],
                    " annotated=", counts[Annotated], " source_drops_total=", source_drops,
                    " decode_drops=", counts[DecodeDrop], " infer_drops=", counts[InferDrop],
                    " stale_drops=", counts[StaleDrop], " publish_drops=", counts[PublishDrop],
                    " reorder_skips_total=", skipped, " input_queue=", input_depth, " reorder_queue=", output_depth,
                    " latency_p50_ms=", latency.quantile(50), " latency_p99_ms=", latency.quantile(99),
                    " latency_max_ms=", latency.maximum,
                    " cpu_pct=", cpu_pct, channel_label, " backpressure_drops_total=", backpressure,
                    " active_tracks=", tracks);
        if (final) {
            for (unsigned index = 0; index < StageCount; ++index) {
                const auto& metric = stages_[index];
                EV_LOG_INFO("stream_stage name=", labels_[index], " n=", metric.count,
                            " mean_ms=", metric.mean(), " p50_ms=", metric.quantile(50),
                            " p99_ms=", metric.quantile(99), " max_ms=", metric.maximum, channel_label);
            }
        } else {
            EV_LOG_INFO("stream_stage_1s decode_ms=", stage_window_[Decode].mean(),
                        " rga_ms=", stage_window_[Rga].mean(), " npu_ms=", stage_window_[Npu].mean(),
                        " rknn_io_ms=", stage_window_[RknnIo].mean(), " post_ms=", stage_window_[Post].mean(),
                        " blit_ms=", stage_window_[Blit].mean(), " osd_ms=", stage_window_[Osd].mean(),
                        " encode_ms=", stage_window_[Encode].mean(), " publish_ms=", stage_window_[Publish].mean(),
                        " latency_ms=", latency.mean(), channel_label);
            std::ostringstream percentiles;
            for (unsigned index = 0; index < StageCount; ++index) {
                const auto& metric = stage_window_[index];
                percentiles << ' ' << labels_[index] << "_n=" << metric.count
                            << ' ' << labels_[index] << "_p50_ms=" << metric.quantile(50)
                            << ' ' << labels_[index] << "_p99_ms=" << metric.quantile(99);
            }
            EV_LOG_INFO("stream_stage_percentiles_1s", channel_label, percentiles.str());
            window_ = {};
            stage_window_ = {};
        }
        return throughput;
    }

private:
    struct Mean {
        void observe(double ms) { sum += ms; ++count; }
        double mean() const { return count ? sum / count : 0; }
        double sum = 0;
        std::uint64_t count = 0;
    };

    struct Histogram : Mean {
        void observe(double ms) {
            Mean::observe(ms);
            maximum = std::max(maximum, ms);
            const auto bucket = static_cast<std::size_t>(std::clamp(ms * 2, 0.0, 6000.0));
            ++buckets[bucket];
        }
        // Histogram buckets report their upper edge in milliseconds.
        double quantile(std::uint64_t percentile) const {
            if (!count) return 0;
            const auto rank = (count * percentile + 99) / 100;
            std::uint64_t observed = 0;
            for (std::size_t index = 0; index < buckets.size(); ++index) {
                observed += buckets[index];
                if (observed >= rank) return index == buckets.size() - 1 ? maximum : (index + 1) * 0.5;
            }
            return maximum;
        }
        double maximum = 0;
        std::array<std::uint64_t, 6001> buckets{};
    };

    void add(Stage stage, double ms) {
        stages_[stage].observe(ms);
        stage_window_[stage].observe(ms);
    }

    static constexpr const char* labels_[StageCount]{
        "decode", "rga", "npu", "rknn_io", "post", "osd_blit", "osd", "encode", "publish", "board_latency"
    };
    std::mutex mutex_;
    std::array<std::uint64_t, CountCount> totals_{};
    std::array<std::uint64_t, CountCount> window_{};
    std::array<Histogram, StageCount> stages_{};
    std::array<Histogram, StageCount> stage_window_{};
};

}  // namespace ev
