#pragma once

#include "common/logger.hpp"

#include <chrono>
#include <functional>
#include <string>
#include <utility>

namespace ev {

class ScopedTimer {
public:
    // 统一用微秒报告耗时，回调接收带单位的时长。
    using Duration = std::chrono::microseconds;
    using Callback = std::function<void(Duration)>;

    // 构造时记录计时起点。
    explicit ScopedTimer(std::string label, Callback callback = {})
        : label_(std::move(label)),
          callback_(std::move(callback)),
          start_(Clock::now()) {}

    ~ScopedTimer() noexcept {
        // 析构时用结束时间减去起点，再换算为微秒。
        const auto elapsed = std::chrono::duration_cast<Duration>(Clock::now() - start_);
        try {
            if (callback_) {
                callback_(elapsed);
                return;
            }

            // 调用方未提供回调时，通过日志报告耗时。
            EV_LOG_DEBUG(label_, " took ", elapsed.count(), " us");
        } catch (...) {
            // 回调或日志的异常不能从析构函数传播。
        }
    }

    // 拷贝会让两个计时器各自析构并报告同一次计时。
    ScopedTimer(const ScopedTimer&) = delete;
    ScopedTimer& operator=(const ScopedTimer&) = delete;

private:
    using Clock = std::chrono::steady_clock;

    std::string label_;
    Callback callback_;
    Clock::time_point start_;
};

}  // namespace ev
