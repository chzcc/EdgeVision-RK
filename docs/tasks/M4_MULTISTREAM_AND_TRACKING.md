# 任务书 M4：多路边缘分析网关（4 路并发 + ByteTrack 多目标跟踪 + MQTT 告警）

> **状态**：**Part A ✅ 已通过（双板 6 轮 0 警告 10/10 全绿，见 `docs/reviews/M4_PART_A_REVIEW.md`）** · **Part B ✅ 已通过（2026-12-03 21 分钟 4 路 59.95 FPS 端到端闭环 + 故障隔离 + 3,997 条 MQTT 100% 校验，见 `docs/reviews/M4_PART_B_REVIEW.md`）**  
> **预计周期**：1–2 周（分 Part A / Part B 两个独立可验收子阶段）  
> **确认拓扑（沿用已实测硬件布局）**：  
> - **鲁班猫 1N（`192.168.10.1` / 管理 `192.168.1.139`）**：1 路真机 IMX415（`ev_ipc` MPP 硬编 1080p15 → `rtsp://192.168.10.1:8554/cam`）+ 3 路 1080p15 H.264 模拟监控流（`-c:v copy` 循环推至 `sim1`、`sim2`、`sim3`）  
> - **鲁班猫 4（`192.168.10.2` / 管理 `192.168.1.135`）**：经 `eth0` 千兆直连并发拉取 4 路 RTSP/TCP（总计 ~60 FPS）→ 每路独立 MPP 硬解（DMA-BUF NV12）→ 共享三核 INT8 RKNN NPU 池 → 每路独立保序 + **ByteTrack** 跟踪 → 每路 RGA3 复制 + NV12 原地 OSD（带 `CH<id>` 与 `#<track_id>`）→ 每路 MPP 硬编推送至本机 MediaMTX（`/ev0..ev3`），同时通过异步 **MQTT 3.1.1** 上报结构化 JSON 告警至 `mosquitto` Broker。

---

## 1. 任务目标与前置背景

M3 实测表明，单路 1080p15 全链路仅消耗鲁班猫 4 约 **6.87% 整板 CPU** 与 **~9.7%/核 NPU**（三核 INT8 峰值吞吐实测 **120.245 FPS**）。M4 利用剩余算力将单路分析程序升级为贴近真实边缘盒子/安防网关的多路并发系统：

1. **Part A（纯 C++17 核心模块 + 多路共享推理架构 + 双板构建/Sanitizer 门禁）**：
   - 实现无第三方重依赖的纯 C++17 **ByteTrack**（Kalman 滤波 + 线性指派/匈牙利算法 + 高/低分两阶段关联）与单元测试 `test_tracker`。
   - 实现无第三方库依赖的纯 C++17 异步 **MQTT 3.1.1** 客户端与告警上报器（有界 `DropOldest` 队列、事件去重/冷却、心跳保活、断线自动重连）与本地回环单元测试 `test_mqtt`。
   - 升级 `OsdDrawer` 支持渲染 `#<track_id>` 与 `CH<id>` 标签，并顺带关闭 **M3 评审非阻塞项 N1**（修复 GCC 12 `-Werror=tsan` 对 `osd_drawer.cpp:174` `std::atomic_thread_fence` 的编译报错，使 1N 也能通过全量 TSan）。
   - 将 `edge_vision` 升级为多路网关架构（100% 兼容 M3 单路 CLI），实现**共享三核 NPU 池 + 每路独立解码/背压/保序/跟踪/OSD/硬编**，通过多路故障隔离并发单测 `test_gateway` 及双板 Release / ASan / TSan 门禁。
2. **Part B（双板 4 路联调 + 容错压测 + ≥ 20 分钟连续长测）**：
   - 1N 同时稳定推送 1 路真机 IMX415（`cam`）+ 3 路含真实可检目标的 1080p15 H.264 模拟流（`sim1..sim3`，零重编码 `-c:v copy`）。
   - 4 号机部署 `mosquitto` + `mediamtx v1.21.3` 运行 4 路 `edge_vision`，完成**单路断流重连隔离**与**MQTT Broker 启停容错**测试，完成 **≥ 20 分钟（≥ 1,200 s，累计 ≥ 70,000 帧）** 4 路长测，记录逐通道指标、资源趋势、`mosquitto_sub` JSON 告警校验与 PC 端 `/ev0..ev3` 抓帧证据。

