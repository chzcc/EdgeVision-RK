# EdgeVision-RK M2 排障复盘与面试讲解

**Version 1.0.0** · EdgeVision-RK · 实测记录 2026-12-01 至 2026-12-02

## 阅读与素材标记

`[SPEC]` 标记可核对的工程事实，`[BUG]` 记录已复现的问题和修复，`[NOTE]` 补充推理过程与练习，`[?]` 标记仍缺证据的解释。每个案例包含第一手证据、定位步骤、修复和验收，可以独立放进教学网站。文件末尾有面试问答、动手练习和素材索引。

## 1. 先看清 M2 的数据流

**[SPEC]**
M2 在鲁班猫 1N 上采集 IMX415 实拍 NV12，在鲁班猫 4 的 RK3588S 上完成单核 YOLOv8n 推理。首轮以同一帧跑 500 次，评审复测以同一帧和同一模型跑 200 次，两轮都先预热 5 次。

```mermaid
flowchart LR
    A["1N · V4L2 实拍 NV12"] --> B["固定帧 · 尺寸、步长、哈希"]
    B --> C["鲁班猫 4 · RGA 缩放与色彩转换"]
    C --> D["640×640 RGB888 · 灰边与坐标元数据"]
    D --> E["RKNN · CORE_0 · 三尺度输出"]
    E --> F["CPU · 置信度筛选、DFL、NMS"]
    F --> G["原图坐标、带框 JPG、分段耗时"]
```

| 边界 | 先验证什么 | 对应实现 |
| --- | --- | --- |
| 采集 → 原始文件 | V4L2 实际协商格式、stride、单帧字节数和传输哈希 | [采集模块](../src/capture/v4l2_camera.cpp) |
| NV12 → RGB888 | 内容区比例、色彩范围、灰边、DMA 缓冲与同步 | [RGA 预处理](../src/preprocess/rga_processor.cpp) |
| RGB888 → RKNN 张量 | SDK 版本、输入布局、输出形状、量化参数和阶段耗时 | [RKNN 推理模块](../src/inference/rknn_detector.cpp) |
| 输出张量 → 检测框 | 各筛选阶段的候选数、框是否回到原图、相同输入的框是否一致 | [YOLO 后处理](../src/inference/yolo_postprocess.cpp) |

**[NOTE]**
遇到花屏时先导出 RGA 的 RGB 缓冲。RGB 已有问题时查输入布局、颜色与 RGA。RGB 正常时再查 RKNN 的输入描述和后处理坐标。固定原始帧之后，连拍场景、曝光和被摄物移动就不会干扰比较。

## 2. 环境与构建

### 2.1 SSH 超时、主机身份和登录认证是三个阶段

**[BUG]**
**现象** 初次连接两板管理地址超时。网络恢复后，1N 返回认证失败，鲁班猫 4 提示本机缺少可信主机指纹。  
**定位** 先确认本机路由、TCP 22 和 SSH 握手。1N 已有可信指纹，因此能将问题收敛到登录认证。登录 1N 后，从直连网口读取鲁班猫 4 的 ED25519 指纹，与管理网地址返回的指纹核对一致。  
**处理** 先验证目标主机身份，再使用已有授权登录。板端能读取实际 `/lib/librknnrt.so`、相机节点和构建工具后，开始实机诊断。 [板端环境记录](ENV_REPORT.md)

| 终端现象 | 目前掌握的证据 | 下一步 |
| --- | --- | --- |
| `Connection timed out` | 尚未建立完整连接 | 查地址、路由、邻居、供电、链路和目标端口 |
| `Host key verification failed` | 已进入主机身份校验 | 与可信渠道提供的指纹比对 |
| `Permission denied (publickey,password)` | SSH 已走到认证阶段 | 核对登录用户及已授权认证方式 |

可在 Windows 用 `Test-NetConnection <host> -Port 22` 检查 TCP，在 Linux 用 `ip route get <host>` 看实际出接口，再用 `ssh -v <user>@<host>` 判断协议卡在哪一阶段。独立核对指纹的可信方式之一是从板端控制台读取 `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`。

### 2.2 主机上能导出模型，板端仍要确认 SDK 契约

