# M6 Part C 独立评审报告与 M6 结项结论（带宽、逐层耗时画像与量化知识沉淀）

- **评审角色**：Antigravity Main Session（`Neon High` — Tech Lead / Reviewer）
- **执行工单**：[M6_QUANT_ACCURACY_AND_BANDWIDTH.md](../tasks/M6_QUANT_ACCURACY_AND_BANDWIDTH.md)（Part C + 结项 `docs/QUANTIZATION_NOTES.md`；Part D 可选未启动）
- **评审结论**：**PASS（M6 Part C 通过验收，M6 正式结项；M0–M6 7/7 全部闭环）**
- **评审日期**：2026-12-07

---

## 1. 范围、版本锁定与安全红线核查

| 核查项 | 独立复核结果 | 证据 |
| :--- | :--- | :--- |
| 角色边界与接口兼容 | ✅ Codex 仅编辑 `src/inference/{rknn_detector.{hpp,cpp},infer_demo.cpp}`、`tests/test_postprocess.cpp`、`scripts/m6_{parse_perf_detail,part_c_board,run_part_c,summarize_part_c}.*`、`docs/{BENCHMARK_TEMPLATE,ENV_REPORT,QUANTIZATION_NOTES}.md` 及 `../outputs/edgevision-m6-part-c/`；`collect_perf_detail` 与 `raw_fp16_output` 均默认关闭，零破坏既有 M2–M5 行为；未触碰 `ROADMAP.md`、`docs/tasks/`、`docs/reviews/`、`docs/site/`、`.gitignore`、`AGENTS.md` | `git status -su`、`git diff` |
| 版本锁定 | ✅ 鲁班猫 4 实测 `/lib/librknnrt.so`（SHA-256 `c525301fd5...`）、RKNN Runtime `1.5.0 (e6fe0c678@2023-05-25T08:09:20)`、NPU 驱动 `0.9.8`；三份被测模型 SHA-256 全部与各自 manifest 吻合 | [runtime-library.log](../../../outputs/edgevision-m6-part-c/4/runtime-library.log)、[model-sha256.log](../../../outputs/edgevision-m6-part-c/model-sha256.log) |
| 双板构建与消毒器门禁 | ✅ 鲁班猫 4（`EV_BUILD_RK3588=ON`）与 1N（`OFF`）共 6 组 Release / ASan+LSan / Full TSan 全部 `-Wall -Wextra -Werror` **0 警告、11/11 CTest 100% 通过**；全部 37 次板端推理/扫频/A-B 命令均 `exit=0` | [verification-commands.md](../../../outputs/edgevision-m6-part-c/verification-commands.md) |
| DMC / NPU `devfreq` 恢复与板端清理 | ✅ 鲁班猫 4 退出 `trap` 与最终只读审计均确认 `dmc` 恢复 `dmc_ondemand`（`528/528/1848 MHz`）、`fdab0000.npu` 恢复 `rknpu_ondemand`（`1000/300/1000 MHz`），且 `devfreq-trap-mock.log` 覆盖正常退出、失败、SIGINT、SIGTERM 四种恢复路径；双板均 `workspace_removed=yes`、`residual_process_count=0`、`authorized_keys_unchanged=yes` | [4 清理](../../../outputs/edgevision-m6-part-c/4/final-cleanup.log)、[1N 清理](../../../outputs/edgevision-m6-part-c/1n/final-cleanup.log)、[恢复夹具](../../../outputs/edgevision-m6-part-c/4/devfreq-trap-mock.log) |
| 链接完整性 | ✅ 独立脚本验证：`BENCHMARK_TEMPLATE.md` §6.3 **91/91**、`ENV_REPORT.md` M6 节 **9/9**、`QUANTIZATION_NOTES.md` **41/41** 本地相对链接全部有效（连同 Part A 41/41、Part B 30/30，M6 总计 **212/212** 零失效） | 独立链接扫描 |

---

## 2. DoD 逐项核验与核心硬件归因结论

| DoD 项 | 核验结果 | 关键实测证据 |
| :--- | :--- | :--- |
| 三模型逐层耗时 Top 15 | ✅ PASS | `m2_fp16`（158 行，50,523 µs）、`m2_i8`（98 行，17,166 µs）、`hybrid_head_outputs`（110 行，21,259 µs）逐层采集原文与 45 行 Top-15 汇总齐全（[top15.csv](../../../outputs/edgevision-m6-part-c/4/top15.csv)） |
| DMC（DDR）与 NPU ≥ 3 档独立扫频 | ✅ PASS | 鲁班猫 4 DMC 可写，执行完整 **场景 A**（DMC 528 / 1560 / 1848 MHz @ NPU 1000 MHz + NPU 300 / 700 / 1000 MHz @ DMC 1848 MHz）并产出 [bandwidth-profile.png](../../../outputs/edgevision-m6-part-c/bandwidth-profile.png) 与 [sensitivity.csv](../../../outputs/edgevision-m6-part-c/4/sensitivity.csv) |
| FP16 `20.8 ms` 输出段定量拆解 | ✅ PASS | `want_float=1` vs `want_float=0`（原生 FP16）在同频受控 A/B 下精确拆解净转换开销，且检测框 100% 吻合（[want-float-ab.json](../../../outputs/edgevision-m6-part-c/4/want-float-ab.json)） |
| `BENCHMARK_TEMPLATE.md` §6.3 & `ENV_REPORT.md` | ✅ PASS | 完整落盘三模型 Top-15、双时钟扫频表、敏感度表、A/B 拆解表、门禁表与 `devfreq` 拓扑 |
| `docs/QUANTIZATION_NOTES.md`（结项 DoD） | ✅ PASS | 完整覆盖 PTQ 原理、M6 实验结论、混合精度选层坑点、带宽归因方法及 **10 道带实测数据与日志链接的高频面试追问** |

