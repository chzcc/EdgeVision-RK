# 任务书 M7：V4L2 内核态驱动从零实战与真机追踪闭环（人机深度协作版）

> **状态**：⏳ 待执行（按 Step 0 → Step 6 渐进式人机协作推进，**严禁 Codex 跳过步骤一把梭代写**）  
> **预计周期**：1–2 周（Part A = Step 0–4，Part B = Step 5，Part C = Step 6）  
> **求职定位**：面向**嵌入式 Linux 应用开发岗**的“上下贯通”核心加分亮点。在 M0–M6 已有用户态零拷贝采集（`V4l2Camera`）与只读驱动笔记（`IMX415_DRIVER_NOTES.md`）基础上，**由你与 Codex 逐层从 0 编写标准 Linux 内核态 V4L2 + VB2 驱动模块 `ev_vcam.ko`**，过官方合规测试，无缝对接线上 `V4l2Camera → MPP` 零拷贝链路，并用 `ftrace` 实抓真机 IMX415 内核调用栈。
>
> **协作总原则（深度参与模式）**：
> - **每一小步都能独立编译、加载、在真板看到现象**，绝不一次堆几百行代码。
> - **你负责掌控核心设计与关键实现**：数据结构、锁层次、关键 V4L2/VB2 回调逻辑、板端手动观察现象与“面试自查问题”过关。
> - **Codex 负责工程提效与验证**：内核 API/版本差异查询、Kbuild/辅助脚本、板端同步编译与 `v4l2-compliance` 自动化测试、日志归档与复核（严禁提前跨步实现下一 Step）。
> - **Antigravity 主会话（Tech Lead）负责**：阶段评审（Part A / B / C 独立审计 `git diff` + 原始日志）、路线图与网站同步简报。

---

## 0. 背景、现状与架构蓝图

### 0.1 现状与目标对齐

| 层次 | M0–M6 已有基础 | M7 补齐后的完整技术栈 |
| :--- | :--- | :--- |
| 用户态采集 | `V4l2Camera`（`MPLANE NV12`、`MMAP+EXPBUF`、aliasing `shared_ptr`、12h 0 泄漏） | 新增硬件帧序跳帧统计、内核 `VB2_BUF_STATE_ERROR` 错帧自愈、`MMAP+EXPBUF` vs `MEMORY_DMABUF` 双零拷贝实测 |
| 内核驱动 | 只读剖析 1N 的 IMX415 DTS / Media / `imx415.c` | 从 0 手写标准 `platform_driver` + V4L2 + `videobuf2` 驱动 `ev_vcam.ko`，过 `v4l2-compliance` 0 FAIL，直喂 MPP 硬编码 |
| 内核追踪与 DTS | `IMX415_DRIVER_NOTES.md` 存在若干运行态 `[?]` | 1N 真机 `ftrace` 实测 `STREAMON`/`QBUF`/`vb2_buffer_done` 调用栈与 µs 耗时 + `ev_vcam-overlay.dts` 离线合成闭环 |

### 0.2 `drivers/ev_vcam/` 文件与模块架构蓝图

独立置于仓库 `drivers/ev_vcam/` 下（使用 Linux Kbuild `Makefile`，**不改动原 CMake 工程默认行为**）：

```text
drivers/ev_vcam/
├── Makefile                # out-of-tree Kbuild，支持 KDIR=/lib/modules/$(uname -r)/build
├── ev_vcam.h               # 核心数据结构（ev_vcam_dev / ev_vcam_buffer）、控件 ID、格式常量
├── ev_vcam_main.c          # platform_driver / probe / remove / v4l2_device / video_device / ioctl / ctrl
├── ev_vcam_vb2.c           # vb2_ops 状态机、双层锁、hrtimer + workqueue 出帧与 NV12 图案生成
└── ev_vcam-overlay.dts     # DTS Overlay（compatible = "edgevision,vcam" + 默认宽高/帧率属性）
```

> 若初期想保持单文件更易读，Step 1–3 可先写在 `ev_vcam_main.c`，待功能稳定后再按需拆出 `ev_vcam_vb2.c` 与 `ev_vcam.h`。

