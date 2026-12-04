# EdgeVision-RK M5 排障复盘与面试讲解

**Version 1.0.0** · EdgeVision-RK · 实测记录 2026-12-03 至 2026-12-04（UTC+08:00）

## 阅读与素材标记

`[SPEC]` 标记可核对的接口、配置和实测结果，`[BUG]` 记录已定位的问题及修复，`[NOTE]` 补充工程取舍与复算方法，`[?]` 保留待验证的解释。本文依据历史证据离线整理。 [架构](ARCHITECTURE.md) · [M5 任务书](tasks/M5_TUNING_SOAK_AND_DRIVER.md) · [基准 §4.5 与 §5](BENCHMARK_TEMPLATE.md) · [环境与命令](ENV_REPORT.md) · [Part A 评审](reviews/M5_PART_A_REVIEW.md) · [Part B 评审](reviews/M5_PART_B_REVIEW.md) · [Part C 评审](reviews/M5_PART_C_REVIEW.md)

## 1. 先看清 M5 的数据流与验证边界

**[SPEC]**
1N（RK3566）发布 IMX415 真机 `/cam`，三段 H.264 以 `-stream_loop -1 -re -c:v copy` 发布为 `/sim1..3`。4（RK3588S）经 `eth0` 直连拉取四路 1080p、标称各 15 FPS 的 RTSP/TCP 流。网关用 MPP 硬解，RGA3 和 `rknn_set_io_mem` 以 DMA-BUF 喂三核 RKNN，逐路保序并运行 ByteTrack。RGA3 将解码帧复制到独立 NV12 表面，OSD 按可见区裁剪并按实际 stride 写 Y/UV，再由 MPP 硬编发布 `/ev0..3`。跟踪事件经异步 MQTT 送到 4 的回环 Broker 和订阅器。 [双板部署与参数](../../outputs/edgevision-m5-part-c/launch-manifest.json) · [1N 监督器](../../outputs/edgevision-m5-part-c/final/1n/soak/supervisor.log) · [4 监督器](../../outputs/edgevision-m5-part-c/final/4/soak/supervisor.log) · [网关装配](../src/pipeline/stream_main.cpp)

```mermaid
flowchart TD
    subgraph A["Part A · 系统调优 · 4 拉取 1N 输入"]
        P["perf record -g · top -H · /proc 线程采样"] --> M["A/B/C/D · 绑核与 FIFO 对照"]
        N["单路 NPU devfreq 对照"] --> T["Config C · 默认 NPU governor"]
        M --> T
        I["MPP immediate out · 隔离 A/B"] --> D["长测沿用常规解码"]
        S["双板脱离 SSH 的监督器干跑"] --> R["Part C 开跑前演练"]
    end
    subgraph B["Part B · 1N 活体取证"]
        H["DTS · media-ctl · V4L2 · AIQ 日志"] --> K["对读公开 imx415.c 与 RKISP / VB2"]
        H --> X["IMX415 · 双 lane CSI-2 → D-PHY → RKISP mainpath"]
        K --> X
    end
    subgraph C["Part C · 双板脱离 SSH 拷机与离线复核"]
        F["1N · NV12 DMA-BUF → MPP 硬编 /cam<br/>另循环发布三路 H.264"] -->|"eth0 · 四路 RTSP/TCP"| G["4 · MPP 硬解 → RGA3 → 三核 RKNN<br/>保序 / ByteTrack → NV12 OSD → MPP 硬编"]
        G --> V["MediaMTX · /ev0..3"]
        G --> Q["异步 MQTT · Broker · JSON 订阅"]
        F --> E["板端自动退场 · 日志与退出状态"]
        V --> E
        Q --> E
        E --> O["离线核验 · 帧数、P99、RSS / FD、温度、告警"]
    end
    T --> G
    D --> G
    R --> F
    X --> F
```

