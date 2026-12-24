# M11 复测与技术收尾笔记（Part A + Part B）

> 配套数据主表：[BENCHMARK_M11_M12.md](./BENCHMARK_M11_M12.md) ｜ 原始日志目录：`../../outputs/m11/`

## 1. 本阶段核心变化与结论校正

| 事项 | 原结论（M7–M10） | M11 复测 / 收尾后的准确结论 | 关键证据 |
| :--- | :--- | :--- | :--- |
| **A1 / R2**：6-out 精度 | 31 图 `count_mismatch=0` | COCO 500 上 `mAP@0.5:0.95` 均为 `37.3450%`；`150,000` 个框 `max_score_diff=0`、`max_bbox_diff=1.831e-4 px`；与 M6 `37.498%` 差 `-0.153 pp` 源于 toolkit/runtime `1.5.0 -> 2.3.2` 产物差异；`post_p50 -43%` 为 6-out + 零拷贝 + NEON 组合收益 | [r2_a1_bbox_diff.log](../../outputs/m11/r2_a1_bbox_diff.log), [r2_m6_provenance.log](../../outputs/m11/r2_m6_provenance.log) |
| **A2**：CLIP 检索 | 15 query 上 `hyb_norm +6.67 pp` | 扩至 COCO `val2017` 1k 后，`hyb_norm` 较 `i8` 仅 `+0.60..+0.70 pp`（95% CI 重叠）；散点 `hybrid` 显著劣化（`cos_min=0.2439`, `-3.80 pp`）；`i8dot` 附加损失 `<=0.50 pp` | [a2_clip_1k_bootstrap.log](../../outputs/m11/a2_clip_1k_bootstrap.log) |
| **A3**：QoS 调度 | 单次测得 `policy_c_adaptive` 降 `miss25` 到 `18.99%` | 5 次重复 + Holm 校正：`policy_b`（分区）将 `miss25` 从 `89.52%` 降至 `29.49%`（`p_holm=3.5e-5`）；`policy_c_adaptive`（`31.43%`）无显著改善（`p_holm=1.0`），反降 LLM 吞吐 `-0.30 tok/s`（`p_holm=1.6e-4`） | [a3_qos_stats.log](../../outputs/m11/a3_qos_stats.log) |
| **A4 / R1**：DMA-BUF IPC | 相对 `tmpfs_jpeg` `109.79x` | **`109.79x` 作废**。统一以 `shm_memcpy`（`3.119 ms`，因 MPP `system-uncached` 缓冲 CPU 读仅 `1.355 GB/s`）为基线：所有权传递 `26.5x–324.1x`（冷 miss `0.062 ms`），CPU 全 Y 读 `1.27x–1.34x` | [r1_ipc_ownership.log](../../outputs/m11/r1_ipc_ownership.log), [r1_ipc_full_read.log](../../outputs/m11/r1_ipc_full_read.log), [r1_mpp_cache_probe.log](../../outputs/m11/r1_mpp_cache_probe.log) |
| **A5 / R3**：LLM 带宽 | `528 MHz` 利用率 `92.32%`，`1848 MHz` `19.6–20.2 GB/s` 带宽硬墙 | 100 Hz `dmc/load` 实测：`528 MHz` `72.53%`、`1848 MHz` **`53.57%`（`15.84 GB/s`）**；差值 `0.421 GB/tok` 对应前缀 `FP16 token_embd`（`466.75 MB`）等未全量流式读取部分 | [a5_llm_dmc_bw.log](../../outputs/m11/a5_llm_dmc_bw.log), [r3_rkllm_inspect.log](../../outputs/m11/r3_rkllm_inspect.log) |
| **B1**：LLM 单 NPU 核 | — | **`BLOCKED`**（当前 Mac `arm64` / 板端 `aarch64` 均无 `x86_64 Linux` 或 Docker；`librkllmrt v1.2.1` 无运行时 `core_mask` API）；已就绪 `export_rkllm_1core.py` 与 `policy_d_*` 代码钩子 | [b1_env_probe.log](../../outputs/m11/b1_env_probe.log) |
| **B2**：OpenCL DMA-BUF | 旧版 `map+copy` 全面慢于 `neon_roi` | 原生 `cl_arm_import_memory_dma_buf` + `vload16`/`tile4`（锁 GPU `1000 MHz`）：`N=30` 达 `1.361–1.394 ms`（`cos=1.0000, iou=1.0000`）；**B2-1** 缓存 key 改为 `(st_dev, st_ino)` 有界 LRU + `release_dmabuf()` 并通过真机 fd 复用单测；**B2-2** 冷导入 `p50/p99 = 0.2383 / 0.3077 ms` | [b2_seg_dmabuf_locked.log](../../outputs/m11/b2_seg_dmabuf_locked.log), [b2_seg_dmabuf_recheck.log](../../outputs/m11/b2_seg_dmabuf_recheck.log) |
| **B3**：多线程向量检索 | 单核 `14.39 GB/s`（`M=50k`） | 4 核 A76 常驻线程池（热路径零分配）：`M=200k` `eff_bw=24.80–25.27 GB/s`；**B3-1** 100 Hz `dmc/load` 实测 `24.31–25.11 GB/s`（`82.2–84.9%`），与 A5 LLM decode（`15.84 GB/s`, `53.6%`）对照证明 DRAM 非 LLM 瓶颈，瓶颈在 NPU 侧访存通路 | [b3_vector_mt.log](../../outputs/m11/b3_vector_mt.log), [b3_vector_dmc_cross.log](../../outputs/m11/b3_vector_dmc_cross.log) |
| **B4**：内核调度 Trace 对齐 | 仅用户态 `FlightRecorder` | Perfetto JSON 截断至 `40,000 / 94,366` 内核事件；**B4-1** 全量解析 `94,402` 行覆盖全部 `25/25` `miss25` 帧：超额 NPU 等待 `p50/p90 = 9.261 / 14.009 ms`（`max 15.697 ms`），`RUNNABLE` `p50/p90 = 0.319 / 0.393 ms`（已修正“93.1% 来自队列阻塞”表述） | [b4_miss_distribution.log](../../outputs/m11/b4_miss_distribution.log), [b4_nonroot_fallback.log](../../outputs/m11/b4_nonroot_fallback.log) |
| **B5**：CI | 无 | 新增 `.github/workflows/ci.yml`（x86_64 Release/ASan/TSan + aarch64 交叉编译）；板端 Linux 等价命令 `16/16` 通过（`3.90 s`） | [b5_ci_linux_check.log](../../outputs/m11/b5_ci_linux_check.log) |

