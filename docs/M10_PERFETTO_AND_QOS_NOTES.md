# M10 技术笔记：Perfetto 全栈飞行记录仪与 RK3588 单芯片异构 QoS 调度

## 1. 无锁 POSIX Shm `FlightRecorder` 与 TSan 回绕竞态修复

在多进程（实时视觉主进程 + Forked RKLLM 子进程 + 独立 `SoCProbe` 采样线程）共存场景下，若用 `std::mutex` 或直接文件 I/O 记录每次 NPU 推理与解码事件，锁竞争与系统调用抖动会污染微秒级尾部延迟测量。M10 在 [flight_recorder.hpp](../src/probe/flight_recorder.hpp) 与 [flight_recorder.cpp](../src/probe/flight_recorder.cpp) 中实现了基于 POSIX 共享内存（`shm_open` + `mmap(MAP_SHARED)`）的多生产者无锁环形缓冲 `FlightRecorder`。

### 1.1 缓存行对齐与 `CAS + 6 × atomic<uint64_t>` Seqlock 协议

- **消除伪共享（False Sharing）**：`FlightRingHeader`（`write_idx`、`dropped_events`）与每个 `FlightSlot` 均声明 `alignas(64)`（匹配 Cortex-A76/A55 64 字节 Cache Line），避免多核并发写同一槽位邻近字段导致 MESI 缓存行弹跳。
- **固定 48 字节 POD 事件**：`TraceEvent`（`static_assert(sizeof(TraceEvent) == 48)`）包含 `ts_ns`（`CLOCK_MONOTONIC`）、`dur_us`、`pid`、`tid`、`track_id`、`event_type`（`'X'` / `'C'` / `'i'`）、`val_i64` 与 16 字节事件名。
- **非阻塞写入路径（`FlightRecorder::record`）**：
  1. `header_->write_idx.fetch_add(1, std::memory_order_relaxed)` 推进全局写序号并按 `idx & (cap - 1)` 取槽位。
  2. 先读取 `slot.seq.load(std::memory_order_acquire)`，若 `(cur & 1ull) != 0` 说明另一个生产者正持有该回绕槽位，直接原子递增 `dropped_events` 并返回（宁可丢事件，绝不在热路径自旋等待）。
  3. 通过 `slot.seq.compare_exchange_strong(cur, (idx << 1) | 1ull, std::memory_order_acq_rel, std::memory_order_relaxed)` 独占该槽位；竞争失败同样立即放弃并计数。
  4. 将 48 字节 `TraceEvent` 拆分为 `slot.words[0..5]`（6 个 `std::atomic<uint64_t>`）以 `memory_order_relaxed` 写入。
  5. 最后用 `slot.seq.store((idx + 1ull) << 1, std::memory_order_release)` 提交偶数版本号，发布全部载荷。
- **无锁快照读取（`snapshot_window`）**：读端按 `s1 = slot.seq.load(acquire)` → 跳过奇数值与未初始化槽 → 读出 `words[0..5]` → `s2 = slot.seq.load(acquire)`；若 `s1 != s2`，说明读取过程中槽位被新写者回绕覆盖，直接跳过该撕裂样本并保留其余一致事件。

### 1.2 TSan 4×50k 压力测试捕获的真实回绕竞态

