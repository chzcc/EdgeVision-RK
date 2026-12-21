# EdgeVision-RK 性能基准与压测记录表

> 本文件用于持续记录每个里程碑的真实量化数据。所有数据最终可直接提炼进秋招简历与面试答辩。

---

## 1. 测试环境信息

* **主分析板**：鲁班猫 4（RK3588S，Linux 可见内存 7.7 GiB，Debian 11，内核 `5.10.160 #16`）
* **前端采集板**：鲁班猫 1N（RK3566，Debian 12，内核 `6.1.99-rk356x #9`）
* **摄像头**：野火 IMX415（MIPI-CSI2）
* **M2 测试模型**：官方分头结构 YOLOv8n FP16 / INT8 PTQ，输入 `640×640`，`CORE_0`
* **M2 运行环境**：2026-12-02，Release 构建，RKNN Runtime `1.5.0`、NPU 驱动 `0.9.8`、im2d `1.9.2_[1]`、OpenCV `4.5.1`

---

## 2. 预处理性能对比（M2 填写）

下表为首轮验收基线。共享 RKNN 输入缓冲和灰边复用的复测数据见第 3.1 节。

复用同一张鲁班猫 1N IMX415 实拍 NV12 帧，输入 `1920×1080`，输出 `640×640` RGB888。每条路径独立预热 5 次，再连续处理 500 次。各路径的 CPU 占用为该进程 CPU 时间除以实际经过时间，100% 对应一个逻辑核。文件读取与保存 JPG 在计时区间外。

| 方案 | 平均单帧耗时 (ms) | CPU 占用率 (%) | 备注 |
| :--- | :---: | :---: | :--- |
| OpenCV CPU (`cvtColorTwoPlane + resize`) | 12.270 | 99.913 | 单线程，包含全量程 NV12 到 OpenCV 所需范围的 LUT 转换与灰边填充 |
| RK3588S RGA 硬件加速（虚拟地址） | 3.700 | 36.867 | 同步缩放和 CSC，包含灰边填充，取 FP16 同轮数据 |
| RK3588S RGA（DMA-BUF 输入） | 2.794 | 24.571 | 使用 `system-uncached-dma32` heap，文件一次读入 DMA-BUF，循环中直接使用 fd。RGB 输出仍为虚拟地址 |

OpenCV 到 RGA 虚拟地址的平均耗时缩短到原来的 30.2%，CPU 占用下降 63.046 个百分点。FP16 的两种 RGA 输入路径生成的带框 JPG 逐字节相同。 [虚拟地址日志](../../outputs/edgevision-m2/fp16.log) · [DMA-BUF 日志](../../outputs/edgevision-m2/dma-fp16.log)

---

## 3. 模型量化与多核 NPU 推理性能对比（M2–M3 填写）

以下是 M2 首轮 500 次验收基线。评审复测使用同一 NV12 帧和模型，数据见第 3.1 节。

`infer_ms` 包含提交输入、运行 NPU 和取回输出。`postprocess_ms` 包含候选筛选、DFL 解码、坐标还原和 NMS。吞吐和 CPU 占用以 RGA、RKNN 和后处理的串行循环计量。两份模型使用相同的输入路径、预热次数和循环次数。

| 模型精度 | NPU 核数配置 | 单帧推理耗时 (ms) | 吞吐量 (FPS) | 解码和 NMS (ms) | 流水线 CPU (%) | 精度/效果观察 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| FP16 | 单核 (`CORE_0`) | 136.097 | 7.004 | 1.459 | 56.009 | 8 框，含两人、两台显示器和靠右的椅子 |
| INT8 (PTQ) | 单核 (`CORE_0`) | 33.738 | 20.403 | 9.488 | 49.821 | 20 张 COCO 校准图，7 框，保留两人、两台显示器和靠右的椅子 |

在 `conf_threshold=0.25` 下，两个人框和两台显示器框在两份图上均与目标对应，跨模型 IoU 为 0.9715–0.9924。两张图均未见整体偏移或画面畸变。两模型对右下角被遮挡椅子的框只覆盖局部。INT8 少了 FP16 的盆栽框（0.258），办公桌框明显收窄（IoU 0.4739），笔记本置信度从 0.323 降到 0.251。效果观察对应本次单张实拍帧。 [FP16 验图](../../outputs/edgevision-m2/fp16.jpg) · [INT8 验图](../../outputs/edgevision-m2/i8.jpg) · [INT8 日志](../../outputs/edgevision-m2/i8.log)

INT8 推理段提速 4.03 倍，串行吞吐提升到 2.91 倍。INT8 后处理在本帧耗时 9.488 ms，FP16 为 1.459 ms。

### 3.1 M2 评审复测

先在鲁班猫 4 上给初版解码加计数，再用 `perf record -e cycles:u -F 499 -g` 采样 200 次 INT8 推理。`score_sum` 对 INT8 仅淘汰 388/8,400 个网格。`perf` 记录 1,969 个样本，`YoloPostProcess::run` 占用户态周期采样的 46.85%。函数内的热点在 NCHW 跨通道加载和比较，DFL 只接收 41 个候选。 [计数日志](../../outputs/edgevision-m2-review/baseline-profile.log) · [perf 报告](../../outputs/edgevision-m2-review/baseline-perf-report.txt) · [指令采样](../../outputs/edgevision-m2-review/baseline-perf-annotate.txt)

| 模型 | 总网格 | 通过 `score_sum` | 通过置信阈值 | 有效框（NMS 前） | NMS 后 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| FP16 | 8,400 | 125 | 43 | 43 | 8 |
| INT8 | 8,400 | 8,012 | 41 | 41 | 7 |

INT8 NCHW 分类读取改为连续扫描每个通道。每个网格以一个 16 位整数保存最高分及其类别排序，编译器生成 16 字节向量循环。同分优先保留较低类别 ID，整数门槛通过后才反量化。上表各阶段的计数在修正前后相同。

四组正式复测均使用相同的 1N 实拍帧、Release 构建、`CORE_0` 和 DMA-BUF NV12 源，预热 5 次后各跑 200 次。`input` 计量逐帧 `rknn_inputs_set`，共享输入在初始化时绑定。`run` 是 `rknn_run` 的墙钟时间，`output` 是 `rknn_outputs_get` 的墙钟时间。`SDK run` 单独取自 `RKNN_QUERY_PERF_RUN`，在取回输出后查询，四组均得到 200/200 个样本。

| 模型与输入 | input (ms) | run (ms) | output (ms) | SDK run (ms) | 推理合计 (ms) | 后处理 (ms) | 串行 FPS | 进程 CPU (%) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| INT8，共享 DMA-BUF | 0.000 | 25.884 | 2.903 | 25.880 | 28.787 | 2.100 | 30.261 | 32.054 |
| INT8，复制对照 | 1.036 | 28.400 | 3.263 | 28.397 | 32.700 | 2.248 | 26.086 | 38.242 |
| FP16，共享 DMA-BUF | 0.000 | 128.122 | 20.814 | 128.116 | 148.936 | 1.658 | 6.544 | 57.170 |
| FP16，复制对照 | 55.653 | 68.747 | 19.107 | 68.742 | 143.508 | 1.495 | 6.761 | 57.849 |

INT8 后处理的正式均值达到 3 ms 目标。FP16 在共享输入下省去逐帧提交，但本轮 `run` 较长，串行吞吐分别为共享输入 6.544 FPS 和复制输入 6.761 FPS。两种输入路径对每个模型生成逐字节相同的 JPG。 [INT8 共享日志](../../outputs/edgevision-m2-review/review-i8-dma.log) · [FP16 共享日志](../../outputs/edgevision-m2-review/review-fp16-dma.log) · [FP16 复制日志](../../outputs/edgevision-m2-review/review-fp16-copy.log)

INT8 同轮 OpenCV 为 11.886 ms、99.941% CPU，RGA 直写 RKNN 共享缓冲为 1.990 ms、8.584% CPU。四组均记录 `padding_fills=1`。同一共享缓冲交替写入实拍帧、灰帧、实拍帧，检出数为 7、0、7，灰边仍只填一次。改变内容区尺寸和灰边值各触发一次重新填充，灰边字节与预期一致。 [缓冲复用验证](../../outputs/edgevision-m2-review/reuse.log)

### 3.2 M3 Part A 鲁班猫 4 离线吞吐

2026-12-02 在鲁班猫 4 以 Release 构建实测。两组使用同一张 1920×1080 IMX415 NV12 实拍帧和 `yolov8n_i8.rknn`，NV12 载入 `system-uncached-dma32` 后，由 RGA3 直接写入各 worker 的 RKNN 输入 DMA-BUF。三核池在启动前逐个初始化三个输入缓冲。单核串行预热 5 帧，三核池预热 15 帧，随后各计时 500 帧。吞吐以成功完成的帧数除以流水线墙钟时间，进程 CPU 占用以全部线程的 CPU 时间计量，100% 对应一个逻辑核。NPU 负载在计时区间每秒读取一次 `/sys/kernel/debug/rknpu/load`，取各核心样本均值。

| 配置 | 完成帧数 | 总吞吐 (FPS) | 进程 CPU (%) | Core 0 / 1 / 2 平均负载 (%) | 负载样本数 |
| :--- | ---: | ---: | ---: | :--- | ---: |
| `--pool 1`，CORE_0 串行 | 500 | 30.404 | 32.623 | 56.188 / 0.000 / 0.000 | 16 |
| `--pool 3`，CORE_0/1/2 并发，正式第 1 轮 | 500 | 119.087 | 94.453 | 52.000 / 53.750 / 53.000 | 4 |

正式第 1 轮加速比 **3.917×**，同时达到 2.2× 和 65 FPS 门槛。三核分别处理 167、167、166 帧，跳帧数为 0。三核另外两轮为 119.080 和 120.436 FPS，均完成 500 帧且跳帧数为 0。四张输出 JPG 逐字节相同，均含 7 个检测框，SHA-256 为 `28c571b224109b8dff7571d61cd905b5c3fcd87ea56312ad6e3bc0db37b13d75`。 [单核日志](../../outputs/edgevision-m3-part-a/4/pool-1.log) · [三核日志](../../outputs/edgevision-m3-part-a/4/pool-3.log) · [三轮记录](../../outputs/edgevision-m3-part-a/4/pool-3-repeat.log) · [JPG 校验](../../outputs/edgevision-m3-part-a/4/jpg-consistency.log)

修复前额外做了 10 次独立进程的三核短跑，每次计时 100 帧。7 次完成且 JPG 与单核一致，3 次在预热阶段因帧 ID 1 或 2 的检测结果不一致而退出。 [启动复测](../../outputs/edgevision-m3-part-a/4/startup-repeat.log)

