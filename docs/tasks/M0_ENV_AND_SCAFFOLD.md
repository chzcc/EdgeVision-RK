# 任务书 M0：环境验证与工程骨架搭建

> **状态**：待执行  
> **预计耗时**：1–2 天  
> **前置条件**：鲁班猫 4（RK3588S）、鲁班猫 1N（RK3566）、野火 IMX415 模组已就绪

---

## 1. 任务目标

1. 完成 **鲁班猫 4 + 野火 IMX415** 硬件链路摸底，确保能通过命令行稳定采集正常画面。
2. 摸清两块板子的系统环境、网络互通状态以及 RK3588S 硬件加速库（`librga` / `librknnrt` / `librockchip_mpp`）的安装路径。
3. 在 `EdgeVision-RK/` 下搭建干净的 **现代 CMake (C++17) 工程骨架**，完成 `Logger` 和 `ScopedTimer` 基础组件并跑通单元测试。

---

## 2. 执行清单（交给开发者 + Codex）

### Part A：硬件与系统环境摸底（板端执行并记录输出）

在 **鲁班猫 4** 上执行以下命令并记录结果（建议把关键输出整理到 `docs/ENV_REPORT.md`）：

1. **系统与内核版本**
   ```bash
   uname -a
   cat /etc/os-release
   g++ --version && cmake --version
   ```
2. **验证 IMX415 驱动加载与 Media 拓扑**
   ```bash
   dmesg | grep -iE "imx415|rkisp|cif"
   media-ctl -p -d /dev/media0
   v4l2-ctl --list-devices
   ```
   * 确认 `rkisp_mainpath`（或 `rkisp_selfpath`）对应的 `/dev/videoX` 节点号。
   * 确认 `rkaiq_3A_server` 是否在运行（`ps aux | grep rkaiq`）。
3. **验证 IMX415 命令行抓图（NV12）**
   ```bash
   # 将 /dev/videoX 替换为实际主/副码流节点，先测 1920x1080 NV12
   v4l2-ctl -d /dev/videoX --set-fmt-video=width=1920,height=1080,pixelformat=NV12 \
     --stream-mmap=3 --stream-skip=10 --stream-to=/tmp/test_1080p.nv12 --stream-count=1 --stream-poll
   ls -lh /tmp/test_1080p.nv12
   ```
   * 理论大小应为 `1920 * 1080 * 3 / 2 = 3110400` 字节（约 3.0 MB）；用 FFmpeg 或 YUV 查看器转成 JPG 确认画面不偏绿、不过曝。
4. **检查 RK3588S 硬件库是否存在**
   ```bash
   ldconfig -p | grep -iE "rga|rknn|rockchip_mpp|opencv"
   find /usr/include /usr/local/include -maxdepth 3 -iname "*rga*" -o -iname "*rknn*" -o -iname "*mpp*" 2>/dev/null
   ```
5. **验证鲁班猫 1N 网络互通**
   * 记录鲁班猫 4 与鲁班猫 1N 的局域网 IP，确认双向 `ping` 延迟 < 2ms，且 1N 上已安装 `ffmpeg`（或记录系统版本）。

---

### Part B：CMake 工程骨架与基础模块编码（Codex 协助编写）

严格遵循 `docs/ARCHITECTURE.md` 规范，创建以下文件：

1. **顶层 `CMakeLists.txt`**：
   * 要求 `cmake_minimum_required(VERSION 3.16)`，标准 `C++17`。
   * 提供选项：`option(EV_ENABLE_ASAN "Enable AddressSanitizer" OFF)`、`option(EV_BUILD_TESTS "Build unit tests" ON)`。
   * 按模块化组织：`ev_common` 静态库 + 主程序 `edge_vision`。
2. **`src/common/logger.hpp`（或 `.hpp/.cpp`）**：
   * 线程安全轻量日志宏：`EV_LOG_INFO`、`EV_LOG_WARN`、`EV_LOG_ERROR`、`EV_LOG_DEBUG`。
   * 输出格式包含：`[时间戳][级别][线程ID][文件名:行号] 内容`。
3. **`src/common/scoped_timer.hpp`**：
   * 基于 `std::chrono::steady_clock` 的 RAII 耗时统计类，析构时自动打印或回调耗时（单位 `ms` / `us`）。
4. **`src/common/frame_buffer.hpp`**：
   * 按 `docs/ARCHITECTURE.md` 第 2 节定义 `ev::PixelFormat` 与 `ev::FrameBuffer`。
5. **`src/main.cpp`**：
   * 注册 `SIGINT` / `SIGTERM` 信号处理，打印启动日志并正常退出。
6. **`tests/test_common.cpp`**：
   * 测试多线程并发写 `Logger` 无乱序崩溃、测试 `ScopedTimer` 计时误差合理、测试 `FrameBuffer` 析构时正确触发 `release_cb`。

---

## 3. 验收标准（Definition of Done）

完成以下全部条目后，将 `docs/ENV_REPORT.md` 与编译运行结果反馈给我，我来做 Code Review 并发布 **M1 任务书**：

- [ ] `docs/ENV_REPORT.md` 已记录两块板子的系统、内核、IP、IMX415 对应 `/dev/videoX` 节点以及 RGA/RKNN/MPP 库路径。
- [ ] IMX415 通过 `v4l2-ctl` 抓取的 NV12 画面转图后显示正常。
- [ ] 在鲁班猫 4（或交叉编译环境）执行：
  ```bash
  cmake -B build -DEV_ENABLE_ASAN=ON -DEV_BUILD_TESTS=ON
  cmake --build build -j$(nproc)
  ctest --test-dir build --output-on-failure
  ```
  全部编译通过且 `ctest` 100% 通过，**0 警告、0 ASan 报错**。
