# M8 技术笔记：YOLOv8n ONNX 图手术、CLIP-ViT-B/32 混合量化与 ARMv8.2 DotProd 向量检索

## 1. YOLOv8n 80 通道 INT8 预筛失效与图手术演进

在 [m8_part_a_surgery.log](../../outputs/m8/m8_part_a_surgery.log) 与 [m8_part_a_6out.log](../../outputs/m8/m8_part_a_6out.log) 的单核 DET（`bus.jpg`, `dets=5`, `after_conf=40`）和 3-Core NPU Pool 实测中，四代模型演化路径如下：

| 模型阶段 | 1-Core `after_sum` | 1-Core `run_p50` (ms) | 1-Core `out_p50` (ms) | 1-Core `post_p50` (ms) | 1-Core `fps` | 1-Core `cpu_pct` | 3-Core `fps` | 3-Core `cpu_pct` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `yolov8n_i8.rknn` (9 输出 `ReduceSum`) | 8036 | 19.699 | 0.275 | 1.415 | 44.909 | 26.381% | 153.014 | 66.718% |
| `yolov8n_maxhead_i8.rknn` (`ReduceMax`) | 40 | 30.869 | 0.111 | 0.182 | 31.962 | 50.742% | 96.310 | 152.670% |
| `yolov8n_maxhead_hybrid_i8.rknn` (内部 FP16) | 40 | 31.187 | 0.099 | 0.184 | 31.684 | 43.409% | 98.014 | 135.166% |
| `yolov8n_6out_i8.rknn` (6 输出纯 NPU) | 8400 | 20.981 | 0.168 | **1.059** | **45.549** | **25.393%** | **158.227** | **60.300%** |

*注：表内均为 `zerocopy_nc1hwc2_neon` 变体实测数据；四代模型单帧 Parity 均为 `min_iou=0.999999`、`max_score_diff=0.000000`。*

### 1.1 80 通道 INT8 `ReduceSum` 底噪累积（`8036/8400`）

原始 9 输出图通过 `Clip(ReduceSum(scores, axis=1), 0, 1)` 生成 `score_sum` 预筛张量（输出节点 `331` / `350` / `369`，见 [yolov8n_surgery_manifest.json](../../outputs/m8/yolov8n_surgery_manifest.json)）。在非对称 INT8 量化下，每个类别通道存在量化零点偏移与反量化步长误差，80 个低分通道求和后底噪线性累积并跨过预筛阈值，导致 `8036/8400`（`95.7%`）的锚点被错误放行。这直接把未向量化的标量零拷贝后处理 `post_p50` 拖慢到 `22.561 ms`（`total_p50=41.319 ms`, `24.414 FPS`）。

### 1.2 `ReduceMax` 的 NPU → CPU 回退惩罚（`19.70 -> 30.87 ms`）

按直观思路在 ONNX 中将 3 组 `Clip(ReduceSum)` 改写为 `ReduceMax(axis=1, keepdims=1)` 后（[onnx_surgery_yolov8.py](../scripts/onnx_surgery_yolov8.py)），预筛误放行确实被根除：`after_sum` 从 `8036` 降至 `40`，NEON `post_p50` 从 `1.415 ms` 锐减到 `0.182 ms`（标量零拷贝 `post_p50` 也从 `22.561 ms` 降至 `0.368 ms`）。但 RKNN NPU 不支持沿 `axis=1`（80 通道）的 `ReduceMax` 硬件调度，将其回退至 CPU 执行，代价显著：
- 单核 `run_p50` 从 `19.699 ms` 跃升至 `30.869 ms`（+`11.170 ms`），`cpu_pct` 从 `26.381%` 翻倍至 `50.742%`，单核吞吐降至 `31.962 FPS`。
- 3 核并发时 CPU 争抢更明显：`cpu_pct` 飙升到 `152.670%`，吞吐从 `153.014 FPS` 跌至 `96.310 FPS`。

### 1.3 仅内部层固定 FP16：规避 M6 的 `+10 ms` 输出转换惩罚

