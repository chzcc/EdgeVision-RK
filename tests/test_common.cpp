#include "common/frame_buffer.hpp"
#include "common/logger.hpp"
#include "common/scoped_timer.hpp"

#include <array>
#include <chrono>
#include <cstdlib>
#include <future>
#include <iostream>
#include <memory>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace {

class LogCapture {
public:
    // 把 std::clog 临时重定向到内存流，析构时恢复原输出。
    LogCapture() : previous_(std::clog.rdbuf(buffer_.rdbuf())) {}
    ~LogCapture() { std::clog.rdbuf(previous_); }

    LogCapture(const LogCapture&) = delete;
    LogCapture& operator=(const LogCapture&) = delete;

    std::string output() const { return buffer_.str(); }

private:
    std::ostringstream buffer_;
    std::streambuf* previous_;
};

// 断言失败时携带原因抛出异常，由 main 报告测试失败。
void expect(bool condition, const char* message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

void test_logger() {
    constexpr int worker_count = 6;
    constexpr int messages_per_worker = 40;
    LogCapture capture;
    std::vector<std::future<void>> workers;
    workers.reserve(worker_count);
    // 每个并发任务按值保存自己的编号，并按序写出消息。
    for (int worker = 0; worker < worker_count; ++worker) {
        workers.emplace_back(std::async(std::launch::async, [worker] {
            for (int message = 0; message < messages_per_worker; ++message) {
                EV_LOG_INFO("worker=", worker, " message=", message);
            }
        }));
    }
    // get 等待任务完成，并把任务抛出的异常传回测试线程。
    for (auto& worker : workers) {
        worker.get();
    }
    EV_LOG_WARN("warning message");
    EV_LOG_ERROR("error message");
    EV_LOG_DEBUG("debug message");

    // 逐行校验日志格式，并提取级别和正文以供后面的断言使用。
    const std::regex record(
        R"(^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\]\[([A-Z]+)\]\[[^\]]+\]\[test_common\.cpp:[1-9]\d*\] (.+)$)");
    const std::regex worker_message(R"(^worker=(\d+) message=(\d+)$)");
    std::istringstream lines(capture.output());
    // 不同线程可以交错输出，每个线程自己的消息序号应依次递增。
    std::array<int, worker_count> next_message{};
    std::string line;
    for (int index = 0; index < worker_count * messages_per_worker; ++index) {
        expect(static_cast<bool>(std::getline(lines, line)), "Concurrent log record is missing");
        std::smatch fields;
        expect(std::regex_match(line, fields, record), "Concurrent log record is malformed");
        const std::string payload = fields[2].str();
        std::smatch ids;
        expect(fields[1] == "INFO" && std::regex_match(payload, ids, worker_message),
               "Concurrent log record has an invalid level or message");
        const int worker = std::stoi(ids[1].str());
        expect(worker >= 0 && worker < worker_count, "Concurrent log record has an invalid worker ID");
        expect(std::stoi(ids[2].str()) == next_message[worker], "Worker log records are out of order");
        ++next_message[worker];
    }
    for (const int count : next_message) {
        expect(count == messages_per_worker, "Concurrent log record count differs by worker");
    }
    // 并发 INFO 检查完后，逐条核对其余三个日志级别和正文。
    const std::array<const char*, 3> levels{"WARN", "ERROR", "DEBUG"};
    const std::array<const char*, 3> messages{"warning message", "error message", "debug message"};
    for (std::size_t index = 0; index < levels.size(); ++index) {
        expect(static_cast<bool>(std::getline(lines, line)), "Log level test record is missing");
        std::smatch fields;
        expect(std::regex_match(line, fields, record) && fields[1] == levels[index] &&
                   fields[2] == messages[index],
               "Log level test record is malformed");
    }
    expect(!std::getline(lines, line), "Logger produced extra records");
}

void test_scoped_timer() {
    using namespace std::chrono;
    constexpr auto sleep_time = milliseconds(5);
    int calls = 0;
    ev::ScopedTimer::Duration elapsed{};
    const auto before = steady_clock::now();
    // 用独立作用域触发析构，回调将耗时和调用次数写回测试变量。
    {
        const ev::ScopedTimer timer("callback timer", [&](ev::ScopedTimer::Duration value) {
            elapsed = value;
            ++calls;
        });
        std::this_thread::sleep_for(sleep_time);
        expect(calls == 0, "Timer callback ran before destruction");
    }
    // 用 sleep_time 和外层实测时长给耗时设上下界，容许调度延迟。
    const auto total = duration_cast<ev::ScopedTimer::Duration>(steady_clock::now() - before);
    expect(calls == 1, "Timer did not report exactly once");
    expect(elapsed >= sleep_time && elapsed <= total, "Timer duration is outside the observed bounds");

    // 省略回调时，通过捕获到的内容检查默认日志路径。
    LogCapture capture;
    { const ev::ScopedTimer timer("default timer"); }
    expect(capture.output().find("default timer took ") != std::string::npos,
           "Timer did not log when no callback was provided");
}

void test_frame_buffer() {
    int releases = 0;
    auto frame = std::make_shared<ev::FrameBuffer>();
    expect(frame->frame_id == 0 && frame->channel_id == 0 && frame->timestamp_us == 0 &&
               frame->width == 0 && frame->height == 0 && frame->hor_stride == 0 &&
               frame->ver_stride == 0 && frame->format == ev::PixelFormat::NV12 &&
               frame->dma_fd == -1 && frame->virt_addr == nullptr && frame->size == 0 && !frame->release_cb,
           "FrameBuffer defaults differ from the architecture contract");
    // 用计数模拟归还缓冲区，检查最后一个共享持有者放手时恰好调用一次。
    frame->release_cb = [&] { ++releases; };
    auto consumer = frame;
    frame.reset();
    expect(releases == 0, "FrameBuffer was released while still shared");
    consumer.reset();
    expect(releases == 1, "FrameBuffer destruction did not release exactly once");

    const ev::FrameBuffer no_callback;
    expect(!no_callback.release_cb, "Default FrameBuffer has a release callback");
}

}  // namespace

int main() {
    // 一个测试程序运行三组检查，CTest 根据进程退出码判断结果。
    try {
        test_logger();
        test_scoped_timer();
        test_frame_buffer();
    } catch (const std::exception& error) {
        std::cerr << "test_common: " << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
