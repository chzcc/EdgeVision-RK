# 任务书 M8：RK3588 端侧大模型（RKLLM）部署、带宽归因与 VLM 告警描述

> **状态**：⏳ 待执行（Part A 先行）
> **预计周期**：2–3 周（Part A / Part B / Part C 三个独立验收子阶段）
> **前置关系**：M6 已完成。Part B **直接复用** M6 Part C 已验证的扫频方案：DMC 528 / 1560 / 1848 MHz 与 NPU 300 / 700 / 1000 MHz 两组扫频，governor 保存与恢复逻辑见 `scripts/m6_part_c_board.sh`、`scripts/m6_run_part_c.py`。复用时抽成公共模块，不复制粘贴。不依赖 M7。
> **求职定位**：拿出端侧大模型的**实测数据**，面试能回答四问：
> 1. 在 RK3588 NPU 上跑 1.5B 模型，首字延迟和每秒生成多少 token？
> 2. 为什么生成阶段受内存带宽限制、预填充（prefill）阶段受算力限制？证据是什么？
> 3. 大模型和 4 路检测共用一颗 NPU 时互相影响多大，怎么隔离？
> 4. VLM 怎么接进现有告警链路，延迟和误报怎么控制？

---

## 0. 现状与约束

| 项目 | 现状（`docs/ENV_REPORT.md`） | 对 M8 的影响 |
| :--- | :--- | :--- |
| 鲁班猫 4 系统 | Debian 11，内核 `5.10.160`，GCC 10.2.1，CMake 3.18.4 | RKLLM 的预编译 runtime 对 glibc 和 GCC 有要求，Part A 第 1 步先核验 |
| NPU 驱动 | `0.9.8` | 满足近期 RKLLM 版本的常见要求，仍以所选版本的官方说明为准 |
| RKNN Runtime | `/lib/librknnrt.so` = `1.5.0`，`edge_vision` 依赖它 | VLM 视觉编码器一般要用 rknn-toolkit2 2.x 转换，对应 2.x runtime，**和 1.5.0 冲突**，必须隔离安装，见红线 §2.1 |
| 板载内存 | 未记录 | Part A 第 1 步记录 `MemTotal`、CMA 与 swap。1.5B 模型（w8a8）加 4 路检测的内存是否够，以实测为准 |
| 告警链路 | `edge_vision` 经 `mosquitto` 发布 `edgevision/alerts` JSON | Part C 只增加**可选**字段和一个新 topic，不改现有字段 |

---

## 1. 子阶段拆解与目标

### Part A：RKLLM 环境与纯文本 LLM 基准（本轮先执行）

1. **版本选型与可行性核验（先只读，不改系统）**
   - 从 `airockchip/rknn-llm` 选**最新的正式 release tag**，记录 tag、commit、`rkllm-toolkit` wheel 与板端 `librkllmrt.so` 的版本和 SHA-256。
   - 核对该版本官方文档要求的 NPU 驱动版本、glibc 和 Python 版本，以及 RK3588 支持哪些量化类型（如 `w8a8` 和带分组的变体，以官方文档为准）。
   - 板端只读记录：`MemTotal`、`free -m`、CMA（`/proc/meminfo` 的 `CmaTotal`/`CmaFree`）、swap、`ldd --version`、`dmesg | grep -i rknpu`、存储剩余空间。
   - 若出现阻断项（glibc 太旧、驱动不匹配、内存明显不足）：**停止执行**并写可行性报告，给出备选方案，例如换更小的模型或调整版本，等 Tech Lead 决策。不得自行升级内核、驱动或系统 glibc。
2. **隔离安装**
   - 板端 runtime 装到 `/opt/rkllm/<tag>/`，含 `lib/`、`include/`、版本清单。可执行文件用 RPATH（`$ORIGIN/../lib` 或绝对路径）指向这里。
   - **不得覆盖或替换 `/lib/librknnrt.so`**，不写 `/etc/ld.so.conf.d`，不设全局 `LD_LIBRARY_PATH`。
   - 安装前后都要跑一次 `edge_vision` 单路冒烟测试，并比对 `/lib/librknnrt.so` 的 SHA-256 未变，证明对现有链路零影响。
