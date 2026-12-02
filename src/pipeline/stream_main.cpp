#include "codec/mpp_decoder.hpp"
#include "codec/mpp_encoder.hpp"
#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "inference/npu_pool.hpp"
#include "output/osd_drawer.hpp"
#include "pipeline/stream_metrics.hpp"
#include "preprocess/rga_processor.hpp"
#include "stream/rtsp_publisher.hpp"
#include "stream/rtsp_source.hpp"

#include <dirent.h>
#include <pthread.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <syslog.h>

#include <atomic>
#include <cerrno>
#include <charconv>
#include <csignal>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <tuple>

namespace {

using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;
using Metrics = ev::StreamMetrics;
constexpr double max_lag_ms = 450.0;

struct Options {
    std::string source;
    std::string model;
    std::string output;
    int workers = 3;
    int bitrate = 5'000'000;
    std::uint64_t frames = 0;
};

void usage() {
    std::cout << "edge_vision --src rtsp://192.168.10.1:8554/cam --model models/yolov8n_i8.rknn\n"
                 "            [--pool 1|3] [--bitrate 5000000] --out rtsp://127.0.0.1:8554/ev [--frames N]\n";
}

Options parse(int argc, char** argv) {
    Options options;
    for (int i = 1; i < argc; ++i) {
        const std::string_view arg(argv[i]);
        if (++i == argc) throw std::invalid_argument("Missing value for " + std::string(arg));
        const std::string_view value(argv[i]);
        if (arg == "--src") options.source = value;
        else if (arg == "--model") options.model = value;
        else if (arg == "--out") options.output = value;
        else if (arg == "--pool" || arg == "--bitrate" || arg == "--frames") {
            std::uint64_t number = 0;
            const auto end = value.data() + value.size();
            const auto parsed = std::from_chars(value.data(), end, number);
            if (parsed.ec != std::errc{} || parsed.ptr != end || !number) {
                throw std::invalid_argument("Invalid number for " + std::string(arg));
            }
            if (arg == "--frames") options.frames = number;
            else if (arg == "--pool" && (number == 1 || number == 3)) options.workers = static_cast<int>(number);
            else if (arg == "--bitrate" && number <= std::numeric_limits<int>::max() / 2) {
                options.bitrate = static_cast<int>(number);
            } else throw std::invalid_argument("Unsupported value for " + std::string(arg));
        } else throw std::invalid_argument("Unknown option " + std::string(arg));
    }
    const auto rtsp_url = [](const std::string& url) { return url.size() > 7 && url.compare(0, 7, "rtsp://") == 0; };
    if (!rtsp_url(options.source) || !rtsp_url(options.output) || options.model.empty()) {
        throw std::invalid_argument("--src and --out must be RTSP URLs and --model must be specified");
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

class Pipeline {
public:
    explicit Pipeline(const Options& options)
        : options_(options), source_(options.source), pool_(4, 4, 0, static_cast<std::size_t>(options.workers)) {}

    int run() {
        std::thread output([this] {
            try {
                consume();
            } catch (const std::exception& exception) {
                EV_LOG_ERROR("Output pipeline: ", exception.what());
                failed_ = true;
                stop();
                ev::InferenceResult discard;
                while (pool_.pop(discard)) discard.frame.reset();
            }
        });
        try {
            ingest();
        } catch (const std::exception& exception) {
            EV_LOG_ERROR("Input pipeline: ", exception.what());
            failed_ = true;
        }
        source_drops_ = source_.discarded();
        stop();
        pool_.stop();
        output.join();
        return failed_ ? EXIT_FAILURE : EXIT_SUCCESS;
    }

    void stop() { source_.stop(); }

    void report(double seconds, bool final, double cpu_pct = 0) {
        metrics_.report(seconds, pool_.input_depth(), pool_.output_depth(), source_drops_,
                        pool_.skipped_count(), final, cpu_pct);
    }

private:
    void ingest() {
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
                if (!pool_started_) {
                    if (!pool_.start({options_.model}, *frame)) throw std::runtime_error("Could not start NPU pool");
                    pool_started_ = true;
                }
                if (!pool_.submit(std::move(frame))) throw std::runtime_error("Could not submit decoded NV12 to NPU");
            }
        }
    }

    void consume() {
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
        while (pool_.pop(result)) {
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
                    !publisher->open({options_.output, frame->width, frame->height, fps, options_.bitrate},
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
            const bool annotated = !result.detections.empty();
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
                if (!osd.draw(*encoder_frame, result.detections)) throw std::runtime_error("NV12 OSD failed");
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

    const Options options_;
    ev::RtspSource source_;
    ev::NpuPool pool_;
    Metrics metrics_;
    std::atomic<int> fps_{15};
    std::atomic<std::uint64_t> source_drops_{0};
    std::atomic<bool> failed_{false};
    bool pool_started_ = false;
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
        Pipeline pipeline(options);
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
