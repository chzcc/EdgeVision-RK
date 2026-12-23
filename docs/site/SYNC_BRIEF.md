# 学习网站同步简报（SYNC_BRIEF）— M7–M10 单板端侧部署深化结项（M0–M10 全项目，2026-12-23）

> **交接对象**：Antigravity Site Session（`Hydrogen`，负责 `docs/site/index.html`、`app.js`、`styles.css`）  
> **发布来源**：Antigravity Main Session（`Neon High`）  
> **发布日期**：2026-12-23  
> **代码分支 / 基线**：`feat/single-board-edgeinfer`（`HEAD: 71aa7e6`；单板 LubanCat 4 / RK3588S，`Linux 5.10.160 #16 SMP aarch64`，`RKNPU driver v0.9.8`；隔离运行时 `librknnrt.so v2.3.2` + `librkllmrt.so v1.2.1`，系统 `/lib/librknnrt.so v1.5.0` 未改动；Release CTest `16/16` 全通过）  
> **权威数据源**：[M7_M10_SITE_DATA.json](./M7_M10_SITE_DATA.json) · [BENCHMARK_M7_M10.md](../BENCHMARK_M7_M10.md) · [ROADMAP_SINGLE_BOARD.md](../ROADMAP_SINGLE_BOARD.md)  
> **M0–M6 历史简报**：如需查阅 M6 详尽素材（COCO 500 图基线、16 组量化扫描、DMC/NPU 双扫频及 10 道面试追问），可执行 `git show cc3b8df:docs/site/SYNC_BRIEF.md` 或查看 [QUANTIZATION_NOTES.md](../QUANTIZATION_NOTES.md) 与 [BENCHMARK_TEMPLATE.md](../BENCHMARK_TEMPLATE.md)。

---

## 1. 全项目状态总表（M0–M10，11/11 已完成）

| 里程碑 | 状态 | Commit | 核心主题 | 关键实测成果 |
| :--- | :---: | :---: | :--- | :--- |
| **M0** | ✅ | `3dd0e9e` | 环境验证与工程骨架 | 1N + IMX415 出图 + 千兆直连 + CMake/Logger/ScopedTimer |
| **M1** | ✅ | `3dd0e9e` | V4L2 采集与并发队列 | `BoundedQueue<T>` + `V4l2Camera` RAII（`VIDIOC_EXPBUF`）+ `eth0` 静态直连 |
| **M2** | ✅ | `3dd0e9e` | RGA 预处理 + 单核 RKNN | RGA DMA-BUF `2.79 ms`（对比 CPU `12.27 ms`）+ INT8 单核 `20.4 FPS` |
| **M3** | ✅ | `11899dd` | 1N 实时流 + 3 核 NPU + MPP | `rknn_dup_context` 三核 NPU 池 + MPP 硬件编解码 + RTSP/NV12 OSD |
| **M4** | ✅ | `11899dd` | 多路边缘分析网关 | 1 路真机流 + 3 路模拟流共 4 路并发 `~60 FPS` + ByteTrack + MQTT 3.1.1 |
| **M5** | ✅ | `20cc4ca` | 系统调优、12h 压测与驱动笔记 | `perf`/A76/`SCHED_FIFO` 调优 + 12h 259 万帧拷机 + [IMX415_DRIVER_NOTES.md](../IMX415_DRIVER_NOTES.md) |
| **M6** | ✅ | `cc3b8df` | INT8 量化精度回收与带宽画像 | COCO 500 图 `mAP`（INT8 `37.498%`, `-0.5625 pp`）+ 16 组配置帕累托 + DMC/NPU 双扫频 + [QUANTIZATION_NOTES.md](../QUANTIZATION_NOTES.md) |
| **M7** | ✅ | `810aceb` | 原生 `NC1HWC2` 零拷贝 + NEON + `YOLOv8n-seg` 三后端 | 1-Core INT8 `45.467 FPS`；3-Core Pool `152.482 FPS`（CPU `-33.0 pp`）；1080P 300 帧回放 `135.354 FPS`；`N=30` ROI NEON `3.5588 ms` |
| **M8** | ✅ | `099cfbb` | ONNX 图手术 + `CLIP-ViT-B/32` 混合量化 + DotProd 检索 | 6 输出纯 NPU + NEON 3-Core 达 `158.227 FPS`（CPU `60.300%`）；CLIP `hyb_norm` 28 层恢复 `R@1_i8dot=93.3333%`；`M=50,000` 检索 `1793.12 µs` |
| **M9** | ✅ | `b22d22e` | `SCM_RIGHTS` `dma-buf` 零拷贝 IPC + RKLLM Roofline | 1080P NV12 跨进程 `rtt_p50=0.393 ms`（快 `109.790x`）；`Qwen2.5-1.5B` 测出 LPDDR4X 带宽墙 `19.60–20.20 GB/s` |
| **M10** | ✅ | `71aa7e6` | Perfetto 全栈飞行记录仪 + 异构 QoS 调度 | 无锁 `FlightRecorder` ASan/TSan 0 竞态；`ev_probe` 50 Hz 独立 `0.7332%`；`policy_c_adaptive` 将 `miss25_pct` 从 `89.318%` 降至 `18.993%`（`4.7x`） |