---

## 2. 架构红线与选型契约

1. **硬件加速与零拷贝红线不变**：
   - 4 路解码与编码全部走 `librockchip_mpp`，预处理与 OSD 前副本复制走 `librga`（RGA3），三核 NPU 共享权重（`rknn_dup_context`）+ `system-uncached-dma32` 零拷贝输入，**禁止整帧 NV12 → BGR 转换**。
   - 严格遵守每路 MPP 解码返回的 `hor_stride` / `ver_stride`（如 `1920×1088`）。
   - 1N 模拟流严禁在 RK3566 上软编，必须使用预录真实场景 H.264 片段（`1920×1080`，`15 FPS`，`GOP=15`，无 B 帧）配合 FFmpeg `-stream_loop -1 -re -c:v copy` 推流。
2. **多路故障隔离与公平背压**：
   - 每路通道维护独立的 `in_flight` 计数器（上限建议 `4`）与独立的 `ReorderBuffer`、`ByteTracker`。任一通道卡顿、断流或超出 `in_flight` 上限时，仅丢弃该通道的帧并立即归还其 MPP DMA-BUF，**严禁阻塞或饿死其他健康通道**。
   - 共享三核 `NpuPool` 的任务队列与结果路由按 `channel_id` 派发至对应通道的 `ReorderBuffer`；同时保留 M3 单路 `NpuPool` 接口与 `test_npu_pool`、`ev_infer_demo` 零回归。
3. **MQTT 解耦原则**：
   - MQTT 上报运行在独立后台线程，通过有界 `DropOldest` 队列接收告警事件；当 Broker 离线、连接超时或网络抖动时，仅递增 `mqtt_drops` 计数并按退避策略重连，**绝对禁止阻塞推理/OSD/编码线程**。
4. **C++17 & RAII & 优雅退出**：
   - 所有新增模块（`ByteTracker`、`MqttClient`、`MqttReporter`、多路通道管线）均须在 `-Wall -Wextra -Werror` 下 0 警告编译，并在 `SIGINT` / `SIGTERM` 下按序停流、排空、发送 MQTT `DISCONNECT`、`join()` 全部线程，确保 0 内存/FD 泄漏。

---

## 3. 接口契约与模块设计

### 3.1 `src/tracking/byte_tracker.hpp/.cpp`（静态库 `ev_tracking`，纯 C++17 无硬件/OpenCV 依赖）

- 数据结构：
  ```cpp
  struct TrackedObject {
      std::uint64_t track_id = 0;
      int class_id = -1;
      float score = 0.0f;
      float x1 = 0.0f;
      float y1 = 0.0f;
      float x2 = 0.0f;
      float y2 = 0.0f;
      std::uint32_t age = 0;
      std::uint32_t hits = 0;
  };

  struct ByteTrackConfig {
      float track_high_thresh = 0.50f;
      float track_low_thresh = 0.10f;
      float new_track_thresh = 0.60f;
      float match_thresh = 0.80f;        // 1 - IoU 门限（对应 IoU >= 0.20）
      float low_match_thresh = 0.50f;    // 二阶段低分关联 IoU 门限
      int track_buffer = 30;             // Lost 状态保留帧数（15 FPS 约 2 s）
      int min_hits = 2;                  // 确认激活所需连续命中数（首帧可按规则处理）
  };
  ```
- 核心算法要求：
  - 8 状态常速 Kalman 滤波 `[cx, cy, aspect_ratio, h, vx, vy, va, vh]`（纯 `std::array` 定长矩阵实现，避免热路径堆分配）。
  - 精确线性指派（匈牙利 / Kuhn-Munkres 算法），并加入**同类别门控**（不同 `class_id` 代价置为不可匹配，防止跨类串号）。
  - 标准 ByteTrack 两阶段关联：一阶段高分框关联 Tracked+Lost 轨迹；二阶段低分框关联未匹配 Tracked 轨迹；未确认轨迹再与剩余高分框匹配；最后由高分剩余框新建轨迹并回收超时 Lost 轨迹。
  - 每个通道独立持有一个 `ByteTracker` 实例，状态完全隔离。

### 3.2 `src/output/mqtt_client.hpp/.cpp` & `src/output/mqtt_reporter.hpp/.cpp`（静态库 `ev_mqtt`，纯 C++17 POSIX TCP）

