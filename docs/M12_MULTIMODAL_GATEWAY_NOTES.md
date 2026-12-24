# M12 事件驱动多模态网关技术笔记与面试问答

> 硬件平台：LubanCat 4（RK3588S，单板，8 GiB LPDDR4X，`/lib/librknnrt.so` v1.5.0 只读未动）  
> 核心目标：把 M7–M11 验证过的零拷贝推理、IPC、多核隔离、向量检索和可观测性模块串成一条单命令 YAML 启动的产品级常驻网关 `edge_vision --config configs/m12_gateway.yaml`。  
> 原始证据目录：`../../outputs/m12/`（全部指标均来自板上实测原始日志）

---

## 1. 整体架构

```mermaid
flowchart LR
    IN["H.264 文件 / RTSP 源"] --> DEC["MppDecoder<br/>DMA-BUF NV12"]
    DEC --> POOL["NpuPool (2 workers)<br/>Core 0 / Core 1<br/>A76 CPU4..5 SCHED_FIFO 50"]
    POOL -->|"yolov8n_6out_i8<br/>rknn_set_io_mem + NEON"| TRK["ByteTracker"]
    TRK --> EVT["EventEngine<br/>闯入 / 滞留 / 越线 + 去抖"]
    TRK --> RGA["RGA3 copy_nv12<br/>隔离解码参考帧"]
    RGA --> OSD["NV12 OsdDrawer"]
    OSD --> ENC["MppEncoder H.264"]
    ENC --> RTSP["MediaMTX RTSP<br/>rtsp://127.0.0.1:8554/ev"]

    EVT -->|"非阻塞 try_acquire"| DISP["EventDispatcher<br/>FrameLeasePool (16)"]
    DISP -->|"AF_UNIX SCM_RIGHTS<br/>fd + 128B POD (p50=38 us)"| MM["多模态子进程 (fork)<br/>A55 CPU0..3 · NPU Core2"]
    MM -->|"ROI 裁剪 RGB224<br/>立即返回 LeaseReleaseAck"| DISP

    MM --> CLIP["CLIP hyb_norm<br/>图像编码 90 ms"]
    CLIP --> TAG["零样本标签匹配<br/>clip_text_fp16 (12 tags)"]
    TAG --> LLM["RKLLM Qwen2.5-0.5B<br/>W8A8 · EWMA 自适应限流"]
    LLM --> STORE["EventStore<br/>events.jsonl + thumbs/<br/>VectorIndex (INT8 DotProd)"]
    LLM --> MQTT["MqttReporter<br/>publish_raw JSON"]
    STORE --> HTTP["HTTP Query Server<br/>/health /events /search"]

    PROBE["ev_probe (20 ms)"] -.-> SHM["FlightRecorder POSIX SHM<br/>/ev_gateway_trace"]
    POOL -.-> SHM
    DISP -.-> SHM
    MM -.-> SHM
```

### 关键代码模块

