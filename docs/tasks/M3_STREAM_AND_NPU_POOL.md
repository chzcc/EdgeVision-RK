# 任务书 M3：1N 实时推流 + 鲁班猫 4 三核 NPU 零拷贝流水线 + MPP 硬编解码预览

> **状态**：Part A ✅ 已通过 · Part B ✅ 已通过（30m04s 零错推流，硬编 CPU 降低 89.7%）· **Part C ✅ 已通过（2026-12-03 31m30s 端到端闭环，详见 `docs/reviews/M3_PART_C_REVIEW.md`）**  
> **预计耗时**：12–16 天（分 A/B/C 三个子阶段，每个子阶段独立可验收）  
> **确认拓扑**：鲁班猫 1N（IMX415 采集 + MPP H.264 编码 + RTSP 服务，`192.168.10.1`）→ `eth0` 千兆直连 → 鲁班猫 4（RTSP 拉流 + MPP 硬解 + RGA + 三核 NPU + MPP 硬编 + RTSP 输出，`192.168.10.2`）→ 电脑 VLC / ffplay 预览（经 `wlan0`）

---

## 0. M2 评审遗留项（M3 Part A 开工前必须先关闭）

> **复核结论（2026-12-02）**：R1–R4 ✅ 已关闭。INT8 后处理 9.488 → 2.100 ms（根因：跨通道步长读取 + `score_sum` 在 INT8 下放行 8,012 个网格）；INT8 共享输入 `input=0 ms`、`SDK run 25.88 ms`、串行 30.26 FPS（复制路径 26.09 FPS）。  
> **新增观察 O1（不阻塞）**：FP16 共享路径 `run` 从 68.7 ms 涨到 128.1 ms，约等于复制路径的 `input 55.7 ms + run 68.7 ms`。FP16 图输入类型是 FP16，UINT8→FP16 转换只是从 `rknn_inputs_set` 挪进了 `rknn_run`，并没有消失；FP16 的 `output 20.8 ms` 也是 Runtime 做 FP16→FP32 转换。FP16 只保留为精度基线，生产链路固定用 INT8。  
> **新增观察 O2（M5 优化项）**：INT8 `output 2.9 ms` 来自 Runtime 把 NPU 原生布局转成 NCHW。M5 可评估输出也用 `rknn_set_io_mem`，配合 `RKNN_QUERY_NATIVE_OUTPUT_ATTR` 直接解码原生布局；同时评估 `score_sum` 输出改为 FP16 或调整量化，让它在 INT8 下重新起到过滤作用。

| 编号 | 问题 | 要求 |
| :--- | :--- | :--- |
| **R1** | **INT8 后处理 9.488 ms，反而是 FP16（1.459 ms）的 6.5 倍**，与“整数预过滤”设计预期相反 | 先定位再修复：在 `YoloPostProcess::run` 中统计每个检测头 **通过 `score_sum` 过滤的 cell 数**、**进入 80 类循环的 cell 数**、**最终候选框数**，FP16 与 INT8 对照打印；结合 `perf record -g` 找热点。重点排查：① INT8 `sum_cutoff` 是否因量化饱和/零点使过滤失效；② NCHW 布局下按 cell 跨通道读取（步长 `H×W` 字节）的缓存不友好访问；③ DFL `exp` 是否被大量无效候选触发。**目标：INT8 后处理 ≤ 3 ms**，在 `BENCHMARK_TEMPLATE.md` 记录修复前后对比与根因。 |
| **R2** | `infer_ms` 混合了 `rknn_inputs_set`（Runtime 格式/类型转换 + 1.2 MB 拷贝）、`rknn_run`、`rknn_outputs_get`（FP16→FP32 转换），无法判断 NPU 纯计算耗时 | 拆分为 `input_ms` / `run_ms` / `output_ms` 三段，并用 `RKNN_QUERY_PERF_RUN` 读取 NPU 实际运行时间写入基准表 |
| **R3** | M2 任务书要求“优先使用零拷贝 API”，实际使用 `rknn_inputs_set` 拷贝路径；RGA 输出到普通虚拟内存后又被 Runtime 再拷一次 | 在 Part A 实现：`rknn_create_mem` 分配输入张量 → 用其 `fd` 作为 **RGA 目标缓冲** → `rknn_set_io_mem` 绑定，打通 `DMA-BUF → RGA → NPU` 真零拷贝 |
| **R4** | 每帧对 640×640×3 目标缓冲整块 `memset`（1.2 MB） | 目标缓冲复用时 Letterbox 灰边区域不变，仅首次（或尺寸变化时）填充；或只填充上下/左右 padding 条带 |
| **R5**（建议） | INT8 漏检低置信度盆栽、办公桌框收窄；校准集仅 20 张 COCO | M5 前补充 ≥ 100 张 **IMX415 真实场景**校准图，并尝试 Toolkit2 混合量化（DFL/box 分支保持 FP16）；本阶段不阻塞 |

