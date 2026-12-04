# IMX415 摄像头驱动与设备树笔记

[NOTE] M5 Part B 在鲁班猫 1N（RK3566）上读取了运行中的设备树、I²C 绑定、媒体拓扑、格式、控件和日志。板端为 aarch64 Linux `6.1.99-rk356x #9`。本文用 [SPEC] 标记接口或绑定约定，用 [NOTE] 标记实测与有出处的源码解读，用 [BUG] 标记已找到证据的配置或诊断陷阱，用 [?] 标记现有证据无法确认的行为。采集命令、逐项退出状态和原始输出可互相对照。 [内核版本](../../outputs/edgevision-m5-part-b/1n/kernel.log) · [板型](../../outputs/edgevision-m5-part-b/1n/board-model.log) · [主采集命令](../../outputs/edgevision-m5-part-b/1n/commands-main.log)

## 1. 从传感器到编码器

```mermaid
flowchart TD
    I2C["RK3566 I²C1 · 100 kHz"]
    CLK["固定 MCLK · 37.125 MHz"]
    GPIO["Reset 低有效 · PWDN 高有效（DT）"]
    RAIL["DVDD / DOVDD / AVDD · 内核使用 dummy regulator"]
    SENSOR["IMX415 物理传感器"]
    SD["imx415 驱动 · m00_b_imx415 1-001a · subdev3"]
    PHY["rockchip-csi2-dphy0 · subdev2"]
    CSI["rkisp-csi-subdev · subdev1"]
    ISP["rkisp-isp-subdev · subdev0"]
    CIF["rkcif_mipi_lvds / sditf · DT disabled"]
    STATS["rkisp-statistics · video8"]
    AIQ["rkaiq_3A_server · AE / AWB / AF"]
    PARAMS["rkisp-input-params · video9"]
    VID["rkisp_mainpath · video0 · MPLANE, NV12, 1 内存平面"]
    CAM["V4l2Camera · S_FMT → REQBUFS → QUERYBUF → EXPBUF"]
    VB2["V4L2 / VB2 · QBUF → STREAMON → poll → DQBUF"]
    MPP["MPP H.264 · 导入帧的 DMA-BUF fd"]

    I2C --- SENSOR
    CLK --> SENSOR
    GPIO --- SENSOR
    RAIL --- SENSOR
    SD -. I²C 寄存器控制 .-> SENSOR
    SENSOR -->|"CSI-2，数据 lane 1 / 2，SGBRG10"| PHY
    SD -. 媒体图中的传感器源 pad .-> PHY
    PHY --> CSI --> ISP --> VID
    PHY -. 此板未启用的 CIF 路径 .-> CIF
    ISP --> STATS --> AIQ --> PARAMS --> ISP
    AIQ -. 传感器曝光与增益控制 .-> SD
    VID --> CAM --> VB2 --> MPP
    MPP -. 最后一个帧引用释放后 QBUF .-> VB2
```

