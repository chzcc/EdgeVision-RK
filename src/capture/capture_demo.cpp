#include "capture/v4l2_camera.hpp"
#include "common/bounded_queue.hpp"
#include "common/logger.hpp"

#include <pthread.h>
#include <signal.h>

#include <atomic>
#include <cerrno>
#include <charconv>
#include <chrono>
#include <cstdlib>
#include <fstream>
#include <future>
#include <iomanip>
#include <iostream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>

namespace {

using Clock = std::chrono::steady_clock;
// 两个线程传递帧的共享指针，像素仍在原来的 V4L2 缓冲区中。
using FrameQueue = ev::BoundedQueue<std::shared_ptr<ev::FrameBuffer>>;

struct Options {
    ev::V4l2CameraConfig camera;
    std::uint64_t frames = 0;
    std::string dump;
    bool help = false;
};

template <typename T>
T parse_number(std::string_view value, std::string_view option) {
    T result{};
    const auto end = value.data() + value.size();
    const auto parsed = std::from_chars(value.data(), end, result);
    if (parsed.ec != std::errc{} || parsed.ptr != end || result < T{}) {
        throw std::invalid_argument("Invalid value for " + std::string(option));
    }
    return result;
}

Options parse_options(int argc, char* argv[]) {
    // 先使用 V4l2CameraConfig 的默认值，再用传入的选项逐项覆盖。
    Options options;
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
            options.camera.width = parse_number<int>(value, name);
        } else if (name == "--height") {
            options.camera.height = parse_number<int>(value, name);
        } else if (name == "--frames") {
            options.frames = parse_number<std::uint64_t>(value, name);
        } else if (name == "--dump") {
            options.dump = value;
        } else {
            throw std::invalid_argument("Unknown option " + std::string(name));
        }
        if (value.empty() || options.camera.width == 0 || options.camera.height == 0) {
            throw std::invalid_argument("Invalid value for " + std::string(name));
        }
    }
    return options;
}

void dump_frame(const std::string& path, const ev::FrameBuffer& frame) {
    std::ofstream file(path, std::ios::binary | std::ios::trunc);
    if (!file) {
        throw std::runtime_error("Could not open NV12 dump " + path);
    }

    auto row = static_cast<const char*>(frame.virt_addr);
    const auto stride = static_cast<std::size_t>(frame.hor_stride);
    // 每次按行步长跳到下一行，只写可见宽度的字节，跳过行末填充。
    for (int y = 0; y < frame.height; ++y, row += stride) {
        file.write(row, frame.width);
    }
    // UV 从 Y 的全部存储行之后开始。NV12 的 UV 行数是可见 Y 行数的一半。
    row = static_cast<const char*>(frame.virt_addr) + stride * frame.ver_stride;
    for (int y = 0; y < frame.height / 2; ++y, row += stride) {
        file.write(row, frame.width);
    }
    file.close();
    if (!file) {
        throw std::runtime_error("Could not write NV12 dump " + path);
    }
    const auto bytes = static_cast<std::uint64_t>(frame.width) * frame.height * 3 / 2;
    EV_LOG_INFO("Saved ", frame.width, 'x', frame.height, " NV12 to ", path, " bytes=", bytes,
                " frame_id=", frame.frame_id);
}

struct CaptureStats {
    std::uint64_t count = 0;
    std::uint64_t dma_count = 0;
    double seconds = 0;
};

// 采集线程从驱动拿帧，统计等待与取帧用时，再把帧交给消费者。
CaptureStats capture_frames(ev::V4l2Camera& camera, FrameQueue& queue, std::uint64_t limit,
                            const std::atomic<bool>& cancelled) {
    CaptureStats total;
    const auto started = Clock::now();
    auto last_report = started;
    std::uint64_t interval_frames = 0;
    double interval_grab_ms = 0;
    while (!cancelled.load() && (limit == 0 || total.count < limit)) {
        const auto before = Clock::now();
        // 最多等 200 ms。没有拿到帧时，下面会区分流是否已经停止。
        auto frame = camera.grab(200);
        const auto now = Clock::now();
        if (frame) {
            if (total.count == 0) {
                EV_LOG_INFO("First frame ", frame->width, 'x', frame->height, " stride=", frame->hor_stride,
                            " bytes=", frame->size, " dma_fd=", frame->dma_fd);
            }
            ++total.count;
            total.dma_count += frame->dma_fd >= 0;
            ++interval_frames;
            interval_grab_ms += std::chrono::duration<double, std::milli>(now - before).count();
            // 移交 shared_ptr。队列已停止会返回 false，采集线程随即结束。
            if (!queue.push(std::move(frame))) {
                break;
            }
        } else if (!camera.is_streaming() && !cancelled.load()) {
            throw std::runtime_error("V4L2 stream stopped during capture");
        }

        const auto elapsed = std::chrono::duration<double>(now - last_report).count();
        if (elapsed >= 1.0) {
            const auto avg_grab_ms = interval_frames == 0 ? 0 : interval_grab_ms / interval_frames;
            EV_LOG_INFO(std::fixed, std::setprecision(2), "fps=", interval_frames / elapsed,
                        " queue=", queue.size(), " dropped=", queue.dropped_count(), " grab_ms=", avg_grab_ms);
            last_report = now;
            interval_frames = 0;
            interval_grab_ms = 0;
        }
    }
    total.seconds = std::chrono::duration<double>(Clock::now() - started).count();
    return total;
}