---

## 1. 任务目标

1. **Part A（鲁班猫 4 离线）**：关闭 R1–R4，基于 `rknn_dup_context` 实现 **三核 NPU 推理池**（`CORE_0/1/2` 各一个 Worker，共享权重），配合 `frame_id` 保序，在离线循环中量化单核 vs 三核吞吐。
2. **Part B（鲁班猫 1N 前端 IPC）**：实现 `IMX415 → V4l2Camera → MPP H.264 硬编码 → RTSP` 推流，1N 成为标准“网络摄像机”。
3. **Part C（鲁班猫 4 端到端）**：实现 `RTSP 拉流 → MPP 硬解码（DMA-BUF NV12）→ RGA → 三核 NPU → OSD 画框 → MPP 硬编码 → RTSP 输出`，电脑 VLC 实时看到带检测框的画面，并给出分段延迟数据。

---

## 2. 关键选型（已评审决定）

* **编解码**：两板均使用瑞芯微 **MPP**（`librockchip_mpp`）做 H.264 硬编/硬解，**禁止 CPU 软编解码进入主链路**（软编仅作为基准对照）。
* **协议与封装**：使用 **FFmpeg `libavformat`** 只负责 RTSP/RTP 的封装与收发（不使用 `libavcodec` 编解码）；RTSP 服务端使用单文件 **mediamtx**（固定版本，记录到 `ENV_REPORT.md`；如改用 ZLMediaKit 需在报告中说明原因）。
  * 1N：`mediamtx` 监听 `rtsp://192.168.10.1:8554/cam`，C++ 程序将 MPP 码流经 `libavformat` 推送到本机 mediamtx。
  * 鲁班猫 4：`libavformat` 拉取 1N 流 → 取出 H.264 Annex-B 包交给 MPP 解码；分析结果经本机 mediamtx 发布为 `rtsp://192.168.1.135:8554/ev`（电脑经 Wi-Fi 观看）。
* **低延迟编码参数**：`GOP = 帧率`（1 s 一个 IDR）、关闭 B 帧、CBR/VBR 码率 4–6 Mbps（1080p15）、每个 IDR 前重复 SPS/PPS；拉流端设置 TCP 传输与较小的 `probesize`/`max_delay`。

---

## 3. 接口契约与设计要求

### Part A：零拷贝输入 + 三核 NPU 池（鲁班猫 4）

* `RknnDetector` 扩展：
  * `bool init_from(const RknnDetector& primary, int core_mask)`：内部用 `rknn_dup_context` 复制上下文，共享模型权重，避免三份模型内存。
  * 输入张量：`rknn_create_mem` + `rknn_set_io_mem`，对外暴露 `int input_fd() const` / `void* input_virt() const` / 输入 stride 信息，供 RGA 直接写入。
  * `InferTimings` 拆为 `input_ms / run_ms / output_ms / postprocess_ms`，并记录 `RKNN_QUERY_PERF_RUN`。
* `RgaProcessor` 新增重载：目标为 **DMA-BUF fd**（`wrapbuffer_fd_t`）；遵守 RKNN 输入张量的实际 `w_stride`。
* `src/inference/npu_pool.hpp/.cpp`：
  * `class NpuPool`：3 个 Worker 线程，每个持有一个 `RknnDetector`（绑定 `CORE_0/1/2`）与独立的输入张量；输入任务队列复用 `BoundedQueue`（`Block` 策略），输出带 `frame_id` 的结果。
  * `class ReorderBuffer`：按 `frame_id` 保序输出，设置最大等待窗口（如 3 帧）超时丢弃，防止单帧异常卡死后续画面。
* 基准工具：`ev_infer_demo --pool 1|3 --loops 500`，记录单核 vs 三核吞吐、每核利用率（`/sys/kernel/debug/rknpu/load`）。

