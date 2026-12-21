# M6 量化精度与带宽实验笔记

## 1. PTQ 原理

后训练量化（PTQ）使用经过训练的浮点模型和一批代表性输入来估计激活分布。非对称仿射量化用 `q = clip(round(x / s) + z, qmin, qmax)` 编码，解码为 `x̂ = s × (q − z)`。`s > 0` 是步长，`z` 是零点，实数 0 的编码为 `z`。范围选得太宽会使量化台阶变粗，范围太窄会裁剪峰值。校准应覆盖部署中常见的尺寸、类别、背景和光照，预处理必须与推理契约一致。

逐层量化在一个权重张量内共享尺度。逐通道量化可为每个卷积输出通道选尺度，因而动态范围较小的通道可保留更多有效码值。报告中的 `layer` / `channel` 是 Toolkit2 的配置值。实际激活、权重和偏置的位宽与量化参数以编译产物及 Runtime 张量属性为准。

| 校准算法 | 选择范围的原则 | 实践取舍 |
| --- | --- | --- |
| `normal` | 由校准张量的范围统计估算量化参数。 | 转换快，适合作为基线。 |
| `kl_divergence` | 对激活直方图尝试裁剪阈值，比较原分布和量化近似的 KL 散度。 | 分布不均匀时值得对照，耗时高于 `normal`。 |
| `mmse` | 选择量化后均方重建误差较小的范围。 | 搜索更慢，张量误差较小也需要用检测 AP 验证。 |