3. **模型转换（PC 端 x86_64 Linux / 容器）**
   - 主模型：`Qwen2.5-1.5B-Instruct`。对照模型：`Qwen2.5-0.5B-Instruct`，用来做 Part B 的“模型字节数和生成速度”关系。
   - 用 `rkllm-toolkit` 按 `target_platform=rk3588` 导出。量化类型至少两种（例如 `w8a8` 和一个带分组的变体）；NPU 核数取该版本支持的选项（如 1 / 3 核），按导出参数或运行参数配置，以官方 API 为准。
   - 每个产物都写 manifest：HF 模型 ID 与 revision、量化参数、校准数据说明、工具版本、`.rkllm` 的 SHA-256 和文件大小。模型权重**不进 Git**。
4. **板端基准工具 `ev_llm_bench`（`src/` 新增，独立可执行文件，只链接 `librkllmrt`）**
   - 用 RAII 封装 RKLLM C API：init / run / destroy 和回调。CLI 指定模型、prompt 文件、输出 token 数、重复次数。
   - 固定 prompt 集：输入长度约 **64 / 256 / 1024 token**，输出固定 **128 token**（关闭采样或固定种子，让输出长度稳定）。
   - 指标：
     - 首字延迟 TTFT：从提交到第一个 token 回调，用单调时钟。
     - 预填充吞吐：输入 token 数 ÷ TTFT。
     - 生成吞吐：第 2 个到最后一个 token 的平均每秒 token 数，并给出每个 token 间隔的 P50/P99。
     - 进程 RSS 峰值、系统可用内存变化、加载耗时。
     - 运行期间 NPU 三核负载、CPU 占用、SoC 温度。
   - runtime 自带的性能统计（若有）和自己测的结果并列记录，差异超过 10% 要解释。
   - 每个配置预热 1 次，正式跑 ≥ 5 次，报中位数和最小/最大值。
5. **基础正确性**：中文和英文各 5 个固定问题，保存完整输出，人工检查不乱码、能正常停止、答案不离题。这一项只作冒烟检查，不做精度评测。

### Part B：预填充与生成阶段的瓶颈归因（Part A 通过后执行）

1. **频率扫描矩阵**
   - 只读复核 DMC 与 NPU devfreq 节点的 `available_frequencies`、`governor`、`cur_freq` 是否仍与 M6 一致；不一致的话记录差异，再重新选频点。
   - 实验组（频点沿用 M6，便于和 YOLO 数据放在同一张图里比较）：
     - **DDR 扫描**：NPU 锁 1000 MHz，DMC 取 528 / 1560 / 1848 MHz。
     - **NPU 扫描**：DMC 锁 1848 MHz，NPU 取 300 / 700 / 1000 MHz。
     - 两组都用 `performance` 加相等的 min/max 锁频，运行前、中、后各采样一次核对。
   - 每档跑 1.5B 主配置的 256 token 输入 / 128 token 输出，≥ 3 次；0.5B 至少在 DDR 最低和最高两档各跑一组。
   - 正常结束和异常 `trap` 都恢复原 governor 与频率，留存恢复日志。节点不存在或无权限就如实记录，不得绕过。
2. **理论对照**
   - 生成阶段每产出一个 token 大约要把全部权重读一遍。按“权重字节数 × 每秒 token 数”估算等效带宽，和对应 DDR 频率的理论峰值比较（LPDDR4/4x/5 的类型和位宽以板端实际为准，写明计算假设），算出带宽利用率。
   - 0.5B 和 1.5B 比较：生成速度之比是否接近权重字节数的反比。
3. **归因结论**
   - 分别给出预填充吞吐、生成吞吐对 DDR 频率和对 NPU 频率的敏感度，比如从最低档到最高档时吞吐提高的比例。
   - 预期是生成阶段对 DDR 敏感、预填充阶段对 NPU 敏感。**以实测为准**，结果不符合预期就如实写，并分析原因（例如 runtime 中 CPU 侧的开销）。
   - **和 M6 横向对照**：把 YOLOv8n FP16 / INT8 的 `run_ms` 敏感度（M6 实测：DMC 528→1848 MHz 时 FP16 −54.36%、INT8 −21.86%；NPU 300→1000 MHz 时 FP16 −40.18%、INT8 −60.51%）和 LLM 预填充、生成两个阶段放进同一张表。从视觉 INT8 到 LLM 生成阶段，说明访存占比是怎样递增的。
   - 产出两张图：生成吞吐和预填充吞吐分别对 DDR 频率、对 NPU 频率作图，附 CSV。

### Part C：VLM 告警描述服务与 NPU 共享评估（Part B 通过后执行）