在 [test_probe_ring.cpp](../tests/test_probe_ring.cpp)（8192 槽位、4 线程各写 50,000 条共 200,000 条事件触发高频环形回绕）下，初版实现曾直接用非原子 `TraceEvent payload` 字段配合 `std::atomic<uint64_t> seq` 写入并仅在写前后累加 `seq`：
- **问题根因**：当 4 个写线程快速套圈回绕到同一个槽位时，若仅凭递增 `seq` 而不先用 `CAS` 抢占独占权，两个线程可能同时将 `seq` 设为奇数并交错覆盖同一个 `FlightSlot`；同时在 C++ 内存模型与 ThreadSanitizer 检查下，读端与写端对非原子结构体 `payload` 的并发读写（即便读端准备靠 `s1 != s2` 丢弃）仍构成形式上的 data race。
- **修复方案**：在 `FlightSlot` 中改用 `CAS` 排他抢占奇数写态（竞争即丢弃），并将 48 字节 `TraceEvent` 改为 `std::atomic<uint64_t> words[6]` 原子字数组读写。修复后 `test_probe_ring` 在 Release（`-Wall -Wextra -Werror`）、ASan/LSan（`detect_leaks=1`）和 TSan 下均通过，0 内存泄漏、0 data race（`16/16` CTest 全过）。

---

## 2. `timerfd + epoll` 零堆分配采样与 `/proc/stat` `220.1 us/read` 发现

[soc_probe.hpp](../src/probe/soc_probe.hpp) 与 [soc_probe.cpp](../src/probe/soc_probe.cpp) 实现了常驻 SoC 硬件计数器采样器 `SoCProbe`：

- **零堆分配热循环**：启动时通过 `open_sources()` 一次性打开 6 个只读 FD（`O_RDONLY | O_CLOEXEC`），利用 `timerfd_create(CLOCK_MONOTONIC, TFD_NONBLOCK | TFD_CLOEXEC)` + `epoll_create1(EPOLL_CLOEXEC)` 驱动周期唤醒；每次唤醒对固定偏移 `0` 调用 `::pread(fd, buf, sizeof(buf) - 1, 0)` 到栈上 `char buf[512]`，手写指针解析整型字段，循环内部 0 次 `malloc`/`new` 与 `open`/`close`。
- **拆解单文件 `pread` 开销，定位 `/proc/stat` 瓶颈**：初版全量 50 Hz 采样时单核 CPU 开销为 `1.4224%`，高于 `≤ 1%` 目标。逐文件实测单次 `pread` 耗时后发现明显分层：

| 采集节点 | 内核路径 / 来源 | 单次 `pread` 耗时 | 采样频率（拆分后） | 原因说明 |
| :--- | :--- | :---: | :---: | :--- |
| `/proc/stat` | `fs/proc/stat.c` `show_stat()` | **`220.1 us/read`** | `5 Hz` (`slow_div=10`) | 每次读取需遍历所有在线 CPU 汇总 tick 与数百项 IRQ/SoftIRQ 计数，占原总开销约 **91%** |
| `/sys/kernel/debug/rknpu/load` | RKNPU 驱动调试节点 | `8.7 us/read` | `50 Hz` | 直接读取 3 个 NPU 核负载百分比，必须高频保留以捕获瞬时抢占 |
| `/sys/class/devfreq/dmc/load` | devfreq DMC 负载 | `7.2 us/read` | `50 Hz` | 直接返回 `load@freqHz`，必须高频保留以观测 LPDDR4X 总线尖峰 |
| `/proc/meminfo` | 内存可用页统计 | `4.0 us/read` | `5 Hz` (`slow_div=10`) | 慢变内存水位，无需 20 ms 级刷新 |
| `/sys/class/thermal/thermal_zone0/temp` | SoC 温度传感器 | `1.2 us/read` | `5 Hz` (`slow_div=10`) | 热时间常数在秒级，5 Hz 足够 |
| `/sys/class/devfreq/fdab0000.npu/cur_freq` | NPU 当前频率 | `1.0 us/read` | `5 Hz` (`slow_div=10`) | 与热/负载状态一并低频核对 |

