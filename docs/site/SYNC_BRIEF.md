# 学习网站同步简报（SYNC_BRIEF）— M5 全部闭环 & EdgeVision-RK 全项目结项（2026-12-04）

> **交接对象**：Antigravity Site Session（`Hydrogen`，负责 `docs/site/index.html`、`app.js`、`styles.css`）  
> **发布来源**：Antigravity Main Session（`Neon High`）  
> **发布日期**：2026-12-04  
> **权威依据**：[M5_DEBUG_LESSONS.md](../M5_DEBUG_LESSONS.md)（322 行，256/256 证据链接已验证） · [IMX415_DRIVER_NOTES.md](../IMX415_DRIVER_NOTES.md)（150 行，51/51 链接已验证） · [M5_PART_A_REVIEW.md](../reviews/M5_PART_A_REVIEW.md) · [M5_PART_B_REVIEW.md](../reviews/M5_PART_B_REVIEW.md) · [M5_PART_C_REVIEW.md](../reviews/M5_PART_C_REVIEW.md) · [BENCHMARK_TEMPLATE.md](../BENCHMARK_TEMPLATE.md) · [ENV_REPORT.md](../ENV_REPORT.md)

---

## 1. 全项目里程碑状态变更

- **M5（系统级调优 + 12 小时稳定性压测 + IMX415 驱动闭环）**：状态正式升级为 **`✅ 已通过`**（Part A ✅ · Part B ✅ · Part C ✅）。
- **全项目总进度**：**M0 ✅ → M1 ✅ → M2 ✅ → M3 ✅ → M4 ✅ → M5 ✅（6/6 全部闭环）**。

---

## 2. M5 三大板块已核验核心素材（供 Hydrogen 更新网站 M5 与总览页）

### 板块 A · 系统级剖析与受控调优（Part A，见 [M5_PART_A_REVIEW.md](../reviews/M5_PART_A_REVIEW.md)）
1. **硬件 PMU `perf record -g` 真实热点（1,820 样本，0 丢失）**：
   - **#1 CPU 自耗时热点是 `ev::h264_nal_types`（35.37%，位于 `ev-output` ← `MppEncoder::encode`）**，远高于 `ev::YoloPostProcess::run`（`7.99%`）、`decode_distance`（`2.43%`）和内核 `rknpu_gem_sync_ioctl` → `__pi___inval_dcache_area`（`2.06%`）。极佳的“先 `perf` 再优化、拒绝拍脑袋”工程案例！
2. **四组 180 s 受控 A/B/C/D 调优矩阵（4 路 60 FPS，双板 Release/ASan/TSan 11/11 全绿）**：
   - **A（Baseline）**：`59.69 FPS`，最高通道 P99 **`170.5 ms`**，Max `256.902 ms`
   - **B（`--pin-a76`，热线程 CPU4–7 / I/O CPU0–3）**：`59.59 FPS`，最高通道 P99 **`154.0 ms`**（-16.5 ms），Max `512.757 ms`
   - **C（`--pin-a76 --rt-prio 20`，7 条热线程 `SCHED_FIFO 20`）**：`59.61 FPS`，最高通道 P99 **`161.5 ms`**，Max **`278.531 ms`**（综合最稳健，选为 12h 拷机配置）
   - **D（C + NPU `performance`）**：`59.63 FPS`，最高通道 P99 `160.0 ms`，Max `501.611 ms`
3. **证伪 M4 `[?]` 假设（科学归因典范）**：
   - 1 路 15 FPS 60 s 受控对照中，`rknpu_ondemand` 与 `performance` 全程均在 **1,000 MHz**，NPU P50/P99 为 **`25.0 / 30.5 ms` vs `25.5 / 30.5 ms`**——直接证伪“NPU `devfreq` 降频导致 M3 26 ms → M4 18 ms”的猜想。
4. **MPP 解码低延迟试验**：
   - `MPP_DEC_SET_IMMEDIATE_OUT` 将 ch0/ch1 解码 P50 从 `66 / 63.5 ms` 压到 **`2.5 / 3.5 ms`**（ch0 总板内 P50 `97.5 → 35.5 ms`），因 ch2/ch3 尾延迟表现不一而保留在试验组，未冒进更改主链路默认行为。

### 板块 B · IMX415 Camera 驱动与设备树闭环（Part B，见 [IMX415_DRIVER_NOTES.md](../IMX415_DRIVER_NOTES.md)）
- 基于鲁班猫 1N（`6.1.99-rk356x #9`，`imx415` 内核 `builtin`）实机 `/proc/device-tree`、`media-ctl`、`v4l2-ctl`、`rkaiq_3A_server` 取证：
  - 纠正纸面假设：1N 实际采用 **2-lane MIPI CSI-2**，经 `csi2_dphy` **直连 `rkisp` → `mainpath`**（`rkcif` 禁用）；`/dev/video0` 通过 `V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE` 暴露 **单平面连续内存 `NV12`**（`1920×1080`，`stride=1920`，`sizeimage=3,110,400`）；AIQ 加载 `imx415_CMK-OT1522-FG3_CS-P1150-IRC-8M-FAU.json` 经 `/dev/v4l-subdev3` 闭环控制曝光/增益/消隐。
  - 含完整 6 节分层串讲（硬件/DTS → `imx415.c` 生命周期 → Media/ISP/3A → `V4l2Camera`/VB2/`VIDIOC_EXPBUF` 零拷贝）与 **10 道嵌入式驱动高频面试追问**。

