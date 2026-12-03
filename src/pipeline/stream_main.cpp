#include "codec/mpp_decoder.hpp"
#include "codec/mpp_encoder.hpp"
#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "inference/npu_pool.hpp"
#include "output/mqtt_reporter.hpp"
#include "output/osd_drawer.hpp"
#include "pipeline/gateway_inference.hpp"
#include "tracking/byte_tracker.hpp"
#include "pipeline/stream_metrics.hpp"
#include "preprocess/rga_processor.hpp"
#include "stream/rtsp_publisher.hpp"
#include "stream/rtsp_source.hpp"

#include <dirent.h>
#include <pthread.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <syslog.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <charconv>
#include <csignal>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <tuple>
#include <utility>
#include <vector>

namespace {

using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;
using Metrics = ev::StreamMetrics;
constexpr double max_lag_ms = 450.0;

struct ChannelOptions {
    int id;
    std::string source;
    std::string output;
};

struct Options {
    std::vector<ChannelOptions> channels;
    std::string model;
    int workers = 3;
    int bitrate = 5'000'000;
    std::uint64_t frames = 0;
    bool multi = false;
    bool tracking = false;
    ev::ByteTrackConfig tracker;
    ev::MqttReporterConfig mqtt;
};

void usage() {
    std::cout << "edge_vision --src rtsp://192.168.10.1:8554/cam --model models/yolov8n_i8.rknn\n"
                 "            [--pool 1|3] [--bitrate 5000000] --out rtsp://127.0.0.1:8554/ev [--frames N]\n"
                 "edge_vision --model MODEL --channel ID,SRC,OUT (repeat 1-4 times) [--frames N per channel]\n"
                 "            [--bitrate 5000000] [--mqtt HOST:PORT] [--mqtt-topic TOPIC]\n"
                 "            [--alert-cooldown-ms 5000] [--track-buffer 30]\n";
}

std::uint64_t number(std::string_view value, std::string_view option, std::uint64_t minimum,
                     std::uint64_t maximum) {
    std::uint64_t result = 0;
    if (value.empty()) throw std::invalid_argument("Missing number for " + std::string(option));
    const auto end = value.data() + value.size();
    const auto parsed = std::from_chars(value.data(), end, result);
    if (parsed.ec != std::errc{} || parsed.ptr != end || result < minimum || result > maximum) {
        throw std::invalid_argument("Invalid number for " + std::string(option));
    }
    return result;
}

ChannelOptions parse_channel(std::string_view value) {
    const auto first = value.find(',');
    const auto second = first == value.npos ? value.npos : value.find(',', first + 1);
    if (second == value.npos || value.find(',', second + 1) != value.npos) {
        throw std::invalid_argument("--channel requires ID,SRC,OUT");
    }
    return {static_cast<int>(number(value.substr(0, first), "--channel ID", 0, std::numeric_limits<int>::max())),
            std::string(value.substr(first + 1, second - first - 1)), std::string(value.substr(second + 1))};
}

void parse_mqtt(std::string_view value, ev::MqttClientConfig& config) {
    const auto separator = value.rfind(':');
    if (separator == value.npos || separator == 0) throw std::invalid_argument("--mqtt requires HOST:PORT");
    auto host = value.substr(0, separator);
    if (host.front() == '[' && host.back() == ']') {
        if (host.size() < 3) throw std::invalid_argument("Empty --mqtt host");
        host = host.substr(1, host.size() - 2);
    } else if (host.find_first_of(":[]") != host.npos) {
        throw std::invalid_argument("Use brackets around an IPv6 MQTT address");
    }
    config.host = host;
    config.port = static_cast<std::uint16_t>(number(value.substr(separator + 1), "--mqtt port", 1, 65535));
    config.client_id = "edgevision-" + std::to_string(getpid());
}

Options parse(int argc, char** argv) {
    Options options;
    ChannelOptions legacy{0, {}, {}};
    bool legacy_cli = false;
    constexpr auto max_int = std::numeric_limits<int>::max();
    for (int i = 1; i < argc; ++i) {
        const std::string_view arg(argv[i]);
        if (++i == argc) throw std::invalid_argument("Missing value for " + std::string(arg));
        const std::string_view value(argv[i]);
        if (arg == "--src") {
            legacy_cli = true;
            legacy.source = value;
        } else if (arg == "--out") {
            legacy_cli = true;
            legacy.output = value;
        } else if (arg == "--model") options.model = value;
        else if (arg == "--channel") options.channels.push_back(parse_channel(value));
        else if (arg == "--mqtt") parse_mqtt(value, options.mqtt.connection);
        else if (arg == "--mqtt-topic") options.mqtt.topic = value;
        else if (arg == "--alert-cooldown-ms") {
            options.mqtt.cooldown = std::chrono::milliseconds(number(value, arg, 0, max_int));
        } else if (arg == "--track-buffer") {
            options.tracking = true;
            options.tracker.track_buffer = static_cast<int>(number(value, arg, 0, max_int));
        } else if (arg == "--frames") options.frames = number(value, arg, 1, std::numeric_limits<std::uint64_t>::max());
        else if (arg == "--bitrate") options.bitrate = static_cast<int>(number(value, arg, 1, max_int / 2));
        else if (arg == "--pool") {
            options.workers = static_cast<int>(number(value, arg, 1, 3));
            if (options.workers == 2) throw std::invalid_argument("--pool accepts 1 or 3");
        } else throw std::invalid_argument("Unknown option " + std::string(arg));
    }
    if (options.model.empty()) throw std::invalid_argument("--model is required");
    options.multi = !options.channels.empty();
    options.tracking = options.tracking || options.multi || !options.mqtt.connection.host.empty();
    if (options.multi) {
        if (legacy_cli || options.channels.size() > 4 || options.workers != 3) {
            throw std::invalid_argument("Use 1-4 --channel options with the three-core pool");
        }
    } else {
        options.channels.push_back(std::move(legacy));
    }
    const auto rtsp_url = [](const std::string& url) { return url.size() > 7 && url.compare(0, 7, "rtsp://") == 0; };
    std::vector<int> ids;
    for (const auto& channel : options.channels) {
        if (!rtsp_url(channel.source) || !rtsp_url(channel.output)) {
            throw std::invalid_argument("Channel source and output must be RTSP URLs");
        }
        if (std::find(ids.begin(), ids.end(), channel.id) != ids.end()) {
            throw std::invalid_argument("Duplicate channel ID");
        }
        ids.push_back(channel.id);
    }
    return options;
}

double elapsed_ms(Clock::time_point start) {
    return std::chrono::duration<double, std::milli>(Clock::now() - start).count();
}

double age_ms(const ev::FrameBuffer& frame) {
    return elapsed_ms(Clock::time_point(std::chrono::microseconds(frame.timestamp_us)));
}

double cpu_seconds() {
    rusage usage{};
    if (getrusage(RUSAGE_SELF, &usage) != 0) return 0;
    return usage.ru_utime.tv_sec + usage.ru_stime.tv_sec +
           (usage.ru_utime.tv_usec + usage.ru_stime.tv_usec) / 1e6;
}

int open_fds() {
    auto* dir = opendir("/proc/self/fd");
    if (!dir) return -1;
    int count = -1;  // Exclude opendir's own descriptor.
    while (const auto* entry = readdir(dir)) {
        if (entry->d_name[0] != '.') ++count;
    }
    closedir(dir);
    return count;
}

using Layout = std::tuple<int, int, int, int>;
Layout layout(const ev::FrameBuffer& frame) {
    return {frame.width, frame.height, frame.hor_stride, frame.ver_stride};
}

class OsdSurface {
public:
    OsdSurface() = default;
    ~OsdSurface() { reset(); }
    OsdSurface(const OsdSurface&) = delete;
    OsdSurface& operator=(const OsdSurface&) = delete;