| 验证边界 | 验收对象 | 实测范围与证据 |
| --- | --- | --- |
| Part A · 双板门禁与调度 | 默认 CLI、CPU 掩码、FIFO 权限回退、资源退出 | `4` 与 `1n` 的 Release、ASan/LSan、全量 TSan，另有实流 ASan/LSan 和 `4` 的 live FD 探针。 [门禁核验](../../outputs/edgevision-m5-part-a/verification.log) · [实现差异](../../outputs/edgevision-m5-part-a/implemented.patch) |
| Part A · `4` 带载实验 | CPU 热点、调度权衡、NPU 调频、解码等待、脱离 SSH | 四路 PMU，A/B/C/D 各 180 s，单路 governor 与四路解码各做独立对照，双板脱离短测各 60 s。 [剖析](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [对照数据](../../outputs/edgevision-m5-part-a/comparison.json) · [核验记录](../../outputs/edgevision-m5-part-a/verification.log) |
| Part B · `1n` 只读调查 | 活体 DTS、媒体链、V4L2 及 AIQ 与公开源码的对应 | 核对实际启用的链路、像素格式及驱动符号。板端确切源码版本待证。 [采集命令](../../outputs/edgevision-m5-part-b/1n/commands-main.log) · [源码回查记录](../../outputs/edgevision-m5-part-b/1n/public-source-verification.log) · [复核记录](../../outputs/edgevision-m5-part-b/verification.log) |
| Part C · 双板跨夜与离线复核 | 4 的本地视频发布与 MQTT 到达、双板资源与退场 | 双板各自计时，4 用 Config C。吞吐截止于本机发布，板内延迟始于 4 接收 RTSP 包。PC 持续播放和跨板采集到显示延迟留待另测。 [启动清单](../../outputs/edgevision-m5-part-c/launch-manifest.json) · [长测分析](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) · [4 退出](../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) · [1N 退出](../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json) |

## 2. 四个架构选型与工程取舍

### 2.1 调度矩阵用 Config C 平衡 P99 与极端尾延迟

**[SPEC]**
`--pin-a76` 和 `--rt-prio` 默认关闭，兼容单路 `--src/--out` 和多路 `--channel`。`pthread_setaffinity_np` 将 `ev-npu` 与 `ev-output` 约束在 `CPU4–7`（A76），将 `ev-ingest` 与 `ev-mqtt` 约束在 `CPU0–3`（A55）。少于 8 个在线 CPU 时记录告警并跳过绑核。`--rt-prio` 接受 `1..99`，只对推理和输出线程调用 `pthread_setschedparam(..., SCHED_FIFO, ...)`。 [调度接口](../src/common/thread_scheduling.hpp) · [调度实现](../src/common/thread_scheduling.cpp) · [CLI 接口](../src/pipeline/stream_options.hpp) · [CLI 解析](../src/pipeline/stream_options.cpp) · [回归用例](../tests/test_stream_tuning.cpp)

**[SPEC]**
4 上四组串行复用同一 1N 供流、模型和负载，统一用 `sudo -n` 启动，每轮冷却到 `41.500 °C` 或以下再开跑。四路就绪后各计时 `180.000 s`，各有 180 个资源样本，应用和 supervisor 均退出 0。下表的 FPS 及分位来自应用退出汇总，覆盖启动和收尾。P99 取四路 P99 中最大值，Max 取四路全部已测帧的最大值。 [矩阵命令和退出](../../outputs/edgevision-m5-part-a/4/campaign.log) · [逐通道对照](../../outputs/edgevision-m5-part-a/comparison.md) · [逐项 JSON](../../outputs/edgevision-m5-part-a/comparison.json) · [核验](../../outputs/edgevision-m5-part-a/verification.log)

| 组 | 生效配置与 NPU governor | 合计输入 / 输出 FPS | 最高通道 P99（ms） | 最大帧延迟（ms） | SoC 首样本 / 峰值（°C） |
| --- | --- | ---: | ---: | ---: | ---: |
| A · Baseline | 默认亲和性，`SCHED_OTHER`，`rknpu_ondemand` | 59.75 / 59.69 | 170.5 | 256.902 | 40.69 / 41.62 |
| B · A76 | `--pin-a76`，`SCHED_OTHER`，`rknpu_ondemand` | 59.74 / 59.59 | 154.0 | 512.757 | 38.85 / 40.69 |
| **C · A76 + FIFO** | **`--pin-a76 --rt-prio 20`**，热路径 `SCHED_FIFO 20`，`rknpu_ondemand` | **59.74 / 59.61** | **161.5** | **278.531** | 38.85 / 40.69 |
| D · C + 锁频 | C 的线程配置，加 NPU `performance` | 59.80 / 59.63 | 160.0 | 501.611 | 39.77 / 40.69 |

**[NOTE]**
采用 C 做跨夜基线。相对 A，最高通道 P99 从 **170.5 降到 161.5 ms**，样本 Max 从 256.902 增到 278.531 ms。B 的 P99 更低，但有 512.757 ms 尖峰。D 比 C 再低 1.5 ms，却有 501.611 ms 尖峰，四组 NPU 逐秒采样本来都在 1 GHz。C 的首尾快照均核对三条 `ev-npu` 和四条 `ev-output` 为 `CPU4–7`、`SCHED_FIFO 20`，接收和 MQTT 仍是 `SCHED_OTHER`。`278.531 ms` 只描述这轮短测的最大值，跨夜最大值见 §5.3。 [?] 每个矩阵配置只比较了本轮样本，稀有尖峰的触发条件和重复运行的方差尚未量化。 [C 起始线程](../../outputs/edgevision-m5-part-a/4/C/threads-start.log) · [C 结束线程](../../outputs/edgevision-m5-part-a/4/C/threads-end.log) · [D 调频与调度](../../outputs/edgevision-m5-part-a/4/D-live-scheduling-governor.log) · [完整对照](../../outputs/edgevision-m5-part-a/comparison.json)

### 2.2 MPP 即时出帧有通道收益，保留为隔离实验

**[SPEC]**
4 用同一组四路输入做两轮 60.000 s 对照，首个 SoC 样本均为 `39.769 °C`。隔离变体在 `mpp_init` 前以 `RK_U32{1}` 调用 `MPP_DEC_SET_IMMEDIATE_OUT`，四个解码器控制调用均返回 0，两轮应用与 supervisor 均退出 0。常规实现设置输入和输出超时，再初始化 AVC 解码器，按 MPP 回报的 stride、buffer group 和帧引用管理 NV12。解码段取收包时间戳到拿到输出帧的年龄，其中包括等帧。 [常规解码器](../src/codec/mpp_decoder.cpp) · [隔离构建](../../outputs/edgevision-m5-part-a/4/mpp-immediate-build.log) · [常规实跑](../../outputs/edgevision-m5-part-a/4/decoder-default/edge_vision.log) · [即时输出实跑](../../outputs/edgevision-m5-part-a/4/decoder-immediate/edge_vision.log) · [对照与退出核验](../../outputs/edgevision-m5-part-a/verification.log)

| 通道 | 常规解码 P50 / P99（ms） | 即时输出 P50 / P99（ms） | 同轮板内 P99（ms）常规 → 即时 |
| --- | ---: | ---: | ---: |
| ch0 | 66 / 134 | 2.5 / 8.5 | 168 → 94 |
| ch1 | 63.5 / 90 | 3.5 / 82.5 | 159 → 152 |
| ch2 | 65 / 88.5 | 61.5 / 88 | 170.5 → 144.5 |
| ch3 | 2.5 / 73.5 | 2.5 / 80 | 106.5 → 128.5 |

**[NOTE]**
ch0 和 ch1 的中位数下降最明显，ch2 的 `61.5 ms` 仍接近标称 15 FPS 的一帧间隔，ch3 的解码与板内尾部均变长。控制调用成功只证明 SDK 接受设置。保持试验变体独立，让跨夜结果对应已测的 Config C 与常规解码组合。编码端继续按实际 `hor_stride`、`ver_stride` 导入 DMA-BUF 并输出 H.264。 [?] 解码延迟里等待的具体来源、通道差异，以及编码尾部与 IDR 的关系，仍需按包、帧类型和阶段时间戳配对取证。 [逐段数据](../../outputs/edgevision-m5-part-a/comparison.json) · [编码器](../src/codec/mpp_encoder.cpp) · [M3 待验证项](M3_DEBUG_LESSONS.md)

### 2.3 跨夜运行由板端计时和收尾

**[SPEC]**
最终工作目录在两板各自的 `/home/cat` 下。`start` 用 `start_new_session=True` 启动监督器，stdin 指向空设备，服务与采样日志写入板端目录。监督器忽略 `SIGHUP`，通过 `/tmp/edgevision-m3-hardware.lock` 的非阻塞独占 `flock` 协调同板硬件访问。就绪后用单调时钟计时，用墙钟标记跨日志对照点，并按秒采样温度、频率、RSS 和 FD。到时逆序向子进程组发送 `SIGTERM` 并等待，超时才升级，最后用 `exit.json` 记录子进程状态和恢复审计。`status` 结合 PID 和启动标识判断当前运行实例，完成后直接读退出记录。 [监督器实现](../scripts/m5_12h_soak.py) · [启动清单](../../outputs/edgevision-m5-part-c/launch-manifest.json) · [60 s 干跑复核](../../outputs/edgevision-m5-part-a/verification.log)

| 方案 | 工程取舍 |
| --- | --- |
| **采用** · 板端监督、独立日志及定时退场 | SSH 只承担启动、查询和回收。先让 `1n` 供流，再启动 `4`。`1n` 的 `43,500 s` 预算长于 `4` 的 `43,200 s`，原始退出记录证实 4 先收尾。按演练日志速率估算磁盘占用，再按两倍速率加 `128 MiB` 缓冲预检。 [磁盘预算](../../outputs/edgevision-m5-part-c/disk-budget.json) · [4 退出](../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) · [1N 退出](../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json) |
| SSH 前台长挂 | 前台终端方便即时查看，连接中断、PC 休眠或 Wi-Fi 抖动会令会话本身成为运行依赖。独立启动与查询记录是脱离会话的验收依据。 [4 独立状态查询](../../outputs/edgevision-m5-part-a/4/dry-profile-status.log) · [1N 独立状态查询](../../outputs/edgevision-m5-part-a/1n/dry-run-status.log) |

### 2.4 由活体拓扑决定驱动与用户态解释

**[NOTE]**
任务书的 4-lane、经 `rkcif`、`NV12M` 是调查前的参考链路。实板按 DTS 双向 phandle 找到 **双 lane CSI-2 → D-PHY → `rkisp`**，`rkcif` MIPI 路径禁用。再用 `media-ctl` 的启用链接、`v4l2-ctl` 的 FourCC 和内存平面数、AIQ 启动日志逐层交叉。`MPLANE` 的采集 API 可以承载单内存平面的连续 `NV12`。`imx415` 的 `builtin` 身份由内核配置、`modinfo` 和运行时绑定共同确认。公开分支提供可读的驱动生命周期，板端精确 commit 留待验证。 [任务书](tasks/M5_TUNING_SOAK_AND_DRIVER.md) · [活体 DTS](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [媒体图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [格式](../../outputs/edgevision-m5-part-b/1n/video0.log) · [AIQ](../../outputs/edgevision-m5-part-b/1n/aiq-iq-journal.log) · [驱动笔记](IMX415_DRIVER_NOTES.md)

## 3. Part A 的热点定位、排障与双板门禁

### 3.1 `perf` 采集与报告分开，CPU 最大热点出现在编码包处理

**[BUG]**
**现象** 4 的系统 `perf` 包装器缺少 `perf_5.10`。临时工具补齐后，监督器内首次 `perf report --stdio` 超时，报告记录 `exit=None`，已落盘的样本仍可用。 [版本预检](../../outputs/edgevision-m5-part-a/4/runtime-probe.log) · [首次报告](../../outputs/edgevision-m5-part-a/4/dry-profile/perf-report.log) · [采集文件记录](../../outputs/edgevision-m5-part-a/4/dry-profile/perf-record.log)

**处理与复验** 根据板端 APT 索引校验 `linux-perf-5.10` 与 `libopencsd0` 包，临时解包后核对 `perf 5.10.262` 与实际 PMU 运行。`perf record -g` 采硬件 `cycles` 并退出 0，用已保存的 `perf.data` 离线生成 `--stdio` 报告，完整报告和 self 报告均退出 0。采集原文给出 **1,820 样本**，报告给出 **0 lost samples**。 [包校验](../../outputs/edgevision-m5-part-a/4/perf-package.log) · [依赖暂存](../../outputs/edgevision-m5-part-a/4/perf-dependency-staged.log) · [PMU 预检](../../outputs/edgevision-m5-part-a/4/perf-pmu-probe.log) · [完整报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-report.log) · [自耗报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log)

| 热点 | 线程与调用位置 | Self cycles |
| --- | --- | ---: |
| `ev::h264_nal_types` | `ev-output`，`MppEncoder::encode` 取出编码包后扫描 Annex-B 起始码 | **35.37%** |
| `ev::YoloPostProcess::run` | `ev-npu`，CPU 后处理 | 7.99% |
| `decode_distance` | `ev-npu`，检测框解码 | 2.43% |
| `__pi___inval_dcache_area` | `ev-npu`，经内核 `rknpu_gem_sync_ioctl` 进入缓存同步 | 2.06% |

**[NOTE]**
四路各配置 5 Mbps。硬编之后，每个输出包仍要解析 NAL，`h264_nal_types` 的逐字节扫描占了这次采样最大的 CPU 自耗份额。`top -H` 和 `/proc` 增量支持线程级定位，函数级 self 份额来自 PMU。部分 `librknnrt.so` 栈只能解析到地址，此轮也没有测过优化扫描后的速度。 [自耗调用栈](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [线程 top](../../outputs/edgevision-m5-part-a/4/dry-profile/top-H.log) · [线程 stat](../../outputs/edgevision-m5-part-a/4/dry-profile/thread-stat.jsonl) · [MPP 包处理](../src/codec/mpp_encoder.cpp) · [Annex-B 扫描](../src/codec/h264_packet.hpp)

### 3.2 共享锁失败发生在任何矩阵服务启动之前

**[BUG]**
**现象与定位** 首轮特权 A/B/C/D 的 `start` 都退出 0，代表脱离进程已派生。后续 `status` 均退出 1，监督器在打开 `/tmp/edgevision-m3-hardware.lock` 时报告 `EACCES`，发生在子进程启动前。首轮代码以创建方式打开 `/tmp` 中已存在的共享锁，切换到特权身份后触发权限问题。 [首轮 campaign](../../outputs/edgevision-m5-part-a/4/matrix-first-attempt/campaign.log) · [首次 root 锁探测](../../outputs/edgevision-m5-part-a/4/shared-lock-root-probe.log) · [环境定位](ENV_REPORT.md)

**修复与复验** 优先只读打开同一锁文件，缺失时用 `O_CREAT | O_EXCL` 创建，遇到并发创建则重开，随后仍对该文件持有非阻塞独占 `flock`。特权探测复跑退出 0，沿用同一源会话重跑 A/B/C/D，四组都有完整 180 s、各 180 个样本和干净退出。D 完成后恢复原 governor。 [实现差异](../../outputs/edgevision-m5-part-a/implemented.patch) · [锁探测复跑](../../outputs/edgevision-m5-part-a/4/shared-lock-root-probe-retry.log) · [矩阵复跑](../../outputs/edgevision-m5-part-a/4/campaign.log) · [活动检查](../../outputs/edgevision-m5-part-a/4/post-run-audit.log)

### 3.3 单路调频对照证伪 M4 的 NPU 频率解释

**[SPEC]**
M3 单路 NPU 段 P50 为 `26 ms`，M4 四路为 `18 ms`。M4 把负载增大后减少低频驻留列为假设。M5 固定 4、同一 1N `/sim1`、1080p H.264、标称 15 FPS 和三核池，只切换 NPU governor。两轮均计时 60 s，首个 SoC 同为 `38.846 °C`、峰值同为 `40.692 °C`，应用与 supervisor 均退出 0。 [M4 假设及口径](M4_DEBUG_LESSONS.md) · [对照和退出](../../outputs/edgevision-m5-part-a/comparison.json)

| Governor | 逐秒 `cur_freq`（60 个样本） | NPU `run_ms` P50 / P99 | 证据 |
| --- | --- | ---: | --- |
| `rknpu_ondemand` | 全部 1,000 MHz | 25.0 / 30.5 ms | [频率](../../outputs/edgevision-m5-part-a/4/NPU-default/resources.jsonl) · [应用](../../outputs/edgevision-m5-part-a/4/NPU-default/edge_vision.log) |
| `performance` | 全部 1,000 MHz | 25.5 / 30.5 ms | [频率](../../outputs/edgevision-m5-part-a/4/NPU-performance/resources.jsonl) · [应用](../../outputs/edgevision-m5-part-a/4/NPU-performance/edge_vision.log) |

**[NOTE]**
复测在相同的已采样频点上重现了单路约 25 ms，四路剖析各通道 NPU P50 为 17.5 ms，`rknpu_ondemand` 仍采到 1 GHz。固定 governor 没有复现 `26 → 18 ms` 的改善，证伪了当前可测的低频驻留解释。 [?] 真正根因仍未知，CPU 调度、缓存状态和并行提交都是待控变量。逐秒 `cur_freq` 的分辨率也不足以还原单帧内频率变化。 [四路资源](../../outputs/edgevision-m5-part-a/4/dry-profile/resources.jsonl) · [四路阶段统计](../../outputs/edgevision-m5-part-a/4/dry-profile/edge_vision.log) · [Part A 评审](reviews/M5_PART_A_REVIEW.md)

### 3.4 用 FD 目标和三类构建证据核对回收

**[SPEC]**
4 的 live 探针补齐了 M4 的 `stream_fds before=3 after=6` 归因。`startup` 有标准输入输出三个 FD，应用 `closelog()` 后额外三个目标是 `/dev/dma_heap/system-uncached`、`/dev/dri/card1`、`/dev/rga`。后续析构快照中已见部分描述符消失，退出前仍能看到设备句柄。应用内部计数、SDK 析构和进程回收处于不同时间点，最终核对 supervisor 与应用退出 0、残留进程与监听均为 0。 [探针原始输出](../../outputs/edgevision-m5-part-a/4/fd-live/edge_vision.log) · [退出状态](../../outputs/edgevision-m5-part-a/4/fd-live/exit.json) · [Part A 核验](../../outputs/edgevision-m5-part-a/verification.log) · [M4 待归因快照](M4_DEBUG_LESSONS.md)

**[SPEC]**
两板精确公共配置为 `-DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`，`4` 用 `-DEV_BUILD_RK3588=ON`，`1n` 用 `OFF`。各模式均使用 `-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror'`，ASan 另加 `-fno-pie`。使用 `cmake --build <build-dir> --parallel 3`，在构建目录跑 `ctest --output-on-failure`。每个单元格的 `0/0/0` 依次为 configure、build、CTest 退出码。 [门禁脚本](../../outputs/edgevision-m5-part-a/gates.sh) · [4 会话](../../outputs/edgevision-m5-part-a/4/gates-supervisor.log) · [1N 会话](../../outputs/edgevision-m5-part-a/1n/gates-supervisor.log)

| 模式 | 模式标志与运行环境 | `4` | `1n` |
| --- | --- | --- | --- |
| Release | `-DCMAKE_BUILD_TYPE=Release -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=OFF` | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/4/gates/release-ctest.log) | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/1n/gates/release-ctest.log) |
| ASan/LSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=ON -DEV_ENABLE_TSAN=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie`，`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1`，`LSAN_OPTIONS=exitcode=23` | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/4/gates/asan-ctest.log) | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/1n/gates/asan-ctest.log) |
| Full TSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=ON`，`TSAN_OPTIONS=halt_on_error=1:exitcode=66` | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/4/gates/tsan-ctest.log) | 0/0/0，11/11，0 警告。 [CTest](../../outputs/edgevision-m5-part-a/1n/gates/tsan-ctest.log) |

**[NOTE]**
两板用非 root 身份实测 `pthread_setschedparam(SCHED_FIFO)` 返回 `EPERM`，记录 WARN，请求 `SCHED_OTHER` 后用 `pthread_getschedparam` 确认策略与优先级 0，测试均退出 0。带流 ASan/LSan 时 `4` 测 `20.000506 s`，`1n` 测 `72.699130 s`，两板应用与 supervisor 都退出 0，未见诊断。Part C 实跑使用 Release，沿用这些短时插桩证据。 [4 非 root](../../outputs/edgevision-m5-part-a/4/gates/release-fallback.log) · [1N 非 root](../../outputs/edgevision-m5-part-a/1n/gates/release-fallback.log) · [4 实流 ASan](../../outputs/edgevision-m5-part-a/4/asan-live/exit.json) · [1N 实流 ASan](../../outputs/edgevision-m5-part-a/1n/asan-live/exit.json) · [诊断汇总](../../outputs/edgevision-m5-part-c/soak-12h-summary.md)

## 4. Part B 的 IMX415 驱动与设备树闭环

### 4.1 从 `modinfo` 的 PATH 问题走到源码证据边界

**[BUG]**
**现象与复验** `1n` 首次采集因默认 `PATH` 不含 `/sbin/modinfo` 提前退出 1。完整重跑逐项记录 `modinfo imx415` 退出 127，`/sbin/modinfo imx415` 退出 0 并返回 `filename: (builtin)`。再以 `CONFIG_VIDEO_IMX415=y`、`modules.builtin`、I²C 驱动链接和运行内核符号交叉确认。完整采集及断开后的独立核查均退出 0。 [初次采集](../../outputs/edgevision-m5-part-b/1n/commands-initial-attempt.log) · [完整命令](../../outputs/edgevision-m5-part-b/1n/commands-main.log) · [modinfo 原文](../../outputs/edgevision-m5-part-b/1n/modinfo-imx415-sbin.log) · [内核配置](../../outputs/edgevision-m5-part-b/1n/kernel-config.log) · [builtin 清单](../../outputs/edgevision-m5-part-b/1n/kernel-builtins.log) · [I²C 实例](../../outputs/edgevision-m5-part-b/1n/i2c.log) · [独立验证](../../outputs/edgevision-m5-part-b/verification.log)

**[?]**
`1n` 的运行内核为 `6.1.99-rk356x #9`。`build` 链接通往已安装 headers，`source` 链接缺失（目录检查退出 2），headers 专项搜索退出 0 且无 `imx415.c` 命中。宽范围搜索遇到 `/boot/lost+found` 权限不足并退出 1。该采集能确认的范围内未获得板端源码树或确切 commit。用已归档并带版本、源码散列的 Rockchip 与 LubanCat Linux 6.1 参考文件重建 `probe`、PM、开流、控件与 VB2 路径，再与符号、控件和 DTS 对照。寄存器表与板端二进制是否逐项一致尚未确认。 [内核版本](../../outputs/edgevision-m5-part-b/1n/kernel.log) · [目录检查](../../outputs/edgevision-m5-part-b/1n/kernel-tree-links.log) · [权限报错](../../outputs/edgevision-m5-part-b/1n/kernel-source-search.log) · [headers 搜索](../../outputs/edgevision-m5-part-b/1n/installed-headers-imx415.log) · [内核符号](../../outputs/edgevision-m5-part-b/1n/kernel-symbols.log) · [源码归档索引](../../outputs/edgevision-m5-part-b/1n/public-source-verification.log)

### 4.2 从物理链路、媒体图到一平面 NV12

| 观察点 | 1N 的读回结果与排障入口 |
| --- | --- |
| **[SPEC]** DTS 与 I²C | IMX415 绑定 `1-001a`，DTS 声明 `data-lanes = <1 2>` 和固定 `37.125 MHz` `xvclk`。沿 `remote-endpoint` 双向解析到 `rkisp-vir0`，`rkcif_mipi_lvds` 与对应 `sditf` 都是 `disabled`。 [端点属性](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [I²C 绑定](../../outputs/edgevision-m5-part-b/1n/i2c.log) · [D-PHY 启动](../../outputs/edgevision-m5-part-b/1n/dmesg.log) |
| **[SPEC]** 媒体数据面 | `m00_b_imx415 1-001a` → `rockchip-csi2-dphy0` → `rkisp-csi-subdev` → `rkisp-isp-subdev` → `rkisp_mainpath`。传感器 pad 回读 `SGBRG10_1X10/3864x2192`，ISP 裁剪后主节点输出 1080p。用 `media-ctl -p` 沿 `[ENABLED]` 链路区分实际主链和可枚举实体。 [媒体图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) |
| **[SPEC]** `/dev/video0` 格式 | `V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE`，FourCC `NV12`，`1920×1080`、`num_planes=1`、`bytesperline=1920`、`sizeimage=3,110,400 B`。Y/UV 是两个图像分量，当前由一个连续内存平面承载。`NV12M`（`NM12`）允许两个内存平面独立放置。现场还枚举 `NM12`，当前用 `NV12`。 [V4L2 回读](../../outputs/edgevision-m5-part-b/1n/video0.log) · [采集实现](../src/capture/v4l2_camera.cpp) |
| **[SPEC]** AIQ 反馈环 | 日志确认加载 `imx415_CMK-OT1522-FG3_CS-P1150-IRC-8M-FAU.json` 并初始化成功。AIQ 消费 `/dev/video8` ISP 统计，经 `/dev/video9` 回写 ISP 参数，`/dev/v4l-subdev3` 暴露曝光、模拟增益、消隐、链路频率和像素率。 [?] 此次采集没有验证镜头执行器的自动对焦。 [IQ 加载](../../outputs/edgevision-m5-part-b/1n/aiq-iq-journal.log) · [媒体统计链](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [传感器控件](../../outputs/edgevision-m5-part-b/1n/v4l-subdev3.log) |

### 4.3 把 `imx415.c` 与应用的缓冲区所有权接起来

**[NOTE]**
参考驱动中，`probe` 解析 endpoint lane 数、选取模式表并取得时钟、GPIO 和供电资源，上电读芯片 ID 后注册 subdev，由异步 notifier 接到媒体图。runtime PM 管上电和断电，`s_stream(1)` 取得 PM 引用，写模式与控件后退出 standby，停流时释放引用。线性模式的 VBLANK 控制更新 VTS 和曝光上限，空闲时可先缓存控件，开流重放。板端资料支持双 lane、传感器识别、启用链和控件回读，具体 I²C 写序列来自参考源码。 [源码核验](../../outputs/edgevision-m5-part-b/1n/public-source-verification.log) · [启动及控件日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log) · [驱动笔记](IMX415_DRIVER_NOTES.md)

**[SPEC]**
应用在 RKISP capture 节点用 `S_FMT` 取得有效 `bytesperline` 与 `sizeimage`，用 `REQBUFS` 分配 VB2 MMAP 队列，再按 index 和 plane 0 用 `EXPBUF` 导出 DMA-BUF。`QBUF → STREAMON → poll → DQBUF` 让 ISP 和应用轮转所有权。MPP 消费结束后，最后一个帧引用触发 `release_cb`，仍开流时将索引 `QBUF` 归还。保持 fd 只延长缓冲区寿命，帧引用的持有区间避免 ISP 提前覆写。停流唤醒等待者并禁止已持有帧再次入队。Part B 仅取现有只读证据，未新开流、修改控件或重启 AIQ。 [V4L2 持有与关停](../src/capture/v4l2_camera.cpp) · [帧引用](../src/common/frame_buffer.hpp) · [MPP DMA-BUF 导入](../src/codec/mpp_encoder.cpp) · [采集与退场](../../outputs/edgevision-m5-part-b/1n/commands-main.log) · [断开复查](../../outputs/edgevision-m5-part-b/1n/post-disconnect.log)

## 5. Part C 的 12 小时跨夜拷机与离线复核

### 5.1 演练发现进程枚举与统计口径的缺口

**[BUG]**
**现象与修复** `smoke-01` 暴露了 1N 回放进程发现问题。`sim-streams` 管理三个 FFmpeg，监督器应按进程组和启动身份跟踪发布者，也要检测独立退出的子进程。修订把 `ffmpeg` 和 `mosquitto_sub` 纳入进程识别，记录 `sim-streams` 组内回放器的 PID 与启动标识，将 `mqtt-json` 作为受管子进程并单独保存 stderr。首轮细节由修订差异追溯，完整退出证据来自 `smoke-02`。 [监督器差异](../../outputs/edgevision-m5-part-c/supervisor.diff) · [现行脚本](../scripts/m5_12h_soak.py)

**复验** `smoke-02` 的 `1n` 识别了三个回放器，计时约 95 s，`4` 计时约 35 s，两个 supervisor 均退出 0。1N 的 wrapper `143` 为预期 SIGTERM 状态，4 的网关、订阅器、Broker 和 MediaMTX 均退出 0。 [1N 进程发现](../../outputs/edgevision-m5-part-c/1n/smoke-02/supervisor.log) · [1N 演练退出](../../outputs/edgevision-m5-part-c/1n/smoke-02/exit.json) · [4 演练退出](../../outputs/edgevision-m5-part-c/4/smoke-02/exit.json)

**[BUG]**
**Phase 1** 本地控制器把 `gateway_stats` 的逐窗口 `published` 当作累计值求差，误判发布验证。修正后按原窗口帧数与时长复算。`4` 独立健康 SSH 距启动 SSH 返回 `132.972 s`，超过约定的 `90–120 s` 检查时段。利用板端从就绪起第 `90–119 s` 的 30 个资源样本补核覆盖，快照验证退出由 1 到 0。启动清单保留两板未同时满足 SSH 时间要求的标记。 [验证退出记录](../../outputs/edgevision-m5-part-c/phase1-verification-exit.log) · [重算逻辑](../../outputs/edgevision-m5-part-c/launch-soak.py) · [启动清单及限制](../../outputs/edgevision-m5-part-c/launch-manifest.json)

**[BUG]**
**Phase 2** 首版离线 MQTT 校验拒绝了 6 条合法的零基 `frame_id=0` 启动告警，ch1、ch2、ch3 各 2 条。按非负帧号修正后，M5 schema 校验与既有 M4 生命周期校验分别确认 **89,955/89,955（100.00%）**，M4 校验器退出 0。应用 `mqtt_sent=89955` 与订阅行数相等，`mqtt_drops=0`、`mqtt_reconnects=0`，订阅 stderr 为 0 B。 [订阅原文](../../outputs/edgevision-m5-part-c/final/4/soak/mqtt-json.log) · [M5 校验](../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json) · [M4 独立复核](../../outputs/edgevision-m5-part-c/mqtt-m4-validator-crosscheck.json) · [离线分析退出](../../outputs/edgevision-m5-part-c/phase2-analysis.log)

### 5.2 双板计时、调度与回收各有证据

**[SPEC]**
就绪后各自启动单调计时，两板 `completed_duration=true`。跨夜二进制采用 §3.4 的 Release 标志，`4` 与 `1n` 的配置、构建及 CTest 均退出 0，各 **11/11、0 警告**。再次区分历史 Part A 的 Debug 插桩门禁与跨夜 Release。整夜 ASan、硬件实流 TSan 与 Valgrind 未运行。 [4 Release 构建](../../outputs/edgevision-m5-part-c/4/release-build.log) · [1N Release 构建](../../outputs/edgevision-m5-part-c/1n/release-build.log) · [精确命令和跳过项](../../outputs/edgevision-m5-part-c/soak-12h-summary.md)

| 板卡 | Supervisor 实测时长与退出 | 子进程退出码 |
| --- | --- | --- |
| `4` | **43,200.0004 s**，退出 `0` | `edge_vision=0`、`mqtt-json=0`、`mosquitto=0`、`mediamtx=0`。 [退出 JSON](../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) |
| `1n` | **43,500.0006 s**，退出 `0` | `ev_ipc=0`、`mediamtx=0`、`sim-streams=143`（定时 SIGTERM）。三条 FFmpeg 正常收到 SIGTERM 的记录在同一日志，独立退出码和片段对应关系未记录。 [退出 JSON](../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json) · [回放日志](../../outputs/edgevision-m5-part-c/final/1n/soak/sim-streams.log) |

**[SPEC]**
4 起止两次 `chrt` 均退出 0，三条 `ev-npu` 和四条 `ev-output` 首尾都为 `CPU4–7`、`SCHED_FIFO 20`，证实 Config C 保持到收尾。各受管进程在逐秒采样中保持同一 PID，未见重启或崩溃。网关记录 4 次 RTSP 源连接和一次 SIGTERM，`1n` MediaMTX 的 4 条 TCP reset 与网关收尾同秒，时间与 teardown 一致。 [?] 服务端日志的秒级精度无法确定亚秒先后顺序。 [4 起始线程](../../outputs/edgevision-m5-part-c/final/4/soak/threads-start.log) · [4 结束线程](../../outputs/edgevision-m5-part-c/final/4/soak/threads-end.log) · [4 应用](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [1N 服务端](../../outputs/edgevision-m5-part-c/final/1n/soak/mediamtx.log)

**[SPEC]**
Phase 2 按 `4`、`1n` 顺序回收。状态查询、清单、归档与清理 SSH 均退出 0，传输逐文件核对字节数与 SHA-256，4 为 15 个文件、295,279,420 B，1N 为 12 个文件、55,340,922 B。远端工作目录移除后，两板均核验残留进程与监听为 0，授权文件未变，Wi-Fi power save 和 devfreq governor 与各板基线匹配。 [回收过程](../../outputs/edgevision-m5-part-c/phase2-collection.log) · [4 传输校验](../../outputs/edgevision-m5-part-c/final/4/transfer-verification.json) · [1N 传输校验](../../outputs/edgevision-m5-part-c/final/1n/transfer-verification.json) · [4 清理](../../outputs/edgevision-m5-part-c/final/4/post-cleanup.log) · [1N 清理](../../outputs/edgevision-m5-part-c/final/1n/post-cleanup.log)

### 5.3 逐路帧账、窗口吞吐与长尾

**[SPEC]**
4 的应用累计 `43,201.4 s`，含就绪窗口外的启动和收尾。共输入 **2,592,110**，解码 **2,592,106**，编码、发布、标注各 **2,592,094**，应用汇总为 **60.0003 FPS**。输入到发布相差 16 帧，即 **0.000617%**。源拒收发生在输入计数边界之前，应用尾部还可能有在途帧，故分别报告总差与各阶段计数。`1n` 的 `ev_ipc` 应用计时 `43,501.098 s`，采集、硬编、发布各 **652,509** 帧，**15.000 FPS**，队列与发布丢弃为 0。 [网关原始汇总及窗口](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [相机原始汇总](../../outputs/edgevision-m5-part-c/final/1n/soak/ev_ipc.log) · [逐路结构化结果](../../outputs/edgevision-m5-part-c/soak-12h-summary.json)

| 通道 | 输入 / 解码 / 发布帧数 | 发布 FPS | 板内全程 P50 / P99 / Max（ms） | Source / Backpressure / Stale | s=60 后零发布窗口 |
| --- | ---: | ---: | ---: | ---: | ---: |
| ch0 | 648,013 / 648,012 / 648,004 | 14.99960 | 96.5 / 161.5 / 204.970 | 0 / 7 / 1 | 0 |
| ch1 | 648,017 / 648,016 / 648,016 | 14.99990 | 93.5 / 124.5 / 374.554 | 8 / 0 / 0 | 0 |
| ch2 | 648,010 / 648,009 / 648,007 | 14.99970 | 95.0 / 126.5 / 497.177 | 6 / 2 / 0 | 0 |
| ch3 | 648,070 / 648,069 / 648,067 | 15.00110 | 93.0 / 126.0 / 501.537 | 6 / 2 / 0 | 0 |
| 合计 | 2,592,110 / 2,592,106 / 2,592,094 | 60.00030 | 按通道统计 | 20 / 11 / 1 | 0 |

**[NOTE]**
四路各自的 decode、publish、reorder、inference 丢弃计数均为 0。Hour 1–12 按窗口结束时刻归档，以该小时发布帧数除以窗口时长之和，合计 **60.00104–60.00597 FPS**。小时 P50/P99 分别为非空通道窗口分位数的中位数，对应范围 `95.5–96.5 ms` 和 `109.5–119 ms`。全程通道分位由应用直方图得到，无法从窗口分位复原逐小时合并的精确逐帧分位。ch3 的 `501.537 ms` 说明长测仍可遇到稀有尖峰。板内总计以 4 的收包到本机发布为端点，解码、NPU、编码等阶段的分位也要独立读。 [小时表与边界说明](../../outputs/edgevision-m5-part-c/soak-12h-summary.md) · [离线解析](../../outputs/edgevision-m5-part-c/analyze-12h.py) · [分段计时定义](../src/pipeline/stream_metrics.hpp)

### 5.4 RSS 平台、FD 快照与温控证据

**[SPEC]**
运行中逐秒采样看趋势，应用退出前的 FD 计数看对象生命周期，独立清理审核确认进程和监听回收。主应用 RSS 分别进入逐小时中位数平台，FD 样本恒定。`4` 应用自身退出快照依然为 `3 → 6`，`1n` 为 `8 → 8`。结合 §3.4 的探针与带流 ASan/LSan，本次观测未发现主应用持续内存或 FD 泄漏。 [4 资源原文](../../outputs/edgevision-m5-part-c/final/4/soak/resources.jsonl) · [1N 资源原文](../../outputs/edgevision-m5-part-c/final/1n/soak/resources.jsonl) · [FD 探针](../../outputs/edgevision-m5-part-a/4/fd-live/edge_vision.log) · [资源曲线数据](../../outputs/edgevision-m5-part-c/soak-12h-summary.json)

| 板卡 / 进程 | s=60 RSS → 末次采样（KiB） | 小时中位数平台（KiB） | FD |
| --- | ---: | --- | ---: |
| `4` / `edge_vision` | 125,360 → 126,948 | Hour 5–12 恒为 **126,948** | **179 恒定** |
| `1n` / `ev_ipc` | 28,512 → 29,228 | Hour 2–12 恒为 **29,228** | **22 恒定** |
| `4` / `mosquitto` | 5,964 → 5,964 | 恒为 5,964 | 8 恒定 |
| `4` / `mqtt-json` | 1,804 → 1,804 | 恒为 1,804 | 6 恒定 |
| `1n` / `sim-streams` | 2,588 → 2,588 | 恒为 2,588 | 4 恒定 |

**[NOTE]**
1N 的 MediaMTX 小时中位数从 `46,244` 到 `47,376 KiB`，最后一次为 `46,568 KiB`，FD 在 `12–16` 之间，首末均为 12。此曲线与两个主应用的平台分别报告。主应用平台说明既定运行窗口内的稳定性。 [各进程小时分布](../../outputs/edgevision-m5-part-c/soak-12h-summary.md) · [1N 资源原文](../../outputs/edgevision-m5-part-c/final/1n/soak/resources.jsonl)

| 板卡 | SoC 最低 / 中位 / 最高（°C） | 频率观测 | 75 °C 被动 trip 与内核日志 |
| --- | ---: | --- | --- |
| `4` | 37.923 / 38.846 / 41.615 | A55 `408–1800 MHz`，两簇 A76 `408–2256 MHz`，NPU 恒 `1,000 MHz` | **0/43,200** 样本达到阈值，内核日志无温控事件，本次没有观察到热降频。 [温控阈值](../../outputs/edgevision-m5-part-c/final/4/thermal-trip-points.log) · [内核日志](../../outputs/edgevision-m5-part-c/final/4/kernel-journal.log) |
| `1n` | 63.333 / 74.444 / 76.875 | CPU `1104–1800 MHz`，NPU 恒 `900 MHz` | **18,195/43,500** 个样本达到或超过阈值，热区间仍采到 CPU `1,800 MHz`，内核日志无热降频候选。 [温控阈值](../../outputs/edgevision-m5-part-c/final/1n/thermal-trip-points.log) · [内核日志](../../outputs/edgevision-m5-part-c/final/1n/kernel-journal.log) |

**[?]**
1N 有足够样本验证阈值穿越和热区间最高频点，现有证据未显示持续限频。冷却设备状态与频率上限未逐秒记录，1N 也未暴露单独 CPU 核或 NPU 温区，无法排除未记入日志的短时热限频。 [分组温度、频率和覆盖率](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) · [1N 原始采样](../../outputs/edgevision-m5-part-c/final/1n/soak/resources.jsonl)

### 5.5 MQTT 交付以发送计数和订阅合法事件互证

**[SPEC]**
校验器检查 `ev.alert.v1` 结构、字段和值域。M4 复核另外按 `(channel_id, track_id)` 检查 `track_new`、`track_active`、`track_lost` 的顺序及逐通道非递减帧号。四路捕获数如下。发送和实收计数相等，本次本地 Broker 会话在 s=60 后没有 MQTT 断联窗口。结果适用于这次 QoS 0 实测链路。 [M5 校验](../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json) · [M4 校验实现](../../outputs/edgevision-m4-part-b/validate-alerts.py) · [交叉结果](../../outputs/edgevision-m5-part-c/mqtt-m4-validator-crosscheck.json) · [Broker 原文](../../outputs/edgevision-m5-part-c/final/4/soak/mosquitto.log) · [应用窗口与计数](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log)

| 通道 | `track_new` | `track_active` | `track_lost` | 合计 |
| --- | ---: | ---: | ---: | ---: |
| ch0 | 422 | 11,974 | 418 | 12,814 |
| ch1 | 3 | 25,710 | 0 | 25,713 |
| ch2 | 3 | 25,712 | 0 | 25,715 |
| ch3 | 3 | 25,710 | 0 | 25,713 |

## 6. 面试讲解与动手练习

### 6.1 90 秒项目讲法

**[NOTE]**
> M5 给双板四路视觉网关做了调优、驱动核对和跨夜验收。先在 4 上跑硬件 PMU，CPU 自耗最高的函数是 MPP 输出包的 H.264 NAL 扫描，占 35.37%。接着固定单路输入和模型切换 NPU governor，两组逐秒都是 1 GHz，P50 约 25 ms，证伪了 M4 的低频驻留解释。调度短测选 A76 加 FIFO 20，最高通道 P99 从 170.5 降到 161.5 ms，同时避开另外两个调优组里约半秒的短测尖峰。查 1N 活体 DTS、媒体图与控件后，确认 IMX415 是两条 CSI-2 数据 lane 经 D-PHY 直连 RKISP，主节点用 MPLANE API 返回一个连续 NV12 内存平面。最后脱离 SSH 跑满 12 小时，4 发布并标注约 259 万帧，收到的 89,955 条 MQTT 全部有效。两板主应用 RSS 进入平台、FD 恒定，短时带流插桩无泄漏报告，定时退出后无进程或端口残留。1N 的热峰越过被动阈值，亚秒级热限频仍是开放问题。

[PMU 自耗报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [调度与调频对照](../../outputs/edgevision-m5-part-a/comparison.json) · [活体 DTS](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [视频格式](../../outputs/edgevision-m5-part-b/1n/video0.log) · [跨夜结果](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) · [MQTT 校验](../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json)

### 6.2 常见追问

| 面试官的问题 | 可直接回答的要点 |
| --- | --- |
| **1.** 四路都硬编了，CPU 为什么还有编码输出热点？ | CPU 还要读压缩包并扫描 Annex-B 起始码。1,820 个硬件周期样本中 `ev::h264_nal_types` 是 self 第一，35.37%，应按采样口径解释。 [采集](../../outputs/edgevision-m5-part-a/4/dry-profile/perf-record.log) · [self 报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) |
| **2.** B 的 P99 最低，为什么选 C？ | B 的 Max 为 512.757 ms。C 将 A 的最高通道 P99 从 170.5 降到 161.5 ms，短测 Max 为 278.531 ms，NPU 用原 governor 已到 1 GHz。跨夜仍需单独报告实际 Max。 [短测](../../outputs/edgevision-m5-part-a/comparison.json) · [长测](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) |
| **3.** 如何验证 `--rt-prio 20` 真正生效，普通用户会怎样？ | 检查首尾的每个热路径线程及 `chrt` 优先级，接收、MQTT 仍用普通策略。双板非 root 测到 `EPERM` 后验证实际策略为 `SCHED_OTHER`、优先级 0。 [首尾与权限实证](../../outputs/edgevision-m5-part-a/verification.log) · [回退测试](../tests/test_stream_tuning.cpp) |
| **4.** 证伪 NPU devfreq 假设用了什么对照？ | 固定同一个 `/sim1`、模型、三核池和热起点，切换 governor 后两个 60 s 样本序列都是 1 GHz，P50/P99 为 25.0/30.5 与 25.5/30.5 ms。真实根因保留 `[?]`。 [单路与四路对照](../../outputs/edgevision-m5-part-a/comparison.json) |
| **5.** `MPP_DEC_SET_IMMEDIATE_OUT` 返回 0 为什么仍留在实验里？ | ch0、ch1 解码 P50 大幅下降，ch2 仍近一帧，ch3 的解码与板内 P99 都升高。需要覆盖更多通道条件再选为默认。 [常规](../../outputs/edgevision-m5-part-a/4/decoder-default/edge_vision.log) · [即时](../../outputs/edgevision-m5-part-a/4/decoder-immediate/edge_vision.log) |
| **6.** `start` 退出 0，为什么整轮仍失败？ | `start` 只确认派生，首轮独立 supervisor 打开共享锁时失败，子进程还没启动。根据 `status` 和 `exit.json` 判定，修正打开方式后用同一把锁完成复跑。 [首轮](../../outputs/edgevision-m5-part-a/4/matrix-first-attempt/campaign.log) · [复跑](../../outputs/edgevision-m5-part-a/4/campaign.log) |
| **7.** `lsmod` 没有 IMX415，怎样确认驱动和物理链？ | 用 `/sbin/modinfo`、`modules.builtin` 和 I²C driver 链接确认内建。沿 DTS 双向 phandle 与媒体启用链接确认双 lane 直达 RKISP。 [builtin](../../outputs/edgevision-m5-part-b/1n/modinfo-imx415-sbin.log) · [DTS](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [媒体图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) |
| **8.** MPLANE、NV12 和 DMA-BUF 各解决什么问题？ | MPLANE 决定 ioctl 的 planes 数组。连续 NV12 的 Y、UV 用一个内存平面，MMAP plane 0 经 EXPBUF 给 MPP。消费完成再 QBUF，以帧引用约束复用。 [格式](../../outputs/edgevision-m5-part-b/1n/video0.log) · [采集实现](../src/capture/v4l2_camera.cpp) |
| **9.** 12 小时为什么设两种定时，如何证明真的结束？ | 1N 先就绪供流并计时 43,500 s，4 计时 43,200 s。两份退出 JSON 都确认到时完成，1N 的回放 wrapper `143` 对应 SIGTERM，清理审计确认回收。 [4 状态](../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) · [1N 状态](../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json) · [1N 清理](../../outputs/edgevision-m5-part-c/final/1n/post-cleanup.log) |
| **10.** 16 帧差值、零发布窗口和 MQTT 零漏如何同时成立？ | 帧差比用应用累计输入与发布，零发布窗口检查 s=60 后每路是否连续有产出，MQTT 独立对账发送与合法订阅事件。零基 `frame_id` 在校验中合法。 [网关日志](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [MQTT 双校验](../../outputs/edgevision-m5-part-c/mqtt-m4-validator-crosscheck.json) |
| **11.** 怎样回答 12 小时是否泄漏、1N 是否降频？ | 主应用 RSS 进入平台且 FD 恒定，结合短时插桩和清理给结论。1N 热阈值以上仍采到 1.8 GHz，缺冷却状态和频率上限时对瞬时热限频保留 `[?]`。 [资源及热分组](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) · [1N 内核日志](../../outputs/edgevision-m5-part-c/final/1n/kernel-journal.log) |
| **12.** 怎样重新计算 60 FPS 和板内 P99？ | 聚合 FPS 先区分应用累计时长与 supervisor 时长，小时 FPS 用窗口帧数除以窗口时长和。时段 P99 这里是窗口 P99 的中位数，全程通道 P99 从应用累计直方图取。 [日志](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [复算和口径](../../outputs/edgevision-m5-part-c/analyze-12h.py) |

### 6.3 四个递进练习

**[NOTE]**
在本地只读使用现有源码与证据，每项交付可对照的计算或图表。

1. **从 JSON 重算配置决策。** 对 A/B/C/D 分别取最高通道 P99 与所有通道 Max，算 C 相对 A 的变化。另列即时输出的四路解码变化，用 15 FPS 换算一帧时间。交付含单位、窗口时长和配置选择依据的对照表。 [对照 JSON](../../outputs/edgevision-m5-part-a/comparison.json) · [解码变体](../../outputs/edgevision-m5-part-a/4/mpp-immediate-build.log)
2. **把活体 DTS 画成数据链。** 从 `remote-endpoint` 双向解析 sensor、D-PHY 与 RKISP，标出禁用的 CIF。再从 video0 日志计算 Y 大小和 UV 起点，画出 `EXPBUF`、DQBUF 与最后一次引用释放的顺序。交付媒体图和一张所有权时序图。 [DTS](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [Media Controller](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [NV12 回读](../../outputs/edgevision-m5-part-b/1n/video0.log) · [V4L2 源码](../src/capture/v4l2_camera.cpp)
3. **对齐 PMU、线程调度和 FD。** 从 self 报告列出前三个用户态热点及缓存同步栈，再对照 C 首尾 CPU 与优先级。把 `startup`、`after_closelog`、析构快照和最终退出排成时间线，交付一份定位记录，注明哪些 FD 在应用快照仍然打开。 [PMU 自耗](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [C 起点](../../outputs/edgevision-m5-part-a/4/C/threads-start.log) · [C 终点](../../outputs/edgevision-m5-part-a/4/C/threads-end.log) · [FD 探针](../../outputs/edgevision-m5-part-a/4/fd-live/edge_vision.log)
4. **做一次跨夜验收。** 流式读取原始网关日志和双板资源 JSONL，逐小时复算 FPS、RSS 中位数和阈值穿越数，区分启动窗口、收尾帧与持续窗口。再从原始订阅 JSON 统计零基事件和各通道事件，与应用 `mqtt_sent` 及两份校验结果对照。交付验收表，注明瞬时热限频及逐帧小时分位的证据缺口。 [网关原文](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [4 资源](../../outputs/edgevision-m5-part-c/final/4/soak/resources.jsonl) · [1N 资源](../../outputs/edgevision-m5-part-c/final/1n/soak/resources.jsonl) · [订阅原文](../../outputs/edgevision-m5-part-c/final/4/soak/mqtt-json.log) · [标准结果](../../outputs/edgevision-m5-part-c/soak-12h-summary.json)

## 7. 教学网站用素材索引

**[SPEC]**
页面可直接取用 Mermaid、调度和解码对照表、驱动分层图、两阶段排障时间线和练习。性能图标清板卡、负载、单位、采样窗口及延迟端点。短测 Max、长测 Max、全程通道 P99 和小时窗口中位数各自保留原口径。

| 页面主题 | 教学稿入口 | 本地证据入口 |
| --- | --- | --- |
| 双板四路、M5 三阶段与验证边界 | 本文 §1–2 · [基准](BENCHMARK_TEMPLATE.md) | [Part A 对照](../../outputs/edgevision-m5-part-a/comparison.json) · [Part C 启动清单](../../outputs/edgevision-m5-part-c/launch-manifest.json) |
| PMU、调度矩阵、调频反证与解码实验 | 本文 §2.1–2.2、§3 · [前代假设](M4_DEBUG_LESSONS.md) | [Part A 自耗周期](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [Part A 对照表](../../outputs/edgevision-m5-part-a/comparison.md) · [Part A 核验](../../outputs/edgevision-m5-part-a/verification.log) |
| IMX415 实际线路、3A 与 VB2 所有权 | 本文 §4 · [驱动笔记](IMX415_DRIVER_NOTES.md) | [Part B DTS](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [Part B 媒体图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [Part B AIQ](../../outputs/edgevision-m5-part-b/1n/aiq-iq-journal.log) |
| 跨夜启动、自动退场与两阶段验证修正 | 本文 §2.3、§5.1–5.2 · [环境](ENV_REPORT.md) | [Part C 演练修订](../../outputs/edgevision-m5-part-c/supervisor.diff) · [Part C Phase 1 退出](../../outputs/edgevision-m5-part-c/phase1-verification-exit.log) · [Part C 回收](../../outputs/edgevision-m5-part-c/phase2-collection.log) |
| 12 小时吞吐、资源、温控与 MQTT 图表 | 本文 §5.3–5.5 · [基准 §5](BENCHMARK_TEMPLATE.md) | [Part C 小时表](../../outputs/edgevision-m5-part-c/soak-12h-summary.md) · [Part C 结构化指标](../../outputs/edgevision-m5-part-c/soak-12h-summary.json) · [Part C MQTT 校验](../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json) |
| 面试与离线训练 | 本文 §6 · [任务书与 DoD](tasks/M5_TUNING_SOAK_AND_DRIVER.md) | [Part A 评审](reviews/M5_PART_A_REVIEW.md) · [Part B 评审](reviews/M5_PART_B_REVIEW.md) · [Part C 评审](reviews/M5_PART_C_REVIEW.md) |

**[NOTE]**
`outputs/edgevision-m5-part-{a,b,c}/` 是仓库旁的本地核验目录。发布页摘录脱敏的统计、流程图和示意数据。公开前移除个人账户名、本机及板端工作路径、私网地址、设备身份、会话标识、授权材料、密钥指纹及原始日志中的访问命令。原始告警的精确时间戳和框坐标保留在本地，教学可用聚合事件数或合成载荷。真机画面可能包含人物、屏幕和工位，公开素材使用经授权且遮蔽可识别内容的裁图。温控微降频、跨版本 NPU 差异与板端内核 commit 保留 `[?]`。 [本地证据边界](ENV_REPORT.md) · [驱动证据边界](IMX415_DRIVER_NOTES.md)

## 8. 修订记录

**[SPEC]**
1.0.0 汇入 Part A 的系统剖析、对照与双板门禁，Part B 的 IMX415 实机驱动闭环，以及 Part C 的跨夜运行、离线校验、最终清理和教学素材索引。