- **分频拆分成效**：在 `SoCProbe::run()` 中通过 `slow_div = max(1, 200 / interval_ms)` 将 `/proc/stat`、`meminfo`、`temp`、`npu/cur_freq` 降为 5 Hz（每 200 ms 采一次，未采样周期沿用上一次缓存值），保持 `rknpu/load` 与 `dmc/load` 全速 50 Hz（20 ms）采样写入 `FlightRecorder`。实测开销立降一半以上：3 s Release 基准从 `1.4224%` 降至 `0.6759%`；10 s 独立运行实测为 **`0.7332%`**（`500` 样本，`self_cpu_s=0.0733`，见 [ev_probe_overhead.log](../../outputs/m10/ev_probe_overhead.log)）；共部署下线程级 `RUSAGE_THREAD` 实测仅为 **`0.461%–0.529%`**（[qos_ablation.csv](../../outputs/m10/qos_ablation.csv)）。

---

## 3. 进程隔离与 big.LITTLE 非对称核分区

M10 的异构共部署基准 [qos_bench_main.cpp](../src/pipeline/qos_bench_main.cpp) 将高优先级 60 FPS 实时感知流（`MppDecoder -> RGA3 -> yolov8n_6out_i8.rknn`）与低优先级背景大模型（`Qwen2.5-1.5B-Instruct W8A8`）解耦到两个独立进程中：

- **Forked RKLLM 子进程 + 共享内存协调**：主进程 `fork()` 出子进程专门承载 `librkllmrt.so v1.2.1`（`VmHWM ~2.5 GiB`），两者通过匿名 `MAP_SHARED` `SharedQoS` 结构体传递实时流指数加权移动平均延迟 `rt_ewma_us`（`next = (prev * 7 + total_us) / 8`）与汇总计数，并通过同名 POSIX shm `FlightRecorder` 写入同一条跨进程时间线。相比同进程多线程，进程隔离消除了运行时库状态耦合与页表/分配器锁竞争。
- **为什么 RKLLM 拒绝 `enabled_cpus_num=2 < npu_core_num=3`**：
  预编译的 `Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm` 在图编译期写入了 `npu_core_num: 3`（见 [qos_ablation.log](../../outputs/m10/qos_ablation.log)）。实验尝试将 `RkllmConfig::enabled_cpus_num` 设为 `2` 时，`rkllm_init()` 直接校验失败。原因在于 `librkllmrt v1.2.1` 内部要求绑定 CPU 数量不得少于模型编译的 NPU 核数（`enabled_cpus_num >= npu_core_num`）。
- **最终核分区方案（`policy_b` / `policy_c_*`）**：
  - **实时视觉流（主进程）**：`NpuPool` 降为 `2` 个 Worker（固定绑 NPU `Core 0` 和 `Core 1`，见 [npu_pool_rknn.cpp](../src/inference/npu_pool_rknn.cpp)），主推流线程与 Worker 线程通过 `pthread_setaffinity_np` + `pthread_setschedparam` 绑定至 Cortex-A76 大核 **`CPU4/5`** 并开启 **`SCHED_FIFO prio 50`**。
  - **背景 RKLLM（子进程）**：保持 `enabled_cpus_num=4`，通过 `enabled_cpus_mask=0x0f` 将其全量迁至 4 个 Cortex-A55 小核 **`CPU0..3`**，为 3 核 NPU 推理留足调度线程数，同时彻底腾空 A76 大核与实时通道。
  - **实测收益（`policy_a -> policy_b`）**：仅凭大小核隔离 + `SCHED_FIFO` + 2-worker NPU 缩容，实时后处理 `post_p50` 即从 `0.898 ms` 锐减至 **`0.239 ms`**（`policy_c_adaptive` 下进一步为 `0.235 ms`，**`3.8x` 加速**），`miss25_pct` 从 `89.318%` 降至 **`26.196%`**，`e2e_p99` 从 `37.624 ms` 降至 **`33.404 ms`**，而 `llm_tok_s` 仅从 `6.635` 小幅降至 `6.354 tok/s`（说明 1.5B Decode 受限于 LPDDR4X 带宽而非 A76/A55 CPU 算力）。

---

## 4. `policy_c_adaptive` 收益与未追平 `solo_rt` 的根因分析