1. **VLM 选型与转换**
   - 从该 RKLLM 版本官方多模态示例中支持的模型里，选一个 **≤ 2B 参数**的（例如 `Qwen2-VL-2B-Instruct`，以官方支持列表为准）。
   - 视觉编码器用与板端隔离 runtime 版本匹配的 `rknn-toolkit2` 转成 `.rknn`；语言模型用 `rkllm-toolkit` 转成 `.rkllm`。
   - 板端对应版本的 `librknnrt.so` **也装到 `/opt/rkllm/<tag>/lib/`**，只给 VLM 进程用。
   - 记录图像输入分辨率、视觉编码耗时、视觉 token 数。
2. **告警快照（`edge_vision` 最小增量，默认关闭）**
   - 新增 `--alert-snapshot-dir <dir>`：发布告警时，把该帧（或目标框外扩后的裁剪图）编码成 JPEG 写到 tmpfs，例如 `/dev/shm/ev_snap/`。告警 JSON 增加可选字段 `snapshot`（文件路径）。
   - 新增 `--snapshot-cooldown-sec`：同一 `track_id` 在冷却期内只出一张快照，并限制总速率，目录文件数有上限，旧文件循环删除。
   - 快照编码和写盘**不能阻塞**推理热路径，放到独立线程，用有界队列，满了丢最旧的。
   - 不开参数时行为和 JSON 都与 M4/M5 完全一致。补单测：冷却逻辑、队列满时丢弃、JSON 转义与可选字段。
3. **VLM 描述服务 `ev_vlm_describer`（独立进程，链接隔离 runtime）**
   - 订阅 `edgevision/alerts`，带 `snapshot` 的告警进入有界队列（满了丢最旧的，并累计丢弃计数）。用固定的中文 prompt 让模型生成一句不超过 40 字的描述，内容包括目标、数量、位置、动作。
   - 发布到新 topic `edgevision/descriptions`，JSON 字段：`channel_id`、`track_id`、`alert_ts`、`snapshot`、`description`、`model`、`vision_ms`、`ttft_ms`、`total_ms`、`queue_wait_ms`、`dropped_total`。
   - 单条推理设超时，超时就发布 `description=null` 和错误码。MQTT 断线后自动重连（复用 M4 的做法）。用 SIGTERM 优雅退出，并清理模型资源。
4. **NPU 共享评估（鲁班猫 4，1N 照常推 4 路）**
   - 对照组，每组 ≥ 180 s：
     - **A**：只跑 4 路检测（M5 最优配置）。
     - **B**：4 路检测 + VLM 服务持续处理告警。
     - **C**：在 B 的基础上做隔离调整，例如限制 LLM 使用的 NPU 核数或 CPU 核掩码（以 API 支持为准），或调整检测池的核分配。
   - 记录：检测总 FPS、各路板内延迟 P50/P99、丢帧计数、VLM 每条的分段耗时与队列等待、NPU 三核负载、内存、温度。
   - **目标**（达不到就如实报告并分析）：B 或 C 组检测总吞吐 ≥ A 组的 95%，检测链路丢帧为 0，VLM 描述端到端 P50 ≤ 5 s。
5. **30 分钟联调长测**：用推荐配置跑 ≥ 1,800 s。统计告警数、快照数、描述数、超时数、丢弃数，看 RSS 和 FD 是否持续增长，最后 `exit=0`。
6. **描述质量小评测**：固定 30 张告警快照，覆盖白天和弱光、单人和多人、遮挡等情况，按评分表人工打分：主体是否正确、数量是否正确、有无编造不存在的物体。给出幻觉率。评分表和原始描述存档。

---

## 2. 架构与安全红线

