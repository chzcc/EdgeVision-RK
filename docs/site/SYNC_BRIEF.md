# 学习网站同步简报（SYNC_BRIEF）— M4 多路边缘分析网关（含完整架构选型与排障复盘）

> **交接对象**：Antigravity Site Session（`Hydrogen`，负责 `docs/site/index.html`、`app.js`、`styles.css`）  
> **发布来源**：Antigravity Main Session（`Neon High`）  
> **发布日期**：2026-12-03  
> **权威依据**：[M4_DEBUG_LESSONS.md](../M4_DEBUG_LESSONS.md)（312 行，266/266 证据链接已验证） · [M4_PART_A_REVIEW.md](../reviews/M4_PART_A_REVIEW.md) · [M4_PART_B_REVIEW.md](../reviews/M4_PART_B_REVIEW.md) · [BENCHMARK_TEMPLATE.md](../BENCHMARK_TEMPLATE.md) · [ENV_REPORT.md](../ENV_REPORT.md)

---

## 1. 里程碑状态变更

- **M4（多路边缘分析网关：4 路并发 + ByteTrack 多目标跟踪 + MQTT 3.1.1 告警）**：状态升级为 **`✅ 已通过`**（Part A ✅ · Part B ✅）。
- **下一阶段**：准备进入 **M5（系统级调优、12h 稳定性压测与 `imx415.c` 驱动闭环）**。

---

## 2. 本次网站 M4 板块必须包含的 5 大内容模块（按用户明确要求）

### 模块 A · M4 端到端流程总览（参考 [M4_DEBUG_LESSONS.md §1](../M4_DEBUG_LESSONS.md#1-先看清-m4-的数据流)）
- **双板并发拓扑**：
  - **鲁班猫 1N（`192.168.10.1`）**：1 路真机 IMX415（`ev_ipc` MPP 硬编 1080p15 → `/cam`）+ 3 路从 `/cam` 预录的实景 H.264（`-stream_loop -1 -re -c:v copy` → `/sim1..sim3`），经千兆 `eth0` 直连合计输出 **4 路 ~60 FPS**。
  - **鲁班猫 4（`192.168.10.2`）**：4 路独立 `RtspSource` + `MppDecoder`（DMA-BUF NV12，`1920×1080` 可见 / `1920×1088` 存储步长）+ 每路独立在途配额（`in_flight <= 4`）→ **共享 3 核 INT8 RKNN NPU 池**（`rknn_dup_context` 共享权重 + RGA3 零拷贝）→ `ResultSink` 按 `channel_id` 路由 → 每路独立 `ReorderBuffer` + **纯 C++17 ByteTrack** → 每路 RGA3 NV12 复制 + NV12 原地 OSD（`CH<id>` + `#<track_id>`）→ 每路 MPP 硬编推送至 `/ev0..ev3`；同时异步线程通过 **纯 C++17 MQTT 3.1.1** 上报 `ev.alert.v1` JSON 告警至本机 `mosquitto 2.0.11`。

### 模块 B · 5 大核心架构方案比较、选型理由与实测优势（参考 [M4_DEBUG_LESSONS.md §2](../M4_DEBUG_LESSONS.md#2-五个架构选型与工程取舍)）

| 架构决策 | 采用方案 | 对比备选方案 | 为什么选它 & 实测优势 |
| :--- | :--- | :--- | :--- |
| **1. 1N 模拟流供流** | 真机 MPP + 3 路预录实景 H.264 `-c:v copy` 回放 | 1N 软编/重编、4 路真摄像头 | 省去重编 CPU/VPU 消耗并保住 GOP=15/无 B 帧，**1N 整板 CPU 仅 23.381%**，且可独立杀停 `sim2` 做确定性故障注入 |
| **2. 多路 NPU 调度与隔离** | 共享 3 核 `NpuPool` + 每路独立 `in_flight <= 4` 准入 + 独立 `ReorderBuffer`/`ByteTracker` | 静态每路绑 1 核、全局单核、无逐路限流 | 4 路共享 3 核负载均衡在 **30.01% / 30.34% / 30.35%**，满额仅丢本路新解码帧并立即归还 DMA-BUF，单路卡顿/断流不拖累健康通道 |
| **3. 多路视频输出与 OSD** | 4 路独立 MPP 硬编 `/ev0..ev3` + RGA3 NV12 副本原地画框 | 2×2 RGA3 拼图合流、整帧转 BGR 画框 | 无跨通道同步栅栏、完全故障隔离；RGA3 复制 P50 **1.5 ms** + NV12 OSD P50 **0.5 ms**，保护 MPP DPB 参考面且零 NV12→BGR 转换 |
| **4. 多目标跟踪算法** | 纯 C++17 定长矩阵 ByteTrack（8 维 Kalman + 精确匈牙利 + 高/低分二阶段关联 + 类别门控） | SORT、DeepSORT、OpenCV/Eigen 依赖 | 零额外 NPU 推理开销（不与检测抢算力）、二阶段低分关联抗短时遮挡、纯 C++17 跨平台零依赖直接跑 ASan/TSan |
| **5. MQTT 告警上报** | 纯 C++17 POSIX TCP MQTT 3.1.1 + 异步独立线程 + `WakePipe`/`poll()` + 有界 `DropOldest(256)` + 冷却去重 | 消费线程同步直发、`libmosquitto` 强耦合 | 彻底解耦视频与告警热路径（Broker 停机 **18.229 s** 期间四路视频仍稳跑 **14.96–15.02 FPS**、重启后自动重连续收 134 条），且回环 Mock 可全覆盖单测 |