---

## 2. M7–M10 四大板块核心素材

> 下述所有图表数据已结构化写入 [M7_M10_SITE_DATA.json](./M7_M10_SITE_DATA.json)，原始日志引用路径均位于仓库外板端产物目录 `outputs/m7..m10/`（不在 Git 仓库内）。

### 板块 M7 · 原生 `NC1HWC2` 输出零拷贝、NEON 后处理与 `YOLOv8n-seg` 三后端掩码

- **核心对比指标**：
  - **31 图零重叠校验**（`coco_eval`，`outputs/m7/parity_31_i8.json` / `parity_31_fp16.json`）：`yolov8n_i8.rknn`（161 框）与 `yolov8n_fp16.rknn --raw-fp16`（168 框）对比基线 `count_mismatch=0`、`min_iou=0.999998`、`max_score_diff=0.0`。
  - **Table A 单核 DET**（`bus.jpg`, `dets=5`, `outputs/m7/table_a_det.log`）：INT8 `outputs_get_default` 为 `39.420 FPS`（`out_p50=3.131 ms`, `post_p50=2.213 ms`, `cpu=36.687%`）；`zerocopy_nc1hwc2_scalar` 退化至 `25.503 FPS`（`post_p50=16.717 ms`）；`zerocopy_nc1hwc2_neon` 提速至 **`45.467 FPS`**（`out_p50=0.249 ms`, `post_p50=1.415 ms`, `total_p50=21.130 ms`, `cpu=25.675%`）。
  - **Table A 3-Core NPU Pool**（`outputs/m7/table_a_pool.log`）：INT8 从 `132.506 FPS`（`cpu=99.954%`）提升至 **`152.482 FPS`**（`+15.1%`, `frame_p50=19.241 ms`, `cpu=66.939%`, `-33.0 pp`）；FP16 从 `26.997 FPS` 提升至 `29.351 FPS`（`+8.7%`）。
  - **Table B `YOLOv8n-seg` 三后端掩码**（`outputs/m7/table_b_seg.log`）：INT8 `N=30` 时，`scalar full` 为 `57.7904 ms`，`neon full` 降至 `6.8327 ms`（`8.46x`），`opencl half4` 纯计算 `compute_p50=4.3973 ms` 但 `dispatch_p50=3.3004 ms` 致 `total_p50=7.7233 ms`（`cos=1.0000`, `iou=0.9994`），`neon roi` 达 **`3.5588 ms`**。
  - **Table C 1080P 300 帧 H.264 全链路回放**（`outputs/m7/table_c_replay.log`）：3 核池从 `119.879 FPS`（`e2e_p50=24.960 ms`, `cpu=99.274%`）升至 **`135.354 FPS`**（`+12.9%`, `e2e_p50=21.600 ms`, `e2e_p99=26.621 ms`, `cpu=72.244%`, `-27.0 pp`）。