## 2. 技术取舍与排障记录

1. **为什么 `opencl_dmabuf` 首次验证 `cos=0.9436, iou=0.0000`？**  
   测试合成帧触发 `dets=0`，`RknnSegmenter::infer_dma_input()` 为省开销提前返回，导致 CPU 侧 `proto_f32` 保持全零，`scalar` 参考值为全 `0.5`，而 `opencl_dmabuf` 直接从 `fd=21` 读取真实 NPU `proto` 张量。修复方式是在 `RknnSegmenter` 暴露 `unpack_proto_now()` 仅由微基准在对比前显式调用，不增加生产路径开销。
2. **为什么 B2 必须在 `fb000000.gpu` 锁频下重测？**  
   未锁频时 Mali-G610 在 `N=15 -> 30` 间触发 DVFS 升频，导致 `N=30`（`1.307 ms`）反快于 `N=15`（`1.737 ms`）。锁频 `1000 MHz` 后结果完全单调（`0.452 / 0.633 / 0.930 / 1.361 ms`），据此校准 `select_mask_backend()` 的切换阈值 `N <= 5`（ROI）。
3. **为什么 `VectorSearchPool` 热路径零分配且 TSan 干净？**  
   预分配 `q_fp32`/`q_fp16`/`q_i8` 和按分片独立的 `shard_hits[t]`，通过 `mutex + condvar + epoch` 发布只读任务描述符；工作线程仅读共享 `const VectorIndex` 与自己的 `shard_hits[t]`，全部完成后由主线程单线归并。