### 0.3 核心数据结构与双层锁设计契约（写代码前先吃透）

```c
struct ev_vcam_buffer {
    struct vb2_v4l2_buffer vb;   // 必须是首成员，供 container_of / to_vb2_v4l2_buffer 转换
    struct list_head       list; // 挂入 dev->buf_list 等待填充
};

struct ev_vcam_dev {
    struct device           *dev;        // 关联 platform_device->dev（vb2_dma_contig 分配 DMA 必须依赖）
    struct v4l2_device       v4l2_dev;
    struct video_device      vdev;
    struct vb2_queue         queue;
    struct v4l2_ctrl_handler ctrl_handler;

    struct mutex             lock;       // 外层锁：串行化 V4L2 ioctl、open/release 与 VB2 启停流
    spinlock_t               qlock;      // 内层锁：仅保护 buf_list 与 streaming 标志，禁止在持锁期间睡眠
    struct list_head         buf_list;   // 已入队待填充的活跃帧链表

    struct v4l2_pix_format_mplane fmt;   // 当前协商格式（NV12, num_planes=1, bytesperline 16B 对齐）
    struct v4l2_fract        timeperframe; // 默认 1/15 s
    struct hrtimer           timer;      // 精准帧周期触发器（硬中断/软中断上下文，绝不可睡眠）
    struct work_struct       frame_work; // 在进程上下文执行 NV12 画面填充并调 vb2_buffer_done

    u32                      sequence;   // 递增硬件帧号（每次 start_streaming 清零）
    bool                     streaming;
    /* 自定义控件运行态参数 */
    s32                      pattern;      // 0: 移动色块+帧号条纹, 1: 彩条, 2: 灰阶渐变
    s32                      luma_offset;  // [-64, 64] 亮度偏移
    bool                     inject_error; // 置 1 后下一帧以 VB2_BUF_STATE_ERROR 交还并自动复位为 0
};
```

```mermaid
flowchart LR
    APP["用户态 V4l2Camera / v4l2-ctl"] -->|"ioctl (mutex lock)"| V4L2["video_ioctl2 → v4l2_ioctl_ops"]
    V4L2 -->|"vb2_ioctl_*"| VB2["videobuf2-core 状态机"]
    VB2 -->|"buf_queue (spinlock qlock)"| LIST["dev->buf_list"]
    HRT["hrtimer (1/FPS)"] -->|"schedule_work"| WORK["frame_work (进程上下文)"]
    WORK -->|"spin_lock 取首帧"| LIST
    WORK -->|"绘制 NV12 像素 → vb2_buffer_done()"| VB2
    VB2 -->|"wake_up → poll 就绪 → DQBUF"| APP
    VB2 -->|"VIDIOC_EXPBUF (vb2_dma_contig)"| DMABUF["DMA-BUF fd → MPP / RGA3 零拷贝"]
```

**锁层次铁律（面试必考）**：
1. 永远不要在持有 `spinlock (qlock)` 时调用 `vb2_buffer_done()` 以外可能睡眠的函数（实际连 `vb2_buffer_done()` 也建议移到 `spin_unlock_irqrestore` 之后调用，只在 `qlock` 内做 `list_del` 摘链！）。
2. `stop_streaming()` 执行顺序：**① 置 `streaming = false`（持 `qlock`）→ ② `hrtimer_cancel(&dev->timer)` → ③ `cancel_work_sync(&dev->frame_work)`（此时绝不能持 `qlock`！）→ ④ 遍历 `buf_list` 把全部未完成帧以 `VB2_BUF_STATE_ERROR` 归还 VB2**。弄反顺序必出死锁或 Use-After-Free！

---

## 1. 分步实施路线（Part A / Part B / Part C）

---

### Part A：从 0 编写标准内核态 V4L2/VB2 驱动 `ev_vcam.ko` 并过官方合规测试（Step 0 – Step 4）