在 `yolov8n_maxhead_hybrid_i8.rknn` 中，通过 `hybrid_quantization_step1/step2` 仅把 3 个内部异常值卷积输出（`/model.22/cv3.{0,1,2}/cv3.{0,1,2}.1/conv/Conv_output_0`）固定为 `float16`，而让所有 9 个网络输出张量继续保持 INT8 `NC1HWC2`。对比 M6 中将检测头输出暴露为 FP16 导致输出阶段暴涨至 `9.973 ms`（见 [QUANTIZATION_NOTES.md](./QUANTIZATION_NOTES.md)），M8 内部固定方案在单核 NEON 上仅增加 `+0.318 ms` 推理耗时（`run_p50`: `30.869 -> 31.187 ms`），`out_p50` 维持在 `0.099 ms`（`outputs_get_default` 也仅 `1.699 ms`），验证了“混合精度只锁内部敏感算子、不暴露 FP16 网络输出”的工程边界。

### 1.4 6 输出纯 NPU 裁剪：把归约搬回 ARMv8.2 NEON（`158.227 FPS`）

既然 NPU 做 `ReduceMax` 会触发 CPU 回退，而 NPU 输出端 `scores` 已经是 `c2=16` 连续对齐的 INT8 `NC1HWC2` 布局（80 类占 `c1=5` 个连续 16 字节切片），直接裁剪掉 3 个 `score_sum` 分支得到 `yolov8n_6out_i8.rknn`（`4,293,303` B）：
- NPU 全程纯硬件执行，不触发任何 CPU 回退，3 核并发 `cpu_pct` 降至 `60.300%`（单核 `25.393%`）。
- [neon_postprocess.cpp](../src/kernels/neon_postprocess.cpp) 中的 `scan_i8_nc1hwc2_c2_16_neon` 对 8400 个锚点直接以 5 条 `vld1q_s8` + `vmaxq_s8` / `vmaxvq_s8` 寄存器归约完成 80 类最大值筛选，无需 `score_sum` 张量。
- 实测 1-Core `out_p50=0.168 ms`、`post_p50=1.059 ms`、`fps=45.549`；3-Core Pool 达到 **`158.227 FPS`**、`out_p50=0.126 ms`、`frame_p50=18.595 ms`、`frame_p99=22.522 ms`，全面超越 9 输出基线（`153.014 FPS`, `cpu_pct=66.718%`）。

---

## 2. CLIP-ViT-B/32 量化坍缩诊断与 `hyb_norm` 恢复

基于 [clip_sensitivity.json](../../outputs/m8/clip_sensitivity.json)、[vit_ab.log](../../outputs/m8/vit_ab.log) 与 [vit_ab_norm.log](../../outputs/m8/vit_ab_norm.log)（`imgs=31`, `queries=15`, `clip_text_fp16` `run_p50=19.209–19.499 ms`）：

| 视觉编码器变体 | 体积 (bytes) | `run_p50` (ms) | `tot_p50` (ms) | `cos_mean` | `cos_min` | `R@1_fp32` | `R@1_i8dot` | `R@5_i8dot` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `clip_images_fp16` | 187,475,645 | 164.8181–165.2335 | 180.6953–181.5947 | 1.0000 | 1.0000 | 100.0000% | 100.0000% | 100.0000% |
| `clip_images_i8` | 102,933,975 | 89.9555–90.1602 | 90.2515–90.4513 | 0.8179 | 0.6927 | 100.0000% | **86.6667%** | 100.0000% |
| `clip_images_hybrid` (26 层) | 105,835,031 | 95.1181 | 95.4270 | 0.7733 | 0.5917 | 93.3333% | 93.3333% | 100.0000% |
| `clip_images_hyb_norm` (28 层) | 103,401,559 | **92.8983** | **93.1766** | **0.8195** | 0.6733 | 93.3333% | **93.3333%** | 100.0000% |

### 2.1 `LayerNorm` / 残差支路导致纯 INT8 余弦坍缩

