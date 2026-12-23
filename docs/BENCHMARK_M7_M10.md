# EdgeVision-RK M7–M10 基准测试记录

## 1. M7 原生零拷贝输出、ARMv8.2 NEON 后处理与 YOLOv8n-seg 三后端掩码加速

### 1.1 测试环境与锁频基线

| 项目 | 实测配置 / 状态 | 原始日志 |
| :--- | :--- | :--- |
| **硬件与内核** | LubanCat 4 (`RK3588S`), `Linux 5.10.160 #16 SMP aarch64`, `RKNPU driver v0.9.8` | [env-baseline.log](../../outputs/m7/env-baseline.log) |
| **推理运行时** | `librknnrt.so v2.3.2` (`sha256: d31fc19c85b85f6091b2bd0f6af9d962d5264a4e410bfb536402ec92bac738e8`, 隔离路径 `/home/cat/edgeinfer-ws/runtimes/rknn2`) | [m7_models_manifest.json](../models/m7_models_manifest.json) |
| **系统库保护** | `/lib/librknnrt.so v1.5.0` 未改动 (`sha256: c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`) | [env-baseline.log](../../outputs/m7/env-baseline.log) |
| **OpenCL 设备** | `Mali-G610 r0p0` (`arm_release_ver: g13p0-01eac0, rk_so_ver: 6`, `opencl_fp16=1`) | [table_b_seg.log](../../outputs/m7/table_b_seg.log) |
| **压测锁频状态** | `dmc=1848 MHz`, `fdab0000.npu=1000 MHz`, `fb000000.gpu=1000 MHz` (`performance`) | [devfreq-locked.log](../../outputs/m7/devfreq-locked.log) |
| **测后频率恢复** | `dmc_ondemand` (`528–1848 MHz`) / `rknpu_ondemand` (`300–1000 MHz`) / `simple_ondemand` (`300–1000 MHz`) | [devfreq-restore.log](../../outputs/m7/devfreq-restore.log) |

### 1.2 构建与 Sanitizer 门禁

| 构建 / 检查项 | 编译与运行范围 | 结果 | 备注 / 日志 |
| :--- | :--- | :--- | :--- |
| **Release** | `-Wall -Wextra -Werror`, CTest 全量 | `13/13` 通过 | 0 编译告警 |
| **ASan / LSan** | `detect_leaks=1`, CTest (`13/13`) + 板端 E2E `det` 30 轮 + `seg` 20 轮（含 OpenCL 销毁） | `13/13` + E2E 通过，0 泄漏 | [asan_det.log](../../outputs/m7/asan_det.log), [asan_seg.log](../../outputs/m7/asan_seg.log) |
| **TSan** | CTest 并发与内核测试 | `12/13` 通过 | `test_mask_kernels` 断言全通过且业务代码 0 data race；仅闭源未插桩 `libmali.so.1` 内部线程退出时报 `thread leak` 告警 |

### 1.3 31 张真实 COCO 图像端到端一致性校验（Baseline vs Zero-Copy NEON）

| 模型 | 图像数 | Baseline 检测数 | Candidate 检测数 | 数量偏差 | 全局最小 IoU | 最大置信度差值 | 原始证据 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `yolov8n_i8.rknn` | 31 | 161 | 161 | 0 | `0.999998` | `0.0` | [parity_31_i8.json](../../outputs/m7/parity_31_i8.json), [parity_31_i8.log](../../outputs/m7/parity_31_i8.log) |
| `yolov8n_fp16.rknn` (`--raw-fp16`) | 31 | 168 | 168 | 0 | `0.999998` | `0.0` | [parity_31_fp16.json](../../outputs/m7/parity_31_fp16.json), [parity_31_fp16.log](../../outputs/m7/parity_31_fp16.log) |

### 1.4 Table A：YOLOv8n 输出通路与 3-Core NPU 池对比

数据源：[table_a_det.log](../../outputs/m7/table_a_det.log)、[table_a_pool.log](../../outputs/m7/table_a_pool.log)

#### 单核 DET（`bus.jpg`, `dets=5`）

| 量化 | 组别 | 变体 | `iters` | `after_sum` / `after_conf` | `run_p50` (ms) | `run_p99` (ms) | `out_p50` (ms) | `out_p99` (ms) | `post_p50` (ms) | `post_p99` (ms) | `total_p50` (ms) | `total_p99` (ms) | `fps` | `cpu_pct` |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| INT8 | — | `outputs_get_default` | 200 | 8036 / 40 | 19.742 | 24.896 | 3.131 | 3.428 | 2.213 | 2.280 | 24.773 | 30.238 | 39.420 | 36.687% |
| INT8 | — | `zerocopy_nc1hwc2_scalar` | 200 | 8036 / 40 | 19.996 | 25.281 | 0.185 | 0.295 | 16.717 | 23.080 | 37.188 | 48.281 | 25.503 | 58.087% |
| INT8 | — | `zerocopy_nc1hwc2_neon` | 200 | 8036 / 40 | 19.591 | 24.739 | 0.249 | 0.292 | 1.415 | 1.508 | 21.130 | 26.466 | **45.467** | 25.675% |
| FP16 | 默认 float 输出 | `outputs_get_default` | 60 | 51 / 42 | 91.925 | 94.463 | 11.123 | 11.571 | 0.194 | 0.314 | 102.305 | 106.097 | 9.819 | 68.585% |
| FP16 | 默认 float 输出 | `zerocopy_nc1hwc2_scalar` | 60 | 51 / 42 | 96.383 | 187.969 | 0.323 | 0.888 | 0.406 | 1.709 | 97.107 | 188.698 | 9.637 | 69.408% |
| FP16 | 默认 float 输出 | `zerocopy_nc1hwc2_neon` | 60 | 51 / 42 | 97.437 | 188.299 | 0.323 | 0.930 | 0.215 | 0.860 | 98.001 | 188.840 | 8.764 | 72.398% |
| FP16 | `--raw-fp16` | `outputs_get_default` | 60 | 51 / 42 | 94.007 | 107.060 | 5.622 | 5.775 | 0.267 | 0.343 | 99.417 | 118.207 | 9.924 | 68.331% |
| FP16 | `--raw-fp16` | `zerocopy_nc1hwc2_scalar` | 60 | 51 / 42 | 97.113 | 162.239 | 0.323 | 0.888 | 0.405 | 1.681 | 97.841 | 164.809 | 9.198 | 70.910% |
| FP16 | `--raw-fp16` | `zerocopy_nc1hwc2_neon` | 60 | 51 / 42 | 96.906 | 121.608 | 0.343 | 0.358 | 0.214 | 0.241 | 97.464 | 122.082 | **10.186** | 67.508% |