#### Step 0：双板内核编译与追踪能力只读探测（先摸清底细，零写入）
- **目标**：确认鲁班猫 1N（`6.1.99-rk356x`）和鲁班猫 4（`5.10.160`）的实际内核构建与调试条件，锁定主开发板。
- **人机分工**：
  - **Codex 执行只读探测脚本**，采集并保存 `outputs/edgevision-m7-part-a/{1n,4}/kernel-probe.log`：
    - `uname -a`、`/lib/modules/$(uname -r)/build`、板端 `gcc` 与内核编译 GCC 版本（`/proc/version`）是否匹配；
    - `/proc/config.gz` 中 `CONFIG_VIDEO_DEV`、`CONFIG_VIDEOBUF2_V4L2`、`CONFIG_VIDEOBUF2_DMA_CONTIG`、`CONFIG_VIDEOBUF2_VMALLOC`、`CONFIG_FUNCTION_GRAPH_TRACER`、`CONFIG_FTRACE`、`CONFIG_OF_OVERLAY`；
    - `/sys/kernel/debug/tracing` 可用性、`v4l2-compliance --version`、`v4l2-ctl --version`、`dtc --version`、`which fdtoverlay`。
  - **你来拍板**：查看探测报告，确认主跑板（预期为 **1N `6.1.99`**；若 4 号机也有完整 headers，可选记录双内核版本宏差异），并确认是否需在板端安装 `v4l-utils`（以获得 `v4l2-compliance`）。
- **本步退出门禁**：`kernel-probe.log` 齐全，明确回答“哪块板能直接编 `.ko`、支持哪种 `vb2_*_memops`、有没有 `v4l2-compliance` 和 `ftrace`”。

#### Step 1：最小可加载 `platform_driver` 骨架（`ev_vcam.ko` v0.1）
- **目标**：打通“写代码 → Kbuild 编译 → `insmod` → `platform_driver.probe()` 命中 → `rmmod` → `remove()` 清理”的最小内核开发闭环。
- **人机分工**：
  - **你主导**：理解并编写/审查 `module_init`/`module_exit`、`struct platform_driver`（含 `of_match_table = { { .compatible = "edgevision,vcam" }, {} }`）、`ev_vcam_probe()`（`devm_kzalloc` + `platform_set_drvdata` + `dev_info`）与 `ev_vcam_remove()`；支持模块参数 `auto_device=1` 在加载时自动创建/注销 `platform_device`（免改 `/boot`）。
  - **Codex 辅助**：生成 `drivers/ev_vcam/Makefile`，同步到板端临时工作区编译（0 警告），执行 `insmod` / 查 `/sys/bus/platform/drivers/ev_vcam` / `rmmod` / 查 `dmesg` 并留存日志。
- **面试自查（过关再进 Step 2）**：
  1. `platform_driver` 匹配设备的优先级顺序是什么（`of_match_table` / `id_table` / `name`）？
  2. 为什么用 `devm_kzalloc` 而不是裸 `kzalloc`？什么时候它会自动释放？

#### Step 2：V4L2 设备注册与 `MPLANE NV12` 格式协商（v0.2）
- **目标**：在 `probe()` 中注册 `/dev/videoX`，跑通全部查询与格式协商 ioctl，但不急着接出帧队列。
- **人机分工**：
  - **你主导**：实现并逐行吃透：
    - `v4l2_device_register(dev, &vcam->v4l2_dev)` 与 `video_register_device(&vcam->vdev, VFL_TYPE_VIDEO, -1)`（设 `vdev.device_caps = V4L2_CAP_VIDEO_CAPTURE_MPLANE | V4L2_CAP_STREAMING`、`vdev.release = video_device_release_empty`、`vdev.lock = &vcam->lock`）；
    - `v4l2_ioctl_ops`：`querycap`（正确填写 `driver`/`card`/`bus_info`）、`enum_fmt_vid_cap`（仅暴露 `V4L2_PIX_FMT_NV12`）、`try_fmt_vid_cap_mplane`（宽高 clamp 到 `[64, 3840]`×`[64, 2160]` 且偶数对齐，`num_planes = 1`，`bytesperline = ALIGN(width, 16)`，`sizeimage = bytesperline * height * 3 / 2`，`field = V4L2_FIELD_NONE`，`colorspace = V4L2_COLORSPACE_JPEG`）、`g_fmt`、`s_fmt`（流开启时返回 `-EBUSY`！）、`enum_framesizes`、`enum_frameintervals`、`g_parm`/`s_parm`（1–60 FPS）。
  - **Codex 辅助**：核对内核 `6.1`（及可选 `5.10`）头文件签名差异，上板编译并跑 `v4l2-ctl -d /dev/videoX --all --list-formats-ext --try-fmt-video-mplane=width=1920,height=1080,pixelformat=NV12`，核验返回 `bytesperline=1920`、`sizeimage=3110400`。