项目采用 RKNN-Toolkit2 `1.5.0+1fa95b5c` 和板端 RKNN Runtime `1.5.0`。校准算法和输入输出类型契约见 Rockchip 的同版本文档。 [Toolkit2 1.5.0 故障排查指南](https://git.iwulin.tech/wulin/rknn-toolkit2/raw/branch/v1.5.0/doc/Rockchip_Trouble_Shooting_RKNN_Toolkit2_EN-1.5.0.pdf)

## 2. Part A 评测与 Part B 精度回收

固定 COCO `val2017` 的 500 张评测图，校准集按 COCO image ID 和文件 SHA-256 检查零重叠。ONNX FP32 与板端 FP16/INT8 统一 letterbox、每网格单类 top-1、置信度、NMS、`max_det` 和 COCO 类别映射。对照总体 AP、尺度 AP、逐类 AP 和实拍单帧结果，可区分均值变化与某一类别或者阈值附近的变化。 [评测集清单](../../outputs/edgevision-m6-part-a/eval-set-manifest.json) · [校准集重叠检查](../../outputs/edgevision-m6-part-b/calib-overlap.log)

| Part A | mAP@[.50:.95] % | AP50 % | APs % | APm % | APl % | 500 图分数 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| ONNX FP32 | 38.416811 | 52.895201 | 23.511805 | 43.027413 | 55.252119 | [JSON](../../outputs/edgevision-m6-part-a/onnx-fp32-scores.json) |
| Board 4 FP16 | 38.060761 | 52.505162 | 21.748355 | 43.084313 | 55.496044 | [JSON](../../outputs/edgevision-m6-part-a/board4-fp16-scores.json) |
| Board 4 INT8 | 37.498229 | 51.611702 | 21.734472 | 42.943461 | 54.215507 | [JSON](../../outputs/edgevision-m6-part-a/board4-i8-scores.json) |

FP32 → FP16 的总体变化为 −0.356050 pp，FP16 → INT8 为 −0.562532 pp。相对 FP32，FP16 的主要逐类跌幅包括 suitcase −7.957 pp、mouse −4.403 pp 和 toothbrush −3.715 pp。相对 FP16，INT8 的最大跌幅包括 parking meter −11.650 pp、oven −5.093 pp、bed −4.989 pp、toilet −4.237 pp 和 suitcase −4.097 pp，bear 则上升 4.630 pp。整体均值掩盖了类别间的差异，逐类排序应放回 500 张固定样本的口径解读。 [FP32 逐类 AP](../../outputs/edgevision-m6-part-a/onnx-fp32-per-class.csv) · [FP16 逐类 AP](../../outputs/edgevision-m6-part-a/board4-fp16-per-class.csv) · [INT8 逐类 AP](../../outputs/edgevision-m6-part-a/board4-i8-per-class.csv)

Part B 的 16 行包括 9 个纯 PTQ、5 个混合精度和 2 个 M2 基线。`normal/100` 仅改变权重量化粒度时，`channel` 得到 37.466313%，`layer` 得到 36.451788%，差 +1.014524 pp。逐通道范围更贴合各卷积过滤器的幅值分布，可以减轻少数大幅值通道拉宽共享范围的影响。该数值只归属于这对控制了算法、图像数量和评测集的配置。 [16 组结果](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)

`hybrid_head_outputs` 的 37.421776% 低于相同校准配置的 `channel_normal_100` 约 0.044536 pp，P50 由 28.835 ms 增至 36.632 ms，输出阶段由 2.900 ms 增至 9.973 ms。检测头末端保留 FP16 仍会接收前序量化激活，张量相似度高低也与 COCO AP 的排序目标不同。结合 Part C 的输出 A/B 可测量增加的 CPU 浮点输出成本。预算内最高的新配置 `channel_normal_300` 得到 37.487744% 和 28.890 ms，精度仍略低于 M2 INT8。最终保留 M2 INT8，50% 差距回收目标未达成。 [全配置](../../outputs/edgevision-m6-part-b/summary-all-configs.csv) · [选型 JSON](../../outputs/edgevision-m6-part-b/recommendation.json) · [帕累托图](../../outputs/edgevision-m6-part-b/pareto.png)

其余四个混合候选 `top2`、`top5`、`top10`、`head_cls3` 的 mAP 分别为 37.417676%、37.419362%、37.295414%、37.419362%，P50 分别为 29.651、32.957、37.975、31.554 ms。`top10` 还超过了 37.6792 ms 延迟预算。选更多张量升精度同时改变转换和输出路径，实际结果需要按编译配置逐组验证。 [混合配置原始测量](../../outputs/edgevision-m6-part-b/4/evidence/bench/) · [汇总表](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)

## 3. RK3588S 混合精度选层

1. 先将逐通道 INT8 的低相似度张量映射到 backbone、neck 和检测头分支。区分局部误差与沿图累积的误差，并从 Toolkit2 step1 产物获取可以实际配置的节点名。 [混合精度实际节点配置](../../outputs/edgevision-m6-part-b/hybrid_physical_spec.json)
2. 用小范围升精度、同类分支一起升精度等对照测实际 AP。融合和张量重命名可能改变名单与运行时算子的对应关系。比较 `accuracy_analysis`、导出 manifest、逐层 Runtime 表与输出属性。 [Part B 逐层分析](../../outputs/edgevision-m6-part-b/accuracy_analysis) · [Part B 全配置数据](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)
3. 预算中同时考虑新增转换算子、较宽的中间张量、CPU 输出转换和三核并发争用。部分输出为 FP16 的混合模型应逐张量检查 `attr.type` 和量化参数，保留 INT8 的原始量化输出和阈值过滤路径。以代表性样本和固定评测集上实际的框、AP、延迟和吞吐选型。

## 4. Part C 带宽与算力归因

用同一输入、预热、模型和 SDK 版本测量。一次固定 NPU 时钟扫 DMC，一次固定 DMC 时钟扫 NPU。`run_ms` 主要反映调用 `rknn_run` 的墙钟时间，`output_ms` 反映 `rknn_outputs_get` 的墙钟时间，`infer_ms` 是 input/run/output 之和。CPU 后处理另行计时。共享 DMA-BUF 输入已经绑定，所以 `input_ms` 在这条入口中为 0。POOL3 用三个独立核并发处理，CPU 百分比按进程 CPU 时间除以墙钟时间计算，超过 100% 表示平均使用一个以上的逻辑 CPU。

逐层采集影响总延迟，用 NPU 执行行时间之和作分母比较层占比。估算逻辑张量流量时将输入（含常量和权重）和输出各计一次，用行 dtype 估算字节宽度，并保留 SDK `RW(KB)` 字段作为另一组估计。卷积近似使用 `2 × 输出元素数 × 每个输出的权重元素数` 估算运算量。缓存命中、步长对齐、重复读写、融合、偏置和混合位宽会影响实际流量。SDK 估算的 DDR/NPU 周期相差至少 25% 时给出倾向，最终结合独立扫频的观察结果归因。

FP16 输出 A/B 将同一模型输出从 SDK 转 FP32 切换为 `want_float=0` 的原始半精度，应用只在后处理读取值时转成浮点。原始输出时间含数据搬运、布局重排、同步和 SDK 固定开销。两组 `output_ms` 差值表示请求 FP32 的净额外耗时，应再比较 `output_ms + postprocess_ms` 和检测框。

三个网格共有 `80² + 40² + 20² = 8400` 个位置，每个位置输出 64 个框分布值、80 个类别值和 1 个分数和。逻辑输出为 1,218,000 个元素。全 INT8 从 SDK 取 1,218,000 B，全 FP16 原始取 2,436,000 B、默认 FP32 取 4,872,000 B。`hybrid_head_outputs` 对外只将三组框分布输出升为 FP16，默认输出总量为 2,830,800 B，原始模式为 1,755,600 B。M2 的 INT8/FP16 `output_ms` 为 2.903/20.814 ms，Part B 的混合输出为 9.973 ms。INT8 的较窄输出和整数阈值路径消除了 SDK 的整张量 FP16 → FP32 扩宽。混合模型虽保留 INT8 类别输出，537,600 个浮点框分布元素仍经过默认扩宽。 [M2 INT8](../../outputs/edgevision-m2-review/review-i8-dma.log) · [M2 FP16](../../outputs/edgevision-m2-review/review-fp16-dma.log) · [Part B 混合输出](../../outputs/edgevision-m6-part-b/4/evidence/bench/hybrid_head_outputs.core0.log)

| Part C 模型 | NPU 行 / Top 1 | SDK 周期偏访存 / 偏计算（NPU 时间 %） | DMC / NPU 从低到高时 `run_ms` 变化 |
| --- | --- | ---: | ---: |
| `m2_fp16` | 158 / `exSwish:/model.0/act/Sigmoid_2swish`，1594 µs，3.15% | 70.73 / 23.14 | −54.36% / −40.18% |
| `m2_i8` | 98 / `Conv:/model.0/conv/Conv`，2012 µs，11.72% | 41.33 / 48.75 | −21.86% / −60.51% |
| `hybrid_head_outputs` | 110 / `Conv:/model.0/conv/Conv`，1946 µs，9.15% | 47.50 / 45.98 | −26.83% / −61.61% |

DMC 测量点为 528、1560、1848 MHz，NPU 固定 1000 MHz。NPU 测量点为 300、700、1000 MHz，DMC 固定 1848 MHz。POOL3 的 DMC 高低点由 FP16 9.821 → 24.521 FPS、INT8 75.000 → 119.959 FPS、混合 58.147 → 91.542 FPS，说明三核并发时三者都暴露出 DDR 敏感度。每个频点采样一次，图中使用 devfreq 报告的时钟，绝对推理时间来自关闭逐层采集的跑分。 [逐层 Top 15](../../outputs/edgevision-m6-part-c/4/top15.json) · [逐点数据](../../outputs/edgevision-m6-part-c/4/frequency-sweep.csv) · [敏感度](../../outputs/edgevision-m6-part-c/4/sensitivity.csv) · [频率曲线](../../outputs/edgevision-m6-part-c/bandwidth-profile.png)

同样锁定 DMC 1848 MHz / NPU 1000 MHz，FP16 `output_ms` 12.941 → 8.167，净减少 4.774 ms（36.9%），`output + post` 13.579 → 9.944 ms。混合输出分别为 10.786 → 5.467，净减少 5.319 ms（49.3%），`output + post` 12.440 → 7.376 ms。FP16 的 8 框和混合的 5 框逐一吻合，最低 IoU 均为 1.000000，置信度差在打印的千分位为 0。FP16 这两次的 `run_ms` 有 8.758 ms 的变化，raw 跑分的流水线 FPS 低于默认跑分，单次 A/B 可以量化输出路径差值，对实际服务总吞吐仍须重新测量。 [A/B 原始日志与逐框比较](../../outputs/edgevision-m6-part-c/4/want-float-ab.json)

## 5. 面试追问

1. **INT8 比 FP16 掉了多少精度？** 500 张冻结图上 mAP@[.50:.95] 从 38.060761% 降至 37.498229%，差 0.562532 pp。两者用相同置信度、NMS 和每格 top-1。 [FP16 打分](../../outputs/edgevision-m6-part-a/board4-fp16-score.log) · [INT8 打分](../../outputs/edgevision-m6-part-a/board4-i8-score.log)
2. **总体只差半个点，单类会怎样？** Parking meter 由 55.446% 变为 43.795%，下降 11.650 pp。Bear 提升 4.630 pp。实拍样本的 INT8 漏了盆栽，办公桌与 FP16 框的 IoU 为 0.473892。 [FP16 逐类](../../outputs/edgevision-m6-part-a/board4-fp16-per-class.csv) · [INT8 逐类](../../outputs/edgevision-m6-part-a/board4-i8-per-class.csv) · [实拍复核](../../outputs/edgevision-m6-part-b/m2-recheck/comparison.json)
3. **为什么逐通道有效？** 同为 `normal/100`，按通道拟合尺度让幅值较小的卷积过滤器保留更细的量化台阶，mAP 从逐层的 36.451788% 增至 37.466313%，差约 1.015 pp。 [粒度对照](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)
4. **校准图越多、算法越复杂就越好吗？** `channel_normal_20` 到 `channel_normal_300` 从 37.156735% 升至 37.487744%。100 图的 KL 和 MMSE 都是 37.017967%，低于同规模 `normal` 的 37.466313%。用冻结评测集的 AP 判定。 [算法与规模扫描](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)
5. **怎么选混合精度层？** 最敏感的探针张量 `/model.22/cv3.2/cv3.2.2/Conv_output_0` 的单层余弦为 0.986950。保留末端 head 输出的混合模型 mAP 为 37.421776%，低于 `channel_normal_100` 的 37.466313%。先用局部误差生成候选，再用 AP 和真实输出成本决定取舍。 [敏感度](../../outputs/edgevision-m6-part-b/accuracy_analysis/channel_normal_100/top-10-sensitive-layers.csv) · [精度与时延](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)
6. **为什么最终保留 M2 INT8？** 预算是 `28.984 × 1.3 = 37.6792 ms`。预算内最佳新配置 `channel_normal_300` 为 28.890 ms、37.487744%，与原 INT8 相比少 0.010484 pp。保留原模型回收率为 0%，50% 目标未达成。 [选型](../../outputs/edgevision-m6-part-b/recommendation.json)
7. **怎样用逐层表判断瓶颈？** INT8 第一层卷积占 NPU 时间 11.72%，约 30.85 ops/B，周期估计偏访存。一个 head 卷积约 681.61 ops/B，估计偏计算。用逐层采集比较占比，关闭采集后测单核整段与三核吞吐，再用两种时钟分别做验证。 [Top-15 与估算方法](../../outputs/edgevision-m6-part-c/4/top15.json)
8. **如何区分 DDR 和 NPU 算力限制？** FP16 的 DMC 扫频将 `run_ms` 从 246.386 降到 112.442 ms（−54.36%），NPU 扫频降 40.18%。INT8 两个降幅分别为 21.86% 和 60.51%，说明它对 NPU 时钟更敏感，同时三核吞吐仍受 DDR 影响。 [扫频与敏感度](../../outputs/edgevision-m6-part-c/4/sensitivity.csv)
9. **为什么混合精度的 `output_ms` 从约 3 ms 增到约 10 ms？** Part B 的混合模型为 9.973 ms，三个 FP16 框张量在默认路径扩为 FP32。Part C 改为 raw 后，混合模型输出从 10.786 降到 5.467 ms，`output + post` 减少 5.064 ms。5 个检测框的 IoU 均为 1.000000，打印置信度一致。 [Part B 输出日志](../../outputs/edgevision-m6-part-b/4/evidence/bench/hybrid_head_outputs.core0.log) · [Part C A/B](../../outputs/edgevision-m6-part-c/4/want-float-ab.json)
10. **走 DMA-BUF 后为什么 `run_ms` 还可能包含数据处理？** 输入已经绑定，应用计时的 `input_ms` 在本轮均为 0.000 ms。FP16 的采集原文中 Runtime 的 CPU `InputOperator` 仍报告 54,898 µs。它反映采集模式下 Runtime 内部的输入工作，绝对时延以关闭采集的 DMA-BUF 跑分为准。 [FP16 Runtime 采集](../../outputs/edgevision-m6-part-c/4/perf_detail/m2_fp16.txt) · [未开启采集的 CORE_0](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.core0.log)