DoD 2 在两板均以 `-Werror` 通过 ASan/LSan CTest 5/5，编译警告、ASan 和 LSan 报错均为 0。鲁班猫 4 的 Release CTest 通过 5/5，`test_reorder` 与 `test_npu_pool` 在默认 ASLR 下通过 TSan 2/2，数据竞争报告为 0。 [双板环境与测试记录](ENV_REPORT.md#m3-part-a-双板实测2026-12-02)

```bash
set -e
cmake -S . -B build-release -DCMAKE_BUILD_TYPE=Release -DEV_BUILD_RK3588=ON -DCMAKE_CXX_FLAGS=-Werror
cmake --build build-release --parallel
for pool in 1 3; do
  sudo -n ./build-release/ev_infer_demo --model models/yolov8n_i8.rknn \
    --input models/.cache/m2_sample.nv12 --pool "$pool" --loops 500 \
    --save "m3-pool-$pool.jpg" > "m3-pool-$pool.log" 2>&1
done
cmp m3-pool-1.jpg m3-pool-3.jpg
```

#### H1 修复后的验收（2026-12-02）

每个 RKNN 上下文使用独立的 `system-uncached-dma32` 输入 DMA-BUF，可回退到 `system-uncached`。RGA 直接写入通过 `rknn_create_mem_from_fd` 导入的缓冲。1920×1080 输入的灰边只写上下各 140 行，共 537,600 字节，提交 RGA 前执行内存屏障。全程沿用两颗 RGA3 核的并发调度。 [分配与原始 RGB 对照](ENV_REPORT.md)

同一 Release 二进制通过 **50/50 次独立三核启动，0 失败**。每次使用同一个逐帧参考严格比较 15 帧预热和 100 帧计时的检测类别、置信度和坐标。每轮计时阶段 100 帧全部完成、跳帧为 0、三个 NPU 核均参与，50 张 JPG 均与单核逐字节一致。 [50 次启动日志](../../outputs/edgevision-m3-h1/4/startup-summary.log) · [Release 二进制 SHA-256](../../outputs/edgevision-m3-h1/4/release-sha256.log)

| 修复后正式 500 帧 | FPS | 进程 CPU (%) | Core 0 / 1 / 2 平均负载 (%) | 负载样本 |
| :--- | ---: | ---: | :--- | ---: |
| 单核 | 30.515 | 32.305 | 56.625 / 0.000 / 0.000 | 16 |
| 三核 | 116.366 | 89.957 | 55.250 / 55.250 / 55.750 | 4 |

正式首轮加速 **3.813×**，两组 JPG 逐字节一致。三核分别完成 169、164、167 帧，跳帧为 0。首轮三核低于此前 119.080–120.436 FPS。随后在同板交替各跑三轮 500 帧，旧版为 115.435、115.553、118.918 FPS，H1 为 121.679、119.475、120.245 FPS。中位数从 115.553 到 120.245 FPS（+4.1%），本次交替复测未观察到吞吐回退。六轮检测校验与 JPG 比对均通过。 [单核日志](../../outputs/edgevision-m3-h1/4/pool-1.log) · [三核日志](../../outputs/edgevision-m3-h1/4/pool-3.log) · [交替性能对照](../../outputs/edgevision-m3-h1/4/performance-ab.log) · [JPG 校验](../../outputs/edgevision-m3-h1/4/jpg-consistency.log)

鲁班猫 4 的 `-Werror` 构建 0 警告，ASan/LSan CTest **5/5**，TSan **2/2**，消毒器报错为 0。硬件池完成 10 轮重复启停，FD 数保持 6，逐轮验证输入 FD 和 DMA-BUF 映射释放。 [ASan/LSan](../../outputs/edgevision-m3-h1/4/asan-ctest.log) · [TSan](../../outputs/edgevision-m3-h1/4/tsan-ctest.log) · [硬件资源释放](../../outputs/edgevision-m3-h1/4/lifetime-asan.log)

---

## 4. 编解码与多路并发端到端性能（M3–M4 填写）

| 场景 | 输入路数与分辨率 | 总吞吐 FPS | 端到端延迟 P50 / P99 (ms) | CPU 总占用 (%) | NPU 负载 (%) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 单路 IMX415（软编码对照） | 1 × 1080P | 15.015 | — | 144.219 | — |
| 单路 IMX415（MPP DMA-BUF 硬编码） | 1 × 1080P | 14.941 | — | 14.804 | — |
| 多路网关（IMX415 + 1N RTSP） | 1 × IMX415 + ___ × 1080P | - | - | - | - |

### 4.1 M3 Part B 单路推流实测（2026-12-02）

两组均在鲁班猫 1N 使用同一 IMX415 摄像头，以 1920×1080 NV12、目标 15 FPS 和 5 Mbps 连续编码各 900 帧，通过 TCP 发布到同一 MediaMTX。CPU 以单逻辑核满载为 100%。FFmpeg CLI 无法直接打开该 V4L2 multiplanar 节点，软件组用同一 `V4l2Camera` 将原始 NV12 经管道交给 FFmpeg，CPU 包括 FFmpeg 的 135.021% 和采集进程的 9.199%，合计按未舍入数据计算。软件参数为 `libx264 -preset ultrafast -tune zerolatency -g 15 -bf 0`，启用 5 Mbps CBR。 [设备探测](../../outputs/edgevision-m3-part-b/1n/software-v4l2-probe.log) · [软件组统计](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [硬件组统计](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

| 编码路径 | 完成帧数 | 总用时 (s) | FPS | 实际 H.264 码率 (Mbps) | 平均编码耗时 (ms) | 总 CPU (%) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| FFmpeg libx264 + NV12 采集进程 | 900 | 59.942 | 15.015 | 5.031 | 34.012 | 144.219 |
| MPP DMA-BUF + ev_ipc | 900 | 60.238 | 14.941 | 4.804 | 20.332 | 14.804 |

MPP 组的进程 CPU 占用比软件组低约 89.7%，900 帧均由 DMA-BUF 导入并发布，队列和发布丢帧均为 0。MPP 平均编码耗时从导入输入计至取出码流包，x264 采用 FFmpeg `-benchmark_all` 的每帧送入至取出首包耗时。两项均为编码阶段测量。 [x264 记录](../../outputs/edgevision-m3-part-b/1n/software-x264.log) · [硬编记录](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

DoD 4 长测中，鲁班猫 4 经 `eth0` 连续解码 **1,804 秒**，输出 **27,045 帧、15.01 FPS**，解码错误、重复和丢弃帧均为 0。1N 发布端完成 28,200 帧，平均 14.998 FPS、CPU 14.929%，队列和发布丢帧均为 0。首分钟后发布端 FD 恒为 22，RSS 为 28,656–28,920 KiB。MediaMTX 的 FD 为 9–11，RSS 为 41,440–44,652 KiB。Windows FFplay 实测可通过局域网地址打开视频流。 [读端结果](../../outputs/edgevision-m3-part-b/4/soak-reader-status.log) · [发布端结果](../../outputs/edgevision-m3-part-b/1n/soak-encoder.log) · [资源采样](../../outputs/edgevision-m3-part-b/1n/soak-resources.csv) · [抓帧 JPG](../../outputs/edgevision-m3-part-b/4/eth0-cam.jpg) · [局域网 FFplay](../../outputs/edgevision-m3-part-b/pc/windows-ffplay-evidence.log)

### 4.2 M3 Part C 单路实时分析

测试拓扑为 1N 输出 IMX415 1920×1080、15 FPS、目标 5 Mbps，经 `eth0` 送到鲁班猫 4 三核 INT8 流水线，Windows 从 `rtsp://192.168.1.135:8554/ev` 拉流。板内延迟从 `av_read_frame` 返回 H.264 访问单元计至输出 `av_write_frame` 成功，使用鲁班猫 4 的单调时钟。P50/P99 采用 0.5 ms 分桶。编码前会丢弃已等待超过 450 ms 的帧，并独立记录该项丢帧。

2026-12-03，1N 连续发布 **1,891.647 s**、28,371 帧（14.998 FPS），采集队列及发布丢帧均为 0。4 连续运行 **1,890.29 s**，输入 28,315 帧（14.9792 FPS），发布 28,313 帧（14.9781 FPS），发布帧均已画框。拉流源累计丢弃 11 包，编码前丢弃 1 帧过期帧，解码、推理、保序和发布丢弃计数均为 0。1,884 个窗口记录逐秒吞吐、丢帧、队列和分段 P50/P99，输入与保序队列观察到的峰值分别为 1 和 7，退出时均为 0。 [1N 原始日志](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-app.log) · [4 原始日志](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [长测汇总](../../outputs/edgevision-m3-part-c/soak-summary.log)

| 4 上的阶段 | P50 (ms) | P99 (ms) |
| :--- | ---: | ---: |
| MPP 解码 | 66.5 | 129 |
| RGA 预处理 | 2.5 | 3 |
| RKNN NPU | 26 | 31.5 |
| RKNN 输入/输出接口 | 4 | 4.5 |
| 后处理 | 2.5 | 3 |
| OSD 前 NV12 RGA 复制 | 2 | 2.5 |
| NV12 OSD | 0.5 | 1 |
| MPP 编码 | 10.5 | 64 |
| RTSP 发布 | 0.5 | 3 |
| 板内总耗时 | 113.5 | 182.5 |

板内耗时最大值 247.025 ms。第 2 分钟和最后一分钟的各窗口 P50 均值分别为 82.333 和 90.500 ms，各窗口 P99 均值分别为 136.983 和 149.692 ms，过程中没有持续积压。采集时间戳与 `frame_id` 的跨板 SEI 未启用，本次只给出板内耗时。 [4 原始分段数据](../../outputs/edgevision-m3-part-c/4/soak-board-pc-app.log) · [趋势汇总](../../outputs/edgevision-m3-part-c/soak-summary.log)

两板按秒采样。从第 60 秒起，1N `ev_ipc` RSS 为 28,340–28,604 KiB、FD 恒为 22，4 `edge_vision` RSS 为 106,956–107,184 KiB、FD 恒为 80。期间 `ev_ipc`/`edge_vision` CPU 分别为 15.434%/36.300%，两板 MediaMTX CPU 分别为 6.706%/5.597%（单逻辑核为 100%），板级总 CPU 占用分别为 15.603%/6.867%（各板全核为 100%）。4 的 NPU Core0/1/2 平均占用为 9.554%/9.623%/9.843%。 [1N 资源](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-resources.csv) · [4 资源与每核 NPU 负载](../../outputs/edgevision-m3-part-c/4/soak-board-pc-resources.csv) · [汇总](../../outputs/edgevision-m3-part-c/soak-summary.log)

Windows 单一 RTSP/TCP 录制会话接收 27,066 帧，输出时间 30:05.078433、实耗 1,809.500 s、15.00 FPS，录制和全帧 `-xerror` 解码均退出 0。解码 PTS 严格递增，最大间隔 137.444 ms，相邻关键帧均相隔 15 帧。1080p H.264 画面上的检测框与标签在始、中、末段均清晰，未见错行或色度错位。4 的 MediaMTX 三次读端队列溢出均发生于录制前的 `ffprobe` 会话，录制会话没有溢出告警。 [Windows 拉流](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-pull.log) · [Windows 全帧解码](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-decode.log) · [4 MediaMTX 会话](../../outputs/edgevision-m3-part-c/4/soak-board-pc-mediamtx.log) · [开始帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-start.png) · [中段帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-mid.png) · [末段帧](../../outputs/edgevision-m3-part-c/pc/soak-board-pc-end.png)

---

### 4.3 M4 Part A 双板构建与 Sanitizer 复测（2026-12-03）

两板均使用 `-Wall -Wextra -Werror`，六组 CMake 配置、编译与 CTest 均退出 0，编译警告均为 0。三种模式均运行完整 CTest 套件。 [4 构建记录](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 构建记录](../../outputs/edgevision-m4-part-a/1n/reverification/session.log)

| 板卡 | Release | ASan/LSan | TSan |
| --- | --- | --- | --- |
| 鲁班猫 4 | [10/10](../../outputs/edgevision-m4-part-a/4/reverification/release-ctest.log) | [10/10](../../outputs/edgevision-m4-part-a/4/reverification/asan-ctest.log) | [10/10](../../outputs/edgevision-m4-part-a/4/reverification/tsan-ctest.log) |
| 鲁班猫 1N | [10/10](../../outputs/edgevision-m4-part-a/1n/reverification/release-ctest.log) | [10/10](../../outputs/edgevision-m4-part-a/1n/reverification/asan-ctest.log) | [10/10](../../outputs/edgevision-m4-part-a/1n/reverification/tsan-ctest.log) |

复测未报告 sanitizer 错误，六组 MQTT 单测的 FD 均为 `5 → 5`。4 的单路与四路 CLI 回环退出冒烟测试均返回 0，应用 FD 均为 `3 → 3`。 [4 单测与 CLI 输出](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 单测输出](../../outputs/edgevision-m4-part-a/1n/reverification/session.log)

### 4.4 M4 Part B 四路并发与 MQTT 实测（2026-12-03）

1N 的 IMX415 经 MPP 硬编发布 `/cam`。从该流顺序录制的 `sim1`、`sim2`、`sim3` 时长分别为 12.000、12.066、12.001 s，均为 H.264 1920×1080、15/1 FPS、GOP 15、无 B 帧。模拟流使用 `-stream_loop -1 -re -c:v copy`。 [录制命令与 GOP 检查](../../outputs/edgevision-m4-part-b/1n/feed-preflight/supervisor.log) · [sim1 SHA-256](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip1-sha256.log) · [sim2 SHA-256](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip2-sha256.log) · [sim3 SHA-256](../../outputs/edgevision-m4-part-b/1n/feed-preflight/clip3-sha256.log)

| 故障注入 | 观察结果 |
| --- | --- |
| 仅停 `sim2` 12.024 s | ch2 有 14 个逐秒窗口发布数为 0。期间 ch0/ch1/ch3 平均输出 14.9410/15.0120/15.0118 FPS，均持续发布。ch2 自动恢复，首个恢复窗口输入 15 帧、发布 7 帧，随后恢复正常吞吐。 |
| 仅停 MQTT broker 18.229 s | 18 个完整逐秒窗口中，ch0–ch3 平均输出 14.9631/15.0185/15.0184/15.0185 FPS，四路均持续发布。`mqtt_connected` 从 1 变为 0 再回到 1，`mqtt_reconnects` 从 0 增至 1，`mqtt_drops` 保持 0。Broker 重启后向原订阅进程发送 134 条消息。 |

[故障窗口汇总](../../outputs/edgevision-m4-part-b/fault-isolation/summary.json) · [4 逐秒日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/edge_vision.log) · [1N 注入日志](../../outputs/edgevision-m4-part-b/fault-isolation/1n/supervisor.log) · [Broker 日志](../../outputs/edgevision-m4-part-b/fault-isolation/4/mosquitto.log) · [订阅原始 JSON](../../outputs/edgevision-m4-part-b/fault-isolation/4/mqtt-json.log)

长测在四路均可发布后连续运行 1,260.000 s。4 的总计为输入 75,641 帧、发布 75,623 帧，整体输出 59.9547 FPS。从第 60 s 起，每路均有 1,197 个逐秒吞吐窗口，没有零发布窗口。逐秒板内延迟 P99 的首末 60 个窗口中位数分别为 ch0 149.25→165.0、ch1 122.5→61.0、ch2 109.75→104.5、ch3 116.75→133.5 ms。 [时长及退出](../../outputs/edgevision-m4-part-b/4/soak/supervisor.log) · [逐秒吞吐及各阶段 P50/P99](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log) · [长测统计](../../outputs/edgevision-m4-part-b/summary.json)

| 通道 | 输入帧 | 发布帧 | 输入 / 输出 FPS | Source / 背压 / Decode / Stale / Publish 丢帧 | 保序跳帧 | 板内延迟 P50 / P99（ms） |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ch0 | 18,912 | 18,906 | 14.9936 / 14.9889 | 4 / 4 / 0 / 1 / 0 | 0 | 94.5 / 167.5 |
| ch1 | 18,905 | 18,905 | 14.9881 / 14.9881 | 10 / 0 / 0 / 0 / 0 | 0 | 93.5 / 148.5 |
| ch2 | 18,912 | 18,908 | 14.9936 / 14.9905 | 4 / 3 / 0 / 1 / 0 | 0 | 97.5 / 146.5 |
| ch3 | 18,912 | 18,904 | 14.9936 / 14.9873 | 2 / 6 / 0 / 1 / 0 | 0 | 102.5 / 150.5 |

第 60 s 起两板各保留 1,200 个资源样本。整板 CPU 平均占用为 1N 23.381%、4 14.192%。4 的 NPU Core0/Core1/Core2 平均负载为 30.0133%/30.3392%/30.3542%。`ev_ipc` 的 RSS 为 28,636→28,900 KiB、FD 恒为 22。`edge_vision` 的 RSS 为 122,732→123,780 KiB、FD 恒为 177。 [1N 逐秒资源](../../outputs/edgevision-m4-part-b/1n/feed/resources.csv) · [4 逐秒资源](../../outputs/edgevision-m4-part-b/4/soak/resources.csv) · [资源统计](../../outputs/edgevision-m4-part-b/summary.json)

`mosquitto_sub` 共捕获 3,997 行，3,997 行全部通过 `ev.alert.v1` JSON、必填字段、通道和轨迹生命周期检查，校验脚本返回 0。ch0–ch3 的 `track_new` 分别为 46/113/225/3，`track_active` 为 1,158/609/720/750，`track_lost` 为 41/110/222/0。长测 `mqtt_drops=0`、`mqtt_reconnects=0`。 [JSON 原始记录](../../outputs/edgevision-m4-part-b/4/soak/mqtt-json.log) · [JSON 校验结果](../../outputs/edgevision-m4-part-b/4/soak/mqtt-validation.json) · [Gateway 统计](../../outputs/edgevision-m4-part-b/4/soak/edge_vision.log)

Windows 对 `/ev0` 至 `/ev3` 的 RTSP/TCP 探测和 PNG 抓帧均返回 0。四路为 H.264 1920×1080，`has_b_frames=0`。抓图可见各路 `CH<id>` 与带 `#<track_id>` 的绿色跟踪框，目视未见 stride 错位或色度异常。`/ev0` 的 180 s RTSP/TCP 持续拉流返回 0。 [抓帧与探测索引](../../outputs/edgevision-m4-part-b/pc/visual-verification.md) · [持续拉流日志](../../outputs/edgevision-m4-part-b/pc/soak-ev0-sustained.log)

---

### 4.5 M5 Part A 系统级调优与受控对照（2026-12-03）

`edge_vision` 默认沿用常规调度。显式使用 `--pin-a76` 时，推理和通道输出线程请求 CPU4–7，RTSP 接收和 MQTT 线程请求 CPU0–3。`--rt-prio` 接受 1–99，仅对推理和通道输出线程请求 `SCHED_FIFO`。两板以 UID 1000 运行的单测均记录 `EPERM`，并用 `pthread_getschedparam` 核验回退后的 `SCHED_OTHER` 与优先级 0。 [4 回退证据](../../outputs/edgevision-m5-part-a/4/gates/release-fallback.log) · [1N 回退证据](../../outputs/edgevision-m5-part-a/1n/gates/release-fallback.log)

| 板卡 | 构建 | CMake / Build / CTest 退出码 | 编译告警 | 通过 | CTest 时间（s） | 原始日志 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 4 | Release | 0 / 0 / 0 | 0 | 11/11 | 2.86 | [配置](../../outputs/edgevision-m5-part-a/4/gates/release-configure.log) · [构建](../../outputs/edgevision-m5-part-a/4/gates/release-build.log) · [CTest](../../outputs/edgevision-m5-part-a/4/gates/release-ctest.log) |
| 4 | ASan/LSan | 0 / 0 / 0 | 0 | 11/11 | 56.19 | [配置](../../outputs/edgevision-m5-part-a/4/gates/asan-configure.log) · [构建](../../outputs/edgevision-m5-part-a/4/gates/asan-build.log) · [CTest](../../outputs/edgevision-m5-part-a/4/gates/asan-ctest.log) |
| 4 | Full TSan | 0 / 0 / 0 | 0 | 11/11 | 5.05 | [配置](../../outputs/edgevision-m5-part-a/4/gates/tsan-configure.log) · [构建](../../outputs/edgevision-m5-part-a/4/gates/tsan-build.log) · [CTest](../../outputs/edgevision-m5-part-a/4/gates/tsan-ctest.log) |
| 1N | Release | 0 / 0 / 0 | 0 | 11/11 | 2.84 | [配置](../../outputs/edgevision-m5-part-a/1n/gates/release-configure.log) · [构建](../../outputs/edgevision-m5-part-a/1n/gates/release-build.log) · [CTest](../../outputs/edgevision-m5-part-a/1n/gates/release-ctest.log) |
| 1N | ASan/LSan | 0 / 0 / 0 | 0 | 11/11 | 79.16 | [配置](../../outputs/edgevision-m5-part-a/1n/gates/asan-configure.log) · [构建](../../outputs/edgevision-m5-part-a/1n/gates/asan-build.log) · [CTest](../../outputs/edgevision-m5-part-a/1n/gates/asan-ctest.log) |
| 1N | Full TSan | 0 / 0 / 0 | 0 | 11/11 | 7.49 | [配置](../../outputs/edgevision-m5-part-a/1n/gates/tsan-configure.log) · [构建](../../outputs/edgevision-m5-part-a/1n/gates/tsan-build.log) · [CTest](../../outputs/edgevision-m5-part-a/1n/gates/tsan-ctest.log) |

**四路调优矩阵。** 4 从 1N 拉取同一组 `cam + sim1..sim3`，标称合计 60 FPS。四组均通过 `sudo -n` 启动以保持测试身份一致。每组在四路开始发布后计时 180.000 s，留存 180 个资源样本，应用、broker、MediaMTX 及 supervisor 均退出 0。FPS 和延迟使用应用退出汇总，包含启动与排空。A 的线程为 CPU0–7、`SCHED_OTHER`。B–D 的推理和输出线程为 CPU4–7，接收和 MQTT 线程为 CPU0–3。C、D 的 7 个应用热路径线程在首尾快照均为 `policy=1`、FIFO 优先级 20。4 个 MPP 编码线程也继承了其父线程的 FIFO 配置。 [矩阵命令、冷却与退出](../../outputs/edgevision-m5-part-a/4/campaign.log) · [A 线程](../../outputs/edgevision-m5-part-a/4/A/threads-start.log) · [B 线程](../../outputs/edgevision-m5-part-a/4/B/threads-start.log) · [C 线程](../../outputs/edgevision-m5-part-a/4/C/threads-start.log) · [D 线程](../../outputs/edgevision-m5-part-a/4/D/threads-start.log)

| 组 | 合计输入 / 输出 FPS | SoC 首样本 / 峰值（°C） | CPU0–3 / 4–5 / 6–7 中位频率（MHz） | NPU 中位频率（MHz） | NPU 三核中位负载（%） |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 默认 | 59.75 / 59.69 | 40.69 / 41.62 | 1200 / 408 / 408 | 1000 | 30 / 31 / 31 |
| B A76 | 59.74 / 59.59 | 38.85 / 40.69 | 816 / 408 / 816 | 1000 | 31 / 31 / 32 |
| C A76 + FIFO 20 | 59.74 / 59.61 | 38.85 / 40.69 | 1008 / 600 / 600 | 1000 | 31 / 31 / 31 |
| D A76 + FIFO 20 + performance | 59.80 / 59.63 | 39.77 / 40.69 | 1416 / 600 / 600 | 1000 | 30 / 31 / 31 |

| 组 | 通道 | 输出 FPS | 板内延迟 P50 / P99 / Max（ms） | NPU P50 / P99（ms） |
| --- | ---: | ---: | ---: | ---: |
| A | 0 | 14.93 | 101.5 / 170.5 / 210.407 | 18.5 / 24.5 |
| A | 1 | 14.93 | 43.5 / 151.5 / 216.475 | 19 / 25.5 |
| A | 2 | 14.91 | 95 / 147 / 179.578 | 17.5 / 23.5 |
| A | 3 | 14.93 | 38 / 122.5 / 256.902 | 18.5 / 26 |
| B | 0 | 14.90 | 34.5 / 154 / 512.757 | 19 / 23.5 |
| B | 1 | 14.89 | 98.5 / 133 / 175.082 | 19 / 24 |
| B | 2 | 14.90 | 96 / 121.5 / 158.254 | 17 / 22 |
| B | 3 | 14.89 | 37 / 117.5 / 162.193 | 19 / 24 |
| C | 0 | 14.90 | 96 / 161.5 / 278.531 | 18.5 / 23.5 |
| C | 1 | 14.90 | 95.5 / 129 / 187.546 | 18.5 / 24 |
| C | 2 | 14.90 | 96 / 123.5 / 182.480 | 17.5 / 22.5 |
| C | 3 | 14.90 | 96 / 122 / 180.501 | 18 / 23.5 |
| D | 0 | 14.91 | 95.5 / 160 / 501.611 | 18 / 23 |
| D | 1 | 14.90 | 96 / 126 / 162.983 | 17.5 / 22.5 |
| D | 2 | 14.91 | 94 / 123 / 158.393 | 17.5 / 23 |
| D | 3 | 14.90 | 91 / 117.5 / 149.075 | 17 / 22.5 |

B 的最高通道 P99 从 A 的 170.5 ms 降至 154.0 ms，同时全组最大帧延迟从 256.902 ms 升至 512.757 ms。C 的最高通道 P99 回升至 161.5 ms。D 的 NPU 频率保持 1 GHz，最高通道 P99 为 160.0 ms，最大帧延迟为 501.611 ms。各组吞吐接近，P99 与极端尾延迟呈现不同变化。逐路丢帧、RSS、FD、MQTT 计数和 CPU/NPU 逐秒样本见对照附件。 [对照表](../../outputs/edgevision-m5-part-a/comparison.md) · [对照 JSON](../../outputs/edgevision-m5-part-a/comparison.json) · [A 应用](../../outputs/edgevision-m5-part-a/4/A/edge_vision.log) · [B 应用](../../outputs/edgevision-m5-part-a/4/B/edge_vision.log) · [C 应用](../../outputs/edgevision-m5-part-a/4/C/edge_vision.log) · [D 应用](../../outputs/edgevision-m5-part-a/4/D/edge_vision.log)

**单路 NPU governor 对照。** 4 通过 `eth0` 连续两次拉取同一份 1N `sim1`，以三核池处理 1080p、标称 15 FPS 的 H.264。两组的首个 SoC 样本均为 38.846 °C，峰值均为 40.692 °C。`rknpu_ondemand` 和 `performance` 的 60 个逐秒频率样本均为 1,000 MHz。切换 governor 后，NPU P50 从 25.0 ms 变为 25.5 ms，P99 均为 30.5 ms。相同实验中的四路带载剖析在 `rknpu_ondemand` 下测得 NPU P50 为 17.5 ms，逐秒频率同为 1,000 MHz。这组复现代入 M4 的观察后，实测频率与 governor 对照均解释不了 26→18 ms 的差异。 [默认 governor 日志](../../outputs/edgevision-m5-part-a/4/NPU-default/edge_vision.log) · [默认频率样本](../../outputs/edgevision-m5-part-a/4/NPU-default/resources.jsonl) · [performance 日志](../../outputs/edgevision-m5-part-a/4/NPU-performance/edge_vision.log) · [performance 频率样本](../../outputs/edgevision-m5-part-a/4/NPU-performance/resources.jsonl) · [四路剖析频率样本](../../outputs/edgevision-m5-part-a/4/dry-profile/resources.jsonl)

**脱离 SSH 的短时验收。** 两板均在启动 SSH 返回后，以新连接查询状态与回收日志。1N 和 4 的测量窗口各为 60.000 s，各采集 60 个资源样本。1N 的 IPC 发布 917 帧，捕获队列与发布丢帧均为 0，应用 FD 快照为 8→8，运行中为 22。4 的四路合计 59.103 FPS，应用运行中持有 153–155 个 FD，进程退出前的 FD 快照为 3→6。MQTT 发送 209 条，丢弃和重连均为 0。两板的 supervisor、应用和 MediaMTX 均退出 0，4 的 Mosquitto 退出 0。1N 的三个 FFmpeg 在收到 SIGTERM 后均返回 255。两板的状态文件均记录残留进程为 0、残留监听为空。 [1N 启动](../../outputs/edgevision-m5-part-a/1n/dry-run-launch.log) · [1N 应用](../../outputs/edgevision-m5-part-a/1n/dry-run/ev_ipc.log) · [1N 逐秒样本](../../outputs/edgevision-m5-part-a/1n/dry-run/resources.jsonl) · [1N 状态](../../outputs/edgevision-m5-part-a/1n/dry-run-status.log) · [4 启动](../../outputs/edgevision-m5-part-a/4/dry-profile-launch.log) · [4 应用](../../outputs/edgevision-m5-part-a/4/dry-profile/edge_vision.log) · [4 状态](../../outputs/edgevision-m5-part-a/4/dry-profile-status.log)

**四路 CPU 剖析。** `perf record -g` 采集 1,820 个 `cycles` 样本并退出 0，离线 `perf report --stdio` 退出 0，报告丢失 0 个样本。按自耗周期排序，主要函数为输出线程的 `ev::h264_nal_types`（35.37%）、推理线程的 `ev::YoloPostProcess::run`（7.99%）及 `decode_distance`（2.43%）。部分 `librknnrt.so` 调用只能解析到地址。按 `/proc/<pid>/task/*/stat` 两次快照之间的 CPU 时间计算，三个推理线程各用 10.95–11.71% 的单核 CPU，四个输出线程各用 6.38–7.38%，四个接收线程各用 2.00–2.43%。`top -H` 的线程排名与该快照一致。 [采集日志](../../outputs/edgevision-m5-part-a/4/dry-profile/perf-record.log) · [完整报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-report.log) · [自耗周期报告](../../outputs/edgevision-m5-part-a/4/dry-profile-perf-self.log) · [逐线程 stat](../../outputs/edgevision-m5-part-a/4/dry-profile/thread-stat.jsonl) · [top -H](../../outputs/edgevision-m5-part-a/4/dry-profile/top-H.log)

**MPP 解码配置对照。** 使用同一组四路输入，每组实测 60.000 s，首个 SoC 样本均为 39.769 °C。在隔离变体中以 `RK_U32{1}` 在 `mpp_init` 前调用 `MPP_DEC_SET_IMMEDIATE_OUT`，四个解码器调用均返回 0，应用均退出 0。解码段从接收压缩包后记录的时间戳开始，包含等待 MPP 输出的时间。ch0 和 ch1 的解码 P50 明显下降，ch2 保留约一帧延迟，ch3 P99 增加。该控制保留在实验变体中。 [变体补丁与构建](../../outputs/edgevision-m5-part-a/4/mpp-immediate-build.log) · [常规配置](../../outputs/edgevision-m5-part-a/4/decoder-default/edge_vision.log) · [即时输出](../../outputs/edgevision-m5-part-a/4/decoder-immediate/edge_vision.log) · [Rockchip MPP 控制实现](https://raw.githubusercontent.com/rockchip-linux/mpp/develop/mpp/mpp.c)

| 通道 | 常规解码 P50 / P99（ms） | 即时输出 P50 / P99（ms） |
| --- | ---: | ---: |
| ch0 | 66 / 134 | 2.5 / 8.5 |
| ch1 | 63.5 / 90 | 3.5 / 82.5 |
| ch2 | 65 / 88.5 | 61.5 / 88 |
| ch3 | 2.5 / 73.5 | 2.5 / 80 |

---

## 5. 稳定性压测记录（M5 填写）

12 月 3 日至 4 日（UTC+08:00），1N 用 IMX415 的 cam 和三个 H.264 回放流 sim1–sim3，经直连网口送至 4。4 以 3 核 RKNN、ByteTrack、NV12 OSD 和 MPP 发布四路 1080p，并向 Mosquitto 发布跟踪事件。Config C 使用 --pin-a76 --rt-prio 20。开始和结束均有 3 个 ev-npu 与 4 个 ev-output 线程在 CPU4–7 上以 SCHED_FIFO 20 运行，两次 chrt 均退出 0。 [启动清单](../../outputs/edgevision-m5-part-c/launch-manifest.json) · [4 起始线程](../../outputs/edgevision-m5-part-c/final/4/soak/threads-start.log) · [4 结束线程](../../outputs/edgevision-m5-part-c/final/4/soak/threads-end.log)

| 板卡 | Supervisor 计时（s） | Supervisor 退出码 | 子进程退出码 |
| --- | ---: | ---: | --- |
| 4 | 43200.000420346994（12 小时） | 0 | edge_vision=0、mqtt-json=0、mosquitto=0、mediamtx=0 |
| 1N | 43500.000557716005（12 小时 5 分钟） | 0 | ev_ipc=0、mediamtx=0、sim-streams=143（定时 SIGTERM） |

两板均到时自动收尾。未观察到进程重启或崩溃，4 仅记录启动时的 4 次 RTSP 连接。1N 的 MediaMTX 在读端 4 关停的同一秒记录 4 条 TCP reset，日志时间只精确到秒。1N 的 3 个 FFmpeg 各记录收到 SIGTERM 后正常退出，独立退出码未记录。 [4 退出](../../outputs/edgevision-m5-part-c/final/4/soak/exit.json) · [1N 退出](../../outputs/edgevision-m5-part-c/final/1n/soak/exit.json) · [1N RTSP](../../outputs/edgevision-m5-part-c/final/1n/soak/mediamtx.log) · [1N 回放进程](../../outputs/edgevision-m5-part-c/final/1n/soak/sim-streams.log)

### 5.1 四路吞吐、丢帧与延迟

| 通道 | 输入 | 解码 | 编码 | 发布 | 标注 | 发布 FPS | 板内 P50 / P99 / Max（ms） | s=60 后零发布窗口 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ch0 | 648,013 | 648,012 | 648,004 | 648,004 | 648,004 | 14.9996 | 96.5 / 161.5 / 204.970 | 0 |
| ch1 | 648,017 | 648,016 | 648,016 | 648,016 | 648,016 | 14.9999 | 93.5 / 124.5 / 374.554 | 0 |
| ch2 | 648,010 | 648,009 | 648,007 | 648,007 | 648,007 | 14.9997 | 95.0 / 126.5 / 497.177 | 0 |
| ch3 | 648,070 | 648,069 | 648,067 | 648,067 | 648,067 | 15.0011 | 93.0 / 126.0 / 501.537 | 0 |
| 合计 | 2,592,110 | 2,592,106 | 2,592,094 | 2,592,094 | 2,592,094 | 60.0003 | 分通道统计见上表 | 0 |

应用累计计时 43201.4 s，含 supervisor 计时窗口外的启动及收尾。输入与发布相差 16 帧，占输入 0.000617%。source 计数在应用输入边界之前记录，丢帧计数表与输入、发布差值采用不同口径。1N 的 ev_ipc 在应用计时 43501.098 s 内采集、编码并发布 652,509 帧（15.000 FPS），队列与发布丢帧均为 0。 [4 应用](../../outputs/edgevision-m5-part-c/final/4/soak/edge_vision.log) · [1N 应用](../../outputs/edgevision-m5-part-c/final/1n/soak/ev_ipc.log)

| 通道 | Source | Backpressure | Decode | Stale | Publish | Reorder | Inference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ch0 | 0 | 7 | 0 | 1 | 0 | 0 | 0 |
| ch1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 |
| ch2 | 6 | 2 | 0 | 0 | 0 | 0 | 0 |
| ch3 | 6 | 2 | 0 | 0 | 0 | 0 | 0 |
| 合计 | 20 | 11 | 0 | 1 | 0 | 0 | 0 |

| 小时 | 发布帧 | 合计 FPS | 板内 P50 / P99（ms） | 4 应用 RSS 中位（KiB） | 1N 应用 RSS 中位（KiB） |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 216,006 | 60.00597 | 96 / 116.5 | 126,044 | 28,964 |
| 2 | 215,990 | 60.00206 | 95.5 / 116 | 126,044 | 29,228 |
| 3 | 216,005 | 60.00142 | 96.5 / 119 | 126,308 | 29,228 |
| 4 | 216,045 | 60.00144 | 96 / 117 | 126,308 | 29,228 |
| 5 | 215,950 | 60.00149 | 96 / 111.5 | 126,948 | 29,228 |
| 6 | 216,030 | 60.00114 | 96.5 / 110.5 | 126,948 | 29,228 |
| 7 | 216,001 | 60.00233 | 96 / 109.5 | 126,948 | 29,228 |
| 8 | 216,021 | 60.00104 | 96.5 / 109.5 | 126,948 | 29,228 |
| 9 | 216,019 | 60.00111 | 96.5 / 111 | 126,948 | 29,228 |
| 10 | 215,963 | 60.00163 | 96.5 / 109.5 | 126,948 | 29,228 |
| 11 | 216,051 | 60.00144 | 96.5 / 109.5 | 126,948 | 29,228 |
| 12 | 215,970 | 60.00182 | 96.5 / 111 | 126,948 | 29,228 |

每小时按窗口结束时刻归档，FPS 为该组发布帧数除以累计窗口时长。板内延迟为非空窗口 P50、P99 各自的中位数。原始日志只保存窗口分位数，无法还原每小时所有帧的精确合并分位数。完整逐通道小时表、样本区间和结束前的未单独输出帧数见分析附件。 [完整分析](../../outputs/edgevision-m5-part-c/soak-12h-summary.md) · [结构化数据](../../outputs/edgevision-m5-part-c/soak-12h-summary.json)

### 5.2 RSS 与 FD

| 板卡 / 进程 | s=60 RSS（KiB） | 结束 RSS（KiB） | 最小–最大（KiB） | 净变动（KiB / MB） | s=60 后 OLS（KiB/h） | FD 最小 / 最大 / 首次 / 末次 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 4 / edge_vision | 125,360 | 126,948 | 116,660–126,948 | +1,588 / +1.6261 | +96.899 | 179 / 179 / 179 / 179 |
| 4 / mediamtx | 48,148 | 46,412 | 37,192–52,732 | −1,736 / −1.7777 | −22.052 | 11 / 11 / 11 / 11 |
| 4 / mosquitto | 5,964 | 5,964 | 5,964–5,964 | 0 / 0 | 0 | 8 / 8 / 8 / 8 |
| 4 / mqtt-json | 1,804 | 1,804 | 1,804–1,804 | 0 / 0 | 0 | 6 / 6 / 6 / 6 |
| 1N / ev_ipc | 28,512 | 29,228 | 26,848–29,228 | +716 / +0.7332 | +6.124 | 22 / 22 / 22 / 22 |
| 1N / mediamtx | 45,872 | 46,568 | 39,692–54,952 | +696 / +0.7127 | +88.860 | 12 / 16 / 12 / 12 |
| 1N / sim-streams | 2,588 | 2,588 | 2,588–2,588 | 0 / 0 | 0 | 4 / 4 / 4 / 4 |

4 的 edge_vision 从 128.3686 MB 升至 129.9948 MB，第 5 小时起逐小时中位数恒为 126,948 KiB。1N 的 ev_ipc 从 29.1963 MB 升至 29.9295 MB，第 2 小时起中位数恒为 29,228 KiB。1N MediaMTX 的小时中位数从 46,244 升至 47,376 KiB，结束读数为 46,568 KiB。主应用 RSS 在观测窗口内进入平台期，进程 FD 未持续增长。应用自身退出快照为 4 的 3→6 和 1N 的 8→8。Part A 的探针对应 4 的 DMA heap、DRM、RGA 三个描述符，两板退出及清理核查均无残留。 [4 资源](../../outputs/edgevision-m5-part-c/final/4/soak/resources.jsonl) · [1N 资源](../../outputs/edgevision-m5-part-c/final/1n/soak/resources.jsonl) · [各进程 RSS 小时中位数](../../outputs/edgevision-m5-part-c/soak-12h-summary.md#rss-and-file-descriptors) · [Part A FD 探针](../../outputs/edgevision-m5-part-a/4/fd-live/edge_vision.log)

### 5.3 温度与频率

4 的 SoC 最小 / 中位 / 最大为 37.923 / 38.846 / 41.615 °C，NPU 为 37.923 / 38.846 / 40.692 °C，两簇大核和小核的各自范围均为 37.923–42.538 °C，中位均为 38.846 °C。小核 CPU 408–1800 MHz，两簇大核均为 408–2256 MHz，NPU 恒为 1000 MHz。4 的 43,200 个样本中没有达到 75 °C 被动温控阈值的样本，内核日志无温控事件。 [4 温控阈值](../../outputs/edgevision-m5-part-c/final/4/thermal-trip-points.log) · [4 内核日志](../../outputs/edgevision-m5-part-c/final/4/kernel-journal.log)

1N 的 SoC 为 63.333 / 74.444 / 76.875 °C，GPU 为 62.222 / 72.222 / 74.444 °C。该板未暴露独立的 CPU 核或 NPU 温度区。CPU 1104–1800 MHz，NPU 恒为 900 MHz。43,500 个样本中，18,195 个 SoC 样本达到或超过 75 °C 被动温控阈值，热区间内 CPU 仍采到 1800 MHz。内核日志无降频事件，未发现持续限频的证据。温控设备状态和频率上限未逐秒采集，无法排除短时热限频。 [1N 温控阈值](../../outputs/edgevision-m5-part-c/final/1n/thermal-trip-points.log) · [1N 内核日志](../../outputs/edgevision-m5-part-c/final/1n/kernel-journal.log) · [温度与频率明细](../../outputs/edgevision-m5-part-c/soak-12h-summary.json)

### 5.4 MQTT 与 Sanitizer

MQTT 共收到 89,955 行，全部通过 ev.alert.v1 JSON、字段及类型校验（100.00%）。既有 M4 校验器也对全部消息做了生命周期检查并退出 0。mqtt_sent=89955、mqtt_drops=0、mqtt_reconnects=0、schema 错误=0。 [MQTT 原始日志](../../outputs/edgevision-m5-part-c/final/4/soak/mqtt-json.log) · [结构校验](../../outputs/edgevision-m5-part-c/mqtt-12h-validation.json) · [生命周期复核](../../outputs/edgevision-m5-part-c/mqtt-m4-validator-crosscheck.json) · [Broker](../../outputs/edgevision-m5-part-c/final/4/soak/mosquitto.log)

| 通道 | track_new | track_active | track_lost |
| --- | ---: | ---: | ---: |
| ch0 | 422 | 11,974 | 418 |
| ch1 | 3 | 25,710 | 0 |
| ch2 | 3 | 25,712 | 0 |
| ch3 | 3 | 25,710 | 0 |

两板本次使用 Release，开启 -Wall -Wextra -Werror，ASan/TSan 均关闭。两板 Release 构建与 ctest --output-on-failure 均退出 0，均为 11/11、0 警告。Part A 双板 Debug ASan/LSan 与 Full TSan 复用既有门禁证据，每项 11/11、0 警告且退出 0。Part A 实流 ASan/LSan 为 4 的 20.000506 s 和 1N 的 72.699130 s，两板应用和 supervisor 均退出 0，未发现 ASan/LSan 诊断。12 小时 ASan、硬件实流 TSan 和 Valgrind 未运行。完整 flags 和命令见分析附件。 [4 Release](../../outputs/edgevision-m5-part-c/4/release-build.log) · [1N Release](../../outputs/edgevision-m5-part-c/1n/release-build.log) · [4 ASan](../../outputs/edgevision-m5-part-a/4/gates/asan-ctest.log) · [1N ASan](../../outputs/edgevision-m5-part-a/1n/gates/asan-ctest.log) · [4 TSan](../../outputs/edgevision-m5-part-a/4/gates/tsan-ctest.log) · [1N TSan](../../outputs/edgevision-m5-part-a/1n/gates/tsan-ctest.log) · [命令及实流证据](../../outputs/edgevision-m5-part-c/soak-12h-summary.md#release-and-sanitizer-gates)

**M2 评审建议（非阻塞）。** 至少 100 张 IMX415 实拍校准图、混合量化、低置信度盆栽和办公桌框复核属于独立工作项。本次采用已部署的 yolov8n_i8.rknn 进行跨夜验证。 [模型与四路参数](../../outputs/edgevision-m5-part-c/final/4/soak/supervisor.log)

## 6. M6 量化精度与带宽画像

### 6.1 评测工具与基线

从 COCO val2017 全量 5,000 张按种子 `20261207` 固定抽取 500 张。评测集与已有 20 张校准集的 COCO image ID 和 JPEG SHA-256 交集均为 0，两条重叠拒绝路径均已复核。图像和标注归档的 SHA-256 与 TFDS 的发布清单一致。 [评测集清单](../../outputs/edgevision-m6-part-a/eval-set-manifest.json) · [零重叠断言](../../outputs/edgevision-m6-part-a/eval-set-overlap.log) · [输入与结果复核](../../outputs/edgevision-m6-part-a/pc-audit.log) · [TFDS COCO 校验清单](https://github.com/tensorflow/datasets/blob/master/tensorflow_datasets/url_checksums/coco.txt)

每个网格仅保留置信度最高的一类，使用 `conf=0.001`、按类 `NMS=0.7`，每图输出最多 300 框。COCOeval 采用标准 AP 的 `maxDets=100`。本节口径为固定 500 张和每格 top-1。Ultralytics 发布的 37.3 mAP 基于完整验证集，其检测验证器启用多标签 NMS。 [推理日志](../../outputs/edgevision-m6-part-a/onnx-fp32-eval.log) · [COCOeval 日志](../../outputs/edgevision-m6-part-a/onnx-fp32-score.log) · [Ultralytics YOLOv8](https://docs.ultralytics.com/models/yolov8/#performance-metrics) · [Ultralytics 检测验证器](https://github.com/ultralytics/ultralytics/blob/v8.3.0/ultralytics/models/yolo/detect/val.py)

单图使用 COCO `209142`（640×425）。ONNX FP32 与同一标注目标的鲁班猫 4 FP16 框 IoU 为 0.999772，检查退出 0。RGA3 使用原图的 RGB 可见矩形，行 stride 按 16 像素对齐。若居中偏移为 1 像素，板端和 PC 均将起点设为 0，并将灰边留在右侧或底部。最终三组的 500 张原图尺寸、缩放尺寸与偏移逐项一致，其中宽为奇数的有 61 张，高为奇数的有 146 张。板端 RKNN runtime 报告版本 1.5.0。 [板端单图运行](../../outputs/edgevision-m6-part-a/4/full/evidence/fp16-alignment.log) · [同目标匹配](../../outputs/edgevision-m6-part-a/4/full/evidence/alignment-check.log) · [几何校验](../../outputs/edgevision-m6-part-a/board-score-audit.log) · [runtime 版本](../../outputs/edgevision-m6-part-a/4/full/evidence/runtime-version.log)

| 基线 | mAP@0.5:0.95 | mAP@0.5 | APs | APm | APl | 原始证据 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Windows CPU ONNX FP32 | 0.384168 | 0.528952 | 0.235118 | 0.430274 | 0.552521 | [COCO results](../../outputs/edgevision-m6-part-a/onnx-fp32.json) · [分数 JSON](../../outputs/edgevision-m6-part-a/onnx-fp32-scores.json) · [80 类 AP CSV](../../outputs/edgevision-m6-part-a/onnx-fp32-per-class.csv) · [模型 SHA-256 与逐图耗时](../../outputs/edgevision-m6-part-a/onnx-fp32.meta.json) |
| 鲁班猫 4 FP16 | 0.380608 | 0.525052 | 0.217484 | 0.430843 | 0.554960 | [COCO results](../../outputs/edgevision-m6-part-a/4/full/evidence/fp16.json) · [分数 JSON](../../outputs/edgevision-m6-part-a/board4-fp16-scores.json) · [80 类 AP CSV](../../outputs/edgevision-m6-part-a/board4-fp16-per-class.csv) · [模型 SHA-256 与逐图耗时](../../outputs/edgevision-m6-part-a/4/full/evidence/fp16.meta.json) |
| 鲁班猫 4 INT8（20 张校准图，`normal`） | 0.374982 | 0.516117 | 0.217345 | 0.429435 | 0.542155 | [COCO results](../../outputs/edgevision-m6-part-a/4/full/evidence/i8.json) · [分数 JSON](../../outputs/edgevision-m6-part-a/board4-i8-scores.json) · [80 类 AP CSV](../../outputs/edgevision-m6-part-a/board4-i8-per-class.csv) · [模型 SHA-256 与逐图耗时](../../outputs/edgevision-m6-part-a/4/full/evidence/i8.meta.json) |

三组推理和打分均退出 0。INT8 基线的 mAP@0.5:0.95 比板端 FP16 低 0.562532 个百分点。板端使用 NPU CORE_0，`infer_ms` 包含 RKNN 输入、运行和输出，PC 的相同字段为 ONNX Runtime 的执行时间。耗时统计覆盖整批 500 张，单位为 ms。 [板端 FP16 日志](../../outputs/edgevision-m6-part-a/4/full/evidence/fp16-eval.log) · [板端 INT8 日志](../../outputs/edgevision-m6-part-a/4/full/evidence/i8-eval.log) · [FP16 COCOeval](../../outputs/edgevision-m6-part-a/board4-fp16-score.log) · [INT8 COCOeval](../../outputs/edgevision-m6-part-a/board4-i8-score.log) · [差值复核](../../outputs/edgevision-m6-part-a/board-score-audit.log)

| 基线 | 推理均值 | 推理 P50 | 推理 P99 | 后处理均值 | 后处理 P50 | 后处理 P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows CPU ONNX FP32 | 22.131 | 21.995 | 25.124 | 4.608 | 3.815 | 14.305 |
| 鲁班猫 4 FP16 | 248.414 | 260.094 | 272.549 | 40.449 | 41.229 | 89.835 |
| 鲁班猫 4 INT8 | 26.557 | 26.135 | 33.008 | 52.629 | 42.033 | 117.355 |

双板 Release、ASan/LSan 和 Full TSan 的配置、构建及 CTest 均退出 0。六组构建均使用 `-Wall -Wextra -Werror`，各为 0 警告、11/11 CTest 通过。两板 `EV_BUILD_IPC=ON`，`EV_BUILD_RK3588` 在 4 上为 `ON`，在 1N 上为 `OFF`。 [4 Release](../../outputs/edgevision-m6-part-a/4/full/evidence/release-ctest.log) · [4 ASan/LSan](../../outputs/edgevision-m6-part-a/4/full/evidence/asan-ctest.log) · [4 Full TSan](../../outputs/edgevision-m6-part-a/4/full/evidence/tsan-ctest.log) · [1N Release](../../outputs/edgevision-m6-part-a/1n/full/evidence/release-ctest.log) · [1N ASan/LSan](../../outputs/edgevision-m6-part-a/1n/full/evidence/asan-ctest.log) · [1N Full TSan](../../outputs/edgevision-m6-part-a/1n/full/evidence/tsan-ctest.log) · [完整构建命令](../../outputs/edgevision-m6-part-a/board-gates.sh)

鲁班猫 4 的 640×637 回归图在启用 ASan/LSan 的 `ev_eval` 上运行退出 0。两板清理日志均记录临时目录已移除、残留进程数为 0，且 `authorized_keys` 的 SHA-256 校验一致。 [原始 RGA 拒绝](../../outputs/edgevision-m6-part-a/4/offset-one-rejection/evidence/fp16-eval.log) · [修复前 TBB 泄漏](../../outputs/edgevision-m6-part-a/4/opencv-thread-arena-leak/evidence/asan-rga-regression.log) · [修复后 ASan/LSan 单图](../../outputs/edgevision-m6-part-a/4/full/evidence/asan-rga-regression.log) · [4 清理](../../outputs/edgevision-m6-part-a/4/full/ssh-session-cleanup.log) · [1N 清理](../../outputs/edgevision-m6-part-a/1n/full/ssh-session-cleanup.log)

Windows PC 环境成功导入 ONNX Runtime 和 pycocotools。WSL 返回 `E_ACCESSDENIED`，因此 Toolkit2 的 Linux Python 导入核验待完成。现有 Toolkit wheel 的包版本和平台标签已记录。 [Windows 版本](../../outputs/edgevision-m6-part-a/pc-environment.log) · [WSL 核验](../../outputs/edgevision-m6-part-a/wsl-python-environment.log) · [Toolkit wheel](../../outputs/edgevision-m6-part-a/toolkit-wheel.log)

### 6.2 量化精度回收

鲁班猫 4 在 Part A 冻结的 COCO val2017 500 张上评测 14 个 Toolkit2 1.5.0 配置。两个 M2 基线的模型 SHA-256 与 Part A 的评测元数据一致，mAP 复用 Part A，延迟和吞吐按 B-3 统一协议重测。 [板端 SHA-256](../../outputs/edgevision-m6-part-b/4/evidence/input-sha256.log) · [校准集重叠检查](../../outputs/edgevision-m6-part-b/calib-overlap.log) · [Part A FP16](../../outputs/edgevision-m6-part-a/board4-fp16-scores.json) · [Part A INT8](../../outputs/edgevision-m6-part-a/board4-i8-scores.json)

每次 `ev_eval` 使用 `--conf 0.001 --nms 0.7 --max-det 300 --core 0`。每个配置均保留 COCO results JSON、逐图元数据、80 类 AP CSV、分数摘要和打分命令。16 组 CORE_0 采用 DMA-BUF，预热 5 次后计时 300 次，P50/P99 按 nearest rank 计算。POOL3 预热 15 帧后计时 500 帧，三核均完成推理。CPU % 为进程 CPU 时间除以墙钟时间。 [板端评测](../../outputs/edgevision-m6-part-b/4/evidence/eval/) · [PC 打分](../../outputs/edgevision-m6-part-b/eval/) · [计时原文](../../outputs/edgevision-m6-part-b/4/evidence/bench/) · [转换日志](../../outputs/edgevision-m6-part-b/logs/) · [汇总 CSV](../../outputs/edgevision-m6-part-b/summary-all-configs.csv)

| 配置 | 类型 | 粒度 | 算法 | 校准图 | 大小 B | 转换 s | mAP % | AP50 % | APs % | APm % | APl % | 均值 ms | P50 ms | P99 ms | input ms | run ms | output ms | post ms | 3 核 FPS | CPU % | 差距回收 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `channel_normal_20` | ptq | channel | normal | 20 | 3782484 | 5.392 | 37.156735 | 51.556398 | 21.742812 | 41.953505 | 55.136673 | 28.435 | 28.679 | 34.115 | 0.000 | 25.547 | 2.888 | 2.012 | 118.394 | 95.134 | -60.706489 |
| `channel_normal_100` | ptq | channel | normal | 100 | 3782420 | 17.506 | 37.466313 | 51.774960 | 21.448861 | 43.122441 | 54.891793 | 28.643 | 28.835 | 34.036 | 0.000 | 25.743 | 2.900 | 1.877 | 118.938 | 88.678 | -5.673634 |
| `channel_normal_300` | ptq | channel | normal | 300 | 3782356 | 49.308 | 37.487744 | 51.777833 | 21.665814 | 42.808069 | 54.422309 | 28.631 | 28.890 | 34.162 | 0.000 | 25.709 | 2.922 | 1.998 | 118.507 | 95.050 | -1.863785 |
| `channel_kl_divergence_20` | ptq | channel | kl_divergence | 20 | 3782484 | 7.479 | 37.000236 | 51.118050 | 22.146498 | 41.635980 | 55.141362 | 28.870 | 29.276 | 33.544 | 0.000 | 25.842 | 3.029 | 1.906 | 120.985 | 93.475 | -88.526921 |
| `channel_kl_divergence_100` | ptq | channel | kl_divergence | 100 | 3782420 | 27.855 | 37.017967 | 51.194177 | 21.423250 | 41.740880 | 54.997474 | 28.834 | 29.201 | 34.201 | 0.000 | 25.835 | 2.999 | 1.859 | 119.880 | 93.463 | -85.374883 |
| `channel_kl_divergence_300` | ptq | channel | kl_divergence | 300 | 3782356 | 77.197 | 37.040773 | 51.304906 | 21.320519 | 42.111655 | 55.514236 | 28.965 | 29.441 | 34.648 | 0.000 | 26.015 | 2.950 | 1.832 | 119.279 | 91.002 | -81.320851 |
| `channel_mmse_20` | ptq | channel | mmse | 20 | 3782484 | 8.415 | 37.000236 | 51.118050 | 22.146498 | 41.635980 | 55.141362 | 29.006 | 29.427 | 33.961 | 0.000 | 25.995 | 3.011 | 1.966 | 119.887 | 91.547 | -88.526921 |
| `channel_mmse_100` | ptq | channel | mmse | 100 | 3782420 | 31.103 | 37.017967 | 51.194177 | 21.423250 | 41.740880 | 54.997474 | 29.175 | 29.598 | 34.878 | 0.000 | 26.138 | 3.037 | 1.843 | 121.046 | 91.616 | -85.374883 |
| `layer_normal_100` | ptq | layer | normal | 100 | 3757204 | 17.464 | 36.451788 | 50.775579 | 21.306533 | 41.664335 | 53.826125 | 29.180 | 29.625 | 35.067 | 0.000 | 26.244 | 2.936 | 1.903 | 120.172 | 94.102 | -186.023138 |
| `hybrid_top2` | hybrid | channel | normal | 100 | 3820180 | 0.709 | 37.417676 | 51.742152 | 21.448188 | 43.088619 | 54.884402 | 29.477 | 29.651 | 35.264 | 0.000 | 26.542 | 2.935 | 1.914 | 114.070 | 95.331 | -14.319613 |
| `hybrid_top5` | hybrid | channel | normal | 100 | 3846535 | 0.732 | 37.419362 | 51.759782 | 21.462410 | 43.097096 | 54.884405 | 32.550 | 32.957 | 38.647 | 0.000 | 29.519 | 3.031 | 1.890 | 111.218 | 93.258 | -14.019982 |
| `hybrid_top10` | hybrid | channel | normal | 100 | 3865069 | 0.744 | 37.295414 | 51.540895 | 21.578557 | 42.667762 | 54.864276 | 39.042 | 37.975 | 48.187 | 0.000 | 29.040 | 10.003 | 1.127 | 92.122 | 124.645 | -36.053875 |
| `hybrid_head_cls3` | hybrid | channel | normal | 100 | 3842772 | 0.735 | 37.419362 | 51.759782 | 21.462410 | 43.097096 | 54.884405 | 31.256 | 31.554 | 37.275 | 0.000 | 28.374 | 2.882 | 1.869 | 115.000 | 92.085 | -14.019982 |
| `hybrid_head_outputs` | hybrid | channel | normal | 100 | 3863789 | 0.724 | 37.421776 | 51.730021 | 21.444231 | 42.866185 | 54.931161 | 37.342 | 36.632 | 45.490 | 0.000 | 27.370 | 9.973 | 1.650 | 90.363 | 126.950 | -13.590714 |
| `m2_fp16` | baseline | — | — | 0 | 8028498 | — | 38.060761 | 52.505162 | 21.748355 | 43.084313 | 55.496044 | 256.640 | 266.795 | 278.032 | 0.000 | 235.677 | 20.963 | 1.706 | 24.404 | 191.649 | 100.000000 |
| `m2_i8` | baseline | toolkit_default | normal | 20 | 3782484 | — | 37.498229 | 51.611702 | 21.734472 | 42.943461 | 54.215507 | 28.713 | 28.984 | 34.255 | 0.000 | 25.859 | 2.854 | 2.111 | 119.101 | 93.787 | 0.000000 |

M2 基线缺少原始转换计时，表中记为 `—`。M2 INT8 导出采用 Toolkit 默认量化粒度。混合量化转换用时对应各 manifest 中的 step 2。差距回收按未舍入的 COCO AP 计算。

#### 逐层敏感度

按三个探针图像的平均单层余弦相似度升序。算子名取 Toolkit 导出，`unknown` 表示导出张量未映射到网络位置。 [原始分析](../../outputs/edgevision-m6-part-b/accuracy_analysis/channel_normal_100/) · [Top 10 CSV](../../outputs/edgevision-m6-part-b/accuracy_analysis/channel_normal_100/top-10-sensitive-layers.csv) · [完整 JSON](../../outputs/edgevision-m6-part-b/accuracy_analysis/channel_normal_100/layer-sensitivity.json)

| 排名 | Toolkit 张量 | 算子 | 位置 | 单层余弦 | 累积余弦 | 探针图像 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/model.22/cv3.2/cv3.2.2/Conv_output_0` | Conv | head/class/2 | 0.986949667 | 0.986950000 | 3 |
| 2 | `/model.22/cv3.1/cv3.1.2/Conv_output_0` | Conv | head/class/1 | 0.994273333 | 0.994271333 | 3 |
| 3 | `/model.22/ReduceSum_output_0` | Conv | head | 0.996795333 | 0.989711333 | 3 |
| 4 | `331_int8` | Clip | unknown | 0.996795333 | 0.989711333 | 3 |
| 5 | `/model.22/cv3.0/cv3.0.2/Conv_output_0` | Conv | head/class/0 | 0.996936333 | 0.996934000 | 3 |
| 6 | `/model.22/cv3.1/cv3.1.1/act/Mul_output_0` | exSwish | head/class/1 | 0.997801333 | 0.978385000 | 3 |
| 7 | `/model.22/ReduceSum_1_output_0` | Conv | head | 0.998415000 | 0.983271667 | 3 |
| 8 | `350_int8` | Clip | unknown | 0.998415000 | 0.983271667 | 3 |
| 9 | `onnx::ReduceSum_326_int8` | Sigmoid | unknown | 0.998610667 | 0.986014000 | 3 |
| 10 | `/model.22/cv3.0/cv3.0.1/act/Mul_output_0` | exSwish | head/class/0 | 0.998895667 | 0.985386667 | 3 |

#### 帕累托选型

继续采用 **M2 INT8**。M2 INT8 的 CORE_0 P50 为 `28.984 ms`，1.3 倍预算为 `37.6792 ms`。预算内 mAP 最高的新配置 `channel_normal_300` 的 P50 为 `28.890 ms`，mAP 为 `37.487744%`，相对 M2 INT8 变化 `-0.010484 pp`。以 `0.562532 pp` 的 FP16–INT8 差距为分母，该候选的回收率为 `-1.863785%`，保留基线的回收率是 `0.000000%`，**未达到 ≥50% 目标**。本轮没有产生新推荐模型 manifest。 [选型数据](../../outputs/edgevision-m6-part-b/recommendation.json) · [Pareto CSV](../../outputs/edgevision-m6-part-b/pareto.csv) · [Pareto 图](../../outputs/edgevision-m6-part-b/pareto.png) · [M2 manifest](../models/yolov8n_manifest.json)

#### M2 实拍帧复核

使用保留的 M2 INT8 模型对同一 `m2_sample.nv12` 复跑，参数为 `--input-dmabuf --core-mask 1 --loops 1 --save evidence/m2-recommended.jpg`。最佳新候选使用其同帧 CORE_0 检测日志。同类框按 IoU 从大到小一对一匹配。 [最终选型 JPG](../../outputs/edgevision-m6-part-b/m2-recheck/m2-recommended.jpg) · [复跑检测日志](../../outputs/edgevision-m6-part-b/m2-recheck/m2-recommended.log) · [最佳候选检测日志](../../outputs/edgevision-m6-part-b/4/evidence/bench/channel_normal_300.core0.log) · [逐框比较](../../outputs/edgevision-m6-part-b/m2-recheck/comparison.json) · [M2 FP16 原始](../../outputs/edgevision-m2-review/review-fp16-dma.log) · [M2 INT8 原始](../../outputs/edgevision-m2-review/review-i8-dma.log)

| 模型 | 盆栽置信度 / xyxy | 办公桌置信度 / xyxy |
| --- | --- | --- |
| M2 FP16 原始 | 0.258 / 286.539, 442.808, 511.595, 596.675 | 0.280 / 5.169, 883.551, 1448.516, 1072.301 |
| M2 INT8 原始 | 未检出 | 0.282 / 2.167, 864.272, 726.785, 1072.921 |
| B-3 FP16 | 0.258 / 286.539, 442.808, 511.595, 596.675 | 0.280 / 5.169, 883.551, 1448.516, 1072.301 |
| B-3 INT8 | 未检出 | 0.282 / 2.167, 864.272, 726.785, 1072.921 |
| B-3 最终选型复跑 | 未检出 | 0.282 / 2.167, 864.272, 726.785, 1072.921 |
| channel_normal_300 | 未检出 | 0.286 / 2.419, 870.184, 726.814, 1074.059 |

| 比对 | 盆栽 IoU | 办公桌 IoU |
| --- | --- | --- |
| M2 INT8 原始 / M2 FP16 原始 | 无匹配 | 0.473892 |
| B-3 INT8 / B-3 FP16 | 无匹配 | 0.473892 |
| B-3 最终选型复跑 / B-3 FP16 | 无匹配 | 0.473892 |
| B-3 最终选型复跑 / M2 FP16 原始 | 无匹配 | 0.473892 |
| B-3 最终选型复跑 / B-3 INT8 | 参考未检出 | 1.000000 |
| channel_normal_300 / B-3 FP16 | 无匹配 | 0.479771 |
| channel_normal_300 / B-3 INT8 | 参考未检出 | 0.966023 |

本轮与 M2 原始结论一致，保留模型仍漏检盆栽，办公桌框与 FP16 的 IoU 为 0.473892。最佳新候选同样漏检盆栽，办公桌置信度从 0.282 升至 0.286，IoU 小幅升至 0.479771，框的右边界约为 727 像素，FP16 约为 1,449 像素。 [置信度、坐标与 IoU](../../outputs/edgevision-m6-part-b/m2-recheck/comparison.json)

#### 双板门禁与清理

两板六组配置、构建和 `ctest --output-on-failure` 均退出 0，各组 0 警告、11/11 通过。4 使用 `EV_BUILD_RK3588=ON`，1N 使用 `EV_BUILD_RK3588=OFF`。两板均设置 `EV_BUILD_CAPTURE=ON EV_BUILD_IPC=ON EV_BUILD_TESTS=ON` 和 `-Wall -Wextra -Werror`。Release 关闭两种 sanitizer，ASan/LSan 与 Full TSan 分别在 Debug 构建启用。ASan/LSan 额外使用 `-fno-pie -no-pie`、`CMAKE_POSITION_INDEPENDENT_CODE=OFF`、`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1`、`LSAN_OPTIONS=exitcode=23`。Full TSan 使用 `TSAN_OPTIONS=halt_on_error=1:exitcode=66`。 [完整命令与退出码](../../outputs/edgevision-m6-part-b/stage-b3-verification.log) · [4 构建和 CTest](../../outputs/edgevision-m6-part-b/4/evidence/) · [1N 构建和 CTest](../../outputs/edgevision-m6-part-b/1n/evidence/)

4 号板的 NPU governor / cur_freq 在测试前为 `rknpu_ondemand` / `1000000000 Hz`，测试时为 `performance` / `1000000000 Hz`，退出 trap 恢复为 `rknpu_ondemand` / `1000000000 Hz`。两板及推荐模型复核的 SSH 会话均退出 0，临时目录已删除，残留进程为 0，`authorized_keys` 的 SHA-256 一致。 [NPU governor 日志](../../outputs/edgevision-m6-part-b/4/evidence/npu-governor.log) · [4 清理](../../outputs/edgevision-m6-part-b/4/stage-b3-ssh-session-cleanup.log) · [1N 清理](../../outputs/edgevision-m6-part-b/1n/stage-b3-ssh-session-cleanup.log) · [复核清理](../../outputs/edgevision-m6-part-b/m2-recheck/stage-b3-ssh-session-cleanup.log)

### 6.3 带宽与逐层画像

Board 4 的 RKNN Runtime 为 `1.5.0 (e6fe0c678@2023-05-25T08:09:20)`，NPU 驱动为 `0.9.8`。`/lib/librknnrt.so` 的 SHA-256 和模型、输入帧核验均留档。三条模型为 `models/yolov8n_fp16.rknn`、`models/yolov8n_i8.rknn`、`models/.cache/m6_part_b/hybrid_head_outputs/hybrid_head_outputs.rknn`。全部使用同一 `m2_sample.nv12`。 [Runtime 加载与哈希](../../outputs/edgevision-m6-part-c/4/runtime-library.log) · [三模型 manifest 核查](../../outputs/edgevision-m6-part-c/model-sha256.log) · [板端校验](../../outputs/edgevision-m6-part-c/4/input-sha256.log)

**DMC 可控，执行场景 A。** 从可用表选择最低、上中位和最高频率 528、1560、1848 MHz。以 NPU 1000 MHz 扫 DMC，再固定 DMC 1848 MHz 扫 NPU 300、700、1000 MHz。两组均用 `performance` 和相等的 min/max 锁频，通过运行前、中、后采样核对。最高 DMC / 最高 NPU 数据在两组曲线共用。 [只读探测](../../outputs/edgevision-m6-part-c/4/devfreq-probe.log) · [运行与恢复](../../outputs/edgevision-m6-part-c/4/devfreq-restore.log)

- **FP16 的运行阶段更敏感于 DDR。** DMC 528 → 1848 MHz 时 `run_ms` 由 246.386 降至 112.442（−54.36%），POOL3 由 9.821 升至 24.521 FPS。固定 1848 MHz DMC 时，NPU 300 → 1000 MHz 的 `run_ms` 降幅为 40.18%。逐层的 SDK 周期启发式把 70.73% 的 NPU 时间归为偏访存。`/model.0` 的 `exSwish` 为最慢 NPU 行，占 3.15%。`rknn_run` 包含 Runtime 工作，两个实验提供对时钟的敏感度，无法从墙钟时间反解精确的算力或带宽占比。 [DMC 低](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-m2_fp16.core0.log) · [NPU 低](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-m2_fp16.core0.log) · [共同高频点](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.core0.log) · [逐层数据](../../outputs/edgevision-m6-part-c/4/top15.json)
- **INT8 与混合模型的运行阶段更敏感于 NPU。** 两者的 `run_ms` 随 NPU 300 → 1000 MHz 分别下降 60.51% 和 61.61%，随 DMC 528 → 1848 MHz 分别下降 21.86% 和 26.83%。POOL3 仍显著受 DMC 影响，同一 DMC 区间分别提升 59.95% 和 57.43%。在单核 INT8 中，首个卷积为偏访存（约 30.85 ops/B），`/model.22/cv3.0/cv3.0.1/conv/Conv` 为偏计算（约 681.61 ops/B）。两者都属于同一个模型，不能给整个模型的每层赋同一瓶颈。 [扫频数据](../../outputs/edgevision-m6-part-c/4/frequency-sweep.csv) · [敏感度](../../outputs/edgevision-m6-part-c/4/sensitivity.csv) · [逐层数据](../../outputs/edgevision-m6-part-c/4/top15.json)
- **FP16 输出扩宽是可独立削减的成本。** 历史 `20.814 ms` 是 M2 实测。Part C 的固定高频 A/B 中，默认 FP16 输出 `12.941 ms = 8.167 ms` 原始路径 + `4.774 ms` FP32 请求净开销。FP16 `output + post` 从 13.579 降至 9.944 ms，同时该次 raw 跑分 `run_ms` 增加 8.758 ms，整条流水线 FPS 从 7.919 降至 7.607。混合模型默认 `10.786 ms = 5.467 ms` 原始路径 + `5.319 ms` 净开销，`output + post` 从 12.440 降至 7.376 ms。两次 A/B 的框和置信度在打印精度内一致。这些数值来自固定高频的单次串行 A/B，以阶段差值归因，历史点的 20.814 ms 无法按同一比例回推。 [M2 FP16](../../outputs/edgevision-m2-review/review-fp16-dma.log) · [Part C A/B](../../outputs/edgevision-m6-part-c/4/want-float-ab.json)
- **INT8 输出及混合输出的差别。** `m2_i8` 保持 1,218,000 B 的原始 INT8 输出，Part C DMC 三点的 `output_ms` 为 2.925、2.922、2.946。全 FP16 原始输出为 2,436,000 B，默认 FP32 扩至 4,872,000 B。Part B `hybrid_head_outputs` 只有三个框分布张量（537,600 个元素）以 FP16 输出，其余保持 INT8，默认仍须扩宽这三个张量，总逻辑输出为 2,830,800 B，历史耗时 9.973 ms。Part C 的 10.786 → 5.467 ms 对照量化了这个 SDK 路径的增量。张量大小为逻辑字节，`output_ms` 中仍含布局搬运和 Runtime 开销。 [INT8 原文](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_i8.core0.log) · [Part B 混合输出属性](../../outputs/edgevision-m6-part-b/4/evidence/bench/hybrid_head_outputs.core0.log) · [Part C 混合 A/B](../../outputs/edgevision-m6-part-c/4/want-float-ab.json)

#### 逐层耗时 Top 15

每个模型按 NPU 行的 `Time(us)` 降序，百分比的分母为该模型全部 NPU 行时间之和。 `RKNN_FLAG_COLLECT_PERF_MASK` 改变总运行时间，绝对延迟使用后文关闭采集的跑分。表中逻辑字节是输入、输出和列出的权重各计一次，按行 dtype 粗算。SDK RW 另以 KB × 1024 换算。卷积按 2 ops/MAC 估算强度，融合操作、对齐、缓存、重复搬运和混合位宽可改变实际值。SDK DDR/NPU 周期比 ≥1.25 标为偏访存，NPU/DDR ≥1.25 标为偏计算，其余有有效周期的行标为混合。 [Top-15 CSV](../../outputs/edgevision-m6-part-c/4/top15.csv) · [完整 JSON](../../outputs/edgevision-m6-part-c/4/top15.json)

**`m2_fp16`** 有 158 个 NPU 行，逐层采集时间合计 50523 µs。 [采集原文](../../outputs/edgevision-m6-part-c/4/perf_detail/m2_fp16.txt)

| 排名 / ID | 算子 | 张量 | µs | 占比 % | 逻辑 I/O + 权重 B | SDK RW B | ops/B | 倾向 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 / 3 | exSwish | `exSwish:/model.0/act/Sigmoid_2swish` | 1594 | 3.15 | 6553600 | 5027133 | — | 偏访存 |
| 2 / 2 | Conv | `Conv:/model.0/conv/Conv` | 1258 | 2.49 | 5735296 | 19679119 | 15.43 | 偏访存 |
| 3 / 153 | Conv | `Conv:/model.22/cv3.0/cv3.0.1/conv/Conv` | 1111 | 2.20 | 2163360 | 6162319 | 340.80 | 偏计算 |
| 4 / 5 | exSwish | `exSwish:/model.1/act/Sigmoid_2swish` | 851 | 1.68 | 3276800 | 3284132 | — | 偏访存 |
| 5 / 7 | exSwish | `exSwish:/model.2/cv1/act/Sigmoid_2swish` | 831 | 1.64 | 3276800 | 3278049 | — | 偏访存 |
| 6 / 16 | exSwish | `exSwish:/model.2/cv2/act/Sigmoid_2swish` | 831 | 1.64 | 3276800 | 2552003 | — | 偏访存 |
| 7 / 151 | Conv | `Conv:/model.22/cv3.0/cv3.0.0/conv/Conv` | 803 | 1.59 | 1935520 | 6162319 | 304.74 | 偏计算 |
| 8 / 4 | Conv | `Conv:/model.1/conv/Conv` | 750 | 1.48 | 4924480 | 9848719 | 47.91 | 偏访存 |
| 9 / 146 | Conv | `Conv:/model.22/cv2.0/cv2.0.0/conv/Conv` | 688 | 1.36 | 1712256 | 4933519 | 275.58 | 偏计算 |
| 10 / 148 | Conv | `Conv:/model.22/cv2.0/cv2.0.1/conv/Conv` | 676 | 1.34 | 1712256 | 4933519 | 275.58 | 偏计算 |
| 11 / 152 | exSwish | `exSwish:/model.22/cv3.0/cv3.0.0/act/Sigmoid_2swish` | 646 | 1.28 | 2048000 | 2270884 | — | 偏访存 |
| 12 / 154 | exSwish | `exSwish:/model.22/cv3.0/cv3.0.1/act/Sigmoid_2swish` | 646 | 1.28 | 2048000 | 2063964 | — | 偏访存 |
| 13 / 89 | exSwish | `exSwish:/model.15/cv1/act/Sigmoid_2swish` | 551 | 1.09 | 1638400 | 1639649 | — | 偏访存 |
| 14 / 147 | exSwish | `exSwish:/model.22/cv2.0/cv2.0.0/act/Sigmoid_2swish` | 549 | 1.09 | 1638400 | 1777787 | — | 偏访存 |
| 15 / 149 | exSwish | `exSwish:/model.22/cv2.0/cv2.0.1/act/Sigmoid_2swish` | 547 | 1.08 | 1638400 | 1649756 | — | 偏访存 |

**`m2_i8`** 有 98 个 NPU 行，逐层采集时间合计 17166 µs。 [采集原文](../../outputs/edgevision-m6-part-c/4/perf_detail/m2_i8.txt)

| 排名 / ID | 算子 | 张量 | µs | 占比 % | 逻辑 I/O + 权重 B | SDK RW B | ops/B | 倾向 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 / 2 | ConvExSwish | `Conv:/model.0/conv/Conv` | 2012 | 11.72 | 2867648 | 2571172 | 30.85 | 偏访存 |
| 2 / 3 | ConvExSwish | `Conv:/model.1/conv/Conv` | 728 | 4.24 | 2462240 | 1692508 | 95.82 | 偏计算 |
| 3 / 6 | ConvExSwish | `Conv:/model.2/m.0/cv1/conv/Conv` | 661 | 3.85 | 821520 | 1271613 | 143.59 | 混合 |
| 4 / 100 | ConvExSwish | `Conv:/model.22/cv3.0/cv3.0.1/conv/Conv` | 584 | 3.40 | 1081680 | 1168189 | 681.61 | 偏计算 |
| 5 / 4 | ConvExSwish | `Conv:/model.2/cv1/conv/Conv` | 558 | 3.25 | 1639456 | 1639649 | 31.98 | 偏访存 |
| 6 / 10 | ConvExSwish | `Conv:/model.2/cv2/conv/Conv` | 517 | 3.01 | 2049568 | 1310556 | 38.37 | 偏访存 |
| 7 / 7 | ConvExSwish | `Conv:/model.2/m.0/cv2/conv/Conv` | 472 | 2.75 | 821520 | 1229425 | 143.59 | 混合 |
| 8 / 101 | ConvSigmoid | `Conv:/model.22/cv3.0/cv3.0.2/Conv` | 429 | 2.50 | 1030480 | 1031168 | 79.50 | 混合 |
| 9 / 99 | ConvExSwish | `Conv:/model.22/cv3.0/cv3.0.0/conv/Conv` | 412 | 2.40 | 967760 | 1232189 | 609.47 | 偏计算 |
| 10 / 57 | ConvExSwish | `Conv:/model.15/cv1/conv/Conv` | 312 | 1.82 | 1650752 | 820449 | 95.28 | 偏计算 |
| 11 / 96 | ConvExSwish | `Conv:/model.22/cv2.0/cv2.0.1/conv/Conv` | 290 | 1.69 | 856128 | 825405 | 551.15 | 偏计算 |
| 12 / 21 | ConvExSwish | `Conv:/model.4/cv2/conv/Conv` | 285 | 1.66 | 1237056 | 728637 | 84.76 | 偏计算 |
| 13 / 95 | ConvExSwish | `Conv:/model.22/cv2.0/cv2.0.0/conv/Conv` | 285 | 1.66 | 856128 | 901693 | 551.15 | 偏计算 |
| 14 / 11 | ConvExSwish | `Conv:/model.3/conv/Conv` | 280 | 1.63 | 1247296 | 858685 | 189.15 | 偏计算 |
| 15 / 62 | ConvExSwish | `Conv:/model.15/cv2/conv/Conv` | 279 | 1.63 | 1030208 | 589373 | 76.34 | 偏计算 |

**`hybrid_head_outputs`** 有 110 个 NPU 行，逐层采集时间合计 21259 µs。 [采集原文](../../outputs/edgevision-m6-part-c/4/perf_detail/hybrid_head_outputs.txt)

| 排名 / ID | 算子 | 张量 | µs | 占比 % | 逻辑 I/O + 权重 B | SDK RW B | ops/B | 倾向 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 / 2 | ConvExSwish | `Conv:/model.0/conv/Conv` | 1946 | 9.15 | 2867648 | 2571172 | 30.85 | 偏访存 |
| 2 / 4 | ConvExSwish | `Conv:/model.2/cv1/conv/Conv` | 836 | 3.93 | 1639456 | 1639649 | 31.98 | 偏访存 |
| 3 / 109 | ConvExSwish | `Conv:/model.22/cv3.0/cv3.0.1/conv/Conv` | 621 | 2.92 | 1081680 | 3585249 | 681.61 | 偏计算 |
| 4 / 3 | ConvExSwish | `Conv:/model.1/conv/Conv` | 612 | 2.88 | 2462240 | 1692508 | 95.82 | 偏计算 |
| 5 / 10 | ConvExSwish | `Conv:/model.2/cv2/conv/Conv` | 532 | 2.50 | 2049568 | 1310556 | 38.37 | 偏访存 |
| 6 / 6 | ConvExSwish | `Conv:/model.2/m.0/cv1/conv/Conv` | 471 | 2.22 | 821520 | 1271613 | 143.59 | 混合 |
| 7 / 7 | ConvExSwish | `Conv:/model.2/m.0/cv2/conv/Conv` | 471 | 2.22 | 821520 | 1229425 | 143.59 | 混合 |
| 8 / 108 | ConvExSwish | `Conv:/model.22/cv3.0/cv3.0.0/conv/Conv` | 450 | 2.12 | 967760 | 1232189 | 609.47 | 偏计算 |
| 9 / 105 | exDataConvert | `exDataConvert:/model.22/cv2.0/cv2.0.1/act/Mul_output_0__cvt_int8_float16` | 407 | 1.91 | 819200 | 1649756 | — | 偏访存 |
| 10 / 57 | ConvExSwish | `Conv:/model.15/cv1/conv/Conv` | 386 | 1.82 | 1650752 | 820449 | 95.28 | 偏计算 |
| 11 / 11 | ConvExSwish | `Conv:/model.3/conv/Conv` | 342 | 1.61 | 1247296 | 858685 | 189.15 | 偏计算 |
| 12 / 112 | Sigmoid | `Sigmoid:/model.22/Sigmoid` | 342 | 1.61 | 2048000 | 1536625 | — | 偏访存 |
| 13 / 62 | ConvExSwish | `Conv:/model.15/cv2/conv/Conv` | 340 | 1.60 | 1030208 | 589373 | 76.34 | 偏计算 |
| 14 / 104 | ConvExSwish | `Conv:/model.22/cv2.0/cv2.0.1/conv/Conv` | 332 | 1.56 | 856128 | 2868449 | 551.15 | 偏计算 |
| 15 / 12 | ConvExSwish | `Conv:/model.4/cv1/conv/Conv` | 319 | 1.50 | 823360 | 820449 | 63.68 | 偏访存 |

#### DDR/NPU 独立扫频

所有测量关闭逐层采集。CORE_0 预热 5 次后计时 300 次，P50/P99 按 nearest rank，延迟单位 ms。POOL3 预热 15 帧后处理 500 帧，进程 CPU 可超过 100%。DMC 扫频固定 NPU，NPU 扫频固定最高 DMC。同一最高频点共用原始跑分。 [逐点 CSV](../../outputs/edgevision-m6-part-c/4/frequency-sweep.csv) · [时钟采样](../../outputs/edgevision-m6-part-c/4/devfreq-restore.log) · [频率曲线](../../outputs/edgevision-m6-part-c/bandwidth-profile.png)

| 变量 | MHz | 模型 | input | run | output | infer | P50 | P99 | post | POOL3 FPS | CPU % | 日志 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DMC | 528 | `hybrid_head_outputs` | 0.000 | 28.027 | 9.921 | 37.949 | 37.222 | 46.782 | 1.614 | 58.147 | 101.424 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-hybrid_head_outputs.pool3.log) |
| DMC | 1560 | `hybrid_head_outputs` | 0.000 | 21.033 | 10.365 | 31.398 | 31.565 | 38.635 | 1.614 | 88.922 | 125.378 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-hybrid_head_outputs.pool3.log) |
| DMC | 1848 | `hybrid_head_outputs` | 0.000 | 20.508 | 10.757 | 31.265 | 31.705 | 38.572 | 1.702 | 91.542 | 126.497 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-hybrid_head_outputs.pool3.log) |
| DMC | 528 | `m2_fp16` | 0.000 | 246.386 | 15.575 | 261.960 | 262.431 | 273.145 | 1.339 | 9.821 | 223.221 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-m2_fp16.pool3.log) |
| DMC | 1560 | `m2_fp16` | 0.000 | 116.465 | 14.251 | 130.715 | 131.044 | 156.649 | 0.759 | 22.731 | 194.490 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-m2_fp16.pool3.log) |
| DMC | 1848 | `m2_fp16` | 0.000 | 112.442 | 13.196 | 125.637 | 125.081 | 180.116 | 0.641 | 24.521 | 191.853 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.pool3.log) |
| DMC | 528 | `m2_i8` | 0.000 | 25.575 | 2.925 | 28.499 | 28.376 | 33.875 | 2.134 | 75.000 | 84.098 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-528000000-m2_i8.pool3.log) |
| DMC | 1560 | `m2_i8` | 0.000 | 20.557 | 2.922 | 23.480 | 23.194 | 30.664 | 2.144 | 115.005 | 92.218 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1560000000-m2_i8.pool3.log) |
| DMC | 1848 | `m2_i8` | 0.000 | 19.984 | 2.946 | 22.930 | 22.900 | 28.261 | 2.173 | 119.959 | 92.807 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_i8.pool3.log) |
| NPU | 300 | `hybrid_head_outputs` | 0.000 | 53.414 | 11.335 | 64.750 | 65.117 | 72.219 | 1.808 | 44.695 | 80.904 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-hybrid_head_outputs.pool3.log) |
| NPU | 700 | `hybrid_head_outputs` | 0.000 | 26.329 | 9.742 | 36.071 | 35.642 | 44.887 | 1.514 | 80.404 | 112.612 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-hybrid_head_outputs.pool3.log) |
| NPU | 1000 | `hybrid_head_outputs` | 0.000 | 20.508 | 10.757 | 31.265 | 31.705 | 38.572 | 1.702 | 91.542 | 126.497 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-hybrid_head_outputs.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-hybrid_head_outputs.pool3.log) |
| NPU | 300 | `m2_fp16` | 0.000 | 187.962 | 18.256 | 206.218 | 193.350 | 288.175 | 0.945 | 14.744 | 153.555 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-m2_fp16.pool3.log) |
| NPU | 700 | `m2_fp16` | 0.000 | 122.834 | 15.140 | 137.974 | 136.280 | 202.739 | 0.812 | 22.918 | 179.094 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-m2_fp16.pool3.log) |
| NPU | 1000 | `m2_fp16` | 0.000 | 112.442 | 13.196 | 125.637 | 125.081 | 180.116 | 0.641 | 24.521 | 191.853 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_fp16.pool3.log) |
| NPU | 300 | `m2_i8` | 0.000 | 50.608 | 3.159 | 53.767 | 53.303 | 59.079 | 2.377 | 53.649 | 54.665 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-300000000-m2_i8.pool3.log) |
| NPU | 700 | `m2_i8` | 0.000 | 24.869 | 2.781 | 27.651 | 27.879 | 33.750 | 2.068 | 98.838 | 81.183 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/npu-700000000-m2_i8.pool3.log) |
| NPU | 1000 | `m2_i8` | 0.000 | 19.984 | 2.946 | 22.930 | 22.900 | 28.261 | 2.173 | 119.959 | 92.807 | [CORE](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_i8.core0.log) · [POOL](../../outputs/edgevision-m6-part-c/4/sweep/dmc-1848000000-m2_i8.pool3.log) |

最低 → 最高频率的各项相对变化为 `(high / low − 1) × 100%`。绑定 DMA-BUF 后 `input_ms` 在两端均为 0，百分比无定义。CPU 变化用百分点。 [敏感度 CSV](../../outputs/edgevision-m6-part-c/4/sensitivity.csv)

| 变量 | 模型 | input % | run % | output % | infer % | P50 % | P99 % | post % | FPS % | CPU pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DMC | `m2_fp16` | — | -54.36 | -15.27 | -52.04 | -52.34 | -34.06 | -52.13 | 149.68 | -31.37 |
| DMC | `m2_i8` | — | -21.86 | 0.72 | -19.54 | -19.30 | -16.57 | 1.83 | 59.95 | 8.71 |
| DMC | `hybrid_head_outputs` | — | -26.83 | 8.43 | -17.61 | -14.82 | -17.55 | 5.45 | 57.43 | 25.07 |
| NPU | `m2_fp16` | — | -40.18 | -27.72 | -39.08 | -35.31 | -37.50 | -32.17 | 66.31 | 38.30 |
| NPU | `m2_i8` | — | -60.51 | -6.74 | -57.35 | -57.04 | -52.16 | -8.58 | 123.60 | 38.14 |
| NPU | `hybrid_head_outputs` | — | -61.61 | -5.10 | -51.71 | -51.31 | -46.59 | -5.86 | 104.81 | 45.59 |

| 模型 | 偏访存时间 % | 偏计算时间 % | 混合时间 % | 未知时间 % |
| --- | --- | --- | --- | --- |
| `m2_fp16` | 70.73 | 23.14 | 6.13 | 0.00 |
| `m2_i8` | 41.33 | 48.75 | 9.91 | 0.00 |
| `hybrid_head_outputs` | 47.50 | 45.98 | 6.52 | 0.00 |

#### `want_float` A/B

同一帧、CORE_0、300 次、相同时钟，逐层采集关闭。`raw` 仅改变 Runtime 报告为 FP16 的输出张量。净转换成本为默认 `output_ms` 减去 raw `output_ms`，包含 SDK 路径的其他差异。原始路径留下搬运、布局转换、同步和固定开销，单独转换函数未插桩。检测匹配按同类一对一选择最高 IoU，置信度与坐标精度为日志打印的 3 位小数。 [逐框比较 JSON](../../outputs/edgevision-m6-part-c/4/want-float-ab.json)

| 模型 | 默认 output / post | raw output / post | SDK 净额外 ms（占 output） | output + post 默认 → raw | 检测数（默认/raw） | 最低 IoU / 最大置信度差 | 原始日志 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `m2_fp16` | 12.941 / 0.638 | 8.167 / 1.777 | 4.774 (36.9%) | 13.579 → 9.944 | 8/8 | 1.000000 / 0.000 | [默认](../../outputs/edgevision-m6-part-c/4/want-float/m2_fp16.default.log) · [raw](../../outputs/edgevision-m6-part-c/4/want-float/m2_fp16.raw.log) |
| `hybrid_head_outputs` | 10.786 / 1.654 | 5.467 / 1.909 | 5.319 (49.3%) | 12.440 → 7.376 | 5/5 | 1.000000 / 0.000 | [默认](../../outputs/edgevision-m6-part-c/4/want-float/hybrid_head_outputs.default.log) · [raw](../../outputs/edgevision-m6-part-c/4/want-float/hybrid_head_outputs.raw.log) |

#### 双板门禁与清理

双板 `EV_BUILD_CAPTURE=ON EV_BUILD_IPC=ON EV_BUILD_TESTS=ON`，编译均用 `-Wall -Wextra -Werror`。Release 使用 `CMAKE_BUILD_TYPE=Release`，两种 sanitizer 各自使用 Debug。ASan/LSan 额外使用 `-fno-pie -no-pie`、`CMAKE_POSITION_INDEPENDENT_CODE=OFF`、`ASAN_OPTIONS=detect_leaks=1:halt_on_error=1`、`LSAN_OPTIONS=exitcode=23`。Full TSan 使用 `TSAN_OPTIONS=halt_on_error=1:exitcode=66`。

| 板 | EV_BUILD_RK3588 | 模式 | configure/build/CTest exit | 警告 | CTest | 证据 |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | ON | release | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/4/release-configure.log) · [build](../../outputs/edgevision-m6-part-c/4/release-build.log) · [ctest](../../outputs/edgevision-m6-part-c/4/release-ctest.log) |
| 4 | ON | asan | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/4/asan-configure.log) · [build](../../outputs/edgevision-m6-part-c/4/asan-build.log) · [ctest](../../outputs/edgevision-m6-part-c/4/asan-ctest.log) |
| 4 | ON | tsan | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/4/tsan-configure.log) · [build](../../outputs/edgevision-m6-part-c/4/tsan-build.log) · [ctest](../../outputs/edgevision-m6-part-c/4/tsan-ctest.log) |
| 1n | OFF | release | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/1n/release-configure.log) · [build](../../outputs/edgevision-m6-part-c/1n/release-build.log) · [ctest](../../outputs/edgevision-m6-part-c/1n/release-ctest.log) |
| 1n | OFF | asan | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/1n/asan-configure.log) · [build](../../outputs/edgevision-m6-part-c/1n/asan-build.log) · [ctest](../../outputs/edgevision-m6-part-c/1n/asan-ctest.log) |
| 1n | OFF | tsan | 0/0/0 | 0 | 11/11 (100%) | [configure](../../outputs/edgevision-m6-part-c/1n/tsan-configure.log) · [build](../../outputs/edgevision-m6-part-c/1n/tsan-build.log) · [ctest](../../outputs/edgevision-m6-part-c/1n/tsan-ctest.log) |

所有 37 次板端推理命令退出 0。Board 4 CLI 帮助退出 0，缺少 `--perf-detail` 路径和与 `--pool 3` 同用均按预期退出 1。 [推理命令及退出码](../../outputs/edgevision-m6-part-c/verification-commands.md) · [CLI 校验](../../outputs/edgevision-m6-part-c/4/cli-validation.log)

| Board 4 节点 | 实验前 governor / cur / min / max（MHz） | 实验中 | 退出 trap 后 governor / cur / min / max（MHz） |
| --- | --- | --- | --- |
| `dmc` | `dmc_ondemand` / 528 / 528 / 1848 | `performance` / 528、1560、1848 三点，`cur=min=max` | `dmc_ondemand` / 528 / 528 / 1848 |
| `fdab0000.npu` | `rknpu_ondemand` / 1000 / 300 / 1000 | `performance` / 300、700、1000 三点，`cur=min=max` | `rknpu_ondemand` / 1000 / 300 / 1000 |

两板 SSH 会话均退出 0。`workspace_removed=yes`、`residual_process_count=0`、`authorized_keys_unchanged=yes`。复核读数中，两板所有探测节点的 governor、min/max、cur 均与只读探测一致。在 Board 4 用普通文件模拟 devfreq，实际触发正常退出、命令故障、SIGINT、SIGTERM，对应退出 0、1、130、143，四次均恢复到模拟初态，测试工作目录已删除。 [Board 4 恢复](../../outputs/edgevision-m6-part-c/4/devfreq-restore.log) · [恢复 trap 模拟](../../outputs/edgevision-m6-part-c/4/devfreq-trap-mock.log) · [4 清理](../../outputs/edgevision-m6-part-c/4/final-cleanup.log) · [1N 清理](../../outputs/edgevision-m6-part-c/1n/final-cleanup.log)