- **面试自查**：
  1. `V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE` 下 `NV12`（1 plane）和 `NV12M`（2 planes）有什么区别？
  2. 为什么 `s_fmt` 在 `vb2_is_busy(&vcam->queue)` 时必须返回 `-EBUSY`？

#### Step 3：`videobuf2`（VB2）核心状态机 + 双层锁 + 定时器出帧（v0.3，核心硬骨头）
- **目标**：亲手实现完整 VB2 内存分配、队列流转、DMA-BUF 导出与真实动态 NV12 帧生成。
- **人机分工**：
  - **你主导**：实现 §0.3 中的双层锁与 5 个核心 `vb2_ops`：
    1. `vb2_queue` 初始化：`type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE`、`io_modes = VB2_MMAP | VB2_DMABUF`、`mem_ops = &vb2_dma_contig_memops`（先调用 `dma_coerce_mask_and_coherent(dev, DMA_BIT_MASK(32))`，若板端无法分配则按探测结论记录原因并评估 `vb2_vmalloc_memops`）、`buf_struct_size = sizeof(struct ev_vcam_buffer)`、`timestamp_flags = V4L2_BUF_FLAG_TIMESTAMP_MONOTONIC`、`min_buffers_needed = 2`、`lock = &vcam->lock`、`dev = vcam->dev`；
    2. `queue_setup`：验证 `nplanes`（支持 `REQBUFS` 初次分配和 `CREATE_BUFS` 校验 `sizes[0] >= vcam->fmt.plane_fmt[0].sizeimage`）；
    3. `buf_prepare`：校验 plane 大小并调 `vb2_set_plane_payload(vb, 0, sizeimage)`；
    4. `buf_queue`：持 `qlock` 将 `ev_vcam_buffer` 尾插 `buf_list`；
    5. `start_streaming`：初始化 `sequence = 0`、`streaming = true`，启动 `hrtimer`；**若失败必须遍历 `buf_list` 以 `VB2_BUF_STATE_QUEUED` 归还全部 buffer**；
    6. `stop_streaming`：严格按 §0.3 四步防死锁顺序停 `hrtimer` + `cancel_work_sync` + 归还全部残留帧（`VB2_BUF_STATE_ERROR`）；
    7. `frame_work`：从 `buf_list` 摘首帧，在进程上下文往 `vb2_plane_vaddr(vb, 0)` 写带移动色块与帧号编码条纹的 NV12 像素（Y 面 + 交错 UV 面），设 `vbuf->sequence = dev->sequence++`、`vb->timestamp = ktime_get_ns()`，调用 `vb2_buffer_done(vb, VB2_BUF_STATE_DONE)`。
    8. 将 `vb2_ioctl_reqbufs / querybuf / qbuf / dqbuf / expbuf / streamon / streamoff / create_bufs` 与 `vb2_fop_mmap / poll / release` 挂入 `v4l2_ioctl_ops` 与 `v4l2_file_operations`。
  - **Codex 辅助**：上板编译，执行 `v4l2-ctl -d /dev/videoX --stream-mmap=4 --stream-count=30 --stream-to=...` 抓帧并转为 PNG/JPG 供你肉眼核验（确认移动色块连续推进、无花屏、帧率准确、无 `dmesg` 告警）。
- **面试自查**：
  1. 为什么不能在 `hrtimer` 回调里直接画 1080P NV12 画面，而要交给 `workqueue`？
  2. `start_streaming` 失败归还 `VB2_BUF_STATE_QUEUED`，而 `stop_streaming` 归还 `VB2_BUF_STATE_ERROR`，为什么状态不同？
  3. 为什么 `platform_device` 使用 `vb2_dma_contig` 必须设置 `dma_mask` 并把 `q->dev` 指向该 `dev`？

