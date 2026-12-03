# M4 Part B 独立验收报告（双板 4 路并发网关 + ByteTrack + MQTT 21 分钟长测）

> **验收结论**：✅ **通过（PASS）** — M4 全阶段（Part A / Part B）正式闭环  
> **验收日期**：2026-12-03  
> **验收角色**：Antigravity Main Session（Tech Lead / 独立审核官）  
> **执行主体**：Codex CLI (`gpt-6.2-sol`, `high` reasoning；全部实测、清理与文档回填在 16:18–16:28 完成，末轮文本回报期遇短暂 API 重连已确认磁盘产物 100% 完整并安全回收后台进程)

---

## 1. 核验范围与现场卫生

- **边界合规**：Codex 仅修改授权文件（`docs/BENCHMARK_TEMPLATE.md` 与 `docs/ENV_REPORT.md`，82/82 基准表证据链接全部可解析），未触碰 `docs/ROADMAP.md`、`docs/tasks/*.md`、`docs/reviews/*.md` 或 `docs/site/*`。
- **双板现场与安全卫生**：
  - 鲁班猫 4：[4/post-run-cleanup.log](../../../outputs/edgevision-m4-part-b/4/post-run-cleanup.log) 确认 `authorized_keys_unchanged=yes`、`residual_process_count=0`、`residual_listeners=0`（`:8554`、`:1883` 无监听）、`mosquitto` 系统服务 `inactive`、`workspace_removed=yes`；[4/wlan-power-restore.log](../../../outputs/edgevision-m4-part-b/4/wlan-power-restore.log) 确认 `wlan0 power_save` 已恢复 `on`。
  - 鲁班猫 1N：[1n/post-run-cleanup.log](../../../outputs/edgevision-m4-part-b/1n/post-run-cleanup.log) 确认 `authorized_keys_unchanged=yes`、`residual_process_count=0`、`residual_listeners=0`、`workspace_removed=yes`。

---

## 2. DoD 逐项交叉核验结果

