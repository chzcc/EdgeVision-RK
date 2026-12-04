# M5 Part C 独立验收与项目结项报告（12 小时跨夜 4 路稳定性拷机）

> **验收结论**：✅ **通过（PASS）** — M5（Part A / B / C）及 **EdgeVision-RK M0 → M5 全部 6 个里程碑正式闭环结项！**  
> **验收日期**：2026-12-04  
> **验收角色**：Antigravity Main Session（Tech Lead / 独立审核官）  
> **执行主体**：Codex CLI (`gpt-6.2-sol`, `high` reasoning，`exit=0`)

---

## 1. 12 小时跨夜拷机独立交叉核验

- **自主运行与优雅收尾**（[4/soak/exit.json](../../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) · [1n/soak/exit.json](../../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json)）：
  - 鲁班猫 4（Config C `--pin-a76 --rt-prio 20`）：精准运行 **`43,200.0004 s`（整 12 小时）**，`completed_duration=true`，supervisor 与全部 4 个子进程（`edge_vision=0`、`mqtt-json=0`、`mosquitto=0`、`mediamtx=0`）全退出 `0`，全程 0 崩溃、0 重启。
  - 鲁班猫 1N：精准运行 **`43,500.0006 s`（12 小时 05 分）**，`completed_duration=true`，`ev_ipc=0`、`mediamtx=0`、`sim-streams=143`（定时 SIGTERM）。
  - 起止线程快照确认 3 条 `ev-npu` 与 4 条 `ev-output` 全程保持在 `CPU4–7`、`SCHED_FIFO 20`。
- **12 小时吞吐与延迟（259 万帧零中断）**（[soak-12h-summary.md](../../../outputs/edgevision-m5-part-c/soak-12h-summary.md)）：
  - 鲁班猫 4 总输入 **2,592,110 帧**、总解码 **2,592,106 帧**、总编码/发布/标注 **2,592,094 帧**，聚合输出 **`60.0003 FPS`**（逐小时稳定在 **`60.00104–60.00597 FPS`**，抖动 < 0.01%），s=60 后四路零空发布窗口均为 **`0`**。
  - 12 小时输入与发布总差仅 **16 帧（0.000617%）**；解码、发布、保序、推理丢帧均为 **`0`**；1N `ev_ipc` 连续发布 **652,509 帧（15.000 FPS）**，队列/发布丢帧均为 **`0`**。
  - 分通道 12 小时板内 P50 / P99 / Max (ms)：`ch0` `96.5 / 161.5 / 204.970`、`ch1` `93.5 / 124.5 / 374.554`、`ch2` `95.0 / 126.5 / 497.177`、`ch3` `93.0 / 126.0 / 501.537`；逐小时窗口 P50 稳在 `95.5–96.5 ms`、P99 稳在 `109.5–119 ms`，无累积延迟。
- **12 小时内存与 FD 零泄漏实证**：
  - 4 号机 `edge_vision`：s=60 `125,360 KiB` → 结束 `126,948 KiB`（**第 5 至第 12 小时逐小时中位数恒为 `126,948 KiB` 平台期**），打开 FD 全程恒为 **`179`**。
  - 1N `ev_ipc`：s=60 `28,512 KiB` → 结束 `29,228 KiB`（**第 2 至第 12 小时逐小时中位数恒为 `29,228 KiB`**），打开 FD 全程恒为 **`22`**。
  - `mosquitto`（`5,964 KiB` / `8` FD）、`mqtt-json`（`1,804 KiB` / `6` FD）、`sim-streams`（`2,588 KiB` / `4` FD）12 小时均零变动。
- **12 小时温度与频率**：
  - 4 号机：SoC `37.923 / 38.846 / 41.615 °C`（中位 `38.85 °C`，距 75 °C 温控阈值余量 > 33 °C），NPU 恒 `1,000 MHz`，0 温控降频。
  - 1N：SoC `63.333 / 74.444 / 76.875 °C`（43,500 样本中 18,195 样本 ≥ 75 °C 被动阈值，仍可达 1,800 MHz，内核日志无降频事件；因未逐秒采冷却设备状态，诚实标注无法排除瞬时微降频），NPU 恒 `900 MHz`。
- **12 小时 MQTT 结构化告警**（[mqtt-12h-validation.json](../../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json)）：
  - 发送 **89,955 条**、订阅实收 **89,955 条**（**100.00%** 通过 schema 与生命周期双重校验，**0 丢弃、0 断连、0 错误、收发差 0**）。
- **文档与现场卫生**：
  - [BENCHMARK_TEMPLATE.md](../../BENCHMARK_TEMPLATE.md) §5 全部 `___` 占位符已清零，**165/165** 相对链接全部解析通过；[ENV_REPORT.md](../../ENV_REPORT.md) 新增 M5 Part C 章节 20/20 链接通过。
  - 两板清理审计（[4/post-cleanup.log](../../../outputs/edgevision-m5-part-c/final/4/post-cleanup.log) · [1n/post-cleanup.log](../../../outputs/edgevision-m5-part-c/final/1n/post-cleanup.log)）全部确认 `workspace_absent=true`、`residual_process_count=0`、`residual_listeners=0`、`authorized_keys_unchanged=yes`、`wifi_power_save_matches=true`、`devfreq_governors_match=true`。

---

## 2. EdgeVision-RK 全项目（M0 → M5）结项总览

- **M0–M5 全部 6 个里程碑均已验收通过**，形成从底层 V4L2/IMX415 驱动与设备树、DMA-BUF 零拷贝、RGA3 硬件预处理、三核 RKNN 池（120.245 FPS）、MPP 编解码与 NV12 原地 OSD、纯 C++17 ByteTrack 与异步 MQTT 3.1.1、到 `perf` 热点剖析、A76/`SCHED_FIFO` 调优与 12 小时 259 万帧零崩溃稳定性压测的完整端侧视觉系统与简历级量化证据链。