在 [qos_ablation.csv](../../outputs/m10/qos_ablation.csv) 中，`policy_c_adaptive`（当 `rt_ewma_us > 12000 us` 时按 `(ewma - 12000) * 3` 微秒退避、上限 `20 ms`，通过 [rkllm_runner.cpp](../src/inference/rkllm_runner.cpp) 的 `TokenPacingHook` 在每个生成 token 回调后休眠让出窗口）取得了全组最优共部署指标：

- 相比无隔离 `policy_a`：`miss25_pct` 从 `89.318%` 降至 **`18.993%`**（**`4.7x` 下降**），`e2e_p50` 从 `27.568 ms` 降至 **`23.544 ms`**，`e2e_p99` 从 `37.624 ms` 降至 **`33.057 ms`**，`rt_dropped=0`、`rt_fps=59.911`，同时保持 `llm_tok_s=6.022 tok/s`（`policy_a` 的 **`90.8%`**）。
- **但实测仍未追平纯实时基线 `solo_rt`**（`e2e_p50=19.461 ms`, `e2e_p99=23.746 ms`, `miss25_pct=0.000%`）。结合 [co_located_trace_policy_a.json](../../outputs/m10/co_located_trace_policy_a.json) 与 [co_located_trace_policy_c.json](../../outputs/m10/co_located_trace_policy_c.json) 的跨轨道数据，根因来自三项不可绕过的硬件与底层驱动边界：

1. **RKNPU `v0.9.8` 内核驱动作业队列不可抢占**：RKLLM 的 `LLM_Prefill`（实测 `1065.778 ms`）与单步 `LLM_Decode_Step`（Perfetto 统计 `p50=166.41 ms`, `avg=145.60 ms`）一旦下发至 `/dev/rknpu`，正在硬件上执行的 NPU 任务不支持微秒级硬件抢占。`TokenPacingHook` 只能在两个 token 之间插入最高 `20 ms`（`LLM_Pace_Sleep=20.00 ms`）的让渡空档；若一帧实时图像刚好落在某个 `LLM_Decode_Step` 或 `LLM_Prefill` 刚进入硬件的时刻，仍必须排队等待该算子片结束。
2. **预编译 3 核 `.rkllm` 导致 `Core 0/1` 仍然重叠**：由于手头 `Qwen2.5-1.5B` 模型编译属性写死 `npu_core_num=3`，`librkllmrt` 在每次前向传播时都会占用 `Core 0/1/2` 全部三核。Perfetto 计数器统计直接印证了这一点：`policy_c` 虽把 `NPU_C2` 均值从 `66.9%` 压低到 **`26.3%`**（退避窗口有效降低了整体占空比），但实时流与 LLM 依然在 `Core 0/1` 上正交碰撞（`NPU_C0=69.7%`、`NPU_C1=70.3%`）。
3. **共享 LPDDR4X DMC 总线竞争**：即使核内计算能错峰，1.5B 模型每生成 1 个 token 仍需从 LPDDR4X 读取约 `2.04 GB` 权重（Perfetto `DMC_Load` 均值从 `policy_a` 的 `49.9%` 降至 `policy_c` 的 `42.5%`，峰值从 `73%` 降至 `69%`），在并发期仍会与 60 FPS 1080P `MppDecoder` + `RGA3` + `YOLOv8n` 争夺同一套内存控制器带宽。

- **下一步明确演进方向**：使用 RKLLM-Toolkit 将背景 LLM 重新编译为 **`npu_core_num=1`** 并在运行时锁定至独占的 **`Core 2`**，同时将实时检测 `NpuPool` 固定在独占的 **`Core 0/1`**。彻底消除 NPU 驱动核内队列竞争后，再叠加自适应 Token Pacing 抑制 LPDDR4X 突发带宽尖峰，即可把 `miss25_pct` 进一步压向 `solo_rt` 水平。

---