1. **运行时隔离**：`/lib/librknnrt.so`（1.5.0）和 `edge_vision` 的链接方式保持不变。RKLLM 和 2.x runtime 只放 `/opt/rkllm/<tag>/`，只通过 RPATH 给新进程用。每个 Part 结束都要比对 `/lib/librknnrt.so` 的 SHA-256，并跑一次 `edge_vision` 冒烟测试。两个版本的 runtime 同时运行（不同进程）出现驱动层异常时，立即停下并上报。
2. **不升级系统组件**：不升级内核、NPU 驱动、glibc 或系统 GCC。遇到阻断就停下写报告。
3. **不破坏既有接口**：M3/M4/M5 的默认 CLI、JSON 字段和行为不变，新功能默认关闭。双板 Release / ASan/LSan / Full TSan 全部 0 警告、100% 通过。RKLLM 相关目标用 CMake 选项开关（默认 OFF），关掉时其它构建不受影响。
4. **硬件串行与系统还原**：遵守单写者规则。所有 governor 和频率修改在正常结束和异常 `trap` 中都恢复原值。不留常驻服务，除非任务明确要求。
5. **产物与许可**：模型权重、`.rkllm`、`.rknn`、快照图片都不进 Git，只提交 manifest 和复现命令。记录所用模型的许可证名称。快照可能拍到人脸，长测结束后从板端删除，`outputs/` 只保留评测用的 30 张，且只用于本地。
6. **诚实归因**：所有吞吐和瓶颈结论都对应同一 prompt 集、同一脚本、可复现的日志。不得只挑最好的一次。

---

## 3. 验收标准（Definition of Done）

### Part A
1. 版本选型与可行性记录（含板端只读信息），写入 `docs/ENV_REPORT.md` 新增 RKLLM 小节。
2. 隔离安装完成：`/lib/librknnrt.so` 的 SHA-256 前后一致，`edge_vision` 冒烟测试前后都通过。
3. `ev_llm_bench` 与单测合入。鲁班猫 4 上 Release / ASan/LSan / Full TSan 0 警告、100% 通过；1N 上关闭 RKLLM 选项时构建和全部单测通过。
4. 1.5B 与 0.5B、≥ 2 种量化、3 档输入长度的 TTFT、预填充吞吐、生成吞吐（含 P50/P99 间隔）、RSS 峰值、加载耗时总表加 CSV。
5. 中英文冒烟输出存档。数据写入 `docs/BENCHMARK_TEMPLATE.md` 新增 `## 8. M8 端侧大模型` → `### 8.1 RKLLM 文本基准`。日志存 `outputs/edgevision-m8-part-a/`。

### Part B
1. DDR 扫描、NPU 扫描两组矩阵的原始日志、CSV、两张敏感度图，以及 governor 恢复日志。
2. 带宽利用率估算（写明假设）和 0.5B / 1.5B 的比例对照。
3. 归因结论：预填充和生成分别受什么限制，每条附日志链接。写入 `### 8.2 预填充与生成瓶颈归因`。

### Part C
1. VLM 两个产物的 manifest，视觉编码耗时与 token 数。
2. `--alert-snapshot-dir` 与 `--snapshot-cooldown-sec` 及单测合入，默认关闭时和 M5 行为一致（用 M4 的告警校验脚本回归）。
3. `ev_vlm_describer` 合入，A/B/C 共享对照表，目标达成情况如实写明。
4. 30 分钟长测报告，以及 30 张图的描述质量评分与幻觉率。
5. 写入 `### 8.3 VLM 告警描述与 NPU 共享`。日志存 `outputs/edgevision-m8-part-c/`。

### 结项
1. 新增 `docs/EDGE_LLM_NOTES.md`，内容包括：
   - RKLLM 部署流程，以及和 RKNN 的区别。
   - 预填充与生成阶段的计算特征。
   - 带宽上限的估算方法。
   - 量化类型取舍。
   - NPU 共享与进程隔离设计。
   - **10 个高频面试追问及基于本项目数据的回答**。
2. 现场清理：0 残留进程，governor 已恢复，快照已删除，0 临时密钥泄露，`/lib/librknnrt.so` 未变。
3. 由 Tech Lead 出具 `docs/reviews/M8_PART_*_REVIEW.md`，并更新 `docs/site/SYNC_BRIEF.md`（Codex 不改这两类文件）。

---

## 4. 简历条目预期（结项时用实测数据替换方括号）

- 在 RK3588 NPU 上用 RKLLM 部署 Qwen2.5-1.5B（[量化类型]），首字延迟 [x] ms（256 token 输入），生成 [y] token/s，峰值内存 [z] MB，用独立运行时隔离做到与现有 RKNN 1.5.0 检测链路零冲突。
- 通过 DDR 与 NPU 频率受控扫描，证明生成阶段受内存带宽限制（等效带宽利用率 [u]%）、预填充阶段受算力限制，并用 0.5B / 1.5B 的比例对照验证。
- 把 [VLM 模型] 接入 4 路检测告警链路：告警快照经 MQTT 触发 VLM 生成中文描述，端到端 P50 [t] s，检测吞吐保持在 [p]%，30 张图评测的幻觉率 [h]%。