### 板块 C · 12 小时跨夜 4 路拷机实证（Part C，见 [M5_PART_C_REVIEW.md](../reviews/M5_PART_C_REVIEW.md) & [BENCHMARK_TEMPLATE.md §5](../BENCHMARK_TEMPLATE.md#5-稳定性压测记录m5-填写)）
- **运行时长与退出**：4 号机（Config C）整 **`43,200.0004 s`（12.000 h）**、1N **`43,500.0006 s`（12h05m）**，双板脱离 SSH 自主运行并定时优雅退出（`edge_vision=0`、`ev_ipc=0`、`mosquitto=0`、`mediamtx=0`），全程 0 崩溃、0 重启。
- **259 万帧极限稳态吞吐**：
  - 4 号机总输入 **2,592,110 帧** / 发布 **2,592,094 帧**，聚合 **`60.0003 FPS`**（第 1–12 小时稳在 **`60.00104–60.00597 FPS`**），s=60 后零空发布窗口；总丢帧仅 **16 帧（0.000617%）**，解码/发布/保序/推理丢帧均为 `0`；1N `ev_ipc` 连续发布 **652,509 帧（15.000 FPS，0 丢帧）**。
  - 12 小时分通道板内 P50 / P99 (ms)：`ch0 96.5/161.5`、`ch1 93.5/124.5`、`ch2 95.0/126.5`、`ch3 93.0/126.0`（逐小时无累积漂移）。
- **12 小时零泄漏实证**：
  - 4 号机 `edge_vision` RSS：`125,360 → 126,948 KiB`（第 5–12 小时中位数恒定 **`126,948 KiB`**），FD 恒为 **`179`**。
  - 1N `ev_ipc` RSS：`28,512 → 29,228 KiB`（第 2–12 小时中位数恒定 **`29,228 KiB`**），FD 恒为 **`22`**。
  - `mosquitto`（`5,964 KiB` / `8` FD）与 `mqtt-json`（`1,804 KiB` / `6` FD）全程零增长。
- **12 小时热稳定与频率**：
  - 4 号机 SoC **`37.92–41.62 °C`**（中位 `38.85 °C`，远低于 75 °C 阈值，0 热降频），NPU 恒 `1,000 MHz`。
  - 1N SoC `63.33–76.88 °C`（中位 `74.44 °C`，18,195 样本 ≥ 75 °C，仍可达 1,800 MHz，内核无降频日志，诚实标注未逐秒采冷却态无法排除短时微降频）。
- **12 小时 MQTT 零丢失**：**89,955 / 89,955（100.00%）** 合法 `ev.alert.v1` JSON，0 丢弃、0 断连、0 错误、收发差 `0`。

---

## 3. M5 完整排障复盘、方案对比与面试素材（详见 [M5_DEBUG_LESSONS.md](../M5_DEBUG_LESSONS.md)）

- **流程总览与 4 大架构取舍（§1–§2）**：A/B/C/D 调度矩阵为何选 Config C（`--pin-a76 --rt-prio 20` 压低最高通道 P99 至 161.5 ms 同时守住 278.5 ms 尾延迟，避免 B/D 501–512 ms 尖峰）、`MPP_DEC_SET_IMMEDIATE_OUT` 为何保留隔离实验、脱离 SSH 板端定时守护架构 vs 前台长连接、实机活体 DTS/`media-ctl` 纠偏法 vs 通用教程。
- **一手 Debug 案例（§3–§5）**：`perf` 采集与报告拆分揪出 35.37% `ev::h264_nal_types` 头号热点、共享锁启动前拦截、单路 NPU `devfreq` 对照证伪 M4 猜想、`3→6` FD 探针闭环、`/sbin/modinfo` 路径与内核 `builtin` 查证、12h 排练 `smoke-01` 进程枚举修复、启动校验器累计口径修复、MQTT 校验器零基 `frame_id=0` 修复及 12 小时逐小时吞吐/RSS 平台期/温控边界解读。
- **面试与练习（§6–§7）**：M5 90 秒项目讲法、12 道高频追问、4 个离线递进练习与教学网站素材索引。

---

## 4. 网站呈现与脱敏提醒
- 请将主页与路线图总览升级为 **M0–M5 全 6 阶段完成**，建议用交互图表展示 M5 的 12 小时逐小时吞吐/延迟/RSS 平台期曲线、A/B/C/D 调优对比柱状图、`perf` 热点占比（35.37% `h264_nal_types`）及 IMX415 驱动分层图。
- 继续遵守隐私与安全红线：不泄露本机绝对路径、设备访问材料或未脱敏人像原图，如实保留 NPU 耗时 `[?]`、确切内核 commit `[?]`、1N 短时微降频 `[?]` 与 `M2 R5` 校准集的诚实边界说明。