### 核心硬件与编译器洞察（面试硬核结论）

1. **FP16 偏访存受限 vs INT8 偏算力受限（双时钟交叉证成）**：
   - **DMC 528 → 1848 MHz（固定 NPU 1000 MHz）**：`m2_fp16` 的 `run_ms` 暴降 **`−54.36%`**（`246.386 → 112.442 ms`），三核并发吞吐暴涨 **`+149.68%`**（`9.821 → 24.521 FPS`）；而 `m2_i8` 的 `run_ms` 仅降 **`−21.86%`**（`25.575 → 19.984 ms`），`hybrid_head_outputs` 降 **`−26.83%`**。
   - **NPU 300 → 1000 MHz（固定 DMC 1848 MHz）**：`m2_i8` 的 `run_ms` 暴降 **`−60.51%`**（`50.608 → 19.984 ms`），`hybrid_head_outputs` 降 **`−61.61%`**；而 `m2_fp16` 仅降 **`−40.18%`**。
   - **并发下 DDR 压力重新抬头**：即使单核 INT8 偏算力受限，三核并发（`POOL3`）争抢统一 DDR 带宽时，DMC 528 → 1848 MHz 仍将 `m2_i8` 吞吐拉升 **`+59.95%`**（`75.000 → 119.959 FPS`）。
2. **编译器融合差异放大 FP16 访存墙**：
   - `RKNN_QUERY_PERF_DETAIL` 揭示 `m2_i8` 将 `Conv + SiLU` 融合为 **`ConvExSwish`**（仅 **98** 个 NPU 算子，SDK 周期启发式判偏算力占 `48.75%`），而 `m2_fp16` 未融合 `Conv` 与 `exSwish`（拆出 **158** 个 NPU 算子，偏访存时间高达 **`70.73%`**，头号耗时行即为 `exSwish:/model.0/act/Sigmoid_2swish` 1,594 µs），迫使高分辨率 FP16 激活在 NPU 与 DDR 间反复回写。
   - 同属 INT8 模型内部也存在分层差异：首层 `Conv:/model.0/conv/Conv` 算术强度约 `30.85 ops/B`（偏访存，占 NPU 时间 `11.72%`），而检测头深层 `Conv:/model.22/cv3.0/cv3.0.1/conv/Conv` 高达 `681.61 ops/B`（偏计算）。
3. **FP16 输出段拆解与 M2 悬案顺带闭环**：
   - 在 DMC 1848 / NPU 1000 MHz 下，关闭 SDK 默认 FP32 扩宽（`want_float=0` 原生 FP16 交由 `YoloPostProcess::fp16_to_float` 按需解码）：
     - `m2_fp16`：`output_ms` `12.941 → 8.167 ms`（净省 **`4.774 ms` / `36.9%`**），`output + post` `13.579 → 9.944 ms`（`8/8` 框全吻合，最低 IoU `1.000000`）。
     - `hybrid_head_outputs`：`output_ms` `10.786 → 5.467 ms`（净省 **`5.319 ms` / `49.3%`**），`output + post` `12.440 → 7.376 ms`（`5/5` 框全吻合，最低 IoU `1.000000`）——直接解释了 Part B 中开启 FP16 框输出导致 `output_ms` 跳至 `~10 ms` 的根因。
   - 同时 `m2_fp16.txt` 的 `InputOperator` 仍报告 `54,898 µs`（CPU 侧输入类型/布局变换），一并解释了 M2 时期“FP16 共享 DMA-BUF `run=128 ms` vs 复制输入 `input=55.6 ms + run=68.7 ms` 总耗时接近”的历史现象。

---

## 3. M6 全里程碑结项判定

- **Part A**：✅ 通过评审（[M6_PART_A_REVIEW.md](M6_PART_A_REVIEW.md)）
- **Part B**：✅ 通过评审（[M6_PART_B_REVIEW.md](M6_PART_B_REVIEW.md)）
- **Part C**：✅ 通过评审（本报告）
- **Part D**：可选（需外部功率计，未启动，不影响结项）

**结论**：M6 全部必选交付物、双板门禁、数据归因与文档沉淀均已闭环，正式结项。