- **`M7_M10_SITE_DATA.json` 图表字段路径**：
  - `m7.parity_31_coco` · `m7.table_a_det_1core` · `m7.table_a_pool_3core` · `m7.table_b_seg_int8` · `m7.table_b_seg_fp16` · `m7.table_c_replay` · `m7.sanitizers`
- **实机排障案例**：
  1. **INT8 `score_sum` 误放行 + 标量跨步读反转慢**：`ReduceSum` 量化底噪累加使 `8036/8400`（`95.7%`）网格通过预筛（FP16 仅 `51/8400`），标量逐通道跨步读 `NC1HWC2` 把 `post_p50` 拖到 `16.717 ms`；改为 NEON `vld1q_s8` 按 `c2=16` 连续块 + `vmaxvq_s8` 后压至 `1.415 ms`。
  2. **OpenCL `dispatch` 拷贝拐点与 TSan `libmali` 误报**：Mali-G610 `N=30` kernel 仅 `4.3973 ms`，但未接入 `cl_arm_import_memory_dma_buf` 前的 host `map/memcpy` 占 `3.3004 ms`；TSan 下 `test_mask_kernels` 断言全通过，仅闭源未插桩 `libmali.so.1` 退出时报 `thread leak`。
  3. **DMA Cache 一致性**：读取零拷贝输出前必须调用 `rknn_mem_sync(..., RKNN_MEMORY_SYNC_FROM_DEVICE)`（实测 INT8 `0.416 ms` / FP16 `1.051 ms`），ASan/LSan 跑完 `det` 30 轮 + `seg` 20 轮确认 0 泄漏。
- **源码锚点**：[tensor_view.hpp](../../src/inference/tensor_view.hpp) · [rknn_detector.cpp](../../src/inference/rknn_detector.cpp) · [rknn_segmenter.cpp](../../src/inference/rknn_segmenter.cpp) · [neon_postprocess.cpp](../../src/kernels/neon_postprocess.cpp) · [mask_gemm.cpp](../../src/kernels/mask_gemm.cpp) · [opencl_mask_gemm.cpp](../../src/kernels/opencl_mask_gemm.cpp) · [replay_bench_main.cpp](../../src/pipeline/replay_bench_main.cpp) · [test_neon_postprocess.cpp](../../tests/test_neon_postprocess.cpp) · [test_mask_kernels.cpp](../../tests/test_mask_kernels.cpp) · [check_m7_parity.py](../../scripts/check_m7_parity.py)
- **模型清单与专题笔记**：[m7_models_manifest.json](../../models/m7_models_manifest.json) · [M7_OPERATOR_AND_ZEROCOPY_NOTES.md](../M7_OPERATOR_AND_ZEROCOPY_NOTES.md)

### 板块 M8 · YOLOv8n 图手术、CLIP-ViT-B/32 混合量化与 DotProd 向量检索

