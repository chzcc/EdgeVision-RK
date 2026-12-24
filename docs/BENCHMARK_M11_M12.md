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
  - **未归因残差说明**：`NPU 主体 1.565 GB` + `KV cache ~0.012 GB` = **`1.577 GB/tok`**；与 `1848 MHz` 实测 `1.624 GB/tok` 之间存在 **`0.047 GB/tok` 未归因残差**（可能来自激活读写、KV 附加开销或其他 bus master 流量，并非直接测量值）。前置未参与逐 token 全量遍历的 `FP16 token_embd + 元数据` 为 **`0.480 GB`**，解释了 `2.045 - 1.624 = 0.421 GB/tok` 的差值。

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
- **B2-1 缓存键与生命周期修复**（[opencl_mask_gemm.hpp](../src/kernels/opencl_mask_gemm.hpp)、[opencl_mask_gemm.cpp](../src/kernels/opencl_mask_gemm.cpp)、[test_mask_kernels.cpp](../tests/test_mask_kernels.cpp)）：DMA-BUF 导入缓存 key 由裸 `fd` 整数改为 `fstat(fd)` 提取的 `(st_dev, st_ino)`；缓存升级为 O(1) 有界 LRU（默认上限 `64`），并暴露显式失效接口 `release_dmabuf(fd)` 与 `clear_dmabuf_cache()`。新增单测（POSIX `mkstemp` 复用 + 真机 `/dev/dma_heap/system-uncached` OpenCL 复用）：关闭 `fd A` 后分配同大小 `fd B` 并拿到同一 fd 号，断言不复用 `A` 的 `cl_mem` 缓存项；Release / ASan / TSan 全部通过。

| `N` | `scalar_full` (ms) | `neon_full` (ms) | `opencl` 旧版 map+copy (ms) | **`opencl_dmabuf` 零拷贝 (ms)**（`compute / dispatch`） | `neon_roi` (ms) | `opencl_dmabuf` `cos / iou` | 相对 `neon_full` / `neon_roi` / 旧版 `opencl` 加速比 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`1`** | `1.9325` | `0.5127` | `1.0543` (`0.148 / 0.906`) | **`0.4524`** (`0.0446 / 0.4086`) | **`0.0860`** | **`1.0000 / 1.0000`** | `1.13x` / `0.19x` / `2.33x` |
| **`5`** | `9.5997` | `1.3049` | `1.8590` (`0.643 / 1.210`) | **`0.6334`** (`0.1169 / 0.5162`) | **`0.6087`** | **`1.0000 / 1.0000`** | `2.06x` / `0.96x` / `2.94x` |
| **`15`** | `28.8188` | `3.9202` | `4.3168` (`2.093 / 2.203`) | **`0.9295`** (`0.2948 / 0.6347`) | `1.8824` | **`1.0000 / 1.0000`** | **`4.22x` / `2.03x` / `4.64x`** |
| **`30`** | `57.6954` | `6.6513` | `7.7142` (`4.297 / 3.332`) | **`1.3606`** (`0.5784 / 0.7807`) | `3.6726` | **`1.0000 / 1.0000`** | **`4.89x` / `2.70x` / `5.67x`** |

#### B2-2：首次 `clImportMemoryARM` 冷导入成本（复测，`DMC=1848 / NPU=1000 / GPU=1000 MHz`）

数据源：[b2_seg_dmabuf_recheck.log](../../outputs/m11/b2_seg_dmabuf_recheck.log)、[b2_seg_dmabuf_recheck.csv](../../outputs/m11/b2_seg_dmabuf_recheck.csv)（`warmup=5, iters=30`，冷导入 `n=30, iters=30`）

| 指标 | `p50` (ms) | `p99` (ms) | 说明 |
| :--- | :---: | :---: | :--- |
| **`clImportMemoryARM` 冷导入耗时** | **`0.2383`** | **`0.3077`** | 每次清除 LRU 缓存后重新导入 `proto` + 输出 DMA-BUF |
| **含冷导入端到端（`N=30`）** | **`1.2019`** | **`1.6267`** | 对比稳态命中 `N=30`：`1.3942 ms`（`compute=0.5775`, `dispatch=0.8164`, `cos=1.0000`, `iou=1.0000`） |