### Part B：1N 前端编码推流（鲁班猫 1N）

* `src/codec/mpp_encoder.hpp/.cpp`：RAII 封装 `MppCtx/MppApi`、`MppBufferGroup`；**输入优先导入 V4L2 导出的 DMA-BUF fd**（`mpp_buffer_import`），避免 NV12 拷贝；输出 H.264 Annex-B 包（带 pts、关键帧标记）。
* `src/stream/rtsp_publisher.hpp/.cpp`：基于 `libavformat` 的 RTSP 推流封装（`avformat_alloc_output_context2(..., "rtsp", url)`、TCP 传输、`extradata` 填 SPS/PPS、断线重连）。
* 可执行程序 `ev_ipc`：`--device /dev/video0 --width 1920 --height 1080 --bitrate 5000000 --url rtsp://127.0.0.1:8554/cam`，SIGINT/SIGTERM 优雅退出。
* **（加分项）** 在每个关键帧前插入 H.264 **SEI `user_data_unregistered`**，携带采集时刻 `timestamp_us` 与 `frame_id`；两板通过 `chrony`（以 1N 为时间源、走 `eth0`）对时，为 Part C 计算**跨板采集→检测完成延迟**提供依据。

### Part C：鲁班猫 4 端到端分析与输出

* `src/stream/rtsp_source.hpp/.cpp`：`libavformat` 拉流，实现 `IFrameSource` 风格接口（输出 H.264 包），断流自动重连。
* `src/codec/mpp_decoder.hpp/.cpp`：MPP 解码输出 **DMA-BUF NV12**（使用外部 `MppBufferGroup`，帧对象沿用 `FrameBuffer` + `release_cb` 归还机制，与 M1 生命周期设计保持一致），正确读取解码器给出的 `hor_stride/ver_stride`（解码输出常为 16/64 对齐，**不再等于 1920×1080**——这是 M2 对齐经验的直接应用）。
* `src/output/osd_drawer.hpp/.cpp`：在 NV12 上画框/标签（优先 RGA `imrectangle`，或直接在 Y/UV 平面按 stride 绘制），**禁止为画框把整帧转 BGR**。
* `MppEncoder` 复用到鲁班猫 4 → `RtspPublisher` 推送到本机 mediamtx。
* 可执行程序 `edge_vision`（主程序）：`--src rtsp://192.168.10.1:8554/cam --model models/yolov8n_i8.rknn --pool 3 --out rtsp://127.0.0.1:8554/ev`。
* 每秒打印：输入 FPS、输出 FPS、丢帧数、各级队列深度、分段耗时（解码 / RGA / NPU / 后处理 / OSD / 编码）及 P50/P99。

---

## 4. 验收标准（Definition of Done）

1. **评审遗留项**：R1–R4 全部关闭，`BENCHMARK_TEMPLATE.md` 记录 INT8 后处理修复前后对比与根因、`input/run/output` 分段与 `PERF_RUN`、零拷贝前后对比。
2. **构建与测试**：两板 0 编译警告；新增 `test_reorder`（保序/超时丢弃）与 `NpuPool` 关停测试，CTest 全绿，ASan/LSan 0 报错（`NpuPool` 与 `ReorderBuffer` 另跑 TSan）。
3. **三核吞吐（离线）**：INT8 三核池吞吐 **≥ 单核串行吞吐的 2.2 倍**，并记录三个核心的负载。
4. **1N 推流**：`ev_ipc` 连续推流 ≥ 30 分钟，电脑 `ffplay rtsp://192.168.1.139:8554/cam` 可直接播放，1N CPU 占用记录在案（对比 `ffmpeg -c:v libx264` 软编作为对照）。
5. **端到端**：`edge_vision` 连续运行 ≥ 30 分钟，VLC 看到 15 FPS 带框画面，无累积延迟、无内存/FD 增长；记录分段耗时 P50/P99、两板 CPU 占用，若完成 SEI 加分项则给出跨板延迟 P50/P99。
6. **学习沉淀**：请 Codex 交付时简短解释：① `rknn_dup_context` 与独立 `rknn_init` 三次的区别；② 为什么 MPP 解码输出的 `hor_stride/ver_stride` 与可见宽高不同，RGA/OSD 如何正确处理；③ 低延迟直播为什么要关 B 帧、缩短 GOP。