    const ev::FrameBuffer* prepare(const ev::FrameBuffer& frame) {
        if (buffer_.virt_addr && layout(buffer_) == layout(frame)) {
            buffer_.frame_id = frame.frame_id;
            buffer_.channel_id = frame.channel_id;
            buffer_.timestamp_us = frame.timestamp_us;
            return &buffer_;
        }
        reset();
        std::tie(buffer_.width, buffer_.height, buffer_.hor_stride, buffer_.ver_stride) = layout(frame);
        const auto y = static_cast<std::size_t>(buffer_.hor_stride) * buffer_.ver_stride;
        buffer_.size = y + y / 2;
        for (const char* heap : {"/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached"}) {
            const int fd = ev::allocate_dma_heap(heap, buffer_.size);
            if (fd < 0) continue;
            void* address = mmap(nullptr, buffer_.size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            if (address == MAP_FAILED) {
                close(fd);
                continue;
            }
            buffer_.dma_fd = fd;
            buffer_.virt_addr = address;
            buffer_.frame_id = frame.frame_id;
            buffer_.channel_id = frame.channel_id;
            buffer_.timestamp_us = frame.timestamp_us;
            return &buffer_;
        }
        return nullptr;
    }

private:
    void reset() {
        if (buffer_.virt_addr) munmap(buffer_.virt_addr, buffer_.size);
        if (buffer_.dma_fd >= 0) close(buffer_.dma_fd);
        buffer_.virt_addr = nullptr;
        buffer_.dma_fd = -1;
    }

    ev::FrameBuffer buffer_;
};

class ChannelPipeline {
public:
    ChannelPipeline(const Options& options, const ChannelOptions& channel, ev::ChannelInference& inference)
        : options_(options), channel_(channel), inference_(inference), source_(channel.source),
          tracker_(options.tracker) {}