- 在 RKNN Simulator 逐层误差分析（`total_layers_analyzed=225`, `calib_count=40`）中，纯 INT8 到最终输出 `image_embeds`（`exDataConvert`）时累积余弦相似度跌至 **`entire_cos=0.56074`**；板端 31 张实拍图对比 FP16 基线的嵌入向量余弦均值也降至 `cos_mean=0.8179`（`cos_min=0.6927`）。
- 从 `bottom_20_single_cos` 排序可见，最敏感节点高度集中在两类结构：残差汇聚 `Add`（如 `/vision_model/encoder/layers.11/Add_1_output_0-rs` 的 `single_cos=0.88219`, `entire_cos=0.64402`）以及 `exNorm`（`pre_layrnorm/ReduceMean_2ln` `single_cos=0.98727` 与 `layers.{0..4}/layer_norm2` 的 `0.99471–0.99522`）。归一化方差统计与残差跨通道动态范围差异极大，在 8-bit 逐层/逐通道量化下误差逐块放大，使下游 INT8 点积检索 `R@1_i8dot` 跌至 **`86.6667%`**。

### 2.2 为什么仅按敏感度局部钉选（`hybrid`）会引入 `INT8↔FP16` 重量化边界

[clip_manifest.json](../../outputs/m8/clip_manifest.json) 中的初版 `clip_images_hybrid` 按 Simulator 单层排序直接锁定了 26 个混合算子（包含 `Add`、部分 `exNorm`、`fc2` 以及 `layers.{0,1}/self_attn/..._sdpa`）。这种“按单层排名前 26 位散点固定”的做法在计算图内部制造了大量 `INT8 ↔ FP16` 频繁重量化边界：
- 每进出一次局部 FP16 岛屿都要插入类型转换与重新定标，既拖慢推理（`run_p50=95.1181 ms`、`105,835,031` B），又在局部产生额外截断误差，导致板端嵌入向量余弦反而比纯 INT8 更差（`cos_mean` 从 `0.8179` 跌到 **`0.7733`**，`cos_min` 跌到 `0.5917`）。

### 2.3 `hyb_norm` 结构化固定全部分布归一化层

对比之下，`clip_images_hyb_norm`（`hyb_norm_pinned_count=28`）取消散点激活固定，系统性地锁定全部 12 个编码器块的 24 个 `LayerNorm` 节点（`layers.0..11` 的 `layer_norm1/ReduceMean_2ln` 与 `layer_norm2/Add_1_output_0_tp-rs`）、`pre_layrnorm/ReduceMean_2ln`、`post_layernorm/ReduceMean_2ln`，以及末层 `/vision_model/encoder/layers.11/Add_1_output_0-rs` 和 `/visual_projection/MatMul_output_0_mm`（共 28 层），而让主干 GEMM/Attention 留在 INT8：
- 相比纯 INT8，仅多出 `+2.74 ms`（`90.1602 -> 92.8983 ms`，体积仅增加 `467,584` B），相比 FP16（`164.8181 ms`）提速 `1.77x`；
- 在避免散点重量化边界的同时，`cos_mean` 回升至 `0.8195`（`cos_min=0.6733`），并将核心目标指标 **`R@1_i8dot` 从 `86.6667%` 恢复至 `93.3333%`**（`R@5_i8dot=100.0000%`）。

---

## 3. ARMv8.2 `vdotq_s32` 向量检索的 DDR 带宽 Roofline

[vector_index.cpp](../src/kernels/vector_index.cpp) 实现了 L2 归一化检索的 4 个后端，其中 `NeonDotProdI8` 在 64 路展开循环内利用 `vdotq_s32`（每指令完成 4 组 4×`int8` 乘累加至 `int32x4_t`），再乘以查询与底库的对称量化因子 `q_scale * db_scale`。实测数据（[vector_index_bench.log](../../outputs/m8/vector_index_bench.log)、[vector_index_bench.csv](../../outputs/m8/vector_index_bench.csv)，`D=512`, `K=5`, `queries=50`）：