#### Step 4：`v4l2_ctrl_handler` 自定义控件 + `v4l2-compliance` 0 FAIL 打磨（v1.0，Part A 验收门禁）
- **目标**：补全控制面，并用 Linux 官方合规套件 `v4l2-compliance` 把所有边角 bug 磨平。
- **人机分工**：
  - **你主导**：
    - 初始化 `v4l2_ctrl_handler` 并挂到 `v4l2_dev.ctrl_handler`，实现 `s_ctrl` 回调，注册 3 个自定义控件（使用 `V4L2_CID_USER_BASE + 0x1000 + ...` 私有区间或标准菜单/整型/布尔控件）：
      1. `pattern`（菜单/整型 `0..2`，实时切换输出画面图案）；
      2. `luma_offset`（整型 `-64..64`，实时调节 Y 分量亮度）；
      3. `inject_error`（布尔/按钮 `0..1`，置 1 后下一帧以 `VB2_BUF_STATE_ERROR` 返回并自动清零）。
    - **逐条分析并修复 `v4l2-compliance` 报出的每一个 FAIL/WARN**（记录到排障日志，这在面试里含金量极高！）。
  - **Codex 辅助**：
    - 运行 `v4l2-compliance -d /dev/videoX` 与 `v4l2-compliance -d /dev/videoX -s 10`（保存修复前后的对比日志到 `outputs/edgevision-m7-part-a/`）；
    - 运行 **10 轮热插拔压测**（循环 `insmod → 抓帧 + 切控件 → rmmod`），校验 `dmesg` 0 Oops / 0 WARNING / 0 残留节点，且验证 1N 原 `/dev/video0`（IMX415）与 `rkaiq_3A_server` 毫发无损。
- **Part A 验收交接**：提交 Tech Lead 独立审计，出具 `docs/reviews/M7_PART_A_REVIEW.md` 后再进入 Part B。

---

### Part B：双向零拷贝联动（`ev_vcam.ko` 接入 `EdgeVision-RK`）+ 用户态进阶验证（Step 5）

#### Step 5：用户态 `V4l2Camera` ↔ 自研内核驱动 `ev_vcam.ko` 全链路打通
- **目标**：证明你写的驱动不是玩具，能**直接驱动现有线上 C++ 零拷贝与硬件编码链路**，并实证两种 DMA-BUF 零拷贝模式与坏帧自愈。
- **人机分工**：
  - **你主导设计与代码审读**：
    1. 给 `V4l2Camera` 增加轻量、默认兼容的统计接口（基于 `v4l2_buffer.sequence` 检测硬件跳帧计数 + 记录 `error_frames` 丢弃数，不破坏 M1–M6 任何 CLI 与测试）；
    2. 设计并审读 `V4L2_MEMORY_DMABUF` 导入模式小验证工具（应用从 `/dev/dma_heap/system-uncached-dma32` 或 `linux,cma` 分配 DMA-BUF → `REQBUFS(V4L2_MEMORY_DMABUF)` → `QBUF` 把外部 `dma_fd` 传入 `ev_vcam.ko` → `DQBUF` 校验画面），对照现有 `MMAP + EXPBUF` 路径总结差异。
  - **Codex 辅助板端执行与门禁验证**：
    1. **零改对接 `ev_capture_demo`**：`ev_capture_demo --device /dev/videoN --width 1920 --height 1080 --frames 150 --dump ...`，核验 15.00 FPS、0 丢帧、转图目检动态彩条无花屏；
    2. **零改对接 1N `ev_ipc` → Rockchip MPP H.264 硬编码**：连续推流/编码 ≥ 300 帧，核验 `VIDIOC_EXPBUF` 零拷贝导入 MPP 成功，拉流或录制的 H.264 经 `ffprobe` + `ffmpeg -xerror` 0 解码错误；
    3. **故障注入闭环**：采集期间执行 `v4l2-ctl -d /dev/videoN --set-ctrl inject_error=1`，核验 `V4l2Camera::grab()` 精准捕获 `V4L2_BUF_FLAG_ERROR`、丢弃坏帧、安全归还 buffer、`error_frames` 递增且后续帧无缝恢复；
    4. **双模式零拷贝实测**：保存 `MMAP+EXPBUF`（V4L2 Exporter）与 `V4L2_MEMORY_DMABUF`（V4L2 Importer）两组日志；
    5. **双板 C++ 6 组门禁**：鲁班猫 4 与 1N 全套 Release / ASan+LSan / Full TSan 0 警告、100% CTest 通过；全程退出 `trap` 卸载 `ev_vcam`。