> 复测缓存命中态：`N=1: 0.6247 ms`、`N=5: 0.6609 ms`、`N=15: 0.7516 ms`、`N=30: 1.3942 ms`（全点 `cos=1.0000, iou=1.0000`）。另附首次未锁 GPU 频点运行归档：[b2_seg_dmabuf.log](../../outputs/m11/b2_seg_dmabuf.log)（因 GPU mid-sweep 自动升频出现 `N=30` 快于 `N=15` 的非单调现象；锁频 `1000 MHz` 后完全单调）。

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

#### B3-1：100 Hz `dmc/load` 硬件带宽交叉验证与 A5（LLM decode）对照

数据源：[b3_vector_dmc_cross.log](../../outputs/m11/b3_vector_dmc_cross.log)、[b3_vector_dmc_cross.csv](../../outputs/m11/b3_vector_dmc_cross.csv)（`M=200,000, D=512, threads=4, pin_a76=1, queries=400, dmc_sample_hz=100, DMC=1848 MHz, polling_interval=10 ms`）

| `backend` | 索引体积 (MB) | `p50` (us) | `p99` (us) | 计算 `eff_bw_gbs` | **`dmc_samples` / 跳变** | `dmc_load_mean` / `p95` (%) | **实测 `dmc_bw_gbs`** | 偏差 (`dmc` vs `eff`) | `top1 / top5` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `scalar_fp32` | `390.62` | `23301.86` | `28081.36` | `17.58` | `940` / `430` | `60.52%` / `61.00%` | **`17.89`** | `+1.8%` | —* |
| **`neon_fp32`** | `390.62` | `16516.31` | `16577.27` | **`24.80`** | `660` / `401` | **`84.52%`** / `85.00%` | **`24.99`** | **`+0.76%`** | `100.00% / 100.00%` |
| `neon_fp16` | `195.31` | `8240.95` | `8286.74` | `24.85` | `330` / `2` | `84.93%` / `85.00%` | **`25.11`** | `+1.0%` | `99.75% / 99.90%` |
| **`neon_dotprod_i8`** | `98.42` | **`4327.11`** | `4370.28` | **`23.85`** | `174` / `85` | **`82.20%`** / `83.00%` | **`24.31`** | **`+1.9%`** | `98.50% / 97.60%` |

> \*表注：`n=200k > 50k` 时跳过 `scalar_fp32` 参考集构建，`ref_hits` 由随后执行的 `neon_fp32` 填充，因此 `scalar_fp32` 的 `top1/top5` 显示 `0%` 属基准脚本顺序占位而非精度问题。
>
> **与 A5（LLM decode）交叉对照结论**：在完全相同的 `DMC = 1848 MHz` 锁频条件下，4×A76 `VectorIndex` 扫库实测 `dmc_load = 82.20%–84.93%`、**DRAM 带宽稳定达到 `24.31–25.11 GB/s`**（与 `eff_bw_gbs` 偏差 `<2%`）；而 **A5 中 RKLLM `Qwen2.5-1.5B` decode 仅打到 `dmc_load = 53.57%`、`15.84 GB/s`**。这直接证明 **LPDDR4X 全局 DRAM 并非 LLM decode 的瓶颈**——decode 的吞吐上限位于 **NPU 侧访存通路 / 权重搬运与算子串行化路径**，而非 DRAM 物理带宽本身。

**结论**：单核 A76 已受单核访存延迟限制（`11.4–15.9 GB/s`）；扩至 2 核 A76 即突破 `21.8–23.9 GB/s`，4 核 A76 达到 **`23.92–25.27 GB/s`**（达 LPDDR4X 理论峰值 `29.568 GB/s` 的 **85.5%**，超越 20 GB/s 经验上限）。20 万条 512 维 INT8 向量全库扫描仅需 **`4.31–4.33 ms`**。

---

### 2.5 B4：内核调度事件并入 Perfetto Trace 与 `rknpu/load` 非 root 降级

数据源：[b4_nonroot_fallback.log](../../outputs/m11/b4_nonroot_fallback.log)、[b4_trace_cmd_head.log](../../outputs/m11/b4_trace_cmd_head.log)、[b4_qos_capture.log](../../outputs/m11/b4_qos_capture.log)、[b4_merge.log](../../outputs/m11/b4_merge.log)、[b4_miss_frame_case_study.log](../../outputs/m11/b4_miss_frame_case_study.log)、[b4_kernel_aligned_trace.json](../../outputs/m11/b4_kernel_aligned_trace.json)