| 模块 | 文件 | 职责与核心约束 |
| :--- | :--- | :--- |
| 规则引擎 | [event_engine.hpp](../src/gateway/event_engine.hpp) / [event_engine.cpp](../src/gateway/event_engine.cpp) | 多边形闯入（射线法）、滞留（dwell ≥ T）、计数越线（方向 + 线段相交），按 `(track_id, rule_id)` 去抖并在目标移除时清理状态 |
| 帧租约池 | [frame_lease_pool.hpp](../src/gateway/frame_lease_pool.hpp) / [frame_lease_pool.cpp](../src/gateway/frame_lease_pool.cpp) | 非阻塞固定容量 `shared_ptr<const FrameBuffer>` 租约表；`release_cb` 永远在锁外执行；池满立即丢弃计数，绝不阻塞实时线程 |
| 零拷贝分发 | [event_dispatcher.hpp](../src/gateway/event_dispatcher.hpp) / [event_dispatcher.cpp](../src/gateway/event_dispatcher.cpp) | `socketpair` + `SCM_RIGHTS` 传递 DMA-BUF fd 与 128 B POD 元数据；独立 `sender` / `ack_reader` 线程收发 `LeaseReleaseAck`（24 B POD），记录 `Event_Dispatch` span |
| YAML 配置 | [gateway_config.hpp](../src/gateway/gateway_config.hpp) / [gateway_config.cpp](../src/gateway/gateway_config.cpp) | 零依赖 C++17 YAML 子集解析器，驱动 [m12_gateway.yaml](../configs/m12_gateway.yaml) 单命令启动 |
| CLIP 分词器 | [clip_bpe_tokenizer.hpp](../src/gateway/clip_bpe_tokenizer.hpp) / [clip_bpe_tokenizer.cpp](../src/gateway/clip_bpe_tokenizer.cpp) | C++17 完整复现字节级 BPE（含 `\uXXXX` 解码与 `Ġ` 映射），与离线 `scripts/prepare_clip_queries.py` 一致 |
| 存储与检索 | [event_store.hpp](../src/gateway/event_store.hpp) / [event_store.cpp](../src/gateway/event_store.cpp) | `VectorIndex` (`NeonDotProdI8`) + `VectorSearchPool(2)` + `events.jsonl` 持久化 + POSIX `poll()` HTTP/1.1 服务 |
| 多模态子进程 | [multimodal_worker.hpp](../src/gateway/multimodal_worker.hpp) / [multimodal_worker.cpp](../src/gateway/multimodal_worker.cpp) | `fork` 独立进程绑 A55 `CPU 0..3`，`prctl(PR_SET_PDEATHSIG, SIGTERM)` 防孤儿；优先经 `RgaProcessor::crop_resize_nv12_to_rgb` 硬件裁剪 ROI（避免 uncached CPU 全帧读，`23/24` RGA、`1` 回退），并**立即 ACK 归还租约**；通过 `llm_enabled` 控制可选 LLM |
| 网关编排 | [gateway_runner.hpp](../src/gateway/gateway_runner.hpp) / [gateway_runner.cpp](../src/gateway/gateway_runner.cpp) | 共享匿名 `mmap` 遥测/EWMA 反馈、可选内嵌或独立 `ev_probe` 守护进程、`SIGINT`/`SIGTERM` 优雅回收与作用域外 FD 核对 |

---

## 2. 关键设计取舍

### 2.1 C4 多模态路径选择：为何走备选（CLIP + Qwen2.5-0.5B）
证据：[c4_vlm_probe.log](../../outputs/m12/c4_vlm_probe.log)、[b1_env_probe.log](../../outputs/m11/b1_env_probe.log)

1. 探测 `hf-mirror.com/c01zaut/Qwen2-VL-2B-Instruct-rk3588-1.2.1` 返回 `HTTP 404`。
2. `hf-mirror.com/thanhtantran/Qwen2-VL-2B-RKLLM` README 未标注与板端 `librkllmrt.so v1.2.1` 匹配的 toolkit 版本；且本地为 Mac `arm64`（无 Docker/Rosetta/QEMU），板端为 `aarch64`，无法自行运行 x86_64 `rkllm-toolkit` 重新转换。
3. 因此按任务约束切换至 **C4 备选方案**：`clip_images_hyb_norm.rknn`（NPU Core 2，零样本标签库由 `clip_text_fp16.rknn` 预编码 12 个英文标签）+ `Qwen2.5-0.5B-Instruct` W8A8（`librkllmrt v1.2.1`，A55 `CPU 0..3`，EWMA 自适应限流）生成中文告警句。
4. 实测验证收益：`0.5B` 加载仅 `2.67 s`、整机仍留有 `6.03 GB` 可用内存（[c6_trace_summary.log](../../outputs/m12/c6_trace_summary.log)），CLIP 图像编码与 RKLLM 在同一子进程内稳定共存，零崩溃、零 OOM。