单帧 Parity（`table_a_det.log`）：INT8 `zc_scalar_vs_base` `min_iou=1.000000`、`zc_neon_vs_base` `min_iou=0.999999`；FP16 两组 `zc_scalar_vs_base` 与 `zc_neon_vs_base` 均为 `min_iou=1.000000`；`max_score_diff` 均为 `0.000000`。

#### 3-Core NPU Pool（`workers=3`）

| 量化 | 变体 | `iters` | `fps` | `out_p50` (ms) | `post_p50` (ms) | `frame_p50` (ms) | `frame_p99` (ms) | `cpu_pct` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| INT8 | `outputs_get_scalar` | 300 | 132.506 | 2.537 | 1.539 | 22.087 | 27.208 | 99.954% |
| INT8 | `zerocopy_nc1hwc2_neon` | 300 | **152.482** (+15.1%) | 0.188 | 1.137 | 19.241 | 24.349 | 66.939% (-33.0 pp) |
| FP16 | `outputs_get_scalar` | 90 | 26.997 | 5.641 | 0.267 | 106.181 | 172.087 | 211.088% |
| FP16 | `zerocopy_nc1hwc2_neon` | 90 | **29.351** (+8.7%) | 0.252 | 0.203 | 101.510 | 107.625 | 212.693% |

### 1.5 Table B：YOLOv8n-seg 掩码合成三后端性能与精度

数据源：[table_b_seg.log](../../outputs/m7/table_b_seg.log)、[table_b_seg_i8.csv](../../outputs/m7/table_b_seg_i8.csv)、[table_b_seg_fp16.csv](../../outputs/m7/table_b_seg_fp16.csv)

- **端到端摘要**：
  - INT8（`dets=4`）：`run_p50=26.593 ms`, `sync_p50=0.416 ms`, `post_p50=0.769 ms`, `proto_unpack_p50=6.556 ms`, `mask_neon_p50=12.970 ms`
  - FP16（`dets=5`）：`run_p50=119.477 ms`, `sync_p50=1.051 ms`, `post_p50=0.459 ms`, `proto_unpack_p50=8.249 ms`, `mask_neon_p50=12.405 ms`

#### INT8（`yolov8n_seg_i8.rknn`）

| `N` | 后端 | 模式 | `total_p50` (ms) | `compute_p50` (ms) | `dispatch_p50` (ms) | `cos` | `iou` |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | `scalar` | `full` | 1.8897 | 1.8897 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `neon` | `full` | 0.4567 | 0.4567 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `opencl` (`half4`) | `full` | 1.4583 | 0.1479 | 1.3118 | 1.0000 | 0.9996 |
| 1 | `scalar` | `roi` | 1.5312 | 1.5312 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `neon` | `roi` | **0.0467** | 0.0467 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `scalar` | `full` | 9.4040 | 9.4040 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `neon` | `full` | 1.3046 | 1.3046 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `opencl` (`half4`) | `full` | 1.8955 | **0.6482** | 1.2564 | 1.0000 | 0.9995 |
| 5 | `scalar` | `roi` | 1.8526 | 1.8526 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `neon` | `roi` | **0.5740** | 0.5740 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `scalar` | `full` | 28.9162 | 28.9162 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `neon` | `full` | 4.0441 | 4.0441 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `opencl` (`half4`) | `full` | 4.3434 | **2.1296** | 2.2374 | 1.0000 | 0.9995 |
| 15 | `scalar` | `roi` | 5.8515 | 5.8515 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `neon` | `roi` | **1.8246** | 1.8246 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `scalar` | `full` | 57.7904 | 57.7904 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `neon` | `full` | 6.8327 | 6.8327 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `opencl` (`half4`) | `full` | 7.7233 | **4.3973** | 3.3004 | 1.0000 | 0.9994 |
| 30 | `scalar` | `roi` | 11.4301 | 11.4301 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `neon` | `roi` | **3.5588** | 3.5588 | 0.0000 | 1.0000 | 1.0000 |

#### FP16（`yolov8n_seg_fp16.rknn`）

| `N` | 后端 | 模式 | `total_p50` (ms) | `compute_p50` (ms) | `dispatch_p50` (ms) | `cos` | `iou` |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | `scalar` | `full` | 1.9010 | 1.9010 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `neon` | `full` | 0.4731 | 0.4731 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `opencl` (`half4`) | `full` | 1.0240 | 0.1508 | 0.8737 | 1.0000 | 0.9991 |
| 1 | `scalar` | `roi` | 0.2774 | 0.2774 | 0.0000 | 1.0000 | 1.0000 |
| 1 | `neon` | `roi` | **0.0350** | 0.0350 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `scalar` | `full` | 9.4632 | 9.4632 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `neon` | `full` | 1.2643 | 1.2643 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `opencl` (`half4`) | `full` | 1.8789 | **0.6594** | 1.2128 | 1.0000 | 0.9994 |
| 5 | `scalar` | `roi` | 1.8570 | 1.8570 | 0.0000 | 1.0000 | 1.0000 |
| 5 | `neon` | `roi` | **0.5792** | 0.5792 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `scalar` | `full` | 29.2913 | 29.2913 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `neon` | `full` | 4.0229 | 4.0229 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `opencl` (`half4`) | `full` | 4.4256 | **2.1734** | 2.2242 | 1.0000 | 0.9994 |
| 15 | `scalar` | `roi` | 5.8877 | 5.8877 | 0.0000 | 1.0000 | 1.0000 |
| 15 | `neon` | `roi` | **1.8366** | 1.8366 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `scalar` | `full` | 58.6946 | 58.6946 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `neon` | `full` | 6.8362 | 6.8362 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `opencl` (`half4`) | `full` | 7.8421 | **4.5227** | 3.3403 | 1.0000 | 0.9994 |
| 30 | `scalar` | `roi` | 11.4861 | 11.4861 | 0.0000 | 1.0000 | 1.0000 |
| 30 | `neon` | `roi` | **3.5763** | 3.5763 | 0.0000 | 1.0000 | 1.0000 |

### 1.6 Table C：300 帧 1080P H.264 真实目标视频全链路回放

数据源：[table_c_replay.log](../../outputs/m7/table_c_replay.log)（输入 `/home/cat/edgeinfer-ws/assets/video/coco_real_1080p.h264`，链路 `MppDecoder -> RGA3 -> NpuPool`）

| `workers` | `frames` | 变体 | `fps` | `prep_p50` (ms) | `run_p50` (ms) | `out_p50` (ms) | `post_p50` (ms) | `e2e_p50` (ms) | `e2e_p99` (ms) | `cpu_pct` |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 3 | 300 | `outputs_get_scalar` | 119.879 | 1.881 | 18.779 | 2.597 | 1.474 | 24.960 | 29.817 | 99.274% |
| 3 | 300 | `zerocopy_nc1hwc2_neon` | **135.354** (+12.9%) | 1.823 | 18.272 | 0.190 | 1.128 | 21.600 | 26.621 | 72.244% (-27.0 pp) |
| 1 | 150 | `outputs_get_scalar` | 35.946 | 1.985 | 20.861 | 3.293 | 1.964 | 27.465 | 32.261 | 39.903% |
| 1 | 150 | `zerocopy_nc1hwc2_neon` | **41.301** (+14.9%) | 1.952 | 21.138 | 0.255 | 1.379 | 24.586 | 28.272 | 31.518% (-8.4 pp) |

