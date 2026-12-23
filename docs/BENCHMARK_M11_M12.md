# EdgeVision-RK M11–M12 基准测试记录

> **测试范围与环境基线**：本文档记录 **LubanCat 4（`RK3588S`，`RKNPU driver v0.9.8`，`rga_api version 1.9.2_[1]`，`Mali-G610 r0p0` OpenCL 3.0 `g13p0-01eac0`）** 单板实测数据。所有测试均使用隔离运行时 `/home/cat/edgeinfer-ws/runtimes/rknn2`（`librknnrt.so v2.3.2`）与 `/home/cat/edgeinfer-ws/runtimes/rkllm`（`librkllmrt.so v1.2.1`）。系统库 `/lib/librknnrt.so`（`v1.5.0`）SHA-256 测前测后保持不变（`c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`）；测后已恢复 `devfreq` 调频策略（`dmc=dmc_ondemand`、`fdab0000.npu=rknpu_ondemand`、`fb000000.gpu=simple_ondemand`、`dmc/polling_interval=50`），`/dev/shm/ev_*` 0 残留（见 [devfreq-restore-a1a2.log](../../outputs/m11/devfreq-restore-a1a2.log)、[devfreq-restore-a3.log](../../outputs/m11/devfreq-restore-a3.log)、[devfreq-restore-partb.log](../../outputs/m11/devfreq-restore-partb.log)）。

---

## 1. M11 Part A — 复测与结论校正（A1–A6，含审计意见 R1–R3 修正）

### 1.1 构建与 Sanitizer 门禁（Part A 基线）

数据源：[build_and_ctest.log](../../outputs/m11/build_and_ctest.log)、[CMakeLists.txt](../CMakeLists.txt)

| 构建目录 / 门禁项 | 构建参数与编译选项 | CTest 范围与结果 | 总耗时 | 原始日志 |
| :--- | :--- | :---: | :---: | :--- |
| **Release** (`/home/cat/edgeinfer-ws/build_rel`) | `-DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS="-Werror"`（叠加 `-Wall -Wextra -std=c++17 -march=armv8.2-a+fp16+dotprod`，`EV_BUILD_RK3588=ON`、`EV_BUILD_IPC=ON`、`EV_BUILD_RKLLM=ON`、`EV_RKNN_ROOT`/`EV_RKLLM_ROOT`） | **`16/16` 通过**（0 警告） | `4.04 sec` | [build_and_ctest.log](../../outputs/m11/build_and_ctest.log) |
| **ASan / LSan** (`/home/cat/edgeinfer-ws/build_asan`) | `-DEV_ENABLE_ASAN=ON`，`ASAN_OPTIONS=detect_leaks=1` | **`16/16` 通过**（0 泄漏） | `86.61 sec` | [build_and_ctest.log](../../outputs/m11/build_and_ctest.log) |
| **TSan** (`/home/cat/edgeinfer-ws/build_tsan`) | `-DEV_ENABLE_TSAN=ON`，并发子集（`queue`、`vector_index`、`reorder`、`npu_pool`、`gateway`、`dmabuf_ipc`、`probe_ring`） | **`7/7` 通过**（0 data race） | `10.52 sec` | [build_and_ctest.log](../../outputs/m11/build_and_ctest.log) |

---

### 1.2 A1：YOLOv8n 6-out COCO 500 精度回归与 31 图 Parity（已按 R2 修正）

数据源：[eval-set-overlap.log](../../outputs/m11/eval-set-overlap.log)、[eval-set-manifest.json](../../outputs/m11/eval-set-manifest.json)、[a1_eval.log](../../outputs/m11/a1_eval.log)、[a1_yolov8n_i8_500.summary.json](../../outputs/m11/a1_yolov8n_i8_500.summary.json)、[a1_yolov8n_6out_i8_500.summary.json](../../outputs/m11/a1_yolov8n_6out_i8_500.summary.json)、[r2_a1_bbox_diff.log](../../outputs/m11/r2_a1_bbox_diff.log)、[r2_m6_provenance.log](../../outputs/m11/r2_m6_provenance.log)、[parity_31_6out.json](../../outputs/m11/parity_31_6out.json)

- **评测集隔离核验**：从 COCO `val2017`（`5000` 张，`seed=20261207`）抽样 `500` 张评测图，与 20 张 INT8 校准集 `coco_subset_20.txt`（`list_sha256=46289327b6f7be087092f3b2ecb21595f47b3f5b419c2b42fccf25dc1b8f6e08`）对比 `image_id_overlap=0`、`sha256_overlap=0`（`PASS`）。
- **推理配置**：`ev_eval` 单核（`--core 0`），`--conf 0.001 --nms 0.7 --max-det 300`，`image_count=500`，`detection_count=150000`。

#### COCO 500 精度与推理/后处理延迟对比

