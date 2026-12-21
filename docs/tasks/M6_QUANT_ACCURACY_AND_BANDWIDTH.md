# 任务书 M6：INT8 量化精度回收与 NPU 带宽画像

> **状态**：✅ 已结项（Part A ✅、Part B ✅、Part C ✅；Part D 可选未启动）
> **预计周期**：2–3 周（Part A / Part B / Part C 三个独立验收子阶段，Part D 可选）
> **求职定位**：把项目从“工程链路跑通”补到“能用数据讲清精度、延迟、带宽的取舍”。面试要能回答三问：
> 1. INT8 相比 FP16 到底掉了多少 mAP？
> 2. 用什么方法找回来，代价是多少毫秒？
> 3. 瓶颈在算力还是在搬数据？证据是什么？

---

## 0. 背景与现状（来自 M2–M5 已验收数据）

| 现状 | 证据 | 缺口 |
| :--- | :--- | :--- |
| INT8 PTQ 推理比 FP16 快约 4 倍（单核 33.7 ms vs 136.1 ms） | `docs/BENCHMARK_TEMPLATE.md` M2 节 | 精度只比了**一张实拍帧**：INT8 少了盆栽框，办公桌框 IoU 0.47 |
| 校准集只有 20 张 COCO 图（`models/.cache/coco_subset_20.txt`），`normal` 算法 | `scripts/export_yolov8_rknn.py`、`models/yolov8n_manifest.json` | 没比较过校准集规模、量化算法和粒度 |
| FP16 的 output 段 20.8 ms、复制输入 55.6 ms；INT8 的 output 段只有 2.9 ms | M2 Review 共享 DMA-BUF 与复制对照表 | 没有逐层耗时和 DDR 频率扫描，“带宽瓶颈”还是推断 |
| 板端运行时与 Toolkit 均为 `1.5.0` | `docs/ENV_REPORT.md` | 换版本会让已有基线全部作废，见红线 §2.1 |

---

## 1. 子阶段拆解与目标

### Part A：mAP 评测工具 + FP32 / FP16 / INT8 三条基线（本轮先执行）

1. **固定评测集（PC 端，`scripts/m6_make_eval_set.py`）**
   - 数据源统一锁定为 COCO `val2017`（5,000 张，~1 GB）+ `annotations_trainval2017`（~241 MB），避免下载 18 GB `train2017`。从 `val2017` 按固定种子抽 **500 张**，生成 `models/.cache/m6_eval_500.txt` 与 `instances_val2017_subset500.json`（只保留这 500 张的标注）；其余 4,500 张供 Part B 抽取零重叠校准集。
   - **评测集和校准集不得重叠**：脚本按 **COCO image_id 与文件 SHA-256 双重检查**，确保评测清单与现有 `coco_subset_20.txt` 以及后续所有校准清单交集为空，交集为空时才写清单。
   - 清单中记录每张图的 SHA-256 和抽样种子，写入 `outputs/edgevision-m6-part-a/eval-set-manifest.json`。COCO 图片和标注**不提交进 Git**（位于 `models/.cache/` 下，由 `.gitignore` 忽略）。
