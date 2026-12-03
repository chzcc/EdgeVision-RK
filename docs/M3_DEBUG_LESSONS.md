# EdgeVision-RK M3 排障复盘与面试讲解

**Version 1.0.0** · EdgeVision-RK · 实测记录 2026-12-02 至 2026-12-03

## 阅读与素材标记

`[SPEC]` 标记可核对的工程事实，`[BUG]` 记录已复现的问题和修复，`[NOTE]` 补充定位过程与练习，`[?]` 标记仍缺证据的解释。每个案例保留观察条件、定位步骤、处理和复验，便于独立用于教学页面。命令摘自历史记录，练习可用现有日志离线完成。验收目标、统计口径与独立审核分别见任务书、基准、环境和评审记录。 [M3 任务书](tasks/M3_STREAM_AND_NPU_POOL.md) · [基准](BENCHMARK_TEMPLATE.md) · [环境](ENV_REPORT.md) · [Part C 独立评审](reviews/M3_PART_C_REVIEW.md)

## 1. 先看清 M3 的数据流

**[SPEC]**
1N 是采集与发布端，4 是分析与再发布端。两板走 `eth0` 直连，Windows 读端走 Wi-Fi。FFmpeg `libavformat` 在主链路负责 RTSP/RTP，H.264 编解码由 MPP 承担。 [直连路由](../../outputs/edgevision-m3-part-b/4/soak-eth0-route.log) · [1N 运行命令](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-session.log) · [4 运行命令](../../outputs/edgevision-m3-part-c/4/soak-board-pc-session.log) · [Windows 录制](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-pull.log)

```mermaid
flowchart LR
    subgraph IPC["鲁班猫 1N · RK3566"]
        A["IMX415 · V4L2 NV12 DMA-BUF"] --> B["MPP H.264 硬编"]
        B --> C["libavformat · RTSP/TCP · MediaMTX /cam"]
    end
    subgraph EV["鲁班猫 4 · RK3588S"]
        D["libavformat · H.264 Annex-B"] --> E["MPP 硬解 · NV12 DMA-BUF"]
        E --> F["RGA3 Letterbox · 直写 RKNN 输入"]
        F --> G["三核 RKNN INT8 · CPU 后处理"]
        G --> H["按 frame_id 保序"]
        E -. "共享原帧引用" .-> H
        H --> I["RGA3 NV12 复制 · 在副本上画框"]
        I --> J["MPP H.264 硬编"]
        J --> K["libavformat · RTSP/TCP · MediaMTX /ev"]
    end
    C -->|"eth0 · 192.168.10.1:8554/cam"| D
    K -->|"Wi-Fi · 192.168.1.135:8554/ev"| L["Windows · 录制、离线解码与抽帧"]
```

