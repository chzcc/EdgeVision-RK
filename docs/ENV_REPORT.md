# EdgeVision-RK 环境验证报告

**M0 状态**　架构评审已通过，M0 已正式关闭。确认拓扑为鲁班猫 1N 采集、两板 `eth0` 千兆直连、鲁班猫 4 处理。

## 实际部署拓扑

IMX415 通过 CSI 接入鲁班猫 1N，由 1N 采集图像。鲁班猫 1N 与鲁班猫 4 的 `eth0` 通过一根网线直连，鲁班猫 4 负责图像处理。当前 SSH 管理地址位于两板的 `wlan0` 上。

## 板端环境

| 板卡 | 局域网 IPv4 | 系统与内核 | 工具链与工具 |
| --- | --- | --- | --- |
| 鲁班猫 4（RK3588S） | `192.168.1.135` | Debian GNU/Linux 11（bullseye），`5.10.160 #16`，`aarch64` | GNU C++ `10.2.1`，CMake 和 CTest `3.18.4` |
| 鲁班猫 1N（RK3566） | `192.168.1.139` | Debian GNU/Linux 12（bookworm），`6.1.99-rk356x #9`，`aarch64`，设备树型号 `EmbedFire LubanCat-1N` | GNU C++ `12.2.0`，CMake 和 CTest `3.25.1`，FFmpeg `5.1.8-0+deb12u1` |

## 双向网络

### 直连网线

两端 `eth0` 均协商为 1000 Mb/s 全双工。测试期间在 1N 和鲁班猫 4 上分别临时分配 `192.0.2.1/30`、`192.0.2.2/30`，用 `ping -I eth0` 实测。路由指向 `eth0`，邻居表中的 MAC 与对端网口一致。测试后已删除这两个地址。

| 方向 | 收发包数 | 丢包率 | RTT 最小 / 平均 / 最大 / mdev（ms） | 结果 |
| --- | --- | --- | --- | --- |
| 鲁班猫 1N → 鲁班猫 4 | 5 发 / 5 收 | 0% | 0.614 / 0.835 / 1.237 / 0.210 | 全部样本 < 2 ms |
| 鲁班猫 4 → 鲁班猫 1N | 5 发 / 5 收 | 0% | 0.690 / 0.734 / 0.781 / 0.040 | 全部样本 < 2 ms |

### Wi-Fi 管理地址

| 方向 | 收发包数 | 丢包率 | RTT 最小 / 平均 / 最大 / mdev（ms） | 结果 |
| --- | --- | --- | --- | --- |
| 鲁班猫 4 → 鲁班猫 1N | 5 发 / 5 收 | 0% | 4.612 / 28.962 / 120.465 / 45.773 | 连通，延迟高于 M0 要求的 2 ms |
| 鲁班猫 1N → 鲁班猫 4 | 未测 | 未测 | 未测 | 路由指向 `wlan0` |

两块板到对方 `192.168.1.x` 地址的路由均指向 `wlan0`。

鲁班猫 4 上以 `cat` 用户直接执行 `ping` 时曾收到 `ping: socket: 不允许的操作`。上表记录的是后续取得的成功收发结果。

## IMX415 当前接线与采集

以下 M0 采集证据来自鲁班猫 1N（RK3566，`192.168.1.139`），架构评审已确认由 1N 承担采集。

| 项目 | 板端证据 |
| --- | --- |
| IMX415 设备树 | `/boot/uEnv/uEnv.txt` 已启用 `rk356x-lubancat-csi0-imx415-3840x2160-15fps-overlay.dtbo`，文件位于 `/boot/dtb/overlay/` |
| 传感器探测 | `imx415 1-001a` 在两条 CSI-2 数据通道模式下读取到芯片 ID `0000e0`，驱动版本 `00.01.08` |
| Media 拓扑 | `/dev/media0`（`rkisp-vir0`、`rkisp0`）中 IMX415 → `rockchip-csi2-dphy0` → `rkisp-csi-subdev` → `rkisp-isp-subdev` 链路已启用，ISP 当前输出尺寸为 `3840×2160` |
| ISP 采集节点 | `rkisp_mainpath` 对应 `/dev/video0`，`rkisp_selfpath` 对应 `/dev/video1` |
| ISP 3A | `rkaiq_3A_server` 正在运行，内核记录了 `first params buf queue` |
| 1920×1080 NV12 抓帧 | `/dev/video0` 回读为全量程 NV12，经 V4L2 multiplanar API 提供一个连续内存平面。行步长 1920 字节，实际单帧 3,110,400 字节，与 `Size Image` 一致 |
| 连续采集 | 跳过前 10 帧后连续采集 45 帧，工具报告 15.00 fps，退出码 0 |
| JPG 转图与画面 | [首张样图](M0_IMX415_1N_1080P.jpg) 和 [重拍样图](M0_IMX415_1N_1080P_RETAKE.jpg) 记录了早期失焦。2026-11-30 复验时，实时预览和独立抓取的 1920×1080 NV12 转图均可辨认清晰细节，画面无明显整体偏绿或大面积过曝。复验帧为单平面、行步长 1920 字节、3,110,400 字节，原始帧与 JPG 暂存在 1N 的 `/tmp/edgevision-m0-final.6GDaTs/` |
| 调焦控件 | `/dev/video0` 和 `/dev/v4l-subdev3` 未列出调焦控件，`/dev/media0` 拓扑未枚举镜头执行器 |

先前的枚举命令在鲁班猫 4 上执行。当时 `v4l2-ctl` 无法打开 `/dev/video0`，未取得 Media 拓扑或 IMX415 探测记录。

## 鲁班猫 4 硬件库

鲁班猫 4 的 `ldconfig -p` 列出了以下 AArch64 运行库。RGA 头文件位于 `/usr/include/rga`，MPP 头文件位于 `/usr/include/rockchip`。本轮在 `/usr/include` 和 `/usr/local/include` 下最多三层的搜索未找到 RKNN 头文件。

| 硬件库 | 链接器缓存中的路径 |
| --- | --- |
| RGA | `/lib/aarch64-linux-gnu/librga.so.2`、`/lib/aarch64-linux-gnu/librga.so` |
| RKNN Runtime | `/lib/librknnrt.so` |
| Rockchip MPP | `/lib/aarch64-linux-gnu/librockchip_mpp.so.1`、`/lib/aarch64-linux-gnu/librockchip_mpp.so` |

## 鲁班猫 4 构建与测试

- 源码目录为 `/home/cat/EdgeVision-RK`，构建目录为 `/home/cat/EdgeVision-RK/build`。
- 配置时启用 `EV_ENABLE_ASAN=ON` 和 `EV_BUILD_TESTS=ON`。`ev_common`、`edge_vision`、`test_common` 均完成构建，日志中没有编译警告。CMake 通过 `-pthread` 找到线程支持。
- 通过 SSH 复验时，`CMakeCache.txt` 确认两个选项均为 `ON`，`test_common` 链接 `/lib/aarch64-linux-gnu/libasan.so.6`。最近一次在构建目录执行 CTest，`common` 用时 4.91 秒，1/1 通过，输出中无 ASan 报错。
- 实际向 `edge_vision` 分别发送 `SIGINT` 和 `SIGTERM`，两次均记录退出日志并返回退出码 0。

