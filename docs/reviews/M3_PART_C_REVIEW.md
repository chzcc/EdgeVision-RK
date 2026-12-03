# M3 Part C 独立验收报告（鲁班猫 4 端到端实时分析与双板 30 分钟长测）

> **验收结论**：✅ **通过（PASS）** — M3 全阶段（Part A / Part B / Part C）闭环收官  
> **验收日期**：2026-12-03  
> **验收角色**：Antigravity Main Session（Tech Lead / 独立审核官）  
> **执行主体**：Codex CLI (`gpt-6.2-sol`, `high` reasoning)

---

## 1. 变更范围与红线审计

- **文件边界合规**：Codex 仅修改了授权范围内的代码、脚本与实测文档：
  - `src/codec/mpp_decoder.cpp`：析构前对已初始化的 H.264 解码器调用 `api->reset(context)` 刷新 DPB，避免 MPP 1.5.0 在销毁时通知已停止的解码线程。
  - `src/preprocess/rga_processor.cpp`：`copy_nv12` 补齐偶数尺寸、stride 与 Y/UV 缓冲边界校验。
  - `src/pipeline/stream_metrics.hpp`：将逐秒 `Mean` 升级为逐秒分段 P50/P99 统计（`stream_stage_percentiles_1s`）。
  - `scripts/m3c_mediamtx.yml`：`writeQueueSize: 2048`，吸收 Wi-Fi RTSP/TCP 读端短时抖动。
  - `docs/BENCHMARK_TEMPLATE.md` 与 `docs/ENV_REPORT.md`：回填实测数据与 58 条原始证据链接。
  - 未触碰 `docs/ROADMAP.md`、`docs/tasks/*.md`、`docs/reviews/*.md` 及 `docs/site/*`（`docs/site/index.html` 的同期变更时间戳 `10:57:53` 来自 Hydrogen 网站会话，与 Codex 无关）。
- **架构红线复核**：
  - 全链路硬件加速：`IMX415 NV12 DMABUF → 1N MPP H.264 → eth0 RTSP/TCP → 4 号机 MPP 硬解（1920×1080 可见 / 1920×1088 存储步长，外部 DRM 池 24 块）→ RGA3 零拷贝输入 → 三核 RKNN INT8（rknn_dup_context）→ RGA3 NV12 复制 + 原地 NV12 OSD（DMA_BUF_IOCTL_SYNC，无整帧转 BGR）→ MPP H.264 硬编 → MediaMTX`。
- **安全与现场卫生**：
  - 本地临时 SSH 密钥已删除（[temporary-key-cleanup.log](../../../outputs/edgevision-m3-part-c/temporary-key-cleanup.log)），双板临时 `authorized_keys` 已清零（[4 清理](../../../outputs/edgevision-m3-part-c/4/temporary-key-cleanup.log)）。
  - 4 号机 `wlan0` 节能模式已恢复 `on`（[wlan-power-save-restore.log](../../../outputs/edgevision-m3-part-c/4/wlan-power-save-restore.log)，`exit=0`）。
  - 两板均无残留 `ev_ipc` / `edge_vision` / `mediamtx` 进程或监听端口（[1N 核查](../../../outputs/edgevision-m3-part-c/1n/post-run-audit.log) · [4 核查](../../../outputs/edgevision-m3-part-c/4/post-run-audit.log)，均 `active_pipeline_or_server=0`）。

---

## 2. DoD 逐项核验结果