### 2.2 为什么消费端必须在裁剪完 ROI 后**立即返回 `LeaseReleaseAck`**？
如果子进程等 CLIP（`90 ms`）和 LLM（`~3.9 s`）全部推理结束再归还租约，母进程的 `MppDecoder` DMA-BUF 缓冲池会被长时间钉死，一旦突发 3–4 个事件就会引发解码器缓冲耗尽或租约池丢弃。  
实际实现中，子进程收到 `dma_fd` 后仅做 `mmap + DMA_BUF_IOCTL_SYNC + bbox ROI 区域 NV12→RGB224 裁剪`（严禁整帧 NV12→BGR），立即 `munmap + close + LeaseReleaseAck`，随后再执行缩略图保存、CLIP 与 LLM。结果：`disp_sent=24, disp_acks=24, disp_active_leases=0, disp_pool_drops=0`（[c7_gateway_acceptance.log](../../outputs/m12/c7_gateway_acceptance.log)）。

### 2.3 主指标口径统一（`pipe_e2e_ms`）与 9 段延迟分解
- **主指标**：统一以 **`pipe_e2e_ms`** 为网关主延迟指标（H.264 码流包送入 `MppDecoder` 起算，经 `NpuPool`、`ByteTracker`、`EventEngine`、`RGA3 copy_nv12`、`OsdDrawer`、`MppEncoder` 至 `RtspPublisher` 发送完成）；**`infer_e2e_ms`**（`preprocess + NPU_Run + postprocess`）仅作为分段子指标与 EWMA 限流反馈输入，不替代主指标。
- **低延迟 MPP A/B**（`DMC 1848 / NPU 1000 MHz`, `llm_enabled=false`）：`decoder_immediate_out=false, buffer_limit=24` → `pipe_e2e p50/p99 = 42.462 / 47.607 ms`；`decoder_immediate_out=true, buffer_limit=12` → `pipe_e2e p50/p99 = 42.094 / 46.907 ms`（最终验收 **`41.474 / 45.984 ms`**）。因合成视频为 `-bf 0`，`decode_p50 = 16.688 ms` 已触及 60 FPS 单帧物理周期下限（`16.67 ms`），`pipe_e2e` 主要构成：`decode 16.7 + npu 18.2 + enc_pub 4.5 + rga 1.9 + osd 1.0 ms`。
- **子指标 `infer_e2e`**（`llm_enabled=false`）：`p50/p99 = 20.155 / 24.117 ms`，**`infer_miss25_pct = 0.568%`**（对比 `llm_enabled=true` 时 `6.573%`）。

### 2.4 可选 LLM 决策（10 条抽样质量评估）
- 完整并列对比见 [c4_desc_eval.md](../../outputs/m12/c4_desc_eval.md)：`Qwen2.5-0.5B` 10 条样本中 `6/10` 直接复述 prompt 字段（`3.9–4.9 s/条`），`ev=17`/`ev=19` 分别幻觉出“人行横道”与“线圈”，无新增可验证视觉事实。
- 因此 `configs/m12_gateway.yaml` 默认设 **`multimodal.llm_enabled: false`**（可选开关）：事件端到端由 `3,988.82 ms` 降至 **`98.75 ms`（`p99=125.64 ms`, `40.4x`）**，`cpu_pct` 由 `26.4%` 降至 **`19.135%`**。

### 2.5 回放视频说明与生成性能修复
- **合成视频声明**：`m12_events_1080p.h264` 是由 COCO `val2017` 静态裁剪图合成的确定性测试视频（非真实监控连续录像），用于可复现验收。
- 首版 `scripts/make_m12_event_video.py` 向 `ffmpeg` 喂 `rgb24` 原始帧，导致 `ffmpeg` 在 CPU 上对 5,280 帧 × 1080P 执行单线程软件 `swscale`（耗时 >600 s）。改为预转换背景与 24 个 COCO 裁剪块为 `yuv420p` 平面并在 Python 里直接分片拼接（配合 `-threads 4` 与 `taskset -c 4-7`），生成时间从 `>600 s` 降到 **`32.8 s`**（`nb_read_packets=5280` 精确校验，SHA-256 `0642c5fd6937a4fc97b94b33c497ff46542805187f2243d2d64fb54ca9f3e232`）。