    template <class StartPool>
    void start(ev::NpuPool& pool, StartPool start_pool, ev::MqttReporter* reporter) {
        output_ = std::thread([this, reporter] {
            try {
                consume(reporter);
            } catch (const std::exception& exception) {
                EV_LOG_ERROR("Output pipeline ch=", channel_.id, ": ", exception.what());
                failed_ = true;
                stop();
                inference_.results().close();
                ev::InferenceResult discard;
                while (inference_.results().pop(discard)) discard.frame.reset();
            }
        });
        input_ = std::thread([this, &pool, start_pool] {
            try {
                ingest(pool, start_pool);
            } catch (const std::exception& exception) {
                EV_LOG_ERROR("Input pipeline ch=", channel_.id, ": ", exception.what());
                failed_ = true;
                stop();
            }
            source_drops_ = source_.discarded();
        });
    }

    void stop() { source_.stop(); }
    void join_input() { if (input_.joinable()) input_.join(); }
    void join_output() { if (output_.joinable()) output_.join(); }
    bool failed() const { return failed_; }

    Metrics::Throughput report(double seconds, std::size_t npu_depth, bool final, double cpu_pct) {
        return metrics_.report(seconds, npu_depth, inference_.results().size(), source_drops_,
                               inference_.results().skipped_count(), final, cpu_pct,
                               options_.multi ? channel_.id : -1, inference_.backpressure_drops(), active_tracks_);
    }

private:
    template <class StartPool>
    void ingest(ev::NpuPool& pool, StartPool start_pool) {
        ev::MppDecoder decoder;
        ev::H264Packet packet;
        bool ready = false;
        std::uint64_t generation = 0;
        while (source_.read(packet)) {
            metrics_.event(Metrics::Input);
            source_drops_ = source_.discarded();
            if (generation != source_.generation()) {
                generation = source_.generation();
                ready = false;
                fps_ = source_.fps();
            }
            if (!ready) {
                if (!packet.keyframe) {
                    metrics_.event(Metrics::DecodeDrop);
                    continue;
                }
                if (!decoder.open()) throw std::runtime_error("Could not open H.264 hardware decoder");
                ready = true;
            }
            if (!decoder.submit(packet)) {
                metrics_.event(Metrics::DecodeDrop);
                ready = false;
                continue;
            }
            std::shared_ptr<const ev::FrameBuffer> frame;
            bool wait = true;
            for (;;) {
                const auto status = decoder.receive(frame, wait);
                wait = false;
                if (status == ev::MppDecoder::ReceiveResult::Empty) break;
                if (status == ev::MppDecoder::ReceiveResult::Error) {
                    metrics_.event(Metrics::DecodeDrop);
                    ready = false;
                    break;
                }
                if (status == ev::MppDecoder::ReceiveResult::Discarded) {
                    metrics_.event(Metrics::DecodeDrop);
                    continue;
                }
                metrics_.decoded(age_ms(*frame));
                if (!pool_ready_) {
                    if (!start_pool(*frame)) throw std::runtime_error("Could not start NPU pool");
                    pool_ready_ = true;
                }
                if (!inference_.submit(pool, std::move(frame))) throw std::runtime_error("Could not submit decoded NV12 to NPU");
            }
        }
    }