- **非 root 降级验证**：不带 `sudo` 执行 `ev_probe --create-shm --interval-ms 20 --duration-ms 1000 --shm /ev_b4_nonroot`，打印一次 `WARN: SoCProbe cannot read /sys/kernel/debug/rknpu/load (Permission denied); degrading gracefully with NPU core load counters disabled`，跳过 `NPU_C*_Pct` 计数（`npu_load_valid=false`），完整采集 `50` 样本，`single_core_cpu_pct=0.6017%`，**退出码 `0`**。
- **用户态 `trace_marker` + 内核 ftrace 对齐**：使用 `sudo trace-cmd record -C mono -e sched:sched_switch -e sched:sched_wakeup` 与 `ev_qos_bench --mode policy_b --duration-s 15 --trace-marker` 同源 `CLOCK_MONOTONIC` 抓包（共 `606,799` 行 ftrace、`4,192` 条 `FlightRecorder` 事件）。经兼容 `trace-cmd 2.9.1` 紧凑格式的 [to_perfetto.py](../tools/to_perfetto.py) 合并后生成 **`b4_kernel_aligned_trace.json`**（`1,362` 条用户态事件 + **`40,000 / 94,366`** 条内核调度事件 → **`41,375`** 条 `traceEvents`；**注：Perfetto JSON 因体积截断仅合并了 `40,000 / 94,366` 条内核事件**）。
- **B4-1 全窗口 `miss25` 分布统计（解析 100% 原始 ftrace：`94,402` 行、`93,978` 条调度事件、`39,700` 条 RT worker 匹配事件）**：

数据源：[b4_miss_distribution.json](../../outputs/m11/b4_miss_distribution.json)、[b4_miss_distribution.log](../../outputs/m11/b4_miss_distribution.log)、[analyze_m11_b4.py](../scripts/analyze_m11_b4.py)（对照 `a3_qos_repeated.csv` 中 `solo_rt_2core` `run_p50_ms` 中位数 = **`16.640 ms`**，覆盖窗口内全部 **`25/25`** 帧 `miss25` / 总 `180` 帧）。

| 指标（全窗口 `n=25` `miss25` 帧） | `min` (ms) | **`p50` (ms)** | **`p90` (ms)** | `max` (ms) | 说明 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `E2E_Frame` 总耗时 | `25.010` | `27.896` | `32.586` | `34.292` | `>25 ms` 超时帧 |
| `NPU_Run` 总耗时 | `23.009` | `25.901` | `30.649` | `32.337` | 含正常推理耗时（~`16.64 ms`）与超额等待 |
| **超额 NPU 等待**（`NPU_Run - 16.640`） | `6.369` | **`9.261`** | **`14.009`** | `15.697` | 超出 `solo_rt_2core` 基线的额外 NPU 排队/竞争延迟 |
| **`D` 态不可中断等待** | `22.431` | `25.621` | `29.874` | `31.911` | ioctl 正常推理 + 队列阻塞总计（不可等同于纯阻塞） |
| **CPU 实际运行（`RUNNING`）** | `1.868` | `2.151` | `2.479` | `2.588` | 预处理 + 后处理 |
| **可运行抢占等待（`RUNNABLE`）** | `0.186` | **`0.319`** | **`0.393`** | `0.429` | 抢占次数 `p50=0, p90=1, max=3` |

- **典型案例复核（`frame_id = 701`，`ev-npu:10667`，`CPU4`, `SCHED_FIFO 50`）**：`E2E_Frame = 34.292 ms`、`NPU_Run = 32.337 ms`（其中正常推理约 `16.640 ms`，**超额 NPU 等待 = `15.697 ms`**）、`D` 态总计 `31.911 ms`、`RUNNING = 2.098 ms`、`RUNNABLE = 0.283 ms`（`1` 次被抢占）。

**修正后的直接结论**：不可再表述为“`93.1%` 来自队列阻塞”（因为 `D` 态同时包含了 `~16.64 ms` 的正常 NPU 推理执行时间）。全窗口 `25` 个 `miss25` 帧数据一致表明：超时帧的**超额延迟主体来自超额 NPU 等待（`p50 = 9.261 ms`, `p90 = 14.009 ms`, `max = 15.697 ms`）**，而 **CPU 抢占等待极小（`RUNNABLE` `p50 = 0.319 ms`, `p90 = 0.393 ms`）**。