---

## 3. 验收摘要（回填索引，完整表格见 [BENCHMARK_M11_M12.md](BENCHMARK_M11_M12.md#3-m12--事件驱动多模态网关c1c8含审计整改与最终验收)）

- **实时吞吐与延迟**：`rt_fps = 60.023`（`5,279 / 87.949 s`），主指标 **`pipe_e2e p50/p99 = 41.474 / 45.984 ms`**；子指标 `infer_e2e p50/p99 = 20.155 / 24.117 ms`（`infer_miss25_pct = 0.568%`）。
- **RGA ROI 裁剪**：`crop_rga_ok = 23`、`crop_cpu_fallback = 1`、`crop_avg_ms = 1.868 ms`（避免 uncached NV12 整帧 CPU 读）。
- **零拷贝分发**：`Event_Dispatch` `p50 = 38 µs`、`p99 = 117 µs`，`24/24` 送达与 ACK，`0` 丢弃、`0` 残留租约。
- **FD 审计**：`before=3 → after=7` 经 `ss -axnp` + `strace` 确认全部 4 个为进程级单例（`syslog` DGRAM socket `/run/systemd/journal/dev-log`、`/dev/dma_heap/system-uncached`、`/dev/dri/card1`、`/dev/rga`），业务代码 `0` 泄漏（见 [c7_fd_audit.log](../../outputs/m12/c7_fd_audit.log)）。
- **事件与误报归因**：召回 `19/24 (79.17%)`，误报 `5/24 (20.83%：4 intrusion + 1 line_crossing)`，逐条归因见 [c7_intrusion_fp_audit.log](../../outputs/m12/c7_intrusion_fp_audit.log)。
- **语义检索**：纯事件库（`24` 条，`llm=false`）Top-1 `11/24 (45.83%)`、Top-5 `21/24 (87.50%)`（`search_vec_p50 = 179.08 µs`）；**混入 `500` 张互斥 COCO 干扰图（`524` 条库）**后 `i8dot` Top-1 **`2/24 (8.33%)`**、Top-5 **`12/24 (50.00%)`**（`fp32` Top-5 `13/24 = 54.17%`，`search_p50/p99 = 327.24 / 349.12 µs`）。
- **30 分钟稳定性长测**（`run_m12_soak_30m.sh 1800`, `ondemand` 调频，`108,807` 帧，`494` 事件）：`rt_fps = 60.004`，`pipe_e2e p50/p99 = 43.335 / 47.539 ms`，`infer_miss25_pct = 0.375%`，`child_fds = 24→24 (Δ=0)`，`parent_fds = 67→69`（退出归回 `before=3→after=7`），`parent_rss = 91.5→103.4 MB`（含 11 个逐帧延迟 `vector<double>` ≈ `9.1 MB`），`child_rss = 278.5→284.6 MB`（后 10 min 仅 `+0.76 MB`），温度 `37.0→37.9 °C`（峰值 `38.8 °C`），`SOAK_SIGINT_EXIT=0`、`0` 残留进程与 shm。

---

## 4. 基于实测数据的面试问答（10 条）

**Q1：为什么不直接在一个进程里用线程池跑 YOLOv8 和 Qwen2.5，而要 `fork` 独立多模态子进程？**  
A：三个工程原因：（1）**故障隔离与内存回收**，RKLLM 占用独立 NPU 上下文与大块权重内存，子进程崩溃或重启不会拖垮 60 FPS 实时感知与 RTSP 出流，配合 `prctl(PR_SET_PDEATHSIG, SIGTERM)` 防止孤儿进程；（2）**调度域隔离**，子进程绑 A55 `CPU 0..3`，父进程 RT worker 绑 A76 `CPU 4..5` + `SCHED_FIFO 50`，实测 `CPU_Pct` 均值仅 `26.4%`；（3）**运行时隔离**，父进程 RT 与子进程多模态均通过 RPATH 隔离加载新库，系统 `/lib/librknnrt.so`（v1.5.0）全程只读未动。

