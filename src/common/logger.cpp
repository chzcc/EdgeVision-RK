#include "common/logger.hpp"

#include <chrono>
#include <ctime>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <thread>

namespace ev {
namespace {

// 将级别枚举转换成日志中显示的文字。
std::string_view level_name(LogLevel level) {
    switch (level) {
        case LogLevel::Info: return "INFO";
        case LogLevel::Warn: return "WARN";
        case LogLevel::Error: return "ERROR";
        case LogLevel::Debug: return "DEBUG";
    }
    return "UNKNOWN";
}

}  // namespace

void detail::write_log(LogLevel level, std::string_view file, int line, std::string_view message) {
    using namespace std::chrono;

    // 各线程共用一把锁，从格式化到写完一整行都在锁内。
    static std::mutex output_mutex;
    const std::lock_guard<std::mutex> lock(output_mutex);

    // 一次读取系统时间，再拆成整秒和毫秒，确保两部分来自同一时间点。
    const auto now = system_clock::now();
    const auto whole_seconds = floor<seconds>(now);
    const auto millis = duration_cast<milliseconds>(now - whole_seconds).count();
    const std::time_t time = system_clock::to_time_t(whole_seconds);

    // 将整秒转成本地日历时间，结果写入本次调用自己的 tm 对象。
    std::tm calendar{};
#ifdef _WIN32
    ::localtime_s(&calendar, &time);
#else
    ::localtime_r(&time, &calendar);
#endif

    // 跳过目录部分，只显示文件名，兼容 Linux 和 Windows 路径。
    const auto separator = file.find_last_of("/\\");
    if (separator != std::string_view::npos) {
        file.remove_prefix(separator + 1);
    }

    // 按时间、级别、线程、调用位置和正文的顺序拼成一整行。
    std::ostringstream record;
    record << '[' << std::put_time(&calendar, "%Y-%m-%d %H:%M:%S")
           << '.' << std::setfill('0') << std::setw(3) << millis << "]["
           << level_name(level) << "][" << std::this_thread::get_id() << "]["
           << file << ':' << line << "] " << message;
    std::clog << record.str() << std::endl;  // 换行并立即刷新日志流。
}

}  // namespace ev