---

### 2.6 B5：GitHub Actions CI 工作流

数据源：[ci.yml](../.github/workflows/ci.yml)、[b5_ci_linux_check.log](../../outputs/m11/b5_ci_linux_check.log)、[b5_ci_local_check.log](../../outputs/m11/b5_ci_local_check.log)

- 已新增 `.github/workflows/ci.yml`，包含 `host-x86_64`（Release `-Werror`、ASan/LSan `detect_leaks=1`、TSan 并发子集）与 `cross-aarch64`（`aarch64-linux-gnu-g++` Release `-Werror`、`EV_ENABLE_NEON=ON`）两个 Job，并显式打印因 `-DEV_BUILD_RK3588=OFF -DEV_BUILD_IPC=OFF -DEV_BUILD_RKLLM=OFF` 跳过的硬件依赖目标与集成测试。
- **Linux 等价命令板端实测**：`-DEV_BUILD_RK3588=OFF -DEV_BUILD_IPC=OFF -DEV_BUILD_RKLLM=OFF -DEV_BUILD_TESTS=ON -DCMAKE_CXX_FLAGS="-Werror"` 构建 **0 警告**，**`16/16` CTest 通过（`3.90 sec`，退出码 `0`）**。
- **说明**：Mac 本地（AppleClang）无 `sys/epoll.h` 与 `SOCK_CLOEXEC`，故 macOS 本地验证失败（记录于 [b5_ci_local_check.log](../../outputs/m11/b5_ci_local_check.log)），实际 CI runner 为 `ubuntu-latest`。

---

## 3. M12 — 事件驱动多模态网关（C1–C8，含审计整改与最终验收）

> **评测视频声明**：验收回放视频 `m12_events_1080p.h264`（`1920×1080 @ 60 FPS`, `5,280` 帧, `88.0 s`, `-g 60 -bf 0`, SHA-256 `0642c5fd...e232`）是由 `scripts/make_m12_event_video.py` **基于 COCO `val2017` 静态裁剪图合成的确定性视频**（非真实监控连续拍摄视频），用于可复现的规则引擎、延迟分段与多模态链路回归验证。

### 3.1 最终构建与 Sanitizer 门禁（M12 收尾）

数据源：[c7_build_and_ctest_final.log](../../outputs/m12/c7_build_and_ctest_final.log)、[tsan_mali.supp](../../outputs/m12/c7_tsan_recheck.log)

| 构建目录 / 门禁项 | 构建参数与编译选项 | CTest 范围与结果 | 总耗时 | 原始日志 |
| :--- | :--- | :---: | :---: | :--- |
| **Release** (`/home/cat/edgeinfer-ws/build_rel`) | `-DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS="-Werror"`（`EV_BUILD_RK3588/IPC/RKLLM=ON`） | **`19/19` 通过**（0 警告） | `4.18 sec` | [c7_build_and_ctest_final.log](../../outputs/m12/c7_build_and_ctest_final.log) |
| **ASan / LSan** (`/home/cat/edgeinfer-ws/build_asan`) | `-DEV_ENABLE_ASAN=ON`，`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1:exitcode=66` | **`19/19` 通过**（0 泄漏） | `102.04 sec` | [c7_build_and_ctest_final.log](../../outputs/m12/c7_build_and_ctest_final.log) |
| **TSan** (`/home/cat/edgeinfer-ws/build_tsan`) | `-DEV_ENABLE_TSAN=ON`，`TSAN_OPTIONS=halt_on_error=1:exitcode=66:suppressions=tsan_mali.supp`（屏蔽闭源 `libmali.so.1` 退出线程泄漏） | **`11/11` 通过**（0 data race） | `20.00 sec` | [c7_build_and_ctest_final.log](../../outputs/m12/c7_build_and_ctest_final.log) |

---

### 3.2 主指标口径统一、9 段延迟分解与 MPP 低延迟 A/B

数据源：[c1_latency_baseline.log](../../outputs/m12/c1_latency_baseline.log)、[c1_latency_lowlat.log](../../outputs/m12/c1_latency_lowlat.log)、[c7_gateway_acceptance.log](../../outputs/m12/c7_gateway_acceptance.log)、[c1_rtsp_ffprobe.log](../../outputs/m12/c1_rtsp_ffprobe.log)