**Q2：事件触发时把 1080P 关键帧发给多模态进程，为什么用 `SCM_RIGHTS` + `FrameLeasePool` 而不是共享内存 `memcpy`？**  
A：在 M11 A4 的公平对照中，整帧 1080P NV12（`4,177,920 B`）做 `shm_memcpy` 仅拷贝阶段就要 `3.083 ms`（`1.355 GB/s`），所有权传递总耗时 `3.119 ms`；而 M12 网关通过 `AF_UNIX SCM_RIGHTS` 仅传 `dma_fd` 与 128 B POD，`Event_Dispatch` 实测 `p50 = 38 µs`、`p99 = 117 µs`（[c6_trace_summary.log](../../outputs/m12/c6_trace_summary.log)），且 `FrameLeasePool` 以引用计数保证消费端未 ACK 前底层 DMA-BUF 不会被解码器复用覆盖，池满直接非阻塞丢弃，避免反压 RT 线程。

**Q3：为什么消费端要在拿到 `dma_fd` 后先做 ROI 裁剪再发 ACK，而不是整帧转 BGR？**  
A：既遵守了“严禁整帧 NV12→BGR”的架构红线，又把 DMA-BUF 租约持有时间从多模态全链路（`p50 = 3,988.82 ms`）压缩到亚毫秒级 ROI 裁剪阶段。实测 `24` 次事件并发到达期间 `disp_pool_drops = 0`、`disp_active_leases = 0`。

**Q4：主指标 `pipe_e2e_p50 = 41.474 ms` 由哪些部分构成？为什么 EWMA 限流反馈仍用 `infer_e2e`？**  
A：9 段打点实测显示（视频 `-bf 0` 无 B 帧）：`decode = 16.688 ms`（60 FPS 单帧周期下限 `16.67 ms`）+ `npu = 18.175 ms` + `enc_pub = 4.458 ms` + `rga = 1.887 ms` + `osd = 1.015 ms` + `post/reorder/pool_q/track_ev ≈ 0.54 ms`。`pipe_e2e` 是面向用户的端到端主指标（因此天然超过 `25 ms`）；子指标 `infer_e2e`（`p50 = 20.155 ms, p99 = 24.117 ms, infer_miss25 = 0.568%`）剔除了固定单帧解码周期与编码发送开销，专用于与 `ev_qos_bench` 对齐及驱动 EWMA 限流器，避免误触发限流。

**Q5：为什么 `loitering` 误报率为 `0%`，而 `intrusion` 出现 `4` 次 FP 和 `2` 次 FN？**  
A：检查 [c4_events.jsonl](../../outputs/m12/c4_events.jsonl) 可见：`intrusion` 的 FP 主要来自目标刚跨入 Zone A 边界时，ByteTracker 因框尺寸抖动或低置信度帧短暂发生 **ID 切换**（如 `event_id=2` `track_id=2 @ frame=255` 与 `event_id=3` `track_id=3 @ frame=275` 是同一辆车），绕过了按 `(track_id, rule_id)` 的去抖。后续工程改进可增加“同规则空间 IoU/中心距离短窗去抖”和基于外观嵌入的 ReID，同时调优 `track_buffer`。

