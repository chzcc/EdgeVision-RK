# M6 Part A 独立评审报告（评测工具与三基线）

- **评审角色**：Antigravity Main Session（`Neon High` — Tech Lead / Reviewer）
- **执行工单**：[M6_QUANT_ACCURACY_AND_BANDWIDTH.md](../tasks/M6_QUANT_ACCURACY_AND_BANDWIDTH.md)（仅 Part A）
- **评审结论**：**PASS（通过验收，可进入 Part B；含 1 项 Part B 前置环境提示）**
- **评审日期**：2026-12-07

---

## 1. 范围与协作红线核查

| 核查项 | 独立复核结果 | 证据 |
| :--- | :--- | :--- |
| 角色所有权边界 | ✅ Codex 仅修改 `src/`、`tests/`、`scripts/`、`CMakeLists.txt`、`docs/BENCHMARK_TEMPLATE.md` 及 `../outputs/edgevision-m6-part-a/`；未触碰 `ROADMAP.md`、`docs/tasks/`、`docs/reviews/`、`docs/site/`、`.gitignore`、`AGENTS.md` | `git status -su`、`git diff --stat` |
| 线上默认行为零回归 | ✅ `YoloPostProcess` / `RknnDetectorConfig` 新增 `max_det` 默认 `0`（不限制），`edge_vision` M3/M4 默认 CLI 与逻辑零变更 | [yolo_postprocess.hpp](../../src/inference/yolo_postprocess.hpp)、[rknn_detector.hpp](../../src/inference/rknn_detector.hpp) |
| 版本锁定 | ✅ 板端 `librknnrt` 实测 `RKNN SDK=1.5.0 (e6fe0c678@2023-05-25T08:09:20)`，NPU 驱动 `0.9.8`；本地 Toolkit wheel 元数据确认为 `1.5.0+1fa95b5c`；三份待测模型 SHA-256 与 [yolov8n_manifest.json](../../models/yolov8n_manifest.json) 100% 匹配 | [runtime-version.log](../../../outputs/edgevision-m6-part-a/4/full/evidence/runtime-version.log)、[toolkit-wheel.log](../../../outputs/edgevision-m6-part-a/toolkit-wheel.log) |
| 板端现场清理与密钥卫生 | ✅ 鲁班猫 4（`/tmp/edgevision-m6-part-a.9q0GWG8G`）与 1N（`/tmp/edgevision-m6-part-a.B3zBVvbG`）均确认 `workspace_removed=yes`、`residual_process_count=0`、`authorized_keys_unchanged=yes`，无临时密钥泄露 | [4 清理](../../../outputs/edgevision-m6-part-a/4/full/ssh-session-cleanup.log)、[1N 清理](../../../outputs/edgevision-m6-part-a/1n/full/ssh-session-cleanup.log) |
| 文档链接完整性 | ✅ `docs/BENCHMARK_TEMPLATE.md` 第 6.1 节全部 **41/41** 个本地相对链接经独立脚本核验 0 失效 | [BENCHMARK_TEMPLATE.md](../BENCHMARK_TEMPLATE.md#61-评测工具与基线) |

---

## 2. 关键技术实现与实机踩坑复核

1. **`RgaProcessor::letterbox_rgb_to_rgb` 与 RGA3 1 像素偏移硬件限制**：
   - `RgaProcessor` 新增 `letterbox_rgb_to_rgb`，将 RGB888 原图行步长按 16 像素对齐、`input_rect` 取原始可见区，不经 NV12 转换从而规避 4:2:0 色度下采样和 BT.601 往返误差。
   - 实机评测 COCO `val2017` 500 张（含 61 张奇数宽、146 张奇数高、163 张宽非 16 倍数）时，在 `640×637`（`369812.jpg`）上实测捕获了 **RGA3 拒绝 `dst_rect` 偏移为 `1` 像素**的真实硬件限制（[原始拒绝日志](../../../outputs/edgevision-m6-part-a/4/offset-one-rejection/evidence/fp16-eval.log)）。
   - 修复方案 [make_rgb_letterbox](../../src/preprocess/letterbox.hpp) 将 1 像素前导偏移统一置 `0`（灰边留于右侧/底部），并在 [m6_eval_onnx.py](../../scripts/m6_eval_onnx.py) 中完全镜像，500/500 张图的原图、缩放与偏移几何 100% 对齐（[几何审计](../../../outputs/edgevision-m6-part-a/board-score-audit.log)）。
2. **`YoloPostProcess` 低阈值边界与 `max_det`**：
   - 当 `conf=0.001` 导致 `sum_threshold <= 0` 时，显式跳过 `score_sum` 预筛避免误丢有效网格；NMS 后按 `max_det` 截断。
   - 新增 3 组核心单测（[test_postprocess.cpp](../../tests/test_postprocess.cpp)）覆盖 INT8 低阈值与负 `sum_threshold` 边界、RGA RGB 1 像素偏移逆映射、8,400 密集候选 `max_det=300` 截断与 COCO 80→91 映射。
3. **OpenCV TBB 线程堆泄漏（ASan/LSan 硬件实测捕获）**：
   - 在鲁班猫 4 上用 ASan/LSan 跑 `ev_eval` 时，LSan 捕获了 OpenCV TBB 线程 arena 泄漏（[修复前日志](../../../outputs/edgevision-m6-part-a/4/opencv-thread-arena-leak/evidence/asan-rga-regression.log)）；在 [eval_main.cpp](../../src/inference/eval_main.cpp) 中调用 `cv::setNumThreads(0)` 后，640×637 回归图在 `ASAN_OPTIONS=detect_leaks=1:halt_on_error=1` 下以 `exit=0` 零泄漏通过（[修复后日志](../../../outputs/edgevision-m6-part-a/4/full/evidence/asan-rga-regression.log)）。

---

## 3. DoD 逐项核验结果

| DoD 项 | 核验结果 | 实测数据与证据 |
| :--- | :--- | :--- |
| 双板 Release / ASan/LSan / Full TSan 门禁 | ✅ PASS | 鲁班猫 4 与 1N 全部 6 组 `-Wall -Wextra -Werror` 构建均 **0 警告、11/11 CTest 100% 通过**（[verification-commands.md](../../../outputs/edgevision-m6-part-a/verification-commands.md)） |
| 冻结 500 张评测集与零重叠断言 | ✅ PASS | 种子 `20261207`，与 `coco_subset_20.txt` 交集 `image_id_overlap=0`、`sha256_overlap=0`（[eval-set-overlap.log](../../../outputs/edgevision-m6-part-a/eval-set-overlap.log)） |
| 单图跨端对齐自检（IoU ≥ 0.95） | ✅ PASS | COCO `209142`（640×425 非正方形奇数高）同目标 ONNX FP32 vs 板端 FP16 **IoU = 0.999772**（[alignment-check.log](../../../outputs/edgevision-m6-part-a/4/full/evidence/alignment-check.log)） |
| 三条基线 500 张 mAP 与 80 类逐类 AP | ✅ PASS | 见下表，原始 COCO results JSON、分数 JSON、80 类 AP CSV 与逐图耗时 sidecar 齐全 |
| 写入 `BENCHMARK_TEMPLATE.md` §6.1 | ✅ PASS | 第 6.1 节已完整记录三基线指标、top-1 口径说明、耗时与全部原始证据链接 |

### 三条基线核验摘要（COCO `val2017` 500 张，每格 top-1，`conf=0.001, nms=0.7, max_det=300`）

| 基线 | mAP@0.5:0.95 | mAP@0.5 | APs | APm | APl | 推理 P50 / P99 (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| PC ONNX FP32 | `38.4168%` | `52.8952%` | `23.5118%` | `43.0274%` | `55.2521%` | `21.995 / 25.124` |
| 板端 FP16 (`CORE_0`) | `38.0608%` | `52.5052%` | `21.7484%` | `43.0843%` | `55.4960%` | `260.094 / 272.549` |
| 板端 INT8（20 图 `normal`） | `37.4982%` | `51.6117%` | `21.7345%` | `42.9435%` | `54.2155%` | `26.135 / 33.008` |

**独立逐类复核亮点（79/80 类在 500 图中出现）**：
- 整体 INT8 相比板端 FP16 掉点 **0.5625 个百分点**（高于 0.5 pp 门槛，具备明确精度回收研究价值）；其中 `APl` 下降 **1.2805 个百分点**（`55.50% → 54.22%`），而 `APs` 主要是在 FP32 → FP16 阶段下降了 **1.7634 个百分点**（`23.51% → 21.75%`）。
- 逐类掉点前 5（INT8 相对 FP16）：`parking meter`（`-11.65 pp`）、`oven`（`-5.09 pp`）、`bed`（`-4.99 pp`）、`toilet`（`-4.24 pp`）、`suitcase`（`-4.10 pp`）。

---

## 4. 非阻塞项与进入 Part B 前置说明

1. **Toolkit2 `1.5.0+1fa95b5c` 运行环境（Part B 前置）**：
   - 本机 `wsl -l -v` 仅安装了 `docker-desktop`（当前状态 `Stopped`），未安装独立 WSL Linux 发行版；因此 Part A 中 WSL 直接调用返回 `E_ACCESSDENIED`（不影响 Part A，因为 Part A 仅评测已锁定且哈希匹配的既有 M2 模型）。
   - **进入 Part B 前**需启动 Docker Desktop，使用 Linux x86_64 Python 3.10 容器加载 `models/.cache/rknn_toolkit2-1.5.0+1fa95b5c-cp310-cp310-linux_x86_64.whl` 执行校准算法扫描、`accuracy_analysis` 与混合精度转换。
2. **可选本地清理**：`models/.cache/` 下保留的辅助缓存均处于 `.gitignore` 忽略范围，不影响 Git 树洁净度。