- **核心对比指标**：
  - **YOLOv8n 四代图手术演进**（`outputs/m8/m8_part_a_surgery.log`, `m8_part_a_6out.log`）：
    - `yolov8n_i8`（9 输出）：1-Core `44.909 FPS` / 3-Core `153.014 FPS`（`cpu=66.718%`）
    - `yolov8n_maxhead_i8`（`ReduceMax`）：`after_sum` 降至 `40`，`post_p50` 降至 `0.182 ms`，但 NPU 回退 CPU 使 1-Core 跌至 `31.962 FPS`、3-Core 跌至 `96.310 FPS`（`cpu=152.670%`）
    - `yolov8n_maxhead_hybrid_i8`（仅内部 3 个 `cv3.{0,1,2}.1/conv` 固定 FP16，9 输出保持 INT8）：1-Core `out_p50=0.099 ms`、`31.684 FPS`，3-Core `98.014 FPS`，避免 M6 输出转 FP16 导致的 `~10 ms` 惩罚
    - `yolov8n_6out_i8`（裁剪 3 个 `score_sum` 分支 + NEON `scan_i8_nc1hwc2_c2_16_neon` 归约）：1-Core 达 `45.549 FPS`（`post_p50=1.059 ms`, `cpu=25.393%`），3-Core 达 **`158.227 FPS`**（`frame_p50=18.595 ms`, `frame_p99=22.522 ms`, `cpu=60.300%`）
  - **CLIP-ViT-B/32 量化与 `hyb_norm`**（`imgs=31, queries=15`, `clip_text_fp16 run_p50=19.209–19.499 ms`, `outputs/m8/vit_ab.log`, `vit_ab_norm.log`, `clip_sensitivity.json`）：
    - `fp16`（`187.5 MB`）：`run_p50=164.8181–165.2335 ms`，`R@1_i8dot=100.0000%`
    - `int8`（`102.9 MB`）：`run_p50=89.9555–90.1602 ms`，`cos_mean=0.8179`，`R@1_i8dot` 跌至 `86.6667%`（Simulator `image_embeds entire_cos=0.56074`）
    - `hybrid`（散点固定 26 层，`105.8 MB`）：`run_p50=95.1181 ms`，`cos_mean` 反跌至 `0.7733`（`cos_min=0.5917`），`R@1_i8dot=93.3333%`
    - `hyb_norm`（结构化固定 28 层全部分布归一化与末层投影，`103.4 MB`）：`run_p50=92.8983 ms`（较 FP16 提速 `1.77x`），`cos_mean=0.8195`，`R@1_i8dot` 恢复至 **`93.3333%`**（`R@5_i8dot=100.0000%`）
  - **ARMv8.2 `vdotq_s32` 向量检索 Roofline**（`D=512, K=5, queries=50`, `outputs/m8/vector_index_bench.log`）：
    - `M=1,000`（Cache 驻留区）：`neon_fp32=100.04 µs`（`20.47 GB/s`），`neon_dotprod_i8=36.75 µs`（`0.492 MiB`, `top1=100.00%`, `top5=98.00%`）
    - `M=50,000`（DDR Roofline 区）：`scalar_fp32=22955.60 µs`（`97.66 MiB`），`neon_fp32=6840.28 µs`（`14.97 GB/s`），`neon_fp16=4573.21 µs`（`48.83 MiB`, `11.20 GB/s`），`neon_dotprod_i8=1793.12 µs`（`24.60 MiB`, `14.39 GB/s`, 相对 `neon_fp32` 快 **`3.81x`**、相对标量快 **`12.80x`**, `top1=96.00%`, `top5=96.40%`）
- **`M7_M10_SITE_DATA.json` 图表字段路径**：
  - `m8.yolov8n_surgery_1core` · `m8.yolov8n_surgery_3core` · `m8.clip_text_fp16` · `m8.clip_vit_ab` · `m8.clip_sensitivity_top` · `m8.vector_index_roofline` · `m8.sanitizers`
- **实机排障案例**：
  1. **`ReduceMax(axis=1)` 触发 NPU→CPU 回退**：单算子消除了 `after_sum` 误放行，但 80 通道规约回退 CPU 拖垮吞吐，改为裁剪分支并由 NEON 直接在 `NC1HWC2` 上做 `5 × vld1q_s8` 归约彻底解决。
  2. **ViT 散点混合量化制造 `INT8↔FP16` 边界**：`hybrid` 按单层排名前 26 位散点固定，引入频繁定标截断使 `cos_mean` 跌至 `0.7733`；改为系统固定全部 24 个 `LayerNorm` + 首尾归一化与投影层（28 层）后耗时与余弦双双改善。