| `M` | `scalar_fp32` `p50` (µs) | `neon_fp32` `p50` (µs) | `neon_fp16` `p50` (µs) | `neon_dotprod_i8` `p50` (µs) | `neon_fp32` BW (GB/s) | `neon_dotprod_i8` BW (GB/s) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1,000 | 458.20 | 100.04 | 93.91 | **36.75** | 20.47 | 14.04 |
| 10,000 | 4612.00 | 1495.04 | 928.06 | **363.99** | 13.70 | 14.18 |
| 50,000 | 22955.60 | 6840.28 | 4573.21 | **1793.12** | 14.97 | 14.39 |

- **Cache 驻留区（`M=1,000`）**：`FP32` 索引仅 `1.95 MiB`，大部分驻留在片上缓存中，`neon_fp32` 实测有效带宽达到 `20.47 GB/s`。此时 `neon_dotprod_i8`（`0.49 MiB`）依然快 `2.72x`（`36.75 µs` vs `100.04 µs`）。
- **DDR Roofline 区间（`M=10,000 ~ 50,000`）**：当底库体积超出缓存容量（`M=50,000` 时 `FP32=97.66 MiB`, `FP16=48.83 MiB`, `INT8=24.60 MiB`），单核顺序扫库的算术强度极低（`2 FLOP / elem`），性能完全受限于约 **`14.4–15.0 GB/s`** 的 DDR 内存带宽上限（`neon_fp32` 为 `13.70–14.97 GB/s`，`neon_dotprod_i8` 为 `14.18–14.39 GB/s`）。
- **`4:2:1` 字节比例决定吞吐上限**：在 Roofline 受限区，各精度每向量存储开销呈近似 `4:2:1` 比例（`2048 B` vs `1024 B` vs `516 B`，含每向量 `4 B` `i8_scales_`）。实测 `M=50,000` 时 `neon_dotprod_i8`（`1793.12 µs`）相对 `neon_fp32`（`6840.28 µs`）提速 **`3.81x`**、相对 `scalar_fp32`（`22955.60 µs`）提速 **`12.80x`**，精确印证了内存占用缩减 `3.97x`（`97.66 MiB -> 24.60 MiB`）带来的带宽红利；同时保持 `top1=96.00%`、`top5=96.40%`（`M=10,000` 时为 `98.00% / 98.80%`）。（`neon_fp16` 因每次循环需 `vcvt_f32_f16` 扩位累加，有效带宽为 `11.03–11.20 GB/s`，`M=50,000` 耗时 `4573.21 µs`。）

---

## 4. 面试高频问答（基于 M8 实测数据）

1. **为什么 YOLOv8n INT8 的 `score_sum` 预筛会放行 `8036/8400` 个网格？**  
   因为 `score_sum` 是对 80 个类别概率做 `ReduceSum` 并做非对称 INT8 量化。低分背景通道的量化零点与舍入误差在 80 个通道上累加后超过阈值，导致 `95.7%` 的网格无法被预筛剪枝。
2. **把 `ReduceSum` 换成 `ReduceMax` 后预筛降到了 `40/8400`，为什么反而不能用？**  
   `ReduceMax(axis=1)` 虽然把 `after_sum` 从 `8036` 压到 `40`、把 NEON `post_p50` 压到 `0.182 ms`，但 RKNN NPU 将该算子回退到 CPU 执行，导致单核 `run_p50` 从 `19.699 ms` 恶化到 `30.869 ms`，3 核池吞吐从 `153.014 FPS` 暴跌到 `96.310 FPS`，CPU 占用飙升至 `152.670%`。
3. **`yolov8n_maxhead_hybrid_i8` 为什么没有触发 M6 那种 `+10 ms` 的输出暴涨？**  
   M6 把检测头输出张量暴露为 FP16，触发了外部传输体积翻倍与 SDK 的 FP16→FP32 转换开销（输出阶段增至 `9.973 ms`）。M8 的 `hybrid` 仅将 3 个内部 `cv3.{0,1,2}.1/conv/Conv_output_0` 固定为 FP16，9 个网络输出仍保持 INT8 `NC1HWC2`，因此单核 `out_p50` 只有 `0.099 ms`、`run_p50` 仅增加 `0.318 ms`。