```bash
cd "$HOME/EdgeVision-RK/build" &&
ctest -N &&
ctest --output-on-failure
```

## M1 板端验收（2026-12-01）

### `eth0` 静态 IPv4 持久化

两板使用 NetworkManager 持久化已有的 `eth0` 配置。配置文件位于 `/etc/NetworkManager/system-connections/`，启用自动连接，IPv4 方法为 `manual`，不设置网关，`ipv4.never-default=yes`。管理网络默认路由经 `wlan0`。已从磁盘重载配置并分别停用、重新激活 `eth0` 连接，重载后两端均显示 1000 Mb/s 全双工。 [NetworkManager 参数说明](https://networkmanager.dev/docs/api/latest/nm-settings-nmcli.html)

| 板卡 | `eth0` 静态 IP | NetworkManager 配置 UUID |
| --- | --- | --- |
| 鲁班猫 1N | `192.168.10.1/24` | `3d8334f3-f045-3ab6-8378-9ad2e9aa67d8` |
| 鲁班猫 4 | `192.168.10.2/24` | `a4009c3d-2580-3978-9317-1ee5889d3023` |

重新激活后，通过 `ping -I eth0` 在每个方向实测 10 次。路由和对端 MAC 均与直连网口一致。

| 方向 | 收发包数 | 丢包率 | RTT 最小 / 平均 / 最大 / mdev（ms） |
| --- | --- | --- | --- |
| 鲁班猫 1N → 鲁班猫 4 | 10 发 / 10 收 | 0% | 0.550 / 0.680 / 0.745 / 0.060 |
| 鲁班猫 4 → 鲁班猫 1N | 10 发 / 10 收 | 0% | 0.614 / 0.695 / 0.768 / 0.045 |

### ASan 构建与单元测试

两板均启用 Debug、`EV_ENABLE_ASAN=ON`、`EV_BUILD_TESTS=ON` 和 `EV_BUILD_CAPTURE=ON`。所有目标在 `-Wall -Wextra -Werror` 下构建成功，`common`（`test_common`）和 `queue`（`test_queue`）均通过，ASan 和 LeakSanitizer 报错数为 0。

| 板卡 | 板端验证目录 | ASan 运行库 | 编译警告 | CTest |
| --- | --- | --- | --- | --- |
| 鲁班猫 1N | `/tmp/edgevision-m1.MVn6Za/` | `libasan.so.8` | 0 | 2/2，14.27 秒 |
| 鲁班猫 4 | `/tmp/edgevision-m1.W03SP5/` | `libasan.so.6` | 0 | 2/2，10.13 秒 |

`test_queue` 覆盖 FIFO、DropOldest 计数、两种策略下 4 生产者与 4 消费者的并发收发，以及 `stop()` 唤醒阻塞的生产者和消费者。另在鲁班猫 4 上用 `-fsanitize=thread` 单独构建并运行该测试，退出码为 0，未报告数据竞争。

### 鲁班猫 1N IMX415 采集

在 1N 的板端验证目录执行以下命令，启用 `ASAN_OPTIONS=detect_leaks=1:halt_on_error=1:abort_on_error=1`。

```bash
./build/ev_capture_demo --device /dev/video0 --width 1920 --height 1080 \
  --frames 150 --dump /tmp/edgevision-m1.MVn6Za/m1_sample.nv12
```

| 验收项 | 结果 |
| --- | --- |
| 格式 | `/dev/video0` 协商为 1920×1080 NV12，经 multiplanar API 提供一个连续平面，行步长 1920，`sizeimage=3,110,400` |
| 连续采集 | 150 帧采集、150 帧消费、0 丢帧。稳定段 14.99–15.01 FPS，含启动阶段的平均值 14.78 FPS |
| DMA-BUF | 4/4 个 MMAP 缓冲区成功执行 `VIDIOC_EXPBUF`，150 帧均有有效 `dma_fd`，首帧 `dma_fd=5` |
| NV12 与 JPG 样图 | `m1_sample.nv12` 为 3,110,400 字节，取第 15 帧。用 FFmpeg 转成 1920×1080 JPG，目视可辨认桌面和设备细节，未见明显偏色、大面积过曝或色度错位 |
| 正常结束 | 达到 150 帧后退出码为 0，ASan 和 LeakSanitizer 报错数为 0 |
| 信号退出 | 伪终端实际输入 Ctrl+C 与独立发送 `SIGTERM` 的两轮均在采集中触发，各处理 13 帧，工作线程均已汇合，退出码均为 0，ASan 和 LeakSanitizer 报错数为 0 |
| 缓冲池生命周期与 FD | ASan 下持有全部 4 帧，`stop()` 唤醒无限等待的 `poll()` 并在 27 ms 内完成停止。相机析构后帧数据仍可读，DMA-BUF fd 仍有效。释放最后一帧后 4 个 DMA-BUF fd 均已关闭，进程 FD 计数为 4 → 4，额外调用已失效缓冲池的弱引用回调安全返回 |

原始帧 `m1_sample.nv12`、JPG `m1_sample.jpg` 和 `capture-150.log`、`capture-SIGINT.log`、`capture-SIGTERM.log`、`check-capture-lifetime.log` 均保存在 1N 验证目录。

## M2 双板实测（2026-12-02）

| 项目 | 证据 |
| --- | --- |
| 鲁班猫 4 RKNN SDK 与驱动 | FP16、INT8 两个模型的 `RKNN_QUERY_SDK_VERSION` 均返回 API `1.5.0 (e6fe0c678@2023-05-25T08:09:20)`，NPU 驱动 `0.9.8`。板载 `/lib/librknnrt.so` 的 SHA-256 为 `c525301fd546d50bea2cd3cbb26773d8aec93cdfb80ce71f7e0a9e09a4c8b84c` |
| 匹配的头文件与转换器 | Rockchip RKNPU2 `v1.5.0` 的 RK3588 Linux `rknn_api.h`，SHA-256 `61eedea2dd0fed8e4ee667fef571bf6b07fc87495bb6282d65055f60c61e7079`。两模型使用 Toolkit2 `1.5.0+1fa95b5c` 生成。 [Rockchip 官方部署头文件](https://github.com/airockchip/rknpu2/blob/v1.5.0/runtime/RK3588/Linux/librknn_api/include/rknn_api.h) |
| RGA 与 OpenCV | 鲁班猫 4 的 im2d Runtime 为 `1.9.2_[1]`，OpenCV `4.5.1`。实测 RGA 输出 `640×640`，内容区 `640×360`，上下各 140 行的 RGB 像素逐通道均为 114 |
| 1N 验收输入 | 2026-12-02 10:13:29（UTC+08:00）从 IMX415 `/dev/video0` 重拍。全量程 NV12 单连续平面，`1920×1080`、行步长 1920、3,110,400 字节。源帧和鲁班猫 4 收到的文件 SHA-256 均为 `e7c853bc4a2f32897dbc7300d942b406a92e08a0b9134bdf599abd41e1441087` |

`ev_infer_demo` 将 RGB888 以 UINT8 NHWC 提交。实测 FP16 和 INT8 图输入均为 NHWC，图输入的数据类型分别为 FP16、INT8，由 Runtime 转换。两份模型的九个输出均为 NCHW，INT8 输出以原始整数取回，FP16 输出由 Runtime 转为 FP32 交给后处理。

### 双板构建与 CTest

| 板卡 | `EV_BUILD_RK3588` | ASan 运行库 | 编译警告 | ASan CTest | ASan / LSan 报错 |
| --- | --- | --- | ---: | --- | ---: |
| 鲁班猫 1N | `OFF` | `libasan.so.8` | 0 | 3/3，21.39 秒 | 0 |
| 鲁班猫 4 | `ON` | `libasan.so.6` | 0 | 3/3，15.10 秒 | 0 |

两板启用 `-Werror`、`EV_BUILD_CAPTURE=ON`、`EV_BUILD_TESTS=ON` 与 `EV_ENABLE_ASAN=ON`。鲁班猫 4 的 Release 构建也以 0 警告完成，CTest 3/3 通过（0.47 秒）。板端验证目录分别为 1N 的 `/tmp/edgevision-m2.Z80slr/` 和鲁班猫 4 的 `/tmp/edgevision-m2.u8Q0bA/`。工作区 `outputs/edgevision-m2/` 保留构建、CTest 和推理日志，以及实拍帧的预览和检测图。

### M2 评审项复测（2026-12-02）

- 双板以 `-Werror` 复建最终源码，编译警告数为 0。ASan CTest 均为 3/3，1N 耗时 21.42 秒，鲁班猫 4 耗时 15.05 秒，ASan 和 LSan 报错数均为 0。鲁班猫 4 Release CTest 为 3/3（0.47 秒）。 [1N 单测](../../outputs/edgevision-m2-review/1n-asan-ctest.log) · [鲁班猫 4 单测](../../outputs/edgevision-m2-review/4-asan-ctest.log)
- `rknn_create_mem` 分配输入，`rknn_set_io_mem` 绑定 RGB888 UINT8 NHWC，RGA 同步写入同一个 fd。应用热循环通过 `rknn_run` 使用已绑定的输入，Runtime 根据模型执行输入转换。`--input-dmabuf` 同时启用源 NV12 的 fd 路径。检测结果与显式复制对照一致。
- 板端对物理地址超出 32 位寻址范围的 RKNN DMA 缓冲执行 RGA2 `imfill` 时返回映射错误。当前共享路径用 DMA-BUF 同步包住首次灰边初始化，后续帧只由 RGA 更新内容矩形。缓冲外部改写可主动失效，几何或灰边值变化时重新填充。 [Rockchip 关于 RGA2 地址限制的说明](https://github.com/airockchip/librga/blob/main/docs/Rockchip_FAQ_RGA_EN.md)

### M2 离线构建记录（2026-12-01）

- Debian 12 x86_64 容器、GCC 12.2 和 CMake 3.25.1 下，`EV_BUILD_RK3588=OFF` 的 `-Werror` 构建通过，包含 V4L2 采集目标。三项 CTest 在非 PIE ASan 构建中各运行五次，共 15 次通过，未报告内存错误或泄漏。
- 容器的默认 PIE ASan 构建曾在 `queue` 中出现 `DEADLYSIGNAL`。同环境的最小 PIE ASan 程序在 20 次启动中失败 5 次。容器复验单独使用 `-fno-pie` 和 `-no-pie`。
- 初版硬件源码曾使用官方 `im2d`、RKNN `2.3.2` 和 OpenCV `4.6` 头文件，通过 `-std=c++17 -Wall -Wextra -Werror -fsyntax-only`。实机复验使用上述板端版本。

## M3 Part A 双板实测（2026-12-02）

### DoD 2 构建与消毒测试

两板均使用 `-Wall -Wextra -Werror` 构建 Debug，启用 `EV_ENABLE_ASAN=ON` 和 LeakSanitizer。CTest 覆盖 `common`、`queue`、`postprocess`、`reorder`、`npu_pool`。

| 板卡 | 编译器 / ASan | `EV_BUILD_RK3588` | 编译警告 | ASan CTest | ASan / LSan 报错 |
| --- | --- | --- | ---: | --- | ---: |
| 鲁班猫 1N | GCC 12.2.0 / `libasan.so.8` | OFF | 0 | 5/5，35.15 s | 0 |
| 鲁班猫 4 | GCC 10.2.1 / `libasan.so.6` | ON | 0 | 5/5，24.72 s | 0 |

鲁班猫 4 的 Release 构建 0 警告，CTest 5/5（0.57 s）。`EV_ENABLE_TSAN=ON` 单独构建，使用默认 ASLR 运行 `test_reorder` 与 `test_npu_pool`，CTest 2/2（0.20 s），TSan 数据竞争报告为 0。板端目录分别为 1N 的 `/tmp/edgevision-m3-part-a.8PX8iRkp` 和鲁班猫 4 的 `/tmp/edgevision-m3-part-a.AUZMCzlG`。 [1N ASan](../../outputs/edgevision-m3-part-a/1n/asan-ctest.log) · [鲁班猫 4 ASan](../../outputs/edgevision-m3-part-a/4/asan-ctest.log) · [鲁班猫 4 Release](../../outputs/edgevision-m3-part-a/4/release-ctest.log) · [鲁班猫 4 TSan](../../outputs/edgevision-m3-part-a/4/tsan-ctest.log)

### DoD 3 鲁班猫 4 离线吞吐

RKNN Runtime `1.5.0`，NPU 驱动 `0.9.8`，librga `1.9.2_[1]`。复用 1N 的 1920×1080 IMX415 NV12 实拍帧，SHA-256 与 M2 一致。模型使用 `yolov8n_i8.rknn`。两组均为源 DMA-BUF → RGA3 → RKNN 输入 DMA-BUF，Release 构建，每组处理 500 帧。NPU 负载用板端 sudo 在计时区间读取 debugfs，空闲时三个核心均为 0%。

| 模式 | 完成帧数 | FPS | 进程 CPU (%) | Core 0 / 1 / 2 平均负载 (%) | 样本数 |
| --- | ---: | ---: | ---: | --- | ---: |
| 单核，CORE_0 | 500 | 30.404 | 32.623 | 56.188 / 0.000 / 0.000 | 16 |
| 三核，正式第 1 轮 | 500 | 119.087 | 94.453 | 52.000 / 53.750 / 53.000 | 4 |

首轮加速 **3.917×**，达到 2.2× 和 65 FPS 门槛。三核三轮均完成 500 帧、跳帧 0，吞吐范围 119.080–120.436 FPS，所有三核输出 JPG 均通过与单核输出的 `cmp` 比对。 [测量口径与复现命令](BENCHMARK_TEMPLATE.md#32-m3-part-a-鲁班猫-4-离线吞吐) · [三轮记录](../../outputs/edgevision-m3-part-a/4/pool-3-repeat.log) · [JPG 校验](../../outputs/edgevision-m3-part-a/4/jpg-consistency.log)

首次三核试跑时，RGA2 收到了物理页位于 4 GiB 以上的目标 DMA-BUF，内核拒绝映射。这块缓冲由 RGA 写入，作为 RKNN 输入。DMA-BUF Letterbox 后续固定在两颗 RGA3 核，推理池在启动 worker 前用首帧依次写入各输入缓冲。RGA2 与 RGA3 的缩放采样差异也由固定调度规避。 [初次失败内核日志](../../outputs/edgevision-m3-part-a/4/rga-initial-kernel.log) · [Rockchip RGA FAQ](https://github.com/airockchip/librga/blob/main/docs/Rockchip_FAQ_RGA_EN.md)

H1 修复前，使用同一 Release 二进制发起 10 个独立三核进程，每次目标 100 帧。7 次完成且 JPG 逐字节一致，3 次在预热阶段因重复输入的检测结果不一致而退出（帧 ID 1、2、1）。隔离探针用相同的预制 RGB 输入时，三个 NPU 核串行和并行均输出相同的 7 个框。在并发 RGA 预处理探针中曾记录到首次 RGB 哈希差异。 [启动复测](../../outputs/edgevision-m3-part-a/4/startup-repeat.log) · [预制 RGB 对照](../../outputs/edgevision-m3-part-a/4/diag-dup-dma-preload.log) · [并发 RGA 对照](../../outputs/edgevision-m3-part-a/4/diag-rga-dup-hash.log)

### H1 输入 DMA-BUF 缓存一致性复验（2026-12-02）

在 RKNN Runtime `1.5.0`、驱动 `0.9.8` 和 librga `1.9.2_[1]` 上复测。应用从 `/dev/dma_heap/system-uncached-dma32` 分配每路输入，必要时回退至 `system-uncached`。实测三个输入的 `fdinfo` 均显示导出方 `system-uncached-dma32`。应用依次调用 `rknn_create_mem_from_fd` 和 `rknn_set_io_mem`，销毁时先调用 `rknn_destroy_mem`，再解除应用映射并关闭 fd。灰边仅在几何或填充值变化时更新，DMA 写入前用内存屏障对 CPU 灰边写入排序。 [硬件生命周期日志](../../outputs/edgevision-m3-h1/4/lifetime-asan.log)

用同一并发 RGB 探针做了四个对照，每个对照三个 worker 各处理 40 帧，均保留两颗 RGA3 核并行提交。

| RKNN 输入分配 | CPU 灰边写入 | RGB 哈希异常帧 |
| --- | --- | ---: |
| 旧 `rknn_create_mem` | 整块填充 | 43/120 |
| 旧 `rknn_create_mem` | 灰边条带与屏障 | 40/120 |
| uncached DMA heap | 整块填充 | 0/120 |
| uncached DMA heap | 灰边条带与屏障 | 0/120 |

逐帧 RGB 对照将故障定位到旧 RKNN 分配的共享输入路径。条带写入和屏障单独使用时仍出现污染，切换 uncached 分配后两种填充方式的 RGB 哈希均一致。这支持 RGA 与 CPU 之间的缓存一致性归因。具体脏行何时回写属于机制推断。旧版正式入口在本轮的 10 次重跑中均通过，保留了间歇性特征。 [旧路径](../../outputs/edgevision-m3-h1/4/raw-rgb-cached.log) · [旧分配加条带](../../outputs/edgevision-m3-h1/4/raw-rgb-cached-strips.log) · [uncached 加整块](../../outputs/edgevision-m3-h1/4/raw-rgb-uncached-full.log) · [最终 H1](../../outputs/edgevision-m3-h1/4/raw-rgb-h1.log) · [旧版启动对照](../../outputs/edgevision-m3-h1/4/control-summary.log)

最终 Release **连续 50/50 次独立三核进程通过，0 失败**。每次逐帧严格比较 15 帧预热和 100 帧计时结果，100 帧全部完成且跳帧为 0。50 张 JPG 与单核逐字节一致。正式 500 帧单核 30.515 FPS，三核 116.366 FPS，加速 3.813×。同板交替复测三核中位数为旧版 115.553 FPS、H1 120.245 FPS（+4.1%）。 [启动记录](../../outputs/edgevision-m3-h1/4/startup-summary.log) · [交替吞吐](../../outputs/edgevision-m3-h1/4/performance-ab.log) · [基准与三核负载](BENCHMARK_TEMPLATE.md)

ASan/LSan CTest 5/5（24.78 s），默认 ASLR 下 TSan 2/2（0.21 s），编译警告与消毒器报错均为 0。另在 ASan 下对实际硬件池重复启停 10 轮，进程 FD 总数维持在 6。逐轮用 `F_GETFD` 核对三个已销毁输入 fd，并按设备和 inode 校验对应 DMA-BUF 映射已释放。这样可以识别虚拟地址被新映射重新使用的情形。板端目录为 `/tmp/edgevision-m3-h1.V61Odix0`。 [ASan/LSan CTest](../../outputs/edgevision-m3-h1/4/asan-ctest.log) · [TSan CTest](../../outputs/edgevision-m3-h1/4/tsan-ctest.log) · [硬件 FD 与映射](../../outputs/edgevision-m3-h1/4/lifetime-asan.log)

## M3 Part B 鲁班猫 1N 前端推流（2026-12-02）

### 设备、依赖和 MediaMTX

鲁班猫 1N 使用 Linux `6.1.99-rk356x #9`（aarch64）。`/dev/mpp_service` 为 `root:video`，权限 `0660`，`cat` 属于 `video` 组，可读写编码设备和 `/dev/video0`。摄像头通过单连续平面的 V4L2 multiplanar 接口输出 1920×1080 NV12，水平和垂直步长为 1920×1080，缓冲有效长度为 3,110,400 字节。ISP 节点由驱动固定采集节奏，基准使用实际约 15 FPS 的输入。 [1N 环境记录](../../outputs/edgevision-m3-part-b/1n/environment.log)

| 组件 | 板端版本 | 实际二进制或动态库 SHA-256 |
| --- | --- | --- |
| Rockchip MPP | `librockchip-mpp-dev` / `librockchip-mpp1` `1.5.0-1`，pkg-config `1.3.9`，Runtime commit `43a191ed` | `1aca0bed4ba184f5fef4841e381e8b9918983df02ebfd8c3983c6919acdc8bc5` |
| FFmpeg CLI | `5.1.8-0+deb12u1` | `8e61431a992cb91359db7ed4903fb9254819b0569b89ebe2a897b243c3f89097` |
| FFmpeg libavformat | 开发包 `7:5.1.8-0+deb12u1`，ABI `59.27.100` | `6f93d426d9794c9f301a8c817859fc8a7dd0b3113b34de8f70bea83fbbff533d` |
| FFmpeg libavutil | 开发包 `7:5.1.8-0+deb12u1`，ABI `57.28.100` | `3c868fda83a95576362b9424d22478109fa2da8d85acec8c134ce94d565c6cae` |
| MediaMTX Linux arm64 | `v1.21.3`，安装于 `~/.local/bin/mediamtx-v1.21.3` | `a1621ba39c0aa58430809df28263865e37a75bb4d2f1c87e642ddf5f3f67b19d` |

板上已有 MPP 和 FFmpeg 开发包。MediaMTX 从官方 release 部署，归档 SHA-256 `27f038237cb5f77a724f6afc58eca2798f2bc4edf9989895631a80eeb41a4fe2` 已通过验证。配置通过 `--validate-conf` 验证，在 `:8554` 启用 TCP RTSP 和 `/cam` 发布路径。鲁班猫 1N 与 4 的直连地址分别为 `192.168.10.1` 和 `192.168.10.2`，局域网电脑使用 1N 的 `192.168.1.139`。 [MediaMTX 官方发布](https://github.com/bluenviron/mediamtx/releases/tag/v1.21.3) · [部署校验](../../outputs/edgevision-m3-part-b/1n/mediamtx.log) · [配置](../scripts/m3b_mediamtx.yml)

在 1N 上构建后，分别启动 MediaMTX 和采集进程。局域网电脑可用同一 RTSP 路径播放。

```bash
cmake -S . -B build-ipc -DCMAKE_BUILD_TYPE=Release -DEV_BUILD_IPC=ON -DCMAKE_CXX_FLAGS=-Werror
cmake --build build-ipc --parallel
# 1N，终端一
~/.local/bin/mediamtx-v1.21.3 scripts/m3b_mediamtx.yml
# 1N，终端二
./build-ipc/ev_ipc --device /dev/video0 --width 1920 --height 1080 --fps 15 \
  --bitrate 5000000 --url rtsp://127.0.0.1:8554/cam
# 局域网电脑
ffplay -rtsp_transport tcp rtsp://192.168.1.139:8554/cam
```

### 硬编出流、重连与码流

105 帧烟测中，105 帧全部通过 V4L2 DMA-BUF 导入 MPP 并发布，本机 TCP RTSP 读端校验解码 45 帧，队列和发布丢帧均为 0。短暂重启本轮的 MediaMTX 后，原 `ev_ipc` 进程在约 3 秒内重新建立 TCP 会话，读端再次解码成功。服务停机期间的发布丢帧单独计入重连测试。鲁班猫 4 还以 `dma_fd=-1` 对原始 NV12 做了 16 帧虚拟地址回退编码，Annex-B 输出可解码。 [烟测](../../outputs/edgevision-m3-part-b/1n/smoke-encoder.log) · [重连日志](../../outputs/edgevision-m3-part-b/1n/reconnect-encoder.log) · [虚拟地址回退](../../outputs/edgevision-m3-part-b/4/mpp-virtual-fallback.log)

鲁班猫 4 的路由为 `192.168.10.1 dev eth0 src 192.168.10.2`。抽样码流为 1920×1080、15 FPS、H.264 Constrained Baseline，`has_b_frames=0`。抽取的 6 个 IDR 相隔 15 帧，均带前置 SPS/PPS。通过 `eth0` 抓取的 JPG 清晰，未见撕裂、绿屏和色度错位。Windows 电脑从 `rtsp://192.168.1.139:8554/cam` 用 FFmpeg 9.1 解码 60 帧，FFplay 也成功打开视频流。 [路由](../../outputs/edgevision-m3-part-b/4/soak-eth0-route.log) · [码流检查](../../outputs/edgevision-m3-part-b/4/bitstream.log) · [抓帧](../../outputs/edgevision-m3-part-b/4/eth0-cam.jpg) · [Windows FFmpeg](../../outputs/edgevision-m3-part-b/pc/windows-ffmpeg.log) · [Windows FFplay](../../outputs/edgevision-m3-part-b/pc/windows-ffplay-evidence.log)

关闭 B 帧可以省掉等待未来参考帧和解码重排的时间。15 FPS 下将 GOP 设为 15，客户端加入或重连后约每秒有一次可独立解码的机会。每个 IDR 前重复 SPS/PPS，客户端可以在该关键帧收到解码参数并开始出图。

### DoD 4 长测

鲁班猫 4 的 FFmpeg TCP 读端于 19:13:26 开始，经 `eth0` 持续解码 **1,804 秒**，退出码为 0。输出 27,045 帧，报告 15.01 FPS、重复帧和丢弃帧均为 0，错误日志为空。1N 发布端运行 1,880.313 秒，采集、DMA-BUF 硬编、发布均为 28,200 帧，队列和发布丢帧均为 0。实际 H.264 负载为 4.837 Mbps，平均编码耗时 20.431 ms，进程 CPU 为 14.929%（单逻辑核为 100%）。 [读端退出状态](../../outputs/edgevision-m3-part-b/4/soak-reader-status.log) · [解码进度](../../outputs/edgevision-m3-part-b/4/soak-reader-progress.log) · [发布端日志](../../outputs/edgevision-m3-part-b/1n/soak-encoder.log)

资源每 10 秒采样。首分钟后 182 个样本中，`ev_ipc` 始终持有 22 个 FD，RSS 为 28,656–28,920 KiB，结束时为 28,920 KiB。MediaMTX 的 FD 为 9–11，RSS 为 41,440–44,652 KiB，结束时为 42,400 KiB。两进程均未见持续资源增长。 [资源采样](../../outputs/edgevision-m3-part-b/1n/soak-resources.csv)

### 最终构建和退出检查

两板的最终源码均以 `-Wall -Wextra -Werror` 和 `EV_ENABLE_ASAN=ON` 构建成功，0 警告。1N 的 ASan/LSan CTest 为 6/6（42.15 s），鲁班猫 4 为 6/6（29.54 s），消毒器报错为 0。1N 的 90 帧 ASan 短跑、SIGINT 和 SIGTERM 三项均正常退出，FD 各为 8 → 8。 [1N CTest](../../outputs/edgevision-m3-part-b/1n/asan-ctest.log) · [鲁班猫 4 CTest](../../outputs/edgevision-m3-part-b/4/asan-ctest.log) · [90 帧短跑](../../outputs/edgevision-m3-part-b/1n/asan-ipc-finite.log) · [SIGINT](../../outputs/edgevision-m3-part-b/1n/asan-ipc-sigINT.log) · [SIGTERM](../../outputs/edgevision-m3-part-b/1n/asan-ipc-sigTERM.log)

长测构建在释放摄像头、MPP 上下文和 RTSP 连接后，进程退出时还持有一个由 MPP 日志初始化的 `/dev/log` socket。`strace` 确认底层 socket 在进程退出时关闭。最终源码在流水线销毁后显式调用 `closelog()`，让退出前的 FD 数回到基线。该变更位于退出路径，最终 Release 构建另以 900 帧完整采集、硬编和发布复验。 [FD 跟踪](../../outputs/edgevision-m3-part-b/1n/final-fd-trace.log) · [最终 Release 900 帧](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

### 1N 同板软硬编对照

以同一 IMX415 和本机 MediaMTX 先后测试各 900 帧。两组均为 1920×1080 NV12，目标 15 FPS、5 Mbps，经 TCP 发布。FFmpeg 5.1.8 的 V4L2 输入无法打开该 multiplanar 节点，x264 组通过 `V4l2Camera` 和原始 NV12 管道供帧。关闭 B 帧，GOP 为 15，软件端使用 `libx264 -preset ultrafast -tune zerolatency`。 [FFmpeg 设备探测](../../outputs/edgevision-m3-part-b/1n/software-v4l2-probe.log) · [采集记录](../../outputs/edgevision-m3-part-b/1n/software-feeder.log)

MPP DMA-BUF 硬编为 **14.941 FPS、14.804% CPU、20.332 ms/帧**，H.264 负载为 4.804 Mbps。x264 软编为 **15.015 FPS、144.219% CPU、34.012 ms/帧**，H.264 负载为 5.031 Mbps。软件 CPU 含采集进程，其中 FFmpeg 占用 135.021%、采集占用 9.199%，以单逻辑核为 100%。MPP 计时包含 DMA-BUF 导入和取包，x264 采用 `-benchmark_all` 记录送帧至取出首包的耗时。 [基准 §4.1](BENCHMARK_TEMPLATE.md#41-m3-part-b-单路推流实测2026-12-02) · [x264 统计](../../outputs/edgevision-m3-part-b/1n/software-summary.log) · [MPP 统计](../../outputs/edgevision-m3-part-b/1n/hardware-comparison-encoder.log)

## M3 Part C 鲁班猫 4 实时推理与推流（2026-12-02）

鲁班猫 4 使用 Debian 11、Linux `5.10.160 #16` 和 aarch64。编码和解码共用 `/dev/mpp_service`，权限为 `root:video 0660`，运行账号 `cat` 已加入 `video` 组。两个 uncached DMA heap 节点权限一致。到 1N 的 RTSP 输入路由为 `192.168.10.1 dev eth0 src 192.168.10.2`。 [板端环境](../../outputs/edgevision-m3-part-c/4/environment.log) · [部署和哈希核验](../../outputs/edgevision-m3-part-c/4/deployment.log)

| 组件 | 版本 | 二进制或动态库 SHA-256 |
| --- | --- | --- |
| Rockchip MPP | 开发包及运行库 `1.5.0-1`，pkg-config `1.3.8` | `9db8192bf6d4bd927a9b48df5a4154af81fd72975a3ca180dab26ad1455d9323` |
| FFmpeg libavformat | 开发包 `7:4.3.9-0+deb11u2`，ABI `58.45.100` | `a9a1ace9ae797b8d811ddd810454235bd6e8712d788566e74d110ac4dd4195a6` |
| FFmpeg libavutil | 开发包 `7:4.3.9-0+deb11u2`，ABI `56.51.100` | `c13dcf46e31d427f74252e8c584def880d4a5ef7f396da2c32778aec411338dd` |
| MediaMTX Linux arm64 | `v1.21.3`，`~/.local/bin/mediamtx-v1.21.3` | `a1621ba39c0aa58430809df28263865e37a75bb4d2f1c87e642ddf5f3f67b19d` |

板上 MediaMTX 官方归档 SHA-256 为 `27f038237cb5f77a724f6afc58eca2798f2bc4edf9989895631a80eeb41a4fe2`。验收部署使用仓库配置，1N 加载 `scripts/m3b_mediamtx.yml` 发布 `/cam`，4 加载 `scripts/m3c_mediamtx.yml` 发布 `/ev`。两板仅监听 `:8554` 上的 RTSP/TCP，配置关闭 MoQ。 [MediaMTX 官方发布](https://github.com/bluenviron/mediamtx/releases/tag/v1.21.3) · [1N 启停日志](../../outputs/edgevision-m3-part-c/1n/final-short-int-mediamtx.log) · [4 启停日志](../../outputs/edgevision-m3-part-c/4/final-short-int-mediamtx.log)

```bash
cmake -S . -B build-stream -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS=-Werror \
  -DEV_BUILD_RK3588=ON -DEV_BUILD_IPC=ON
cmake --build build-stream --parallel
# 4 号板的独立终端
~/.local/bin/mediamtx-v1.21.3 scripts/m3c_mediamtx.yml
./build-stream/edge_vision --src rtsp://192.168.10.1:8554/cam \
  --model models/yolov8n_i8.rknn --pool 3 --bitrate 5000000 --out rtsp://127.0.0.1:8554/ev
# Windows
ffplay -rtsp_transport tcp rtsp://192.168.1.135:8554/ev
```

MPP 解码器按设备对齐要求给出存储步长。以可见 1920×1080、步长 1920×1088 为例，Y 平面步长仍为每行 1920 字节，UV 平面从 `1920 * 1088` 字节开始。外部 DRM 池按 `mpp_frame_get_buf_size` 配置，最多 24 块。RGA 使用真实步长定位像素、使用可见宽高裁剪画面，OSD 同样只写可见区域并按 2×2 共用一对 UV。编码器向 MPP 同时传递可见宽高和真实步长。 [Rockchip MPP 开发指南](https://github.com/rockchip-linux/mpp/blob/develop/doc/Rockchip_Developer_Guide_MPP_EN.md)

解码画面可能继续供后续 P 帧参考。对有检测结果的帧，RGA3 将可见 NV12 像素复制到同样步长的独立 uncached DMA-BUF，OSD 在该缓冲内原地绘制并用 `DMA_BUF_IOCTL_SYNC` 包围 CPU 写入，MPP 编码器随后直接导入该 fd。无框帧由编码器直接导入解码 fd。

本机 Debian x86_64 容器以 `-Werror`、`EV_ENABLE_ASAN=ON` 和非 PIE 复验，ASan/LSan CTest **7/7**，其中 `test_osd` 验证了 1080 可见行、1088 存储行、UV 起点和四周填充的边界。另完成 MPP 解码、RGA、RKNN 池、RTSP 拉流和主程序的 `-Werror` 语法检查。两板的 SSH 在环境核验后中断，板端构建、信号退出及跨板长测等待恢复。 [本机 CTest](../../outputs/edgevision-m3-part-c/local-verify-bounded.log) · [硬件 SDK 语法检查](../../outputs/edgevision-m3-part-c/local-sdk-syntax.log)

本机回环使用 MediaMTX v1.21.3 和两段合成 H.264 推流复测断流。拉流器在同一进程内建立两次 TCP 会话，两次均从带 SPS/PPS 的 IDR 恢复。导出的 Annex-B 分别解码 35 帧和 18 帧，FFmpeg `-xerror` 及拉流器 ASan/LSan 均通过。 [本机重连日志](../../outputs/edgevision-m3-part-c/local-rtsp-reconnect.log)

### 2026-12-03 双板验收

Windows 恢复到两板管理地址的 SSH 连接，利用已有的 M3 部署身份和固定主机公钥验证，两次登录均退出 0。源码同步到两板的 `/tmp/edgevision-m3c-acceptance-20261203`，4 另校验 `models/yolov8n_i8.rknn` 的 SHA-256，路由确认经 `eth0` 从 `192.168.10.2` 访问 `192.168.10.1`。 [1N SSH](../../outputs/edgevision-m3-part-c/1n/ssh-prior-config.log) · [4 SSH](../../outputs/edgevision-m3-part-c/4/ssh-prior-config.log) · [4 路由](../../outputs/edgevision-m3-part-c/4/preflight.log) · [源码清单](../../outputs/edgevision-m3-part-c/source-manifest.log) · [模型核验](../../outputs/edgevision-m3-part-c/4/sync-model.log)

两板以 `-DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON -DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror' -DCMAKE_EXPORT_COMPILE_COMMANDS=ON` 配置，4 使用 `-DEV_BUILD_RK3588=ON`，1N 使用 `OFF`。Release 关闭两种 sanitizer。ASan/LSan 用 Debug、`-DEV_ENABLE_ASAN=ON -DEV_ENABLE_TSAN=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie`，编译补 `-fno-pie`，CTest 使用 `ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23`。TSan 用独立 Debug 目录以及 `-DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=ON`，CTest 使用 `TSAN_OPTIONS=halt_on_error=1:exitcode=66`。每组执行 `cmake --build <目录> --parallel 3`，然后在构建目录内执行 `ctest --output-on-failure`。4 的 CTest 3.18 需要切换目录，首次使用 `--test-dir` 返回 0 但未发现测试，已保留原始日志。 [4 命令与环境](../../outputs/edgevision-m3-part-c/4/build-session.log) · [4 首次 CTest](../../outputs/edgevision-m3-part-c/4/release-ctest-initial.log) · [1N 命令与环境](../../outputs/edgevision-m3-part-c/1n/build-session.log)

4 每秒分段 P50/P99 修复后的三组构建均退出 0、编译警告 0，Release、ASan/LSan、TSan 均为 7/7 且 CTest 退出 0。1N 的 Release 与 ASan/LSan 构建同样退出 0、编译警告 0、CTest 7/7。1N 的附加全量 TSan 构建在 GCC 12 的 NV12 OSD `atomic_thread_fence` 报 `-Werror=tsan`，构建退出 2。随后按并发测试范围构建 `test_queue test_reorder test_npu_pool`，构建退出 0、编译警告 0，CTest 3/3、退出 0。 [4 重建命令](../../outputs/edgevision-m3-part-c/4/final-build-session.log) · [4 Release](../../outputs/edgevision-m3-part-c/4/final-release-ctest.log) · [4 ASan/LSan](../../outputs/edgevision-m3-part-c/4/final-asan-ctest.log) · [4 TSan](../../outputs/edgevision-m3-part-c/4/final-tsan-ctest.log) · [1N Release](../../outputs/edgevision-m3-part-c/1n/release-ctest.log) · [1N ASan/LSan](../../outputs/edgevision-m3-part-c/1n/asan-ctest.log) · [1N 全量 TSan 尝试](../../outputs/edgevision-m3-part-c/1n/tsan-build.log) · [1N TSan 并发构建](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-build.log) · [1N TSan 并发 CTest](../../outputs/edgevision-m3-part-c/1n/tsan-concurrency-ctest.log)

短测中，4 收到 SIGINT 后用时 0.268 s 退出 0，ASan/LSan 版收到 SIGTERM 后用时 5.282 s 退出 0，未见 sanitizer 报告。1N 两次 SIGTERM 均退出 0。Windows FFmpeg 9.1 各次拉流退出 0，探测到 1920×1080、H.264 Constrained Baseline、标称 15 FPS、`has_b_frames=0`。实测解码储存步长为 1920×1088。Windows 抓帧可见绿色检测框和标签，未见色度错位或行错位。 [SIGINT 汇总](../../outputs/edgevision-m3-part-c/final-short-int-summary.log) · [SIGTERM 汇总](../../outputs/edgevision-m3-part-c/final-short-term-summary.log) · [Windows 探测](../../outputs/edgevision-m3-part-c/pc/final-short-int-probe.log) · [Windows 抓帧](../../outputs/edgevision-m3-part-c/pc/short-int-03.png)

4 的应用退出前 FD 日志为 `3 → 6`。板端 SDK 追踪显示 DMA heap 和 DRM 卡的进程级 FD 在此日志之后关闭，librga 1.9.2 保持 `/dev/rga` 至进程退出，其兼容 API `c_RkRgaDeInit` 直接返回。短测的应用和 MediaMTX 都退出 0，且各 PID 在回收后无 `/proc` 条目。 [FD 追踪](../../outputs/edgevision-m3-part-c/4/sdk-fd-lifetime-probe.log) · [4 SIGINT](../../outputs/edgevision-m3-part-c/4/final-short-int-session.log) · [4 SIGTERM](../../outputs/edgevision-m3-part-c/4/final-short-term-session.log)

首次长测在 MediaMTX 报告 Windows 读端队列溢出后，FFmpeg 在 11.464100 s 的输出时间戳处报告 H.264 解码错误，Windows 进程退出码为 `3199971767`。4 的 `m3c_mediamtx.yml` 将出包队列从默认 512 增至 2048 个包。Windows FFmpeg 9.1 拒绝将 `-thread_queue_size` 用于输入，第二次尝试在读流前退出 `4294967274`。第三次用 1 MiB 套接字请求缓冲和四个解码线程，出现读端队列溢出与解码错误，退出 `3199971767`。随后只复制码流的预检也超时，退出 `4294957242`。同期 Windows 到 4 的 8 次 ping 有 3 次超时，收到的响应为 431–3,031 ms。4 上临时关闭 WLAN 节能的预检录制退出 0，但离线解码仍发现损坏帧并退出 `3199971767`。 [首次 MediaMTX 日志](../../outputs/edgevision-m3-part-c/4/soak-mediamtx.log) · [首次拉流](../../outputs/edgevision-m3-part-c/pc/soak-pull.log) · [第二次拉流](../../outputs/edgevision-m3-part-c/pc/soak-v2-pull.log) · [第三次拉流](../../outputs/edgevision-m3-part-c/pc/soak-v3-pull.log) · [复制预检](../../outputs/edgevision-m3-part-c/pc/recorder-preflight-pull.log) · [WLAN 诊断](../../outputs/edgevision-m3-part-c/pc/wlan-diagnostic.log) · [关闭节能后预检解码](../../outputs/edgevision-m3-part-c/pc/recorder-wlan-off-decode.log) · [MediaMTX v1.21.3 默认配置](https://raw.githubusercontent.com/bluenviron/mediamtx/v1.21.3/mediamtx.yml)

完整长测使用同一个 Windows RTSP/TCP 录制会话，将 H.264 按原 RTP 时间基实时写入临时 NUT 文件，然后以 `-xerror` 解码与抽帧。录制、全帧解码和三次抽帧均退出 0。4 和 1N 的应用及 MediaMTX 收到 SIGTERM 后均退出 0，长测应用退出分别耗时 0.468 s 和 0.117 s，回收后无对应 PID 的 `/proc` 条目。长测结束后将 4 WLAN 节能恢复为 `on`，命令退出 0。 [长测基准](BENCHMARK_TEMPLATE.md#42-m3-part-c-单路实时分析) · [4 命令与退出](../../outputs/edgevision-m3-part-c/4/soak-board-pc-session.log) · [1N 命令与退出](../../outputs/edgevision-m3-part-c/1n/soak-board-pc-session.log) · [Windows 命令及结果](../../outputs/edgevision-m3-part-c/soak-summary.log) · [WLAN 节能恢复](../../outputs/edgevision-m3-part-c/4/wlan-power-save-restore.log)

最终检查确认两板无活动流水线或 MediaMTX 进程，RTSP 端口无监听。清除两板对应的 M3 Part C 临时授权条目和 Windows 本地临时密钥对。Windows 保留逐帧解码日志及始、中、末抓帧，临时录制的哈希和大小记录后删除文件。 [1N 进程检查](../../outputs/edgevision-m3-part-c/1n/post-run-audit.log) · [4 进程检查](../../outputs/edgevision-m3-part-c/4/post-run-audit.log) · [1N 临时授权清理](../../outputs/edgevision-m3-part-c/1n/temporary-key-cleanup.log) · [4 临时授权清理](../../outputs/edgevision-m3-part-c/4/temporary-key-cleanup.log) · [Windows 临时密钥清理](../../outputs/edgevision-m3-part-c/temporary-key-cleanup.log) · [临时录制清理](../../outputs/edgevision-m3-part-c/pc/scratch-recordings.log)

## M4 Part A 双板复测（2026-12-03）

在鲁班猫 4（GCC 10.2.1）和鲁班猫 1N（GCC 12.2.0）上串行使用独立的临时构建目录。共用配置为 `-DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror' -DEV_BUILD_TESTS=ON -DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON`。4 使用 `-DEV_BUILD_RK3588=ON`，1N 使用 `OFF`。每组执行 `cmake --build <目录> --parallel 3`，进入对应构建目录后运行 `ctest --output-on-failure`。 [4 环境及命令](../../outputs/edgevision-m4-part-a/4/reverification/session.log) · [1N 环境及命令](../../outputs/edgevision-m4-part-a/1n/reverification/session.log)

- Release 使用 `-DCMAKE_BUILD_TYPE=Release -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=OFF`。
- ASan/LSan 使用 `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=ON -DEV_ENABLE_TSAN=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie`，编译标志追加 `-fno-pie`。CTest 环境为 `ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23`。
- TSan 使用 `-DCMAKE_BUILD_TYPE=Debug -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=ON`。CTest 环境为 `TSAN_OPTIONS=halt_on_error=1:exitcode=66`。

两板六组 CTest 均通过 10/10，完整 TSan 套件包含 `osd`、`tracker`、`gateway` 与 `mqtt`。4 和 1N 的 SSH 与板端脚本均退出 0，清理日志均记录 `residual_process_count=0`、`workspace_removed=yes` 和 `authorized_keys_unchanged=yes`。复测使用已有 SSH 身份，未生成临时密钥。 [双板测试结果](BENCHMARK_TEMPLATE.md#43-m4-part-a-双板构建与-sanitizer-复测2026-12-03) · [4 清理](../../outputs/edgevision-m4-part-a/4/reverification/post-run-cleanup.log) · [1N 清理](../../outputs/edgevision-m4-part-a/1n/reverification/post-run-cleanup.log)

### M4 Part B 四路运行环境（2026-12-03）

两个板端按顺序部署并构建，临时目录为 `/tmp/edgevision-m4-part-b-20261203`。1N 使用 `-DEV_BUILD_RK3588=OFF` 并生成 `release/ev_ipc`，4 使用 `-DEV_BUILD_RK3588=ON` 并生成 `release/edge_vision`。两板 CMake 配置、全量 Release 编译、CTest 和 MediaMTX 配置校验均返回 0。 [1N 构建](../../outputs/edgevision-m4-part-b/1n/release-build.log) · [4 构建](../../outputs/edgevision-m4-part-b/4/release-build.log)

```bash
# 在 4 上使用 ON，在 1N 上改为 OFF。
rk3588=ON
cmake -S . -B release -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS='-Wall -Wextra -Werror' \
  -DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON -DEV_BUILD_RK3588="$rk3588" \
  -DEV_ENABLE_ASAN=OFF -DEV_ENABLE_TSAN=OFF -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
cmake --build release --parallel 3
(cd release && ctest --output-on-failure)
```

4 安装的 `mosquitto` 和 `mosquitto-clients` 包版本均为 `2.0.11-1+deb11u2`，broker 与客户端工具均报告 2.0.11。原镜像的 APT 安装返回 100，访问常规 Debian 镜像时 SSH 断开返回 255。最终从 Debian Archive 下载缺失包，逐一与板端 APT 索引的 SHA-256 对照，通过后安装，APT 返回 0。随后停用包自动启动的系统服务，使测试 broker 在独立进程中仅监听 `127.0.0.1:1883`。Broker `-h` 返回 3、订阅工具 `--help` 返回 1，二者均打印了版本。 [原镜像失败](../../outputs/edgevision-m4-part-b/4/mqtt-packages.log) · [SSH 中断记录](../../outputs/edgevision-m4-part-b/4/mqtt-official-retry.log) · [归档包校验](../../outputs/edgevision-m4-part-b/4/mqtt-download-transfer.log) · [安装日志](../../outputs/edgevision-m4-part-b/4/mqtt-installed.log) · [MQTT 版本与监听](../../outputs/edgevision-m4-part-b/4/mqtt-versions.log)

1N 和 4 均运行 MediaMTX v1.21.3。1N 配置发布 `cam` 与 `sim1..sim3`。4 配置发布 `ev0..ev3`，`writeQueueSize: 2048`。短测和长测均使用以下命令，从 4 的 `eth0` 走 192.168.10.0/24 直连拉流。 [1N 启动命令与 PID](../../outputs/edgevision-m4-part-b/1n/feed-ready/supervisor.log) · [4 故障测试命令与 PID](../../outputs/edgevision-m4-part-b/fault-isolation/4/supervisor.log)

```bash
# 1N
$HOME/.local/bin/mediamtx-v1.21.3 scripts/m4_1n_mediamtx.yml
./release/ev_ipc --device /dev/video0 --width 1920 --height 1080 --fps 15 --bitrate 5000000 \
  --url rtsp://127.0.0.1:8554/cam
bash scripts/m4_1n_sim_streams.sh clips/sim1.mp4 clips/sim2.mp4 clips/sim3.mp4

# 4
$HOME/.local/bin/mediamtx-v1.21.3 scripts/m4_4_mediamtx.yml
/usr/sbin/mosquitto -c /tmp/edgevision-m4-part-b-20261203/mosquitto-part-b.conf -v
mosquitto_sub -h 127.0.0.1 -p 1883 -t edgevision/alerts
./release/edge_vision \
  --channel 0,rtsp://192.168.10.1:8554/cam,rtsp://127.0.0.1:8554/ev0 \
  --channel 1,rtsp://192.168.10.1:8554/sim1,rtsp://127.0.0.1:8554/ev1 \
  --channel 2,rtsp://192.168.10.1:8554/sim2,rtsp://127.0.0.1:8554/ev2 \
  --channel 3,rtsp://192.168.10.1:8554/sim3,rtsp://127.0.0.1:8554/ev3 \
  --model models/yolov8n_i8.rknn --pool 3 --mqtt 127.0.0.1:1883 \
  --mqtt-topic edgevision/alerts --alert-cooldown-ms 5000 --track-buffer 30
```