[BUG] 调试此板时，若按四条数据 lane 配置接收端、沿 CIF 查找当前主链，或用 `NV12M` 解释应用拿到的一个 fd，会定位到错误的层。设备树中启用的传感器端点是 `data-lanes = <1 2>`，D-PHY 下游是 `rkisp-vir0`。主采集端实际 FourCC 为 `NV12`，通过 multiplanar API 返回一个内存平面。电气连线以设备树与启动日志为证，本次未量测引脚波形。 [设备树原始属性](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [启动及历史流日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log) · [媒体图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [采集格式](../../outputs/edgevision-m5-part-b/1n/video0.log)

## 2. 1N 正在使用的设备树

[SPEC] `compatible` 供设备与驱动匹配，`reg` 按父总线的地址空间解释。媒体绑定用 `port` 组织接口，用 `endpoint` 描述链路的一端，用 `remote-endpoint` 保存对端的 phandle。解析一对端点时应同时核对反向引用、双方父节点的 `status` 和各自的 lane 配置。端点编号与运行时 media pad 编号属于不同命名空间。 [设备树规范](https://www.devicetree.org/specifications/) · [V4L2 sub-device API](https://www.kernel.org/doc/html/v6.1/driver-api/media/v4l2-subdev.html)

| 现场节点或属性 | 解读 |
| --- | --- |
| `/i2c@fe5a0000/imx415@1a` | `compatible = "sony,imx415"`，`reg = <0x1a>`，`status = "okay"`。父控制器 `clock-frequency = <100000>`。sysfs 实例为 `1-001a`，名称 `imx415`，modalias 为 `of:Nimx415T(null)Csony,imx415`，`of_node` 指回该节点，`driver` 指向 `/sys/bus/i2c/drivers/imx415`。 |
| `clock-names`、`clocks` | `"xvclk"`、`<0xd3>`。phandle 指向 `/external-camera-37m-clock`，其 `clock-frequency = <37125000>`，`#clock-cells = <0>`。这是节点声明的外部固定时钟频率。 |
| `reset-gpios`、`pwdn-gpios` | 分别为 `<0x3b 20 1>` 和 `<0x3b 19 0>`，均引用 `/pinctrl/gpio@fdd60000`。标准 GPIO flags 中 `1` 为低有效、`0` 为高有效。逻辑值经 GPIO descriptor 转换为引脚电平。 |
| 模组属性 | `rockchip,camera-module-index = <0>`，`rockchip,camera-module-facing = "back"`，`rockchip,camera-module-name = "CMK-OT1522-FG3"`，`rockchip,camera-module-lens-name = "CS-P1150-IRC-8M-FAU"`。这些值可与实体名称和 IQ 文件名交叉核对。 |
| 供电属性 | IMX415 节点缺少 `avdd-supply`、`dovdd-supply`、`dvdd-supply` 和 `power-gpios`。板端日志逐一记录了 dummy regulator，并记录 `Failed to get power-gpios` 后继续识别到 ID `0xe0`。 |
| D-PHY 与 ISP | `/csi2-dphy0` 为 `rockchip,rk3568-csi2-dphy`，`rockchip,hw = <0x110>` 指向 `/csi2-dphy-hw@fe870000`。 `/rkisp-vir0` 为 `rockchip,rkisp-vir`，`rockchip,hw = <0x7c>` 指向 `/rkisp@fdff0000`（`rockchip,rk3568-rkisp`）。这四个节点均为 `okay`。 |
| CIF | `/rkcif@fdfe0000` 为 `okay`，且有 `rkcifhw` 启动消息。`/rkcif_mipi_lvds`（`rockchip,rkcif-mipi-lvds`）及 `/rkcif_mipi_lvds_sditf` 均为 `disabled`。 |

[NOTE] 下表按 live tree 的 big-endian cells 解出两对双向引用。D-PHY 输入端同一 `port@0` 下还有连接禁用传感器的备选端点，所以只看 `endpoint@N` 存在不足以认定链已启用。 [设备树反编译片段与 dtc 警告](../../outputs/edgevision-m5-part-b/1n/device-tree-dtc.log) · [原始属性及端点解析](../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [I²C sysfs](../../outputs/edgevision-m5-part-b/1n/i2c.log)

| 本端路径和 phandle | 对端路径和 phandle | `data-lanes` |
| --- | --- | --- |
| `/i2c@fe5a0000/imx415@1a/port/endpoint`，`0x112` | `/csi2-dphy0/ports/port@0/endpoint@2`，`0xd4` | 两端均为 `<1 2>` |
| `/csi2-dphy0/ports/port@1/endpoint@1`，`0x7d` | `/rkisp-vir0/port/endpoint@0`，`0x116` | 两端均无该属性 |

[?] 此 DT 的 `pwdn-gpios` 与驱动申请的 `power-gpios` 是两个不同的属性名。板端印证了后者申请失败。现有证据无法确定 PWDN 的实际驱动来源、三条物理电源轨的供电方式和上电波形。dummy regulator 是内核资源抽象，不能用来推算电压或断定电源轨状态。 [板端启动日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log) · [LubanCat BSP GPIO 申请](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L3889-L3897)

## 3. `drivers/media/i2c/imx415.c` 的生命周期

[NOTE] `CONFIG_VIDEO_IMX415=y`，`/sbin/modinfo imx415` 显示 `filename: (builtin)`，因此已绑定的传感器不会出现在 `lsmod`。内核符号表可读且隐藏了地址，含 `imx415_probe`、`imx415_set_fmt`、`imx415_s_stream`、`imx415_set_ctrl` 及 runtime PM 和电源回调符号。板端装有同 release 的 headers，搜索 headers 和其他可读源码目录未找到 `imx415.c`，工作区文件名搜索也未命中。 [配置](../../outputs/edgevision-m5-part-b/1n/kernel-config.log) · [modinfo](../../outputs/edgevision-m5-part-b/1n/modinfo-imx415-sbin.log) · [lsmod](../../outputs/edgevision-m5-part-b/1n/modules.log) · [符号](../../outputs/edgevision-m5-part-b/1n/kernel-symbols.log) · [板端源码搜索](../../outputs/edgevision-m5-part-b/1n/kernel-source-search.log) · [本机源码搜索](../../outputs/edgevision-m5-part-b/1n/host-source-search.log)

[?] 以下行号和寄存器行为以固定提交的公开 Rockchip 和 LubanCat 6.1 源码为准。LubanCat 源码的双 lane RAW10、MCLK、分辨率和 `Get capture_mode failed` 日志与现场吻合。两个参考版本的双 lane 模式表有差异，例如 Rockchip 参考版本首项为 RAW12。尚未取得板端内核构建对应的精确提交或直接读到寄存器事务，不能把参考树的每条语句归为板端事实。 [源码下载与符号定位](../../outputs/edgevision-m5-part-b/1n/public-source-verification.log) · [Rockchip 双 lane 模式表](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/i2c/imx415.c#L1306-L1349) · [LubanCat 双 lane 模式表](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L1911-L1971)

### 匹配、探测与注册

1. [SPEC] I²C 核心根据 DT 创建 `i2c_client`，匹配 `imx415_i2c_driver.driver.of_match_table` 的 `sony,imx415` 后调用 `imx415_probe`。sysfs 出现 I²C 设备表示客户端已枚举，`driver` 链接坐实已绑定，媒体图出现传感器则还需异步注册和管线组装成功。 [I²C 绑定](../../outputs/edgevision-m5-part-b/1n/i2c.log) · [Rockchip 驱动注册](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/i2c/imx415.c#L3366-L3392)
2. [NOTE] 参考 `probe` 读取模组四属性和可选 HDR 模式，以 `v4l2_fwnode_endpoint_parse` 获取 lane 数并选择模式表。随后取得 `xvclk`、GPIO、pinctrl、regulator，初始化 mutex、`v4l2_i2c_subdev_init` 和控件 handler。上电后进行 I²C ID 检查。参考代码用 `0x311a` 和期望值 `0xe0`，板端日志证实检测值 `0xe0`。 [LubanCat probe](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L3799-L3930) · [Rockchip 寄存器常量](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/i2c/imx415.c#L77-L105) · [识别日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)
3. [NOTE] 参考代码设 `MEDIA_ENT_F_CAM_SENSOR` 和一个 source pad，并在相应配置下设置 subdev 设备节点与事件标志。`v4l2_async_register_subdev_sensor` 把传感器交给异步匹配框架，下游 notifier 可按固件节点关系绑定它。完成后 `pm_runtime_set_active`、`pm_runtime_enable`、`pm_runtime_idle` 允许空闲掉电。失败路径按已完成阶段清理实体、断电、释放控件；remove 则注销 subdev 并关闭 runtime PM。现场日志能跟到 D-PHY 匹配传感器、RKISP notifier 完成。 [Rockchip 注册、清理与 remove](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/i2c/imx415.c#L3280-L3363) · [现场 notifier](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

### Runtime PM、模式与开流

[NOTE] 两份参考代码的常规 `__imx415_power_on` 顺序一致。先选择可用的 default pinctrl，若取得 `power` GPIO 则置逻辑 1，等待 10–20 ms，置 reset 逻辑 0 释放复位，再等待 10–20 ms。按模式请求并启用 `xvclk`，批量启用 regulator，等 20–30 ms 后返回供调用方执行 I²C。断电路径置 reset 逻辑 1、停时钟、尝试切到 sleep pinctrl、关闭可用 power GPIO 和 regulator。runtime resume/suspend 调用这两个电源函数。参考代码还为 thunderboot 保留分支。实板上的三条 dummy regulator 和缺失的 power GPIO 限制了这段代码可控制的硬件资源。 [LubanCat 电源函数](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L3240-L3330) · [板端电源相关日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

[NOTE] 模式表项把 Bayer media-bus code、尺寸、位深、HTS/VTS、链路频率、MCLK、HDR/虚拟通道和寄存器表绑在一起。RAW10/12 每个位置保存一项 Bayer 采样，GBRG 的颜色由像素位置决定。`imx415_set_fmt` 选取匹配的模式并回填 bus code 与尺寸。TRY 更新调用者的试探状态，ACTIVE 更新当前模式及 blanking、link frequency、pixel rate 控件。`/dev/video0` 的 `S_FMT` 则面向 RKISP 输出与内存布局，两种格式分别核对。实板 pad 当前回读 `SGBRG10_1X10/3864x2192@10000/150000`，即报告的 15 fps 帧间隔。 [LubanCat set_fmt](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L2112-L2157) · [现场 pad 格式](../../outputs/edgevision-m5-part-b/1n/media-media0.log)

[NOTE] 参考 `s_stream(1)` 在 mutex 下取得 runtime PM 引用，常规路径先写全局表和模式表，再通过 `__v4l2_ctrl_handler_setup` 重放控件，按需应用 HDR 初始曝光，最后向模式控制寄存器 `0x3000` 写 0 退出 standby。`s_stream(0)` 写 1 并释放 PM 引用。PM 或模式配置失败时回收对应引用。[?] 板端以历史 `s_stream` 和控件日志佐证阶段，未追踪单条 I²C 写。 [Rockchip 开关流实现](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/i2c/imx415.c#L2487-L2570) · [现场流日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

[BUG] 板端历史 `write reg array error` 后仍出现模式表延时和持续的曝光、增益更新。可解释这条消息的源码路径是 LubanCat 双 lane RAW10 模式设置 `global_reg_list = NULL`，而参考 `imx415_write_array(NULL)` 会打印该消息并返回 0。排障时继续检查后续 I²C 返回、`start stream failed while write regs` 和出帧结果。 [?] 现场未跟踪打印分支参数，空表是与证据相符的解释。 [公开板级模式表与表写入函数](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L1911-L2029) · [原始历史日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

### 控件与传感器时序

| 控件 | 1N 读取值 | LubanCat 6.1 参考行为 |
| --- | --- | --- |
| `V4L2_CID_EXPOSURE` | `1688`，范围 `4…2242`，步长 1 | 线性模式按行表达，`SHR0 = cur_vts − exposure`，写 `0x3050…0x3052`。 |
| `V4L2_CID_ANALOGUE_GAIN` | `4`，范围 `0…240`，步长 1 | 线性模式将增益码拆到 `0x3090/0x3091`，由传感器解释该码。 |
| `V4L2_CID_VBLANK` | `58`，范围 `58…30575` | 线性模式 `VTS = height + vblank`，更新曝光上限为 `VTS − 8`，写帧长寄存器 `0x3024…0x3026`。用现场数值可得 `2192 + 58 = 2250`，故曝光上限 `2242`。 |
| `V4L2_CID_HBLANK` | `4936`，只读 | 由模式的 `hts_def − width` 派生，和行时序相关。 |
| `V4L2_CID_LINK_FREQ`、`V4L2_CID_PIXEL_RATE` | 菜单索引 1 对应 `446000000 Hz`，pixel rate `178400000` 且只读 | 参考驱动按 DDR 和 lane 数计算 `446 MHz × 2 × 2 ÷ 10`。每 lane 约 `892 Mbit/s`，与历史 D-PHY 日志一致。该控件口径下的派生值用于描述链路，帧间隔直接以 pad 回读佐证。 |

[NOTE] 参考 `imx415_set_ctrl` 在空闲时仍维护 VBLANK 与曝光范围的依赖。若 `pm_runtime_get_if_in_use` 未取得活跃设备引用，则跳过硬件写，开流时再重放。HDR 模式的曝光约束和写寄存器路径另有处理。板端历史日志同时出现 VTS、SHR0 和模拟增益变化，现场控件是读取时的快照。 [IMX415 subdev 控件](../../outputs/edgevision-m5-part-b/1n/v4l-subdev3.log) · [LubanCat 控件回调](https://github.com/LubanCat/kernel/blob/702084600d7412132ab92c93906abd2da41c9d3d/drivers/media/i2c/imx415.c#L3561-L3686) · [链路与控件日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

## 4. 媒体拓扑、ISP 与 3A

[SPEC] Media Controller 图由实体、源/汇 pad 和有向链接组成。沿每个 `[ENABLED]` 数据链接从 source 到 sink 追踪。subdev 节点可查询 pad 格式或控件，视频节点承载相应的图像或元数据队列。 [Media Controller 设备模型](https://www.kernel.org/doc/html/v6.1/userspace-api/media/mediactl/media-controller-model.html)

[NOTE] `/dev/media0` 的启用链从 `m00_b_imx415 1-001a:0` 到 `rockchip-csi2-dphy0:0`，再经 D-PHY 源 pad 1 → `rkisp-csi-subdev:0` → CSI 源 pad 1 → `rkisp-isp-subdev:0`。ISP sink 接受 RAW10 `3864×2192`，报告 crop `(12,16)/3840×2160`。ISP 源 pad 2 报告 `YUYV8_2X8/3840×2160`，并连到 mainpath、selfpath 和 iqtool。主节点的输出协商是 `1920×1080 NV12`。raw write 有独立链接，raw read 到 ISP sink 的链接显示为 `[]`。 [实时 media-ctl 图](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [video0 格式](../../outputs/edgevision-m5-part-b/1n/video0.log)

[NOTE] RKISP 负责 Bayer 去马赛克、颜色处理及主路径的缩放和 YUV 输出。自动亮度和白平衡来自反馈环。ISP 源 pad 3 把统计送到 `rkisp-statistics`（`/dev/video8`），AIQ 消费统计后经 `rkisp-input-params`（`/dev/video9` → ISP sink pad 1）更新 ISP 参数。AE 可调传感器曝光与模拟增益，AWB 结合色彩统计与 IQ 标定更新通道增益。AF 属于 3A 框架，[?] 此次图里未见 lens actuator 实体，未验证自动对焦。NV12 的格式回读只验证内存布局，曝光与色彩质量需要结合反馈环与实拍判断。 [统计及参数链接](../../outputs/edgevision-m5-part-b/1n/media-media0.log) · [参数入队及传感器更新日志](../../outputs/edgevision-m5-part-b/1n/dmesg.log)

[NOTE] `rkaiq_3A.service` 为 `active/running`，其 `ExecStart` 运行 `/etc/init.d/rkaiq_3A.sh start`，launcher 启动无额外参数的 `/usr/bin/rkaiq_3A_server` 并将日志交给 logger。`MainPID=0` 时实际进程表仍有 PID 307。完整启动 journal 明确记录 `rk_aiq_uapi_sysctl_init success` 及加载路径 `/etc/iqfiles/imx415_CMK-OT1522-FG3_CS-P1150-IRC-8M-FAU.json`（原日志路径有重复斜杠）。此板 IQ 文件为 JSON。后续 journal 有历史 `/dev/media0` stream start/stop 事件和 AIQ 引擎起停，配合 `first params buf queue` 及 AEC 控件变化判断反馈环是否进入工作态。 [服务](../../outputs/edgevision-m5-part-b/1n/aiq-rkaiq_3A.service.log) · [launcher](../../outputs/edgevision-m5-part-b/1n/aiq-launcher.log) · [进程](../../outputs/edgevision-m5-part-b/1n/aiq-process.log) · [IQ 加载](../../outputs/edgevision-m5-part-b/1n/aiq-iq-journal.log) · [IQ 路径](../../outputs/edgevision-m5-part-b/1n/aiq-files.log) · [历史流事件](../../outputs/edgevision-m5-part-b/1n/aiq-rkaiq_3A.service-journal.log)

[SPEC] `V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE` 选择 ioctl 的结构和 plane 数组，FourCC 决定像素布局。NV12 有 Y、交错 UV 两个图像分量平面，连续 NV12 可由一个 V4L2 内存平面描述。`V4L2_PIX_FMT_NV12M` 的 FourCC 为 `NM12`，允许两个内存平面独立放置，逐平面导出 fd。现场 `ENUM_FMT` 同时列出 `NV12` 和 `NM12`，当前格式为全量程 `NV12`、一个内存平面、每行 1920 字节、`sizeimage=3110400`。在本次布局下 UV 从 `1920 × 1080` 字节处开始。M1 记录和 M3 发送端日志均使用连续 NV12，M3 日志还记录了 4 个 MMAP 缓冲均成功导出。 [Linux 平面 API](https://www.kernel.org/doc/html/v6.1/userspace-api/media/v4l/planar-apis.html) · [NV12 与 NV12M 布局](https://www.kernel.org/doc/html/v6.1/userspace-api/media/v4l/pixfmt-yuv-planar.html) · [现场格式](../../outputs/edgevision-m5-part-b/1n/video0.log) · [M1 环境记录](ENV_REPORT.md) · [M3 发送日志](../../outputs/edgevision-m3-part-b/1n/soak-encoder.log)

## 5. 从 `V4l2Camera` 到 VB2 与 DMA-BUF

[NOTE] 公开 Rockchip 6.1 参考链由 `video_ioctl2` 和 `v4l2-ioctl.c` 调度到 RKISP 的 `v4l2_ioctl_ops`。格式与能力交给 RKISP，队列操作经 `videobuf2-v4l2.c` 的 `vb2_ioctl_*` 到 `videobuf2-core.c`，再由驱动的队列回调或内存后端落地。下表逐项对应仓库的 `V4l2Camera`。 [采集实现](../src/capture/v4l2_camera.cpp) · [Rockchip ioctl 调度](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/v4l2-core/v4l2-ioctl.c#L2824-L2837) · [RKISP ioctl ops](https://github.com/rockchip-linux/kernel/blob/77168c8d5ab82399f65a80e9f807b50ba37cf483/drivers/media/platform/rockchip/isp/capture.c#L1761-L1783) · [Linux VB2 接口](https://www.kernel.org/doc/html/v6.1/driver-api/media/v4l2-videobuf2.html)

| 用户态调用 | 内核角色与应用约束 |
| --- | --- |
| `open(O_RDWR \| O_NONBLOCK \| O_CLOEXEC)`、`VIDIOC_QUERYCAP` | 打开 video node 并获取设备能力。应用优先用 `device_caps`（当声明 `V4L2_CAP_DEVICE_CAPS`），要求 streaming，优先尝试 capture MPLANE，再按能力尝试单平面 API。 |
| `VIDIOC_S_FMT` | RKISP 的 capture format op 配置输出。应用要求 `V4L2_PIX_FMT_NV12`，MPLANE 路径要求 `num_planes == 1`，检查偶数宽高、`bytesperline` 与 `sizeimage`，使用返回值；可见宽度不能替代步长。 |
| `VIDIOC_S_PARM` | 可选请求 `timeperframe = 1/fps`，由视频节点能力和管线时序决定。失败时现有程序继续并记录帧间隔由管线确定，M3 日志有该分支。 |
| `VIDIOC_REQBUFS` | `vb2_core_reqbufs` 通过队列的 `queue_setup` 和 allocator 分配 MMAP 缓冲，实际数由驱动回填。应用按该数量初始化 buffer pool。 |
| `VIDIOC_QUERYBUF`、`mmap(MAP_SHARED)` | VB2 查询索引对应的 plane 长度和 mmap offset。应用映射的是这批既有缓冲。MPLANE 从 `v4l2_plane.m.mem_offset` 取 offset。 |
| `VIDIOC_EXPBUF` | `vb2_core_expbuf` 以 type/index/plane 定位 MMAP plane，由内存后端 `get_dmabuf` 和 `dma_buf_fd` 返回共享句柄。这里导出 plane 0，设置 `O_CLOEXEC\|O_RDWR`。队列仍使用 `V4L2_MEMORY_MMAP`。 `V4L2_MEMORY_DMABUF` 是向 V4L2 导入外部分配缓冲时使用的另一种队列模型。 |
| `VIDIOC_QBUF` | VB2 校验并准备缓冲，排队交回驱动。首轮把空缓冲全数排入，之后只有消费结束的合法索引才重排。 |
| `VIDIOC_STREAMON` | VB2 开启流，在满足队列条件后调用驱动 `start_streaming`。硬件写入驱动持有的缓冲，驱动完成后用 `vb2_buffer_done` 发布完成状态并唤醒等待者。 |
| `poll()` | 视频 fd 的就绪由 VB2 poll 路径报告。同一次 poll 等待应用的 eventfd，`stop()` 可唤醒它。就绪后应用加锁重查流状态。 |
| `VIDIOC_DQBUF` | VB2 从完成队列交回 index 和元数据，非阻塞且无帧可取时返回 `EAGAIN`。应用校验索引、错误标志、`bytesused` 和 `data_offset`，丢弃短帧或损坏帧并归还有效索引。 |
| `VIDIOC_STREAMOFF` | 停流并取消队列。应用先标记已停止并通过 eventfd 唤醒，再停视频节点。已出队帧的引用延长 pool、映射和已导出 fd 的生命周期。 |

[NOTE] 所有权循环是空缓冲入队 → ISP DMA 完成 → `DQBUF` → 应用及 MPP 消费 → 最后一个帧引用析构 → `QBUF`。fd 的引用计数保护底层内存，帧的持有区间保护这批像素免于被 ISP 提前覆写。只保留 fd 却提前 `QBUF`，编码器仍可能读到下一帧。代码通过 aliasing `shared_ptr<FrameBuffer>` 持有 `HeldFrame`、由其强引用保住 `BufferPool`，析构时 `release_cb` 在同一 pool mutex 下只对仍开流的队列归还。pool 最后释放时先关闭 export fd、解除映射，再关闭设备与唤醒 fd。长期持有过多帧会拿空驱动可用缓冲。 [采集所有权](../src/capture/v4l2_camera.cpp) · [FrameBuffer 析构](../src/common/frame_buffer.hpp) · [DMA-BUF 对象与同步](https://www.kernel.org/doc/html/v6.1/driver-api/dma-buf.html)

[NOTE] 1N 发送侧队列将 `shared_ptr` 保持到 `MppEncoder::encode` 返回。正常路径把 `dma_fd` 作为 `MPP_BUFFER_TYPE_EXT_DMA` 导入，设置 NV12 与步长并提交帧、取得编码包；提交或取包失败时先 reset，reset 再失败则销毁 context。输入像素不经 CPU 复制，压缩码流仍复制到输出容器。导出失败或非零 `data_offset` 时，采集端可提供映射地址，MPP 的兼容路径用 `mpp_buffer_write` 复制像素。此处 `ver_stride` 由采集代码按可见高填写，前提是驱动按当前连续布局在可见 Y 行后紧接 UV；迁移时还须核对垂直 padding 和 UV 偏移。异步消费者必须持帧到硬件完成。若 CPU 访问另行映射的 DMA-BUF，按 exporter 协议做好缓存同步和所有权交接。 [IPC 采集及编码](../src/ipc/ipc_main.cpp) · [MPP 导入与失败路径](../src/codec/mpp_encoder.cpp) · [EXPBUF 接口](https://www.kernel.org/doc/html/v6.1/userspace-api/media/v4l/vidioc-expbuf.html)

## 6. 十个面试追问与排障入口

| 追问 | 回答与现场入口 |
| --- | --- |
| 1. 为什么 `lsmod` 没有 IMX415？ | 这个内核编进了驱动。用 `/sbin/modinfo imx415`、`zgrep CONFIG_VIDEO_IMX415 /proc/config.gz` 和 `readlink /sys/bus/i2c/devices/1-001a/driver` 交叉判断。 |
| 2. 如何区分设备枚举、probe 失败与异步匹配失败？ | 依次查 I²C 实例与 `of_node`、`driver` 链接、`dmesg` 的 ID/资源错误、`media-ctl -p -d /dev/media0` 中的 sensor 和 enabled link。 |
| 3. 看到 `Fixed dependency cycle(s)` 要先改 DTS 吗？ | 先查双向 phandle 和下游 notifier。该板有这条启动消息，随后 D-PHY 匹配与 RKISP notifier 均成功。 |
| 4. 模式表有四 lane，如何确认此板实际链路？ | 同时核对传感器及 D-PHY 两端的 `data-lanes`，再查 `detect imx415 lane 2` 与 media graph。运行态的分辨率和 Bayer 位深读 subdev pad。 |
| 5. I²C ID 正常，为什么仍可能没有图？ | ID 验证的是控制面。在 `media-ctl -p` 查 enabled 路由、pad code 和尺寸一致性，再查看 D-PHY stream、ISP buffer 完成或 CSI 错误日志。 |
| 6. 为什么 `S_FMT(1920×1080)` 后 sensor pad 还是 `3864×2192`？ | video node 的格式约束主路径输出，sensor pad 是输入时序。查 media graph 的 crop 与 `v4l2-ctl -d /dev/video0 --all --list-formats-ext` 的格式、尺寸和 plane。 |
| 7. 图像过暗或偏色，先看哪层？ | 核对 RAW Bayer code、ISP crop 与输出量程，再用 `journalctl -b -u rkaiq_3A.service` 查 IQ 加载、stats/params 和流事件，查看 `v4l2-ctl -d /dev/v4l-subdev3 --all --list-ctrls` 的曝光、增益及 VBLANK，再定位 AE、AWB 或后端 NV12 解释。 |
| 8. `EXPBUF` 报错重点查什么？ | 确认使用 MMAP 分配、type 一致、索引在返回的 count 内、plane 合法以及 exporter 支持。另看上次成功运行中 `MMAP buffers` 与 `DMA-BUF exports` 的数量。 |
| 9. poll 就绪后为何仍要处理 `EAGAIN`，又怎样避免花屏？ | 非阻塞 DQBUF 仍需检查队列就绪和停止竞态。应用校验返回的索引与有效范围，在最后一个像素消费者完成后才 QBUF，fd 有效也无法阻止过早复用。 |
| 10. 掉帧或退出挂起时，如何区分硬件停流和用户态持帧？ | 对照 CSI/ISP stream 日志和应用 `DQBUF/QBUF` 进度，核对队列占用、消费者是否还持帧、eventfd 有无唤醒以及 `STREAMOFF` 后是否停止重排。 |

[NOTE] 本轮以只读查询验证 1N，记录沿用板端已有内核和用户态工具。开流、改格式或控件、重启服务、构建、CTest、ASan/TSan 和 Part C 不在本轮验证范围。普通 `dmesg` 管道退出 0。主 SSH 与断开后独立复查均退出 0，记录 `authorized_keys_unchanged=yes`、`residual_capture_process_count=0`，原有 AIQ PID 与启动标识一致。早期采集因 PATH 中没有 `modinfo` 退出 1，完整重跑记录了该项退出 127 和 `/sbin/modinfo` 退出 0。内核目录检查退出 2，`build` 指向已安装 headers，缺少 `source` 链接。宽范围源码搜索因 `/boot/lost+found` 不可读退出 1，已安装 headers 的专项搜索退出 0 且无命中。`dtc` 退出 0，警告随 DTS 片段保留。 [初次尝试](../../outputs/edgevision-m5-part-b/1n/commands-initial-attempt.log) · [完整命令和状态](../../outputs/edgevision-m5-part-b/1n/commands-main.log) · [内核目录](../../outputs/edgevision-m5-part-b/1n/kernel-tree-links.log) · [headers 专项搜索](../../outputs/edgevision-m5-part-b/1n/installed-headers-imx415.log) · [现场清理](../../outputs/edgevision-m5-part-b/1n/cleanup.log) · [断开后复查](../../outputs/edgevision-m5-part-b/1n/post-disconnect.log)