2. **板端批量推理工具 `ev_eval`（`src/` 新增独立可执行文件，不改 `edge_vision` 默认行为）**
   - **预处理复用与 RGA RGB 契约**：现有 `RgaProcessor` 仅支持偶数尺寸、宽 16 对齐的 NV12 输入，而 COCO JPEG 包含大量奇数宽高且非 16 对齐原图（且 JPEG→NV12 会引入 4:2:0 采样与 BT.601 往返误差）。在 `RgaProcessor` 中新增 `letterbox_rgb_to_rgb`（输入 RGB888 行宽按 16 像素补齐 stride、`input_rect` 取原图可见区），并在板端实测验证 RGA3 对奇数宽高的支持（若 RGA3 拒绝奇数 `input_rect`，明确统一 pad 到偶数并在 ONNX 参考脚本中严格同步）。
   - **后处理扩展**：复用现有 `RknnDetector` + `YoloPostProcess`，给 `YoloPostProcess` 与 `RknnDetectorConfig` 增加可选 `max_det`（默认 `0` 表示不限制，保持 M3/M4 零变更）。说明口径：当前 `YoloPostProcess` 为**每网格单类 top-1**（非 Ultralytics 多标签），ONNX 参考侧须保持完全一致以保证 FP32/FP16/INT8 严格公平对比，并在报告中注明该口径与官方 Ultralytics 37.3 mAP 的差异。
   - CLI：`ev_eval --model <rknn> --list <txt> --out <json> --conf 0.001 --nms 0.7 --max-det 300 [--core 0|1|2]`。
   - 按 COCO results 格式输出 JSON（`image_id`、`category_id` 为 COCO 91 类映射、`bbox` 为原图坐标 `xywh`、`score`）。
   - 同一份输出里记录每张图的 `infer_ms` / `postprocess_ms` 统计，以及模型 SHA-256。
   - 后处理在 `conf=0.001`、`max-det=300` 下必须正确，包括候选数暴涨（接近 8,400 格）时的行为、截断上限以及 `score_sum` 出现 `sum_threshold <= 0` 负阈值边界时不会误丢有效格。补单测：低阈值、`score_sum` 负阈值边界、`max_det` 截断、类别映射、坐标还原到原图（含非正方形及奇数尺寸原图）。
3. **PC 端参考与打分（`scripts/m6_eval_onnx.py`、`scripts/m6_coco_score.py`）**
   - 先核验运行环境（Toolkit2 `1.5.0+1fa95b5c` 仅支持 Linux x86_64 Python 3.10，确认对应 WSL/Linux 环境中 `onnxruntime`、`pycocotools`、`rknn-toolkit2==1.5.0+1fa95b5c` 可用）。
   - 用 `onnxruntime` 跑 `models/yolov8n.onnx` 的 FP32 结果，预处理和后处理**逐项对齐板端**（letterbox 114 灰边、取整/奇数尺寸契约、每网格 top-1、阈值、NMS、`max_det=300`、类别映射），作为精度上限。
   - 用 `pycocotools` 打分，输出 mAP@0.5:0.95、mAP@0.5、APs/APm/APl，以及 **80 类逐类 AP**。
   - **评测工具自检**：拿至少 1 张图（含非正方形图）交叉验证 ONNX FP32 和板端 FP16 的框（同一目标 IoU ≥ 0.95 视为对齐），再算 500 张的 mAP。
4. **三条基线**：FP32（ONNX/PC）、FP16（板端）、INT8 现状（板端，`normal` 算法 + 20 张校准图）。

### Part B：量化精度回收实验与帕累托曲线（Part A 通过后执行）

转换在 PC 端用 **Toolkit2 `1.5.0+1fa95b5c`**（与已有导出环境相同）。扩展 `scripts/export_yolov8_rknn.py` 或新增 `scripts/m6_quant_sweep.py`，每个配置输出 `.rknn` 和 manifest（配置参数、校准清单哈希、模型 SHA-256）。

1. **校准与算法扫描（不做混合精度）**
   - 校准集规模：20 / 100 / 300 张，统一从评测集以外的 `val2017`（剩余 4,500 张）抽取，与评测集及 `coco_subset_20.txt` 零重叠（COCO ID + SHA-256 双校验）。
   - 量化算法：`normal` / `mmse` / `kl_divergence`（注意 `mmse` 在 300 张图上 CPU 耗时可能极长，可限定 `mmse` 只跑 20 / 100 张并记录转换耗时，避免无意义长卡）。
   - 量化粒度：`quantized_method` 取 `layer` 和 `channel`。
   - 不必跑满所有组合：先固定 `channel` 扫算法和规模，再拿最优组合对照 `layer`。总配置数控制在 **≤ 10 个**，每个配置都在板端跑 500 张 mAP 和延迟。