- **主指标定义**：统一以 **`pipe_e2e_ms`** 为网关主延迟指标（从 H.264 码流包送入 `MppDecoder` 起算，经 `NpuPool`、`ByteTracker`、`EventEngine`、`RGA3 copy_nv12`、`OsdDrawer`、`MppEncoder` 至 `RtspPublisher` 发送完成的端到端壁钟延迟，与 `ev_qos_bench` 口径对齐说明边界）。**`infer_e2e_ms`**（`preprocess + NPU_Run + postprocess`）仅作为分段子指标与 EWMA 限流反馈输入，不替代主指标。
- **RTSP 出流核验**：`ffprobe` 实测 `codec_name=h264, width=1920, height=1080, r_frame_rate=60/1`；`frames_in=5280, frames_out=5279, rt_fps=60.023–60.048`，0 编解码错误。

#### 9 段延迟分解与低延迟 MPP 配置 A/B（`DMC=1848 / NPU=1000 MHz`, `llm_enabled=false`）

| 阶段 / 指标 | Baseline `dec_imm=0, buf=24` (`p50 / p99`, ms) | Low-Lat A/B `dec_imm=1, buf=12` (`p50 / p99`, ms) | 最终验收 (`dec_imm=1, buf=12`, `p50 / p99`, ms) | 说明 |
| :--- | :---: | :---: | :---: | :--- |
| **`decode`**（packet → frame） | `16.726 / 16.883` | `16.724 / 16.892` | **`16.688 / 16.836`** | 视频 `-bf 0`，`16.67 ms` 为 60 FPS 单帧周期下限 |
| `pool_q`（入池排队） | `0.112 / 0.144` | `0.112 / 0.143` | `0.112 / 0.144` | 2-worker NpuPool 排队等待 |
| `rga`（1080P→640 letterbox） | `1.881 / 2.047` | `1.886 / 2.054` | `1.887 / 2.032` | RGA3 硬件预处理 |
| **`npu`**（`rknn_run`） | `18.111 / 21.677` | `18.000 / 21.311` | **`18.175 / 22.110`** | `yolov8n_6out_i8` 双核推理 |
| `post`（NEON 解码+NMS） | `0.276 / 0.414` | `0.275 / 0.418` | `0.273 / 0.417` | 零拷贝 NC1HWC2 + NEON |
| `reorder`（保序重排） | `0.139 / 0.172` | `0.139 / 0.168` | `0.138 / 0.169` | `ReorderBuffer` |
| `track_ev`（跟踪+规则引擎） | `0.013 / 0.032` | `0.013 / 0.030` | `0.013 / 0.032` | `ByteTracker + EventEngine` |
| `osd`（RGA 拷贝+绘制） | `1.012 / 1.223` | `0.993 / 1.228` | `1.015 / 1.217` | `RGA3 copy_nv12 + OsdDrawer` |
| **`enc_pub`**（编码+RTSP 发送） | `4.459 / 6.180` | `4.462 / 6.245` | **`4.458 / 6.238`** | `MppEncoder H.264 + RtspPublisher` |
| **分段 `p50` 求和** | `42.729` | `42.604` | `42.759` | 与整帧主指标高度闭合 |
| **主指标 `pipe_e2e`** | `42.462 / 47.607` | `42.094 / 46.907` (`-0.37 / -0.70 ms`) | **`41.474 / 45.984`** | 较旧验收（`41.917 / 49.402`）`p99` 降 `3.42 ms` |
| 子指标 `infer_e2e`（`miss25%`） | `20.085 / 23.676` (`0.398%`) | `19.982 / 23.338` (`0.379%`) | **`20.155 / 24.117`** (`0.568%`) | 对比 `llm_enabled=true` 时 `infer_miss25=6.573%` |
| RGA ROI 裁剪（`crop_rga_ok / fallback / avg`） | `23 / 1 / 3.035 ms` | `23 / 1 / 1.865 ms` | **`23 / 1 / 1.868 ms`** | 避免 uncached NV12 整帧 CPU 读 |

> **关键解释**：`pipe_e2e_p50 ≈ 41.5–42.5 ms` 主要由 `decode`（`16.7 ms` ≈ 60 FPS 单帧周期）+ `npu`（`18.2 ms`）+ `enc_pub`（`4.5 ms`）+ `rga`（`1.9 ms`）+ `osd`（`1.0 ms`）组成。因合成视频本身不含 B 帧（`-bf 0`），开启 `MPP_DEC_SET_IMMEDIATE_OUT=1` 与收紧 `buffer_limit=12` 未改变 `decode_p50` 的单帧物理周期下限，但消除了额外缓冲驻留，`pipe_e2e p50/p99` 仍小幅下降且 `0` 丢帧/错帧，已固化为 `configs/m12_gateway.yaml` 默认值。