    void consume(ev::MqttReporter* reporter) {
        ev::RgaProcessor rga;
        ev::OsdDrawer osd;
        OsdSurface surface;
        std::unique_ptr<ev::MppEncoder> encoder;
        std::unique_ptr<ev::RtspPublisher> publisher;
        Layout active_layout{};
        int active_fps = 0;
        ev::H264Packet packet;
        ev::InferenceResult result;
        std::uint64_t sent = 0;
        while (inference_.results().pop(result)) {
            auto frame = std::move(result.frame);
            if (options_.frames && sent == options_.frames) continue;
            if (!result.ok) {
                metrics_.event(Metrics::InferDrop);
                continue;
            }
            if (age_ms(*frame) > max_lag_ms) {
                metrics_.event(Metrics::StaleDrop);
                continue;
            }

            const auto geometry = layout(*frame);
            const int fps = fps_;
            if (!encoder || geometry != active_layout || fps != active_fps) {
                publisher.reset();
                encoder = std::make_unique<ev::MppEncoder>();
                publisher = std::make_unique<ev::RtspPublisher>();
                if (!encoder->open({frame->width, frame->height, frame->hor_stride, frame->ver_stride,
                                    fps, options_.bitrate}) ||
                    !publisher->open({channel_.output, frame->width, frame->height, fps, options_.bitrate},
                                     encoder->headers())) {
                    throw std::runtime_error("Could not initialize hardware encoder and publisher");
                }
                active_layout = geometry;
                active_fps = fps;
            }

            Metrics::Durations durations{};
            durations[Metrics::Rga] = result.preprocess_ms;
            durations[Metrics::Npu] = result.timings.run_ms;
            durations[Metrics::RknnIo] = result.timings.input_ms + result.timings.output_ms;
            durations[Metrics::Post] = result.timings.postprocess_ms;
            std::vector<ev::TrackedObject> tracks;
            if (options_.tracking) {
                tracks = tracker_.update(result.detections);
                active_tracks_ = tracks.size();
                if (reporter) {
                    const auto timestamp = std::chrono::duration_cast<std::chrono::microseconds>(
                        std::chrono::system_clock::now().time_since_epoch()).count();
                    reporter->report(channel_.id, frame->frame_id, timestamp, tracks, tracker_.removed());
                }
            }
            const bool annotated = options_.multi || (options_.tracking ? !tracks.empty() : !result.detections.empty());
            const ev::FrameBuffer* encoder_frame = frame.get();
            if (annotated) {
                const auto copy_start = Clock::now();
                encoder_frame = surface.prepare(*frame);
                // The decoder may still read this surface as an H.264 reference.
                // Isolate the write in a reusable NV12 DMA-BUF, then import that fd.
                if (!encoder_frame || !rga.copy_nv12(*frame, *encoder_frame)) {
                    throw std::runtime_error("Could not isolate the decoder reference for OSD");
                }
                durations[Metrics::Blit] = elapsed_ms(copy_start);
                const auto osd_start = Clock::now();
                const bool drawn = options_.tracking
                    ? osd.draw(*encoder_frame, tracks, options_.multi ? channel_.id : -1)
                    : osd.draw(*encoder_frame, result.detections);
                if (!drawn) throw std::runtime_error("NV12 OSD failed");
                durations[Metrics::Osd] = elapsed_ms(osd_start);
            }

            const auto encode_start = Clock::now();
            if (!encoder->encode(*encoder_frame, packet)) throw std::runtime_error("MPP encoding failed");
            durations[Metrics::Encode] = elapsed_ms(encode_start);
            const auto origin = Clock::time_point(std::chrono::microseconds(frame->timestamp_us));
            frame.reset();
            metrics_.event(Metrics::Encoded);
            const auto publish_start = Clock::now();
            if (!publisher->publish(packet)) {
                metrics_.event(Metrics::PublishDrop);
                continue;
            }
            durations[Metrics::Publish] = elapsed_ms(publish_start);
            durations[Metrics::Latency] = elapsed_ms(origin);
            metrics_.published(durations, annotated);
            ++sent;
            if (options_.frames && sent == options_.frames) stop();
        }
    }