- **源码锚点**：[onnx_surgery_yolov8.py](../../scripts/onnx_surgery_yolov8.py) · [export_clip_rknn.py](../../scripts/export_clip_rknn.py) · [prepare_clip_queries.py](../../scripts/prepare_clip_queries.py) · [neon_postprocess.cpp](../../src/kernels/neon_postprocess.cpp) · [vector_index.cpp](../../src/kernels/vector_index.cpp) · [rknn_clip.cpp](../../src/inference/rknn_clip.cpp) · [clip_bench_main.cpp](../../src/inference/clip_bench_main.cpp) · [test_vector_index.cpp](../../tests/test_vector_index.cpp)
- **模型清单与专题笔记**：[m8_models_manifest.json](../../models/m8_models_manifest.json) · [M8_GRAPH_SURGERY_AND_VIT_NOTES.md](../M8_GRAPH_SURGERY_AND_VIT_NOTES.md)

### 板块 M9 · 跨进程 `SCM_RIGHTS` `dma-buf` 零拷贝 IPC 与 RKLLM Roofline 带宽墙

- **核心对比指标**：
  - **1080P NV12 跨进程零拷贝 IPC**（100 帧 `coco_real_1080p.h264`, `1920×1080`, `ver_stride=1088`, `dma_bytes=4,177,920 B`, `outputs/m9/ipc_dmabuf_bench.log`）：`zerocopy_scm_rights` 实测 `send_p50=0.025 ms`、`rtt_p50=0.393 ms`、`rtt_p99=0.813 ms`、`copied_bytes=0`、`crc_mismatches=0`，相比 `tmpfs_jpeg (Q=90, avg=323.800 KB)` 的 `rtt_p50=43.133 ms`（`rtt_p99=57.867 ms`）提速 **`109.790x`**。
  - **3 模型 × 3 输入长度矩阵**（`DMC=1848 MHz, NPU=1000 MHz, gen_tokens=63`, `outputs/m9/llm_models_matrix.csv`）：
    - `qwen2.5-0.5b-w8a8`（`793.57 MB`）：`prefill=369.182–458.038 tok/s`，`decode=20.065–21.424 tok/s`，`eff_bw=15.923–17.002 GB/s`，`vm_hwm=1156.406 MiB`
    - `qwen2.5-0.5b-w8a8_g128`（`865.83 MB`, `+9.11%`）：`prefill=202.494–222.107 tok/s`（`-45.15%..-51.51%`），`decode=14.889–15.946 tok/s`（`-24.16%..-25.80%`），`eff_bw=12.891–13.806 GB/s`
    - `qwen2.5-1.5b-w8a8`（`2044.79 MB`）：`prefill=187.038–202.495 tok/s`，`decode=9.350–9.877 tok/s`，`eff_bw=19.119–20.196 GB/s`，`vm_hwm=2539.426 MiB`
  - **受控 `DMC × NPU` 扫频 Roofline**（`prefill=371, gen=63`, `outputs/m9/llm_roofline_sweep.csv`）：
    - `1.5B` @ `DMC=1848 MHz`：`NPU 700 → 1000 MHz` 时 `decode_tok_s` 仅由 `9.587 → 9.735`（`+1.54%`），`prefill_tok_s` 持平（`195.061 → 194.070`），实测带宽锁定在 **`19.60–20.20 GB/s`**（64-bit LPDDR4X 理论峰值 `29.57 GB/s` 的 `66.3%–68.3%`）。
    - `1.5B` @ `NPU=300 MHz, DMC=1848 MHz`：退回算力受限区间，`decode=5.825 tok/s`（`11.910 GB/s`, `40.28%` 峰值）。
    - `DMC=528 MHz`（理论峰值 `8.45 GB/s`）：`1.5B` 带宽利用率达 **`92.32%`**（`3.814 tok/s`），`0.5B` 达 **`86.72%`**（`9.232 tok/s`），速度比 `2.42x` 吻合重量比 `2.58x`。
- **`M7_M10_SITE_DATA.json` 图表字段路径**：
  - `m9.ipc_dmabuf_vs_tmpfs_jpeg` · `m9.llm_models_matrix` · `m9.llm_roofline_sweep` · `m9.sanitizers`
