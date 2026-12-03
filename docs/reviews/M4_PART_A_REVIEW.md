# M4 Part A 阶段审查与返工单（Codex 额度触顶中断，已定位 2 项阻断问题）

> **审查结论**：✅ **复测通过（PASS）** — B1（Kalman 两帧速度初始化 + 早交叉用例）与 B2（`WakePipe`/`poll()` 替换 `wait_until`）均已修复；双板 6 轮构建全部 **0 警告**、**10/10 CTest 全绿**（含 1N GCC 12 全量 TSan，M3 N1 正式关闭），已进入 M4 Part B 双板 4 路联调与长测。  
> **复核日期**：2026-12-03（复测原始日志：[4/reverification/session.log](../../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1n/reverification/session.log](../../../outputs/edgevision-m4-part-a/1n/reverification/session.log) · [reverification.patch](../../../outputs/edgevision-m4-part-a/reverification.patch)）

---

## 1. 首轮双板构建与测试结果总览

两板均在 `-Wall -Wextra -Werror` 下 **0 编译警告**，且测试结束后均已自动清理临时目录并确认 `authorized_keys_unchanged=yes`。

| 板卡 | Release | ASan/LSan | TSan | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| **鲁班猫 4（GCC 10.2）** | 9/10（`tracker` 失败） | 9/10（`tracker` 失败） | 7/10（`tracker`、`gateway`、`mqtt` 失败） | `osd`、`gateway`、`mqtt` 在 Release & ASan 全通过（`mqtt` FDs `5 → 5`） |
| **鲁班猫 1N（GCC 12.2）** | 9/10（`tracker` 失败） | 9/10（`tracker` 失败） | **9/10**（仅 `tracker` 失败） | **M3 N1 已关闭**：`osd`、`gateway`、`mqtt` 在 GCC 12 全量 TSan 均通过 |

---

## 2. 阻断项清单（仅 2 项，根因已定位）

### B1（算法/逻辑缺陷）：`test_tracker` 交叉轨迹发生 ID 交换
- **现象**：两板 Release / ASan / TSan 全部稳定复现 `Crossing swapped track IDs`（[4/release-test-observations.log](../../../outputs/edgevision-m4-part-a/4/release-test-observations.log#L23-L25)）。
- **要求**：排查 `src/tracking/byte_tracker.cpp` 的 Kalman 预测/状态更新与交叉场景代价矩阵（以及 `tests/test_tracker.cpp` `crossing()` 场景参数），修复交叉轨迹 ID 保持能力，确保 `test_tracker` 全部断言通过。

### B2（鲁班猫 4 GCC 10.2 TSan 兼容）：`wait_until` 触发 `ThreadSanitizer: double lock of a mutex`
- **现象**：`test_gateway` 与 `test_mqtt` 在 1N（GCC 12.2）TSan 下**全部通过**，但在 4 号机（GCC 10.2 aarch64）TSan 下分别在 `tests/test_gateway.cpp:64` 与 `src/output/mqtt_reporter.cpp:101/148` 报 `WARNING: ThreadSanitizer: double lock of a mutex`（[4/tsan-ctest.log](../../../outputs/edgevision-m4-part-a/4/tsan-ctest.log#L23-L103)）。
- **根因**：鲁班猫 4 的旧版 `libtsan.so.0`（GCC 10.2）与 `std::condition_variable::wait_until` 调用的底层定时等待符号不兼容，导致 TSan 漏截等待期间的解锁操作。
- **要求**：将 `src/output/mqtt_reporter.cpp` 与 `tests/test_gateway.cpp` 的定时等待替换为在鲁班猫 4 GCC 10.2 TSan 下被正确拦截的同步原语（如 `poll()`/`eventfd` 或无 `wait_until` 唤醒模式），在鲁班猫 4 上复测实现 **10/10 TSan 零报错**。

---

## 3. 返工验收门禁

修复 B1 与 B2 后，在双板复跑 Part A 全量验证（日志保存至 `outputs/edgevision-m4-part-a/`）：
1. 鲁班猫 4：Release **10/10**、ASan/LSan **10/10**、TSan **10/10**，0 编译警告，0 泄漏。
2. 鲁班猫 1N：Release **10/10**、ASan/LSan **10/10**、全量 TSan **10/10**，0 编译警告，0 泄漏。
3. 完成后即进入 **M4 Part B**（双板 4 路联调 + 容错 + 20 分钟长测）。