    const Options& options_;
    const ChannelOptions& channel_;
    ev::ChannelInference& inference_;
    ev::RtspSource source_;
    ev::ByteTracker tracker_;
    Metrics metrics_;
    std::atomic<int> fps_{15};
    std::atomic<std::uint64_t> source_drops_{0};
    std::atomic<std::size_t> active_tracks_{0};
    std::atomic<bool> failed_{false};
    bool pool_ready_ = false;
    std::thread input_, output_;
};

std::vector<int> channel_ids(const Options& options) {
    std::vector<int> ids;
    for (const auto& channel : options.channels) ids.push_back(channel.id);
    return ids;
}

class Gateway {
public:
    explicit Gateway(const Options& options)
        : options_(options), channels_inference_(channel_ids(options)),
          pool_(channels_inference_.queue_capacity(), ev::ChannelInference::capacity, 0,
                static_cast<std::size_t>(options.workers),
                [this](ev::InferenceResult result) { channels_inference_.route(std::move(result)); }) {
        for (const auto& channel : options.channels) {
            channels_.push_back(std::make_unique<ChannelPipeline>(
                options, channel, channels_inference_.channel(channel.id)));
        }
        if (!options.mqtt.connection.host.empty()) reporter_.emplace(options.mqtt);
    }

    int run() {
        bool launch_failed = false;
        try {
            for (auto& channel : channels_) {
                channel->start(pool_, [this](const ev::FrameBuffer& frame) { return start_pool(frame); },
                               reporter_ ? &*reporter_ : nullptr);
            }
        } catch (const std::exception& exception) {
            EV_LOG_ERROR("Could not launch channel workers: ", exception.what());
            launch_failed = true;
            stop();
        }
        for (auto& channel : channels_) channel->join_input();
        pool_.stop();
        channels_inference_.close();
        for (auto& channel : channels_) channel->join_output();
        if (reporter_) reporter_->stop();
        const bool channel_failed = std::any_of(channels_.begin(), channels_.end(),
            [](const auto& channel) { return channel->failed(); });
        return launch_failed || channel_failed ? EXIT_FAILURE : EXIT_SUCCESS;
    }

    void stop() { for (auto& channel : channels_) channel->stop(); }

