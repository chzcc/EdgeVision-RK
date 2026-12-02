#include "common/logger.hpp"

#include <chrono>
#include <csignal>
#include <cstdlib>
#include <thread>

// 退出状态和信号处理函数只在当前编译单元使用。
namespace {

// 0 表示尚未收到退出请求，信号处理函数只写入信号值。
volatile std::sig_atomic_t shutdown_signal = 0;

void handle_shutdown(int signal) {
    shutdown_signal = signal;
}

}  // namespace

int main() {
    if (std::signal(SIGINT, handle_shutdown) == SIG_ERR ||
        std::signal(SIGTERM, handle_shutdown) == SIG_ERR) {
        EV_LOG_ERROR("Failed to register shutdown signal handlers");
        return EXIT_FAILURE;
    }

    EV_LOG_INFO("EdgeVision-RK started");
    // 定期检查退出标志，休眠避免循环空转占用 CPU。
    while (shutdown_signal == 0) {
        std::this_thread::sleep_for(std::chrono::milliseconds(50));
    }

    // 在主流程中读取一次信号值，并记录退出原因。
    const auto signal = shutdown_signal;
    EV_LOG_INFO("EdgeVision-RK stopped after ", signal == SIGINT ? "SIGINT" : "SIGTERM");
    return EXIT_SUCCESS;
}