---

## 2. M8 ONNX 图手术、CLIP-ViT-B/32 混合量化与 ARMv8.2 DotProd 向量检索

### 2.1 测试环境、Sanitizer 门禁与系统保护

| 项目 | 实测配置 / 结果 | 原始日志 / 证据 |
| :--- | :--- | :--- |
| **硬件与隔离运行时** | LubanCat 4 (`RK3588S`)，`librknnrt.so v2.3.2`（`sha256: d31fc19c85b85f6091b2bd0f6af9d962d5264a4e410bfb536402ec92bac738e8`，隔离路径 `/home/cat/edgeinfer-ws/runtimes/rknn2`）；Vector Index 能力探测 `native_fp16=1`、`native_dotprod=1` | [m8_models_manifest.json](../models/m8_models_manifest.json), [vector_index_bench.log](../../outputs/m8/vector_index_bench.log) |
| **系统库保护** | `/lib/librknnrt.so`（v1.5.0）未改动（`sha256: c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`） | [devfreq-restore.log](../../outputs/m8/devfreq-restore.log) |
| **测后频率恢复** | `dmc`: `dmc_ondemand` (`cur=528000000`, `528–1848 MHz`)；`fdab0000.npu`: `rknpu_ondemand` (`cur=1000000000`, `300–1000 MHz`)；`fb000000.gpu`: `simple_ondemand` (`cur=300000000`, `300–1000 MHz`)（`2026-12-23T14:13:22+08:00`） | [devfreq-restore.log](../../outputs/m8/devfreq-restore.log) |
| **`test_vector_index` 门禁** | Release（`-Wall -Wextra -Werror`）、ASan、TSan 均通过（含边界校验、`M=256/2048` 精度一致性与 4 线程并发查询） | [test_vector_index.cpp](../tests/test_vector_index.cpp) |
| **`ev_clip_bench` ASan/LSan** | 板端 `vit_ab` 31 张图像 + 15 条文本查询（`CLIP_TEXT run_p50=21.728 ms`, `VIT hybrid run_p50=99.1658 ms`）通过，0 内存泄漏 | [asan_clip.log](../../outputs/m8/asan_clip.log) |

### 2.2 Table 2.1：YOLOv8n ONNX 图手术四路对比（1-Core DET & 3-Core POOL）

数据源：[m8_part_a_surgery.log](../../outputs/m8/m8_part_a_surgery.log)、[m8_part_a_6out.log](../../outputs/m8/m8_part_a_6out.log)、[yolov8n_surgery_manifest.json](../../outputs/m8/yolov8n_surgery_manifest.json)、[m8_models_manifest.json](../models/m8_models_manifest.json)

图手术与构建配置（RKNN Toolkit2 `2.3.2`, `asymmetric_quantized-8`, `normal`, `channel`）：
- `yolov8n_maxhead_i8.rknn`（`4,298,699` B）：将 3 个 `Clip(ReduceSum, 0, 1)` 分支（输出 `331` / `350` / `369`）替换为 `ReduceMax(axis=1, keepdims=1)`。
- `yolov8n_maxhead_hybrid_i8.rknn`（`4,517,131` B）：在 `maxhead` 图上仅将 3 个内部异常值卷积输出（`/model.22/cv3.{0,1,2}/cv3.{0,1,2}.1/conv/Conv_output_0`）固定为 `float16`，全部 9 个网络输出仍保持 INT8 `NC1HWC2`。
- `yolov8n_6out_i8.rknn`（`4,293,303` B）：直接裁剪 3 个 `score_sum` 分支，保留 6 个纯 NPU 输出（3×`boxes` + 3×`scores`），由 NEON `scan_i8_nc1hwc2_c2_16_neon` 完成 80 类归约。

#### 单核 DET（`iters=200`, `dets=5`, `after_conf=40`）

| 模型 | 变体 | `after_sum` | `run_p50` (ms) | `run_p99` (ms) | `sdk_p50` (ms) | `out_p50` (ms) | `out_p99` (ms) | `post_p50` (ms) | `post_p99` (ms) | `total_p50` (ms) | `total_p99` (ms) | `fps` | `cpu_pct` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `yolov8n_i8.rknn` | `outputs_get_default` | 8036 | 19.901 | 24.532 | 19.896 | 3.192 | 3.253 | 2.212 | 2.399 | 24.759 | 29.970 | 39.598 | 36.327% |
| `yolov8n_i8.rknn` | `zerocopy_nc1hwc2_scalar` | 8036 | 20.241 | 25.693 | 20.238 | 0.276 | 0.325 | 22.561 | 23.227 | 41.319 | 48.513 | 24.414 | 59.514% |
| `yolov8n_i8.rknn` | `zerocopy_nc1hwc2_neon` | 8036 | 19.699 | 24.731 | 19.695 | 0.275 | 0.322 | 1.415 | 1.482 | 21.367 | 26.466 | 44.909 | 26.381% |
| `yolov8n_maxhead_i8.rknn` | `outputs_get_default` | 40 | 33.096 | 38.384 | 33.093 | 1.603 | 2.194 | 0.904 | 1.477 | 35.403 | 41.790 | 28.468 | 55.095% |
| `yolov8n_maxhead_i8.rknn` | `zerocopy_nc1hwc2_scalar` | 40 | 33.020 | 37.932 | 33.016 | 0.112 | 0.196 | 0.368 | 0.626 | 33.449 | 38.597 | 30.064 | 52.341% |
| `yolov8n_maxhead_i8.rknn` | `zerocopy_nc1hwc2_neon` | 40 | 30.869 | 37.114 | 30.865 | 0.111 | 0.185 | 0.182 | 0.282 | 31.109 | 37.409 | 31.962 | 50.742% |
| `yolov8n_maxhead_hybrid_i8.rknn` | `outputs_get_default` | 40 | 35.601 | 40.631 | 35.598 | 1.699 | 2.742 | 0.888 | 1.581 | 38.194 | 44.141 | 26.013 | 54.344% |
| `yolov8n_maxhead_hybrid_i8.rknn` | `zerocopy_nc1hwc2_scalar` | 40 | 33.122 | 40.273 | 33.117 | 0.099 | 0.174 | 0.370 | 0.659 | 33.538 | 40.940 | 29.468 | 48.726% |
| `yolov8n_maxhead_hybrid_i8.rknn` | `zerocopy_nc1hwc2_neon` | 40 | 31.187 | 36.255 | 31.156 | 0.099 | 0.183 | 0.184 | 0.304 | 31.494 | 36.481 | 31.684 | 43.409% |
| `yolov8n_6out_i8.rknn` | `outputs_get_default` | 8400 | 18.497 | 23.609 | 18.494 | 2.381 | 2.437 | 2.087 | 2.123 | 22.953 | 28.033 | 42.967 | 32.795% |
| `yolov8n_6out_i8.rknn` | `zerocopy_nc1hwc2_scalar` | 8400 | 21.113 | 25.331 | 21.109 | 0.169 | 0.226 | 23.175 | 24.193 | 43.143 | 49.270 | 23.679 | 60.728% |
| `yolov8n_6out_i8.rknn` | `zerocopy_nc1hwc2_neon` | 8400 | 20.981 | 24.365 | 20.978 | 0.168 | 0.199 | **1.059** | 1.138 | 22.143 | **25.608** | **45.549** | **25.393%** |