| 验证边界 | 先验证什么 | 实测范围与证据 |
| --- | --- | --- |
| Part A / H1 · 固定 NV12 → 检测结果 | 先校验模型和输入，再看逐帧一致性、保序与吞吐 | 4 的固定帧离线用例，H1 另做独立进程重启和实际 DMA-BUF 生命周期探针。 [Part A 三轮](../../outputs/edgevision-m3-part-a/4/pool-3-repeat.log) · [H1 启动](../../outputs/edgevision-m3-h1/4/startup-summary.log) |
| Part B · IMX415 → `/cam` → 读端 | 摄像头导出、MPP 导入、SPS/PPS、IDR、软硬编对照和持续解码 | 1N 硬编发布，4 经直连网口用 FFmpeg 验码，Windows 经局域网打开 FFplay。 [1N 长测](../../outputs/edgevision-m3-part-b/1n/soak-encoder.log) · [4 读端](../../outputs/edgevision-m3-part-b/4/soak-reader-status.log) · [Windows FFplay](../../outputs/edgevision-m3-part-b/pc/windows-ffplay-evidence.log) |
| Part C · `/cam` → `/ev` → Windows | 硬解步长、NPU、NV12 画框、重编码、板内延迟和读端会话 | 双板实流，Windows 单会话录制后逐帧解码。 [4 应用](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |

**[NOTE]**
遇到框变化先查 RKNN 实际读到的 RGB。遇到花屏先分清是解码表面、画框后的表面，还是读端收到的 H.264。出现积压时，把应用队列、MediaMTX 读会话和 Windows 进度时间线对齐。

## 2. 环境与构建

### 2.1 退出码为 0 时也要核对测试发现

**[BUG]**
**现象** 4 的 CMake/CTest `3.18.4` 从源码目录执行 `ctest --test-dir release --output-on-failure`，打印 `No tests were found!!!`，仍退出 `0`。ASan 和 TSan 的初次调用也出现同样的空发现。  
**定位** 看 CTest 打印的 `Test project` 路径和实际执行的测试名，确认它仍在源码目录查找。  
**修复** 进入各构建目录，先用 `ctest -N` 核对 `common`、`queue`、`postprocess`、`reorder`、`npu_pool`、`h264`、`osd`，再执行 `ctest --output-on-failure`。4 的最终 Release、ASan/LSan、TSan 均从空发现复验为 `7/7`，CTest 均退出 `0`。 [4 工具版本与原命令](../../outputs/edgevision-m3-part-c/4/build-session.log) · [初次 Release](../../outputs/edgevision-m3-part-c/4/release-ctest-initial.log) · [初次 ASan](../../outputs/edgevision-m3-part-c/4/asan-ctest-initial.log) · [初次 TSan](../../outputs/edgevision-m3-part-c/4/tsan-ctest-initial.log) · [修正后的发现检查](../../outputs/edgevision-m3-part-c/4/ctest-session.log) · [最终 Release](../../outputs/edgevision-m3-part-c/4/final-release-ctest.log) · [最终 ASan](../../outputs/edgevision-m3-part-c/4/final-asan-ctest.log) · [最终 TSan](../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log)

### 2.2 GCC 12 的 TSan 编译诊断与运行时竞态是不同的证据

**[BUG]**
**现象** 1N 的 GCC `12.2.0` 全量 Debug TSan 构建在 `src/output/osd_drawer.cpp:174` 报 `error: 'atomic_thread_fence' is not supported with '-fsanitize=thread' [-Werror=tsan]`，构建退出 `2`。  
**定位** 诊断从 GCC 的原子头文件回溯到 OSD 写入 DMA-BUF 后的 fence。故障发生在编译阶段，无法用这次结果判断运行时竞态。  
**处理** 保留 `-Werror`，在相同 TSan 配置中用 `cmake --build tsan --parallel 3 --target test_queue test_reorder test_npu_pool` 构建并发目标，并在 `tsan` 目录用 `ctest --output-on-failure -R '^(queue|reorder|npu_pool)$'` 执行。构建和 CTest 均退出 `0`，编译警告 `0`，并发集 `3/3`，1N 全量 TSan 仍待通过。4 使用 GCC `10.2.1` 跑完全量 `7/7`。 [1N 构建环境](../../outputs/edgevision-m3-part-c/1n/build-session.log) · [失败原文](../../outputs/edgevision-m3-part-c/1n/tsan-build.log) · [并发测试命令](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-session.log) · [并发构建](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-build.log) · [并发 CTest](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-ctest.log) · [OSD 实现](../src/output/osd_drawer.cpp)

### 2.3 ASan 超时先核对进程启动，再核对队列关停

**[BUG]**
**现象** Part C 的 Debian x86_64 本机容器 ASan 首轮出现启动信号输出，保留的 CTest 摘录中 `npu_pool` 在 `30.00 s` 超时。  
**定位** 先对照 ASan 启动异常和测试结果，再看阻塞生产者是否真的未被唤醒。本机记录显示启动异常与超时并存，缺少可以将超时归到某条队列路径的线程栈。  
**处理** 本机非 PIE、有界复验通过 `7/7`，`npu_pool` 为 `0.03 s`。板端复验使用下面列出的配置和各自的 CTest 结果。 [本机首轮摘录](../../outputs/edgevision-m3-part-c/local-initial-asan-excerpt.log) · [本机复验](../../outputs/edgevision-m3-part-c/local-verify-bounded.log) · [环境记录](ENV_REPORT.md)

### 2.4 把测试范围、配置与日志写在一起

**[SPEC]**
Part C 双板公共配置为 `-DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`，1N 用 `-DEV_BUILD_RK3588=OFF`，4 用 `-DEV_BUILD_RK3588=ON`。构建使用 `cmake --build <目录> --parallel 3`，警告作为错误。 [1N 配置](../../outputs/edgevision-m3-part-c/1n/build-session.log) · [4 配置](../../outputs/edgevision-m3-part-c/4/build-session.log) · [4 最终重建](../../outputs/edgevision-m3-part-c/4/final-build-session.log)

| Part C 构建 | 精确选项与运行设置 | 1N | 4 |
| --- | --- | --- | --- |
| Release | `-DCMAKE_BUILD_TYPE=Release -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=OFF`，`-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror'` | `7/7`，[CTest](../../outputs/edgevision-m3-part-c/1n/release-ctest.log) | `7/7`，[CTest](../../outputs/edgevision-m3-part-c/4/final-release-ctest.log) |
| ASan/LSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=ON -DEV_ENABLE_TSAN=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie`，`-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror -fno-pie'`，`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23` | `7/7`，[CTest](../../outputs/edgevision-m3-part-c/1n/asan-ctest.log) | `7/7`，[CTest](../../outputs/edgevision-m3-part-c/4/final-asan-ctest.log) |
| TSan | `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=ON`，`-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror'`，`TSAN_OPTIONS=halt_on_error=1:exitcode=66` | 并发集 `3/3`，[CTest](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-ctest.log) | 全量 `7/7`，[CTest](../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log) |

表中通过组的构建和 CTest 均退出 `0`，编译警告和对应 sanitizer 报告均为 `0`。 [1N Release 构建](../../outputs/edgevision-m3-part-c/1n/release-build.log) · [1N ASan 构建](../../outputs/edgevision-m3-part-c/1n/asan-build.log) · [1N TSan 并发构建](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-build.log) · [4 Release 构建](../../outputs/edgevision-m3-part-c/4/final-release-build.log) · [4 ASan 构建](../../outputs/edgevision-m3-part-c/4/final-asan-build.log) · [4 TSan 构建](../../outputs/edgevision-m3-part-c/4/final-tsan-build.log)

**[NOTE]**
Part A 两板 Debug `-DEV_ENABLE_ASAN=ON` 的 CTest 各为 `5/5`，4 的 Release 为 `5/5`，单独启用 `-DEV_ENABLE_TSAN=ON` 的 `reorder`、`npu_pool` 为 `2/2`。当时 1N `EV_BUILD_RK3588=OFF`，4 为 `ON`，两板用 `-Wall -Wextra -Werror`。H1 在 4 复测 ASan/LSan `5/5`、TSan `2/2`，Part B 两板严格警告的 ASan/LSan 扩到 `6/6`。这些早期日志以 CTest 通过汇总为据，Part C 另存了显式退出码和完整构建命令。 [早期配置](ENV_REPORT.md) · [A 1N ASan](../../outputs/edgevision-m3-part-a/1n/asan-ctest.log) · [A 4 ASan](../../outputs/edgevision-m3-part-a/4/asan-ctest.log) · [A 4 Release](../../outputs/edgevision-m3-part-a/4/release-ctest.log) · [A 4 TSan](../../outputs/edgevision-m3-part-a/4/tsan-ctest.log) · [H1 ASan](../../outputs/edgevision-m3-h1/4/asan-ctest.log) · [H1 TSan](../../outputs/edgevision-m3-h1/4/tsan-ctest.log) · [B 1N ASan](../../outputs/edgevision-m3-part-b/1n/asan-ctest.log) · [B 4 ASan](../../outputs/edgevision-m3-part-b/4/asan-ctest.log)

## 3. Part A 与 H1 的三核推理池

### 3.1 共享模型权重，每个 worker 各自持有输入和输出

**[SPEC]**
4 上先 `rknn_init`，再用 `rknn_dup_context` 从主上下文复制其余两路。主实例由派生实例持有，三路分别设 `CORE_0/1/2`，各自持有输入 DMA-BUF、输出缓冲和后处理状态。独立调用三次 `rknn_init` 会分别加载模型。当前验收测了逐核工作量及输出一致性，缺少两种初始化方式的实测内存差值。 [RKNN 上下文](../src/inference/rknn_detector.cpp) · [硬件池](../src/inference/npu_pool_rknn.cpp) · [Part A 预载探针](../../outputs/edgevision-m3-part-a/4/diag-dup-dma-preload.log)

**[NOTE]**
DoD 1 沿用 M2 的 R1–R4 复验。首轮 INT8 后处理 `9.488 ms`，评审共享输入复验降至 `2.100 ms`，优化点是 NCHW 分类扫描的连续访问和整数最大值比较。共享输入的 `input/run/output` 为 `0.000/25.884/2.903 ms`，SDK `PERF_RUN` 为 `25.880 ms`，复制对照的应用提交为 `1.036 ms`。共享组 `padding_fills=1`。这是 M2 首轮与评审的记录，M3 的多核吞吐见 §3.5。 [M2 首轮 INT8](../../outputs/edgevision-m2/i8.log) · [M2 共享输入](../../outputs/edgevision-m2-review/review-i8-dma.log) · [M2 复制对照](../../outputs/edgevision-m2-review/review-i8-copy.log) · [M2 R1–R4 复盘](M2_DEBUG_LESSONS.md)

### 3.2 RGA2 映射失败与预热结果不一致要分别追查

**[BUG]**
**现象** 4 初次三核试跑出现 RGA blit 失败，随后报告 `Inconsistent detections for repeated frame ID 2`。内核同时记下 `RGA_MMU unsupported memory larger than 4G!` 和目标通道映射失败。  
**定位** 对照用户态的 RGB888 目标 fd、目标矩形与内核 `dst channel map job buffer failed!`，将这次明确的 blit 失败定位到 RGA2 对旧 RKNN 分配页的寻址限制。  
**修复** 将 DMA-BUF Letterbox 固定到两颗 RGA3 核，并在启动 worker 前顺序写入各自的首帧。顺序预热探针三核均 `bad_input=0`，正式三核三轮各完成 `500` 帧、跳帧 `0`。独立进程复测仍有预热不一致，见 §3.3。 [首次失败](../../outputs/edgevision-m3-part-a/4/pool-3-initial.log) · [内核映射](../../outputs/edgevision-m3-part-a/4/rga-initial-kernel.log) · [顺序预热探针](../../outputs/edgevision-m3-part-a/4/diag-rga-startup-prime-all.log) · [正式三轮](../../outputs/edgevision-m3-part-a/4/pool-3-repeat.log) · [RGA 调度](../src/preprocess/rga_processor.cpp)

### 3.3 H1 用原始 RGB 对照定位间歇性输入污染

**[BUG]**
**现象** Part A 在 4 上发起 `10` 次独立三核短跑，`7` 次通过，`3` 次因预热帧 ID `1、2、1` 的重复输入检测不一致而失败。正式长循环和单张 JPG 比对容易错过这类启动故障。  
**定位** 先把同一份预制 RGB 直接装入各 worker 的共享输入，串行和并行都得到一致的 `7` 个框。再恢复并发 RGA，输入哈希在首次写入就有差异。H1 逐项改变分配方式与填灰方式，见下表。  
**修复** 每路从 `system-uncached-dma32` 分配和映射独立缓冲，分配失败时允许回退 `system-uncached`。用 `rknn_create_mem_from_fd` 导入和 `rknn_set_io_mem` 绑定，RGA 按输入 `w_stride` 同步直写。灰边只在几何或灰值变化时写条带，CPU 写入经 DMA-BUF START/END 与 fence 排序后提交 RGA。H1 日志记录 RKNN Runtime `1.5.0`、NPU 驱动 `0.9.8` 与 librga `1.9.2_[1]`。  
**复验** H1 正式二进制 `50/50` 次独立启动通过。每轮逐帧验 `15` 帧预热和 `100` 帧计时结果，三核均参与，计时跳帧 `0`，全部 JPG 与单核逐字节一致。旧版在同轮复跑也有 `10/10` 通过的记录，两组启动成功率要连同试验轮次一起解释。 [A 启动复测](../../outputs/edgevision-m3-part-a/4/startup-repeat.log) · [预制 RGB 探针](../../outputs/edgevision-m3-part-a/4/diag-dup-dma-preload.log) · [并发 RGA 探针](../../outputs/edgevision-m3-part-a/4/diag-rga-dup-hash.log) · [H1 启动汇总](../../outputs/edgevision-m3-h1/4/startup-summary.log) · [单次明细](../../outputs/edgevision-m3-h1/4/startup-01.log) · [旧版复跑](../../outputs/edgevision-m3-h1/4/control-summary.log) · [一致性口径](BENCHMARK_TEMPLATE.md) · [输入绑定](../src/inference/rknn_detector.cpp)

| 4 上的原始 RGB 探针 | `bad_input`，掩码 `1 / 2 / 4` | `wrong`，掩码 `1 / 2 / 4` | 证据 |
| --- | --- | --- | --- |
| 旧 RKNN 分配，整块填灰 | `40 / 2 / 1` | `40 / 1 / 1` | [cached](../../outputs/edgevision-m3-h1/4/raw-rgb-cached.log) |
| 旧 RKNN 分配，条带与屏障 | `0 / 40 / 0` | `0 / 40 / 0` | [cached strips](../../outputs/edgevision-m3-h1/4/raw-rgb-cached-strips.log) |
| uncached 分配，整块填灰 | `0 / 0 / 0` | `0 / 0 / 0` | [uncached full](../../outputs/edgevision-m3-h1/4/raw-rgb-uncached-full.log) |
| H1 uncached 分配，条带与屏障 | `0 / 0 / 0` | `0 / 0 / 0` | [H1](../../outputs/edgevision-m3-h1/4/raw-rgb-h1.log) |

**[NOTE]**
哈希差异有时还没大到改变检测框。先按 RGB 哈希核对输入，再核对类别、置信度和坐标。H1 的 ASan 硬件池探针重复启停 `10` 轮，FD 恒为 `6`，每轮验证 `3` 个已退休输入 fd 和 `3` 个映射。释放顺序是 `rknn_destroy_mem`、解除映射、关闭应用 fd。探针结合 `F_GETFD` 和映射的设备、inode 判定，避免把地址重用误判为旧映射尚在。 [硬件池生命周期](../../outputs/edgevision-m3-h1/4/lifetime-asan.log) · [验证方法](ENV_REPORT.md) · [析构实现](../src/inference/rknn_detector.cpp)

**[?]**
对照支持 CPU 与 RGA 之间的缓存一致性归因，条带和 CPU 屏障单独使用仍有污染。旧缓存脏行何时回写、复跑为何有时全过，留存记录没有硬件跟踪可确认。 [旧分配条带对照](../../outputs/edgevision-m3-h1/4/raw-rgb-cached-strips.log) · [uncached 整块对照](../../outputs/edgevision-m3-h1/4/raw-rgb-uncached-full.log)

### 3.4 保序窗口按帧 ID 前进，关停还需要主动唤醒

**[SPEC]**
`ReorderBuffer` 先等 `next`，以 `newest - next` 和窗口大小判断缺帧是否可跳过。迟到和重复项拒收，`close()` 跨剩余缺口将已到达结果按序排出并唤醒消费者。窗口基于帧 ID 差值。 [保序实现](../src/inference/reorder_buffer.cpp) · [保序测试](../tests/test_reorder.cpp)

**[NOTE]**
单测用 `12、11、10` 验证输出 `10、11、12`，再用缺帧与 `close()` 验证跳过计数。NPU 池用有界 `Block` 输入，停机先停止接收并唤醒阻塞提交者，然后等待 worker 排空、`join()`，最后关闭保序输出。测试刻意让帧 ID `19` 抛出 `synthetic processor failure`，输出应带原 ID 和失败状态。看到这条 `ERROR` 要回看用例和 CTest 结论。4 的 Part A 和 H1 并发 TSan 各为 `2/2`，覆盖的是可在 CPU 上跑的并发组件。 [池与停机实现](../src/inference/npu_pool.cpp) · [池测试](../tests/test_npu_pool.cpp) · [含预期 ERROR 的 CTest](../../outputs/edgevision-m3-part-a/4/asan-ctest.log) · [Part A TSan](../../outputs/edgevision-m3-part-a/4/tsan-ctest.log) · [H1 TSan](../../outputs/edgevision-m3-h1/4/tsan-ctest.log)

### 3.5 用相同输入和交替复跑解释吞吐

**[SPEC]**
以下均为 4 的 Release 固定帧 INT8 用例，每组计时 `500` 帧，单核预热 `5` 帧、三核 `15` 帧。吞吐按完成帧数除以墙钟时间，进程 CPU 以单逻辑核为 `100%`。 [固定输入与模型](../../outputs/edgevision-m3-h1/4/inputs.log) · [测量口径](BENCHMARK_TEMPLATE.md)

| 轮次 | 单核 / 三核 FPS | 加速比 | 三核完成数，Core 0 / 1 / 2 | 三核平均负载，Core 0 / 1 / 2 | 证据 |
| --- | --- | --- | --- | --- | --- |
| Part A 正式首轮 | `30.404 / 119.087` | `3.917×` | `167 / 167 / 166` | `52.000% / 53.750% / 53.000%` | [单核](../../outputs/edgevision-m3-part-a/4/pool-1.log) · [三核](../../outputs/edgevision-m3-part-a/4/pool-3.log) |
| H1 正式首轮 | `30.515 / 116.366` | `3.813×` | `169 / 164 / 167` | `55.250% / 55.250% / 55.750%` | [单核](../../outputs/edgevision-m3-h1/4/pool-1.log) · [三核](../../outputs/edgevision-m3-h1/4/pool-3.log) |

**[NOTE]**
两轮三核跳帧均为 `0`，达到 DoD 的 `2.2×` 门槛。首轮 H1 的 `116.366 FPS` 低于 Part A 三轮 `119.080–120.436 FPS`。随后固定同板输入并交替运行，三核吞吐中位数从旧版 `115.553` 到 H1 `120.245 FPS`，约 `+4.1%`。这个对照支持本次复跑未见回退。吞吐是多帧重叠后的流水线产出，无法据此算出单帧 NPU 加速比或网络上的 FPS。 [验收门槛](tasks/M3_STREAM_AND_NPU_POOL.md) · [Part A 三轮](../../outputs/edgevision-m3-part-a/4/pool-3-repeat.log) · [H1 交替对照](../../outputs/edgevision-m3-h1/4/performance-ab.log) · [Part A JPG 校验](../../outputs/edgevision-m3-part-a/4/jpg-consistency.log) · [H1 JPG 校验](../../outputs/edgevision-m3-h1/4/jpg-consistency.log)

## 4. Part B 的硬编、码流与前端长测

### 4.1 FFmpeg 打不开相机时，核对采集 API 和像素平面

**[BUG]**
**现象** 1N 上 FFmpeg `5.1.8` 直接探测 `/dev/video0` 返回 `Not a video capture device.`，随后是 `/dev/video0: No such device`。  
**定位** 查实际协商结果，`V4l2Camera` 在同一设备读到 `API=mplane` 的连续 NV12，`1920×1080`、`bytesperline=1920`、`sizeimage=3110400`，并成功导出 `4` 个 DMA-BUF。设备可用，失败发生在该次 FFmpeg 的 V4L2 CLI 接入。  
**处理** 软件基准复用 `V4l2Camera`，把原始 NV12 经管道交给 FFmpeg `libx264`，软件组 CPU 同时计入供帧进程。硬编组经 `mpp_buffer_import` 直接用相机 fd。烟测 `105` 帧全部 DMA-BUF 硬编并发布，队列和发布丢帧均为 `0`，本机读端解码 `45` 帧。4 另做 `16` 帧虚拟地址回退验证，这是独立的编码输入测试。 [设备探测](../../outputs/edgevision-m3-part-b/1n/software-v4l2-probe.log) · [1N 环境](../../outputs/edgevision-m3-part-b/1n/environment.log) · [软件采集](../../outputs/edgevision-m3-part-b/1n/software-feeder.log) · [硬编烟测](../../outputs/edgevision-m3-part-b/1n/smoke-encoder.log) · [读端烟测](../../outputs/edgevision-m3-part-b/1n/smoke-decoder.log) · [4 回退编码](../../outputs/edgevision-m3-part-b/4/mpp-virtual-fallback.log) · [采集实现](../src/capture/v4l2_camera.cpp) · [编码实现](../src/codec/mpp_encoder.cpp)

### 4.2 先验 SPS/PPS 与 IDR，再验 RTSP 重连

**[SPEC]**
1N 部署的 MediaMTX `v1.21.3` 通过配置校验，`/cam` 使用 RTSP/TCP。MPP 以 `MPP_ENC_GET_HDR_SYNC` 取 SPS/PPS，发布器将其写入 `extradata` 供会话头使用。编码器设置 `MPP_ENC_HEADER_MODE_EACH_IDR`，解析 Annex-B 确认 IDR 并补齐缺少参数集的 IDR。 [部署记录](../../outputs/edgevision-m3-part-b/1n/mediamtx.log) · [服务配置](../scripts/m3b_mediamtx.yml) · [编码](../src/codec/mpp_encoder.cpp) · [发布](../src/stream/rtsp_publisher.cpp)

**[BUG]**
**现象** 受控重启 1N 的 MediaMTX 后，已连接的发布器先报 `Broken pipe`，接着在 `ANNOUNCE/SETUP/RECORD` 报 `Connection refused`。  
**定位** 同一条时间线中，采集和编码继续产生帧，发布 FPS 降到 `0.00`，发布丢帧增加而采集队列丢帧为 `0`，故障边界在输出会话。  
**处理** 写失败时释放会话，退避并等待下一个 IDR 才重新建连。日志从 `19:12:31.681` 写失败到 `19:12:34.519` 再连上，约 `3 s`。测试共编码 `94` 帧，发布 `53`、发布丢弃 `41`。恢复后的窗口发布 `15.00 FPS`，读端复验见环境记录。该受控停机计数独立于长测。 [重连日志](../../outputs/edgevision-m3-part-b/1n/reconnect-encoder.log) · [读端复验记录](ENV_REPORT.md) · [发布器重连](../src/stream/rtsp_publisher.cpp)

**[NOTE]**
Part B 码流抽样在帧 `0、15、30、45、60、75` 识别到 IDR，每个前方均有 SPS/PPS，`has_b_frames=0`，H.264 Constrained Baseline，标称 `15 FPS`。关闭 B 帧减少等待未来参考图和显示重排的需要，短 GOP 让新读端或重连端更快拿到随机接入点。`GOP=15` 对标称 `15 FPS` 约为一秒。留存记录验证了参数集存在与重连，缺失 SPS/PPS 的失败没有单独注入。 [4 码流检查](../../outputs/edgevision-m3-part-b/4/bitstream.log) · [GOP 配置](../src/codec/mpp_encoder.cpp)

### 4.3 同板软硬编对照要把采集成本算进去

**[SPEC]**
1N 使用同一 IMX415，分别采 `900` 帧，`1920×1080` NV12，目标 `15 FPS`、`5 Mbps`，发布到同一 TCP MediaMTX。软件基准配置记录为 `libx264 -preset ultrafast -tune zerolatency -g 15 -bf 0`，使用 CBR。 [基准参数](BENCHMARK_TEMPLATE.md) · [x264 运行配置](../../outputs/edgevision-m3-part-b/1n/software-x264.log) · [软件统计](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [MPP 统计](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

| 1N 发布配置 | 实测 FPS | 进程 CPU，单核为 100% | 平均编码 ms/帧 | H.264 负载 Mbps |
| --- | ---: | ---: | ---: | ---: |
| x264 软件基准，含供帧进程 | 15.015 | 144.219% | 34.012 | 5.031 |
| MPP，900 帧均导入 DMA-BUF | 14.941 | 14.804% | 20.332 | 4.804 |

**[NOTE]**
软件总 CPU 用未舍入数据计算，FFmpeg 和供帧进程显示值分别是 `135.021%`、`9.199%`。MPP 的 CPU 约低 `89.7%`。MPP 计时从导入到取包，软件组从 `-benchmark_all` 取送帧到首包时间。摄像头节奏约束了两组的出流 FPS，编码耗时和 CPU 才能解释资源差异。 [软件统计](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [软件逐帧计时](../../outputs/edgevision-m3-part-b/1n/software-x264.log) · [硬编对照](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

### 4.4 长测之后用 FD 跟踪区分流水线资源与日志 socket

**[SPEC]**
Part B 的 4 号机 FFmpeg 经 `eth0` 持续解码 `1,804 s`，退出 `0`，产出 `27,045` 帧、`15.01 FPS`，读端错误日志为空，重复和丢弃帧均为 `0`。1N 应用运行 `1,880.313 s`，发布 `28,200` 帧、`14.998 FPS`、进程 CPU `14.929%`，采集队列和发布丢帧均为 `0`，发布端进程状态 `0`。首分钟后 `ev_ipc` FD 恒为 `22`、RSS `28,656–28,920 KiB`，MediaMTX 的 FD 为 `9–11`、RSS `41,440–44,652 KiB`。 [4 路由](../../outputs/edgevision-m3-part-b/4/soak-eth0-route.log) · [4 读端状态](../../outputs/edgevision-m3-part-b/4/soak-reader-status.log) · [读端进度](../../outputs/edgevision-m3-part-b/4/soak-reader-progress.log) · [读端错误文件](../../outputs/edgevision-m3-part-b/4/soak-reader-errors.log) · [1N 发布](../../outputs/edgevision-m3-part-b/1n/soak-encoder.log) · [1N 退出](../../outputs/edgevision-m3-part-b/1n/soak-encoder-status.log) · [资源采样](../../outputs/edgevision-m3-part-b/1n/soak-resources.csv)

**[BUG]**
**现象** 1N 烟测和长测退出前都打印 `ipc_fds before=8 after=9`，运行期 FD 则稳定。  
**定位** `strace` 对照 socket 连接与进程退出，把额外 FD 归到 MPP 日志初始化产生的 `/dev/log` socket。释放相机、MPP 和 RTSP 后，日志 socket 仍在应用计数之后关闭。  
**修复** 流水线析构后显式 `closelog()`，再统计退出 FD。跟踪复验为 `8 → 8`，最终 Release `900` 帧全发布、队列和发布丢帧 `0`。1N ASan 有限帧、SIGINT、SIGTERM 复验均记录 `8 → 8`，信号用例完成 worker 回收。 [修复前跟踪](../../outputs/edgevision-m3-part-b/1n/smoke-fd-trace.log) · [最终跟踪](../../outputs/edgevision-m3-part-b/1n/final-fd-trace.log) · [最终 FD](../../outputs/edgevision-m3-part-b/1n/final-fd-run.log) · [最终 Release](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log) · [ASan 有限帧](../../outputs/edgevision-m3-part-b/1n/asan-ipc-finite.log) · [SIGINT](../../outputs/edgevision-m3-part-b/1n/asan-ipc-sigINT.log) · [SIGTERM](../../outputs/edgevision-m3-part-b/1n/asan-ipc-sigTERM.log) · [退出实现](../src/ipc/ipc_main.cpp)

## 5. Part C 的硬解、NV12 画框与端到端长测

### 5.1 拉流重建要从可独立解码的访问单元开始

**[BUG]**
**现象** 本机回环中，发布路径未就绪时拉流返回 `404 Not Found`，中断后读端返回 `End of file`，随后等待发布端恢复。  
**定位** 先核对 MediaMTX 路径的发布状态，再检查新会话首个交给解码端的 Annex-B 访问单元是否有参数集和 IDR。RTSP 建连日志只能证明会话建立。  
**处理** `RtspSource` 负责重连、解析会话参数集、规范化 Annex-B、等待有 SPS/PPS 的 IDR。`edge_vision` 按会话代数在首个关键帧重新建 MPP 解码器。合成流回环从 `404` 和 EOF 恢复为两个会话，各自以 SPS/PPS 和 IDR 开始，跳过计数 `15`，两个导出流分别通过 `-xerror` 解码 `35`、`18` 帧，拉流器 ASan/LSan 复验通过。该断流注入验证到 Annex-B 边界。 [本机重连](../../outputs/edgevision-m3-part-c/local-rtsp-reconnect.log) · [拉流器](../src/stream/rtsp_source.cpp) · [解码代数处理](../src/pipeline/stream_main.cpp)

### 5.2 MPP 1.5.0 在解码线程仍可用时刷新 DPB

**[SPEC]**
4 的包记录为 `librockchip-mpp1 1.5.0-1`。修订前 `MppDecoder::Impl` 直接 `mpp_destroy`。评审指出 H.264 DPB 清理可能在销毁阶段通知已停止的解码线程。修订后只对已初始化的上下文先调 `api->reset(context)`，让 DPB 在解码线程仍可用时刷新，然后调 `mpp_destroy`。 [板端包版本](../../outputs/edgevision-m3-part-c/4/environment.log) · [独立评审](reviews/M3_PART_C_REVIEW.md) · [析构实现](../src/codec/mpp_decoder.cpp)

**[NOTE]**
定位时沿最后一个 `MppFrame` 的引用追到 `FrameLease`，确认它同时持有解码器和对应缓冲组，释放帧时两者仍有效。再检查 reset 是否在上下文完全销毁前执行。最终 4 的 Release SIGINT 退场 `0.268 s`，ASan/LSan SIGTERM 为 `5.282 s`，长测 SIGTERM 为 `0.468 s`，应用均退出 `0` 且回收后无 `/proc` 条目。短测 sanitizer 复验无报告。 [4 SIGINT](../../outputs/edgevision-m3-part-c/4/final-short-int-session.log) · [4 ASan SIGTERM](../../outputs/edgevision-m3-part-c/4/final-short-term-session.log) · [短测审核](reviews/M3_PART_C_REVIEW.md) · [4 长测](../../outputs/edgevision-m3-part-c/4/soak-board-pc-session.log)

**[?]**
留存的原始日志能核对验收后的退出表现，缺少带该 DPB 通知故障的修订前失败栈和同条件的 reset 开关对照。可复述评审记载的风险、代码顺序和实测退出结果，修订前失败率与退出耗时差值待证。 [独立评审](reviews/M3_PART_C_REVIEW.md) · [最终退出日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-session.log)

### 5.3 可见高度与存储高度分开，解码参考面保持只读

**[SPEC]**
4 实测 MPP NV12 可见 `1920×1080`、存储步长 `1920×1088`、`buffer_bytes=4177920`、`max_buffers=24`。应用创建从解码器外部绑定的 DRM 缓冲组，使用 `mpp_frame_get_buf_size` 给每块配置容量，经 `MPP_DEC_SET_EXT_BUF_GROUP` 绑定，再确认 info change。`24` 是池上限。 [解码器实测](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [DRM 组与帧租约](../src/codec/mpp_decoder.cpp)

```text
NV12 Y 存储与 UV 起点 = 1920 × 1088       = 2,088,960 B
NV12 UV 存储         = 2,088,960 ÷ 2      = 1,044,480 B
像素平面最低容量      = 2,088,960 + 1,044,480 = 3,133,440 B
若错用可见高度，UV 起点提前 1920 × (1088 - 1080) = 15,360 B
MPP 报告的池单块容量  = 4,177,920 B
```

**[NOTE]**
上面前四行按连续 NV12 布局与实测 stride 复算。RGA 用可见矩形处理像素，同时传入实际 stride。OSD 用可见宽高裁框，按 stride 寻址 Y/UV。先用 `test_osd` 查 UV 起点、行尾和末尾保护区，该测试刻意使用水平 stride `2048`、存储高 `1088`，并拒绝截短的 UV 平面。再从最终实流始、中、末抽帧人工验图，独立评审确认无底边绿条或色度错位。留存记录没有错误 stride 的板端前测，偏移量是可复算的故障机制。 [OSD 测试](../tests/test_osd.cpp) · [本机 CTest](../../outputs/edgevision-m3-part-c/local-verify-bounded.log) · [OSD](../src/output/osd_drawer.cpp) · [始帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-start.png) · [中帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-mid.png) · [末帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-end.png) · [目视评审](reviews/M3_PART_C_REVIEW.md)

**[SPEC]**
同一解码表面仍可能被 H.264 DPB 用来预测后续 P 帧。在有检测结果时，用同步 RGA3 把 NV12 复制到独立可复用 DMA-BUF，在副本上用 `DMA_BUF_IOCTL_SYNC` START/END 包住 CPU 的 Y/UV 原地绘制，最后将副本 fd 交给 MPP 编码。这个路径避免了修改参考图，也避免整帧 NV12 转 BGR。NPU 的 RGB Letterbox 是另一个支路。 [帧消费与编码](../src/pipeline/stream_main.cpp) · [RGA3 NV12 复制](../src/preprocess/rga_processor.cpp) · [DMA-BUF 同步](../src/common/dma_buf_sync.hpp) · [NV12 绘制](../src/output/osd_drawer.cpp)

**[NOTE]**
排查画框后的 P 帧污染时，先核对 OSD 目标 fd 与解码帧 fd 是否分离，再核对 RGA 完成边界和 CPU 同步范围。复制路径校验几何、偶数尺寸和两块缓冲的 Y/UV 容量。最终 `28,313` 个发布帧均有 OSD，RGA 复制 P50/P99 为 `2/2.5 ms`，NV12 OSD 为 `0.5/1 ms`。现有日志验证了隔离路径和连续解码结果，直接写 DPB 的对照故障未注入。 [4 原始长测](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [Windows 逐帧解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log)

### 5.4 退出前多出三个 FD，要追到库的生命周期

**[SPEC]**
4 在应用级析构之后仍打印 `stream_fds before=3 after=6`。`strace` 的打开与关闭记录及 SDK 反汇编提供了进程退出前后的第二组观察点。 [应用计数](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [SDK FD 探针](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log)

| 定位步骤 | 证据 | 如何解读 |
| --- | --- | --- |
| 将 `strace` 尾部和应用枚举 `/proc/self/fd` 的时点对齐 | `/dev/dma_heap/system-uncached` 与 `/dev/dri/card1` 都在应用计数之后成功 `close` | 独立评审将这两个进程级设备 FD 的关闭归到静态析构阶段。跟踪也有随后一次对同一数字 FD 的 `EBADF`，前一次带设备名的关闭已成功。 |
| 在板端 `librga.so.2.1.0` 上看 `c_RkRgaDeInit` | `objdump -d --disassemble=c_RkRgaDeInit /usr/lib/aarch64-linux-gnu/librga.so.2.1.0` 只得到一条 `ret`，运行日志报 RGA `1.9.2_[1]` | 该版本 C 兼容入口不会主动关 `/dev/rga`。探针观察到设备打开并持有到进程退出，应用结束后由系统回收。 |
| 复核长测与退场 | 稳定段 FD 恒为 `80`，4 长测应用退出 `0`、PID 已回收 | 在本次长测中没有运行期 FD 累积。应用析构前后快照和系统回收后的状态是两个时点。 |

**[NOTE]**
这次没有为追平 `3 → 6` 强行关闭 SDK 持有的 fd。验收依据是 FD 归属、后续 `close`、运行期曲线和进程回收。Part B 的 `/dev/log` 有显式 `closelog()` 处理，Part C 的 SDK 设备句柄则按探针确认的实际寿命解读。 [跟踪与反汇编](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) · [4 秒级资源](../../outputs/edgevision-m3-part-c/4/soak-board-pc-resources.csv) · [长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) · [退出后审计](../../outputs/edgevision-m3-part-c/4/post-run-audit.log) · [独立评审](reviews/M3_PART_C_REVIEW.md)

### 5.5 Wi-Fi 慢读要按会话归因，并把接收与解码拆开验

**[BUG]**
**现象** Part C 首次正式长测，4 的 MediaMTX 报 `reader is too slow`。Windows FFmpeg `9.1` 在输出进度 `00:00:11.464100` 附近报损坏宏块和 P 帧解码错误，Windows 进程退出 `3199971767`。  
**定位** 同时看板端应用计数、服务端的读会话和客户端进度。RTSP/TCP 读端发生停顿时，服务端出包队列可以在发送前溢出，应用的发布成功计数也可能照常增长。服务端 `discarding … frames` 是其读端丢弃告警，不能直接对作解码后的图像帧数。  
**处理** 将 4 的 MediaMTX `writeQueueSize` 从默认 `512` 增至 `2048`。保留失败试验，逐步隔离参数解析、实时解码开销和 Wi-Fi 链路。最终在临时关闭 4 的 `wlan0` 节能期间用单一 RTSP/TCP 会话录制 H.264 到 NUT，再离线用 `-xerror` 解码。 [首次 MediaMTX](../../outputs/edgevision-m3-part-c/4/soak-mediamtx.log) · [首次 Windows 拉流](../../outputs/edgevision-m3-part-c/pc/soak-pull.log) · [首次进度](../../outputs/edgevision-m3-part-c/pc/soak-progress.log) · [默认与调整记录](ENV_REPORT.md) · [调整后配置](../scripts/m3c_mediamtx.yml) · [配置部署](../../outputs/edgevision-m3-part-c/4/sync-server-config.log)

| 试验 | 结果 | 对诊断的作用 |
| --- | --- | --- |
| 增大服务端队列后，Windows 加 `-thread_queue_size 256` | 当前 FFmpeg 构建报该选项不能用于此输入，读流前退出 `4294967274` | 先识别 CLI 参数失败，避免判成又一次码流故障。 [参数拒绝](../../outputs/edgevision-m3-part-c/pc/soak-v2-pull.log) |
| 去掉该参数，保留 `-buffer_size 1048576 -threads 4` | 慢读告警与宏块解码错误仍出现，退出 `3199971767` | 增加队列、请求套接字缓冲和限制解码线程后，故障仍可复现。 [服务端](../../outputs/edgevision-m3-part-c/4/soak-v3-mediamtx.log) · [客户端](../../outputs/edgevision-m3-part-c/pc/soak-v3-pull.log) |
| 改用 NUT 只复制码流的预检 | MediaMTX 报 TCP 写 `i/o timeout`，Windows 解复用报 `-10054`，进程退出 `4294957242` | 去掉在线解码仍能复现读端故障。 [服务端](../../outputs/edgevision-m3-part-c/4/recorder-preflight-mediamtx.log) · [客户端](../../outputs/edgevision-m3-part-c/pc/recorder-preflight-pull.log) |
| 核对并临时关闭 4 的 WLAN 节能 | 节能开启时 `8` 次 ping 有 `3` 次超时，响应 `431–3,031 ms`。关闭后 `12` 次均收到响应，`2–386 ms` | Wi-Fi 链路上确有尖峰，改变节能后该轮 ping 改善。 [原状态](../../outputs/edgevision-m3-part-c/4/wlan-power-state.log) · [原 ping](../../outputs/edgevision-m3-part-c/pc/wlan-diagnostic.log) · [切换记录](../../outputs/edgevision-m3-part-c/4/wlan-power-save-off.log) · [关闭后 ping](../../outputs/edgevision-m3-part-c/pc/wlan-power-save-off-ping.log) |
| 关闭节能后的复制预检 | 录制退出 `0`，离线 `-xerror` 仍报损坏帧，退出 `3199971767` | stream copy 保留收到的码流，录制命令成功只完成接收与封装门槛。 [预检录制](../../outputs/edgevision-m3-part-c/pc/recorder-wlan-off-pull.log) · [预检解码](../../outputs/edgevision-m3-part-c/pc/recorder-wlan-off-decode.log) |
| 最终单会话录制与离线全帧解码 | 两项均退出 `0`。录制 `30:05.078433`，`27,066` 帧、`15.00 FPS`、`4960.3 kbits/s`、`drop_frames=0`。全帧 PTS 严格递增，最大间隔 `137.444 ms`，相邻关键帧均相隔 `15` 帧 | 对齐 MediaMTX 会话 ID 后，`3` 条告警都属于录制前的 `ffprobe` 读会话 `82c5e27e`。实际长测录制会话 `0f6b3c89` 有 `0` 条慢读告警。 [探测命令](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-probe.log) · [会话日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log) · [录制](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-pull.log) · [解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log) · [全帧汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |

**[NOTE]**
以下为最终 Windows 记录中的命令，FFmpeg 可执行文件路径简写为 `ffmpeg`。`-c:v copy -copytb 1` 将码流按输入时间基写入 NUT。离线用 `showinfo` 检查解码 PTS、关键帧和总帧数，再抽取始、中、末画面。录制前 `ffprobe` 有两次退出 `1`，随后退出 `0` 的探测确认 `has_b_frames=0`。最终长测结束，用 `sudo -n iw dev wlan0 set power_save on` 恢复 4 的节能，读回 `Power save: on`，命令会话退出 `0`。 [命令与结果](../../outputs/edgevision-m3-part-c/soak-summary.log) · [探测](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-probe.log) · [节能恢复](../../outputs/edgevision-m3-part-c/4/wlan-power-save-restore.log)

```powershell
ffmpeg -hide_banner -nostdin -y -xerror -stats_period 1 -nostats -progress soak-board-pc-progress.log -rtsp_transport tcp -timeout 8000000 -analyzeduration 1000000 -probesize 1000000 -buffer_size 1048576 -i rtsp://192.168.1.135:8554/ev -map 0:v:0 -c:v copy -copytb 1 -t 1805 -f nut soak-board-pc.nut
ffmpeg -hide_banner -nostdin -xerror -nostats -threads 4 -i soak-board-pc.nut -map 0:v:0 -vf showinfo=checksum=0 -enc_time_base demux -fps_mode passthrough -f null NUL
```

**[?]**
队列加深、客户端减负、关闭节能和时变的 Wi-Fi 条件共同出现在这段排障里。关闭节能后的失败预检说明成功结果无法单归因于节能开关。要给每项措施量化贡献，需要逐项控制并复跑。 [关闭节能后的预检解码](../../outputs/edgevision-m3-part-c/pc/recorder-wlan-off-decode.log) · [最终长测](../../outputs/edgevision-m3-part-c/soak-summary.log)

### 5.6 分段 P50/P99 与丢弃计数一起看

**[SPEC]**
4 在出队后、RGA 复制和 MPP 编码前，按从本机 RTSP 收包时刻起的帧龄丢弃超过 `450 ms` 的结果，记作 `stale_drops`。保序记录缺的帧 ID，源计数记录拉流阶段拒收的包，各计数各有边界。 [过期保护与上报](../src/pipeline/stream_main.cpp) · [收包时间戳](../src/stream/rtsp_source.cpp) · [指标定义](../src/pipeline/stream_metrics.hpp)

**[NOTE]**
最初短测的 `stream_stage_1s` 给出各段均值，只有板内总耗时在逐秒行给出 P50/P99。修订版增加 `stream_stage_percentiles_1s`，每段都输出样本数、P50 和 P99，保留进程总计和窗口均值。最终 SIGINT 收到 `14` 个逐秒分段窗口，长测为 `1,884` 个。短测前后还包含其他代码变更，分段耗时差值不能归到该遥测改动。 [修订前短测](../../outputs/edgevision-m3-part-c/4/short-int-app.log) · [修订后短测](../../outputs/edgevision-m3-part-c/final-short-int-summary.log) · [最终长测](../../outputs/edgevision-m3-part-c/soak-summary.log) · [逐秒直方图](../src/pipeline/stream_metrics.hpp)

| 4 的最终长测阶段 | P50 ms | P99 ms |
| --- | ---: | ---: |
| 收包到 MPP 解出帧 | 66.5 | 129 |
| RGA Letterbox | 2.5 | 3 |
| RKNN run | 26 | 31.5 |
| RKNN I/O | 4 | 4.5 |
| 后处理 | 2.5 | 3 |
| OSD 前的 RGA NV12 复制 | 2 | 2.5 |
| NV12 OSD | 0.5 | 1 |
| MPP 编码 | 10.5 | 64 |
| RTSP 发布 | 0.5 | 3 |
| 4 板内总计 | 113.5 | 182.5 |

**[NOTE]**
分位数来自直方图。解码一项从 4 本机收包计到取出解码帧，包含这段的等待。板内总计从同一收包时刻计到本机发布成功，按帧测出，不能用各行分位数相加。最大板内耗时为 `247.025 ms`。第 2 分钟到最后一分钟，各秒 P50 的均值从 `82.333` 到 `90.500 ms`，P99 均值从 `136.983` 到 `149.692 ms`，输入和保序队列窗口峰值分别为 `1`、`7`，结束均为 `0`，从窗口和队列一起判断未见累积积压。跨板 SEI 时间戳未启用，跨板采集到播放的延迟没有实测。 [4 原始逐秒与阶段汇总](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [趋势复算](../../outputs/edgevision-m3-part-c/soak-summary.log) · [指标实现](../src/pipeline/stream_metrics.hpp) · [SEI 验收边界](reviews/M3_PART_C_REVIEW.md)

**[?]**
M5 可先把解码 `66.5/129 ms` 中的收包、送包、等帧拆开，再对编码 `P99=64 ms` 按关键帧和普通帧分组。现有结果指出优先观察的位置，解码等待的具体来源以及编码尾部是否由 IDR 主导还需新的分组证据。 [4 原始阶段日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [M5 评审观察](reviews/M3_PART_C_REVIEW.md)

### 5.7 长测验收要对齐三个进程边界

**[SPEC]**
以下结果来自同一次 Part C 验收。板端时长、Windows 墙钟与 Windows 输出时间各由对应进程记录。Part C 读端验收使用 Windows FFmpeg 和抓帧，VLC 播放没有独立验收记录。 [两板与 Windows 汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) · [独立评审](reviews/M3_PART_C_REVIEW.md)

| 边界 | 时长、帧数与退出 | 资源或读端证据 |
| --- | --- | --- |
| 1N `ev_ipc` | `1,891.647 s`，发布 `28,371` 帧、`14.998 FPS`，队列与发布丢帧 `0`，SIGTERM 后 `0.117 s` 退出 `0` | 从第 `60` 秒起 RSS `28,340–28,604 KiB`、FD 恒 `22`，进程 CPU `15.434%`，板级 CPU `15.603%`。 [应用](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-app.log) · [资源](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-resources.csv) · [退出](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-session.log) |
| 4 `edge_vision` | `1,890.29 s`，输入 `28,315` 个访问单元、`14.9792 FPS`，解出 `28,314` 帧，发布 `28,313` 帧、`14.9781 FPS`，发布帧均有 OSD。源拒收 `11` 包，过期丢弃 `1` 帧，解码、推理、保序和发布的丢弃计数均 `0`。SIGTERM 后 `0.468 s` 退出 `0` | 从第 `60` 秒起 RSS `106,956–107,184 KiB`、FD 恒 `80`，进程 CPU `36.300%`，板级 `6.867%`。NPU Core 0/1/2 均值 `9.554% / 9.623% / 9.843%`。 [应用](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [资源](../../outputs/edgevision-m3-part-c/4/soak-board-pc-resources.csv) · [退出](../../outputs/edgevision-m3-part-c/4/soak-board-pc-session.log) |
| Windows `/ev` 录制会话 | 墙钟 `1,809.500 s`，录制和离线解码各 `27,066` 帧且退出 `0` | PTS、关键帧及会话告警见 §5.5，始、中、末帧均由同一录制抽出。 [最终录制](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-pull.log) · [逐帧解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log) · [抽帧汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |

**[NOTE]**
两板进程 CPU 按单逻辑核满载为 `100%`，整板 CPU 按全部核心为 `100%`。应用、服务端与 Windows 读端启动和结束时间不同，独立计数不宜直接相减作为丢帧数。双板收尾均记录应用和 MediaMTX 退出 `0`，进程回收后无对应 `/proc` 条目，后续检查 `active_pipeline_or_server=0` 且 RTSP 端口无监听。 [长测口径](BENCHMARK_TEMPLATE.md) · [进程回收](../../outputs/edgevision-m3-part-c/soak-summary.log) · [1N 退场检查](../../outputs/edgevision-m3-part-c/1n/post-run-audit.log) · [4 退场检查](../../outputs/edgevision-m3-part-c/4/post-run-audit.log)

## 6. 面试讲解与动手练习

### 6.1 90 秒项目讲法

**[NOTE]**
> M3 做的是双板实时视觉。1N 把 IMX415 的 NV12 DMA-BUF 交给 MPP 硬编，4 经直连网口拉 RTSP，硬解后用 RGA 直写三路 RKNN 输入，三核共享模型权重，结果按帧 ID 保序。三核偶发框不一致时，我先喂预制 RGB 验证同一输入下三核输出相同，再对照 RGA 写入的 RGB 哈希。换成 uncached 输入缓冲后，H1 连续 50 次独立启动通过。输出端按 1080 行裁画面、按 1088 行算色度地址，复制一份 NV12 后画框，避免写到解码参考面。Windows 长测遇到慢读和损坏帧，我按服务端会话定位，分开做码流录制和离线全帧解码，最后验到一条持续 30 分钟的 15 FPS 带框流。4 板内 P50/P99 是 113.5/182.5 ms，解码和编码尾部是下一轮优先剖析的阶段。

面试复核可从 H1 启动记录、实际 stride 和最终长测闭环展开。 [H1 启动](../../outputs/edgevision-m3-h1/4/startup-summary.log) · [4 解码步长](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [最终长测](../../outputs/edgevision-m3-part-c/soak-summary.log)

### 6.2 常见追问

**[NOTE]**
先回答观察到的现象和测量边界，再补定位步骤。DoD 6 的共享权重、步长和 GOP 都可用一条实现线索和一份实测记录解释。 [DoD](tasks/M3_STREAM_AND_NPU_POOL.md)

| 面试官的问题 | 可直接回答的要点 |
| --- | --- |
| `rknn_dup_context` 和独立初始化三次的区别是什么 | 派生上下文保留主实例来共享权重，分别绑核，各用独立输入 DMA-BUF 和可写输出缓冲。逐核负载和检测一致性有实测，节省了多少内存待测。 [上下文](../src/inference/rknn_detector.cpp) · [H1 三核](../../outputs/edgevision-m3-h1/4/pool-3.log) |
| 三核结果偶尔不同，怎样判断是不是 NPU 核的问题 | 固定预制 RGB 后，各核串行和并行都给出相同框。恢复 RGA 后 RGB 哈希先变，继续对照分配方式能定位到共享输入路径。 [预载探针](../../outputs/edgevision-m3-part-a/4/diag-dup-dma-preload.log) · [H1 RGB](../../outputs/edgevision-m3-h1/4/raw-rgb-h1.log) |
| 少一帧会让后续结果一直等吗 | 以帧 ID 窗口推进，迟到或重复结果拒收，关停时越过最后的缺口排出已到结果。用并发单测验证阻塞提交者能被唤醒。 [保序测试](../tests/test_reorder.cpp) · [关停测试](../tests/test_npu_pool.cpp) |
| MPP 为什么报 1080 可见行和 1088 存储行 | 硬件给出独立对齐后的 stride。RGA 用可见矩形及存储步长，OSD 把 UV 设在 `hor_stride × ver_stride` 并裁到可见区域。MPP 池块容量按 info change 给出的真实值配置。 [板端布局](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [OSD 边界测试](../tests/test_osd.cpp) |
| OSD 为什么要再用一块 DMA-BUF | MPP 的 DPB 可能还用原解码表面预测 P 帧。用 RGA3 复制到独立 NV12，CPU 同步后在副本 Y/UV 上画，编码器导入副本 fd。 [帧消费实现](../src/pipeline/stream_main.cpp) |
| 关 B 帧和缩短 GOP 有何取舍 | 少等未来帧和显示重排，接入时更快等到 IDR，代价是更频繁的帧内编码。Part B 抽样每隔 `15` 帧见到带 SPS/PPS 的 IDR，`has_b_frames=0`。 [码流抽样](../../outputs/edgevision-m3-part-b/4/bitstream.log) |
| RTSP 连上了，为什么还要等 IDR | SPS/PPS 提供解码参数，IDR 提供随机接入点。1N 重连等关键帧，4 拉流端还核对参数集再交给 MPP。 [1N 重连](../../outputs/edgevision-m3-part-b/1n/reconnect-encoder.log) · [本机接收重连](../../outputs/edgevision-m3-part-c/local-rtsp-reconnect.log) |
| 软硬编都接近 15 FPS，如何证明 MPP 降成本 | 同源各 `900` 帧，软件路径加上供帧 CPU 为 `144.219%`，MPP 为 `14.804%`。编码阶段均值 `34.012` 对 `20.332 ms`，附带两组码率和计时口径。 [x264](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [MPP](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log) |
| `stream_fds` 多了三个，怎么判断是否泄漏 | 用 `strace` 追踪 SDK 设备的打开和关闭，核对静态析构关闭与 `/dev/rga` 的 C 兼容函数。长测 FD 恒 `80`，退出后进程已回收。 [SDK 探针](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) · [资源汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |
| TCP 为什么仍会看到损坏帧，如何证明最终读端健康 | 服务端可在发送前因慢读丢包。按会话 ID 判断告警属于探测还是录制，再用 NUT 全帧 `-xerror` 和 PTS 序列核对最终录制。 [会话日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log) · [离线解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log) |
| `exit=0` 或 TSan 通过可以证明什么 | CTest 要先验实际执行数。1N 全量 TSan 曾在 OSD fence 编译失败，验收通过的是 `queue/reorder/npu_pool` 并发集。4 的全量通过另有日志。 [空发现](../../outputs/edgevision-m3-part-c/4/release-ctest-initial.log) · [1N 并发](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-ctest.log) · [4 全量](../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log) |
| 113.5/182.5 ms 能回答什么 | 它是 4 上从收到 RTSP 包到本地发布的板内 P50/P99。逐秒队列和分段分位数可判断积压和尾延迟，跨板与播放延迟需另测。 [总计与逐秒趋势](../../outputs/edgevision-m3-part-c/soak-summary.log) |

### 6.3 四个递进练习

**[NOTE]**
按纸面复算、读代码、对照日志、复核验收的顺序练习。使用现有证据即可完成。

1. **复算 NV12 地址。** 从 4 的日志取 visible、stride、`buffer_bytes` 和 `max_buffers`。写出 UV 起点与误用可见行数时的偏移，再到 OSD 单测找对应的边界断言。交付一张表，分别写像素平面最低容量和 MPP 池单块容量。 [实测布局](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [OSD 单测](../tests/test_osd.cpp)
2. **手工推演保序和退场。** 用测试中的 `12、11、10` 记录每次 push 后的 `next`、可读队列和跳过计数，再走缺口与 `close()` 用例。从 NPU 池测试指出哪个调用唤醒被阻塞的提交者，并标注日志中预期的合成错误。 [保序单测](../tests/test_reorder.cpp) · [关停单测](../tests/test_npu_pool.cpp) · [实际 CTest](../../outputs/edgevision-m3-part-a/4/asan-ctest.log)
3. **重建 H1 的对照矩阵。** 从四份 RGB 探针抄出三路 `bad_input` 和 `wrong`，找出条带与屏障仍失败的分配方式。再对照 Part A 的间歇失败、旧版复跑与 H1 启动总结，写出可以归因到哪一层、哪种回写细节仍待证。 [H1 旧路径](../../outputs/edgevision-m3-h1/4/raw-rgb-cached.log) · [旧分配加条带](../../outputs/edgevision-m3-h1/4/raw-rgb-cached-strips.log) · [uncached 加整块](../../outputs/edgevision-m3-h1/4/raw-rgb-uncached-full.log) · [最终 H1](../../outputs/edgevision-m3-h1/4/raw-rgb-h1.log) · [旧版复跑](../../outputs/edgevision-m3-h1/4/control-summary.log) · [H1 启动](../../outputs/edgevision-m3-h1/4/startup-summary.log)
4. **复做一次长测证据审计。** 按会话 ID 数 MediaMTX 告警，从 Windows 进度确认录制退出和帧数，再从逐帧解码与汇总复核 PTS 和关键帧间距。最后把 4 的稳定期 FD、退出前快照和 SDK `close` 排成时间线，给出可以签字的验收结论及两个仍需另测的边界。 [会话日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log) · [Windows 录制](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-pull.log) · [逐帧解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log) · [汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) · [FD 探针](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log)

## 7. 教学网站用素材索引

**[SPEC]**
页面可取用流程图、故障时间线、对照表和练习。图表标注板卡、试验轮次、样本边界与单位。

| 页面主题 | 本文位置 | 工程证据 |
| --- | --- | --- |
| 双板实时管线与验收边界 | 第 1 节、第 5.7 节 | [4 直连路由](../../outputs/edgevision-m3-part-b/4/soak-eth0-route.log) · [Part C 长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |
| 共享权重、RGB 输入一致性与保序 | 第 3.1–3.5 节 | [A 启动](../../outputs/edgevision-m3-part-a/4/startup-repeat.log) · [H1 RGB 对照](../../outputs/edgevision-m3-h1/4/raw-rgb-cached-strips.log) · [H1 启动](../../outputs/edgevision-m3-h1/4/startup-summary.log) · [吞吐交替对照](../../outputs/edgevision-m3-h1/4/performance-ab.log) |
| 1N 相机、低延迟 H.264 与软硬编成本 | 第 4.1–4.4 节 | [MPP 900 帧](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log) · [x264 统计](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [GOP 解析](../../outputs/edgevision-m3-part-b/4/bitstream.log) · [直连长测](../../outputs/edgevision-m3-part-b/4/soak-reader-progress.log) |
| 解码对齐、DPB 与 FD 生命周期 | 第 5.2–5.4 节 | [解码步长](../../outputs/edgevision-m3-part-c/4/final-short-int-app.log) · [OSD 单测](../tests/test_osd.cpp) · [SDK FD 追踪](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) |
| Wi-Fi 慢读排障与延迟图 | 第 5.5–5.7 节 | [早期拉流错误](../../outputs/edgevision-m3-part-c/pc/soak-pull.log) · [最终会话](../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log) · [逐秒分段](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log) |
| 构建门槛、面试和练习 | 第 2 节、第 6 节 | [CTest 空发现](../../outputs/edgevision-m3-part-c/4/release-ctest-initial.log) · [1N TSan 诊断](../../outputs/edgevision-m3-part-c/1n/tsan-build.log) · [4 TSan 复验](../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log) |

**[NOTE]**
原始图像包含实拍人员和工位。公开教学页面可用流程图、匿名化数值和示意图，也可采用获准且遮蔽人物、屏幕及工位识别信息的裁图。`outputs/` 链接供本地审计，公开摘录时去除身份信息和本机路径。 [原始抓帧与目视审核](reviews/M3_PART_C_REVIEW.md)

## 8. 修订记录

**[SPEC]**
1.0.0 汇入 Part A、H1、Part B 和 Part C 的实测与失败对照，补齐面试讲解、递进练习和教学网站素材索引。