---

### 3.3 验收得分、检索干扰库（524 项）、描述质量与误报归因

数据源：[c7_acceptance_score.json](../../outputs/m12/c7_acceptance_score.json)、[c5_distractor_search.json](../../outputs/m12/c5_distractor_search.json)、[c5_distractor_search.log](../../outputs/m12/c5_distractor_search.log)、[c4_desc_eval.md](../../outputs/m12/c4_desc_eval.md)、[c4_events_llm_enabled.jsonl](../../outputs/m12/c4_events_llm_enabled.jsonl)、[c7_intrusion_fp_audit.log](../../outputs/m12/c7_intrusion_fp_audit.log)

#### 事件检测与规则引擎得分（`m12_events_1080p.h264`, 匹配窗口 `[start-15, end+60]`）

| 规则类型 | GT 数 | TP | FP | FN | 召回率 | 误报率 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `intrusion`（`zone_intrusion_a`） | `10` | `8` | `4` | `2` | `80.00%` | — |
| `loitering`（`zone_loiter_b`） | `6` | `4` | `0` | `2` | `66.67%` | `0.00%` |
| `line_crossing`（`gate_line_c`） | `8` | `7` | `1` | `1` | `87.50%` | — |
| **总计** | **`24`** | **`19`** | **`5`** | **`5`** | **`79.17%`** | **`20.83%`** |

#### 入侵类 4 个误报逐条归因（含 1 个越线误报说明）

| `event_id` | 帧号 | `track_id` | 检测类别 (score) | CLIP `top_tag` | 对应 GT | 根因归类 |
| :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| `ev=3` | `275` | `3` | `car` (`0.639`) | `a truck driving` | GT #2 (`car`, `f=240..375`, `000000526392.jpg`) | **`TRACK_ID_SWITCH_BYPASS_DEBOUNCE`**：距 `ev=2 (tid=2, f=255)` 仅 `20` 帧，入区边缘框宽抖动（`301→60 px`）触发 ID 切换，绕过按 `(track_id, rule_id)` 去抖 |
| `ev=5` | `691` | `8` | `truck` (`0.464`) | `a bus on the street` | GT #4 (`bus`, `f=600..735`, `000000095843.jpg`) | **`DETECTOR_CLASS_MISID + TRACK_ID_SWITCH`**：同一辆 `bus` 被 YOLOv8n 误判为 `truck` 且切换 ID（距 `ev=4 tid=4` `72` 帧），CLIP 正确识别为 `bus` |
| `ev=6` | `701` | `10` | `bus` (`0.600`) | `a bus on the street` | GT #4 (`bus`, `f=600..735`, `000000095843.jpg`) | **`TRACK_ID_SWITCH_BYPASS_DEBOUNCE`**：同一辆 `bus` 距 `ev=4 (tid=4, f=619)` `82` 帧、距 `ev=5 (tid=8, f=691)` 仅 `10` 帧再次分裂触发 |
| `ev=11` | `1353` | `25` | `person` (`0.471`) | `a horse in a field` | GT #8 (`horse`, `f=1320..1455`, `000000367818.jpg`) | **`CO_OCCURRENCE_OR_CLASS_MISID`**：距 `ev=10 (tid=24, f=1339, horse)` 仅 `14` 帧，局部细长框（`58.7×210 px`）被检为 `person`，CLIP 仍标注 `horse` |
| `ev=19`* | `4030` | `49` | `car` (`0.407`) | `a truck driving` | GT #18 (`car`, `f=3930..4065`, `000000263594.jpg`) | **`TRACK_ID_SWITCH_BYPASS_DEBOUNCE`**（`line_crossing`）：距 `ev=18 (tid=48, f=3996)` `34` 帧 |

#### 语义检索：24 事件纯库 vs 524 项混入干扰库（500 张互斥 COCO `val2017` 干扰图）