单帧 Parity（4 个模型均满足）：`zc_scalar_vs_base` `min_iou=1.000000`、`zc_neon_vs_base` `min_iou=0.999999`，`max_score_diff=0.000000`（`base_n=5, cand_n=5`）。

#### 3-Core NPU Pool（`workers=3`, `iters=300`）

| 模型 | 变体 | `fps` | `out_p50` (ms) | `post_p50` (ms) | `frame_p50` (ms) | `frame_p99` (ms) | `cpu_pct` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `yolov8n_i8.rknn` | `outputs_get_scalar` | 131.225 | 2.522 | 1.375 | 22.466 | 27.610 | 98.211% |
| `yolov8n_i8.rknn` | `zerocopy_nc1hwc2_neon` | 153.014 | 0.189 | 1.130 | 19.234 | 23.103 | 66.718% |
| `yolov8n_maxhead_i8.rknn` | `outputs_get_scalar` | 92.240 | 1.683 | 0.881 | 32.232 | 38.018 | 155.044% |
| `yolov8n_maxhead_i8.rknn` | `zerocopy_nc1hwc2_neon` | 96.310 | 0.091 | 0.167 | 30.739 | 36.386 | 152.670% |
| `yolov8n_maxhead_hybrid_i8.rknn` | `outputs_get_scalar` | 92.167 | 1.685 | 0.818 | 32.409 | 35.887 | 147.026% |
| `yolov8n_maxhead_hybrid_i8.rknn` | `zerocopy_nc1hwc2_neon` | 98.014 | 0.079 | 0.171 | 30.528 | 33.685 | 135.166% |
| `yolov8n_6out_i8.rknn` | `outputs_get_scalar` | 136.004 | 2.171 | 1.453 | 21.915 | 26.661 | 91.754% |
| `yolov8n_6out_i8.rknn` | `zerocopy_nc1hwc2_neon` | **158.227** | 0.126 | 0.888 | **18.595** | **22.522** | **60.300%** |

### 2.3 Table 2.2：CLIP-ViT-B/32 量化与混合精度评测（`imgs=31`, `queries=15`）

数据源：[vit_ab.log](../../outputs/m8/vit_ab.log)、[vit_ab_norm.log](../../outputs/m8/vit_ab_norm.log)、[clip_manifest.json](../../outputs/m8/clip_manifest.json)、[clip_sensitivity.json](../../outputs/m8/clip_sensitivity.json)、[m8_models_manifest.json](../models/m8_models_manifest.json)

- **文本编码器（`clip_text_fp16.rknn`, `129,536,946` B, `queries=15`）**：`vit_ab.log` 实测 `run_p50_ms=19.209`、`run_p99_ms=21.294`；`vit_ab_norm.log` 实测 `run_p50_ms=19.499`、`run_p99_ms=21.849`。

#### 视觉编码器（`clip_images_*`）对比

| 组别 / 日志 | 变体 | 体积 (bytes) | 固定 FP16 层数 | `run_p50` (ms) | `run_p99` (ms) | `tot_p50` (ms) | `cos_mean` | `cos_min` | `R@1_fp32` | `R@5_fp32` | `R@1_i8dot` | `R@5_i8dot` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `vit_ab.log` | `fp16` | 187,475,645 | 全模型 | 165.2335 | 169.5697 | 181.5947 | 1.0000 | 1.0000 | 100.0000% | 100.0000% | 100.0000% | 100.0000% |
| `vit_ab.log` | `int8` | 102,933,975 | 0 | 89.9555 | 91.0714 | 90.2515 | 0.8179 | 0.6927 | 100.0000% | 100.0000% | 86.6667% | 100.0000% |
| `vit_ab.log` | `hybrid` | 105,835,031 | 26 | 95.1181 | 97.2636 | 95.4270 | 0.7733 | 0.5917 | 93.3333% | 100.0000% | 93.3333% | 100.0000% |
| `vit_ab_norm.log` | `fp16` | 187,475,645 | 全模型 | 164.8181 | 167.4176 | 180.6953 | 1.0000 | 1.0000 | 100.0000% | 100.0000% | 100.0000% | 100.0000% |
| `vit_ab_norm.log` | `int8` | 102,933,975 | 0 | 90.1602 | 91.1195 | 90.4513 | 0.8179 | 0.6927 | 100.0000% | 100.0000% | 86.6667% | 100.0000% |
| `vit_ab_norm.log` | `hyb_norm` | 103,401,559 | 28 | **92.8983** | 95.8345 | **93.1766** | **0.8195** | 0.6733 | 93.3333% | 100.0000% | **93.3333%** | 100.0000% |

#### RKNN Simulator 逐层敏感度跌幅（`total_layers_analyzed=225`, `calib_count=40`）

数据源：[clip_sensitivity.json](../../outputs/m8/clip_sensitivity.json)

| 排名 / 角色 | 算子类型 | 层输出张量名 | `single_cos` | `entire_cos` |
| :--- | :--- | :--- | :---: | :---: |
| Top 1 | `Add` | `/vision_model/encoder/layers.11/Add_1_output_0-rs` | 0.88219 | 0.64402 |
| Top 2 | `exNorm` | `/vision_model/pre_layrnorm/ReduceMean_2ln` | 0.98727 | 0.94107 |
| Top 3 | `Add` | `/vision_model/encoder/layers.0/Add_output_0-rs_tp` | 0.99449 | 0.92222 |
| Top 4 | `Conv` | `/vision_model/encoder/layers.0/mlp/fc2/Add_output_0-rs` | 0.99470 | 0.89035 |
| Top 5 | `exNorm` | `/vision_model/encoder/layers.4/layer_norm2/Add_1_output_0_tp-rs` | 0.99471 | 0.75084 |
| Top 6 | `exNorm` | `/vision_model/encoder/layers.0/layer_norm2/Add_1_output_0_tp-rs` | 0.99490 | 0.85835 |
| Top 7 | `exNorm` | `/vision_model/encoder/layers.3/layer_norm2/Add_1_output_0_tp-rs` | 0.99494 | 0.72434 |
| Top 8 | `exNorm` | `/vision_model/encoder/layers.1/layer_norm2/Add_1_output_0_tp-rs` | 0.99522 | 0.79091 |
| `final_layer` | `exDataConvert` | `image_embeds` | — | **0.56074** |