**[SPEC]**
实机上 `/lib/librknnrt.so` 的 API 为 `1.5.0 (e6fe0c678@2023-05-25T08:09:20)`，NPU 驱动为 `0.9.8`。验收头文件取自 Rockchip RKNPU2 `v1.5.0`，两份验收模型由 Toolkit2 `1.5.0+1fa95b5c` 导出。 [环境报告](ENV_REPORT.md) · [官方 RKNN C API](https://github.com/airockchip/rknpu2/blob/v1.5.0/runtime/RK3588/Linux/librknn_api/include/rknn_api.h)

**[NOTE]**
板卡暂时不可达时，Toolkit2 2.3.2 生成的模型和参考头文件用于主机侧验证。接入实机后，先对板载库执行 `strings` 找版本线索，再用成功初始化的模型调用 `rknn_query(..., RKNN_QUERY_SDK_VERSION, ...)`，读取实际 API 和驱动版本。两次观察互相印证后才确定验收组合。2.3.2 模型没有在该旧 Runtime 上执行兼容性实验，因此这个案例只证明了匹配组合可用。

```bash
# 在鲁班猫 4 上检查板载库和可执行文件的链接路径
strings /lib/librknnrt.so | grep -i 'librknnrt version'
sha256sum /lib/librknnrt.so
ldd ./build-release/ev_infer_demo | grep -Ei 'rknn|rga'
```

诊断模型问题时顺序是版本 → 输入输出张量 → 实际推理。先记录 `fmt`、`type`、形状和 `zp/scale`，再决定如何解释字节。M2 的 ONNX 输入轴序是 NCHW，RKNN 图查询得到 NHWC，应用按 UINT8 NHWC 提交。解码接口支持六或九个输出张量，两份验收模型实际各有九个。代码按网格大小和通道数归组，张量名字和顺序只作为辅助信息。 [导出和复验命令](tasks/M2_RGA_AND_RKNN.md) · [板端张量日志](../../outputs/edgevision-m2-review/review-i8-dma.log)

### 2.3 Python 模块能导入，模型构建仍可能缺原生库

**[BUG]**
**现象** 在 Python 3.10 精简容器里，Toolkit2 1.5.0 能启动并加载 ONNX，构建 FP16 时在稀疏权重优化路径报 `ImportError: libgomp.so.1: cannot open shared object file`。  
**原因** Python 依赖已安装，但构建时加载的原生组件还依赖 GNU OpenMP 运行库，精简镜像缺少它。  
**修复** 在转换容器加入 Debian 的 `libgomp1`，保持相同 wheel、ONNX 和固定校准集重跑。FP16 和 INT8 均生成，板端两者均能推理。 [环境与依赖清单](tasks/M2_RGA_AND_RKNN.md)

遇到这类失败，先区分是 `import`、`load_onnx`、`build` 还是 `export_rknn` 报错。错误指向 `.so` 时，可以对 traceback 涉及的原生扩展执行 `ldd <extension.so>` 检查缺失项。验收时保留 ONNX、校准图及模型的 SHA-256。同配置复跑成功，但两次 RKNN 二进制哈希有变化，每次以当次生成的 manifest 绑定产物。

### 2.4 “构建成功”“跑了测试”“测试通过”分别核对

**[BUG]**
**现象** 鲁班猫 4 的 CMake/CTest 3.18.4 在源码目录执行带 `--test-dir` 的命令时打印 `No tests were found!!!`，退出码仍为 0。  
**原因** 当次 CTest 仍从源码目录查找测试，所用参数写法与板端工具版本不兼容。  
**修复** 进入构建目录运行，核对测试名单和数量。修正后鲁班猫 4 实际执行了 `common`、`queue`、`postprocess` 三项。

**[BUG]**
**现象** Debian 12 x86_64 容器中的默认 PIE ASan 构建在 `queue` 测试出现重复 `DEADLYSIGNAL`。  
**定位** 用只有 `int main() { return 0; }` 的最小 ASan 程序隔离业务代码。该容器的 `vm.mmap_rnd_bits` 为 32，默认 PIE 最小程序 20 次启动失败了 5 次。  
**处理** 容器单独使用 `-fno-pie` 编译和 `-no-pie` 链接后复验，三项单测各跑 5 次全部通过。双板仍按原配置执行 ASan，最终均为 3/3，ASan 与 LSan 报错 0。现有证据将现象收敛到该容器的 PIE ASan 启动条件，具体崩溃机制仍缺少进一步诊断。 [双板复测](ENV_REPORT.md) · [容器复验日志](../models/.cache/ctest-nopie.log)

```bash
# 鲁班猫 4 使用 ON，1N 使用 OFF
cmake -S . -B build-asan -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_FLAGS=-Werror \
  -DEV_BUILD_RK3588=ON -DEV_BUILD_TESTS=ON -DEV_ENABLE_ASAN=ON
cmake --build build-asan --parallel
(
  cd build-asan
  ctest -N
  ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 ctest --output-on-failure
)
```

主机准备阶段还遇到 CMake 可执行文件已安装、所选 Unix Makefiles 生成器对应的 `make` 缺失。先看配置失败的位置和原文，补齐生成器依赖后再做编译诊断。

## 3. 采集、图像布局和共享缓冲

### 3.1 历史 `/tmp` 样本缺失，重建可追溯的固定输入

**[BUG]**
**现象** 1N 上 M0/M1 记录的临时样帧目录已找不到，原先的推理对照缺少输入。  
**原因** 验收依赖临时目录里的样本，旧路径在本次复验中不可用。  
**处理** 通过 `/dev/video0` 重拍一张 IMX415 实拍帧，读取协商结果，并核对 1N 与鲁班猫 4 上收到的文件哈希。两端 SHA-256 相同，样本大小为 `3,110,400` 字节。 [采集记录](ENV_REPORT.md)

```bash
# 在 1N 上设置格式并读回实际结果，然后抓单帧
v4l2-ctl -d /dev/video0 \
  --set-fmt-video=width=1920,height=1080,pixelformat=NV12 --get-fmt-video
v4l2-ctl -d /dev/video0 --stream-mmap=4 --stream-skip=20 \
  --stream-count=1 --stream-to=m2_sample.nv12
wc -c m2_sample.nv12
sha256sum m2_sample.nv12
```

文件长度和哈希确认两端拿的是同一份字节。画面预览进一步验证原始字节能够按协商的尺寸和颜色范围正常解释。重复 200 次的是这个固定用例，适合比较处理性能和逐阶段结果。实时流吞吐与整套数据集的精度需要各自的测试。

### 3.2 NV12 的可见尺寸与内存步长必须配套

**[SPEC]**
M2 的帧是单块连续的全量程 NV12。Y 面行步长为 1920 字节，存储高度为 1080 行，UV 位于 Y 面之后。RGA 检查实际步长与缓冲容量，再按输入布局和目标布局调用 `imcheck`。 [RGA 代码](../src/preprocess/rga_processor.cpp) · [Rockchip 格式与对齐说明](https://github.com/airockchip/librga/blob/main/docs/Rockchip_Developer_Guide_RGA_EN.md#image-format-alignment-instructions)

```text
Y 平面大小  = 1920 × 1080      = 2,073,600 字节
UV 平面大小 = 2,073,600 ÷ 2    = 1,036,800 字节
NV12 总大小 = 3,110,400 字节

从缓冲起点计算 UV 偏移 = hor_stride × ver_stride
如果把 1080 行误填成 1088 行，偏移多 1920 × 8 = 15,360 字节
```

**[NOTE]**
行对齐的意思是让描述符合真实分配。改了 `ver_stride`，就改变了硬件寻找 UV 的位置。8 位 NV12 的 Y 行步长可按字节计算，RGB888 每个像素占三个字节，因此 RGB 缓冲容量要乘 3。上述 UV 偏移公式对应 M2 的连续平面布局。遇到分别存放各平面的格式时，应按各平面各自的描述寻址。

如果画面颜色不对，先核对 V4L2 的 `Quantization`、NV12 的 UV 顺序和步长。首轮 M2 的 OpenCV 对照用查找表把全量程数据映射到转换函数所用的范围，RGA 走对应的全量程转换。两个路径以同一帧做对照，CPU 的查表时间计入预处理耗时。这里的 1088 行是说明潜在错误的算例，M2 实机使用 1080 行并通过验图。

### 3.3 用中间图和坐标公式区分预处理错误与解码错误

**[SPEC]**
对于 `1920×1080 → 640×640`，内容缩放为 `640×360`，上、下各有 140 行灰边，RGA 实际输出逐通道校验为 114。后处理按实际缩放尺寸和偏移恢复坐标，再裁剪到原图范围。 [RGA 预览](../../outputs/edgevision-m2/rga_input.jpg) · [坐标与 NMS 单测](../tests/test_postprocess.cpp)

```text
原图 x = (模型 x - pad_x) / scale_x
原图 y = (模型 y - pad_y) / scale_y

本帧 pad_x = 0、pad_y = 140、scale_x = scale_y = 1/3
模型坐标 (320, 320) 对应原图坐标 (960, 540)
```

**[NOTE]**
RGA 中间图导出自预处理阶段的 RGB 缓冲，最终带框图是在原图像素上画框。检查两份图，可以判断是内容缩放不对，还是坐标逆变换不对。若所有框都偏同一个方向，先验 `pad_x/pad_y` 和缩放取整。若只有少数低置信度目标在两种模型上不同，则进一步看模型输出和阈值。单测要覆盖同类重叠被抑制、跨类别重叠保留、裁剪到边界，以及空结果。

### 3.4 有 DMA-BUF fd，RGA2 的填色仍可能失败

**[BUG]**
**现象** 评审版已经用 `rknn_create_mem` 分配 RGB 输入并完成 `rknn_set_io_mem` 绑定，但是首次 RGA `imfill` 返回错误。驱动日志给出了 `RGA_MMU unsupported memory larger than 4G` 和映射失败。  
**定位** 根据日志先区分分配、绑定、填灰和 `improcess`。失败发生在填灰。该轮填灰调度到 RGA2，RKNN 分配的页超出该核心的 32 位物理地址范围。日志指向缓冲的地址可达性，实际 RKNN 输入分配分别为 1,228,800 字节和 2,457,600 字节。  
**修复** 使用已映射的 RKNN 输入缓冲，在首次需要时由 CPU 填灰，DMA-BUF 同步包住这次 CPU 写入。后续正常处理由 RGA 同步写入内容区。同一个 fd 始终作为 RKNN 输入。 [板端复测](ENV_REPORT.md) · [Rockchip RGA FAQ](https://github.com/airockchip/librga/blob/main/docs/Rockchip_FAQ_RGA_EN.md) · [Linux DMA-BUF 文档](https://docs.kernel.org/driver-api/dma-buf.html)

```mermaid
flowchart TD
    A["初始化 · rknn_create_mem + rknn_set_io_mem"] --> B["灰边失效时 · CPU START → 填灰 → CPU END"]
    B --> C["逐帧 · RGA 同步写 RGB 内容区"]
    C --> D["RKNN 读取同一输入缓冲"]
    D --> E["取回输出并完成后处理"]
```

**[NOTE]**
这条路径有三个独立问题。第一是共享同一块内存，靠 fd 和实际格式、stride 对上。第二是 CPU 访问映射时的缓存一致性，靠 `DMA_BUF_IOCTL_SYNC` 的 START/END。第三是设备操作的完成顺序，示例使用同步 RGA，再启动 RKNN。缓冲仍有生命周期，销毁 RKNN 上下文前先释放它分配的输入，RGA 借用的描述也必须有效。

### 3.5 同一帧反复推理，无法排除陈旧画面

**[BUG]**
**现象** 首版在循环中每帧都给约 1.2 MB 的 RGB 画布填灰，相同画布的灰边被反复写入。  
**修复** 将灰边有效状态绑定到复用的目标缓冲。矩形或灰边值改变时重新填充，稳定条件下 RGA 每次只覆盖内容区。  
**验收** 四组 200 次复测均记录 `padding_fills=1`。同一共享输入交替写入实拍、灰帧、实拍，检出数依次为 **7 → 0 → 7**。修改几何和填充值分别触发一次重新填充，并读回灰边字节做校验。 [复用验证](../../outputs/edgevision-m2-review/reuse.log)

**[NOTE]**
这比对同一张图循环跑出相同结果更能证明共享缓冲在更新。测试一同时验证稳定布局只填一次。测试二验证内容区边界改变后，原本写过图像的区域能重新变成灰边。两种输入路径最终生成的 JPG 逐字节一致，也与原验收图一致。 [INT8 共享输入图](../../outputs/edgevision-m2-review/review-i8-dma.jpg) · [FP16 共享输入图](../../outputs/edgevision-m2-review/review-fp16-dma.jpg)

## 4. 性能定位

### 4.1 为什么 INT8 在 NPU 上更快，CPU 后处理却更慢

**[BUG]**
**现象** 初版 500 次测试中，INT8 推理段为 33.738 ms、FP16 为 136.097 ms。INT8 的后处理却为 9.488 ms，FP16 只有 1.459 ms。  
**定位** 先为各级过滤加计数，再用 `perf` 查热点。INT8 的 `score_sum` 放行了 8,012 个网格，只有 41 个通过置信阈值进入 DFL。指令采样的热点在 NCHW 分类分数的跨通道读取和比较。  
**修复** 逐通道连续读取，使用 16 位整数把最高分和类别排序一起求最大值，让编译器能向量化。保持同分优先选较低类别 ID，过整数阈值后才反量化。正式复测的后处理均值为 **2.100 ms**，各阶段计数和检测图一致。 [首次复现日志](../../outputs/edgevision-m2-review/baseline-profile.log) · [最终复测日志](../../outputs/edgevision-m2-review/review-i8-dma.log)

| 逐阶段计数 | FP16 | INT8 | 它能回答的问题 |
| --- | ---: | ---: | --- |
| 总网格 | 8,400 | 8,400 | 三个输出尺度的工作量是否对得上 |
| `score_sum` 放行 | 125 | 8,012 | 前置筛选是否足够有选择性 |
| 置信阈值放行 | 43 | 41 | 有多少候选会进入高成本 DFL |
| NMS 前 / 后 | 43 / 8 | 41 / 7 | 坐标有效性和 NMS 各滤掉了多少 |

**[NOTE]**
在 `80×80` 头里，NCHW 的一个类别平面有 6,400 个 INT8 元素。旧循环固定一个网格跨类别读数据，相邻两次类别读取相距 6,400 字节。INT8 前置筛选放行约 95.4% 的格子，旧循环理论上最多要在放行格子上执行约 64 万次分类比较。先怀疑 DFL 中 `exp` 很自然，但计数和采样都把主要注意力移向分类扫描。

旧版以 Release 优化和调试符号构建，保留栈帧指针。板端 `perf` 对原实现以 `cycles:u`、499 Hz 指定采样频率，记录 1,969 个样本。`YoloPostProcess::run` 占用户态周期采样的 **46.85%**，注释反汇编的热点落在跨通道的 `ldrsb` 和 `cmp` 附近。采样占比是该次进程用户态周期视图，缓存未命中率和单条指令的独立耗时需要其他指标验证。 [perf 汇总](../../outputs/edgevision-m2-review/baseline-perf-report.txt) · [反汇编与指令采样](../../outputs/edgevision-m2-review/baseline-perf-annotate.txt)

板端 `perf` 命令起初只有封装脚本，实际 `perf_5.10` 缺失。镜像源的候选包还返回了 404。按已知板端 APT 索引的 SHA-256 核对 Debian arm64 包，用 `dpkg-deb -x` 解到临时目录，`ldd` 找到了缺失的 `libopencsd_c_api.so.0`。补上匹配依赖后，用临时目录的 perf 5.10.223 完成采样。这一段的迁移方法与 Toolkit 缺 `libgomp.so.1` 相同，逐级确认入口、实际二进制和运行依赖。

```bash
# BASE_DEMO 指向保留了调试符号的对照版本
PERF="${PERF:-perf}"
BASE_DEMO=./base-build/ev_infer_demo
"$PERF" record -e cycles:u -F 499 -g -o baseline-i8.perf -- \
  "$BASE_DEMO" --model models/yolov8n_i8.rknn --input models/.cache/m2_sample.nv12 --loops 200
"$PERF" report --stdio --no-children --sort dso,symbol -i baseline-i8.perf
"$PERF" annotate --stdio -i baseline-i8.perf
```

### 4.2 两轮优化怎样验证，怎样解释结果不变

**[NOTE]**
第一轮把读取顺序改为逐通道连续访问，但让分数和类别分别维护。板端共享路径后处理仍为 **6.776 ms**，高于 3 ms 目标。第二轮将两者合并成一个可比较的整数，循环只需做按元素最大值。GCC 的向量化报告确认该循环使用 16 字节向量，60 次短跑得到 2.120 ms，随后正式测 200 次得到 2.100 ms。每步都先比较候选数、类别和框，再看性能。 [向量化报告](../../outputs/edgevision-m2-review/vector-check.log) · [实现](../src/inference/yolo_postprocess.cpp)

```text
整数键 = ((q + 128) << 7) | (127 - class_id)

高位按有符号 INT8 分数的大小排序
低 7 位用于同分排序，类别 ID 越小，低位值越大
取得最大键后可还原 q 和 class_id
```

仿射量化的关系是 `score = (q - zp) × scale`。当 `scale > 0` 时，量化值的大小顺序与反量化后相同。因此可按每个张量计算包含边界的整数门槛，再给通过者做浮点运算。实际实现处理了浮点取整边界，也允许阈值超出 INT8 可达范围。比如计算结果为 128 时，所有 INT8 值都应被拒绝。量化的 `score_sum` 与类别分数由不同张量提供，代码留出独立量化的舍入余量，最终以类别门槛为准。 [阈值和同分回归测试](../tests/test_postprocess.cpp)

**[?]**
可以确认本帧的 INT8 `score_sum` 选择性弱。具体是校准分布、量化分辨率、零点、饱和还是多个因素共同造成，现有记录没有做逐项分布实验。如果继续追查，可以保存各头的分数直方图、饱和比例和不同场景下的淘汰率。

### 4.3 大段 `infer_ms` 容易被误读为纯 NPU 时间

**[SPEC]**
首轮 `infer_ms` 包含输入提交、`rknn_run` 和输出取回。评审版把这三段分别计时，并在 `rknn_outputs_get` 后读取 `RKNN_QUERY_PERF_RUN`，将 SDK 返回的微秒转换为毫秒。后处理与推理三段分别记录。 [RKNN 计时代码](../src/inference/rknn_detector.cpp) · [官方 RKNN 查询接口](https://github.com/airockchip/rknpu2/blob/v1.5.0/runtime/RK3588/Linux/librknn_api/include/rknn_api.h)

| 同一 NV12 帧，单核 CORE_0 | 输入提交 ms | run ms | 输出取回 ms | SDK run ms | CPU 后处理 ms | 串行 FPS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| INT8 共享 | 0.000 | 25.884 | 2.903 | 25.880 | 2.100 | 30.261 |
| INT8 复制对照 | 1.036 | 28.400 | 3.263 | 28.397 | 2.248 | 26.086 |
| FP16 共享 | 0.000 | 128.122 | 20.814 | 128.116 | 1.658 | 6.544 |
| FP16 复制对照 | 55.653 | 68.747 | 19.107 | 68.742 | 1.495 | 6.761 |

**[NOTE]**
这是同模型、同帧、同源 DMA-BUF 和同 NPU 核的 200 次实验，SDK 样本四组均为 200/200。共享路径的 `0.000` ms 表示应用每帧跳过 `rknn_inputs_set`，绑定成本发生在初始化。Runtime 仍按模型输入类型完成相应转换。FP16 的浮点输出取回阶段还包含 Runtime 的输出处理，例如将浮点张量转成 FP32。总吞吐则是 RGA、RKNN、CPU 后处理整个串行循环的墙钟结果。 [完整基准](BENCHMARK_TEMPLATE.md)

**[?]**
FP16 在共享输入下，SDK 报告的 run 比复制路径长，整体吞吐略低。分段数据能确认差异发生在哪一段。要进一步归因于 Runtime 调度、输入转换位置或频率变化，需要额外控制实验。面试时把实测现象和可能原因分开讲。

### 4.4 复测时如何让数字可比较

**[SPEC]**
评审复测保留了原始帧哈希、模型哈希、输入路径、NPU 核、预热和循环次数。CPU 占用以进程 CPU 时间除以墙钟时间，100% 对应一个逻辑核。读文件和写 JPG 位于计时区间外。 [基准记录](BENCHMARK_TEMPLATE.md) · [首轮运行环境](../../outputs/edgevision-m2/bench-env.log)

```bash
# 鲁班猫 4 的 Release 构建。从项目根目录运行 M2 串行入口。
./build-release/ev_infer_demo --model models/yolov8n_i8.rknn \
  --input models/.cache/m2_sample.nv12 --width 1920 --height 1080 \
  --loops 200 --core-mask 1 --input-dmabuf --bench-cpu-preprocess

# 保持 NV12 输入相同，仅切换 RKNN 端的输入提交方式
./build-release/ev_infer_demo --model models/yolov8n_i8.rknn \
  --input models/.cache/m2_sample.nv12 --width 1920 --height 1080 \
  --loops 200 --core-mask 1 --input-dmabuf --copy-rknn-input
```

**[NOTE]**
INT8 同轮 OpenCV 为 11.886 ms、99.941% CPU，RGA 直写共享缓冲为 1.990 ms、8.584% CPU。读到这类对照先确认语义，例如 OpenCV 此轮为单线程，包含 NV12 的范围映射、转换和缩放，RGA 路径复用灰边。拿同一张图循环的 30.261 FPS 讲性能时，加上固定帧、Release、CORE_0、200 次这几个条件。 [INT8 复测日志](../../outputs/edgevision-m2-review/review-i8-dma.log)

## 5. 怎样报告精度差异

**[SPEC]**
在 `conf_threshold=0.25` 的实拍样本中，FP16 输出 8 框，INT8 输出 7 框。两人和两台显示器在两种模型中均检出，对应框两两计算 IoU 落在 0.9715–0.9924。FP16 的盆栽框置信度为 0.258，INT8 本轮没有输出该框。办公桌框在 INT8 中收窄，跨模型 IoU 为 0.4739。 [验图与记录](BENCHMARK_TEMPLATE.md) · [FP16 输出](../../outputs/edgevision-m2-review/review-fp16-dma.jpg) · [INT8 输出](../../outputs/edgevision-m2-review/review-i8-dma.jpg)

**[NOTE]**
出现少框时，先用固定帧和坐标单测确认整图没有统一偏移，再比较对应目标的类别、置信度和框范围。Toolkit 的权重离群值提示可以作为后续线索。跨模型 IoU 只描述两个预测框的重叠程度，数据集精度需要标注和相应评估。评审建议是在 M5 前补采至少 100 张 IMX415 校准图，再比较 PTQ 与混合量化。 [量化转换日志](../models/.cache/export150.log) · [M5 评审备忘](BENCHMARK_TEMPLATE.md)

## 6. 面试讲解与动手练习

### 6.1 90 秒项目讲法

**[NOTE]**
> 我在鲁班猫 1N 上抓一张固定 NV12 实拍帧，并核对送到 RK3588S 的文件哈希。先用 RGA 中间输出验证颜色、比例和灰边，再连接单核 RKNN 推理。首版 INT8 推理段快，CPU 后处理却超过 9 ms。我先统计每级放行数，再用 perf 把热点定位到 NCHW 分类分数的跨通道读取。把最高分和类别一起做向量化最大值扫描后，200 次复测平均降到 2.100 ms，检测结果与优化前一致。我还让 RGA 直接写 RKNN 分配的 DMA-BUF，用实拍、灰帧、实拍交替验证缓冲确实在更新。最后把输入、run 和输出时间分开记录，发现 FP16 共享输入时应用提交归零，但这轮 SDK run 变长。因此我按阶段和模型分别判断性能。

### 6.2 常见追问

**[NOTE]**
每个答案都可以从观察出发，再补证据和下一步。面试官追问结论的范围时，优先说硬件、样本和测试条件。

| 面试官的问题 | 可直接回答的要点 |
| --- | --- |
| 看见花屏，第一步怎么做 | 固定原始帧，读回 V4L2 实际格式，核对文件长度、步长和 NV12 的 UV 偏移。接着看 RGA 中间图，把问题分到图像输入或后续模型。 |
| 为什么两个加速器共用 fd 仍出过错 | 同一 fd 解决共享内存问题，各核心还有映射和格式限制。M2 的失败在 RGA2 填灰，驱动指出物理地址不可达。改为同步保护的一次 CPU 初始化，热循环由 RGA 直接写 RKNN 输入。 |
| DMA-BUF 同步和 RGA 同步分别保证什么 | DMA-BUF START/END 用来包住 CPU 对映射的访问，处理缓存一致性。同步 RGA 调用提供本次硬件写入完成的边界，之后才启动 RKNN。 |
| 怎么证明后处理优化没改结果 | 对照同一输入的分级候选数、类别、分数、框和带框图。单测覆盖同分取较低类别 ID、阈值边界和 NMS 行为。 |
| 为什么 INT8 只检出 7 框，后处理也可能更慢 | 最终框数只是结尾指标。旧 INT8 路径有 8,012 个网格进入分类扫描，才有 41 个进 DFL。真正的热点在早期的跨通道读取与比较。 |
| 怎么确认共享缓冲没有读到上帧 | 同一个缓冲连续写实拍、灰帧、实拍，检测数应变为 7、0、7。同时检查灰边保持 114，稳定布局只触发一次填充。 |
| 为何 FP16 的零拷贝吞吐略降 | 先给分段数据。输入提交从 55.653 ms 变成 0，SDK run 从 68.742 ms 变成 128.116 ms。本轮总吞吐因此没有提高。Runtime 内部归因需要新的受控实验。 |
| ASan 报 `DEADLYSIGNAL`，怎么判定业务代码的问题 | 保留原环境，用最小程序复现，区分启动故障与业务故障。这里最小 PIE 程序 20 次失败 5 次，容器改以非 PIE 复验，再拿双板 ASan 结果交叉检查。 |

### 6.3 四个递进练习

**[NOTE]**
先离线复算，再上板做对照。

1. **纸面复算 NV12。** 算出 `1920×1080` 的 Y、UV 大小。把 `ver_stride` 写成 1088 后，写出 UV 地址偏差和预期画面症状。
2. **手算 Letterbox。** 从原图找两个点，按三分之一缩放加上 140 像素顶边，再用逆变换还原。给画在灰边的框设计一个边界裁剪用例。
3. **读一次真实 profile。** 先从日志找 8,012 和 41，再到反汇编里找分类分数的读取与比较。用一句话解释为何应先改扫描顺序，最后再讨论 DFL。
4. **做一组可审计对照。** 用同一帧跑共享与复制，先逐项写下 `input/run/output/sdk_run`，再核对 JPG 哈希。把观察、能够证明的结论和下一条可能的验证分别写成一句话。

## 7. 教学网站用素材索引

**[SPEC]**
文档按主题拆分时，适合保留每个案例的现象、证据、修复和复验，性能图表同时标注 500 次首轮基线和 200 次评审复测的口径。

| 页面主题 | 本文位置 | 工程证据 |
| --- | --- | --- |
| 从摄像头到检测框 | 第 1 节、第 3.1–3.3 节 | [架构](ARCHITECTURE.md) · [RGA 预览](../../outputs/edgevision-m2/rga_input.jpg) |
| 设备 SDK 和构建排错 | 第 2 节 | [环境报告](ENV_REPORT.md) · [M2 任务书](tasks/M2_RGA_AND_RKNN.md) |
| DMA-BUF、RGA 与缓冲复用 | 第 3.4–3.5 节 | [RGA 实现](../src/preprocess/rga_processor.cpp) · [复用日志](../../outputs/edgevision-m2-review/reuse.log) |
| INT8 性能分析 | 第 4 节 | [阶段指标](BENCHMARK_TEMPLATE.md) · [perf 汇总](../../outputs/edgevision-m2-review/baseline-perf-report.txt) |
| 量化效果与面试练习 | 第 5–6 节 | [回归测试](../tests/test_postprocess.cpp) · [FP16 和 INT8 对照记录](BENCHMARK_TEMPLATE.md) |

**[NOTE]**
原始验收图包含人员和工位画面。公开教学页面可用本文的流程图与数值，或使用已脱敏的局部画面。文件中的 `outputs/` 链接指向本地证据，网站可以用摘录后的指标或示意图承载同一案例。

## 8. 修订记录

**[SPEC]**
1.0.0 汇入 M2 首轮双板验收与 R1–R4 评审复测证据，加入面试追问和动手练习。