## 5. 面试高频问答（8 问，基于 M10 实测数据）

1. **为什么 `FlightRecorder` 选择无锁 POSIX shm + CAS + 6 个 `atomic<uint64_t>`，而不是互斥锁或传统字节流环形队列？TSan 测出了什么真实问题？**  
   在多进程微秒级追踪中，互斥锁跨进程抖动与系统调用开销会扭曲真实的 NPU/解码延迟分布。[flight_recorder.hpp](../src/probe/flight_recorder.hpp) 采用 `alignas(64)` `FlightSlot` 与写前 `CAS` 抢占奇数序列号 `seq`（竞争失败直接丢弃并计入 `dropped_events`，绝不阻塞热路径）。TSan 在 [test_probe_ring.cpp](../tests/test_probe_ring.cpp)（4 线程 × 50,000 次写入触发 8192 槽位高频回绕）下捕获到旧版非原子结构体拷贝在套圈回绕时存在 data race；将 48 B `TraceEvent` 拆分为 `std::atomic<uint64_t> words[6]` 原子字配合 `s1 == s2` seqlock 校验后，ASan/LSan（`detect_leaks=1`）和 TSan 均 0 告警通过。
2. **`ev_probe` 如何在 50 Hz 下将单核开销控制在 1% 以内？`/proc/stat` 为什么会成为最大瓶颈？**  
   [soc_probe.cpp](../src/probe/soc_probe.cpp) 通过 `timerfd + epoll` 驱动、启动时预打开 6 个只读 FD 并在栈上缓冲区反复 `pread(..., 0)` 实现零堆分配轮询。实测逐文件开销发现 `/proc/stat` 单次 `pread` 高达 `220.1 us`（内核 `show_stat()` 每次都要遍历全核统计与中断表），占 50 Hz 总开销的约 91%，远高于 `rknpu/load`（`8.7 us`）与 `dmc/load`（`7.2 us`）。通过 `slow_div` 将 `/proc/stat`、`meminfo`、`temp`、`npu/cur_freq` 降频至 5 Hz（每 200 ms 采一次），保留 `rknpu/load` 与 `dmc/load` 全速 50 Hz，独立进程 CPU 占用从 `1.4224%` 降至 `0.6759%`（3 s）/ `0.7332%`（10 s，见 [ev_probe_overhead.log](../../outputs/m10/ev_probe_overhead.log)），共部署时 `RUSAGE_THREAD` 仅占 `0.461%–0.529%`。
3. **为什么 M10 把 RKLLM 放到 `fork()` 子进程里，而不是直接作为主进程里的一个后台线程？**  
   `Qwen2.5-1.5B W8A8` 仅模型权重与运行时内存就占用 `~2.5 GiB`（`VmHWM=2539.426 MiB`），且 `librkllmrt.so v1.2.1` 内部有独立的线程池、工作队列与 CPU 亲和性配置。通过 `fork()` 进程隔离配合 64 B `SharedQoS` 匿名共享内存和 POSIX shm `FlightRecorder`，既能隔离堆内存碎片与库内锁竞争，又能独立管理子进程的 `CPU0..3` 小核绑定与生命周期。
4. **在 `policy_b` / `policy_c` 中，为什么把实时流绑到 A76 `CPU4/5 SCHED_FIFO prio 50` 而把 RKLLM 放到 A55 `CPU0..3`，却不能给 RKLLM 设 `enabled_cpus_num=2`？**  
   实测发现预编译模型携带 `npu_core_num=3` 属性，`librkllmrt v1.2.1` 强制要求 `enabled_cpus_num >= npu_core_num`，传入 `2` 会初始化失败。因此改用 4 个 A55 小核（`mask=0x0f`）满足 RKLLM 的 `enabled_cpus_num=4` 需求，同时把实时检测的 `NpuPool`（2 worker）和推流线程绑在 A76 `CPU4/5` 并设为 `SCHED_FIFO prio 50`。实测证明该隔离将实时后处理 `post_p50` 从 `0.898 ms` 压低至 `0.235–0.239 ms`（提速 `3.8x`），而 RKLLM 吞吐仅由 `6.635` 降至 `6.354 tok/s`（Decode 瓶颈在内存带宽而非 CPU 核）。
