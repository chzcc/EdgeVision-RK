#pragma once

#include <sstream>
#include <string_view>
#include <utility>

namespace ev {

enum class LogLevel { Info, Warn, Error, Debug };

namespace detail {
// 由 logger.cpp 补齐日志前缀，并在互斥锁保护下输出整条日志。
void write_log(LogLevel level, std::string_view file, int line, std::string_view message);
}  // namespace detail

// Args 是正文参数的类型包，args 是与之对应的实参包。
template <typename... Args>
void log(LogLevel level, const char* file, int line, Args&&... args) {
    // 每次调用都有独立的字符串流，用于拼接正文。
    std::ostringstream message;
    // 折叠表达式依次写入每个参数，forward 保留参数的值类别。
    ((message << std::forward<Args>(args)), ...);
    detail::write_log(level, file, line, message.str());
}

}  // namespace ev

// 宏固定日志级别，传入调用处的文件名、行号和正文参数。
#define EV_LOG_INFO(...) ::ev::log(::ev::LogLevel::Info, __FILE__, __LINE__, __VA_ARGS__)
#define EV_LOG_WARN(...) ::ev::log(::ev::LogLevel::Warn, __FILE__, __LINE__, __VA_ARGS__)
#define EV_LOG_ERROR(...) ::ev::log(::ev::LogLevel::Error, __FILE__, __LINE__, __VA_ARGS__)
#define EV_LOG_DEBUG(...) ::ev::log(::ev::LogLevel::Debug, __FILE__, __LINE__, __VA_ARGS__)
