# EdgeInfer-RK3588 单板端侧部署深化路线图（M7 → M10）

> **硬件约束**：仅使用单块 **鲁班猫 4（RK3588S，8 GB LPDDR4X，RKNPU driver `v0.9.8`）**，无鲁班猫 1N 与实体摄像头。所有视频吞吐与延迟测试均基于本地确定性 H.264 码流回灌（`coco_real_1080p.h264`，300 帧，30 组真实 COCO 场景）及冻结评测集，保证优化前后 100% 逐帧可复现。
> **工程红线**：系统 `/lib/librknnrt.so`（`v1.5.0`，SHA-256 `c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`）保持只读不变；所有 `rknn2` / `rkllm` 新运行时均通过 CMake `EV_RKNN_ROOT` + `RPATH` 隔离安装在 `/home/cat/edgeinfer-ws/runtimes/`。

---

## 里程碑总览

| 里程碑 | 状态 | 核心主题 | RK3588 利用单元 | 实测量化成果与文档链接 |
| :--- | :---: | :--- | :--- | :--- |
| **M7** | **DONE** | **原生 `NC1HWC2` 输出零拷贝 + ARMv8.2 NEON 后处理 + `YOLOv8n-seg` 三后端掩码加速** | NPU（Core 0/1/2）+ Cortex-A76 NEON + Mali-G610 OpenCL | 1-Core INT8 提速至 `45.467 FPS`（`out_p50=0.249 ms`）；3-Core Pool 达 `152.482 FPS`（CPU 降 `33.0 pp`）；1080P 300 帧端到端回放达 `135.354 FPS`；31 图零重叠校验 `min_iou=0.999998`；ASan/LSan 0 泄漏。[基准](./BENCHMARK_M7_M10.md#1-m7-原生零拷贝输出armv82-neon-后处理与-yolov8n-seg-三后端掩码加速) · [技术笔记](./M7_OPERATOR_AND_ZEROCOPY_NOTES.md) |
| **M8** | **DONE** | **ONNX 图手术精度修复 + `MobileCLIP` ViT 混合量化与 ARMv8.2 DotProd 向量检索** | NPU + Cortex-A76 DotProd (`vdotq_s32`) | 6 输出图手术 + NEON 归约将 3-Core Pool 推至 **`158.227 FPS`**（`cpu_pct=60.300%`）；CLIP-ViT `hyb_norm`（28 层固定）恢复 `R@1_i8dot` 至 `93.3333%`（`92.8983 ms`）；`vdotq_s32` 检索 `M=50,000` 压缩至 `1.793 ms`（内存 `24.60 MiB`, `top5=96.40%`）。[基准](./BENCHMARK_M7_M10.md#2-m8-onnx-图手术clip-vit-b32-混合量化与-armv82-dotprod-向量检索) · [技术笔记](./M8_GRAPH_SURGERY_AND_VIT_NOTES.md) |
| **M9** | **DONE** | **隔离运行时 RKLLM/VLM 多模态推理与 Roofline 带宽墙建模** | NPU + LPDDR4X（DMC）+ 跨进程 `SCM_RIGHTS` `dma-buf` | `AF_UNIX SCM_RIGHTS` 1080P NV12 跨进程 `rtt_p50=0.393 ms`（比 `tmpfs_jpeg` 快 **`109.790x`**）；`Qwen2.5-1.5B W8A8` 交叉扫频测出 LPDDR4X 带宽硬墙 **`19.60–20.20 GB/s`**（`NPU 700→1000 MHz` 仅 `+1.54%`），`W8A8` vs `W8A8_G128` 实测差 `24%–52%`。[基准](./BENCHMARK_M7_M10.md#3-m9-rkllm-端侧大模型-roofline-带宽墙与跨进程-dma-buf-零拷贝-ipc) · [技术笔记](./M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md) |
| **M10** | **DONE** | **Perfetto 全栈飞行记录仪与单芯片异构 QoS 调度** | CPU（A76/A55）+ 3 核 NPU + DMC + 无锁 Shm | 无锁 `FlightRecorder`（CAS + 6×`atomic<uint64_t>`）ASan/TSan 0 竞态；`ev_probe` 分频后独立 50 Hz 仅 **`0.7332%`** 单核（共部署线程级 `0.461%–0.529%`）；`policy_c_adaptive` 将共部署 `miss25_pct` 从 `89.318%` 降至 **`18.993%`**（`4.7x`），`e2e_p99` 降 `4.57 ms`，LLM 保持 `6.022 tok/s`（`90.8%`）。[基准](./BENCHMARK_M7_M10.md#4-m10-perfetto-全栈飞行记录仪与单芯片异构-qos-调度) · [技术笔记](./M10_PERFETTO_AND_QOS_NOTES.md) |

---

## 单板目录布局

```text
/home/cat/edgeinfer-ws/
├── src_sync/           # 本地仓库同步副本（不含 .git）
├── runtimes/
│   ├── rknn2/          # 隔离安装 librknnrt.so v2.3.2 + rknn_api.h
│   └── rkllm/          # M9 预留：隔离安装 librkllmrt.so
├── pydeps/             # 隔离 Python 依赖（rknn-toolkit2==2.3.2）
├── assets/
│   ├── models/         # yolov8n / yolov8n-seg ONNX & RKNN（不入 Git）
│   ├── coco_calib/     # Rockchip 官方 coco_subset_20（20 张真实图）
│   ├── coco_eval/      # bus.jpg + 30 张零重叠 COCO val2017 图
│   └── video/          # coco_real_1080p.h264（300 帧真实目标回放流）
├── build_rel/          # Release (-Wall -Wextra -Werror)
├── build_asan/         # Debug + ASan/LSan
├── build_tsan/         # Debug + TSan
└── outputs/m7/         # 原始日志、CSV、devfreq 保存与恢复审计
```