5. **消融实验里 `policy_c_adaptive` 比 `policy_b` 和固定 `5 ms / 15 ms` 限流好在哪里？**  
   `policy_b` 仅做核与 CPU 分区，`miss25_pct` 从 `89.318%` 降至 `26.196%`；加入固定 `5 ms` / `15 ms` token 休眠后，`miss25_pct` 维持在 `25.090%` / `26.147%`，但无论实时流是否拥堵都会无差别拖慢 LLM。`policy_c_adaptive` 根据实时 `rt_ewma_us`（超过 `12 ms` 阈值按 `3×` 比例休眠、上限 `20 ms`）动态退避：在实时流延迟抬头时集中让出 `20 ms` 窗口，把 `miss25_pct` 进一步压低至 **`18.993%`**（相对 `policy_a` 降幅 **`4.7x`**）、`e2e_p99` 降至 **`33.057 ms`**（`-4.57 ms`），且 `llm_tok_s=6.022 tok/s` 仍高于 `policy_c_fixed (5 ms)` 的 `5.922 tok/s`（保持 `policy_a` 的 `90.8%`）。
6. **如何通过 Perfetto Trace 跨轨道数据证实调度策略确实改变了底层硬件行为？**  
   对比 [co_located_trace_policy_a.json](../../outputs/m10/co_located_trace_policy_a.json)（`6284` 事件）与 [co_located_trace_policy_c.json](../../outputs/m10/co_located_trace_policy_c.json)（`5067` 事件）：在 `policy_a` 下，3 核 NPU 均值负载几乎拉平（`C0=67.5%`, `C1=67.8%`, `C2=66.9%`），`DMC_Load` 均值 `49.9%`（峰值 `73%`）；在 `policy_c` 下，实时流退出 `Core 2` 且 RKLLM 周期性进入 `LLM_Pace_Sleep=20.00 ms` 窗口，`NPU_C2` 均值骤降至 **`26.3%`**，`DMC_Load` 均值降至 **`42.5%`**（峰值 `69%`），对应 `E2E_Frame` P50 从 `28.44 ms` 降至 `23.81 ms`。
7. **为什么 `policy_c_adaptive` 把 `miss25%` 降了 4.7 倍（`89.3% -> 19.0%`），却仍然没有追平 `solo_rt`（`e2e_p99=23.746 ms`, `miss25%=0%`）？**  
   三个硬件与运行时硬边界叠加：① RKNPU `v0.9.8` 内核驱动作业队列不可抢占，单步 `LLM_Decode_Step`（平均 `145.6 ms`）一旦入队就会阻塞同核实时帧直到当前步结束；② 现有 `.rkllm` 编译为 `npu_core_num=3`，导致 `Core 0/1` 依然被实时检测与 LLM 共享（`policy_c` 下 `C0=69.7%`, `C1=70.3%`）；③ 1.5B 模型每 token 搬运 ~2.04 GB 权重，与 1080P 实时流共享同一套 LPDDR4X 控制器。
8. **如果要把共部署的 `miss25%` 继续压向 0%，下一步最根本的工程改动是什么？**  
   核心是解除 NPU 物理核共享：使用 RKLLM-Toolkit 将背景 LLM 重新导出编译为 **`npu_core_num=1`** 并绑定至独占的 `Core 2`，实时检测 `NpuPool` 独占 `Core 0/1`，从而彻底消除 RKNPU 不可抢占队列的核内排队碰撞；在此基础上保留 `rt_ewma_us` 自适应限流即可专职控制 LPDDR4X DMC 带宽竞争。