- `MqttClient`（MQTT 3.1.1 协议子集）：
  - 支持 `CONNECT`（clean session、keepalive、client_id）/ `CONNACK`、`PUBLISH`（QoS 0，可选 QoS 1 + `PUBACK`）、`PINGREQ` / `PINGRESP`、`DISCONNECT`。
  - 使用非阻塞连接/读写超时（`poll()` + RAII `fd`），支持随时被 `stop()` 唤醒退出，绝不在 `connect()` / `recv()` 上无限卡死。
- `MqttReporter`：
  - 内置有界 `DropOldest` 队列（默认容量 `256`）+ 独立后台工作线程 + 自动重连退避（如 `0.5s → 1s → 2s → 5s` 上限）。
  - 告警去重与冷却规则（每通道、每 `track_id` 独立）：
    - 新轨迹首次确认：立即发 `event: "track_new"`。
    - 轨迹持续存在：距上次上报间隔 `>= cooldown_ms`（默认 `5000 ms`）时发 `event: "track_active"`。
    - 轨迹超时消失：发 `event: "track_lost"`（可选或在 tracker 回收时触发，须在文档与测试中明确）。
  - JSON 载荷契约（纯 C++ 构造并做好字符串转义，禁止拼接未转义字段）：
    ```json
    {"schema":"ev.alert.v1","event":"track_new","channel_id":0,"frame_id":1234,"timestamp_us":1733200000000000,"track_id":7,"class_id":0,"class_name":"person","score":0.89,"bbox":[184,290,1502,1074]}
    ```

### 3.3 `src/output/osd_drawer.hpp/.cpp` 升级 + 修复 M3 N1

- 保留原有 `draw(const FrameBuffer&, const std::vector<Detection>&)` 接口兼容 M3。
- 新增 `draw(const FrameBuffer&, const std::vector<TrackedObject>&, int channel_id = -1)`：
  - 在框顶标签绘制 `#<track_id> <CLASS> <pct>%`（同类别/同 `track_id` 可选用稳定高对比度 NV12 调色板或清晰绿色框）。
  - 当 `channel_id >= 0` 时，在画面左上角可见区域内绘制轻量通道角标（如 `CH0`）。
- 修复 **M3 N1**：在 `osd_drawer.cpp` 中针对 GCC 12 `-Werror=tsan` 妥善处理 `std::atomic_thread_fence`（例如仅在非 `__SANITIZE_THREAD__` 编译时使用该 fence，或改用等价且 TSan 兼容的同步方式），确保 1N（GCC 12.2）全量 TSan 零警告编译通过。

### 3.4 多路共享 NPU 与 `edge_vision` CLI 契约

- `NpuPool` / `InferenceResult` 扩展：
  - `InferenceResult` 携带 `int channel_id = 0`（从 `frame->channel_id` 透传）。
  - 支持路由模式（如注册 `ResultSink` 回调，由回调将结果投递至对应通道的 `ReorderBuffer`），同时保持 M3 单路默认构造行为不变。
- `edge_vision` CLI（保持向后兼容）：
  - **兼容 M3 单路用法**：`edge_vision --src rtsp://... --model ... [--pool 1|3] [--bitrate 5000000] --out rtsp://... [--frames N]`
  - **新增 M4 多路与跟踪/MQTT 参数**：
    - `--channel <id>,<src_rtsp>,<out_rtsp>`（可重复 1–4 次，例如 4 路 `--channel 0,rtsp://192.168.10.1:8554/cam,rtsp://127.0.0.1:8554/ev0` ... `--channel 3,rtsp://192.168.10.1:8554/sim3,rtsp://127.0.0.1:8554/ev3`）
    - `--mqtt <host:port>`（启用 MQTT 告警上报，例如 `127.0.0.1:1883`）
    - `--mqtt-topic <topic>`（默认 `edgevision/alerts`）
    - `--alert-cooldown-ms <ms>`（默认 `5000`）
    - `--track-buffer <frames>`（默认 `30`）
- 逐秒遥测日志：输出聚合吞吐（总输入/输出 FPS、共享 NPU 队列深度）及**分通道指标**（`ch=<id>` 的输入/输出 FPS、背压丢帧、保序跳帧、活跃轨迹数、分段 P50/P99）以及 MQTT 统计（`mqtt_connected`、`mqtt_sent`、`mqtt_drops`、`mqtt_reconnects`）。

