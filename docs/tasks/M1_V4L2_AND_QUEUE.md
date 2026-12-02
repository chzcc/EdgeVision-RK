# 任务书 M1：纯 C++ V4L2 采集与高并发有界队列

> **状态**：进行中（M0 已评审通过）  
> **预计耗时**：5–7 天  
> **确认拓扑**：鲁班猫 1N（RK3566，IMX415 接 `/dev/video0`）采集，鲁班猫 4（RK3588S）处理，两板 `eth0` 千兆直连。

---

## 1. 任务目标

1. 在 `src/common/` 实现高并发、线程安全的 **有界阻塞队列 `BoundedQueue<T>`**（支持满时丢弃最旧帧 Drop-Oldest 策略与优雅停止 `stop()`）。
2. 在 `src/capture/` 实现纯 C++17 RAII 封装的 **`V4l2Camera`**（脱离 OpenCV `VideoCapture`），支持 `MMAP` 映射与 `VIDIOC_EXPBUF` 导出 DMABUF fd，利用 `FrameBuffer::release_cb` 实现**帧对象析构时自动 `VIDIOC_QBUF` 归还内核缓冲队列**。
3. 在 **鲁班猫 1N** 上实测跑通 `IMX415 (/dev/video0, 1920x1080 NV12)` 采集 → `BoundedQueue` → 消费线程（统计实时 FPS + 采样保存 NV12 帧），并在 **ASan 开启** 条件下验证零内存泄漏、零 fd 泄漏。
4. 将两块板子的 `eth0` 直连静态 IP 持久化（推荐 1N：`192.168.10.1/24`，鲁班猫 4：`192.168.10.2/24`），并记录到 `docs/ENV_REPORT.md`。

---

## 2. 接口契约与设计要求

### 2.1 `src/common/bounded_queue.hpp`
* 模板类 `ev::BoundedQueue<T>`，构造参数 `std::size_t capacity`（`capacity > 0`）。
* 策略枚举：`enum class OverflowPolicy { DropOldest, Block };`（默认 `DropOldest`，端侧实时视频防延迟堆积）。
* 核心接口：
  * `bool push(T item)`：队列停止返回 `false`；`DropOldest` 模式下队列满时弹出队头再入队，并累计丢帧计数 `dropped_count()`。
  * `bool pop(T& out)`：队列空时阻塞等待；队列已停止且为空时返回 `false`。
  * `void stop()`：置位停止标志并 `notify_all()`，唤醒所有阻塞的 `push`/`pop`。
  * `std::size_t size() const`、`std::uint64_t dropped_count() const`。

### 2.2 `src/capture/v4l2_camera.hpp` & `src/capture/v4l2_camera.cpp`
* 配置结构体 `ev::V4l2CameraConfig`：
  * `std::string device = "/dev/video0";`
  * `int width = 1920;`
  * `int height = 1080;`
  * `int buffer_count = 4;`
  * `int channel_id = 0;`
  * `bool export_dmabuf = true;`（尝试 `VIDIOC_EXPBUF` 导出 DMABUF fd，若驱动不支持则降级为 `dma_fd = -1` 并打印 WARN 日志）
* 类 `ev::V4l2Camera`（禁用拷贝，RAII 管理 `fd`、`mmap` 内存、DMABUF fd 与采集线程）：
  * `bool open()`：打开设备（`O_RDWR | O_NONBLOCK`）→ `VIDIOC_QUERYCAP` → `VIDIOC_S_FMT`（`V4L2_PIX_FMT_NV12`，回读实际 `width/height/bytesperline/sizeimage` 并写入 `hor_stride`）→ `VIDIOC_REQBUFS` → `VIDIOC_QUERYBUF` + `mmap` + 可选 `VIDIOC_EXPBUF` → 全部 `VIDIOC_QBUF`。
  * `bool start()`：`VIDIOC_STREAMON`。
  * `std::shared_ptr<FrameBuffer> grab(int timeout_ms = 1000)`：使用 `poll()` 等待可读（避免阻塞导致无法响应退出信号）→ `VIDIOC_DQBUF` → 构造 `FrameBuffer`，**在 `release_cb` 中线程安全地执行 `VIDIOC_QBUF` 将该 buffer 归还驱动**。
  * `void stop()` & `~V4l2Camera()`：安全停止流（`VIDIOC_STREAMOFF`）、关闭所有 DMABUF fd、`munmap`、关闭设备 `fd`。
  * **关键安全性要求**：若消费端仍持有某个 `FrameBuffer`，而此时 `V4l2Camera` 已经停止或析构，`release_cb` 不能访问悬空指针（建议用 `std::shared_ptr` / `std::weak_ptr` 管理底层缓冲池生命周期！这是非常经典的现代 C++ 面试考点）。

### 2.3 CMake 与可执行程序
* `CMakeLists.txt`：
  * 新增选项 `option(EV_BUILD_CAPTURE "Build V4L2 capture module (Linux)" ON)`（仅 Linux 下启用）。
  * 新增静态库 `ev_capture`（链接 `ev_common`）。
  * 新增独立演示工具 `ev_capture_demo`（位于 `src/capture/capture_demo.cpp`）：
    * 支持命令行参数：`--device /dev/video0 --width 1920 --height 1080 --frames 150 --dump /tmp/m1_sample.nv12`
    * 内部启动 **采集线程 → `BoundedQueue<std::shared_ptr<FrameBuffer>>` → 消费线程**，每秒打印一次实时 FPS、队列长度、丢帧数与单帧采集耗时；收到 `SIGINT`/`SIGTERM` 或达到 `--frames` 后优雅退出。

### 2.4 单元测试 (`tests/test_queue.cpp`)
* 测试 `BoundedQueue`：
  1. 单线程 FIFO 顺序正确性；
  2. `DropOldest` 满队丢弃最旧元素且 `dropped_count()` 准确；
  3. 多生产者-多消费者并发压测（无死锁、无数据竞争）；
  4. `stop()` 唤醒阻塞中的 `pop()` 并正常退出。

---

## 3. 验收标准（Definition of Done）

1. **双板 `eth0` 持久化**：重启或复验后，1N 与鲁班猫 4 可直接通过持久化静态 IP 双向 `ping`，RTT < 2 ms，已更新到 `docs/ENV_REPORT.md`。
2. **单元测试全绿**：在鲁班猫 4 与鲁班猫 1N（至少在 1N 上连同 `ev_capture` 编译）开启 `EV_ENABLE_ASAN=ON` 编译 **0 警告**，`ctest` 全部通过（含 `test_common` 与 `test_queue`），**0 ASan 报错**。
3. **1N 实机 IMX415 采集验收**：
   * 在鲁班猫 1N 上运行 `./build/ev_capture_demo --device /dev/video0 --width 1920 --height 1080 --frames 150 --dump /tmp/m1_sample.nv12`（开启 ASan）：
     * 稳定输出 ~15 FPS（与当前 IMX415 overlay 帧率一致），`dma_fd >= 0`（记录是否成功导出 DMABUF）；
     * `m1_sample.nv12` 大小为 `3,110,400` 字节，转 JPG 画面清晰正常；
     * 运行结束及中途按 `Ctrl+C` 均能优雅退出，**0 ASan 泄漏报告**，退出码 `0`。
4. **学习沉淀**：请 Codex 在实现 `V4l2Camera` 的 `release_cb` 生命周期管理（`weak_ptr` 防悬空）和 `BoundedQueue` 条件变量防虚假唤醒时，简短讲解核心原理。