### 模块 C · 完整一手 Debug 过程复盘（参考 [M4_DEBUG_LESSONS.md §3–§5](../M4_DEBUG_LESSONS.md#3-part-a-的三项排障与双板门禁)）
1. **B1 · ByteTrack 早交叉串号（§3.1）**：首轮 `test_tracker` 报 `Crossing swapped track IDs`；定位到 Kalman 初始速度零先验滞后，改为用前两帧连续观测初始化中心速度及精确协方差（`Var=2R, Cov=R`），保留 `crossing(104)` 并加严早交叉 `crossing(34)`，修复前后基线对照证伪与证真。
2. **B2 · 鲁班猫 4（GCC 10.2）TSan `double lock of a mutex` 跨板对照（§3.2）**：同份代码 1N（GCC 12.2）TSan 通过而 4 号机（GCC 10.2）在 `wait_until` 处误报；`MqttReporter` 改用 RAII 非阻塞 `WakePipe` + `poll()`、`test_gateway` 改用原子标志定时轮询后，**双板 6 轮构建（Release/ASan/Full TSan）全部 0 警告、10/10 全绿**，六轮 MQTT 单测 FD 恒 `5 → 5`。
3. **M3 N1 关闭（§3.3）**：消除 `osd_drawer.cpp` 在 GCC 12 `-Werror=tsan` 下的 `atomic_thread_fence` 告警，1N 首次全量 TSan 10/10 通过。
4. **Debian 11 旧源安装 `mosquitto` 与工具退出码排障（§4.1）**：原镜像 `apt` 返回 100、常规源 SSH 断连返回 255；改从 Debian Archive 拉取 `mosquitto 2.0.11-1+deb11u2` 逐包对照板端 APT 索引 SHA-256 验证安装并停用自启服务；区分 `mosquitto -h`（exit 3）与 `mosquitto_sub --help`（exit 1）版本探测退出码。
5. **双故障注入与 21 分钟 4 路长测审计（§4.2–§5.4）**：
   - 单停 `sim2`（`12.024 s`）：ch0/ch1/ch3 保持 `14.94 / 15.01 / 15.01 FPS` 零中断，重启后 ch2 自动恢复。
   - 单停 `mosquitto`（`18.229 s`）：四路视频保持 `14.96–15.02 FPS`，`mqtt_connected 1→0→1`、`mqtt_reconnects 0→1`、`mqtt_drops=0`。
   - **21 分钟长测（`1,260.000 s`）**：总输入 **75,641 帧** / 发布 **75,623 帧**，聚合 **59.9547 FPS**（每路 1,197 个窗口零空发布）；板内 P50/P99 `93.5–102.5 / 146.5–167.5 ms`；4 号机整板 CPU **14.192%**（`edge_vision` 进程 `85.31%`）、NPU 三核 **30.01% / 30.34% / 30.35%**、RSS `122,732 → 123,780 KiB`、FD 恒定 **`177`**；`mosquitto_sub` **3,997/3,997（100%）** 合法 `ev.alert.v1` JSON。
   - **反直觉观察与严谨 `[?]` 边界（§5.2 & §5.4）**：4 路 60 FPS 下 NPU 单帧 P50（`18 ms`）反而低于 M3 单路（`26 ms`），网站呈现时须如实标明“持续负载避免 `devfreq` 降频为待证假设 `[?]`，将在 M5 通过锁频实验定量验证”；同样如实保留 `edge_vision` 退出前 FD 快照边界。

### 模块 D · 面试讲解、追问与动手练习（参考 [M4_DEBUG_LESSONS.md §6–§7](../M4_DEBUG_LESSONS.md#6-面试讲解与动手练习)）
- 直接同步 §6.1（90 秒 M4 项目讲法）、§6.2（12 道高频追问表，覆盖 DoD 7 三问与方案权衡）及 §6.3（4 个离线递进练习）。

### 模块 E · 隐私脱敏与证据口径红线
- `outputs/edgevision-m4-part-b/pc/soak-ev{0..3}.png` 含实拍人像、屏幕与工位信息，**严禁直接嵌入未打码原图**；页面优先用双板流程图、方案对照表、四路性能柱状/折线图、故障注入时间线与 JSON schema 卡片呈现。
- 公开页面切勿泄露本机绝对路径、设备身份或访问凭据。
