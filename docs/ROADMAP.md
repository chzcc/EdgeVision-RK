# EdgeVision-RK 项目总路线图（M0 → M5）

本路线图将项目拆解为 **6 个可独立运行、可量化验收的里程碑**。每个里程碑既产出可运行代码，也对应嵌入式 Linux + 端侧 AI 求职的核心知识块。

---

## 里程碑总览

| 阶段 | 名称 | 预计周期 | 核心产出 | 重点学习的 C++ / Linux / AI 技能 |
| :--- | :--- | :--- | :--- | :--- |
| **M0** | ✅ 环境验证与工程骨架 | 1–2 天 | 1N+IMX415 出图 + 千兆直连 + CMake/日志/计时器 | Modern CMake、`media-ctl`/`v4l2-ctl`、DTS 基础 |
| **M1** | ✅ V4L2 采集与并发队列 | 1 周 | `BoundedQueue<T>` + `V4l2Camera` RAII（1N 实测）+ `eth0` 静态 IP | RAII、智能指针、移动语义、多线程/条件变量、ASan/TSan |
| **M2** | ✅ RGA 预处理 + RKNN 单核闭环（鲁班猫 4） | 1–2 周 | RGA DMA-BUF 2.79 ms（CPU 12.27 ms）+ INT8 单核 20.4 FPS | C/C++ 混合封装、INT8 量化校准、RGA stride 对齐、NMS |
| **M3** | ✅ 1N 实时推流 + 4 号机三核 NPU 零拷贝与 MPP 闭环 | 2 周 | 关闭 M2 遗留项 + 三核 NPU 池 + 1N MPP/RTSP + 4 号机 30m 端到端闭环 | `rknn_dup_context`、零拷贝、保序、MPP 编解码、RTSP/NV12 OSD |
| **M4** | ✅ 多路边缘分析网关（多流并发 + 跟踪告警） | 1–2 周 | 1N 1 路真机流 + 3 路模拟流 → 4 号机 4 路并发（60 FPS）+ ByteTrack + MQTT | 多路并发架构、DMABUF 零拷贝、多目标跟踪、跨机通信 |
| **M5** | ✅ 性能调优、压测与驱动闭环 | 1 周 | `perf`/A76/`SCHED_FIFO`/NPU 调频对照 + 12h 259 万帧拷机报告 + `IMX415_DRIVER_NOTES.md` | `perf`/GDB/绑核/`SCHED_FIFO`、`devfreq`、V4L2 驱动框架源码 |

---

## 分阶段详细规划与验收标准

### M0：环境验证与工程骨架
* **目标**：确保硬件链路畅通、编译工具链就绪、基础工程规范落地。
* **核心任务**：
  1. 鲁班猫 4 接入野火 IMX415，验证 `media-ctl` 拓扑、`rkaiq_3A_server` 运行及 `v4l2-ctl` 抓取正常 NV12 帧。
  2. 鲁班猫 4 与鲁班猫 1N 局域网互通，确认板端系统版本、内核版本与 `librga` / `librknnrt` / `librockchip_mpp` 可用性。
  3. 搭建现代 CMake 工程（C++17），实现基础日志组件 `Logger` 与 RAII 耗时统计 `ScopedTimer`。
* **验收标准（DoD）**：
  * `v4l2-ctl` 成功抓取 IMX415 NV12 图像且画面亮度/色彩正常。
  * CMake 一键编译通过，ASan 模式下运行基础单元测试零报错。

### M1：纯 C++ V4L2 采集与高并发帧队列
* **目标**：彻底脱离 `cv::VideoCapture`，用现代 C++ 掌控底层摄像头帧缓冲与多线程流转。
* **核心任务**：
  1. 实现 `FrameBuffer` 抽象（支持 CPU 指针与后续 DMABUF fd、宽/高/stride/时间戳/像素格式）。
  2. 实现 `V4l2Camera`（支持 `MMAP` 与 `VIDIOC_EXPBUF` 导出 DMABUF fd，RAII 严格管理 `fd` 与映射内存）。
  3. 实现线程安全有界队列 `BoundedQueue<T>`（支持满时丢弃最旧帧策略，防止延迟累积）。
* **验收标准（DoD）**：
  * 连续采集 1000 帧稳定无丢帧异常，打印实时 FPS，保存采样帧转图验证无花屏。
  * 开启 ASan 运行 5 分钟后 Ctrl+C 优雅退出，**0 内存泄漏、0 fd 泄漏**。