### 2.4 Table 2.3：ARMv8.2 DotProd（`vdotq_s32`）向量检索 Roofline（`D=512`, `K=5`, `queries=50`）

数据源：[vector_index_bench.log](../../outputs/m8/vector_index_bench.log)、[vector_index_bench.csv](../../outputs/m8/vector_index_bench.csv)（`INDEX_CAPS native_fp16=1 native_dotprod=1`）

| `M` | 后端 | 内存占用 (MiB) | `p50` (µs) | `p99` (µs) | 有效带宽 (GB/s) | `top1` 一致率 | `top5` 召回率 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1,000 | `scalar_fp32` | 1.95 (`1.95312`) | 458.20 | 469.86 | 4.47 | 100.00% | 100.00% |
| 1,000 | `neon_fp32` | 1.95 (`1.95312`) | 100.04 | 105.58 | 20.47 | 100.00% | 100.00% |
| 1,000 | `neon_fp16` | 0.98 (`0.976562`) | 93.91 | 106.46 | 10.90 | 100.00% | 100.00% |
| 1,000 | `neon_dotprod_i8` | 0.49 (`0.492096`) | **36.75** | **41.71** | 14.04 | 100.00% | 98.00% |
| 10,000 | `scalar_fp32` | 19.53 (`19.5312`) | 4612.00 | 4694.83 | 4.44 | 100.00% | 100.00% |
| 10,000 | `neon_fp32` | 19.53 (`19.5312`) | 1495.04 | 1565.33 | 13.70 | 100.00% | 100.00% |
| 10,000 | `neon_fp16` | 9.77 (`9.76562`) | 928.06 | 953.14 | 11.03 | 100.00% | 100.00% |
| 10,000 | `neon_dotprod_i8` | 4.92 (`4.92096`) | **363.99** | **385.87** | 14.18 | 98.00% | 98.80% |
| 50,000 | `scalar_fp32` | 97.66 (`97.6562`) | 22955.60 | 23045.43 | 4.46 | 100.00% | 100.00% |
| 50,000 | `neon_fp32` | 97.66 (`97.6562`) | 6840.28 | 7744.42 | 14.97 | 100.00% | 100.00% |
| 50,000 | `neon_fp16` | 48.83 (`48.8281`) | 4573.21 | 4669.75 | 11.20 | 100.00% | 100.00% |
| 50,000 | `neon_dotprod_i8` | 24.60 (`24.6048`) | **1793.12** | **2042.49** | 14.39 | 96.00% | 96.40% |

## 3. M9 RKLLM 端侧大模型 Roofline 带宽墙与跨进程 DMA-BUF 零拷贝 IPC

### 3.1 测试环境、隔离运行时与构建门禁

| 项目 | 实测配置 / 结果 | 原始日志 / 证据 |
| :--- | :--- | :--- |
| **硬件与隔离运行时** | LubanCat 4 (`RK3588S`)，`RKNPU driver v0.9.8`，3-Core NPU（`npu_core_num=3`），大核绑核 `CPU [4, 5, 6, 7]`；`librkllmrt.so v1.2.1`（`7,461,896` B，`sha256: a7e6f87f07bbb08058cad4871cc74e8069a054fe4f6259b43c29a4738b0affdd`）与 `rkllm.h`（`18,450` B，`sha256: 7bfbdff6d28df40e23459eca36a1065594a593481d88333faee7bbf168b89537`）隔离安装于 `/home/cat/edgeinfer-ws/runtimes/rkllm`（来源 `airockchip/rknn-llm@release-v1.2.1`） | [m9_models_manifest.json](../models/m9_models_manifest.json), [m9_assets_sha256.txt](../../outputs/m9/m9_assets_sha256.txt) |
| **系统库保护** | `/lib/librknnrt.so`（v1.5.0）未改动（`sha256: c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`） | [devfreq-restore.log](../../outputs/m9/devfreq-restore.log), [m9_models_manifest.json](../models/m9_models_manifest.json) |
| **矩阵/IPC 锁频基线** | `dmc=1848000000` (`1848 MHz`)、`fdab0000.npu=1000000000` (`1000 MHz`)（`2026-12-23T14:26:03+08:00`）；可用频点 `dmc_avail=528/1068/1560/1848 MHz`、`npu_avail=300..1000 MHz` | [devfreq-locked.log](../../outputs/m9/devfreq-locked.log) |
| **测后频率恢复** | `dmc`: `dmc_ondemand` (`cur=528000000`, `528–1848 MHz`)；`fdab0000.npu`: `rknpu_ondemand` (`cur=1000000000`, `300–1000 MHz`)；`fb000000.gpu`: `simple_ondemand` (`cur=300000000`, `300–1000 MHz`)（`2026-12-23T14:34:34+08:00`） | [devfreq-restore.log](../../outputs/m9/devfreq-restore.log) |
| **`test_dmabuf_ipc` 门禁** | Release（`-Wall -Wextra -Werror`）、ASan+LSan、TSan 均通过；`fork` 零拷贝共享 + 1000 轮收发 `/proc/self/fd` 前后一致，0 FD 泄漏、0 内存泄漏、0 data race | [test_dmabuf_ipc.cpp](../tests/test_dmabuf_ipc.cpp) |
| **基准工具编译** | `ev_llm_bench` 与 `ev_ipc_bench` 均以 `-Wall -Wextra -Werror` 编译通过 | [rkllm_bench_main.cpp](../src/inference/rkllm_bench_main.cpp), [dmabuf_ipc_bench_main.cpp](../src/ipc/dmabuf_ipc_bench_main.cpp) |

### 3.2 Table 3.1：跨进程 `SCM_RIGHTS` `dma-buf fd` 零拷贝 vs `tmpfs_jpeg`

数据源：[ipc_dmabuf_bench.log](../../outputs/m9/ipc_dmabuf_bench.log)（100 帧真实 1080P `coco_real_1080p.h264` 解码 NV12 帧，`width=1920, height=1080, hor_stride=1920, ver_stride=1088, dma_bytes=4177920`, `crc_mismatches=0`）

| 传输模式 | 帧参数 / 质量 | 平均负载大小 | `send_p50` (ms) | `rtt_p50` (ms) | `rtt_p99` (ms) | `copied_bytes` | `crc_mismatches` | 加速比 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `zerocopy_scm_rights` | `1920×1080` NV12 (`dma_bytes=4177920`) | 0 B（仅传 64B header + fd） | **0.025** | **0.393** | **0.813** | 0 | 0 | **109.790x** |
| `tmpfs_jpeg` | `jpeg_q=90` | `avg_jpg_kb=323.800` | — | 43.133 | 57.867 | 整帧编解码 + tmpfs 读写 | — | 1.000x |