- **Part B 验收交接**：提交 Tech Lead 独立审计，出具 `docs/reviews/M7_PART_B_REVIEW.md` 后再进入 Part C。

---

### Part C：1N 真机 IMX415 `ftrace` 内核调用链实测 + DTS Overlay 校验 + 面试沉淀（Step 6）

#### Step 6：真机 `ftrace` 解剖 + 离线 DTS Overlay + 知识体系沉淀
- **目标**：把真机硬件相机（IMX415 + RKISP）在内核里的真实执行路径用微秒级日志拍下来，补齐 DTS Overlay 工程规范，沉淀可直接上考场的面试文档。
- **人机分工**：
  - **你主导分析与沉淀核验**：
    1. 审定 `ftrace` 过滤符号清单（精准限定 `imx415_*`、`vb2_*`、`rkisp_*`、`v4l2_ioctl*`，避免全系统追踪抖动）；
    2. 编写/审查 `drivers/ev_vcam/ev_vcam-overlay.dts`（声明 `compatible = "edgevision,vcam"`、`edgevision,default-width = <1920>`、`edgevision,default-height = <1080>`、`edgevision,default-fps = <15>`），并在 `ev_vcam_probe()` 中加入 `of_property_read_u32` 解析路径（无 DT 属性时回退默认值）；
    3. 精读最终抓到的 `ftrace` 调用栈，把 `VIDIOC_STREAMON` 开流耗时和 `QBUF → vb2_buffer_done → DQBUF` 中断唤醒耗时拆解清楚，亲自核验 10 道跨层面试追问。
  - **Codex 辅助板端采样与文档编排**：
    1. 在 1N 采集真实 IMX415 `/dev/video0` 时执行带强制恢复 `trap` 的 `ftrace`（`function_graph`）采样，抓取**开流段**与**稳态出帧段**原始 trace 存至 `outputs/edgevision-m7-part-c/1n/`，验证 `tracing_on=0`、`current_tracer=nop`、`set_ftrace_filter` 清空；
    2. 用 `dtc -@ -I dts -O dtb` 编译 `ev_vcam-overlay.dts`，对 1N 只读导出的一份 DTB 副本离线执行 `fdtoverlay` + `dtc -I dtb -O dts` 验证节点合并（**严禁触碰 `/boot`**）；
    3. 产出 `docs/V4L2_KERNEL_DRIVER_NOTES.md`（架构、逐模块导读、`v4l2-compliance` 踩坑记录、双零拷贝对照、`ftrace` 实测剖析 + **10 道跨层高频面试追问**），更新 `docs/BENCHMARK_TEMPLATE.md` §7、`docs/ENV_REPORT.md`，并在 [IMX415_DRIVER_NOTES.md](../IMX415_DRIVER_NOTES.md) 中用 `ftrace` 实测补注先前标 `[?]` 的内核运行态路径。
- **Part C & M7 结项交接**：Tech Lead 出具 `docs/reviews/M7_PART_C_REVIEW.md`、更新 `docs/ROADMAP.md` 与 `docs/site/SYNC_BRIEF.md`。

---

## 2. 架构与安全红线（不可逾越）