### 3.5 脚本与配置文件

- `scripts/m4_1n_mediamtx.yml`：1N MediaMTX 配置，开启 `/cam`、`/sim1`、`/sim2`、`/sim3` 路径（TCP 传输，关闭 MoQ）。
- `scripts/m4_4_mediamtx.yml`：4 号机 MediaMTX 配置，`writeQueueSize: 2048`，开启 `/ev0`、`/ev1`、`/ev2`、`/ev3`（及兼容 `/ev`）。
- `scripts/m4_1n_sim_streams.sh`：1N 上使用 FFmpeg `-stream_loop -1 -re -c:v copy` 将预录真实场景 H.264 片段推送至 `rtsp://127.0.0.1:8554/sim1..sim3`，支持优雅信号清理子进程。

---

## 4. 分阶段验收标准（Definition of Done）

### Part A 验收标准（本轮先执行）
1. **代码与边界**：完成 `ev_tracking`、`ev_mqtt`、`OsdDrawer` 升级（含 N1 修复）、多路共享 `NpuPool` 与 `edge_vision` 多路装配，以及 M4 脚本配置；不破坏 M3 既有 CLI 与全部既有测试。
2. **单元测试覆盖**：新增 `test_tracker`、`test_mqtt`、`test_gateway`（多路路由、背压、单路故障隔离与关停），并扩展 `test_osd` 覆盖 `#<track_id>` 与 `CH<id>`。
3. **双板构建与 Sanitizer 全绿**：
   - 鲁班猫 4（`EV_BUILD_RK3588=ON`，`-Wall -Wextra -Werror`）：Release、ASan/LSan、TSan 全部 **0 警告**且 CTest **100% 通过**。
   - 鲁班猫 1N（`EV_BUILD_RK3588=OFF`，`-Wall -Wextra -Werror`）：Release、ASan/LSan、**全量 TSan（含 `osd` 与新增测试）** 全部 **0 警告**且 CTest **100% 通过**。
4. **原始证据落盘**：所有 Part A 构建与 CTest 日志存入 `E:\WorkFile\RK3588\outputs\edgevision-m4-part-a\`。

### Part B 验收标准（Part A 审核通过后派单）
5. **双板 4 路并发与 MQTT 实测**：
   - 1N 稳定推送 1 路真机 IMX415（`cam`）+ 3 路 1080p15 模拟流（`sim1..sim3`）；4 号机运行 `mosquitto` + `mediamtx` + 4 路 `edge_vision`。
   - **故障隔离验证**：单独断开并重启 `sim2`，其余 3 路持续稳定运行且 `sim2` 自动恢复；单独重启 `mosquitto`，4 路视频流零卡顿且 MQTT 自动重连恢复上报。
6. **≥ 20 分钟（≥ 1,200 s）4 路端到端长测**：
   - 4 路聚合输出稳定接近 **60 FPS**（单路 ~15 FPS），总计处理 **≥ 70,000 帧**，无持续延迟累积、无内存/FD 泄漏（第 60 s 起逐秒采样 RSS 与 FD 曲线平稳）。
   - `mosquitto_sub` 实时收到来自 `channel_id = 0, 1, 2, 3` 的全部结构化 JSON 告警，离线脚本校验 JSON 格式、必填字段与 `track_id` 连续性 100% 合法。
   - Windows PC 端验证 `/ev0`、`/ev1`、`/ev2`、`/ev3` 均可正常 RTSP/TCP 拉流，保存各路验证抓帧（清晰可见 `CH<id>` 与 `#<track_id>` 绿框，无 stride 错位）。
   - 长测结束 `SIGTERM` 优雅退出 `exit=0`，双板零残留进程、清理临时密钥、恢复临时网络配置。
7. **文档与学习沉淀**：
   - 全部原始日志与抓图存入 `E:\WorkFile\RK3588\outputs\edgevision-m4-part-b\`；实测指标与相对链接写入 `docs/BENCHMARK_TEMPLATE.md`（`### 4.3`）与 `docs/ENV_REPORT.md`。
   - 交付时简短总结：① 多路共享三核 NPU 的背压与故障隔离设计；② ByteTrack 二阶段低分关联如何缓解短暂遮挡导致的 ID 跳变；③ 为什么 MQTT 客户端必须异步化与有界丢弃。
