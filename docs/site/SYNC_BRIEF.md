# 学习网站同步简报（SYNC_BRIEF）— M6 量化精度与带宽画像结项（M0–M6 全项目闭环，2026-12-07）

> **交接对象**：Antigravity Site Session（`Hydrogen`，负责 `docs/site/index.html`、`app.js`、`styles.css`）  
> **发布来源**：Antigravity Main Session（`Neon High`）  
> **发布日期**：2026-12-07  
> **权威依据**：[QUANTIZATION_NOTES.md](../QUANTIZATION_NOTES.md)（41/41 链接已验证） · [M6_PART_A_REVIEW.md](../reviews/M6_PART_A_REVIEW.md) · [M6_PART_B_REVIEW.md](../reviews/M6_PART_B_REVIEW.md) · [M6_PART_C_REVIEW.md](../reviews/M6_PART_C_REVIEW.md) · [BENCHMARK_TEMPLATE.md §6](../BENCHMARK_TEMPLATE.md#6-m6-量化精度与带宽画像)（162/162 链接已验证） · [ENV_REPORT.md](../ENV_REPORT.md#m6-part-b--toolkit2-模型构建环境)

---

## 1. 全项目里程碑状态变更

- **M6（INT8 量化精度回收与 NPU 带宽画像）**：状态正式升级为 **`✅ 已通过`**（Part A ✅ · Part B ✅ · Part C ✅；Part D 外接功率计可选未启动）。
- **全项目总进度**：**M0 ✅ → M1 ✅ → M2 ✅ → M3 ✅ → M4 ✅ → M5 ✅ → M6 ✅（7/7 全部闭环）**。

---

## 2. M6 三大板块已核验核心素材（供 Hydrogen 更新网站 M6 专题与总览页）

### 板块 A · 板端 COCO 500 张零泄漏评测工具与三基线（Part A，见 [M6_PART_A_REVIEW.md](../reviews/M6_PART_A_REVIEW.md)）
- **工具与工程闭环**：新增 `RgaProcessor::letterbox_rgb_to_rgb`、`YoloPostProcess::max_det`（默认 0 不影响 M3/M4）与 `ev_eval`，复用线上 RGA3 + RKNN + C++ 后处理；固定 COCO `val2017` 500 张（种子 `20261207`），按 COCO ID + SHA-256 断言与 `coco_subset_20.txt` 零重叠；单图 `209142`（640×425）ONNX FP32 vs 板端 FP16 同目标 **IoU = 0.999772**。
- **两处实机排障案例**：
  1. **RGA3 拒绝 1 像素目标偏移**：`640×637` 图居中 `pad_y=1` 触发 RGA 硬件拒绝，双端统一将 1 像素前导偏移置 `0` 后 500/500 图几何严格对齐。
  2. **OpenCV TBB 线程 arena 泄漏**：鲁班猫 4 ASan/LSan 跑 `ev_eval` 时捕获，`cv::setNumThreads(0)` 修复后实机零泄漏通过。
- **三条基线（500 图，每格 top-1，`conf=0.001, nms=0.7, max_det=300`）**：
  - PC ONNX FP32：`mAP@0.5:0.95 = 38.417%`、`AP50 = 52.895%`、`APs = 23.512%`、`APl = 55.252%`
  - 鲁班猫 4 FP16：`38.061%`、`52.505%`、`21.748%`、`55.496%`
  - 鲁班猫 4 INT8（20 图 `normal`）：`37.498%`、`51.612%`、`21.734%`、`54.216%`（相对 FP16 掉点 **0.5625 pp**；逐类最大跌幅：`parking meter -11.65 pp`、`oven -5.09 pp`、`bed -4.99 pp`）

### 板块 B · 16 组量化扫描、逐层敏感度与帕累托选型（Part B，见 [M6_PART_B_REVIEW.md](../reviews/M6_PART_B_REVIEW.md)）
- **环境与零泄漏**：Docker Desktop `python:3.10-slim-bookworm` 锁定 `rknn-toolkit2 1.5.0+1fa95b5c`，与板端 `librknnrt 1.5.0` 严格一致；20/100/300 嵌套校准集抽自 `val2017` 剩余 4,500 图，9 组重叠校验全 0。
- **核心对比发现**（图表素材：`outputs/edgevision-m6-part-b/pareto.png`）：
  1. **粒度收益最大**：`channel_normal_100`（`37.466%`）比 `layer_normal_100`（`36.452%`）高 **`+1.015 pp`**，延迟几乎不变（`28.84 ms` vs `29.63 ms`）。
  2. **校准规模收敛方差**：`channel_normal` 随样本 `20 → 100 → 300` 从 `37.157% → 37.466% → 37.488%` 单调收敛，证实 20 图随机方差可达 `~0.34 pp`。
  3. **算法对比**：`normal`（MinMax）比 `kl_divergence`（`37.00–37.04%`）和 `mmse`（`37.00–37.02%`）高约 `0.45 pp`。
  4. **诚实选型（混合精度未达 ≥50% 回收目标）**：`accuracy_analysis` Top-10 敏感层全在检测头 `model.22/cv3.*` 与 `ReduceSum`/`Sigmoid`/`Clip`；实测 5 档混合配置（`top2/5/10`、`head_cls3`、`head_outputs`）mAP 落在 `37.295–37.422%`，均未超过纯 INT8（且开启 FP16 输出后 `output_ms` 跳至 `~10 ms`、三核吞吐从 `119` 跌至 `90–92 FPS`）。最终保留 **M2 INT8**（单核 P50 `28.984 ms`、较 FP16 `266.795 ms` 提速 **9.20×**，三核并发 **119.101 FPS**）。

### 板块 C · DMC/NPU 独立扫频、逐层耗时与 FP16 输出段拆解（Part C，见 [M6_PART_C_REVIEW.md](../reviews/M6_PART_C_REVIEW.md)）
- **双时钟交叉归因**（图表素材：`outputs/edgevision-m6-part-c/bandwidth-profile.png`）：
  - **FP16 偏访存受限**：DMC `528 → 1848 MHz` 时 `run_ms` 降 **`−54.36%`**（`246.39 → 112.44 ms`，三核 `9.82 → 24.52 FPS` `+149.68%`），高于 NPU `300 → 1000 MHz` 降幅（`−40.18%`）；逐层采集揭示 FP16 未融合 `Conv + exSwish`（158 行 NPU 算子，**70.73%** 时间为偏访存，最慢行 `exSwish:/model.0/act/Sigmoid_2swish` 1,594 µs）。
  - **INT8 单核偏算力、三核并发暴露 DDR 争用**：NPU `300 → 1000 MHz` 使 `run_ms` 降 **`−60.51%`**（`50.61 → 19.98 ms`），远高于 DMC 降幅（`−21.86%`）；融合 `ConvExSwish` 仅 98 行（首层 `Conv:/model.0` 30.85 ops/B 偏访存占 `11.72%`，头深层 `cv3.0.1` 681.61 ops/B 偏计算）；三核并发下 DMC 仍将吞吐从 `75.00` 拉升至 `119.96 FPS`（`+59.95%`）。
- **`want_float=1` vs `want_float=0` 输出段拆解**：
  - 锁定 DMC 1848 / NPU 1000 MHz，原生 FP16 读出使 `m2_fp16` 的 `output_ms` 从 `12.941 → 8.167 ms`（净省 **`4.774 ms` / `36.9%`**，`output+post` `13.579 → 9.944 ms`），`hybrid_head_outputs` 从 `10.786 → 5.467 ms`（净省 **`5.319 ms` / `49.3%`**，`output+post` `12.440 → 7.376 ms`），两组检测框 100% 吻合（IoU `1.000000`）。
  - `m2_fp16.txt` 中 `InputOperator` 仍报 `54,898 µs`，顺带闭环解释了 M2 时期 FP16 共享输入 vs 复制输入总耗时接近的现象。
- **面试知识沉淀**：[QUANTIZATION_NOTES.md](../QUANTIZATION_NOTES.md) 收录 PTQ 原理、M6 完整实验对比、混合精度选层坑点、带宽归因方法及 **10 道附原始证据链接的高频面试追问**。

---

## 3. 站点更新要求与红线提示（给 Hydrogen）

1. 将总览进度更新为 **M0–M6（7/7 全部 ✅）**，新增 **M6** 卡片/详情模块，包含流程总览、16 组方案对比（粒度/算法/规模/混合精度为什么最终保留 M2 INT8）、DMC vs NPU 双时钟归因、`want_float` 拆解、2 处实机排障坑（RGA3 1 像素偏移 + OpenCV TBB 泄漏）与 10 道面试追问。
2. 如需在页面展示帕累托图或双扫频曲线，请优先用原生 SVG/Chart.js 基于 `summary-all-configs.csv` / `frequency-sweep.csv` 渲染，或严格引用脱敏图表；严禁引入未经打码的实拍人像/办公环境照，严禁修改 `docs/site/*` 之外的文件。
3. 保持桌面与移动端排版无溢出、对比度清晰。