| 检索库规模 | 向量后端 | 查询数 | **Top-1 命中** | **Top-5 命中** | `img_p50` / `txt_p50` (ms) | `search_p50 / p99` (µs) | 原始证据 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `24`（仅事件库，最终验收 `llm=false`） | `NeonDotProdI8` | `24` | `11/24` (`45.83%`) | `21/24` (`87.50%`) | `93.81 / 17.57` | `179.08 / —` | [c7_acceptance_score.json](../../outputs/m12/c7_acceptance_score.json) |
| `24`（仅事件库，旧版 `llm=true` CPU 裁剪） | `NeonDotProdI8` | `24` | `16/24` (`66.67%`) | `22/24` (`91.67%`) | `90.x / 18.12` | `186.66 / —` | 历史基线留档 |
| **`524`**（`24` 事件 + **`500` 互斥 COCO 干扰图**） | `NeonDotProdI8` | `24` | **`2/24` (`8.33%`)** | **`12/24` (`50.00%`)** | `90.82 / 20.57` | **`327.24 / 349.12`** | [c5_distractor_search.json](../../outputs/m12/c5_distractor_search.json) |
| **`524`**（`24` 事件 + **`500` 互斥 COCO 干扰图**） | `NeonFp32` | `24` | `2/24` (`8.33%`) | `13/24` (`54.17%`) | `90.82 / 20.57` | — | [c5_distractor_search.json](../../outputs/m12/c5_distractor_search.json) |

> **关键发现**：仅在 24 条事件内评测会严重高估真实检索指标（`87.5–91.7%` Top-5）。混入 500 张真实 COCO 干扰图后，`Top-1` 跌至 `8.33%`、`Top-5` 跌至 `50.00%`（`fp32` 为 `54.17%`，`i8dot` 仅差 1 条）。主因在于 24 条查询为泛化类别短语（如 `"a car driving on the road"`），在 COCO 干扰库中存在大量语义等价的高分辨率真图；且 `hyb_norm` 在 M11 A2 1k 库上本身相对 `fp16` 有约 `9.5 pp` `R@1` 损失。

#### 描述质量抽样对比（10 条：Qwen2.5-0.5B vs 模板 + CLIP 标签）

完整 10 条并列输出见 [c4_desc_eval.md](../../outputs/m12/c4_desc_eval.md)。
- **事实结论**：10 条抽样中，**6/10 条直接复述 prompt 已知字段**（`3.9–4.9 s/条`）；其余改写中 **`ev=17` 幻觉出“人行横道”并漏掉 `person`、`ev=19` 幻觉出“线圈”**；**无任何可验证的新增视觉信息增量**。
- **架构决策**：将 LLM 设为**可选开关**（`multimodal.llm_enabled: false` 为默认值）：
  - `llm_enabled: true`（历史基线）：`vlm_e2e_p50 = 3,988.82 ms`、`infer_miss25 = 6.573%`、`cpu_pct = 26.4%`。
  - **`llm_enabled: false`（最终默认，CLIP + 模板）**：**`vlm_e2e_p50 = 98.75 ms`（`p99 = 125.64 ms`，快 `40.4x`）**、**`infer_miss25 = 0.568%`**、`cpu_pct = 19.135%`。

---

### 3.4 FD 句柄审计（`before=3 → after=7`）

数据源：[c7_fd_audit.log](../../outputs/m12/c7_fd_audit.log)（经 `ss -axnp` 与 `strace -e trace=socket,openat -f` 实测取证）

| FD | 目标路径 / Socket | 创建时机与归属 | 性质判定 |
| :---: | :--- | :--- | :--- |
| `fd=10` | `socket:[55102]`（`AF_UNIX SOCK_DGRAM`, 对端 inode `33833`） | `librockchip_mpp` 初始化期间触发 glibc `syslog()` 连接 `/run/systemd/journal/dev-log` | **glibc 进程级单例**（非泄漏） |
| `fd=11` | `/dev/dma_heap/system-uncached` | `librockchip_mpp` 缓冲池分配器初始化 | **厂商 SDK 进程级单例**（非泄漏） |
| `fd=20` | `/dev/dri/card1` | `librknnrt` DRM NPU 后端初始化 | **厂商 SDK 进程级单例**（非泄漏） |
| `fd=41` | `/dev/rga` | `librga` 首次调用 `improcess()` | **厂商 SDK 进程级单例**（非泄漏） |