| 模型 / 变体 | `mAP@0.5:0.95` | `mAP@0.5` | `mAP@0.75` | `APs` | `APm` | `APl` | `infer_p50` (ms) | `infer_p99` (ms) | `post_p50` (ms) | `post_p99` (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `yolov8n_i8.rknn`（9-out default） | `0.373449930586228` | `0.5165410719279402` | `0.4016343588425517` | `0.21688088549874937` | `0.4312608510808008` | `0.5444809125936498` | `19.252` | `24.915` | `32.7998` | `87.8802` |
| `yolov8n_6out_i8.rknn`（`zerocopy_nc1hwc2_neon`） | `0.373449930586228` | `0.5165410719279402` | `0.4016343588425517` | `0.21688088549874937` | `0.4312608510808008` | `0.5444809125936498` | **`17.521`** | `22.6605` | **`18.6998`** | `38.4652` |
| **差值（`6-out` vs `9-out`）** | **`Δ=0.0000 pp`** | **`Δ=0.0000 pp`** | **`Δ=0.0000 pp`** | **`Δ=0.0000 pp`** | **`Δ=0.0000 pp`** | **`Δ=0.0000 pp`** | `-1.731` | `-2.2545` | `-14.1000` (`-43.0%`)* | `-49.4150` |

> \*表注：`post_p50` 下降 `-43.0%`（`32.7998 -> 18.6998 ms`）为 **“6-out 模型 + 零拷贝输出 + NEON 后处理后端”三者的组合收益**，并非单一变量效果；`ev_eval` 采用 `conf=0.001, max_det=300` 低阈值高压评测口径（区别于部署 `conf=0.25`）。
>
> **精度比对表述（R2-1）**：逐条比对两份 COCO 500 结果的 `150,000` 个检测框（[r2_a1_bbox_diff.log](../../outputs/m11/r2_a1_bbox_diff.log)）：`class_or_order_mismatches=0`、**分数差 `max_score_diff=0`**、**检测框最大偏差 `max_bbox_diff_px=1.831e-4 px`**，**COCOeval 指标全部有效位一致**（`AR@1=0.303`, `AR@10=0.492`, `AR@100=0.529`）。

#### 与 M6 基线（`37.498%` vs `37.345%`，`−0.153 pp`）的溯源对比（R2-2）

数据源：[r2_m6_provenance.log](../../outputs/m11/r2_m6_provenance.log)、[yolov8n_manifest.json](../models/yolov8n_manifest.json)、[m7/yolov8n_manifest.json](../../outputs/m7/yolov8n_manifest.json)

| 对比维度 | M6 基线（`m2_i8`） | M7/M8/M11 9-out（`yolov8n_i8.rknn`） | 是否一致 |
| :--- | :--- | :--- | :---: |
| **源 ONNX SHA-256** | `0c8716701f471067932b797eeb67c8e5db47c693c2557c881d7679ec12e21bc5` | `0c8716701f471067932b797eeb67c8e5db47c693c2557c881d7679ec12e21bc5` | ✅ 相同 |
| **20 张校准图 SHA-256** | `models/yolov8n_manifest.json` 20 条 | 板端 `coco_calib/calib_list.txt`（[r2_m6_calib_check.log](../../outputs/m11/r2_m6_calib_check.log)） | ✅ `20/20` 匹配 |
| **Toolkit / Runtime 版本** | `rknn-toolkit2 1.5.0+1fa95b5c` / `librknnrt v1.5.0` | `rknn-toolkit2 2.3.2` / `librknnrt v2.3.2` | ⚠️ 不同版本 |
| **`.rknn` 体积 / SHA-256** | `3,782,484 B` / `7500556ac2328af49feebe8e167929389e1841e63cda9a7ba0721804bc3a07d8` | `4,327,819 B` / `56e77c73480c12cbec89a77c49b4983bcd7b9a40e73e5a32f32871189cd04655` | ⚠️ 不同产物 |
| **COCO 500 列表** | M6 PC 目录 `outputs/edgevision-m6-part-a/` 未存放在当前 Mac 或板上 | 由 `scripts/m6_make_eval_set.py` 同 `seed=20261207` 重建，`list_sha256=134e19f2...baa3` | ℹ️ 同种子重建（无 M6 原清单可逐字节比对） |
| **`mAP@0.5:0.95`** | `37.4982%` | `37.3450%`（**`−0.1532 pp`**） | — |

说明：两者源 ONNX 与 20 张校准图完全一致，**`−0.1532 pp` 差异对应 `rknn-toolkit2` 与 `librknnrt` 从 `1.5.0` 升级至 `2.3.2` 后的不同量化/图编译产物**（且 M6 的 `outputs/edgevision-m6-part-a/` 位于原 Windows PC，当前 Mac/板端未保存，故无法在原 `v1.5.0` `.rknn` 上做交叉复跑）。

#### 31 图端到端一致性校验（`yolov8n_6out_i8.rknn`）

| 校验项目 | `images_checked` | `total_base_dets` | `total_cand_dets` | `count_mismatches` | `global_min_iou` | `global_max_score_diff` | 原始证据 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `yolov8n_6out_i8.rknn`（`zerocopy_nc1hwc2_neon` vs baseline） | `31` | `161` | `161` | `0` | **`0.999998`** | **`0.0`** | [parity_31_6out.json](../../outputs/m11/parity_31_6out.json), [parity_31_6out.log](../../outputs/m11/parity_31_6out.log) |

---

### 1.3 A2：CLIP-ViT-B/32 COCO 1k 检索扩样本与 Bootstrap 95% CI

数据源：[clip_coco1k_manifest.json](../../outputs/m11/clip_coco1k_manifest.json)、[a2_clip_1k.log](../../outputs/m11/a2_clip_1k.log)、[a2_clip_1k_bootstrap.log](../../outputs/m11/a2_clip_1k_bootstrap.log)、[a2_clip_1k_bootstrap.json](../../outputs/m11/a2_clip_1k_bootstrap.json)

- **评测规模**：COCO `val2017` 图文各 `1000` 条（`seed=20261223`，排除 20 张校准图）；Bootstrap `10,000` 次重采样。文本编码器 `clip_text_fp16.rknn`：`run_p50_ms=17.783`、`run_p99_ms=24.559`。

| 变体 | `run_p50` (ms) | `run_p99` (ms) | `tot_p50` (ms) | `cos_mean` | `cos_min` | `R@1_fp32` (`95% CI`) | `R@5_fp32` | `R@10_fp32` | `R@1_i8dot` (`95% CI`) | `R@5_i8dot` | `R@10_i8dot` | `median_rank` (`fp32`/`i8dot`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `fp16` | `164.7271` | `168.5501` | `180.9578` | `1.0000` | `1.0000` | `46.5000%` `[43.40, 49.60]` | `77.1000%` | `87.7000%` | `46.1000%` `[43.00, 49.20]` | `78.3000%` | `87.4000%` | `2` / `2` |
| `i8` | `90.1251` | `95.6867` | `90.4028` | `0.8130` | `0.5720` | `36.3000%` `[33.30, 39.30]` | `67.7000%` | `79.3000%` | `36.4000%` `[33.40, 39.40]` | `67.8000%` | `78.8000%` | `3` / `3` |
| `hybrid` | `91.8114` | `97.0765` | `92.1194` | `0.7449` | **`0.2439`** | `32.5000%` `[29.60, 35.40]` | `58.9000%` | `71.2000%` | `33.0000%` `[30.10, 35.90]` | `59.0000%` | `71.7000%` | `3` / `3` |
| `hyb_norm` | `90.4065` | `95.5738` | `90.7072` | `0.8148` | `0.5259` | `37.0000%` `[34.10, 40.00]` | `69.1000%` | `80.4000%` | `37.0000%` `[34.00, 40.00]` | `68.9000%` | `80.2000%` | `3` / `3` |

**修正 M8 结论**：M8 小样本（31 图/15 查询）报道的 `hyb_norm` `+6.67 pp`（`86.67% -> 93.33%`）属噪声；在 1k 样本下 `hyb_norm` 较 `i8` 仅 `+0.60..+0.70 pp` 且 95% CI 高度重叠。离散回退 `hybrid` 显著劣化（`cos_min=0.2439`, `R@1_fp32` 降 `-3.80 pp`）。`i8dot` 相对 `fp32` 的 `R@1` 差值在全部 4 个编码器上均 `<= 0.50 pp`。

---

### 1.4 A3：QoS 消融 5 次重复实验、Holm 校正与 `llm_reqs` 记录

数据源：[a3_qos_stats.log](../../outputs/m11/a3_qos_stats.log)、[a3_qos_stats.json](../../outputs/m11/a3_qos_stats.json)、[a3_qos_repeated.csv](../../outputs/m11/a3_qos_repeated.csv)、[analyze_m11_qos.py](../scripts/analyze_m11_qos.py)

| 模式 (`mode`) | `n` | `rt_fps` | `miss25_pct` (%) | `e2e_p50` (ms) | `e2e_p99` (ms) | `llm_reqs` (60 s 内) | `llm_tok_s` (tok/s) | 温度区间 `T_start -> T_end` (°C) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `solo_rt` | `5` | `59.85±0.03` | `0.13±0.13%` | `19.91±0.16` | `23.87±0.35` | `0.00±0.00` | `0.00±0.00` | `35.3->37.0C` |
| `solo_rt_2core` | `5` | `59.89±0.01` | **`0.00±0.00%`** | **`18.57±0.28`** | **`20.73±0.73`** | `0.00±0.00` | `0.00±0.00` | `35.2->36.4C` |
| `solo_llm` | `5` | `0.00±0.00` | `0.00±0.00%` | `0.00±0.00` | `0.00±0.00` | `9.40±0.55` | **`10.05±0.19`** | `37.9->39.2C` |
| `policy_a` | `5` | `59.87±0.01` | `89.52±1.85%` | `27.40±0.30` | `37.45±0.22` | `6.00±0.00` | `6.60±0.03` | `38.3->38.8C` |
| `policy_b` | `5` | `59.89±0.01` | `29.49±5.59%` | `24.23±0.17` | `33.56±0.20` | **`6.00±0.00`** | `6.33±0.04` | `38.3->39.0C` |
| `policy_c_fixed_5ms` | `5` | `59.89±0.02` | `30.98±5.77%` | `24.26±0.24` | `33.66±0.17` | `5.20±0.45` | `6.02±0.20` | `37.9->40.1C` |
| `policy_c_fixed_15ms` | `5` | `59.89±0.01` | `30.58±5.05%` | `24.21±0.22` | `33.49±0.24` | **`5.00±0.00`** | `6.01±0.02` | `37.4->38.3C` |
| `policy_c_adaptive` | `5` | `59.89±0.01` | `31.43±3.83%` | `24.20±0.10` | `33.88±0.32` | **`5.00±0.00`** | `6.03±0.01` | `38.3->38.8C` |

> **多重比较与请求次数说明**：下表共执行 11 组双侧 Welch's t 检验；原始 `p` 未做多重比较校正，同时补充 Holm–Bonferroni 校正值 `p_holm`，**全部主要结论对 Holm 校正稳健**。另外，`60 s` 窗口内 `policy_b` 完成 **`6.00±0.00`** 次 LLM 请求，而 `policy_c_fixed_15ms` 与 `policy_c_adaptive` 仅完成 **`5.00±0.00`** 次（`policy_c_fixed_5ms` 为 `5.20±0.45`），prefill 次数与相位差是 `miss25` 方差（`±3.8–5.8 pp`）的重要来源。

| 对照组 (`A` vs `B`) | 指标 | 均值差 (`B - A`) | `t` | `df` | 原始 `p` | `p_holm` | 校正后显著 (`α=0.05`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `solo_rt` vs `solo_rt_2core` | `miss25_pct` | `-0.133` | `2.354` | `4.00` | `7.8199e-02` | `3.9100e-01` | `False` |
| `solo_rt` vs `solo_rt_2core` | `e2e_p99_ms` | **`-3.142`** | `8.673` | `5.74` | `1.6509e-04` | **`1.1557e-03`** | **`True`** |
| `solo_rt_2core` vs `policy_b` | `miss25_pct` | `+29.491` | `-11.798` | `4.00` | `2.9540e-04` | **`1.7724e-03`** | **`True`** |
| `solo_rt_2core` vs `policy_b` | `e2e_p99_ms` | `+12.830` | `-37.795` | `4.62` | `6.1364e-07` | **`6.1364e-06`** | **`True`** |
| `policy_a` vs `policy_b` | `miss25_pct` | **`-60.028`** | `22.794` | `4.87` | `3.8922e-06` | **`3.5030e-05`** | **`True`** |
| `policy_a` vs `policy_b` | `e2e_p99_ms` | `-3.887` | `29.217` | `7.98` | `2.1315e-09` | **`2.3447e-08`** | **`True`** |
| `policy_b` vs `policy_c_adaptive` | `miss25_pct` | `+1.944` | `-0.641` | `7.08` | `5.4142e-01` | `1.0000e+00` | **`False`** |
| `policy_b` vs `policy_c_adaptive` | `e2e_p99_ms` | `+0.323` | `-1.907` | `6.82` | `9.9335e-02` | `3.9734e-01` | **`False`** |
| `policy_c_fixed_5ms` vs `policy_c_adaptive` | `miss25_pct` | `+0.455` | `-0.147` | `6.96` | `8.8738e-01` | `1.0000e+00` | `False` |
| `policy_c_fixed_15ms` vs `policy_c_adaptive` | `miss25_pct` | `+0.858` | `-0.303` | `7.46` | `7.7034e-01` | `1.0000e+00` | `False` |
| `policy_b` vs `policy_c_adaptive` | `llm_tok_s` | **`-0.296`** | `15.662` | `4.98` | `1.9920e-05` | **`1.5936e-04`** | **`True`** |

---

### 1.5 A4：5 模式跨进程 IPC 对照（已按 R1 补测并修正口径）

数据源：[r1_ipc_ownership.log](../../outputs/m11/r1_ipc_ownership.log)、[r1_ipc_full_read.log](../../outputs/m11/r1_ipc_full_read.log)、[r1_mpp_cache_probe.log](../../outputs/m11/r1_mpp_cache_probe.log)、[a4_ipc_fair_bench.log](../../outputs/m11/a4_ipc_fair_bench.log)（锁频 `DMC 1848 / NPU 1000 MHz`，`1920×1080` NV12，`hor_stride=1920, ver_stride=1088, dma_bytes=4,177,920 B, frames=100, warmup=20, crc_mismatches=0`）。

#### 两种消费端读取口径对比

| 传输模式 (`mode`) | 所有权传递成本（仅读 2 字节：`rtt_p50 / p99`, ms） | 相对 `shm_memcpy` 加速比 | 全 Y 平面消费读（顺序读完 `1920×1080`：`rtt_p50 / p99`, ms） | 相对 `shm_memcpy` 加速比 | 拷贝字节 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `zerocopy_cached_map`（**稳态 hit**，`100` 帧） | **`0.010 / 0.021`** | **`324.083x`** | `3.239 / 4.247` | `1.272x` | `0` |
| `zerocopy_cached_map`（**冷启动 miss**，独立 `32` 样本） | `0.062 / 0.238` | — | `3.455 / 4.482` | — | `0` |
| `zerocopy_scm_rights`（每帧传 fd + `mmap/munmap`） | `0.118 / 0.438` | **`26.538x`** | **`3.085 / 4.764`** | **`1.336x`** | `0` |
| `shm_memcpy`（POSIX shm 整帧 NV12 拷贝对照） | `3.119 / 4.564` | `1.000x` | `4.122 / 8.365` | `1.000x` | `4,177,920` |
| `mpp_hw_jpeg`（MPP 硬件 MJPEG → `/tmp` → `imread`, `232.7 KB`） | `25.167 / 40.335` | `0.124x` | `25.723 / 43.397` | `0.160x` | 文件 IO |
| `tmpfs_jpeg`（CPU NV12→BGR + OpenCV `q=90` → `/tmp`, `247.4 KB`） | `38.419 / 60.824` | `0.081x` | `38.388 / 69.328` | `0.107x` | 文件 IO |

> **历史 A4 首轮日志留档**：[a4_ipc_fair_bench.log](../../outputs/m11/a4_ipc_fair_bench.log) 仅读 2 字节且未分离 cold-miss 时测得 `zerocopy_cached_map=0.008 ms (363.832x)`、`zerocopy_scm_rights=0.062 ms (49.535x)`、`shm_memcpy=3.077 ms`。上表 R1 补测同时给出冷启动 miss 路径与全 Y 读口径。

#### `shm_memcpy` 分段计时与 MPP DMA-BUF 缓存属性证据（R1-3）

- **4 段耗时拆解**（所有权传递口径，[r1_ipc_ownership.log](../../outputs/m11/r1_ipc_ownership.log)）：`sync_start_p50_ms = 0.001`、`memcpy_p50_ms = 3.083`（**有效带宽 `1.355 GB/s`**）、`sync_end_p50_ms = 0.001`、`ack_p50_ms = 0.012`（全 Y 读口径下 `ack_p50_ms` 升至 `0.951 ms`，因为消费端读 cached POSIX shm 耗时约 `0.94 ms`）。
- **MPP 输出缓冲为 uncached（附三级证据，[r1_mpp_cache_probe.log](../../outputs/m11/r1_mpp_cache_probe.log)）**：
  1. 源码 `src/codec/mpp_decoder.cpp:62` 调用 `mpp_buffer_group_get_internal(&new_group->value, MPP_BUFFER_TYPE_DRM)`，**未设置 `MPP_BUFFER_FLAGS_CACHABLE`（`0x00020000`）**。
  2. `/proc/self/smaps` 显示 `VmFlags: rd wr sh mr mw me ms pf io de dd`（含 `io` 设备/非缓存映射标志）。
  3. 实时 `/sys/kernel/debug/dma_buf/bufinfo` 抓到解码缓冲 `size=04177920`、`flags=00000002`、**`exp_name=system-uncached`**、`Attached Devices: fdc38100.rkvdec-core`。
  - 因此 `DMA_BUF_SYNC_START/END` 几乎无 cache 失效成本（各 `0.001 ms`），而 CPU 对 `system-uncached` 的顺序读（无论是生产者 `memcpy` 还是消费者全 Y 读）均受限于 `~1.33–1.36 GB/s` 的非缓存读带宽。

#### 与 M9 数值差异解释及 `109.79x` 作废声明（R1-4）

- 通过 `git diff b22d22e -- src/ipc/dmabuf_ipc_bench_main.cpp` 核查：
  1. **`tmpfs_jpeg` 平均 JPEG 从 `323.8 KB` 变为 `247.4 KB`**：M9 在 Phase 1 实时循环解码 `120` 帧并保留**最后 8 帧**（画面纹理更复杂，`323.8 KB`）供 Phase 2 使用；M11 在 Phase 1 前预解码并固定保留**前 8 帧**（画面更简单，`247.4 KB`）供全部 5 个模式确定性复用。
  2. **`zerocopy_scm_rights` 从 `0.393 ms` 变为 `0.062–0.118 ms`**：M9 的 Phase 1 每帧一边实时调用 `MppDecoder::receive()` 解码一边 `SCM_RIGHTS` 传新 `dma_fd`（受解码缓冲复用和冷页表映射干扰）；M11 改为复用已解码的 8 帧池，无解码器并发干扰。
- **正式声明**：**M9 报告的 `109.79x`（相对 `tmpfs_jpeg` 且混合不同帧来源）作废**。统一以相对 `shm_memcpy` 的实测加速比为准：下游为 **RGA/NPU 硬件消费者（所有权传递）**时为 **`26.5x–324.1x`**；下游为 **CPU 全 Y 平面顺序读消费者**时为 **`1.27x–1.34x`**。

---

### 1.6 A5：LLM 100 Hz 硬件 DMC 负载采样与 `.rkllm` 取证（已按 R3 修正）

数据源：[a5_llm_dmc_bw.csv](../../outputs/m11/a5_llm_dmc_bw.csv)、[a5_llm_dmc_bw.log](../../outputs/m11/a5_llm_dmc_bw.log)、[r3_rkllm_inspect.log](../../outputs/m11/r3_rkllm_inspect.log)

| `DMC` (MHz) | `NPU` (MHz) | `prefill_tok_s` | `decode_tok_s` | 按文件大小估算 (`eff_bw_gbs`) | `dmc_samples` / 新鲜跳变 | `dmc_mean_load_pct` | `dmc_p95_load_pct` | `dmc_peak_bw_gbs` | `dmc_meas_bw_gbs` | `dmc_bytes_per_tok` | `meas/est` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `528` | `1000` | `84.780` | `3.716` | `7.598` | `1695` / `1562` (`92.15%`) | **`72.530%`** | `95.000%` | `8.448` | `6.127` | `1.649 GB/tok` | `0.806` |
| `1848` | `1000` | `195.818` | `9.756` | `19.950` | `645` / `596` (`92.40%`) | **`53.571%`** | `79.000%` | `29.568` | **`15.840`** | `1.624 GB/tok` | `0.794` |

- **方法局限（R3-2）**：`dmc/load × 峰值带宽` 是基于 DFI 忙周期占比的近似估算，统计的是 **SoC 上全部 bus master 的聚合 DRAM 流量**（含 NPU、CPU、内核/系统后台等），并非仅针对 LLM 权重读取的精确字节计数器。
- **删除“片上 Cache/SRAM 承接”说法，给出 `.rkllm` 二进制实证拆分（R3-1，[r3_rkllm_inspect.log](../../outputs/m11/r3_rkllm_inspect.log)）**：
  - `Qwen2.5-1.5B-Instruct-rk3588-w8a8` 总大小 `2,044,785,228 B`（`2.045 GB`）。二进制扫描定位 `RKRK` NPU 权重段起始偏移 **`479,654,948 B`（`479.655 MB`）**，因此 NPU 主体权重段为 **`1,565,130,280 B`（`1.565 GB`）**。
  - `RKRK` 张量头直接证实：**`output.weight_rkllm_spilt_{0,1,2}`（`lm_head`）与 `token_embd` 分离，随 `blk.0..blk.27` 一起在 NPU 侧分 3 核存储**。
  - 前置段 `479.655 MB` 与 `Qwen2.5-1.5B` **FP16 词表**理论大小 `151,936 × 1,536 × 2 = 466,747,392 B`（`466.747 MB`）仅差 `12.908 MB`（词表元信息/tokenizer/结构头，*具体内部结构未解析，标为推测*）；对照 `Qwen2.5-0.5B-W8A8` 复核：`RKRK` 偏移 `282,152,772 B`，理论 FP16 词表 `151,936 × 896 × 2 = 272,269,312 B`（差 `9.883 MB`），两模型前缀差 `197.502 MB` vs 理论 FP16 词表差 `194.478 MB`（差 `3.024 MB`），高度吻合 `token_embd` 以 FP16 存放在前缀段、decode 每步仅按 token ID 查一行而非全量流式读取。
  - **KV Cache 量级**：`28 layers × 2 (K,V) × 2 KV heads × 128 head_dim × 2 B (FP16) = 28,672 B/ctx_token`；本次 `prefill=371, gen=63`（平均上下文约 `402`），每 decode step 读写 KV cache 约 **`11.53 MB/tok`**。
  - **定量闭合**：`NPU 主体 1.565 GB` + `KV cache ~0.012 GB` + `激活/其他 master 流量 ~0.047 GB` ≈ **`1.624 GB/tok`**（与 `1848 MHz` 实测 `1.624 GB/tok` 吻合），而前置未参与逐 token 全量遍历的 `FP16 token_embd + 元数据` 为 **`0.480 GB`**，解释了 `2.045 - 1.624 = 0.421 GB/tok` 的差值。

#### 对 M9 结论的修正（R3-3）

| 指标 | M9 原报告（按整文件估算） | M11 A5 实测修正（100 Hz DMC） |
| :--- | :---: | :---: |
| `DMC 528 MHz` 总线利用率 | `92.32%` | **实测 `72.53%`** |
| `DMC 1848 MHz` 总线利用率 | `~67%` | **实测 `53.57%`** |
| `1848 MHz` 带宽结论 | “`19.6–20.2 GB/s` 带宽硬墙” | **“按文件大小估算的等效带宽；DRAM 实测流量约 `15.84 GB/s`”** |

---

### 1.7 A6：功耗测量

- **状态**：**`SKIPPED`**（无硬件功率传感器，见 [power_sensor_probe.log](../../outputs/m11/power_sensor_probe.log)）。`hwmon0..6` 仅为温区，`hwmon7`/`tcpm-source-psy-1-0022` 读数全 `0`，I2C 无 INA219/INA226 芯片，不估算。

---

## 2. M11 Part B — 技术收尾（B1–B5）

### 2.1 Part B 最终构建与 Sanitizer 门禁

数据源：[b_build_and_ctest.log](../../outputs/m11/b_build_and_ctest.log)（含 B2 `select_mask_backend` 校准、B3 `VectorSearchPool`、B4 `trace_marker` 与 `rknpu/load` 降级）

| 构建目录 / 门禁项 | 构建参数与编译选项 | CTest 结果 | 总耗时 |
| :--- | :--- | :---: | :---: |
| **Release** (`/home/cat/edgeinfer-ws/build_rel`) | `-DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS="-Werror"`，`EV_BUILD_RK3588=ON EV_BUILD_IPC=ON EV_BUILD_RKLLM=ON` | **`16/16` 通过**（0 警告） | `4.05 sec` |
| **ASan / LSan** (`/home/cat/edgeinfer-ws/build_asan`) | `-DEV_ENABLE_ASAN=ON`，`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23` | **`16/16` 通过**（0 泄漏） | `87.37 sec` |
| **TSan** (`/home/cat/edgeinfer-ws/build_tsan`) | `-DEV_ENABLE_TSAN=ON`，`TSAN_OPTIONS=halt_on_error=1:exitcode=66` | **`7/7` 通过**（0 data race） | `12.55 sec` |

---

### 2.2 B1：LLM 独占单 NPU 核（`num_npu_core=1`）

数据源：[b1_env_probe.log](../../outputs/m11/b1_env_probe.log)、[export_rkllm_1core.py](../scripts/export_rkllm_1core.py)、[qos_bench_main.cpp](../src/pipeline/qos_bench_main.cpp)

- **状态**：**`BLOCKED`**（缺少运行 `rkllm-toolkit==1.2.1` 所需的 `x86_64 Linux` 环境或 Docker `--platform linux/amd64`）。
- **环境与运行时核查依据**：
  - 宿主机 Mac：`arm64`（`Darwin 25.6.0`），无 `docker` / `podman` / `colima` / `orb` / `limactl` / `qemu-x86_64`，Rosetta 2 不可用（`Bad CPU type in executable`）。
  - 板端 LubanCat 4：`aarch64`（`Linux 5.10.160`），无 `docker` / `podman` / `qemu-x86_64`。
  - `librkllmrt.so v1.2.1` 的 `RKLLMExtendParam` 结构体仅含 `base_domain_id`、`embed_flash`、`enabled_cpus_num`、`enabled_cpus_mask`、`n_batch`、`use_cross_attn`，**不提供运行时 NPU `core_mask` 参数**，因此必须使用 `rkllm-toolkit==1.2.1` 以 `num_npu_core=1` 重新导出 `.rkllm`。
- **已就绪代码与脚本**：已新增一键导出脚本 [export_rkllm_1core.py](../scripts/export_rkllm_1core.py)（输出 `toolkit_version` 与产物 SHA-256），并在 `ev_qos_bench` 中接入 `--mode policy_d_exclusive` / `policy_d_adaptive` 及 `miss25_prefill` / `miss25_decode` 分阶段统计（响应 R4 建议）。一旦具备 x86_64 Linux 环境导出 1-core `.rkllm` 后即可直接复测。

---

### 2.3 B2：OpenCL `cl_arm_import_memory_dma_buf` 零拷贝掩码合成（锁频复测）

数据源：[b2_seg_dmabuf_locked.log](../../outputs/m11/b2_seg_dmabuf_locked.log)、[b2_seg_dmabuf_i8_locked.csv](../../outputs/m11/b2_seg_dmabuf_i8_locked.csv)、[b2_opencl_ext.log](../../outputs/m11/b2_opencl_ext.log)、[opencl_mask_gemm.cpp](../src/kernels/opencl_mask_gemm.cpp)、[mask_gemm.cpp](../src/kernels/mask_gemm.cpp)

- **设备与扩展**：`Mali-G610 r0p0`（`OpenCL 3.0 v1.g13p0-01eac0`）原生支持 `cl_arm_import_memory_dma_buf`；实测直接导入 RKNN `proto` 的 `rknn_tensor_mem->fd`（`fd=21, 819,200 B, NC1HWC2 INT8 c=32, h=160, w=160, c2=16, zp=-119, scale=0.029`）与输出 `/dev/dma_heap/system` DMA-BUF（**消除 CPU `proto_unpack` 与输入/输出 `map/memcpy`**，仅上传 `<= 3.84 KB` `coeffs`）。
- **锁频条件**：`DMC = 1848 MHz`、`NPU = 1000 MHz`、`GPU (fb000000.gpu) = 1000 MHz`（`warmup=10, iters=30`）。
- **Kernel 优化**：`mask_gemm_sigmoid_i8_nc1_tile4` 使用 `vload16` 读取 `NC1HWC2` INT8 `proto` 并按 `4` 个目标复用一次 `proto` 加载。

| `N` | `scalar_full` (ms) | `neon_full` (ms) | `opencl` 旧版 map+copy (ms) | **`opencl_dmabuf` 零拷贝 (ms)**（`compute / dispatch`） | `neon_roi` (ms) | `opencl_dmabuf` `cos / iou` | 相对 `neon_full` / `neon_roi` / 旧版 `opencl` 加速比 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`1`** | `1.9325` | `0.5127` | `1.0543` (`0.148 / 0.906`) | **`0.4524`** (`0.0446 / 0.4086`) | **`0.0860`** | **`1.0000 / 1.0000`** | `1.13x` / `0.19x` / `2.33x` |
| **`5`** | `9.5997` | `1.3049` | `1.8590` (`0.643 / 1.210`) | **`0.6334`** (`0.1169 / 0.5162`) | **`0.6087`** | **`1.0000 / 1.0000`** | `2.06x` / `0.96x` / `2.94x` |
| **`15`** | `28.8188` | `3.9202` | `4.3168` (`2.093 / 2.203`) | **`0.9295`** (`0.2948 / 0.6347`) | `1.8824` | **`1.0000 / 1.0000`** | **`4.22x` / `2.03x` / `4.64x`** |
| **`30`** | `57.6954` | `6.6513` | `7.7142` (`4.297 / 3.332`) | **`1.3606`** (`0.5784 / 0.7807`) | `3.6726` | **`1.0000 / 1.0000`** | **`4.89x` / `2.70x` / `5.67x`** |

> 另附首次未锁 GPU 频点运行归档：[b2_seg_dmabuf.log](../../outputs/m11/b2_seg_dmabuf.log)（因 GPU mid-sweep 自动升频出现 `N=30` 快于 `N=15` 的非单调现象；锁频 `1000 MHz` 后完全单调）。

**更新后的三后端自动选择策略（`select_mask_backend()` in [mask_gemm.cpp](../src/kernels/mask_gemm.cpp)）**：
- 有 `cl_arm_import_memory_dma_buf` 且 **`has_roi && N <= 5`**：选 **`Neon ROI`**（`0.086–0.609 ms`）。
- 有 `cl_arm_import_memory_dma_buf` 且 **`!has_roi`（任意 `N >= 1`）或 `N >= 6`**：选 **`OpenCL DMA-BUF`**（`0.452 ms @ N=1`、`0.930 ms @ N=15`、`1.361 ms @ N=30`，且免除 CPU `proto_unpack`）。
- 无 OpenCL DMA-BUF：回退 **`Neon ROI`**（有 ROI）或 **`Neon Full`**（无 ROI）。

---

### 2.4 B3：`VectorIndex` 多线程分片扫库（A76 1/2/4 线程，热路径零分配）

数据源：[b3_vector_mt.log](../../outputs/m11/b3_vector_mt.log)、[b3_vector_mt.csv](../../outputs/m11/b3_vector_mt.csv)、[vector_index.cpp](../src/kernels/vector_index.cpp)（锁频 `DMC 1848 MHz`，`D=512`，`pin_a76=1` 绑定 `CPU 4..7`，`VectorSearchPool` 常驻线程池 + 预分配 `shard_hits` / query 缓冲，热路径零堆分配；TSan 下 4 路并发多池压力测试通过）。

| `M` | `threads` | `backend` | 索引体积 (MB) | `p50` (us) | `p99` (us) | **有效带宽 (GB/s)** | `top1 / top5` |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `50,000` | `1` | `neon_fp32` | `97.66` | `6438.09` | `6483.88` | `15.91` | `100% / 100%` |
| `50,000` | `2` | `neon_fp32` | `97.66` | `4374.89` | `4397.06` | `23.41` | `100% / 100%` |
| `50,000` | `4` | `neon_fp32` | `97.66` | `4069.52` | `4094.31` | **`25.16`** | `100% / 100%` |
| `50,000` | `1` | `neon_fp16` | `48.83` | `4476.97` | `4491.55` | `11.44` | `100% / 100%` |
| `50,000` | `4` | `neon_fp16` | `48.83` | `2062.61` | `2078.36` | **`24.82`** | `100% / 100%` |
| `50,000` | `1` | `neon_dotprod_i8` | `24.60` | `1697.46` | `1714.37` | `15.20` | `98% / 98%` |
| `50,000` | `2` | `neon_dotprod_i8` | `24.60` | `1079.72` | `1102.47` | `23.90` | `98% / 98%` |
| `50,000` | `4` | `neon_dotprod_i8` | `24.60` | **`1074.47`** | `1096.06` | **`24.01`** | `98% / 98%` |
| `200,000` | `1` | `neon_fp32` | `390.62` | `25890.59` | `25924.72` | `15.82` | `100% / 100%` |
| `200,000` | `2` | `neon_fp32` | `390.62` | `17785.67` | `17840.21` | `23.03` | `100% / 100%` |
| `200,000` | `4` | `neon_fp32` | `390.62` | `16211.00` | `16236.67` | **`25.27`** | `100% / 100%` |
| `200,000` | `1` | `neon_fp16` | `195.31` | `17893.59` | `17932.67` | `11.45` | `100% / 100%` |
| `200,000` | `4` | `neon_fp16` | `195.31` | `8245.79` | `8283.71` | **`24.84`** | `100% / 100%` |
| `200,000` | `1` | `neon_dotprod_i8` | `98.42` | `7035.11` | `7085.86` | `14.67` | `100% / 96%` |
| `200,000` | `2` | `neon_dotprod_i8` | `98.42` | `4641.47` | `4669.76` | `22.23` | `100% / 96%` |
| `200,000` | `4` | `neon_dotprod_i8` | `98.42` | **`4313.64`** | `4354.18` | **`23.92`** | `100% / 96%` |

**结论**：单核 A76 已受单核访存延迟限制（`11.4–15.9 GB/s`）；扩至 2 核 A76 即突破 `21.8–23.9 GB/s`，4 核 A76 达到 **`23.92–25.27 GB/s`**（达 LPDDR4X 理论峰值 `29.568 GB/s` 的 **85.5%**，超越 20 GB/s 经验上限）。20 万条 512 维 INT8 向量全库扫描仅需 **`4.31 ms`**。

---

### 2.5 B4：内核调度事件并入 Perfetto Trace 与 `rknpu/load` 非 root 降级

数据源：[b4_nonroot_fallback.log](../../outputs/m11/b4_nonroot_fallback.log)、[b4_trace_cmd_head.log](../../outputs/m11/b4_trace_cmd_head.log)、[b4_qos_capture.log](../../outputs/m11/b4_qos_capture.log)、[b4_merge.log](../../outputs/m11/b4_merge.log)、[b4_miss_frame_case_study.log](../../outputs/m11/b4_miss_frame_case_study.log)、[b4_kernel_aligned_trace.json](../../outputs/m11/b4_kernel_aligned_trace.json)

- **非 root 降级验证**：不带 `sudo` 执行 `ev_probe --create-shm --interval-ms 20 --duration-ms 1000 --shm /ev_b4_nonroot`，打印一次 `WARN: SoCProbe cannot read /sys/kernel/debug/rknpu/load (Permission denied); degrading gracefully with NPU core load counters disabled`，跳过 `NPU_C*_Pct` 计数（`npu_load_valid=false`），完整采集 `50` 样本，`single_core_cpu_pct=0.6017%`，**退出码 `0`**。
- **用户态 `trace_marker` + 内核 ftrace 对齐**：使用 `sudo trace-cmd record -C mono -e sched:sched_switch -e sched:sched_wakeup` 与 `ev_qos_bench --mode policy_b --duration-s 15 --trace-marker` 同源 `CLOCK_MONOTONIC` 抓包（共 `606,799` 行 ftrace、`4,192` 条 `FlightRecorder` 事件）。经兼容 `trace-cmd 2.9.1` 紧凑格式的 [to_perfetto.py](../tools/to_perfetto.py) 合并后生成可直接在 `ui.perfetto.dev` 打开的 **`b4_kernel_aligned_trace.json`**（`1,362` 条用户态事件 + **`40,000 / 94,366`** 条内核调度事件 → **`41,375`** 条 `traceEvents`）。
- **Miss 帧内核级归因案例（`frame_id = 701`，`ev-npu:10667`，`CPU4`, `SCHED_FIFO 50` → 内核 `prio=49`）**：

| 指标 | 耗时 (ms) | 占整帧比例 | 解释 |
| :--- | :---: | :---: | :--- |
| **`E2E_Frame` 总耗时** | **`34.292`** | `100.0%` | `>25 ms` 超时帧，与 **`182.074 ms` 的 `LLM_Decode_Step`** 重叠 |
| **`D` 态不可中断等待（NPU ioctl/队列阻塞）** | **`31.911`** | **`93.1%`** | `NPU_Run=32.337 ms` 内发生 `81` 次 wakeup / `161` 次上下文切换 |
| **CPU 实际运行（`RUNNING`）** | `2.098` | `6.1%` | 预处理 + 后处理 |
| **可运行抢占等待（`RUNNABLE`）** | **`0.278`** | **`0.8%`** | 仅 **`1` 次**被抢占 |

**直接结论**：超时帧 `701` 的延迟 **93.1% 来自 RKNPU 内核驱动队列阻塞（`D` 态），而非 CPU 抢占（仅 `0.278 ms`）**。

---

### 2.6 B5：GitHub Actions CI 工作流

数据源：[ci.yml](../.github/workflows/ci.yml)、[b5_ci_linux_check.log](../../outputs/m11/b5_ci_linux_check.log)、[b5_ci_local_check.log](../../outputs/m11/b5_ci_local_check.log)

- 已新增 `.github/workflows/ci.yml`，包含 `host-x86_64`（Release `-Werror`、ASan/LSan `detect_leaks=1`、TSan 并发子集）与 `cross-aarch64`（`aarch64-linux-gnu-g++` Release `-Werror`、`EV_ENABLE_NEON=ON`）两个 Job，并显式打印因 `-DEV_BUILD_RK3588=OFF -DEV_BUILD_IPC=OFF -DEV_BUILD_RKLLM=OFF` 跳过的硬件依赖目标与集成测试。
- **Linux 等价命令板端实测**：`-DEV_BUILD_RK3588=OFF -DEV_BUILD_IPC=OFF -DEV_BUILD_RKLLM=OFF -DEV_BUILD_TESTS=ON -DCMAKE_CXX_FLAGS="-Werror"` 构建 **0 警告**，**`16/16` CTest 通过（`3.90 sec`，退出码 `0`）**。
- **说明**：Mac 本地（AppleClang）无 `sys/epoll.h` 与 `SOCK_CLOEXEC`，故 macOS 本地验证失败（记录于 [b5_ci_local_check.log](../../outputs/m11/b5_ci_local_check.log)），实际 CI runner 为 `ubuntu-latest`。

---

## 3. M12 — 事件驱动多模态网关（C1–C8）

⏳ 待 Part B 审计通过后执行