4. **`trace-cmd 2.9.1` 紧凑格式解析坑点**：  
   Debian 11 自带的 `trace-cmd 2.9.1` 输出 `ev-npu:10666 [49] D ==> swapper/6:0 [120]` 而非新版 `prev_comm=...`。`tools/to_perfetto.py` 已同时兼容两种格式。

## 3. 面试问答（基于 M11 实测数据）

1. **为什么说 M10 的 token 级限流“推翻了”？这在面试里怎么讲更好？**  
   单次试验容易受 prefill 相位和噪声影响（`policy_b` 在 60 s 内跑 6 次 prefill，`policy_c_*` 跑 5 次）。扩至 5 次交错重复并做 Holm 校正后，`policy_c_adaptive`（`31.43±3.83%`）与 `policy_b`（`29.49±5.59%`）无显著差异（`p_holm=1.0`），还降了 LLM 吞吐 `-0.30 tok/s`。再用 B4 全量 ftrace 解析（`25/25` `miss25` 帧）看到超额 NPU 等待 `p50/p90 = 9.261 / 14.009 ms`，而 CPU `RUNNABLE` 仅 `0.319 / 0.393 ms`，直接证明超额延迟来自 NPU 侧等待而非 CPU 抢占。
2. **零拷贝 `SCM_RIGHTS` 传帧到底能快多少？什么场景快 `300x`，什么场景只快 `1.3x`？**  
   取决于消费端是谁。下游是 RGA/NPU 硬件消费者时只需传递所有权：缓存映射 `0.010 ms`（相对 `shm_memcpy` `3.119 ms` 快 `324x`，冷 miss `0.062 ms`），逐帧映射 `0.118 ms`（快 `26.5x`）。但如果下游是 CPU 顺序读完整 1080P Y 平面，`zerocopy` 读 MPP `system-uncached` DMA-BUF 本身要 `~3.0 ms`，相对 `shm_memcpy`（`4.122 ms`）只快 **`1.27x–1.34x`**。
3. **为什么 `shm_memcpy` 拷 4.18 MB 只有 `1.355 GB/s`？是 `DMA_BUF_SYNC` 慢吗？**  
   分段计时显示 `sync_start` 和 `sync_end` 各仅 `0.001 ms`，几乎全耗时在 `memcpy`（`3.083 ms`）。通过 `mpp_decoder.cpp:62`、`smaps` `VmFlags: ... io de dd` 和 `dma_buf/bufinfo`（`exp_name=system-uncached`）三级证据确认 MPP 输出是 uncached DMA-BUF，CPU 顺序读非缓存内存受总线事务吞吐限制。
4. **怎么证明 `.rkllm` 文件 size 估算的 `19.95 GB/s` 虚高？**  
   用 `DecodeWindowHook` 限定纯 decode 窗口，100 Hz 采 `dmc/load`（约 `92%` 新鲜跳变）得出 `1848 MHz` 实测 DRAM 流量 `15.84 GB/s`（`53.57%` 利用率，而非 `67%`），`528 MHz` 为 `72.53%`（而非 `92.32%`）。二进制扫描显示 `RKRK` NPU 权重段仅 `1.565 GB`（前置 `479.66 MB` 与理论 FP16 词表 `466.75 MB` 高度吻合，0.5B 交叉验证同样吻合），`lm_head` 单独在 NPU 段内，加 KV cache `~11.5 MB/tok` 为 `1.577 GB/tok`，与实测 `1.624 GB/tok` 之间余 **`0.047 GB/tok` 未归因残差**（可能来自激活读写或其他 master 流量，未直接测量）。
5. **Mali-G610 之前跑掩码合成不如 CPU NEON，怎么做到反超 `neon_roi` `2.7x` 的？**  
   旧版瓶颈在 CPU `proto_unpack` + `CL_MEM_ALLOC_HOST_PTR` 的 `map/memcpy`（`N=30` 光 dispatch 就 `3.33 ms`）。改用 `cl_arm_import_memory_dma_buf` 直接导入 RKNN `proto` fd 与输出 DMA-BUF，再配 `vload16` 与 `4` 对象复用 `proto` 的 OpenCL kernel（`mask_gemm_sigmoid_i8_nc1_tile4`），`N=30` 降到 `1.361 ms`（compute `0.578 ms` + dispatch `0.781 ms`），`cos=1.0000, iou=1.0000`，同时把 `proto_unpack` 整段归零。