- **实机排障案例**：
  1. **分离逐比特 CRC32 避免淹没 `0.393 ms` IPC 延迟**：`sample_y_crc32()` 仅在前 `warmup=20` 帧开启全校验确认 `crc_mismatches=0`，正式 100 帧仅执行 `DMA_BUF_IOCTL_SYNC` 与首字/中心像素页触达；`recv_frame_fd()` 配置 `MSG_CMSG_CLOEXEC` 并即时 `close` 多余/截断 fd，ASan/TSan 1000 轮 0 泄漏。
  2. **隔离运行时保护系统库**：通过 `EV_RKLLM_ROOT` + `RPATH` 隔离 `librkllmrt.so v1.2.1`，前后核对系统 `/lib/librknnrt.so v1.5.0` SHA-256 与 `devfreq` 恢复状态。
- **源码锚点**：[dma_buf_sync.hpp](../../src/common/dma_buf_sync.hpp) · [frame_buffer.hpp](../../src/common/frame_buffer.hpp) · [dmabuf_ipc.hpp](../../src/ipc/dmabuf_ipc.hpp) · [dmabuf_ipc.cpp](../../src/ipc/dmabuf_ipc.cpp) · [dmabuf_ipc_bench_main.cpp](../../src/ipc/dmabuf_ipc_bench_main.cpp) · [rkllm_runner.hpp](../../src/inference/rkllm_runner.hpp) · [rkllm_runner.cpp](../../src/inference/rkllm_runner.cpp) · [rkllm_bench_main.cpp](../../src/inference/rkllm_bench_main.cpp) · [test_dmabuf_ipc.cpp](../../tests/test_dmabuf_ipc.cpp) · [run_m9_benchmarks.sh](../../scripts/run_m9_benchmarks.sh)
- **模型清单与专题笔记**：[m9_models_manifest.json](../../models/m9_models_manifest.json) · [M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md](../M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md)

### 板块 M10 · Perfetto 全栈飞行记录仪与单芯片异构 QoS 调度

- **核心对比指标**：
  - **`ev_probe` 采样开销拆分**（`timerfd + epoll` 零堆分配，`outputs/m10/ev_probe_overhead.log`, `qos_ablation.csv`）：
    - 单节点 `pread` 实测：`/proc/stat` **`220.1 µs`**（占原 50 Hz 开销约 91%）、`rknpu/load` `8.7 µs`、`dmc/load` `7.2 µs`、`/proc/meminfo` `4.0 µs`、`thermal_zone0/temp` `1.2 µs`、`npu/cur_freq` `1.0 µs`。
    - 分频拆分后（`rknpu/load` + `dmc/load` 保持 50 Hz，其余 4 项降为 5 Hz `slow_div=10`）：独立进程单核 CPU 从 `1.4224%` 降至 `0.6759%`（3 s）/ **`0.7332%`**（10 s, 500 样本）；共部署 `RUSAGE_THREAD` 仅为 **`0.461%–0.529%`**。
  - **异构共部署 QoS 7 组消融实验**（60 FPS 1080P `yolov8n_6out_i8` + 并发 `Qwen2.5-1.5B W8A8`, `outputs/m10/qos_ablation.csv`）：
    - `solo_rt`（30 s）：`rt_fps=59.645`, `e2e_p50=19.461 ms`, `e2e_p99=23.746 ms`, `miss25_pct=0.000%`
    - `solo_llm`（30 s）：`llm_tok_s=9.989`, `llm_prefill_ms=449.239`
    - `policy_a`（无隔离）：`e2e_p50=27.568 ms`, `e2e_p99=37.624 ms`, `post_p50=0.898 ms`, `miss25_pct=89.318%`, `llm_tok_s=6.635`
    - `policy_b`（RT 2-worker `Core0/1` + A76 `CPU4/5 FIFO 50`；LLM A55 `CPU0..3`）：`post_p50` 降至 `0.239 ms`（`3.8x`），`miss25_pct` 降至 `26.196%`, `e2e_p99=33.404 ms`, `llm_tok_s=6.354`
    - `policy_c_fixed_5ms` / `policy_c_fixed_15ms`：`miss25_pct=25.090%` / `26.147%`, `llm_tok_s=5.922` / `6.018`, `llm_pace_ms=1599.971` / `4761.599`
    - `policy_c_adaptive`（`rt_ewma_us > 12 ms` 按 `3×` 退避，上限 `20 ms`）：`rt_dropped=0`, `rt_fps=59.911`, `e2e_p50=23.544 ms`, `e2e_p99=33.057 ms`（较 `policy_a` `-4.57 ms`）, `post_p50=0.235 ms`, `miss25_pct=18.993%`（`4.7x` 下降）, `llm_tok_s=6.022`（保留 `90.8%`）
  - **Perfetto 跨轨道 Trace 统计**（末尾 15 s，`outputs/m10/co_located_trace_policy_a.json` vs `policy_c.json`）：
    - 总事件 `6284 → 5067`；`NPU_C2` 均值由 `66.94% → 26.26%`；`DMC_Load` 均值由 `49.94% → 42.46%`（峰值 `73% → 69%`）；`E2E_Frame P50` 由 `28.44 ms → 23.81 ms`；`policy_c` 捕获 `LLM_Pace_Sleep=84` 次（`20.00 ms`）。