2. **逐层敏感度分析**
   - 用 Toolkit `accuracy_analysis`（以 FP32 模拟结果为参照）导出逐层余弦相似度，保存原始输出。
   - 汇总误差最大的前 10 层，标出层名、算子类型、所在位置（backbone / neck / head 各分支）。
3. **混合精度（hybrid quantization）**
   - 用 `hybrid_quantization_step1/step2`，以 step1 导出的 `.quantization.cfg` 中实际节点名为准，按敏感度从高到低把 **K 层**保留为 FP16，K 至少取 3 档（例如 2 / 5 / 10 层，或按“只放 head 输出分支”“放 head + neck”这样有物理意义的分组）。
   - 每个混合配置测：500 张 mAP（`ev_eval`），以及**直接复用线上 `ev_infer_demo`（`m2_sample.nv12` + `--input-dmabuf`）**测单核 `CORE_0` 推理 P50/P99（≥ 300 次，预热后；`ev_infer_demo` 补输出 P50/P99）和三核**并发**吞吐（`--pool 3`，500 帧）、模型文件大小。测延迟时固定 NPU `performance`（测后恢复）或同步记录 NPU 频率，避免 `rknpu_ondemand` 抖动污染帕累托横轴。
4. **帕累托图与选型 + M2 实拍帧闭环验证**
   - 产出 `outputs/edgevision-m6-part-b/pareto.png` 和对应 CSV（横轴单核推理 P50 ms，纵轴 mAP@0.5:0.95，每个点标配置名）。
   - 给出**推荐配置**和理由。判断标准：在延迟不超过 INT8 基线 1.3 倍的前提下，FP16 与 INT8 之间的 mAP 差距收回多少。
   - **目标**（可以达不到，但要如实报告）：收回 ≥ 50% 的差距。如果差距本身 < 0.5 个点，就如实写“INT8 PTQ 对该模型已足够”，把重点放在逐类 AP 的差异上。
   - **M2 实拍帧闭环**：用推荐配置在 `models/.cache/m2_sample.nv12` 上复跑一次 `ev_infer_demo`，对比 M2 FP16 / INT8 观察“盆栽框漏检与办公桌 IoU 0.47”是否改善。
5. **推荐配置接入线上（可选，不影响验收）**：推荐配置的单路 `edge_vision` 能正常出框，4 路 60 FPS 跑满 180 s 不掉帧。

### Part C：NPU 带宽与逐层耗时画像（Part B 通过后执行，可与 B 的板端测量交错，但硬件操作串行）

1. **逐层耗时**
   - 在 `RknnDetectorConfig` 增加默认关闭的 `collect_perf_detail`（启用时以 `RKNN_FLAG_COLLECT_PERF_MASK` 初始化），并在 `ev_infer_demo`（或 `ev_eval`）加 `--perf-detail` 调用 `rknn_query(RKNN_QUERY_PERF_DETAIL)`。
   - 分别保存 FP16、INT8 基线、推荐混合配置的逐层耗时原文，汇总耗时前 15 的层。
   - 注意开启性能采集会改变总耗时：逐层数据只看占比，绝对延迟仍以关闭采集时的测量为准。
2. **DDR 频率扫描**
   - 先只读记录 `/sys/class/devfreq/` 下 DMC（DDR）节点的 `available_frequencies`、`governor`、`cur_freq`。
   - NPU governor 固定为 `performance`，DDR 依次锁到 **≥ 3 档**（最低、中间、最高）。每档复用 `ev_infer_demo` 测 FP16、INT8、推荐配置的单核 input / run / output / 总耗时（≥ 300 次）和三核并发吞吐。
   - 测完以及异常退出时（`trap`）**必须恢复原 governor 和频率**，并留存恢复前后的读数。
   - 如果 DMC 节点不存在或不可写：如实记录，改为“NPU 频率扫描 + 逐层耗时 + 张量字节数估算”，不得绕过权限。
