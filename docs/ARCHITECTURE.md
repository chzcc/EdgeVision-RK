# EdgeVision-RK 系统架构与编码规范

本文档定义模块边界、核心数据抽象与 C++17 工程约束，确保后续各里程碑代码风格统一、易于测试、避免返工。

---

## 1. 分层与模块划分

```text
src/
├── common/         # 无硬件依赖：Logger, ScopedTimer, FrameBuffer, BoundedQueue, ThreadPool
├── capture/        # 输入源层：IFrameSource 接口, V4l2Camera (IMX415), RtspSource (M4)
├── preprocess/     # 预处理层：RgaProcessor (NV12->RGB, Letterbox, DMABUF)
├── inference/      # 推理层：RknnEngine (单核/3核), YoloPostProcess (NMS), ByteTrack (M4)
├── output/         # 输出层：OsdDrawer, MppEncoder, RtspServer, MqttReporter (M4)
└── main.cpp        # 流水线装配、信号处理 (SIGINT/SIGTERM 优雅退出)、指标汇总
```

### 模块解耦原则
1. **统一帧抽象 (`FrameBuffer`)**：采集、预处理、推理、编码之间只传递 `std::shared_ptr<FrameBuffer>`，禁止裸指针跨线程传递。
2. **禁止在核心主链路使用 CPU 拷贝**：
   * 优先使用 **DMABUF fd** 在 `V4L2 / MPP` ↔ `RGA` ↔ `RKNN` 之间流转；
   * 必须考虑硬件对齐参数：`hor_stride`（行步长，通常 16 字节对齐）与 `ver_stride`。
3. **输入源抽象 (`IFrameSource`)**：本地 IMX415 与网络 RTSP 流实现统一接口，便于 M4 无缝扩展多路输入。

---

## 2. 核心数据结构契约（供实现参考）

```cpp
namespace ev {

enum class PixelFormat {
    NV12,
    RGB888,
    BGR888
};

struct FrameBuffer {
    uint64_t frame_id = 0;
    int channel_id = 0;          // 0: 本地 IMX415, 1..N: 来自鲁班猫 1N 的 RTSP 流
    int64_t timestamp_us = 0;    // steady_clock 微秒时间戳（用于端到端延迟统计）

    int width = 0;
    int height = 0;
    int hor_stride = 0;          // RGA / MPP 对齐后的宽
    int ver_stride = 0;          // RGA / MPP 对齐后的高
    PixelFormat format = PixelFormat::NV12;

    int dma_fd = -1;             // DMABUF 文件描述符，-1 表示非 DMABUF
    void* virt_addr = nullptr;   // 虚拟地址（按需映射）
    size_t size = 0;

    // 释放回调：析构时自动归还 V4L2 buffer / MPP buffer / 内存池
    std::function<void()> release_cb;
    ~FrameBuffer() { if (release_cb) release_cb(); }
};

} // namespace ev
```

---

## 3. 线程模型（目标态 M3–M4）

```text
[Capture Thread x N] ──(BoundedQueue: DropOldest)──► [Preprocess + Dispatch]
                                                            │
                           ┌────────────────────────────────┼────────────────────────────────┐
                           ▼                                ▼                                ▼
                  [NPU Core 0 Worker]              [NPU Core 1 Worker]              [NPU Core 2 Worker]
                           └────────────────────────────────┼────────────────────────────────┘
                                                            ▼
                                           [Reorder / Track / OSD Thread]
                                                            │
                                           ┌────────────────┴────────────────┐
                                           ▼                                 ▼
                                  [MPP Encode + RTSP]                 [MQTT Reporter]
```

* **背压策略（Backpressure）**：实时视频分析场景，采集队列满时采用 **丢弃最旧帧（Drop-Oldest）**，严禁无界堆积导致 OOM 或延迟爆炸。
* **保序策略**：3 核 NPU 并发推理时，通过 `frame_id` 在跟踪/编码前做轻量重排或按通道顺序消费，避免画面回跳。

---

## 4. C++17 与 CMake 工程规范

1. **编译器标准**：`C++17`，开启 `-Wall -Wextra`；调试构建支持 `-DEV_ENABLE_ASAN=ON`（启用 AddressSanitizer）。
2. **RAII 强制要求**：所有系统句柄（`fd`、`mmap`、`rknn_context`、`MppCtx`）必须封装在禁用拷贝（`= delete`）、支持移动或由 `std::unique_ptr` 自定义删除器管理的类中。
3. **优雅退出**：`main.cpp` 必须捕获 `SIGINT` / `SIGTERM`，通知所有队列 `stop()`、唤醒阻塞线程并 `join()`，保证析构函数全部执行完毕。
4. **现代 CMake**：禁止使用全局 `include_directories()` / `link_libraries()`，统一使用 `target_include_directories`、`target_link_libraries`、`target_compile_options`。
5. **单元测试**：`common/` 下的纯 C++ 组件（`BoundedQueue`、`ThreadPool`、`ScopedTimer`）必须在 `tests/` 下有独立可运行的测试，不依赖板端硬件即可验证。