- **`M7_M10_SITE_DATA.json` 图表字段路径**：
  - `m10.ev_probe_pread_us` · `m10.ev_probe_overhead_pct` · `m10.qos_ablation` · `m10.perfetto_trace_stats` · `m10.sanitizers`
- **实机排障案例**：
  1. **TSan 4×50k 高速回绕 data race 修复**：8192 槽位 4 线程各写 5 万条时旧版非原子 payload 写触发竞态；改为 `CAS` 抢占奇数写态 + `6 × std::atomic<uint64_t>` seqlock + `alignas(64)` 后，ASan/LSan 与 TSan 全通过（`16/16` CTest）。
  2. **RKLLM `enabled_cpus_num >= npu_core_num` 硬约束**：预编译 1.5B `.rkllm` 写死 `npu_core_num=3`，设 `enabled_cpus_num=2` 会使 `rkllm_init()` 失败，故将 RKLLM 子进程全量绑至 A55 `CPU0..3`（4 核）。
  3. **未追平 `solo_rt` 的三大硬件边界**：RKNPU `v0.9.8` 队列不可微秒级硬件抢占（单步 `LLM_Decode_Step` 平均 `145.60 ms`）、3 核 `.rkllm` 与 RT 在 `Core0/1` 碰撞（`NPU_C0=69.71%`, `NPU_C1=70.35%`）、以及 1.5B 每 token ~2.04 GB 的共享 LPDDR4X 带宽竞争。
- **源码锚点**：[flight_recorder.hpp](../../src/probe/flight_recorder.hpp) · [flight_recorder.cpp](../../src/probe/flight_recorder.cpp) · [soc_probe.hpp](../../src/probe/soc_probe.hpp) · [soc_probe.cpp](../../src/probe/soc_probe.cpp) · [ev_probe_main.cpp](../../src/probe/ev_probe_main.cpp) · [npu_pool_rknn.cpp](../../src/inference/npu_pool_rknn.cpp) · [rkllm_runner.cpp](../../src/inference/rkllm_runner.cpp) · [qos_bench_main.cpp](../../src/pipeline/qos_bench_main.cpp) · [test_probe_ring.cpp](../../tests/test_probe_ring.cpp) · [to_perfetto.py](../../tools/to_perfetto.py) · [run_m10_benchmarks.sh](../../scripts/run_m10_benchmarks.sh)
- **专题笔记**：[M10_PERFETTO_AND_QOS_NOTES.md](../M10_PERFETTO_AND_QOS_NOTES.md)

---

## 3. 面试 Q&A 总索引（M7–M10 共 32 问 + M6 10 问）

