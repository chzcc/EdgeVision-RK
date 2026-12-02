#include "capture/v4l2_camera.hpp"
#include "codec/mpp_encoder.hpp"
#include "common/bounded_queue.hpp"
#include "common/logger.hpp"
#include "stream/rtsp_publisher.hpp"

#include <pthread.h>
#include <signal.h>
#include <syslog.h>

#include <atomic>
#include <cerrno>
#include <charconv>
#include <chrono>
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <future>
#include <iomanip>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string_view>
#include <system_error>
#include <utility>

namespace {

using Clock = std::chrono::steady_clock;
using Seconds = std::chrono::duration<double>;
using FrameQueue = ev::BoundedQueue<std::shared_ptr<ev::FrameBuffer>>;

struct Options {
    ev::V4l2CameraConfig camera;
    int bitrate = 5'000'000;
    std::string url = "rtsp://127.0.0.1:8554/cam";
    std::uint64_t frames = 0;
    bool help = false;
};

template <typename T>
T number(std::string_view value, std::string_view option) {
    T parsed{};
    const auto end = value.data() + value.size();
    const auto status = std::from_chars(value.data(), end, parsed);
    if (status.ec != std::errc{} || status.ptr != end || parsed < T{}) {
        throw std::invalid_argument("Invalid value for " + std::string(option));
    }
    return parsed;
}

Options parse_options(int argc, char** argv) {
    Options options;
    options.camera.fps = 15;
    for (int i = 1; i < argc; ++i) {
        const std::string_view name = argv[i];
        if (name == "--help" || name == "-h") {
            options.help = true;
            return options;
        }
        if (i + 1 == argc || std::string_view(argv[i + 1]).substr(0, 2) == "--") {
            throw std::invalid_argument("Missing value for " + std::string(name));
        }
        const std::string_view value = argv[++i];
        if (name == "--device") {
            options.camera.device = value;
        } else if (name == "--width") {
            options.camera.width = number<int>(value, name);
        } else if (name == "--height") {
            options.camera.height = number<int>(value, name);
        } else if (name == "--fps") {
            options.camera.fps = number<int>(value, name);
        } else if (name == "--bitrate") {
            options.bitrate = number<int>(value, name);
        } else if (name == "--url") {
            options.url = value;
        } else if (name == "--frames") {
            options.frames = number<std::uint64_t>(value, name);
        } else {
            throw std::invalid_argument("Unknown option " + std::string(name));
        }
    }
    if (options.camera.device.empty() || options.camera.width <= 0 || options.camera.height <= 0 ||
        (options.camera.width | options.camera.height) % 2 != 0 ||
        options.camera.fps <= 0 || options.bitrate <= 0 ||
        options.url.compare(0, 7, "rtsp://") != 0 || options.url.size() <= 7) {
        throw std::invalid_argument("NV12 requires positive even dimensions, a positive FPS/bitrate and an rtsp:// URL");
    }
    return options;
}

struct EncodeStats {
    std::uint64_t frames = 0;
    std::uint64_t dma_frames = 0;
    std::uint64_t published = 0;
    std::uint64_t bytes = 0;
    double encode_ms = 0.0;
};

EncodeStats encode_frames(const Options& options, FrameQueue& queue, const std::atomic<std::uint64_t>& captured) {
    ev::MppEncoder encoder;
    ev::RtspPublisher publisher;
    ev::H264Packet packet;
    EncodeStats total;
    EncodeStats previous;
    std::uint64_t previous_capture = 0;
    auto last_report = Clock::now();
    std::shared_ptr<ev::FrameBuffer> frame;
    while (queue.pop(frame)) {
        if (total.frames == 0) {
            const ev::MppEncoderConfig config{frame->width, frame->height, frame->hor_stride, frame->ver_stride,
                                              options.camera.fps, options.bitrate};
            if (!encoder.open(config) ||
                !publisher.open({options.url, config.width, config.height, config.fps, config.bitrate},
                                encoder.headers())) {
                throw std::runtime_error("Could not initialize the IPC encoder and RTSP publisher");
            }
            EV_LOG_INFO("MPP H.264 ", config.width, 'x', config.height, " stride=", config.hor_stride, 'x',
                        config.ver_stride, " fps=", config.fps, " bitrate=", config.bitrate);
        }
        const auto begin = Clock::now();
        if (!encoder.encode(*frame, packet)) {
            throw std::runtime_error("Hardware encode failed");
        }
        total.encode_ms += std::chrono::duration<double, std::milli>(Clock::now() - begin).count();
        ++total.frames;
        total.dma_frames += frame->dma_fd >= 0;
        total.bytes += packet.annex_b.size();
        // The synchronous encoder has consumed the input. Return it before socket I/O.
        frame.reset();
        total.published += publisher.publish(packet);

        const auto now = Clock::now();
        const double elapsed = Seconds(now - last_report).count();
        if (elapsed >= 1.0) {
            const auto capture_count = captured.load();
            const auto encoded = total.frames - previous.frames;
            EV_LOG_INFO(std::fixed, std::setprecision(2),
                        "capture_fps=", (capture_count - previous_capture) / elapsed,
                        " encode_fps=", encoded / elapsed,
                        " published_fps=", (total.published - previous.published) / elapsed,
                        " bitrate_bps=", 8.0 * (total.bytes - previous.bytes) / elapsed,
                        " encode_ms=", (total.encode_ms - previous.encode_ms) / encoded,
                        " queue_drops=", queue.dropped_count(),
                        " publish_drops=", total.frames - total.published);
            last_report = now;
            previous = total;
            previous_capture = capture_count;
        }
    }
    return total;
}

int run(const Options& options, const sigset_t& signals) {
    ev::V4l2Camera camera(options.camera);
    if (!camera.open() || !camera.start()) {
        return EXIT_FAILURE;
    }
    FrameQueue queue(static_cast<std::size_t>(options.camera.buffer_count - 2));
    std::atomic<bool> cancelled{false};
    std::atomic<std::uint64_t> captured{0};
    const auto stop = [&] {
        cancelled.store(true);
        queue.stop();
        camera.stop();
    };
    const auto started = Clock::now();
    const auto cpu_start = std::clock();
    auto consumer = std::async(std::launch::async, [&] {
        try {
            return encode_frames(options, queue, captured);
        } catch (...) {
            stop();
            throw;
        }
    });
    try {
        auto producer = std::async(std::launch::async, [&] {
            auto last_frame = Clock::now();
            while (!cancelled.load() && (options.frames == 0 || captured.load() < options.frames)) {
                auto frame = camera.grab(200);
                const auto now = Clock::now();
                if (frame) {
                    last_frame = now;
                    ++captured;
                    if (!queue.push(std::move(frame))) {
                        break;
                    }
                } else if (!cancelled.load() &&
                           (!camera.is_streaming() || now - last_frame >= std::chrono::seconds(5))) {
                    throw std::runtime_error("V4L2 stream stopped delivering frames");
                }
            }
        });
        int signal = 0;
        int wait_error = 0;
        while (producer.wait_for(std::chrono::milliseconds(0)) != std::future_status::ready) {
            const timespec wait_time{0, 100'000'000};
            const int received = ::sigtimedwait(&signals, nullptr, &wait_time);
            if (received > 0) {
                signal = received;
                break;
            }
            if (errno != EAGAIN && errno != EINTR) {
                wait_error = errno;
                break;
            }
        }
        stop();
        producer.get();
        const auto stats = consumer.get();
        if (wait_error != 0) {
            throw std::system_error(wait_error, std::generic_category(), "sigtimedwait");
        }
        if (signal != 0) {
            EV_LOG_INFO("Received ", signal == SIGINT ? "SIGINT" : "SIGTERM", ", workers joined");
        }
        const double elapsed = Seconds(Clock::now() - started).count();
        const auto cpu_end = std::clock();
        const double cpu_pct = cpu_start == -1 || cpu_end == -1 ? 0.0 :
            100.0 * (cpu_end - cpu_start) / CLOCKS_PER_SEC / elapsed;
        EV_LOG_INFO(std::fixed, std::setprecision(3),
                    "ipc_summary captured=", captured.load(), " encoded=", stats.frames,
                    " dma_frames=", stats.dma_frames, " published=", stats.published,
                    " queue_drops=", queue.dropped_count(), " publish_drops=", stats.frames - stats.published,
                    " elapsed_s=", elapsed, " encode_fps=", stats.frames / elapsed,
                    " bitrate_bps=", 8.0 * stats.bytes / elapsed,
                    " encode_ms=", stats.frames ? stats.encode_ms / stats.frames : 0.0, " cpu_pct=", cpu_pct);
        return signal == 0 && options.frames > 0 && stats.published == 0 ? EXIT_FAILURE : EXIT_SUCCESS;
    } catch (...) {
        stop();
        throw;
    }
}

std::size_t open_fd_count() {
    // The directory iterator contributes one FD in both snapshots.
    return static_cast<std::size_t>(std::distance(std::filesystem::directory_iterator("/proc/self/fd"),
                                                 std::filesystem::directory_iterator()));
}

}  // namespace

