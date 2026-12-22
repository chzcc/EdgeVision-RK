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

## 2. M8

⏳ 待执行

## 3. M9

⏳ 待执行

## 4. M10

⏳ 待执行
