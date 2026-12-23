# EdgeVision-RK

基于 **鲁班猫 4（RK3588S）+ 鲁班猫 1N（RK3566）+ 野火 IMX415** 的多路低延迟端侧视觉分析网关项目。

本项目采用 **“以项目驱动学习”** 模式，面向国内大厂/中厂 **嵌入式 Linux 应用开发、端侧 AI 部署、多媒体/Camera 链路** 岗位（海康、大华、影石、大疆、瑞芯微、追觅、小米等）的真实工程需求设计。

## M7–M10 单板深化扩展（EdgeInfer-RK3588）

在完成双板实时视频分析主链路（M0–M6）后，基于单块 **LubanCat 4（RK3588S）** 完成端侧推理算子、混合精度、端侧大模型与系统可观测性的四项深化扩展（总览见 [docs/ROADMAP_SINGLE_BOARD.md](docs/ROADMAP_SINGLE_BOARD.md)，完整实测数据见 [docs/BENCHMARK_M7_M10.md](docs/BENCHMARK_M7_M10.md)）：

| 里程碑 | 核心工作 | 关键实测指标 | 技术笔记 |
| :--- | :--- | :--- | :--- |
| **M7** | 原生 `NC1HWC2` 零拷贝 + ARMv8.2 NEON + `YOLOv8n-seg` 三后端掩码 | 3-Core Pool 达 `152.482 FPS`（CPU `-33.0 pp`）；1080P 回放 `135.354 FPS`；`N=30` ROI NEON `3.5588 ms` | [M7_OPERATOR_AND_ZEROCOPY_NOTES.md](docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md) |
| **M8** | YOLOv8n ONNX 图手术 + CLIP-ViT 混合量化 + DotProd 检索 | 6 输出纯 NPU + NEON 3-Core 达 **`158.227 FPS`**；ViT `hyb_norm` `R@1_i8dot=93.33%`；`M=50k` 检索 `1.793 ms` | [M8_GRAPH_SURGERY_AND_VIT_NOTES.md](docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md) |
| **M9** | `SCM_RIGHTS` `dma-buf` 零拷贝 IPC + RKLLM Roofline 带宽墙建模 | 1080P IPC `rtt_p50=0.393 ms`（**`109.790x`**）；`Qwen2.5-1.5B` 测出 LPDDR4X 带宽墙 `19.6–20.2 GB/s` | [M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md](docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md) |
| **M10** | Perfetto 无锁飞行记录仪 + 异构 Co-Location QoS 调度 | `ev_probe` 50 Hz 独立占 `0.7332%` 单核；`policy_c_adaptive` 将 `miss25%` 由 `89.32%` 降至 **`18.99%`**（`4.7x`） | [M10_PERFETTO_AND_QOS_NOTES.md](docs/M10_PERFETTO_AND_QOS_NOTES.md) |

---

## 1. 硬件拓扑（已评审确认）

```text
[野火 IMX415 (MIPI-CSI2)]
         │
         ▼
[鲁班猫 1N (RK3566) 前端 IPC 节点]
  ├─ V4L2 / rkisp (/dev/video0, NV12, DMABUF)
  ├─ MPP 硬编码 H.264 / RTSP 推流 (+ 多路模拟流)
  │
  ══════ 千兆网线直连 (eth0 ↔ eth0, RTT < 1 ms) ══════
  │
  ▼
[鲁班猫 4 (RK3588S) 边缘 AI 分析盒子]
  ├─ MPP 硬解码 (拉取 1N 实时流 + 多路并发流)
  ├─ RGA 硬件缩放/色彩转换 (DMABUF 零拷贝)
  ├─ RKNN 3核 NPU 异步线程池 (YOLOv8/v11)
  ├─ ByteTrack 多目标跟踪 (C++)
  ├─ MPP 硬编码 ──► RTSP 推流 (电脑 VLC 实时预览)
  └─ MQTT / JSON ──► 告警与状态监控
```

## 2. 协作分工

* **路线规划 / 架构设计 / 验收标准**：见 `docs/` 目录，按里程碑（`M0` → `M5`）分阶段发布任务书。
* **编码实现与板端执行**：按 `docs/tasks/Mx_*.md` 中的任务书和接口规范由开发者与 Codex 协作完成，完成后对照验收标准与 Benchmark 模板记录结果。

## 3. 文档导航

* [docs/site/index.html](docs/site/index.html) — **交互式架构图解与面试备战网站**（浏览器直接打开，随里程碑持续完善）
* [docs/ROADMAP.md](docs/ROADMAP.md) — 总路线图（M0–M5 阶段目标、嵌入式 C++ 学习点与验收标准）
* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 系统架构、模块边界、核心数据结构与 C++ 工程规范
* [docs/BENCHMARK_TEMPLATE.md](docs/BENCHMARK_TEMPLATE.md) — 性能对比与压测数据记录表（秋招简历量化素材）
* [docs/ENV_REPORT.md](docs/ENV_REPORT.md) — M0/M1 双板环境与实测报告
* [docs/tasks/M0_ENV_AND_SCAFFOLD.md](docs/tasks/M0_ENV_AND_SCAFFOLD.md) — ✅ 已验收：M0 环境验证与工程骨架搭建
* [docs/tasks/M1_V4L2_AND_QUEUE.md](docs/tasks/M1_V4L2_AND_QUEUE.md) — ✅ 已验收：M1 纯 C++ V4L2 采集与有界并发队列
* [docs/tasks/M2_RGA_AND_RKNN.md](docs/tasks/M2_RGA_AND_RKNN.md) — ✅ 已验收：M2 RGA 硬件预处理与 RKNN 单核 C++ 推理闭环
* [docs/tasks/M3_STREAM_AND_NPU_POOL.md](docs/tasks/M3_STREAM_AND_NPU_POOL.md) — **当前任务书：M3 1N 实时推流 + 三核 NPU 零拷贝流水线 + MPP 硬编解码预览**

## 4. 目录结构

```text
EdgeVision-RK/
├── README.md
├── docs/
│   ├── ROADMAP.md
│   ├── ARCHITECTURE.md
│   ├── BENCHMARK_TEMPLATE.md
│   └── tasks/
│       └── M0_ENV_AND_SCAFFOLD.md
├── cmake/                  # 交叉编译 toolchain 与第三方库查找脚本
├── third_party/            # rknn / rga / mpp 适配配置
├── src/                    # C++17 核心源码（按模块分目录）
├── scripts/                # 模型导出/量化脚本、鲁班猫 1N 推流脚本
└── tests/                  # 模块级单元测试（队列、线程池、V4L2 等）
```