### 3.3 Table 3.2：3 模型 × 3 输入长度矩阵（`DMC=1848 MHz`, `NPU=1000 MHz`, `gen_tokens=63`）

数据源：[llm_models_matrix.csv](../../outputs/m9/llm_models_matrix.csv)、[llm_models_matrix.log](../../outputs/m9/llm_models_matrix.log)、[m9_models_manifest.json](../models/m9_models_manifest.json)

| 模型标签 | `model_bytes` | `prefill_tokens` | `prefill_ms` | `ttft_ms` | `prefill_tok_s` | `generate_ms` | `decode_tok_s` | `tpot_p50_ms` | `tpot_p99_ms` | `eff_bw_gbs` | `sdk_mem_mb` / `vm_hwm_mb` | `load_ms` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen2.5-0.5b-w8a8` | 793565332 | 125 | 272.903 | 286.713 | 458.038 | 2940.582 | 21.424 | 47.451 | 51.126 | 17.002 | 1156.406 | 1253.147 |
| `qwen2.5-0.5b-w8a8` | 793565332 | 371 | 905.469 | 919.408 | 409.732 | 3068.769 | 20.529 | 49.332 | 53.254 | 16.291 | 1156.406 | 1253.147 |
| `qwen2.5-0.5b-w8a8` | 793565332 | 699 | 1893.376 | 1910.182 | 369.182 | 3139.782 | 20.065 | 49.641 | 52.874 | 15.923 | 1156.406 | 1253.147 |
| `qwen2.5-0.5b-w8a8_g128` | 865829116 | 125 | 562.791 | 579.611 | 222.107 | 3950.945 | 15.946 | 63.694 | 64.791 | 13.806 | 1228.367 | 1343.575 |
| `qwen2.5-0.5b-w8a8_g128` | 865829116 | 371 | 1767.634 | 1782.904 | 209.885 | 4046.331 | 15.570 | 65.028 | 67.465 | 13.481 | 1228.367 | 1343.575 |
| `qwen2.5-0.5b-w8a8_g128` | 865829116 | 699 | 3451.949 | 3472.016 | 202.494 | 4231.388 | 14.889 | 67.090 | 70.893 | 12.891 | 1228.367 | 1343.575 |
| `qwen2.5-1.5b-w8a8` | 2044785228 | 125 | 617.300 | 637.351 | 202.495 | 6378.622 | 9.877 | 101.057 | 105.749 | 20.196 | 2539.426 | 2063.983 |
| `qwen2.5-1.5b-w8a8` | 2044785228 | 371 | 1914.669 | 1933.926 | 193.767 | 6569.089 | 9.590 | 105.045 | 107.232 | 19.610 | 2539.426 | 2063.983 |
| `qwen2.5-1.5b-w8a8` | 2044785228 | 699 | 3737.199 | 3762.489 | 187.038 | 6737.807 | 9.350 | 107.181 | 113.179 | 19.119 | 2539.426 | 2063.983 |

*量化对比注记*：`qwen2.5-0.5b-w8a8_g128` 相比 `qwen2.5-0.5b-w8a8` 模型体积增加 `+9.11%`（`793,565,332 -> 865,829,116` B），`decode_tok_s` 下降 `-24.16%..-25.80%`，`prefill_tok_s` 下降 `-45.15%..-51.51%`。

### 3.4 Table 3.3：受控 `DMC × NPU` 扫频 Roofline（`prefill_tokens=371`, `gen_tokens=63`）

数据源：[llm_roofline_sweep.csv](../../outputs/m9/llm_roofline_sweep.csv)、[llm_roofline_sweep.log](../../outputs/m9/llm_roofline_sweep.log)

> **理论带宽假设**：按 64-bit LPDDR4X 理论峰值 $\text{BW}_{\text{peak}} = f_{\text{DMC}} \times 2 \times 8\text{ B}$ 计算：`528 MHz -> 8.45 GB/s`（`8.448`）、`1560 MHz -> 24.96 GB/s`、`1848 MHz -> 29.57 GB/s`（`29.568`）；实测等效带宽为 `eff_bw_gbs = (model_bytes / 1e9) × decode_tok_s`。

| 扫频组 / Tag | `DMC` (MHz) | `NPU` (MHz) | `prefill_ms` | `ttft_ms` | `prefill_tok_s` | `generate_ms` | `decode_tok_s` | `tpot_p50_ms` | `eff_bw_gbs` | 理论峰值 (GB/s) | 带宽利用率 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `1.5b_dmc528000000_npu1000000000` | 528 | 1000 | 4208.320 | 4232.348 | 88.160 | 16517.021 | 3.814 | 262.301 | 7.799 | 8.45 | **92.32%** |
| `1.5b_dmc1560000000_npu1000000000` | 1560 | 1000 | 2052.156 | 2071.222 | 180.842 | 7311.223 | 8.617 | 116.139 | 17.620 | 24.96 | 70.59% |
| `1.5b_dmc1848000000_npu1000000000` (DMC 组) | 1848 | 1000 | 1868.209 | 1885.928 | 198.648 | 6514.855 | 9.670 | 103.806 | 19.774 | 29.57 | 66.88% |
| `1.5b_dmc1848000000_npu300000000` | 1848 | 300 | 2779.261 | 2804.195 | 133.489 | 10816.315 | 5.825 | 172.196 | 11.910 | 29.57 | 40.28% |
| `1.5b_dmc1848000000_npu700000000` | 1848 | 700 | 1902.570 | 1923.941 | 195.061 | 6571.223 | 9.587 | 104.391 | 19.604 | 29.57 | 66.30% |
| `1.5b_dmc1848000000_npu1000000000` (NPU 组) | 1848 | 1000 | 1911.686 | 1933.451 | 194.070 | 6471.987 | 9.735 | 103.118 | 19.905 | 29.57 | 67.32% |
| `0.5b_dmc528000000_npu1000000000` | 528 | 1000 | 1757.406 | 1782.248 | 211.120 | 6824.318 | 9.232 | 108.058 | 7.326 | 8.45 | **86.72%** |
| `0.5b_dmc1848000000_npu1000000000` | 1848 | 1000 | 835.674 | 849.812 | 445.580 | 2977.079 | 21.162 | 47.575 | 16.794 | 29.57 | 56.80% |

关键实测结论：
- **LPDDR4X 带宽饱和墙**：`1.5B W8A8` 在 `DMC=1848 MHz` 下将 NPU 频率从 `700 MHz` 升至 `1000 MHz`，`decode_tok_s` 仅提升 **`+1.54%`**（`9.587 -> 9.735 tok/s`），`prefill_tok_s` 持平（`195.061 -> 194.070 tok/s`，`-0.51%`），等效带宽卡在 **`19.60–19.91 GB/s`**（Table 3.2 `p=125` 时为 `20.20 GB/s`，理论峰值的 `66.3%–68.3%`），证明此时系统已触及 LPDDR4X 有效带宽上限。
- **低频算力回落**：当 NPU 降至 `300 MHz` 时，`decode_tok_s` 跌至 `5.825 tok/s`（`eff_bw_gbs=11.910 GB/s`, `40.28%` 峰值），`prefill_tok_s` 跌至 `133.489 tok/s`，系统退回算力受限区间。
- **模型字节数反比缩放**：`1.5B` 与 `0.5B`（`W8A8`）体积比为 **`2.58x`**（`2,044,785,228 / 793,565,332`）；在 `DMC=528 MHz` 强带宽受限点，两者 `decode_tok_s` 之比为 **`2.42x`**（`9.232 / 3.814`），直接印证 `decode_tok_s ≈ BW_eff / model_bytes`。

## 4. M10 Perfetto 全栈飞行记录仪与单芯片异构 QoS 调度

### 4.1 测试环境、频率恢复与构建门禁

| 项目 | 实测配置 / 结果 | 原始日志 / 证据 |
| :--- | :--- | :--- |
| **硬件与隔离运行时** | LubanCat 4 (`RK3588S`)，`RKNPU driver v0.9.8`，`rga_api version 1.9.2_[1]`；`librknnrt.so v2.3.2`（`EV_RKNN_ROOT=/home/cat/edgeinfer-ws/runtimes/rknn2`）与 `librkllmrt.so v1.2.1`（`EV_RKLLM_ROOT=/home/cat/edgeinfer-ws/runtimes/rkllm`） | [qos_ablation.log](../../outputs/m10/qos_ablation.log) |
| **压测锁频基线** | `dmc_cur=1848000000`（`1848 MHz`）、`npu_cur=1000000000`（`1000 MHz`） | [devfreq-locked.log](../../outputs/m10/devfreq-locked.log) |
| **测后频率恢复与清理** | `2026-12-23T14:44:32+08:00`：`dmc` 恢复 `dmc_ondemand`（`cur=1848000000`, `528–1848 MHz`）；`fdab0000.npu` 恢复 `rknpu_ondemand`（`cur=1000000000`, `300–1000 MHz`）；`fb000000.gpu` 恢复 `simple_ondemand`（`cur=300000000`, `300–1000 MHz`）；`/dev/shm/ev_*` 0 残留；系统 `/lib/librknnrt.so` 未改动（`sha256: c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`） | [devfreq-restore.log](../../outputs/m10/devfreq-restore.log) |
| **Release 构建门禁** | `-Wall -Wextra -Werror`，CTest 全量 `16/16` 通过，0 编译告警 | [CMakeLists.txt](../CMakeLists.txt) |
| **ASan / LSan 门禁** | `detect_leaks=1`，`test_probe_ring` 与 `test_dmabuf_ipc` 均通过，0 内存泄漏、0 FD 泄漏 | [test_probe_ring.cpp](../tests/test_probe_ring.cpp), [test_dmabuf_ipc.cpp](../tests/test_dmabuf_ipc.cpp) |
| **TSan 门禁** | 修复 `FlightRecorder` 回绕竞态（`CAS` 槽位抢占 + `6 × std::atomic<uint64_t>` seqlock）后，`test_probe_ring`（4×50k 并发事件）与 `test_dmabuf_ipc` 均 0 data race 通过 | [flight_recorder.hpp](../src/probe/flight_recorder.hpp), [flight_recorder.cpp](../src/probe/flight_recorder.cpp) |

### 4.2 Table 4.1：`ev_probe` 采样式开销分析（`timerfd + epoll`）

数据源：[ev_probe_overhead.log](../../outputs/m10/ev_probe_overhead.log)、[probe_standalone.jsonl](../../outputs/m10/probe_standalone.jsonl)、[qos_ablation.csv](../../outputs/m10/qos_ablation.csv)、[soc_probe.cpp](../src/probe/soc_probe.cpp)

单文件 `pread` 耗时定位（解释分频拆分收益）：`/proc/stat` 因内核 `show_stat()` 聚合全核 tick 与中断计数耗时高达 **`220.1 us/read`**，占全量 50 Hz 轮询总成本的约 91%；其余只读节点耗时依次为 `rknpu/load` **`8.7 us/read`**、`dmc/load` **`7.2 us/read`**、`/proc/meminfo` **`4.0 us/read`**、`thermal_zone0/temp` **`1.2 us/read`**、`npu/cur_freq` **`1.0 us/read`**。

| 测量阶段 / 工况 | 采样配置 | 统计口径 | 单核 CPU 占用 | 原始证据 |
| :--- | :--- | :--- | :---: | :--- |
| **Release 50 Hz（拆分前）** | 全部 6 个节点均以 50 Hz 采样 | 独立进程 `ev_probe` | `1.4224%` | [soc_probe.cpp](../src/probe/soc_probe.cpp) |
| **Release 50 Hz（5 Hz 慢节点拆分后，3 s）** | `rknpu/load` + `dmc/load` 50 Hz；`/proc/stat` + `temp` + `meminfo` + `npu/cur_freq` 降为 5 Hz（`slow_div=10`） | 独立进程 `ev_probe`（3 s） | `0.6759%` | [soc_probe.cpp](../src/probe/soc_probe.cpp) |
| **Release 50 Hz（5 Hz 慢节点拆分后，10 s）** | `interval_ms=20`, `elapsed_s=10.0003`, `samples=500`, `self_cpu_s=0.0733` | 独立进程 `ev_probe`（10 s） | **`0.7332%`** | [ev_probe_overhead.log](../../outputs/m10/ev_probe_overhead.log) |
| **共部署实测（`solo_rt` 与 `policy_*`）** | 50 Hz / 5 Hz 拆分，`30–60 s` 窗口（`1504–3003` 样本） | `RUSAGE_THREAD` 探针线程 | **`0.461%–0.529%`** | [qos_ablation.csv](../../outputs/m10/qos_ablation.csv), [qos_ablation.log](../../outputs/m10/qos_ablation.log) |
| **纯 LLM 共测（`solo_llm`）** | 50 Hz / 5 Hz 拆分，`30.000 s`（`1500` 样本） | `RUSAGE_THREAD` 探针线程 | `0.724%` | [qos_ablation.csv](../../outputs/m10/qos_ablation.csv), [qos_ablation.log](../../outputs/m10/qos_ablation.log) |

### 4.3 Table 4.2：单芯片异构共部署 QoS 消融实验

数据源：[qos_ablation.csv](../../outputs/m10/qos_ablation.csv)、[qos_ablation.log](../../outputs/m10/qos_ablation.log)、[qos_bench_main.cpp](../src/pipeline/qos_bench_main.cpp)

负载配置：实时感知流为 `1080P H.264`（`coco_real_1080p.h264`）→ `MppDecoder` → `RGA3` → `yolov8n_6out_i8.rknn`（目标 `60 FPS`）；并发背景推理为独立子进程 `Qwen2.5-1.5B-Instruct` `W8A8`（`max_new_tokens=64`, `npu_core_num=3`）。两行 `policy_c_fixed` 分别对应固定步进限流 `pace=5 ms`（`llm_pace_ms=1599.971`）与 `pace=15 ms`（`llm_pace_ms=4761.599`）。

| 模式 (`mode`) | 策略说明 | `elapsed_s` | `rt_frames` / `dropped` | `rt_fps` | `e2e_p50` (ms) | `e2e_p95` (ms) | `e2e_p99` (ms) | `e2e_max` (ms) | `run_p50` / `run_p99` (ms) | `post_p50` (ms) | `miss25_pct` | `llm_reqs` / `gen_tok` | `llm_tok_s` | `llm_prefill_ms` | `llm_pace_ms` | `probe_cpu_pct` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `solo_rt` | 仅实时流（3 核 NPU，`SCHED_OTHER`） | 30.078 | 1794 / 0 | 59.645 | 19.461 | 22.617 | 23.746 | 24.902 | 17.398 / 21.626 | 1.014 | **0.000%** | 0 / 0 | 0.000 | 0.000 | 0.000 | 0.523% |
| `solo_llm` | 仅 RKLLM（A76 `CPU4..7`） | 30.000 | 0 / 0 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 / 0.000 | 0.000 | 0.000% | 5 / 315 | **9.989** | 449.239 | 0.000 | 0.724% |
| `policy_a` | 无隔离共部署（RT 3 核 `SCHED_OTHER` + LLM A76 `CPU4..7`） | 60.035 | 3595 / 0 | 59.882 | 27.568 | 35.515 | 37.624 | 39.815 | 25.396 / 35.462 | 0.898 | 89.318% | 6 / 378 | 6.635 | 718.790 | 0.000 | 0.529% |
| `policy_b` | 空间分区 + 大小核隔离（RT 2 worker `Core0/1` + A76 `CPU4/5` `FIFO 50`；LLM A55 `CPU0..3`） | 60.038 | 3596 / 0 | 59.895 | 24.043 | 31.516 | 33.404 | 35.647 | 22.045 / 31.380 | 0.239 | 26.196% | 6 / 378 | 6.354 | 1065.551 | 0.000 | 0.488% |
| `policy_c_fixed` (**`5 ms`**) | 分区 + 固定 token 间隔 `5 ms` | 60.047 | 3595 / 0 | 59.869 | 23.877 | 31.568 | 33.379 | 35.148 | 21.881 / 31.384 | 0.237 | 25.090% | 5 / 315 | 5.922 | 1080.106 | 1599.971 | 0.461% |
| `policy_c_fixed` (**`15 ms`**) | 分区 + 固定 token 间隔 `15 ms` | 60.042 | 3595 / 0 | 59.874 | 23.999 | 31.856 | 33.559 | 35.108 | 21.960 / 31.495 | 0.235 | 26.147% | 5 / 315 | 6.018 | 1045.448 | 4761.599 | 0.496% |
| `policy_c_adaptive` | 分区 + EWMA 自适应限流（阈值 `12 ms`，3× 比例退避，上限 `20 ms`） | 60.022 | 3596 / **0** | **59.911** | **23.544** | **31.120** | **33.057** | **34.624** | **21.550 / 31.066** | **0.235** | **18.993%** | 5 / 315 | **6.022** | 1065.778 | 6336.790 | 0.468% |

关键实测对比（`policy_c_adaptive` vs `policy_a`）：
- **`miss25_pct` 下降 `4.7x`**：25 ms 预算超时率从 `89.318%` 降至 **`18.993%`**；
- **后处理 P50 加速 `3.8x`**：`post_p50` 从 `0.898 ms` 降至 **`0.235 ms`**（A76 `CPU4/5` `SCHED_FIFO prio 50` 避免被 LLM 线程抢占）；
- **尾部延迟收敛**：`e2e_p99` 从 `37.624 ms` 降至 **`33.057 ms`**（**`-4.57 ms`**），`e2e_p50` 从 `27.568 ms` 降至 `23.544 ms`；
- **实时吞吐与 LLM 保留率**：`rt_dropped=0`、`rt_fps=59.911` 稳住 60 FPS；`llm_tok_s=6.022 tok/s`，维持 `policy_a`（`6.635 tok/s`）的 **`90.8%`**。

### 4.4 Table 4.3：Perfetto 全栈 Trace 跨轨道统计

数据源：[co_located_trace_policy_a.json](../../outputs/m10/co_located_trace_policy_a.json)、[co_located_trace_policy_c.json](../../outputs/m10/co_located_trace_policy_c.json)（末尾 15 s 窗口转换自 [trace_policy_a.jsonl](../../outputs/m10/trace_policy_a.jsonl) 与 [trace_policy_c.jsonl](../../outputs/m10/trace_policy_c.jsonl)）

| 指标 | `co_located_trace_policy_a.json` | `co_located_trace_policy_c.json` | 变化归因 |
| :--- | :---: | :---: | :--- |
| **Perfetto 总事件数** | `6284` | `5067` | 限流下帧率稳定、LLM 步数略降 |
| **`NPU_C0` 利用率均值** | `67.5%` (`67.52%`) | `69.7%` (`69.71%`) | 预编译 3 核 `.rkllm` 与 RT `Core0/1` 共享，核心仍高占空 |
| **`NPU_C1` 利用率均值** | `67.8%` (`67.80%`) | `70.3%` (`70.35%`) | RT worker1 与 LLM 共用 `Core1` |
| **`NPU_C2` 利用率均值** | `66.9%` (`66.94%`) | **`26.3%`** (`26.26%`) | RT 退出 `Core2` 且 LLM 步进退避让出空闲窗口 |
| **`DMC_Load` 均值 / 峰值** | `49.9%` (`49.94%`) / `73%` | **`42.5%`** (`42.46%`) / **`69%`** | Decode 间隔休眠降低了 LPDDR4X 并发总线压力 |
| **慢速 Counter (`CPU_Pct` 均值)** | `21.42%`（`69` 样本） | `24.69%`（`55` 样本） | A55 4 核执行 LLM 运行时调度略升，A76 RT 不受干扰 |
| **轨道 Span 统计** | `E2E_Frame=822` (`p50=28.44 ms`), `LLM_Decode_Step=97` (`p50=154.81 ms`) | `E2E_Frame=650` (`p50=23.81 ms`), `LLM_Decode_Step=83` (`p50=166.41 ms`), `LLM_Pace_Sleep=84` (`20.00 ms`) | 每次 20 ms 退避窗口直接对应实时帧延迟下降 |
