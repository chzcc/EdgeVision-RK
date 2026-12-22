# EdgeInfer-RK3588 单板端侧部署深化路线图（M7 → M10）

> **硬件约束**：仅使用单块 **鲁班猫 4（RK3588S，8 GB LPDDR4X，RKNPU driver `v0.9.8`）**，无鲁班猫 1N 与实体摄像头。所有视频吞吐与延迟测试均基于本地确定性 H.264 码流回灌（`coco_real_1080p.h264`，300 帧，30 组真实 COCO 场景）及冻结评测集，保证优化前后 100% 逐帧可复现。
> **工程红线**：系统 `/lib/librknnrt.so`（`v1.5.0`，SHA-256 `c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c`）保持只读不变；所有 `rknn2` / `rkllm` 新运行时均通过 CMake `EV_RKNN_ROOT` + `RPATH` 隔离安装在 `/home/cat/edgeinfer-ws/runtimes/`。

---

## 里程碑总览

| 里程碑 | 核心主题 | RK3588 利用单元 | 关键交付与量化验收 |
| :--- | :--- | :--- | :--- |
| **M7** | **原生 `NC1HWC2` 输出零拷贝 + ARMv8.2 NEON 后处理 + `YOLOv8n-seg` 三后端掩码加速** | NPU（Core 0/1/2）+ Cortex-A76 NEON + Mali-G610 OpenCL | 消灭 `rknn_outputs_get` 全量重排拷贝；`Scalar` / `NEON` / `Mali-G610 OpenCL (float4/half4)` / `ROI-NEON` 横评并测定 GPU 拐点 `N*`；单板 1080P H.264 `MppDecoder -> RGA3 -> 3-Core NPU` 回灌端到端对比；Release / ASan+LSan 0 泄漏 |
| **M8** | **ONNX 图手术精度修复 + `MobileCLIP` ViT 混合量化与 NEON 向量检索** | NPU + Cortex-A76 DotProd (`vdotq_s32`) | 修复 Concat 共享尺度失真；定位 ViT `LayerNorm`/`GELU`/`Attention Softmax` 敏感层；实现板端毫秒级“以文搜目标”向量检索 |
| **M9** | **隔离运行时 RKLLM/VLM 多模态推理与 Roofline 带宽墙建模** | NPU + LPDDR4X（DMC）+ 跨进程 `SCM_RIGHTS` `dma-buf` | 部署 `Qwen2.5-0.5B/1.5B` 与轻量 VLM；`W8A8` vs `W8A8_G128` 对比；DMC/NPU 交叉扫频测出真实等效带宽利用率（GB/s） |
| **M10** | **Perfetto 全栈飞行记录仪与单芯片异构 QoS 调度** | CPU + 3 核 NPU + DMC + 无锁 Shm | `ev_probe` 常驻开销 `≤ 1%` 单核；抓出大小模型并发毛刺的 Perfetto 时间线；实现核分区 + Decode 步进限流保护实时流 P99 |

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