    void report(double seconds, bool final, double cpu_pct = 0) {
        const auto depth = pool_.input_depth();
        Metrics::Throughput total{};
        for (auto& channel : channels_) {
            const auto counts = channel->report(seconds, depth, final, cpu_pct);
            total.input += counts.input;
            total.output += counts.output;
        }
        if (options_.multi || reporter_) {
            const auto mqtt = reporter_ ? reporter_->stats() : ev::MqttReporterStats{};
            EV_LOG_INFO(final ? "gateway_summary" : "gateway_stats",
                        " elapsed_s=", seconds, " input_fps=", total.input / seconds,
                        " output_fps=", total.output / seconds, " input=", total.input,
                        " published=", total.output, " npu_queue=", depth,
                        " mqtt_connected=", mqtt.connected, " mqtt_sent=", mqtt.sent,
                        " mqtt_drops=", mqtt.drops, " mqtt_reconnects=", mqtt.reconnects);
        }
    }

private:
    bool start_pool(const ev::FrameBuffer& frame) {
        std::lock_guard<std::mutex> lock(start_mutex_);
        if (pool_started_ || pool_failed_) return pool_started_;
        try {
            ev::RknnDetectorConfig config{options_.model};
            if (options_.tracking) config.conf_threshold = options_.tracker.track_low_thresh;
            pool_started_ = pool_.start(config, frame);
        } catch (const std::exception& exception) {
            EV_LOG_ERROR("NPU initialization: ", exception.what());
        }
        if (!pool_started_) {
            pool_failed_ = true;
            stop();
        }
        return pool_started_;
    }

    const Options& options_;
    ev::InferenceChannels channels_inference_;
    ev::NpuPool pool_;
    std::vector<std::unique_ptr<ChannelPipeline>> channels_;
    std::optional<ev::MqttReporter> reporter_;
    std::mutex start_mutex_;
    bool pool_started_ = false;
    bool pool_failed_ = false;
};

int run(const Options& options) {
    sigset_t signals;
    sigemptyset(&signals);
    sigaddset(&signals, SIGINT);
    sigaddset(&signals, SIGTERM);
    if (pthread_sigmask(SIG_BLOCK, &signals, nullptr) != 0 || std::signal(SIGPIPE, SIG_IGN) == SIG_ERR) {
        EV_LOG_ERROR("Could not configure shutdown signals");
        return EXIT_FAILURE;
    }
    const int before = open_fds();
    const double cpu_start = cpu_seconds();
    const auto start = Clock::now();
    int status = EXIT_FAILURE;
    {
        Gateway pipeline(options);
        std::atomic<bool> finished{false};
        std::thread runner([&] {
            try {
                status = pipeline.run();
            } catch (const std::exception& exception) {
                EV_LOG_ERROR("Could not start pipeline: ", exception.what());
            }
            finished = true;
        });
        auto previous = start;
        while (!finished) {
            const timespec timeout{0, 100'000'000};
            const int signal = sigtimedwait(&signals, nullptr, &timeout);
            if (signal == SIGINT || signal == SIGTERM) {
                EV_LOG_INFO("edge_vision received ", signal == SIGINT ? "SIGINT" : "SIGTERM");
                pipeline.stop();
            } else if (signal < 0 && errno != EAGAIN && errno != EINTR) {
                EV_LOG_ERROR("sigtimedwait failed");
                pipeline.stop();
            }
            const auto now = Clock::now();
            if (now - previous >= 1s) {
                pipeline.report(std::chrono::duration<double>(now - previous).count(), false);
                previous = now;
            }
        }
        runner.join();
        const auto wall = std::chrono::duration<double>(Clock::now() - start).count();
        pipeline.report(wall, true, (cpu_seconds() - cpu_start) * 100 / wall);
    }
    closelog();
    EV_LOG_INFO("stream_fds before=", before, " after=", open_fds());
    return status;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc == 2 && std::string_view(argv[1]) == "--help") {
        usage();
        return EXIT_SUCCESS;
    }
    try {
        return run(parse(argc, argv));
    } catch (const std::exception& exception) {
        EV_LOG_ERROR(exception.what());
        usage();
        return EXIT_FAILURE;
    }
}
