# M6 Part B 独立评审报告（量化精度回收实验与帕累托选型）

- **评审角色**：Antigravity Main Session（`Neon High` — Tech Lead / Reviewer）
- **执行工单**：[M6_QUANT_ACCURACY_AND_BANDWIDTH.md](../tasks/M6_QUANT_ACCURACY_AND_BANDWIDTH.md)（仅 Part B，分 B-1 脚本/C++、B-2 宿主机 Docker Toolkit2 1.5.0 转换、B-3 板端实测与文档三阶段闭环）
- **评审结论**：**PASS（通过验收，可进入 Part C）**
- **评审日期**：2026-12-07

---

## 1. 范围、版本锁定与协作红线核查

| 核查项 | 独立复核结果 | 证据 |
| :--- | :--- | :--- |
| 版本锁定 | ✅ 宿主机 Docker 镜像 `edgevision-rknn-toolkit2:1.5.0`（`python:3.10-slim-bookworm`）实测 `rknn-toolkit2=1.5.0+1fa95b5c`，与板端 `librknnrt 1.5.0` 严格一致；未升级任何版本 | [toolkit-env.log](../../../outputs/edgevision-m6-part-b/toolkit-env.log)、[ENV_REPORT.md](../ENV_REPORT.md#m6-part-b--toolkit2-模型构建环境) |
| 零数据泄漏 | ✅ 20 / 100 / 300 嵌套校准集抽自 `val2017` 剩余 4,500 张，对 `m6_eval_500.txt`、`eval-set-manifest.json` 与 `coco_subset_20.txt` 共 9 组校验全部 `image_id_overlap=0`、`sha256_overlap=0` | [calib-overlap.log](../../../outputs/edgevision-m6-part-b/calib-overlap.log) |
| 角色边界与代码洁净度 | ✅ Codex 仅编辑 `src/inference/infer_demo.cpp`（+10 行，仅补 `infer_ms_p50` / `infer_ms_p99`，不改既有 CLI 与均值输出）、`scripts/m6_{make_calib_sets,quant_sweep,plot_pareto}.py`、`docs/BENCHMARK_TEMPLATE.md`、`docs/ENV_REPORT.md`；容器运行遗留于仓库根目录的两份临时文件 `check0_base_optimize.onnx` / `check3_fuse_ops.onnx` 已在审计中删除；`docs/site/index.html` 的变更系独立站点会话改动，未予覆盖 | `git status -su`、`git diff -- src/inference/infer_demo.cpp` |
| NPU `devfreq` 恢复与板端清理 | ✅ 鲁班猫 4 测试前 `rknpu_ondemand / 1000000000 Hz`，测试期间 `performance / 1000000000 Hz`，退出 `trap` 恢复 `rknpu_ondemand / 1000000000 Hz`（`restored=yes`）；4 与 1N 临时工作区均已移除、残留进程 `0`、`authorized_keys` 哈希一致 | [npu-governor.log](../../../outputs/edgevision-m6-part-b/4/evidence/npu-governor.log)、[4 终态](../../../outputs/edgevision-m6-part-b/4/stage-b3-final-state.log)、[1N 终态](../../../outputs/edgevision-m6-part-b/1n/stage-b3-final-state.log) |
| 链接完整性 | ✅ `docs/BENCHMARK_TEMPLATE.md` 第 6.2 节全部 **30/30** 个本地相对链接 0 失效 | [BENCHMARK_TEMPLATE.md](../BENCHMARK_TEMPLATE.md#62-量化精度回收) |

> **注（B-2 透明记录）**：`scripts/m6_quant_sweep.py` 初版按 Toolkit2 `1.6+` 的 `cos | euc` 格式匹配 `error_analysis.txt`，在实机 `1.5.0` 上因输出仅含 `entire single` 两列而解析失败；Tech Lead 对该正则作了 3 行向下兼容补丁后一次通过 `accuracy-analysis` 与 `hybrid-step1/step2`。

---

## 2. DoD 逐项核验与核心工程结论

| DoD 项 | 核验结果 | 实测摘要与证据 |
| :--- | :--- | :--- |
| 非混合 PTQ 扫描（≤ 10 组） | ✅ PASS | 完成 9 组：`channel` × `normal(20/100/300)`、`kl_divergence(20/100/300)`、`mmse(20/100)` + `layer_normal_100`，全部上板实测 500 张 mAP + 300 次 CORE_0 P50/P99 + 500 帧三核并发 FPS |
| 逐层敏感度前 10 层 | ✅ PASS | 3 张校准探针 FP32 模拟器分析显示 Top-10 **全部集中在检测头 `model.22/cv3.*` 分类分支及 `ReduceSum`/`Sigmoid`/`Clip`**，最敏感层为 `/model.22/cv3.2/cv3.2.2/Conv_output_0`（单层余弦 `0.98695`） |
| ≥ 3 档混合精度 | ✅ PASS | 实测 **5 档**：`hybrid_top2`、`hybrid_top5`、`hybrid_top10`，外加 2 组物理分组 `hybrid_head_cls3`（3 个分类输出卷积 FP16）与 `hybrid_head_outputs`（3 分类卷积 + 6 框/类输出张量 FP16） |
| 帕累托图与诚实选型 | ✅ PASS | 已产出高清 [pareto.png](../../../outputs/edgevision-m6-part-b/pareto.png) 与 [summary-all-configs.csv](../../../outputs/edgevision-m6-part-b/summary-all-configs.csv)；明确记录 **未达 ≥50% 差距回收目标**，建议保留 **M2 INT8** |
| M2 实拍帧闭环复核 | ✅ PASS | `m2_sample.nv12` 复跑与 M2 原始结果完全复现（保留模型办公桌 IoU `0.473892`，`channel_normal_300` 微升至 `0.479771`，两者仍漏检低置信度盆栽框） |
| 双板构建与消毒器门禁 | ✅ PASS | 鲁班猫 4 与 1N 全部 6 组 Release / ASan+LSan / Full TSan 均 `-Wall -Wextra -Werror` **0 警告、11/11 CTest 通过** |

### 核心定量发现（面试核心素材）

1. **量化粒度收益最显著（`channel` 比 `layer` 高 1.015 个百分点）**：同为 100 张 `normal` 校准，`channel_normal_100`（`37.4663%`）比 `layer_normal_100`（`36.4518%`）高 **`+1.0145 pp`**，而单核 P50 延迟几乎一致（`28.835 ms` vs `29.625 ms`）。
2. **校准集规模稳定方差（20 → 100 → 300 单调提升并收敛）**：同批次随机抽样下，`channel_normal` 随校准图增加从 `37.1567%`（20 张）→ `37.4663%`（100 张）→ `37.4877%`（300 张）收敛至 `m2_i8` 基线（`37.4982%`），证实 20 张校准图受样本方差影响明显（可达 `~0.34 pp`），100–300 张可稳定收敛。
3. **量化算法对比（`normal` 显著优于 `kl_divergence` / `mmse`）**：在 YOLOv8n + Toolkit2 `1.5.0` 上，`kl_divergence`（`37.00%–37.04%`）与 `mmse`（`37.00%–37.02%`）均比 `normal` 低约 `0.45 pp`（且相同校准规模下 `kl_divergence` 与 `mmse` 虽导出不同 `.rknn` SHA-256、构建耗时不同，但 500 张板端 mAP/AP50/APs/APm/APl 逐位一致，疑似 Toolkit2 `1.5.0` 在 `channel` 模式下剪裁策略高度趋同）。
4. **混合精度不总是正向收益 + 为 Part C 埋下关键伏笔**：
   - 将检测头敏感层回退 FP16（`hybrid_top2/5/10`、`hybrid_head_cls3`、`hybrid_head_outputs`）后，mAP 落在 `37.295%–37.422%`，**未能超越纯 INT8（`37.466%–37.498%`）**——说明 `0.56 pp` 掉点并非仅由末端检测头单层误差引起，而是 backbone/neck INT8 累积误差（`entire_cosine` 在 `cv3.1.1` 已降至 `0.978`）所致；仅放开检测头反而引入额外 `INT8↔FP16` 边界转换开销。
   - **带宽/输出段直接前瞻**：一旦把 `80×80` 头输出张量切为 FP16（`hybrid_top10`、`hybrid_head_outputs`），`output_ms` 立刻从 **`~2.9 ms` 暴涨至 `~10.0 ms`**（三核吞吐从 `119 FPS` 跌至 `90–92 FPS`），直接呼应即将开展的 **Part C**（`want_float` 与 DDR 访存归因）。
5. **最终工程选型**：保留 **M2 INT8**（或大校准集方差更稳的 `channel_normal_300`），相比 FP16 单核 P50 加速 **9.20×**（`28.984 ms` vs `266.795 ms`）、三核并发吞吐提升 **4.88×**（`119.101 FPS` vs `24.404 FPS`）、模型体积缩小 **52.9%**（`3.78 MB` vs `8.03 MB`），mAP 仅代价 `0.5625 pp`。

---

## 3. 下一阶段（Part C）衔接建议

- Part B 已完全闭环，无阻塞项。
- **Part C（NPU 逐层耗时 + DDR 频率扫描 + FP16 20.8 ms 输出段拆解）** 仅需在鲁班猫 4 上执行（复用 M2 FP16、M2 INT8 及 1 组混合模型如 `hybrid_head_outputs`），无需 Docker，可直接由 Codex 执行并随后沉淀 `docs/QUANTIZATION_NOTES.md`。