6. **单核 `VectorIndex` 只有 `15 GB/s`，为什么 4 核能到 `25.27 GB/s`？**  
   单核 A76 无法填满双通道 LPDDR4X 的并发在途请求（MLP）。用常驻 `VectorSearchPool` 把 200k 向量切分给 4 个 A76 核并发扫库（预分配缓冲，热路径零分配），2 核即达 `23.4 GB/s`，4 核达 `25.27 GB/s`（100 Hz `dmc/load` 实测 `24.31–25.11 GB/s`，占 DMC 负载 `82.2–84.9%`，与 `eff_bw_gbs` 偏差 `<2%`），20 万条 512 维 INT8 向量扫描仅 `4.31–4.33 ms`。同频对照 A5（LLM decode 实测仅 `15.84 GB/s`, `53.6%`），证明全局 DRAM 并非 LLM decode 瓶颈，瓶颈在 NPU 侧访存通路。
7. **如何证明实时帧超时是 NPU 排队而不是 CPU 抢占？**  
   把 `FlightRecorder` 关键 span（`E2E_Frame`、`NPU_Run`、`LLM_Decode_Step`、`LLM_Pace_Sleep`）镜像写入 `/sys/kernel/tracing/trace_marker`，与 `trace-cmd record -C mono -e sched:sched_switch -e sched:sched_wakeup` 同源时钟抓包对齐。由于 Perfetto JSON 只合并了 `40,000 / 94,366` 条内核事件，统计改由脚本全量解析 `94,402` 行原始 ftrace，覆盖全部 `25/25` 个 `miss25` 帧：相对 `solo_rt_2core` 基线（`16.640 ms`），**超额 NPU 等待 `p50/p90 = 9.261 / 14.009 ms`（`frame_701` 为 `15.697 ms`），而 `RUNNABLE` 等待仅 `p50/p90 = 0.319 / 0.393 ms`**（注：`D` 态总计 `25.621 ms p50` 含正常 NPU 推理时间，不能笼统写成 `93.1%` 全是队列阻塞）。
8. **CLIP 量化评估为什么从小样本 15 query 扩到 COCO 1k 后结论完全反转？**  
   15 条 query 时 1 条命中波动就是 `±6.67 pp`，根本无法区分 `hyb_norm` 与 `i8`。扩到 1,000 对独立图文并用 10,000 次 bootstrap 算 95% CI 后，才能区分真实差异（散点 `hybrid` 掉 `3.8 pp`）与噪声（`hyb_norm` vs `i8` 重叠）。
9. **在 `librkllmrt v1.2.1` 上为什么 B1 只能标 `BLOCKED` 而不是硬切 CPU 掩码？**  
   检查 `RKLLMExtendParam` 确认运行时只有 `enabled_cpus_num/mask` 与 `base_domain_id`，没有 NPU `core_mask`。多核/单核切分是在 `rkllm-toolkit` 编译期由 `num_npu_core` 固化进 `.rkllm` 的；当前 Mac（arm64）和板端（aarch64）都没有 x86_64 Linux 或 Docker，无法运行官方 x86_64 toolkit wheel，只能如实标 `BLOCKED` 并备好转换脚本与 `policy_d_*` 代码钩子。
10. **非 root 用户运行监控探针 `ev_probe` 读不到 `/sys/kernel/debug/rknpu/load` 怎么办？**  
    `SoCProbe` 启动时打开失败会打印一次带 `errno` 的 `WARN`，将 `npu_load_valid=false`、`npu_core*_pct=-1` 并跳过向 `FlightRecorder` 写 `NPU_C*_Pct`（避免写入伪造的 `0%`），其余 DMC/CPU/温度/内存采样正常维持在 `0.60%` 单核 CPU 开销并退出 `0`。