int main(int argc, char** argv) {
    try {
        const auto options = parse_options(argc, argv);
        if (options.help) {
            std::cout << "ev_ipc [--device /dev/video0] [--width 1920] [--height 1080] [--fps 15]\n"
                         "       [--bitrate 5000000] [--url rtsp://127.0.0.1:8554/cam] [--frames N]\n";
            return EXIT_SUCCESS;
        }
        sigset_t signals;
        ::sigemptyset(&signals);
        ::sigaddset(&signals, SIGINT);
        ::sigaddset(&signals, SIGTERM);
        const int error = ::pthread_sigmask(SIG_BLOCK, &signals, nullptr);
        if (error != 0) {
            throw std::system_error(error, std::generic_category(), "pthread_sigmask");
        }
        // Background launchers can inherit an ignored SIGINT.
        ::signal(SIGINT, SIG_DFL);
        ::signal(SIGTERM, SIG_DFL);
        ::signal(SIGPIPE, SIG_IGN);
        const auto before = open_fd_count();
        const int result = run(options, signals);
        // The MPP runtime logs through syslog after the first encoder opens.
        // Release its process-wide logging socket before the shutdown snapshot.
        ::closelog();
        EV_LOG_INFO("ipc_fds before=", before, " after=", open_fd_count());
        return result;
    } catch (const std::exception& error) {
        EV_LOG_ERROR(error.what());
        return EXIT_FAILURE;
    }
}