> 本项目自行打开的全部 FD（`parent_ipc socketpair fd=3`、`SoCProbe fd=4..9`、`mpp_service fd=12/48`、全部 DMA-BUF 帧句柄、`dma_heap-dma32 fd=24/34`、RTSP/MQTT TCP socket）均在退出前干净关闭；**业务代码 0 FD 泄漏**。

---

### 3.5 30 分钟稳定性长测（`run_m12_soak_30m.sh 1800`）

数据源：[c7_soak_30m_monitor.csv](../../outputs/m12/c7_soak_30m_monitor.csv)、[c7_soak_30m.log](../../outputs/m12/c7_soak_30m.log)、[devfreq-restore-m12.log](../../outputs/m12/devfreq-restore-m12.log)（默认 `ondemand` 调频，`loop=true`, `dec_imm=1, dec_buf=12, llm_enabled=false`）

| 指标 | `t = 0 s` | `t = 901 s` | `t = 1803 s` | 变化 / 备注 |
| :--- | :---: | :---: | :---: | :--- |
| **`parent_rss_kb`** | `91,480` | `97,748` | `103,364` | `+11.61 MiB`（`~0.39 MiB/min`，主因为 11 个 `std::vector<double>` 逐帧延迟缓冲：`11 × 8 B × 108,807 ≈ 9.13 MiB`） |
| **`parent_fds`** | `67` | `67` | `69` | `+2`（`t=1202 s` 循环切换），退出后归回 **`before=3 → after=7`**（4 个单例） |
| **`child_rss_kb`** | `278,528` | `283,644` | `284,612` | `+5.94 MiB`（收敛趋平：前 3 min `+2.2 MiB`，后 10 min 仅 `+0.76 MiB`；含 `494` 条向量与 JSON 存储） |
| **`child_fds`** | `24` | `24` | `24` | **`Δ = 0`**（全程恒定） |
| **SoC 温度（°C）** | `37.0` | `38.8` | `37.9` | 峰值 `38.8 °C`，无热降频 |
| **`mm_events`（累计）** | `4` | `252` | `494` | `494/494` 投递与 ACK、`0` 丢弃、`0` 错误、`494` MQTT 发送 |
| **`/dev/shm/ev_*` 计数** | `1` | `1` | `1` | 运行中仅 `/ev_gateway_soak`，退出后 **`0`** |

- **汇总性能**（`wall_s = 1814.669 s`, `frames_in/out = 108,807 / 108,806`, **`rt_fps = 60.004`**）：
  - 主指标 **`pipe_e2e p50/p99 = 43.335 / 47.539 ms`**（`ondemand` 调频）；子指标 `infer_e2e p50/p99 = 21.003 / 24.426 ms`（**`infer_miss25_pct = 0.375%`**）；`cpu_pct = 20.775%`。
  - 9 段明细（`p50/p99`, ms）：`decode=16.724/16.883`、`pool_q=0.118/0.153`、`rga=1.937/2.069`、`npu=18.977/22.401`、`post=0.280/0.426`、`reorder=0.145/0.177`、`track_ev=0.014/0.031`、`osd=1.122/1.435`、`enc_pub=4.492/6.456`。
  - RGA ROI 裁剪：`crop_rga_ok = 474`、`crop_cpu_fallback = 20`（`95.95%` 硬件路径，`crop_avg_ms = 2.164 ms`）；`mm_avg_e2e_ms = 101.500 ms`。
- **优雅退出核验**：`SOAK_SIGINT_EXIT=0`、`LEFTOVER_PROCS=` 空、`shm_ev_count=0`、`devfreq` 与测前完全一致。

---

### 3.6 `devfreq` 与系统库核验

- **测前/测后核对**（[devfreq-before-m12.log](../../outputs/m12/devfreq-before-m12.log) vs [devfreq-restore-m12.log](../../outputs/m12/devfreq-restore-m12.log)）：
  - `dmc`: `gov=dmc_ondemand cur=528000000 min=528000000 max=1848000000`、`dmc_poll=50` ✅
  - `fdab0000.npu`: `gov=rknpu_ondemand cur=1000000000 min=300000000 max=1000000000` ✅
  - `fb000000.gpu`: `gov=simple_ondemand cur=1000000000 min=1000000000 max=1000000000` ✅
- `/dev/shm/ev_*` 残留：`0` ✅
- 系统 `/lib/librknnrt.so`（v1.5.0）SHA-256：`c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`（未改动）✅