3. **归因分析**
   - 对每个模型和每个阶段给出耗时对 DDR 频率的敏感度（例如 DDR 从最低到最高时耗时下降的比例），对比 NPU 频率扫描的敏感度（可复用 M5 的 NPU 调频数据）。
   - 用逐层数据配合每层输入输出张量的字节数，把主要层粗分为“受访存限制”和“受计算限制”，结论只写数据能支持的部分。
   - **FP16 output 段 20.8 ms 定量拆解**：当前 `RknnDetector` 对 FP16 输出设置 `output.want_float = 1`（由 `librknnrt` 在 CPU 侧做布局重排 + FP16→FP32 转换），而 `YoloPostProcess` 已支持 `TensorType::Float16`。增加一组受控对照（`want_float = 1` vs `want_float = 0` 原生 FP16，搭配 `YoloPostProcess` 计时），定量拆出 20.8 ms 中“数据回写/布局转换”与“FP16→FP32 转换”的各自占比，并与 INT8 2.9 ms 对照。
4. **小型 roofline 图（可选）**：横轴为算术强度（FLOPs/Byte，按层估算），纵轴为实测吞吐，叠加按频率推出的 DDR 带宽上限和 NPU 峰值。图上每个估算值都要注明假设。

### Part D（可选）：能效测量，需要用户先采购硬件

- 用户提供 USB-C 功率计（可记录数据）或 INA226 模块后才启动，Codex 不得自行假设硬件存在。
- 测：空闲、单路、4 路 60 FPS 下的整板功率，算出 FP16 / INT8 / 推荐配置每帧耗多少焦耳、每瓦多少 FPS。
- 未启动不影响 M6 验收。

---

## 2. 架构与安全红线

1. **版本锁定**：Toolkit2 必须保持 `1.5.0+1fa95b5c`，板端 `librknnrt.so` 保持 `1.5.0`，**不得升级板端运行时**。如果确实需要新版 Toolkit 的功能，先停下来写评估报告，等 Tech Lead 批准。
2. **评测集纪律**：评测集和任何校准集零重叠，有脚本断言，结果留存日志。不得按评测集结果反复挑校准图（这会造成数据泄漏）。评测集抽定后就冻结。
3. **同一套代码**：板端评测必须复用线上的 `RgaProcessor` / `RknnDetector` / `YoloPostProcess`，评测专用逻辑只限 CLI 与 JSON 输出。
4. **不破坏既有接口**：M3 单路和 M4 四路的默认 CLI 与行为保持不变。双板 Release / ASan/LSan / Full TSan 全部 0 警告、100% 通过。新增单测纳入 CTest。
5. **硬件串行与系统还原**：遵守单写者规则。DDR / NPU governor 的临时修改要在正常结束和异常 `trap` 中都恢复原值，并有恢复日志。不得写入与本任务无关的 sysfs 节点。
6. **诚实归因**：每个“精度回收”或“带宽受限”的结论都要对应同一评测集、同一脚本、可复现的日志。收益小或为负的配置照样列出。
7. **产物管理**：`.rknn` / `.onnx` 与 COCO 数据不进 Git（由 `.gitignore` 忽略 `models/*.rknn`、`models/*.onnx`、`models/.cache/`）。只有推荐配置的 `models/*_manifest.json`（含 SHA-256 与复现命令）纳入 Git，模型本体放在 `models/.cache/` 或 `outputs/`。

---

## 3. 验收标准（Definition of Done）

### Part A
1. `ev_eval` 与新增单测合入，双板（至少鲁班猫 4 全套；1N 只需编译与单测通过）Release / ASan/LSan / Full TSan 0 警告、100% 通过，日志存 `outputs/edgevision-m6-part-a/`。
2. 评测集 manifest 和零重叠断言日志齐全。
3. 单图交叉验证：ONNX FP32 与板端 FP16 对齐（同一目标 IoU ≥ 0.95）。
4. 三条基线的 500 张 mAP 表（mAP@0.5:0.95、mAP@0.5、APs/APm/APl），附逐类 AP CSV 和每条基线的原始 results JSON。
5. 写入 `docs/BENCHMARK_TEMPLATE.md` 新增节 `## 6. M6 量化精度与带宽画像` → `### 6.1 评测工具与基线`。