1. **零刷机、零修改 `/boot`**：所有内核代码限定为可 `rmmod` 的 out-of-tree `.ko`；DTS Overlay 严格只做离线 `fdtoverlay` 合成验证，绝不写入 `/boot/uEnv/uEnv.txt` 或替换系统 DTB。
2. **零破坏线上链路与原相机**：`ev_vcam.ko` 注册独立 `/dev/videoN`，绝不干扰 1N 原 IMX415（`/dev/video0`）和 `rkaiq_3A_server`；M1–M6 默认 CLI 与双板 Release/ASan/TSan 门禁保持 100% 通过。
3. **内核稳定零容忍**：`dmesg` 中出现任何由 `ev_vcam` 导致的 Oops、BUG、WARNING、死锁告警或卸载后设备节点残留，必须根治复测，绝不带病过关。
4. **单写者与强制还原**：每次板端运行均通过 `trap` 保证异常退出也完成 `rmmod ev_vcam`、关闭清空 `ftrace`、移除临时目录、残留进程 `0`、`authorized_keys` 哈希不变。
5. **人机协作防越权**：每一轮与 Codex 协作时明确限定只做当前 Step，禁止 Codex 偷跑下一步；`.ko` / `.o` / `.dtbo` 等编译产物由 `.gitignore` 忽略，不提交进 Git。

---

## 3. 给你的 Codex 分步协作提示模板（按步直接复用）

每次推进一个 Step 时，可直接用下面模板发给 Codex（替换 `<Step 编号>` 即可）：

```text
我们正在按 docs/tasks/M7_V4L2_KERNEL_DRIVER_AND_TRACE.md 合作推进 M7，当前只做 <Step X>，禁止提前实现后续 Step。
我希望深度参与并掌握每一行核心驱动逻辑：
1. 先向我说明本步要写的内核结构体、API 回调、锁顺序和边界条件（重点讲清为什么这么设计），等我确认或补充后再落代码；
2. 仅修改本步允许的文件范围，遵守安全红线（不碰 /boot、不破坏 /dev/video0、板端脚本加 trap 卸载与清理）；
3. 上板编译与实测后，贴出原始命令、退出码、dmesg 与验证输出，并陪我核对本步的“面试自查”问题。
```

---

## 4. 验收标准总览（Definition of Done）

- **Part A（Step 0–4）**：双板只读探测日志齐全；`drivers/ev_vcam/` 0 警告编译；`v4l2-compliance`（含 `-s 10`）0 FAIL；10 轮 `insmod/rmmod` 压测 `dmesg` 零错误/零警告/零节点残留。
- **Part B（Step 5）**：`ev_capture_demo` 采集 `ev_vcam.ko` 150 帧 1080P15 无花屏 0 丢帧；`ev_ipc → MPP` 零拷贝硬编 ≥ 300 帧零解码错误；`inject_error=1` 坏帧自愈实证；`MMAP+EXPBUF` vs `V4L2_MEMORY_DMABUF` 对照实测；双板 C++ 6 组门禁 0 警告、100% 通过。
- **Part C（Step 6）**：1N 真机 IMX415 `ftrace` 开流与出帧调用栈原文 + 恢复日志齐全；`ev_vcam-overlay.dts` 通过 `dtc` 与离线 `fdtoverlay` 合成验证；产出 `docs/V4L2_KERNEL_DRIVER_NOTES.md`（含 10 道跨层面试追问），更新 `BENCHMARK_TEMPLATE.md` §7 与 `ENV_REPORT.md`，全部链接 0 失效，双板清理完毕。

---

## 5. 简历预期条目（结项时按实测数据替换方括号）

- 从零编写基于 Linux `platform_driver` + V4L2 + `videobuf2`（`vb2_dma_contig`）的内核态虚拟摄像头驱动 `ev_vcam.ko`，实现双层锁状态机、`MPLANE NV12`、`VIDIOC_EXPBUF` DMA-BUF 导出、`v4l2_ctrl_handler` 控件与错帧注入，以 **[x/x] 0 FAIL** 通过 `v4l2-compliance` 并无缝零拷贝对接线上 `V4l2Camera → MPP` 硬编码链路。
- 在 RK3566 真机使用 `ftrace`（`function_graph`）实测 IMX415 从 `VIDIOC_STREAMON`/`QBUF` 到 `rkisp`/`imx415_s_stream`/`vb2_buffer_done` 的内核调用栈与微秒级耗时（开流 **[y] ms**、帧完成回调 **[z] µs**），完成离线 DTS Overlay 校验及 `MMAP+EXPBUF` 与 `V4L2_MEMORY_DMABUF` 双零拷贝模式实测对照。
