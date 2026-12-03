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

## 5. 稳定性压测记录（M5 填写）

* **压测时长**：___ 小时
* **初始 RSS 内存**：___ MB → **结束 RSS 内存**：___ MB（判断是否存在内存泄漏）
* **最高 SoC 温度**：___ ℃（是否触发降频）
* **ASan / Valgrind 排查记录**：（记录发现并修复的典型 Bug）
* **M2 评审建议（非阻塞）**：M5 前补采至少 100 张 IMX415 实拍校准图，试验混合量化，复核低置信度盆栽和办公桌框的表现。