4. **最终 `yolov8n_6out_i8` 为什么比原始 9 输出更快、CPU 更省？**  
   裁剪掉 3 个 `score_sum` 分支后，NPU 全程纯硬件执行，无 CPU 回退且省去 3 个输出张量写回；同时 `scan_i8_nc1hwc2_c2_16_neon` 利用 `NC1HWC2` 的 `c2=16` 连续布局，用 5 条 `vld1q_s8` + `vmaxq_s8` 在寄存器内直接对 8400 个锚点做 80 类最大值归约。实测 3 核池达到 `158.227 FPS`（对比 9 输出 `153.014 FPS`），CPU 占用从 `66.718%` 降至 `60.300%`。
5. **CLIP-ViT-B/32 转纯 INT8 为什么精度下降明显，Simulator 表现如何？**  
   Simulator 分析 225 层显示，误差主要来自 `exNorm`（`pre_layrnorm` `single_cos=0.98727`、`layers.{0..4}/layer_norm2` `0.99471–0.99522`）和残差 `Add`（`layers.11/Add_1_output_0-rs` `single_cos=0.88219`），逐层放大后到末层 `image_embeds` 时 `entire_cos` 跌至 `0.56074`。板端 31 图实测 `cos_mean=0.8179`，下游 `R@1_i8dot` 降至 `86.6667%`。
6. **为什么按 Simulator 排序做局部混合量化（`hybrid`）反而让余弦均值降到 `0.7733`？**  
   `hybrid` 散点固定了 26 个高敏感 `Add`/`SDPA`/部分 `LayerNorm` 节点，在计算图中切出大量 `INT8 ↔ FP16` 重量化边界，反而在岛屿交界引入更多定标截断误差（`cos_mean` 从 `0.8179` 降至 `0.7733`，`run_p50` 增至 `95.1181 ms`）。改用 `hyb_norm` 仅系统性固定全部 `LayerNorm` 与末层投影（28 层）后，`run_p50` 降至 `92.8983 ms`，`cos_mean` 恢复至 `0.8195`，`R@1_i8dot` 提升到 `93.3333%`。
7. **ARMv8.2 `vdotq_s32` 在 512 维向量检索上提速 `3.81x` 的物理瓶颈是什么？**  
   当库规模达到 `M=10,000 ~ 50,000`（`FP32` 占 `19.53 ~ 97.66 MiB`）超出 CPU Cache 后，向量点积受限于约 `14.4–15.0 GB/s` 的 DDR 带宽上限。INT8（每向量 `512 B` + `4 B` scale）把单向量字节数压至 FP32 的约 `1/4`（`24.60 MiB` vs `97.66 MiB`），在相同 DDR 带宽（`14.39 GB/s`）下直接把 `M=50,000` 的 `p50` 从 `6840.28 µs` 降至 `1793.12 µs`（相对标量 FP32 `22955.60 µs` 加速 `12.80x`）。
8. **如何保证 `VectorIndex` 的跨平台行为正确且无内存/并发隐患？**  
   [vector_index.cpp](../src/kernels/vector_index.cpp) 在每向量添加和查询时执行统一的 L2 归一化与 NaN/Inf 校验，并通过 `has_native_fp16()` / `has_native_dotprod()` 探测硬件能力（`native_fp16=1`, `native_dotprod=1`）；[test_vector_index.cpp](../tests/test_vector_index.cpp) 覆盖边界输入、同分最小 ID tie-break、`M=256/2048` Top-1/Top-5 一致性与 4 线程并发查询，已在 Release / ASan / TSan 下全量通过，`ev_clip_bench` 也在板端 ASan/LSan 下确认 0 泄漏（[asan_clip.log](../../outputs/m8/asan_clip.log)）。
