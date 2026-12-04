# M5 Part A 独立验收报告（`perf` 剖析 + A76/`SCHED_FIFO`/NPU 调频受控对照 + 12h 守护脚本）

> **验收结论**：✅ **通过（PASS）** — 全部 5 项 Part A DoD 与 71 项自动化/现场校验通过，已进入 M5 Part B（IMX415 驱动与设备树闭环）  
> **验收日期**：2026-12-03  
> **验收角色**：Antigravity Main Session（Tech Lead / 独立审核官）  
> **执行主体**：Codex CLI (`gpt-6.2-sol`, `high` reasoning，`exit=0`)

---

## 1. 变更范围与门禁审计

- **文件边界合规**：Codex 仅修改授权范围内的代码、脚本、单测及实测文档（`CMakeLists.txt`、`src/common/thread_scheduling.{hpp,cpp}`、`src/pipeline/stream_options.{hpp,cpp}`、`src/pipeline/stream_main.cpp`、`src/pipeline/stream_metrics.hpp`、`src/inference/npu_pool.{hpp,cpp}`、`src/output/mqtt_reporter.{hpp,cpp}`、`tests/test_stream_tuning.cpp`、`scripts/m5_12h_soak.py`、`docs/BENCHMARK_TEMPLATE.md`、`docs/ENV_REPORT.md`），未触碰路线图、任务书、评审单、排障文档或网站目录。
- **双板 6 轮构建与 Sanitizer 全绿（DoD 1）**：
  - **鲁班猫 4（`EV_BUILD_RK3588=ON`，`-Wall -Wextra -Werror`）**：Release **11/11**、ASan/LSan **11/11**、Full TSan **11/11**，0 编译警告，实机验证非 root 下 `--rt-prio` 优雅回退 `SCHED_OTHER`。
  - **鲁班猫 1N（`EV_BUILD_RK3588=OFF`，`-Wall -Wextra -Werror`）**：Release **11/11**、ASan/LSan **11/11**、Full TSan **11/11**，0 编译警告，实机验证非 root 回退。
  - 双板实机带流 ASan/LSan 优雅退出均退出 0 且无报告；4 号机 FD 探针明确识别退出前 `3 → 6` 快照的三个设备描述符为 `/dev/dma_heap/system-uncached`、`/dev/dri/card1`、`/dev/rga`（[verification.log](../../../outputs/edgevision-m5-part-a/verification.log)）。
- **文档链接与现场卫生**：[BENCHMARK_TEMPLATE.md](../../BENCHMARK_TEMPLATE.md) **133/133** 相对链接全部解析通过；两板 NPU governor 与 Wi-Fi power_save 已恢复原值，0 残留进程/监听端口，临时目录已清理，`authorized_keys_unchanged=yes`。

---

## 2. 四项核心实测发现（交叉核验原始日志）

1. **硬件 PMU `perf record -g` 真实热点（DoD 2）**（[dry-profile-perf-self.log](../../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log)）：
   - 采集 **1,820 个周期样本，0 丢失**，同时还原用户态与内核态调用栈。
   - **#1 CPU 自耗时热点是 `ev::h264_nal_types`（35.37%，位于 `ev-output` ← `MppEncoder::encode`）**，远高于 `ev::YoloPostProcess::run`（`7.99%`）、`decode_distance`（`2.43%`）和内核 `rknpu_gem_sync_ioctl` → `__pi___inval_dcache_area`（`2.06%`）。说明 4 路 20 Mbps 码流逐字节扫描 Annex-B 起始码才是最大 CPU 开销，印证了“先 `perf` 再优化”的工程纪律。
2. **四组 180 s 受控 A/B/C/D 调优矩阵（DoD 3）**（[comparison.md](../../../outputs/edgevision-m5-part-a/comparison.md)）：
   - `/proc` 首尾实证 B/C/D 均严格生效：`ev-npu`×3 与 `ev-output`×4 绑 `CPU4–7`、`ev-ingest`×4 与 `ev-mqtt`×1 绑 `CPU0–3`，C/D 全部 7 条热路径线程 `policy=1 (SCHED_FIFO)` 优先级 `20`；四组 SoC 温度均稳在 `38.85–41.62 °C`，NPU 均在 `1,000 MHz`。

   | 对照组 | 聚合输出 FPS | 最高通道 P99 延迟 | 最大单帧延迟 | 工程结论 |
   | :--- | ---: | ---: | ---: | :--- |
   | **A（Baseline）** | `59.69` | `170.5 ms` | `256.902 ms` | 默认调度 |
   | **B（`--pin-a76`）** | `59.59` | **`154.0 ms`** | `512.757 ms` | 显著压低最高通道 P99（-16.5 ms），但出现偶发 512 ms 尖峰 |
   | **C（`--pin-a76 --rt-prio 20`）** | `59.61` | **`161.5 ms`** | **`278.531 ms`** | **综合最均衡**：较基线降 P99（-9.0 ms）同时守住最大单帧延迟（278 ms），推荐作为 12h 拷机候选配置 |
   | **D（C + NPU `performance`）** | `59.63` | `160.0 ms` | `501.611 ms` | 与 C 相比 P99 差异仅 1.5 ms（因 NPU 本已运行于 1 GHz） |

3. **单路 NPU `devfreq` 对照证伪 M4 `[?]` 猜想（DoD 3）**：
   - 在 1 路 15 FPS 60 s 对照下，`rknpu_ondemand` 与 `performance` 逐秒采样均稳定在 **`1,000 MHz`**，NPU P50/P99 几乎完全一致（**`25.0 / 30.5 ms` vs `25.5 / 30.5 ms`**）。该实验以硬数据**证伪**了“NPU `devfreq` 降频导致 M3 26 ms → M4 18 ms”的猜想，归因需进一步排查 CPU 频率/缓存热态或多线程并发重叠。
4. **`MPP_DEC_SET_IMMEDIATE_OUT` 试验与 12h 脱离守护脚本（DoD 3 & 4）**：
   - 试验组 `MPP_DEC_SET_IMMEDIATE_OUT`（四路均返回 0）将 ch0 解码 P50/P99 从 `66 / 134 ms` 降至 **`2.5 / 8.5 ms`**、ch1 P50 从 `63.5` 降至 `3.5 ms`，但 ch2 仍留约 1 帧且 ch3 P99 从 `73.5` 略升至 `80 ms`，保持在试验分支未冒进替换主链路默认值。
   - 12 小时脱离守护脚本 [m5_12h_soak.py](../../scripts/m5_12h_soak.py) 在双板均通过 60 s 断开 SSH 干跑，自动优雅收尾 `exit=0`。