| DoD 项 | 验收要求 | 核验事实（交叉比对原始日志与抓帧） | 结论 |
| :--- | :--- | :--- | :--- |
| **DoD 5（双板 4 路与故障隔离）** | 1N 推 1 路真机 + 3 路 `-c:v copy` 模拟流；单路断流与 MQTT Broker 启停不影响其余视频通道并自动恢复 | - **单停 `sim2`（`12.024 s`）**：ch2 连续 14 个窗口发布为 0，期间 ch0/ch1/ch3 保持 **14.9410 / 15.0120 / 15.0118 FPS** 无卡顿；重启后 ch2 首个恢复窗口即输入 15 帧、发布 7 帧并恢复正常（[fault-isolation/summary.json](../../../outputs/edgevision-m4-part-b/fault-isolation/summary.json)）。<br>- **单停 `mosquitto`（`18.229 s`）**：18 个整秒窗口内 ch0–ch3 全部维持 **14.9631 / 15.0185 / 15.0184 / 15.0185 FPS**；`mqtt_connected 1→0→1`、`mqtt_reconnects 0→1`、`mqtt_drops=0`，Broker 恢复后原 `mosquitto_sub` 订阅端续收 **134** 条消息。 | ✅ |
| **DoD 6（≥ 20 分钟 4 路长测）** | ≥ 1,200 s、聚合 ~60 FPS（≥ 70,000 帧）、无延迟积压、无内存/FD 增长 | - **时长与总帧数**：四路就绪后连续运行 **1,260.000 s（21 分钟）**，总输入 **75,641 帧**、总发布 **75,623 帧**，聚合输出 **59.9547 FPS**；第 60 s 起每路各 1,197 个逐秒窗口**零空发布窗口**（[summary.json](../../../outputs/edgevision-m4-part-b/summary.json)）。<br>- **分通道吞吐与板内延迟 P50 / P99 (ms)**：`ch0` `14.9889 FPS`（`94.5 / 167.5`）、`ch1` `14.9881 FPS`（`93.5 / 148.5`）、`ch2` `14.9905 FPS`（`97.5 / 146.5`）、`ch3` `14.9873 FPS`（`102.5 / 150.5`），四路保序跳帧均为 `0`。<br>- **资源平稳（第 60 s 起 1,200 样本）**：4 号机整板 CPU **14.192%**（`edge_vision` 进程 `85.31%` ≈ 0.85 核）、NPU Core0/1/2 均值 **30.01% / 30.34% / 30.35%**（高度均衡）、RSS **`122,732 → 123,780 KiB`**、FD 恒定 **`177`**；1N 整板 CPU **23.381%**、`ev_ipc` RSS `28,636 → 28,900 KiB`、FD 恒定 `22`。 | ✅ |
| **DoD 6（MQTT JSON 校验）** | `mosquitto_sub` 实时收到全部 4 路合法 JSON 告警且轨迹连续 | 共捕获 **3,997 行**，**3,997/3,997（100%）** 通过 `ev.alert.v1` JSON schema、必填字段与轨迹状态机校验（`errors=[]`，`exit=0`，`mqtt_drops=0`）。四路均完整覆盖（`ch0` 46 new / 1,158 active / 41 lost；`ch1` 113 / 609 / 110；`ch2` 225 / 720 / 222；`ch3` 3 / 750 / 0），见 [mqtt-validation.json](../../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json)。 | ✅ |
| **DoD 6（PC 拉流、视觉与退出）** | `/ev0..ev3` 均可 RTSP/TCP 拉流且 OSD/stride 正常，优雅退出 `exit=0` | 人工目视审核四路 PC 抓帧（[ev0](../../../outputs/edgevision-m4-part-b/pc/soak-ev0.png) · [ev1](../../../outputs/edgevision-m4-part-b/pc/soak-ev1.png) · [ev2](../../../outputs/edgevision-m4-part-b/pc/soak-ev2.png) · [ev3](../../../outputs/edgevision-m4-part-b/pc/soak-ev3.png)）：1920×1080 `has_b_frames=0`，左上角 `CH0`–`CH3` 角标与 `#<track_id>` 绿框清晰锐利，无 stride 错行或色度异常；`/ev0` 180 s 持续拉流 `exit=0`；结束 `SIGTERM` 下 4 号机 `edge_vision`（`0.37 s`）、`mosquitto`、`mediamtx`、`mosquitto_sub` 与 1N `ev_ipc`、`mediamtx` 全部 `exit=0`（[4/soak/supervisor.log](../../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [1n/feed/supervisor.log](../../../outputs/edgevision-m4-part-b/1n/feed/supervisor.log)）。 | ✅ |

---

## 3. 工程观察与 M5 调优线索

1. **高并发下 NPU 单帧 P50 反而比 M3 单路更低（`26 ms → 18 ms`）**：4 路 60 FPS 持续推理使 RK3588S NPU 三核稳定维持在 ~30% 负载，避免了单路 15 FPS 间隙触发 NPU `devfreq` 降频，因此四路总板内延迟 P50（`93.5–102.5 ms`）反而低于 M3 单路（`113.5 ms`）——这是极佳的端侧频率治理实证，M5 锁频实验可进一步量化。
2. **4 路下的解码与编码尾部**：MPP 解码 P50 `61.5–64.5 ms` / P99 `88.5–130.5 ms`、MPP 编码 P50 `8–8.5 ms` / P99 `49.5–57 ms` 仍是延迟大头，M5 应重点做 `perf` 热点剖析、A76 绑核与 `SCHED_FIFO` 对照。
3. **Debian 11 旧镜像 APT 排障**：板端默认镜像源已归档导致 `apt` 安装 `mosquitto` 失败，通过下载 Debian Archive 包并逐一核验板端 APT 索引 SHA-256 离线安全安装（`mosquitto 2.0.11-1+deb11u2`），值得沉淀入后续 `M4_DEBUG_LESSONS.md`。