| 模块 | 笔记文件 | 题数 | 覆盖主题 |
| :--- | :--- | :---: | :--- |
| **M6**（历史参考） | [QUANTIZATION_NOTES.md](../QUANTIZATION_NOTES.md) | 10 | PTQ 校准粒度/算法/规模、混合精度权衡、DMC/NPU 扫频归因、`want_float` 输出拆解 |
| **M7** | [M7_OPERATOR_AND_ZEROCOPY_NOTES.md](../M7_OPERATOR_AND_ZEROCOPY_NOTES.md) | 8 | 标量零拷贝为何反转慢（`8036/8400` + `NC1HWC2` 跨步读）、FP16 预筛差异、3 核池增益、1080P 全链路回放、`rknn_mem_sync`、OpenCL `half4` 精度与 UMA `dispatch` 拐点、31 图 Parity |
| **M8** | [M8_GRAPH_SURGERY_AND_VIT_NOTES.md](../M8_GRAPH_SURGERY_AND_VIT_NOTES.md) | 8 | `ReduceSum` 底噪、`ReduceMax` NPU→CPU 回退、内部固定 FP16 避开 `+10 ms` 输出惩罚、6 输出 NEON 归约、`CLIP-ViT` `LayerNorm` 坍缩、散点 `hybrid` 重量化边界与 `hyb_norm`、`vdotq_s32` DDR Roofline、`VectorIndex` 并发门禁 |
| **M9** | [M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md](../M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md) | 8 | `AF_UNIX SCM_RIGHTS` 内核 `file` 表传递、`DMA_BUF_IOCTL_SYNC`、`shared_ptr<FrameBuffer>` 跨进程生命周期、`ev_ipc_bench` CRC 分离、`W8A8` vs `W8A8_G128` 算力/带宽折损、`19.6–20.2 GB/s` 带宽墙、`0.5B` vs `1.5B` 反比缩放、`NPU 300 vs 700 MHz` 拐点 |
| **M10** | [M10_PERFETTO_AND_QOS_NOTES.md](../M10_PERFETTO_AND_QOS_NOTES.md) | 8 | 无锁 POSIX Shm `FlightRecorder` 与 TSan 回绕修复、`/proc/stat` `220.1 us` 瓶颈与 5 Hz 分频、`fork()` 进程隔离、A76 `FIFO` vs A55 核分配与 `enabled_cpus_num>=3` 约束、`policy_c_adaptive` EWMA 退避、Perfetto 跨轨道归因、未追平 `solo_rt` 的 3 项硬边界、下一步 `npu_core_num=1` 重编译方向 |

---

## 4. 站点更新要求与红线（给 Hydrogen）

1. **只读边界**：严格只修改 `docs/site/index.html`、`docs/site/app.js`、`docs/site/styles.css`，严禁修改 `docs/site/*` 之外的任何仓库文件。
2. **禁止二进制与未脱敏素材入库**：严禁将 `.rkllm`、`.rknn`、`.onnx`、`.h264`、未脱敏实拍图或 `outputs/` 下大体积原始文件引入 Git 仓库。
3. **数据驱动交互图表**：新增 M7、M8、M9、M10 专题展示与总览进度升级（**M0–M10，11/11 ✅**），优先读取 [M7_M10_SITE_DATA.json](./M7_M10_SITE_DATA.json) 渲染交互式 SVG / Canvas / Chart 图表与对比表（如 M7 1-Core/3-Core/Seg 三后端分组柱状图、M8 四代图手术与 `VectorIndex` Roofline 曲线、M9 `DMC × NPU` 扫频与带宽墙折线、M10 QoS 消融延迟/超时率对比与 Perfetto NPU/DMC 轨道对照），不得手写虚构或近似修改实测数值。
4. **排版与可访问性**：保持桌面端与移动端无横向溢出，表格支持横向滚动或卡片折行，对比度清晰，源码与专题笔记链接可点击且路径准确。