### M2：RGA 硬件预处理 + RKNN 单核 C++ 推理闭环
* **目标**：打通模型导出、量化、硬件预处理和 NPU C++ 推理全链路。
* **核心任务**：
  1. 将 YOLOv8n（或 YOLOv11n）导出 ONNX，使用 `rknn-toolkit2` 分别转换 **FP16** 与 **INT8（带真实场景校准集）** 模型。
  2. 实现 `RgaProcessor`：使用 `librga` 完成 NV12 → RGB888 与 Letterbox 缩放。
  3. 实现 `RknnDetector`：封装 `librknnrt`（优先使用零拷贝 API `rknn_create_mem`/`rknn_set_io_mem`）与纯 C++ NMS 后处理。
* **验收标准（DoD）**：
  * 成功在 IMX415 实时画面上输出正确检测框与类别。
  * 在 `BENCHMARK_TEMPLATE.md` 中记录：**OpenCV CPU vs RGA 预处理耗时对比**、**FP16 vs INT8 推理耗时与效果对比**。

### M3：3 核 NPU 异步线程池 + MPP 硬编码 RTSP 推流
* **目标**：榨干 RK3588S 3 核 NPU 算力并实现低延迟视频流输出。
* **核心任务**：
  1. 实现固定大小 `ThreadPool`，3 个推理 Worker 分别绑定 `RKNN_NPU_CORE_0 / 1 / 2`。
  2. 实现 `MppEncoder`：将渲染检测框后的帧通过硬件编码为 H.264。
  3. 集成轻量 RTSP 推流服务，电脑端 VLC / ffplay 实时拉流查看。
* **验收标准（DoD）**：
  * 电脑端 VLC 实时看到流畅带框画面（目标 1080P ≥ 30 FPS，端到端延迟显著低于软编方案）。
  * 记录 **单核 vs 3 核 NPU 吞吐量（FPS）对比** 与 **CPU 软编码 vs MPP 硬编码 CPU 占用率对比**。

### M4：联动鲁班猫 1N，升级为多路边缘分析网关
* **目标**：构建贴近真实安防/边缘盒子的多路并发分析网关（任务书见 `docs/tasks/M4_MULTISTREAM_AND_TRACKING.md`）。
* **核心任务**：
  1. 鲁班猫 1N 在 `ev_ipc` 真机 IMX415 推流（`cam`）基础上，新增无重编码推流脚本（`-c:v copy`），同时推送 3 路 1080P15 H.264 模拟监控流（`sim1..sim3`）。
  2. 鲁班猫 4 将 `edge_vision` 升级为多路网关（兼容 M3 单路 CLI），4 路独立 `RtspSource` + `MppDecoder`（硬解码 DMA-BUF NV12）共同喂入共享的 **RGA + 3 核 NPU 推理引擎**，配合每路独立背压与 `ReorderBuffer`。
  3. 接入纯 C++17 **ByteTrack** 多目标跟踪与异步 **MQTT 3.1.1** 上报，输出每路带 `#track_id` 的 NV12 OSD 视频流（`/ev0..ev3`）与结构化 JSON 告警（通道号、目标 ID、类别、置信度、时间戳）。
* **验收标准（DoD）**：
  * 鲁班猫 4 同时稳定处理 **1 路 1N 真机 IMX415 + 3 路 1N 模拟流（总计 ~60 FPS）** 连续 ≥ 20 分钟，通过单路断流与 MQTT Broker 容错测试，MQTT 客户端实时收到全部 4 路结构化告警。

### M5：系统级调优、稳定性压测与 Camera 驱动闭环
* **目标**：补齐大厂最看重的工程稳定性、性能剖析能力与底层驱动理解（任务书见 `docs/tasks/M5_TUNING_SOAK_AND_DRIVER.md`）。
* **核心任务**：
  1. **Part A（性能剖析与调优）**：使用 `perf`、`top -H` 定位 4 路 60 FPS 热点函数；实现 `--pin-a76` 大核绑核与 `--rt-prio`（`SCHED_FIFO`），执行 A/B/C/D 受控对照（含 NPU `devfreq` 锁频验证 M4 `26 → 18 ms` 猜想）并就绪 12h 脱离守护拷机脚本。
  2. **Part B（Camera 驱动闭环）**：实机导出 1N 的 IMX415 DTS/`media-ctl`/`v4l2-ctl`/`dmesg`，精读内核 `drivers/media/i2c/imx415.c`，沉淀 `docs/IMX415_DRIVER_NOTES.md`。
  3. **Part C（12h 稳定性拷机）**：以 Part A 最优配置进行 ≥ 12 小时连续 4 路拷机压测，监控内存（RSS）、FD、温度/热降频、帧率抖动与 MQTT 稳定性。
* **验收标准（DoD）**：
  * 12 小时拷机无崩溃、无持续内存/FD 增长，热状态与延迟曲线记录在案。
  * 填完 `docs/BENCHMARK_TEMPLATE.md` 全部核心数据与 `docs/IMX415_DRIVER_NOTES.md`，可直接提炼为秋招简历条目。