### Part B
1. 每个量化配置的 manifest、转换日志、500 张 mAP、单核 P50/P99、三核吞吐、模型大小，汇总为一张表加一个 CSV。
2. 逐层敏感度前 10 层表，附原始 `accuracy_analysis` 输出。
3. ≥ 3 档混合精度配置的结果，帕累托图和 CSV。
4. 给出推荐配置及理由，如实写明 ≥ 50% 差距收回的目标是否达成。
5. 写入 `BENCHMARK_TEMPLATE.md` `### 6.2 量化精度回收`。

### Part C
1. 三个模型的逐层耗时原文和前 15 层汇总。
2. DDR ≥ 3 档（或如实记录不可行后的替代方案）× 三个模型的分段耗时与三核吞吐表，governor 恢复日志。
3. 归因结论：区分受访存限制与受计算限制，并解释 FP16 和 INT8 output 段耗时差异。每条结论都附日志链接。
4. 写入 `BENCHMARK_TEMPLATE.md` `### 6.3 带宽与逐层画像`，环境变更写入 `docs/ENV_REPORT.md`。

### 结项（全部 Part 通过后）
1. 新增 `docs/QUANTIZATION_NOTES.md`：PTQ 原理（scale / zero-point、逐层与逐通道量化、各校准算法的区别）、本项目的实验结论、混合精度选层思路、带宽归因方法，以及 **10 个高频面试追问及基于本项目数据的回答**。
2. 板端现场清理：0 残留进程，governor 已恢复，0 临时密钥泄露。
3. 由 Tech Lead 出具 `docs/reviews/M6_PART_*_REVIEW.md`，并更新 `docs/site/SYNC_BRIEF.md`（Codex 不改这两类文件）。

---

## 4. 交付给简历的实测条目（已按 M6 结项数据回填）

- 搭建复用线上 RGA3 + RKNN + C++ 后处理的板端 COCO 500 张 mAP 评测工具 `ev_eval`（规避 RGA3 1 像素偏移硬件限制并修复 OpenCV TBB 泄漏，跨端单图对齐 IoU `0.999772`），量化 YOLOv8n 在 RK3588S 上 INT8 PTQ 相对板端 FP16 的精度损失为 **0.56 个百分点**（`38.06% → 37.50%`，大目标 `APl` 降 `1.28 pp`）。
- 锁定 Toolkit2 `1.5.0` 完成 16 组粒度/算法/校准规模与 FP16/INT8 混合精度帕累托扫描：证实逐通道量化较逐层提升 **+1.015 个百分点**（`37.47%` vs `36.45%`），`normal` 优于 `kl_divergence`/`mmse` 约 `0.45 pp`，100–300 张校准收敛 20 图方差；证伪“仅将敏感检测头回退 FP16 即可收回差距”的直觉，最终保留逐通道 INT8 实现单核 P50 **9.20×** 加速（`28.98 ms` vs `266.80 ms`）与三核并发 **119.1 FPS**。
- 通过 `RKNN_QUERY_PERF_DETAIL`、DMC（`528→1848 MHz`）与 NPU（`300→1000 MHz`）独立扫频及 `want_float` 受控 A/B，实证 FP16 偏访存受限（`run_ms` 对 DDR 降幅 `-54.36%` > NPU `-40.18%`，`exSwish` 未融合占 `70.73%` 访存时间）、INT8 单核偏算力受限（对 NPU 降幅 `-60.51%` > DDR `-21.86%`，三核并发仍受 DDR 影响 `+59.95%`），并将 FP16/混合输出 `want_float=0` 原生半精度读出净降 `4.77 / 5.32 ms`（框 IoU `1.000000`）。