**Q6：CLIP `hyb_norm` 在 24 条事件纯库上 Top-5 为 `87.5–91.7%`，为什么混入 500 张 COCO 干扰图后掉到了 `50.00%`？**  
A：纯 24 条事件库规模过小，类别分布稀疏，会大幅高估真实检索指标。混入 500 张与 GT 互斥的真实 COCO `val2017` 干扰图（库总量 `524`）后，`i8dot` Top-1 降至 `2/24 (8.33%)`、Top-5 降至 **`12/24 (50.00%)`**（`fp32` 为 `13/24 = 54.17%`，说明 INT8 量化本身仅差 1 条；`search_p50/p99 = 327.24 / 349.12 µs`）。主因是 24 条查询均为泛化短语（如 `"a car driving on the road"`），COCO 库中存在大量语义等价的高分辨率真图，同时 `hyb_norm` 在 M11 A2 1k 库上较 `fp16` 损失约 `9.5 pp` `R@1`。

**Q7：如果把事件存储从 24 条扩展到 20 万条，你的 HTTP `/search` 接口延迟会怎样？**  
A：依据 M11 B3 的实测数据（`DMC 1848 MHz`, `D=512`, `NeonDotProdI8`），20 万条 INT8 向量索引占 `98.42 MB`，4 核 A76 并行扫库 `p50 = 4.31 ms`、`p99 = 4.35 ms`（有效带宽 `23.92 GB/s`），叠加 `clip_text_fp16` 编码 `18.12 ms`，端到端文搜图仍控制在 **~22.5 ms** 内，无需引入重型外部向量数据库。

**Q8：你的系统如何证明“没有在 RK3588 上瞎猜瓶颈，而是定位到了真实硬件瓶颈”？**  
A：通过三层证据闭环：（1）M11 B4 全量解析 `94,402` 行 ftrace（覆盖全部 `25/25` 个 `miss25` 帧；Perfetto JSON 截断至 `40,000 / 94,366`），表明超时帧相对 `solo_rt_2core`（`16.640 ms`）的**超额 NPU 等待 `p50/p90 = 9.261 / 14.009 ms`**，CPU `RUNNABLE` 仅 **`0.319 / 0.393 ms`**；（2）M11 A5 + B3-1 100 Hz `dmc/load` 交叉验证证明 `1848 MHz` 下 4×A76 可达 `24.3–25.1 GB/s`（`82–85%`），而 LLM decode 仅 `15.84 GB/s`（`53.57%`），瓶颈在 NPU 侧访存通路而非 DRAM；（3）M12 `ev_probe`（20 ms 采样）直接记录 `NPU_C0/C1` 均值 `52–53%`、`NPU_C2` 均值 `15.2%`、`DMC_Load` 均值 `30.1%`。

**Q9：系统在 `SIGINT` 下如何保证 0 残留和资源干净释放？**  
A：主进程通过 `pthread_sigmask` 屏蔽 `SIGINT/SIGTERM` 并在主线程统一用 `sigtimedwait` 接收：依次停止 `ingest` → `pool.stop()` → 等待 `output` → 等待最多 5s 让多模态子进程 flush 队列 → 设置共享 `telemetry->stop` → `dispatcher.stop()`（`shutdown(SHUT_RDWR)` 唤醒子进程并 join 双线程 + `release_all()`）→ `waitpid` 回收子进程（3s 超时发 `SIGTERM`）→ 停止 `ev_probe` → 转储 JSONL 并 `unlink` `/dev/shm/ev_gateway_trace` → 作用域外打印 `gateway_fds`。

**Q10：如果给你一周继续迭代，你会优先解决哪三个问题？**  
A：（1）在 x86_64 Linux 环境下用 `rkllm-toolkit==1.2.1` 重新导出 `num_npu_core=1` 的 Qwen2.5-1.5B（解封 M11 B1）；（2）验证匹配 `librkllmrt v1.2.1` 的原生 VLM（如 Qwen2-VL-2B）替换纯文本 0.5B LLM（当前 10 条抽样无新增视觉信息，已默认关闭为可选模块）；（3）在 `EventEngine` 中增加空间距离/IoU 短窗跨 ID 去抖，解决 4 个 `intrusion` 误报中的 ID 切换重复触发问题（4 个 `after` 残留 FD 已通过 `ss`/`strace` 确认为 glibc/厂商 SDK 进程级单例）。