| DoD 项 | 验收要求 | 核验事实（交叉比对原始日志） | 结论 |
| :--- | :--- | :--- | :--- |
| **DoD 2** | 两板 `-Wall -Wextra -Werror` 0 警告；CTest 全绿；ASan/LSan 0 报错；并发模块跑 TSan | **4 号机**：Release 7/7、ASan/LSan 7/7、TSan 7/7 全部 `exit=0` 且 `warning_lines=0`（[final-build-session.log](../../../outputs/edgevision-m3-part-c/4/final-build-session.log) · [ASan](../../../outputs/edgevision-m3-part-c/4/final-asan-ctest.log) · [TSan](../../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log)）。<br>**1N**：Release 7/7、ASan/LSan 7/7、TSan 并发集（`queue\|reorder\|npu_pool`）3/3 全部 `exit=0` 且 `warning_lines=0`（[1N TSan](../../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-ctest.log)）。 | ✅ |
| **DoD 5（时长与吞吐）** | 连续运行 ≥ 30 分钟，15 FPS 带框画面，无累积延迟 | **1N**：`1,891.647 s`，28,371 帧，**14.998 FPS**，0 队列/发布丢帧。<br>**4 号机**：`1,890.29 s`，输入 **14.9792 FPS**（28,315 帧），发布 **14.9781 FPS**（28,313 帧，全画框）；源丢包 11，编码前过期丢弃 1 帧，解码/推理/保序/发布丢帧均为 0。<br>**Windows 单会话 RTSP/TCP 拉流**：`30:05.078433`（27,066 帧，**15.00 FPS**，`4960.3 kbits/s`，`drop_frames=0`），全帧 `-xerror` 解码 `exit=0`，PTS 严格递增（最大间隔 `137.444 ms`），GOP 恒为 `15`、`has_b_frames=0`。MediaMTX 3 次慢读告警全部发生在录制前 `ffprobe` 会话（`82c5e27e`），30 分钟录制会话（`0f6b3c89`）**0 告警**（[soak-board-pc-mediamtx.log](../../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log)）。 | ✅ |
| **DoD 5（延迟与资源）** | 记录分段 P50/P99、两板 CPU、NPU 负载，无内存/FD 增长 | **分段 P50 / P99 (ms)**：MPP 解码 `66.5 / 129`、RGA `2.5 / 3`、RKNN NPU `26 / 31.5`、RKNN I/O `4 / 4.5`、后处理 `2.5 / 3`、OSD RGA 复制 `2 / 2.5`、NV12 OSD `0.5 / 1`、MPP 编码 `10.5 / 64`、RTSP 发布 `0.5 / 3`、**板内总计 `113.5 / 182.5`**（最大值 `247.025`，第 2 分钟 vs 末分钟窗口 P50 均值 `82.333 → 90.500 ms`，无累积趋势）。<br>**资源稳定（第 60 秒起）**：1N RSS `28,340–28,604 KiB` / FD 恒为 `22` / 进程 CPU `15.434%`；4 号机 RSS `106,956–107,184 KiB` / FD 恒为 `80` / 进程 CPU `36.300%`（整板 `6.867%`）；NPU 三核均值 `9.554% / 9.623% / 9.843%`（[soak-summary.log](../../../outputs/edgevision-m3-part-c/soak-summary.log)）。 | ✅ |
| **DoD 5（画质与收尾）** | 无花屏/错位；优雅退出无泄漏 | 人工目视复核始/中/末抓帧（[start](../../../outputs/edgevision-m3-part-c/pc/soak-board-pc-start.png) · [mid](../../../outputs/edgevision-m3-part-c/pc/soak-board-pc-mid.png) · [end](../../../outputs/edgevision-m3-part-c/pc/soak-board-pc-end.png)）：1080p 画面清晰、色彩准确、绿色检测框与黑底标签完整，无 1088 stride 底边绿条或 UV 错位。短测 SIGINT（`0.268 s`）、ASan/LSan SIGTERM（`5.282 s`，0 报错）及长测 SIGTERM（4 号机 `0.468 s`、1N `0.117 s`）全部 `exit=0`。 | ✅ |
| **DoD 6** | 三项核心技术沉淀 | 已在报告与实测数据中闭环解释 `rknn_dup_context` 权重共享、MPP `1920×1080` 可见 vs `1920×1088` 存储 stride 对齐、以及关 B 帧 + `GOP=15` 的低延迟实证。 | ✅ |

---

## 3. 非阻塞观察项（留档供 M4 / M5 跟进）

- **N1（1N GCC 12 全量 TSan 编译告警）**：1N 上 `gcc 12.2.0` 编译 `src/output/osd_drawer.cpp:174` 时，`-Werror=tsan` 拒绝 `std::atomic_thread_fence`（[1n/tsan-build.log](../../../outputs/edgevision-m3-part-c/1n/tsan-build.log)）；4 号机 `gcc 10.2.1` 全量 7/7 通过，1N 并发 3/3 通过。后续如在 GCC 12+ 跑全量 TSan，可在 TSan 下对 `osd_drawer` 消除该 fence 或加条件保护。
- **N2（4 号机 `stream_fds before=3 after=6` 归因）**：经 [sdk-fd-lifetime-probe.log](../../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) 实证，其中 2 个进程级 SDK FD（`/dev/dma_heap/system-uncached`、`/dev/dri/card1`）在静态析构阶段（日志打印之后）关闭，`librga 1.9.2` 的 `c_RkRgaDeInit` 反汇编为单条 `ret`，`/dev/rga` 保持到进程退出。长测期间进程 FD 恒定为 `80`，确认无运行期 FD 泄漏。
- **N3（跨板 SEI 时间戳加分项）**：本次未启用 H.264 SEI `user_data_unregistered` 跨板延迟测量，仅记录 4 号机板内端到端耗时；如 M4/M5 需要精确跨板延迟，可再启用 `chrony` + SEI。
- **N4（M5 延迟优化切入点）**：当前板内延迟（P50 `113.5 ms` / P99 `182.5 ms`）中 **MPP 解码（`66.5 / 129 ms`）与 MPP 编码 P99（`64 ms`）占比最高**，而 RGA + NPU + 后处理 + OSD 合计 P50 仅约 `33.5 ms`。M5 调优时应优先剖析解码队列/缓冲策略、A76 绑核与 `SCHED_FIFO`。
