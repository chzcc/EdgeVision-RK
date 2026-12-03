# EdgeVision-RK M4 排障复盘与面试讲解

**Version 1.0.0** · EdgeVision-RK · 实测记录 2026-12-03

## 阅读与素材标记

`[SPEC]` 标记可核对的工程事实，`[BUG]` 记录已复现的问题与修复，`[NOTE]` 补充取舍、定位过程和练习，`[?]` 标记待验证的解释。快速复核读 `[SPEC]` 与 `[BUG]`，教学时按现象、定位、处理、复验展开。本文依据历史日志离线整理。 [架构](ARCHITECTURE.md) · [M4 任务书](tasks/M4_MULTISTREAM_AND_TRACKING.md) · [基准](BENCHMARK_TEMPLATE.md) · [环境](ENV_REPORT.md) · [Part A 评审](reviews/M4_PART_A_REVIEW.md) · [Part B 评审](reviews/M4_PART_B_REVIEW.md)

## 1. 先看清 M4 的数据流

**[SPEC]**
1N（RK3566）发布一路真机与三路录像，4（RK3588S）通过 `eth0` 直连拉四路 RTSP/TCP。4 将视频发到本机 MediaMTX，Windows 经 Wi-Fi 拉流，告警在 4 的回环网口完成发布和订阅。 [直连路由](../../outputs/edgevision-m4-part-b/1n/direct-link-diagnosis.log) · [1N 启动](../../outputs/edgevision-m4-part-b/1n/feed/supervisor.log) · [4 启动](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [PC 拉流](../../outputs/edgevision-m4-part-b/pc/visual-verification.md)

```mermaid
flowchart LR
    subgraph IPC["鲁班猫 1N · RK3566"]
        A["IMX415 · V4L2 NV12 DMA-BUF"] --> B["ev_ipc · MPP H.264 硬编"]
        B --> C["MediaMTX /cam"]
        C -. "顺序预录" .-> D["3 段实景 H.264"]
        D --> E["FFmpeg · -stream_loop -1 -re -c:v copy"]
        E --> F["MediaMTX /sim1、/sim2、/sim3"]
    end
    subgraph EV["鲁班猫 4 · RK3588S"]
        G["逐路 RTSP/TCP · MPP 硬解"] --> H["逐路准入 · NV12 DMA-BUF · in_flight ≤ 4"]
        H --> I["共享 NpuPool · 3 个 INT8 RKNN worker<br/>RGA3 直写 RKNN 输入"]
        I -->|"按 channel_id 路由"| J["逐路 ReorderBuffer · 按 frame_id 保序"]
        J --> K["逐路 ByteTracker"]
        K --> L["RGA3 复制到独立 NV12 · OSD 写 CH 与轨迹 ID"]
        L --> M["逐路 MPP H.264 硬编 · MediaMTX /ev0…/ev3"]
        K --> N["有界 DropOldest · 异步 MQTT 3.1.1"]
        N --> O["mosquitto · 127.0.0.1:1883"]
        O --> P["mosquitto_sub · edgevision/alerts JSON"]
    end
    C -->|"eth0 · 192.168.10.1 → 192.168.10.2 · ch0"| G
    F -->|"eth0 · RTSP/TCP · ch1–ch3"| G
    M -->|"Wi-Fi · 192.168.1.135:8554"| Q["Windows · RTSP/TCP 探测和抓帧"]
```

| 验证边界 | 先验证什么 | 实测范围与证据 |
| --- | --- | --- |
| Part A · 纯 C++17 组件与多路装配 | 轨迹 ID、路由、帧租约、告警、NV12 裁剪、线程关停与旧 CLI | 双板 CTest，合成推理与 Mock Broker，4 的单路及四路回环启动退出。 [4 会话](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 会话](../../outputs/edgevision-m4-part-a/1n/reverification/session.log) · [CLI](../../outputs/edgevision-m4-part-a/4/reverification/cli.log) |
| Part B · 1N → 4 | 发布路径、录像码流属性、直连、各路吞吐与隔离 | 1N 真机加实景回放，4 实跑 MPP/RGA/RKNN，分别中断一路源和 Broker。 [片段检查](../../outputs/edgevision-m4-part-b/1n/feed-preflight/supervisor.log) · [故障窗口](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) |
| Part B · 4 → MQTT 订阅端与 Windows | JSON 字段与轨迹生命周期、视频可拉流与可见 OSD、资源与退出 | 4 的 Broker 与进程监测、PC 四路代表帧与单路持续拉流。 [长测原始遥测](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [原始订阅](../../outputs/edgevision-m4-part-b/4/soak/mqtt-json.log) · [PC 目视核验](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) |

**[NOTE]**
遇到某一路画面停住，先按 `channel_id` 把源、输入、解码、保序和发布计数排在同一时间线上。遇到告警中断，再对齐 Broker 与订阅端时间线。看板上的总 FPS 容易掩盖单路掉线。

## 2. 五个架构选型与工程取舍

### 2.1 1N 用实景 H.264 回放承担三路模拟输入

**[SPEC]**
`-stream_loop -1` 连续读片，`-re` 按时间戳限速，`-c:v copy` 直接封装既有 H.264。三段从 `/cam` 顺序录制，名义规格为 1920×1080、15 FPS、片内相邻关键帧间隔 15 帧，`has_b_frames=0`。关键帧间隔和无 B 帧便于接入和减少显示重排，短 GOP 的代价是帧内编码更频繁。片段平均帧率以各自探测值为准，循环接缝需单独观察。 [脚本](../scripts/m4_1n_sim_streams.sh) · [录制及关键帧检查](../../outputs/edgevision-m4-part-b/1n/feed-preflight/supervisor.log) · [sim1 探测](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip1-ffprobe.json) · [sim2 探测](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip2-ffprobe.json) · [sim3 探测](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip3-ffprobe.json)

| 方案 | 工程取舍与 M4 决策 | 能核对的结果 |
| --- | --- | --- |
| **采用** · 真机 MPP 加三路压缩包回放 | 保留真机采集与硬编，同时用可重复、有可检目标的片段加载网关。1N 承担文件读取、封装与发送成本，模拟流复用既有码流。 | 长测稳定区间 1N 整板 CPU 为 **23.381%**。三个发布路径独立，短测可只停 `sim2`。 [1N 资源](../../outputs/edgevision-m4-part-b/1n/feed/resources.csv) · [长测汇总](../../outputs/edgevision-m4-part-b/summary.json) · [注入记录](../../outputs/edgevision-m4-part-b/fault-isolation/1n/supervisor.log) |
| 三路在 1N 解码后实时重编 | 可实时改分辨率、码率和 GOP。软编增加 CPU 工作量，MPP 重编仍需解码、缓冲和编码资源。码流符合输入要求时，回放省掉这些工作。 | M4 无四路重编对照。M3 的 1N 单路软编含供帧为 144.219%，MPP 采集发布进程为 14.804%，两数按单核计，适合作历史背景。 [M3 软件](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [M3 硬件](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log) |
| 四路真摄像头 | 可验证设备枚举、独立传感器与现场抖动，增加摄像头、接口和布线。M4 的一真三录能重复施压并独立注入单路断流。 | M4 的传感器验证范围为一路 IMX415。 [1N 发布](../../outputs/edgevision-m4-part-b/1n/feed/supervisor.log) |

### 2.2 共享三核算力，逐路限制在途帧并保序

**[SPEC]**
`NpuPool` 的三个 worker 各绑一核，派生 RKNN 上下文共享权重，各有自己的输入与输出。RGA3 写入 DMA-BUF，RKNN 用 `rknn_set_io_mem` 绑定输入。结果经 `ResultSink` 按 `channel_id` 路由，通道内使用独立 `frame_id`、`ReorderBuffer` 和 `ByteTracker`。 [池接口](../src/inference/npu_pool.hpp) · [池实现](../src/inference/npu_pool.cpp) · [RKNN 上下文与输入](../src/inference/rknn_detector.cpp) · [通道路由](../src/pipeline/gateway_inference.hpp) · [管线装配](../src/pipeline/stream_main.cpp)

| 方案 | 工程取舍与 M4 决策 | 能核对的结果 |
| --- | --- | --- |
| **采用** · 三核共享池＋逐路准入 | 每路最多 4 帧，租约覆盖排队、推理、保序和输出消费。满额时舍弃当前新到的解码帧并释放引用，未准入帧不消耗推理序号。共享队列容量随通道线性增长，四路为 16。 | 4 的稳定期 NPU 三核均值 **30.01% / 30.34% / 30.35%**。合成测试 5 次提交保留 4 份租约并计 1 次背压丢弃，健康通道独立有序消费，关闭后租约为 0。 [资源原表](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [精确汇总](../../outputs/edgevision-m4-part-b/summary.json) · [网关测试](../tests/test_gateway.cpp) · [实跑断言](../../outputs/edgevision-m4-part-a/4/reverification/tsan-ctest-detail.log) |
| 每路独立模型/工作池或静态绑核 | 资源边界直观，但四路要分配到三核，静态分配会留下空闲核与被多路共用的热点。独立初始化还会增加上下文和权重管理。 | M4 无静态绑核 A/B。 |
| 全部通道共用单核 | 全局推理次序易理解，部署简单。高占用时每路都争同一份服务时间，空闲核无法分担。 | M4 四路以 `--pool 3` 验收。单核四路的 FPS、尾延迟和丢弃率无同负载对照。 [实测参数](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) |

**[NOTE]**
逐路配额约束持有的 DMA-BUF，队列调度仍是共享池。一次通道断流停止给池供帧，单个慢任务迟到也只影响该通道保序。若所有 worker 都卡在硬件调用上，未完成任务仍会争用公共服务能力。扩到四路以上需要重新验证 VPU、内存带宽、队列尾延迟与 PC 读端，三核利用率本身无法给出容量上限。 [合成卡帧测试](../tests/test_gateway.cpp) · [路由实现](../src/pipeline/gateway_inference.hpp)

### 2.3 四路各自硬编发布，NV12 副本上绘制

**[SPEC]**
解码引用面可能仍被 MPP 的 DPB 使用。每路用 RGA3 复制到可重用的独立 NV12 DMA-BUF，在副本的 Y/UV 平面绘制，再由 MPP 导入副本。实测可见区为 `1920×1080`，存储 stride 为 `1920×1088`。UV 起点为 `hor_stride × ver_stride`，绘制裁剪使用可见宽高。 [实测布局](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [复制与编码](../src/pipeline/stream_main.cpp) · [RGA3](../src/preprocess/rga_processor.cpp) · [OSD](../src/output/osd_drawer.cpp)

| 方案 | 工程取舍与 M4 决策 | 能核对的结果 |
| --- | --- | --- |
| **采用** · 四路 MPP 硬解/硬编，独立 `/ev0..ev3` | 各路保持原分辨率、独立 RTSP 会话与 OSD。代价是四个编码实例及四份发布流量，RK3588S 的 VPU、总线和池容量由实测工作负载检验。 | 四路均可被 PC 探测和抓帧。4 的 RGA3 OSD 复制各路 P50 为 **1.5 ms**，NV12 OSD 各路 P50 为 **0.5 ms**。 [分段原始数据](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [PC 目视核验](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) |
| RGA3 缩放拼成 2×2，再单路 MPP 编码 | 单一读端和编码会话便于总览。需要定义缺流画格、对齐各路帧或复用旧画格，输出大小决定是否保留单格清晰度，拼接另占 RGA 和带宽。 | M4 无拼屏或 VPU 饱和对照。 |
| 整帧转 BGR 后 CPU 画框再转回 | 可直接复用常见图形 API，但会增加全帧搬运、色彩转换和内存流量。NV12 直接绘制满足 M4 的标签需求并保留原有步长契约。 | OSD 单测检查通道角标、轨迹字形、裁剪与 padding。 [测试](../tests/test_osd.cpp) · [实跑](../../outputs/edgevision-m4-part-a/4/reverification/release-test-observations.log) |

### 2.4 用纯 C++17 ByteTrack 保持短时身份

**[SPEC]**
每路跟踪器以 `[cx, cy, a, h, vx, vy, va, vh]` 八维常速 Kalman 预测，定长 `std::array` 存均值和协方差。匈牙利线性指派用 `1 - IoU` 并同类门控。高分框先匹配已确认轨迹（含 Lost），低分框再匹配上一帧仍有观测的未匹配已确认轨迹，剩余高分框补匹配 tentative 或建轨。超时才回收已确认 Lost。 [接口与默认值](../src/tracking/byte_tracker.hpp) · [实现](../src/tracking/byte_tracker.cpp)

| 方案 | 工程取舍与 M4 决策 | 能核对的结果 |
| --- | --- | --- |
| **采用** · 定长 Kalman ＋高低分两阶段关联 | 低置信度的短时遮挡仍有机会维护已有 ID，低分框不新建轨迹。无 ReID 网络与额外 NPU 推理调用，指派与轨迹容器仍用动态存储。 | 单测覆盖低分续轨、短遮挡后高分找回、交叉、全局指派、跨类门控和通道隔离。两板 ASan/LSan 与 TSan 实跑通过。 [跟踪测试](../tests/test_tracker.cpp) · [4 复测](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 复测](../../outputs/edgevision-m4-part-a/1n/reverification/session.log) |
| SORT | 同样可用运动预测与指派，规则更直接。仅给高置信度框时，短时跌出阈值的检测无法补充轨迹。 | M4 对照的是合成低分用例与交叉回归，未跑 SORT 的 IDF1 或延迟。 |
| DeepSORT | 外观特征可帮助区分近邻或较长遮挡，需另算和维护 embedding。上 NPU 会争用推理资源，上 CPU 也需测开销。 | M4 未部署 ReID，实景抓帧与 MQTT 只验证可观察行为，缺少逐帧标注精度对照。 |
| OpenCV / Eigen 提供矩阵与视觉基础组件 | 可复用成熟算子，代价是额外构建和依赖管理。固定维度且测试覆盖明确时，项目内实现便于跨板复现和审查。 | Part A 的纯 C++ 测试运行不需要 RKNN、OpenCV 或 Eigen 来执行跟踪逻辑。 [4 复测](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [构建目标](../CMakeLists.txt) |

### 2.5 用独立 MQTT worker 吸收 Broker 抖动

**[SPEC]**
C++17 POSIX TCP 客户端实现 MQTT 3.1.1 的 clean session、QoS 0 发布、心跳与主动断开。上报器按 `(channel_id, track_id)` 去重，首次确认发 `track_new`，默认冷却 5,000 ms 后可发 `track_active`，已上报轨迹被跟踪器回收才发 `track_lost`。热路径只提交事件，worker 做 JSON 转义、发送和重连。 [客户端接口](../src/output/mqtt_client.hpp) · [协议实现](../src/output/mqtt_client.cpp) · [上报接口](../src/output/mqtt_reporter.hpp) · [上报实现](../src/output/mqtt_reporter.cpp)

| 方案 | 工程取舍与 M4 决策 | 能核对的结果 |
| --- | --- | --- |
| **采用** · POSIX MQTT 子集＋后台线程 | 默认 256 条 `DropOldest`，保留较新告警并计丢弃。为队列等待及 socket I/O 提供唤醒，`poll()` 有界等待，退避从 0.5 s 倍增至最多 5 s。断线时生产者只承担短临界区开销，QoS 0 和有界队列存在丢失可能。 | Broker 停 **18.229 s**，四路仍发布，订阅进程在重启后续收。Mock 覆盖队列溢出、去重、转义、心跳、重连及中断 `CONNACK` 等待。 [故障数据](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [Mock 测试](../tests/test_mqtt.cpp) · [复测](../../outputs/edgevision-m4-part-a/4/reverification/tsan-ctest-detail.log) |
| 在视频消费线程同步发送 | 代码接入简单，但连接、心跳和 TCP 写等待会直接占用输出线程，耗尽该通道的在途预算。 | M4 无同步发送对照。 |
| `libmosquitto` 客户端配异步队列 | 可复用成熟协议与更多功能，仍需要设计队列上限及关停策略。M4 选择自有小子集以控制依赖与等待边界，真实 Broker 与订阅工具用于互通验收。 | M4 无客户端库 A/B，也未验证 TLS、持久会话或 QoS 1。 [真实 Broker](../../outputs/edgevision-m4-part-b/4/soak/mosquitto.log) · [订阅校验](../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json) |

## 3. Part A 的三项排障与双板门禁

### 3.1 B1 · 交叉时先查预测位置，再查指派代价

**[BUG]**
**现象** 首轮两板 Release、ASan/LSan、TSan 的 `tracker` 都报 `Crossing swapped track IDs`。4 的返工前快照配同版旧测试已经退出 0，换成含早交叉的现行测试仍报同一断言并退出 1。首轮失败与返工前快照属于不同观察点。 [4 首轮](../../outputs/edgevision-m4-part-a/4/session.log) · [1N 首轮](../../outputs/edgevision-m4-part-a/1n/session.log) · [快照对照](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log)

**定位** 检测顺序交替且两框同类。速度初值为零，两个方向在早期交叉时对预测框的拉动滞后。匈牙利算法最小化的是当前预测给出的代价，预测中心落错侧时，精确求解也会把 ID 交给另一条轨迹。用 `crossing(34)` 把交叉提前到速度刚可观测后的第一次预测。 [用例](../tests/test_tracker.cpp) · [修复差异](../../outputs/edgevision-m4-part-a/reverification.patch)

**修复** 对第一、第二次命中相邻的轨迹，用第二帧观测中心初始化位置，用两帧中心差初始化 `vx/vy`。假设两个中心测量独立且同方差 `R`，则 `Var(z2 − z1) = 2R`，`Cov(z2, z2 − z1) = R`，中心方差为 `R`。将相应协方差写回，对中间有缺帧的情况保留常规修正。 [Kalman 更新](../src/tracking/byte_tracker.cpp) · [补丁](../../outputs/edgevision-m4-part-a/reverification.patch)

**复验** 保留 `crossing(104)` 并加入 `crossing(34)`，两例都逐帧断言初始 ID 与移动方向对应。4 的对照编译均为 `c++ -std=c++17 -Wall -Wextra -Werror -Isrc`，两次编译退出 0。修复后的双板通过记录见第 3.4 节。 [旧实现两次执行](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log) · [4 修复后详细 CTest](../../outputs/edgevision-m4-part-a/4/reverification/release-ctest-detail.log) · [1N 修复后详细 CTest](../../outputs/edgevision-m4-part-a/1n/reverification/release-ctest-detail.log)

### 3.2 B2 · 用双编译器对照追到 wait_until 的观测边界

**[BUG]**
**现象** 4（aarch64 GCC 10.2.1）的 TSan 在 `test_gateway` 和 `MqttReporter` 路径报 `ThreadSanitizer: double lock of a mutex`。同轮 1N（GCC 12.2.0）这两项通过，两板 Release 和 ASan 的对应测试也通过。 [4 TSan 栈](../../outputs/edgevision-m4-part-a/4/tsan-ctest.log) · [1N TSan](../../outputs/edgevision-m4-part-a/1n/tsan-ctest.log) · [4 首轮会话](../../outputs/edgevision-m4-part-a/4/session.log) · [1N 首轮会话](../../outputs/edgevision-m4-part-a/1n/session.log)

**定位** 两条栈都落在定时条件变量等待后的互斥锁路径。Part A 评审将原因归为 4 上旧 `libtsan.so.0` 对 `std::condition_variable::wait_until` 底层定时等待拦截不完整，TSan 漏记等待时的解锁。板间差异和替换等待后复测支持这项兼容性判断。 [异常堆栈](../../outputs/edgevision-m4-part-a/4/tsan-ctest.log) · [评审定位](reviews/M4_PART_A_REVIEW.md)

**修复** `MqttReporter` 改用 RAII `WakePipe`，非阻塞、close-on-exec，释放队列锁后按单调时钟期限 `poll()`。队列从空变非空与 `stop()` 都能唤醒，队列通知不会提前结束重连退避。客户端另有唤醒管道中断 socket 等待。网关单测改用原子条件与有期限轮询保留卡帧和释放场景。 [补丁](../../outputs/edgevision-m4-part-a/reverification.patch) · [客户端](../src/output/mqtt_client.cpp) · [网关单测](../tests/test_gateway.cpp)

**复验** 4 与 1N 的全量 TSan 均通过，保留 `halt_on_error=1:exitcode=66`。三种模式在两板的 MQTT 单测均报告 `FDs before=5, after=5`，涉及溢出、重连和关停路径。 [4 三种模式](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 三种模式](../../outputs/edgevision-m4-part-a/1n/reverification/session.log)

### 3.3 M3 N1 · GCC 12 的 fence 编译诊断在 M4 关闭

**[BUG]**
**现象** M3 的 1N GCC 12 全量 TSan 在 `osd_drawer.cpp` 的 `std::atomic_thread_fence` 遇到 `-Werror=tsan`，编译退出 2，当时只复验并发子集。 [M3 失败原文](../../outputs/edgevision-m3-part-c/1n/tsan-build.log) · [M3 复盘](M3_DEBUG_LESSONS.md)

**定位与修复** 诊断发生在插桩编译阶段。OSD 在 `__SANITIZE_THREAD__` 下只排除该 fence，保留 CPU 访问 DMA-BUF 的 START/END 同步与生产构建 fence。以哨兵检查可见区界外的 Y、UV 和 stride padding，并单测 `CH<id>` 和 `#<track_id>`。 [同步代码](../src/output/osd_drawer.cpp) · [OSD 单测](../tests/test_osd.cpp)

**复验** M4 首轮 1N 的 TSan 已能全量构建且 `osd` 通过，当时余下的失败是 B1。最终 1N 全量 TSan **10/10**，构建与 CTest 均退出 0，编译警告 0。 [首轮 TSan](../../outputs/edgevision-m4-part-a/1n/tsan-ctest.log) · [复测构建](../../outputs/edgevision-m4-part-a/1n/reverification/tsan-build.log) · [复测 CTest](../../outputs/edgevision-m4-part-a/1n/reverification/tsan-ctest-detail.log)

### 3.4 把首轮、修复后与板上运行的范围写在一起

**[SPEC]**
Part A 复测公共选项为 `-DEV_BUILD_TESTS=ON -DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON` 和 `-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror'`。板卡 `4` 用 `-DEV_BUILD_RK3588=ON`，`1n` 用 `OFF`。每次用 `cmake --build <目录> --parallel 3`，在对应目录执行 `ctest --output-on-failure`。 [4 配置、构建与退出](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 配置、构建与退出](../../outputs/edgevision-m4-part-a/1n/reverification/session.log)

| 模式 | 构建与运行选项 | `4` 首轮 → 复测 | `1n` 首轮 → 复测 |
| --- | --- | --- | --- |
| Release | `-DCMAKE_BUILD_TYPE=Release -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=OFF` | 9/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/4/release-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/4/reverification/release-ctest.log) | 9/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/1n/release-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/1n/reverification/release-ctest.log) |
| ASan/LSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=ON -DEV_ENABLE_TSAN=OFF`。复测另加 `-fno-pie` 到 CXX flags，`-DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie`。运行用 `ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23`。 | 9/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/4/asan-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/4/reverification/asan-ctest.log) | 9/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/1n/asan-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/1n/reverification/asan-ctest.log) |
| TSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=ON`。运行用 `TSAN_OPTIONS=halt_on_error=1:exitcode=66`。 | 7/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/4/tsan-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/4/reverification/tsan-ctest.log) | 9/10 → 10/10。 [首轮](../../outputs/edgevision-m4-part-a/1n/tsan-ctest.log) · [复测](../../outputs/edgevision-m4-part-a/1n/reverification/tsan-ctest.log) |

六组首轮配置与编译均退出 0、警告 0，CTest 均退出 8。修复后六组配置、构建、CTest 均退出 0，编译警告 0，无 sanitizer 报告。1N 与 4 跑完全部 CTest，独立 Windows/Linux 宿主构建未验收，宿主预检记录了 Docker、WSL 等可用性问题，板端套件提供通过证据。 [4 首轮会话](../../outputs/edgevision-m4-part-a/4/session.log) · [1N 首轮会话](../../outputs/edgevision-m4-part-a/1n/session.log) · [4 复测](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 复测](../../outputs/edgevision-m4-part-a/1n/reverification/session.log) · [宿主预检](../../outputs/edgevision-m4-part-a/host-preflight.log)

**[NOTE]**
4 用单路旧 CLI 与四路新 CLI 做无帧回环关停，均退出 0、FD `3 → 3`。1N 的 `bash -n` 退出 0，模拟 FFmpeg 脚本收到 TERM 后退出 143、子进程残留 0。Part B 在双方的 Release 公共选项上追加 `-DCMAKE_EXPORT_COMPILE_COMMANDS=ON`，两板各 10/10，配置、编译、CTest、MediaMTX 配置校验均退出 0。硬件实流与长测发生在 Part B 的 Release 栈，sanitizer 覆盖范围见上表。 [4 CLI](../../outputs/edgevision-m4-part-a/4/reverification/cli.log) · [1N 脚本](../../outputs/edgevision-m4-part-a/1n/reverification/scripts.log) · [Part B 4 构建](../../outputs/edgevision-m4-part-b/4/release-build.log) · [Part B 1N 构建](../../outputs/edgevision-m4-part-b/1n/release-build.log)

## 4. Part B 的部署与故障隔离

### 4.1 旧镜像装 Broker，按包源、连接和命令分别取证

**[BUG]**
**现象** 4 的 Debian 11 APT 安装 `mosquitto` 时，旧镜像上的 bullseye-security 包 URL 返回 404，APT 退出 100。尝试常规 Debian 源时已经收到索引响应，SSH 随后报 `Connection reset` 并退出 255，该次 APT 结果未取到。 [APT 首轮](../../outputs/edgevision-m4-part-b/4/mqtt-packages.log) · [常规源重试](../../outputs/edgevision-m4-part-b/4/mqtt-official-retry.log)

**定位** 先区分远端文件缺失与管理会话断开，再从板端 APT 索引取 arm64 包的依赖、文件名和 SHA-256。后续本地包安装还遇到 `Permission denied`，检查 APT 下载用户对暂存目录的遍历权限与归档的读取权限。 [索引下载计划](../../outputs/edgevision-m4-part-b/4/mqtt-download-plan.log) · [本地包失败](../../outputs/edgevision-m4-part-b/4/mqtt-install-with-deps.log)

**处理** 在宿主从 Debian Archive 取回五个缺失包，逐个与板端索引哈希比对，日志均为 `apt_match=yes`。调整暂存目录和包权限后，将归档包传给 APT 安装，其他可用依赖由 APT 解决。停用包安装时启动的系统服务，由测试进程单独绑定 `127.0.0.1:1883`。 [归档包 SHA-256](../../outputs/edgevision-m4-part-b/4/mqtt-download-transfer.log) · [安装与停服务](../../outputs/edgevision-m4-part-b/4/mqtt-installed.log) · [回环监听配置](../../outputs/edgevision-m4-part-b/board-run.py) · [Broker 会话](../../outputs/edgevision-m4-part-b/4/soak/mosquitto.log)

**复验** APT 与停服务步骤均退出 0，`dpkg-query` 确认 `mosquitto` 与 `mosquitto-clients` 均为 `2.0.11-1+deb11u2`。非交互 PATH 找不到 Broker 时，原探测退出 127。改用 `/usr/sbin/mosquitto -h` 得到 2.0.11 和退出 3，`mosquitto_sub --help` 得到 2.0.11 和退出 1。真正的互通证据来自回环连接、订阅与收包。 [包安装和 PATH](../../outputs/edgevision-m4-part-b/4/mqtt-installed.log) · [版本与帮助退出码](../../outputs/edgevision-m4-part-b/4/mqtt-versions.log) · [实流订阅](../../outputs/edgevision-m4-part-b/4/soak/mosquitto.log)

### 4.2 单停 sim2 时用其余三路作同期对照

**[NOTE]**
**现象与注入** 1N 只停止 `sim2` 的 FFmpeg 子进程，`sim2-down.done` 到 `sim2-up.done` 为 **12.024 s**。4 在 ch2 源端读到 EOF，随后输出出现 **14** 个连续空发布窗口。两种时长分别来自进程标记和逐秒视频窗口。 [1N 注入](../../outputs/edgevision-m4-part-b/fault-isolation/1n/supervisor.log) · [4 应用日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) · [故障汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json)

**定位与处理** 按 ch2 的零发布窗口对齐 ch0/ch1/ch3 的统计，直连与 MediaMTX 继续服务健康通道。只重启同一片段的 `sim2` 发布，4 的 ch2 RTSP/TCP 自行重试，源 generation 变化后等待关键帧再恢复硬解。应用曾记录发布端 `Broken pipe`，恢复窗口仍需检查实际发布数。 [源与解码重建](../src/pipeline/stream_main.cpp) · [1N 重启记录](../../outputs/edgevision-m4-part-b/fault-isolation/1n/sim2-restarted.log) · [4 逐秒日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log)

**复验** ch0/ch1/ch3 在 ch2 零发布区间的平均输出为 **14.9410 / 15.0120 / 15.0118 FPS**。ch2 首个恢复窗口输入 15 帧、编码 15 帧、发布 7 帧、`publish_drops=8`，之后恢复到正常吞吐。用 `published` 判断恢复能区分重新收到图像和重新供读端消费。 [故障汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [4 逐秒日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) · [MediaMTX](../../outputs/edgevision-m4-part-b/fault-isolation/4/mediamtx.log)

### 4.3 单停 mosquitto 时对齐视频窗口和订阅续收

**[NOTE]**
**现象与注入** 4 只重启测试 Broker，停机标记相隔 **18.229 s**，视频和原订阅进程继续运行。用应用窗口起止时刻筛出完全落在停机期间的 **18** 个逐秒窗口。 [4 监督器](../../outputs/edgevision-m4-part-b/fault-isolation/4/supervisor.log) · [统计口径](../../outputs/edgevision-m4-part-b/summarize.py) · [故障汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json)

**定位与处理** 逐秒对齐 `gateway_stats` 与 Broker 连接记录。MQTT worker 负责心跳与退避重连，视频线程提交到有界队列即可继续。恢复后等客户端重新连上，并从 Broker 的 `Sending PUBLISH` 和原订阅记录核对告警链路。 [上报实现](../src/output/mqtt_reporter.cpp) · [4 逐秒日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) · [Broker](../../outputs/edgevision-m4-part-b/fault-isolation/4/mosquitto.log) · [订阅数据](../../outputs/edgevision-m4-part-b/fault-isolation/4/mqtt-json.log)

**复验** ch0–ch3 分别为 **14.9631 / 15.0185 / 15.0184 / 15.0185 FPS**，窗口内四路持续发布。`mqtt_connected 1 → 0 → 1`，`mqtt_reconnects 0 → 1`，`mqtt_drops=0`，Broker 恢复后向原订阅进程续发 **134** 条。这个短故障没有填满队列，队列满时的行为由 Mock 用例验证。 [故障汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [Broker 交付记录](../../outputs/edgevision-m4-part-b/fault-isolation/4/mosquitto.log) · [Mock 背压测试](../tests/test_mqtt.cpp)

## 5. 21 分钟长测、分段耗时与退出证据

### 5.1 吞吐以四路就绪为持续时间起点

**[SPEC]**
四路都可发布后持续 **1,260.000 s（21 分钟）**。应用汇总计时 **1,261.33 s**，包含就绪前的运行，计输入 **75,641**、发布 **75,623**，以应用汇总计时得到 **59.9547 FPS**。就绪后第 60 s 起各路 **1,197** 个窗口，均有发布。 [监督器时钟与就绪](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [应用逐秒及总计](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [结构化汇总](../../outputs/edgevision-m4-part-b/summary.json)

| 通道 | 输入 / 发布帧 | 输出 FPS | 源 / 背压 / 解码 / 过期 / 发布丢弃 | 保序跳过 | 板内 P50 / P99（ms） |
| --- | ---: | ---: | ---: | ---: | ---: |
| ch0 / cam | 18,912 / 18,906 | 14.9889 | 4 / 4 / 0 / 1 / 0 | 0 | 94.5 / 167.5 |
| ch1 / sim1 | 18,905 / 18,905 | 14.9881 | 10 / 0 / 0 / 0 / 0 | 0 | 93.5 / 148.5 |
| ch2 / sim2 | 18,912 / 18,908 | 14.9905 | 4 / 3 / 0 / 1 / 0 | 0 | 97.5 / 146.5 |
| ch3 / sim3 | 18,912 / 18,904 | 14.9873 | 2 / 6 / 0 / 1 / 0 | 0 | 102.5 / 150.5 |

表中计数对应 4 的 `stream_summary`。板内延迟从 4 收包时刻计到本机 RTSP 发布成功，包含等待和各阶段处理。源端丢弃和应用接收的计数边界各自定义，读端播放时延需要单独测量。 [原始应用汇总](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [耗时计算](../src/pipeline/stream_main.cpp) · [统计口径](../src/pipeline/stream_metrics.hpp)

**[NOTE]**
逐秒板内 P99 的首末各 60 窗口取中位数，ch0–ch3 为 **149.25 → 165.0、122.5 → 61.0、109.75 → 104.5、116.75 → 133.5 ms**。有些通道尾部上升，有些下降。结合持续发布和逐路丢弃计数，本次运行未见持续积压。延迟分位数主要描述成功发布帧，过期丢弃需一并解释。 [逐秒原始日志](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [首末窗口汇总](../../outputs/edgevision-m4-part-b/summary.json)

### 5.2 NPU P50 下降，先验证频率再归因

**[SPEC]**
4 的 NPU 段 `run_ms` 在 M3 Part C 单路的 P50 为 **26 ms**，M4 四路各为 **18 ms**，RGA、RKNN I/O 和 CPU 后处理另行计时。M4 四路 MPP 解码段 P50 **61.5–64.5 ms**、P99 **88.5–130.5 ms**，编码段 P50 **8–8.5 ms**、P99 **49.5–57 ms**。解码段以帧时间戳到收到解码帧的年龄计，包含收包后的等待。各阶段 P99 取样对象与尾部时刻可以不同，直接相加无法得到板内 P99。 [M3 原始长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) · [M4 各阶段原始汇总](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [计时边界](../src/pipeline/stream_main.cpp)

**[?]**
四路任务来得更连续，可能减少了 NPU `devfreq` 的低频驻留或切频等待。当前资源表只采核负载，缺少与单帧推理对齐的频点和温度序列，跨 M3/M4 的观察也包含输入与并发变化。M5 可在同板固定模型、输入和热状态，交替比较单路/四路与默认调频/固定频点，记录 `cur_freq`、温度、利用率及 `run_ms` 分位数，再判断 P50 差异有多少来自调频。 [采样列](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [Part B 评审与 M5 线索](reviews/M4_PART_B_REVIEW.md)

### 5.3 收到的 JSON 与画面分别验证

**[SPEC]**
4 的 `mosquitto_sub` 共捕获 **3,997** 行，**3,997/3,997** 通过 `ev.alert.v1` 字段、值域、通道和轨迹生命周期校验，`errors=[]`，校验退出 0。校验以 `(channel_id, track_id)` 追踪从 `track_new` 到后续事件的合法顺序，逐通道检查帧 ID 非递减。长测 `mqtt_drops=0`、`mqtt_reconnects=0`。 [JSON 原文](../../outputs/edgevision-m4-part-b/4/soak/mqtt-json.log) · [校验实现](../../outputs/edgevision-m4-part-b/validate-alerts.py) · [校验报告](../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json) · [应用计数](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log)

| 通道 | `track_new` | `track_active` | `track_lost` | PC 代表帧与探测 |
| --- | ---: | ---: | ---: | --- |
| ch0 | 46 | 1,158 | 41 | [CH0 抓帧](../../outputs/edgevision-m4-part-b/pc/soak-ev0.png) · [ffprobe](../../outputs/edgevision-m4-part-b/pc/soak-ev0-ffprobe.json) |
| ch1 | 113 | 609 | 110 | [CH1 抓帧](../../outputs/edgevision-m4-part-b/pc/soak-ev1.png) · [ffprobe](../../outputs/edgevision-m4-part-b/pc/soak-ev1-ffprobe.json) |
| ch2 | 225 | 720 | 222 | [CH2 抓帧](../../outputs/edgevision-m4-part-b/pc/soak-ev2.png) · [ffprobe](../../outputs/edgevision-m4-part-b/pc/soak-ev2-ffprobe.json) |
| ch3 | 3 | 750 | 0 | [CH3 抓帧](../../outputs/edgevision-m4-part-b/pc/soak-ev3.png) · [ffprobe](../../outputs/edgevision-m4-part-b/pc/soak-ev3-ffprobe.json) |

Windows 四路 RTSP/TCP 探测和抓帧均退出 0，码流为 H.264 1920×1080、`has_b_frames=0`。目视复核的代表帧有 `CH0` 至 `CH3`、带 `#<track_id>` 的绿框，未见 stride 错行或色度异常。持续 PC 拉流仅对 `/ev0` 验了 **180 s**，退出 0。JSON 校验支持已捕获事件的连续性结论，实景身份精度和 QoS 0 在任意网络条件下的交付率仍需独立量化。 [四路审核与命令记录索引](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) · [单路持续读端](../../outputs/edgevision-m4-part-b/pc/soak-ev0-sustained.log)

### 5.4 把稳定期 FD、退出快照与进程回收分开看

**[SPEC]**
两个板卡在四路就绪后的稳定区间各保留 **1,200** 个资源样本。整板 CPU 用采样首末的 busy/total ticks 差值，应用 CPU 用单逻辑核为 100% 的归一化口径。 [1N 原始采样](../../outputs/edgevision-m4-part-b/1n/feed/resources.csv) · [4 原始采样](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [采样公式](../../outputs/edgevision-m4-part-b/summarize.py)

| 板卡与进程 | 整板 CPU | 进程 RSS 首值 → 末值 | 进程 FD | 证据 |
| --- | ---: | ---: | ---: | --- |
| `1n` · `ev_ipc` | 23.381% | 28,636 → 28,900 KiB | 恒为 22 | [起点](../../outputs/edgevision-m4-part-b/1n/feed/soak-observed-start) · [采样](../../outputs/edgevision-m4-part-b/1n/feed/resources.csv) |
| `4` · `edge_vision` | 14.192% | 122,732 → 123,780 KiB | 恒为 177 | [采样](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [汇总](../../outputs/edgevision-m4-part-b/summary.json) |

**[NOTE]**
**现象** 长测曲线的 177 是运行中的进程 FD 数，应用的 `stream_fds before=3 after=6` 是进入管线前与退出前的另一次计数，短故障运行也记录了 `3 → 6`。 [长测应用](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [故障应用](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log)

**定位** 管线先停止拉流并 join 输入，再停池、关闭保序并 join 输出，最后停止 MQTT 并尽可能排出可写告警。应用在管线对象析构并调用 `closelog()` 后计数，采样时进程仍在运行。M4 的 `fd-probe.c` 预留了 `startup`、`after_closelog` 和 `preload_destructor` 三个快照点，可列出 `/proc/self/fd` 的目标并排除枚举用的临时 FD。 [关停实现](../src/pipeline/stream_main.cpp) · [M4 探针源码](../../outputs/edgevision-m4-part-b/fd-probe.c)

**[?]**
M3 的 `strace` 曾看到某些 SDK 句柄晚于应用快照关闭，M4 也可能存在类似的进程级生命周期。本轮留存的探针是源码，缺少描述符目标快照，退出快照的三个额外 FD 仍待逐个归因。稳定期未见持续 FD 增长，退场检查也未发现残留。 [M3 SDK FD 对照](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) · [M4 资源表](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [M4 退场](../../outputs/edgevision-m4-part-b/4/post-run-cleanup.log)

**[SPEC]**
SIGTERM 后，4 的 `edge_vision` 约 **0.37 s** 退出 0，Broker 日志收到 `DISCONNECT`。4 的 MediaMTX、Broker、订阅进程与 1N 的 `ev_ipc`、MediaMTX 均退出 0。1N 的模拟流脚本退出 143，重启后的 `sim2` FFmpeg 退出 255，对应进程均已回收，两个监督器退出 0。 [4 退出](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [1N 退出](../../outputs/edgevision-m4-part-b/1n/feed/supervisor.log) · [Broker DISCONNECT](../../outputs/edgevision-m4-part-b/4/soak/mosquitto.log)

双板事后检查退出 0，均记录残留进程和测试端口监听为 0、临时工作目录移除、授权文件未变，4 的系统 Broker 为 `inactive`，`wlan0 power_save` 已恢复为 `on`。RSS 与 FD 曲线、Part A 插桩检查和进程回收是三项互补证据。 [1N 清理](../../outputs/edgevision-m4-part-b/1n/post-run-cleanup.log) · [4 清理](../../outputs/edgevision-m4-part-b/4/post-run-cleanup.log) · [网络恢复](../../outputs/edgevision-m4-part-b/4/wlan-power-restore.log)

## 6. 面试讲解与动手练习

### 6.1 90 秒项目讲法

**[NOTE]**
> M4 是双板四路边缘网关。1N 把一路 IMX415 经 MPP 硬编发出去，另用三段 H.264 录像按实时时间戳循环推流。4 用四路 MPP 硬解和一个共享三核 INT8 池，每路最多保留四个在途帧，推理完成后各自保序和跟踪。ByteTrack 用低分框维持短时失去置信度的轨迹，交叉交换 ID 时我用早交叉用例把问题缩到 Kalman 的速度初始化，取连续两次观测差来修复。输出在 RGA3 复制的 NV12 副本上画通道和 ID，再逐路 MPP 硬编。告警由有界后台 MQTT 队列发送，旧 TSan 的定时等待问题改用可唤醒的 poll 后，两板全量通过。实流中分别停一路源和 Broker，健康视频继续发布，两者都自动恢复。最后四路就绪后跑了 21 分钟，应用输出 59.9547 FPS，订阅端捕获的 3,997 条告警全通过校验。讲扩容时我会同时看解码、编码尾延迟和资源曲线，三核利用率只是其中一项。

[早交叉对照](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log) · [4 复测](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 复测](../../outputs/edgevision-m4-part-a/1n/reverification/session.log) · [故障证据](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [长测原始日志](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [MQTT 校验](../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json)

### 6.2 常见追问

**[NOTE]**
用任务书的七项 DoD 串起设计、测试、双板构建、证据留档、故障隔离、长测和教学交付。回答时先说观察边界，再给实现或原始日志。 [DoD](tasks/M4_MULTISTREAM_AND_TRACKING.md)

| 面试官的问题 | 可直接回答的要点 |
| --- | --- |
| **1 · DoD 1** 一真三录解决了什么，怎么证明兼容 M3 | 复用原 `/cam` MPP 码流并按实时节奏回放，压测具备可复现输入。老 `--src/--out` 与新 `--channel` 都在 4 做了回环关停，真实四路另有 Part B。 [片段](../../outputs/edgevision-m4-part-b/1n/feed-preflight/supervisor.log) · [CLI](../../outputs/edgevision-m4-part-a/4/reverification/cli.log) |
| **2 · DoD 1/2** 为什么完成顺序不能直接交给跟踪器 | 每个 worker 完成时间不同。用通道 ID 分路，用帧 ID 恢复各路时间顺序。测试故意滞留一路结果，验证健康路有序消费并回收迟到租约。 [路由与准入](../src/pipeline/gateway_inference.hpp) · [网关断言](../tests/test_gateway.cpp) |
| **3 · DoD 2** ByteTrack 的低分框什么时候能续轨 | 高分先匹配，未匹配且上一帧仍可见的确认轨迹才用低分框补关联。同类门控、禁止低分新建和 Lost 的高分找回都有断言。 [跟踪测试](../tests/test_tracker.cpp) |
| **4 · DoD 2/4** B1 为什么要同时保留晚交叉与早交叉 | 返工前旧用例已过，早交叉仍能复现速度来不及建立。两帧初始化后，同时验原用例和早交叉，按逐帧 ID 而非框数验收。 [对照](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log) · [补丁](../../outputs/edgevision-m4-part-a/reverification.patch) |
| **5 · DoD 3** B2 与 N1 分别是哪一层的问题 | N1 是 1N GCC 12 的 TSan 编译诊断，B2 是 4 旧 TSan 对定时等待的运行时报告。保留严格编译与插桩，分别调整 fence 编译分支和等待原语。 [M3 诊断](../../outputs/edgevision-m3-part-c/1n/tsan-build.log) · [M4 TSan 栈](../../outputs/edgevision-m4-part-a/4/tsan-ctest.log) |
| **6 · DoD 3/4** 怎样签字确认 Part A 真实跑完全量 | 从两板会话核对精确 CMake 标志、编译告警、实际 10 项测试名称和 CTest 退出。初轮失败与复测通过各有原始文件。 [4 会话](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 会话](../../outputs/edgevision-m4-part-a/1n/reverification/session.log) |
| **7 · DoD 5** 何以证明一路恢复且其他路不受影响 | 以 ch2 连续空发布窗口对齐其它三路，另查重启后 ch2 的输入、编码和真正发布。源暂停秒数用注入标记计算。 [故障窗口](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [应用原文](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) |
| **8 · DoD 5/6** Broker 停机时默认策略会丢告警吗 | 让视频继续，通过有界队列缓存，溢出时舍弃最旧事件并计数。短停机没有耗尽队列，Mock 用例专门验证溢出、续发与终止。 [短停汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [Mock 断言](../tests/test_mqtt.cpp) |
| **9 · DoD 6** 同为 1080p，为什么 OSD 还要看 1088 | MPP 返回的存储行用于确定 UV 起点，裁剪用 1080 可见行。RGA3 先复制，编码器消费独立副本。PC 四路抓帧与 padding 单测分别提供实流和边界证据。 [硬解布局](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [OSD 测试](../tests/test_osd.cpp) · [PC 审核](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) |
| **10 · DoD 6** 四路接近 60 FPS 能证明什么 | 它是 4 本地发布端在本次工作负载下的吞吐。要讨论尾延迟、扩容或播放体验，还要看逐路窗口、阶段 P99、资源和 Windows 读端持续测试。 [运行汇总](../../outputs/edgevision-m4-part-b/summary.json) · [Windows 持续读端](../../outputs/edgevision-m4-part-b/pc/soak-ev0-sustained.log) |
| **11 · DoD 6** 177 个 FD 与退出时多 3 个如何解释 | 177 是稳定运行期截面，退出快照 3 → 6 留下待归因项。将资源趋势、`SIGTERM` 退出、端口和进程检查串起来，具体句柄归属需要探针快照。 [原始采样](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [退出日志](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [清理](../../outputs/edgevision-m4-part-b/4/post-run-cleanup.log) · [探针](../../outputs/edgevision-m4-part-b/fd-probe.c) |
| **12 · DoD 7** 怎么让别人重算结论并判断下一步 | 用 Part A 会话和补丁追溯修复，用 Part B 原始逐秒和订阅日志重算吞吐、故障窗口与合法告警数，版本和开关回查环境报告。把 NPU 频率解释保留为待验证假设。 [环境](ENV_REPORT.md) · [基准](BENCHMARK_TEMPLATE.md) · [原始统计入口](../../outputs/edgevision-m4-part-b/summarize.py) · [校验器](../../outputs/edgevision-m4-part-b/validate-alerts.py) |

### 6.3 四个递进练习

**[NOTE]**
所有练习可以离线完成。每项交付一份可与现有证据逐行核对的结果。

1. **先手算，再看回归。** 从两次相邻中心观测推出速度与位置的方差及互协方差。用 `crossing(104)` 和 `crossing(34)` 画出每次观测的中心，标出早交叉发生于哪次预测。交付速度初始化前后的代价关系图，并解释有缺帧时应采用哪条更新分支。 [跟踪测试](../tests/test_tracker.cpp) · [修复补丁](../../outputs/edgevision-m4-part-a/reverification.patch) · [基线](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log)
2. **读断言，推演三个通道。** 记录合成网关中 ch2 饱和、ch9 有序消费、ch15 没有输入的过程，逐步写下在途数、超限丢弃数、保序跳过数和租约数。把 MQTT Mock 的饱和用例放在旁边，指出两个队列分别舍弃哪一条数据。交付一张状态表。 [网关测试](../tests/test_gateway.cpp) · [MQTT Mock](../tests/test_mqtt.cpp) · [4 插桩实跑](../../outputs/edgevision-m4-part-a/4/reverification/tsan-ctest-detail.log)
3. **复算故障窗口。** 从四份 `.done` 标记算两段停机，用应用日志重算对应窗口 FPS，找到 ch2 第一条恢复发布以及 MQTT 的状态迁移。交付时间线，分别圈出注入边界、健康通道对照区间和订阅续收证据。 [sim2 停](../../outputs/edgevision-m4-part-b/fault-isolation/1n/sim2-down.done) · [sim2 起](../../outputs/edgevision-m4-part-b/fault-isolation/1n/sim2-up.done) · [Broker 停](../../outputs/edgevision-m4-part-b/fault-isolation/4/broker-down.done) · [Broker 起](../../outputs/edgevision-m4-part-b/fault-isolation/4/broker-up.done) · [逐秒遥测](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) · [Broker 日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/mosquitto.log)
4. **做独立长测审计。** 从原始应用和监督器日志复算就绪时长、发布 FPS 及首末窗口 P99，核对两板 CSV 的 RSS/FD 与 JSON 事件。最后列出 PC 读端的覆盖边界、FD 快照缺口和能验证调频假设的一组 M5 对照。交付 DoD 6 验收表。 [应用原文](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [监督器](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [1N CSV](../../outputs/edgevision-m4-part-b/1n/feed/resources.csv) · [4 CSV](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [订阅 JSON](../../outputs/edgevision-m4-part-b/4/soak/mqtt-json.log) · [PC 验证](../../outputs/edgevision-m4-part-b/pc/visual-verification.md)

## 7. 教学网站用素材索引

**[SPEC]**
流程图可独立讲解。故障案例保留板卡、注入对象、时间基准与复验。性能图同时标注整板 CPU 与单核归一化 CPU、板内端点和采样窗口。

| 页面主题 | 本文位置 | 工程证据 |
| --- | --- | --- |
| 一真三录、双板拓扑与验证边界 | 第 1 节、第 2.1 节 | [片段预检](../../outputs/edgevision-m4-part-b/1n/feed-preflight/supervisor.log) · [四路实跑](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) |
| 五个选型与各自的证据范围 | 第 2 节 | [网关路由](../src/pipeline/gateway_inference.hpp) · [逐路指标](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [资源汇总](../../outputs/edgevision-m4-part-b/summary.json) |
| ByteTrack 交叉与双板 TSan 排障 | 第 3.1–3.4 节 | [早交叉对照](../../outputs/edgevision-m4-part-a/4/reverification/tracker-baseline.log) · [4 首轮 TSan](../../outputs/edgevision-m4-part-a/4/tsan-ctest.log) · [1N 最终 TSan](../../outputs/edgevision-m4-part-a/1n/reverification/tsan-ctest-detail.log) · [复测补丁](../../outputs/edgevision-m4-part-a/reverification.patch) |
| Broker 安装与独立故障注入 | 第 4 节 | [归档包哈希校验](../../outputs/edgevision-m4-part-b/4/mqtt-download-transfer.log) · [隔离汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [事件日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/mqtt-json.log) |
| 四路长测、吞吐图、分段尾延迟与稳定性 | 第 5 节 | [逐秒日志](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [资源采样](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [JSON 校验](../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json) · [PC 图像索引](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) |
| 面试、DoD 与递进练习 | 第 6 节 | [任务书](tasks/M4_MULTISTREAM_AND_TRACKING.md) · [Part A 评审](reviews/M4_PART_A_REVIEW.md) · [Part B 评审](reviews/M4_PART_B_REVIEW.md) |

**[NOTE]**
`outputs/` 指向仓库旁的本地原始证据。公开教学页可摘录匿名数值、流程图、脱敏字段或示意截图。实拍画面含人物及工位，使用获准的抓帧前应遮蔽人物、屏幕与工位识别信息。日志摘录应去掉本机路径、设备身份与访问材料。 [抓帧与审核](../../outputs/edgevision-m4-part-b/pc/visual-verification.md)

## 8. 修订记录

**[SPEC]**
1.0.0 汇入 Part A 首轮与返工复验、Part B 部署和故障隔离、四路长测及教学素材索引。