int run(const Options& options, const sigset_t& signals) {
    ev::V4l2Camera camera(options.camera);
    // open() 失败时 || 短路。相机成功开流后才创建队列和工作线程。
    if (!camera.open() || !camera.start()) {
        return EXIT_FAILURE;
    }

    // 默认申请 4 个驱动缓冲区，应用队列最多占 2 个，给消费中的帧和下一次取帧各留一个。
    FrameQueue queue(static_cast<std::size_t>(options.camera.buffer_count - 2));
    std::atomic<bool> cancelled{false};
    // 通知生产者结束循环，再分别唤醒在队列和相机上等待的工作线程。
    const auto stop = [&] {
        cancelled.store(true);
        queue.stop();
        camera.stop();
    };

    // 消费者在空队列上等待，被唤醒后取帧，直到队列停止并排空。
    auto consumer = std::async(std::launch::async, [&] {
        try {
            std::uint64_t count = 0;
            std::shared_ptr<ev::FrameBuffer> frame;
            while (queue.pop(frame)) {
                ++count;
                // 首帧留给短时运行，第 15 帧覆盖样图，给摄像头一点启动时间。
                if (!options.dump.empty() && (count == 1 || count == 15)) {
                    dump_frame(options.dump, *frame);
                }
                // 当前帧已用完。最后一个引用消失时，析构会触发 V4L2 的释放回调。
                frame.reset();
            }
            return count;
        } catch (...) {
            stop();
            throw;
        }
    });

    try {
        auto producer = std::async(std::launch::async, [&] {
            return capture_frames(camera, queue, options.frames, cancelled);
        });
        int signal = 0;
        int wait_error = 0;
        // 主线程等生产者达到帧数上限，也用 sigtimedwait 接收 Ctrl+C 或 SIGTERM。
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
        // 等两个工作任务结束并取回统计。工作线程抛出的异常也会通过 get() 传回。
        const auto stats = producer.get();
        const auto consumed = consumer.get();
        if (wait_error != 0) {
            throw std::system_error(wait_error, std::generic_category(), "sigtimedwait");
        }
        if (signal != 0) {
            EV_LOG_INFO("Received ", signal == SIGINT ? "SIGINT" : "SIGTERM", ", workers joined");
        }
        EV_LOG_INFO(std::fixed, std::setprecision(2), "Captured=", stats.count, " consumed=", consumed,
                    " dropped=", queue.dropped_count(), " DMA-BUF frames=", stats.dma_count,
                    " average_fps=", stats.seconds > 0 ? stats.count / stats.seconds : 0);
    } catch (...) {
        stop();
        throw;
    }
    return EXIT_SUCCESS;
}

}  // namespace

int main(int argc, char* argv[]) {
    try {
        const auto options = parse_options(argc, argv);
        if (options.help) {
            std::cout << "Usage: ev_capture_demo [--device PATH] [--width W] [--height H] [--frames N] [--dump PATH]\n"
                         "Use --frames 0 to run until SIGINT or SIGTERM (default).\n";
            return EXIT_SUCCESS;
        }

        // 工作线程继承屏蔽字，退出信号交给主线程同步接收，停止流程在普通线程代码里执行。
        sigset_t signals;
        ::sigemptyset(&signals);
        ::sigaddset(&signals, SIGINT);
        ::sigaddset(&signals, SIGTERM);
        const int error = ::pthread_sigmask(SIG_BLOCK, &signals, nullptr);
        if (error != 0) {
            throw std::system_error(error, std::generic_category(), "pthread_sigmask");
        }
        return run(options, signals);
    } catch (const std::exception& error) {
        EV_LOG_ERROR(error.what());
        return EXIT_FAILURE;
    }
}
