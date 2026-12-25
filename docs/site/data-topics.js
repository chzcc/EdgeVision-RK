// EdgeVision-RK v3: 4-Week Learning Path, 10 Core Technical Topics (T1-T10, verbatim source excerpts),
// 13 Milestones (M0-M12, 6-section template + lazy deep-dive archive).
(function (global) {
  'use strict';
  global.EV_LEARNING_PATH = [
  {
    "week": "第 1 周",
    "title": "建立系统全景：能白纸画图并讲 5 分钟",
    "goal": "打通从摄像头传感器到 RTSP/MQTT 出口的整条帧流与内存所有权心智模型。",
    "tasks": [
      {
        "label": "首页：分清双板线（M0–M6）与单板线（M7–M12）",
        "route": "#/home"
      },
      {
        "label": "系统全景：分层软件架构与 19 个 CMake 库",
        "route": "#/arch"
      },
      {
        "label": "一帧图像的旅程：走完 15 站并核对每站数据表",
        "route": "#/arch/journey"
      },
      {
        "label": "并发与生命周期：点遍 6 种故障模拟器",
        "route": "#/arch/concurrency"
      }
    ],
    "check": "不看网站，在白纸上画出双板架构图和帧流，口述每个箭头上数据的格式（NV12/RGB/INT8/H.264）、所在内存（CMA/system/uncached）和持有对象。"
  },
  {
    "week": "第 2 周",
    "title": "攻克核心主题：T1–T8 全部达到 L2（能复述）",
    "goal": "按“技术问题”而非时间线建立完整知识树，每个主题清楚原理、备选方案和代价。",
    "tasks": [
      {
        "label": "T1 视频采集与 V4L2/DMA-BUF",
        "route": "#/topic/t1"
      },
      {
        "label": "T2 零拷贝全链路与 Cache 一致性",
        "route": "#/topic/t2"
      },
      {
        "label": "T3 NPU 多核调度与保序",
        "route": "#/topic/t3"
      },
      {
        "label": "T4 模型部署：量化、图手术、张量排布",
        "route": "#/topic/t4"
      },
      {
        "label": "T5 CPU 侧优化：NEON、perf、调度",
        "route": "#/topic/t5"
      },
      {
        "label": "T6 并发、IPC 与稳定性",
        "route": "#/topic/t6"
      },
      {
        "label": "T7 流媒体与网络",
        "route": "#/topic/t7"
      },
      {
        "label": "T8 异构共部署与性能方法论",
        "route": "#/topic/t8"
      },
      {
        "label": "术语表：核对 NC1HWC2/DPB/CMA/SCM_RIGHTS",
        "route": "#/ref/glossary"
      }
    ],
    "check": "合上答案，完成每个主题底部的 5 道自测题，每个主题答对 ≥4 题并标为“能复述”。"
  },
  {
    "week": "第 3 周",
    "title": "深挖证据与手算：关键数字能算、能查、能纠偏",
    "goal": "告别死记硬背，真正掌握每个关键数字的物理公式、测试条件和边界。",
    "tasks": [
      {
        "label": "阅读 M11 科学复测：为何推翻自己 3 个结论",
        "route": "#/m/m11"
      },
      {
        "label": "通读口径红线：清空全部已作废旧数字",
        "route": "#/ref/redlines"
      },
      {
        "label": "独立做完 4 道手算练习并对照实测",
        "route": "#/ref/calc"
      },
      {
        "label": "按源码导读走读至少 6 个核心 C++ 文件",
        "route": "#/ref/source"
      },
      {
        "label": "T9 产品化网关：事件驱动、跟踪与告警",
        "route": "#/topic/t9"
      },
      {
        "label": "T10 工程化：构建、测试与质量门禁",
        "route": "#/topic/t10"
      }
    ],
    "check": "不看资料讲清 6 个核心指标的测试条件（离线/实流、单/双板、重复次数）；4 道手算误差 <5%。"
  },
  {
    "week": "第 4 周",
    "title": "抗拷问训练：能扛住 5–6 层连环追问",
    "goal": "把技术理解转化为清晰、诚实、有深度的面试表达。",
    "tasks": [
      {
        "label": "练熟 30s / 2min / 5min 三档项目自述",
        "route": "#/train"
      },
      {
        "label": "背通 6 个 STAR 难点故事（含 3 追问）",
        "route": "#/train/star"
      },
      {
        "label": "刷完 8 条追问树 + 刁钻问题专区（填好个人瞬间）",
        "route": "#/train/tough"
      },
      {
        "label": "用模拟面试模式完成 3 轮随机拷问",
        "route": "#/train/mock"
      },
      {
        "label": "简历对照与 30s 数字应答",
        "route": "#/train/resume"
      },
      {
        "label": "如果重做与下一步",
        "route": "#/train/retro"
      },
      {
        "label": "4 条端到端调用链走读",
        "route": "#/ref/source"
      }
    ],
    "check": "8 条追问链每条能顺畅顶住 ≥4 层（含最后一层反事实）；随机抽 20 题掌握率 ≥80%。"
  }
];
  global.EV_TOPICS = [
  {
    "id": "t1",
    "code": "T1",
    "title": "视频采集与 V4L2 / DMA-BUF",
    "chainId": "c1",
    "oneLiner": "脱离 OpenCV 虚拟地址采集，直接用 V4L2 MPLANE + EXPBUF 导出零拷贝 NV12 DMA-BUF，并通过 Aliasing shared_ptr 管好驱动缓冲生命周期。",
    "problem": "OpenCV VideoCapture 在 1080P 下默认把帧转为 BGR 并反复在内核/用户态拷贝；而在 rkisp 驱动上若不按 MPLANE 协商、不控制 buffer 归还顺序，轻则采集失败，重则 STREAMOFF 后消费端归还触发悬空崩溃。",
    "diagramSvg": "<svg viewBox=\"0 0 680 120\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"V4L2 DMA-BUF 采集流程\"><rect x=\"10\" y=\"24\" width=\"110\" height=\"64\" rx=\"8\" class=\"v2-box\"/><text x=\"65\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">IMX415</text><text x=\"65\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">CSI-2 2-lane</text><path d=\"M120 56 L152 56\" class=\"v2-arr\"/><rect x=\"154\" y=\"24\" width=\"118\" height=\"64\" rx=\"8\" class=\"v2-box\"/><text x=\"213\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">rkisp vb2</text><text x=\"213\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">REQBUFS(4)</text><path d=\"M272 56 L304 56\" class=\"v2-arr\"/><rect x=\"306\" y=\"24\" width=\"136\" height=\"64\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"374\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">VIDIOC_EXPBUF</text><text x=\"374\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">1-plane NV12 fd</text><path d=\"M442 56 L474 56\" class=\"v2-arr\"/><rect x=\"476\" y=\"24\" width=\"194\" height=\"64\" rx=\"8\" class=\"v2-box\"/><text x=\"573\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">HeldFrame (Aliasing)</text><text x=\"573\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">析构先 QBUF 再释 pool</text></svg>",
    "mechanism": "瑞芯微 rkisp 声明 V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE，但协商 NV12 时实际 num_planes=1（Y 与 UV 连续）。打开设备带 O_NONBLOCK|O_CLOEXEC，用 poll(video_fd, wake_fd) 阻塞等帧；stop() 写 eventfd 瞬时唤醒避免死等。每块出队帧由 HeldFrame 持有强引用 pool + weak_ptr 回调，对外仅暴露 FrameBuffer 指针。",
    "codeExcerpt": {
      "file": "src/capture/v4l2_camera.cpp",
      "lines": "427-459",
      "keySymbols": "HeldFrame, weak_ptr<BufferPool>, std::shared_ptr<FrameBuffer>(held, &frame)",
      "code": "    struct HeldFrame {\n        std::shared_ptr<BufferPool> pool;\n        FrameBuffer frame;\n    };\n    try {\n        auto held = std::make_shared<HeldFrame>();\n        held->pool = pool;\n        auto& frame = held->frame;\n        frame.frame_id = pool->next_frame++;\n        frame.channel_id = config_.channel_id;\n        frame.timestamp_us = std::chrono::duration_cast<std::chrono::microseconds>(\n            std::chrono::steady_clock::now().time_since_epoch()).count();\n        frame.width = pool->width;\n        frame.height = pool->height;\n        frame.hor_stride = pool->stride;\n        frame.ver_stride = pool->height;\n        frame.dma_fd = offset == 0 ? mapped.dma_fd : -1;\n        // 帧记录原缓冲区的地址与有效范围，入队时无需复制像素。\n        frame.virt_addr = static_cast<unsigned char*>(mapped.address) + offset;\n        frame.size = bytes_used - offset;\n        if (offset != 0 && mapped.dma_fd >= 0 && !pool->warned_offset) {\n            EV_LOG_WARN(\"NV12 has a nonzero data offset, exposing only its MMAP address\");\n            pool->warned_offset = true;\n        }\n        // 析构时先尝试将弱引用提升为强引用。池仍存活才检查流状态并归还缓冲区。\n        frame.release_cb = [weak_pool = std::weak_ptr<BufferPool>(pool), index]() noexcept {\n            if (const auto owner = weak_pool.lock()) {\n                std::lock_guard<std::mutex> lock(owner->mutex);\n                owner->return_buffer_locked(index);\n            }\n        };\n        // 别名构造共享 held 的所有权，但调用者解引用时看到的是其中的 frame。\n        return std::shared_ptr<FrameBuffer>(held, &frame);"
    },
    "alternatives": [
      {
        "option": "OpenCV VideoCapture",
        "pros": "API 简单、3 行出图",
        "cons": "默认 CPU 转 BGR + 多次拷贝，无法导出 dma_fd",
        "whyNot": "违背全链路零拷贝目标"
      },
      {
        "option": "V4L2 USERPTR / read()",
        "pros": "应用可自管缓冲",
        "cons": "触发额外拷贝或难以被 RGA/MPP 直接共享",
        "whyNot": "不如 MMAP + EXPBUF 通用且高效"
      },
      {
        "option": "单平面 CAPTURE",
        "pros": "结构体简单",
        "cons": "rkisp 仅支持 MPLANE，协商直接失败",
        "whyNot": "实机驱动能力不支持"
      }
    ],
    "metricKeys": [
      "soak_12h_fps",
      "m3_mpp_bitrate"
    ],
    "pitfalls": [
      "1080P NV12 虽用 MPLANE，但实测 num_planes=1（连续平面），不能盲目按多平面 NM12 写。",
      "1N 的 IMX415 在 12h 长测中为 1 路真机 + 3 路回放模拟流，不能表述为 4 路真摄像头。",
      "REQBUFS(4) 时 BoundedQueue 容量需 ≤ buffer_count−2（2 块），防止驱动池被拿空断流。"
    ],
    "selfTests": [
      {
        "q": "为什么 HeldFrame 里 pool 必须声明在 frame 之前？",
        "a": "C++ 类成员按声明逆序析构，确保 frame 的 release_cb 先执行 QBUF 归还内核缓冲，再释放 pool 的 fd 与 mmap。"
      },
      {
        "q": "为什么 release_cb 里捕获 weak_ptr 而不是直接捕获 shared_ptr？",
        "a": "避免帧或对象意外滞留时与 pool 形成强引用环或延长池寿命；结合 HeldFrame 先强持 pool、stop 时检查 streaming 状态，既防悬空又防循环引用。"
      },
      {
        "q": "V4L2 open() 为什么要加 O_NONBLOCK 和 O_CLOEXEC？",
        "a": "O_NONBLOCK 保证 DQBUF 无帧时立刻返回 EAGAIN 不卡死停机流程；O_CLOEXEC 防止 fork/exec 子进程意外继承摄像头句柄。"
      },
      {
        "q": "data_offset 不为 0 时为什么把 dma_fd 设为 -1？",
        "a": "dma_fd 指向整块缓冲起始位置，若存在非零 offset 而下游直接用 fd 导入，会导致读取起点偏移花屏，因此仅暴露 virt_addr 并告警。"
      },
      {
        "q": "stop() 如何瞬时唤醒阻塞在 poll() 上的采集线程？",
        "a": "使用 eventfd 与 video_fd 共同加入 poll()；stop_locked() 置 streaming=false 并 eventfd_write(wake_fd, 1) 毫秒级唤醒退出。"
      }
    ],
    "whiteboard": {
      "prompt": "在白纸上画出从 IMX415 → rkisp vb2 → VIDIOC_EXPBUF → HeldFrame → BoundedQueue → 消费者的所有权流转与析构顺序。",
      "checkpoints": [
        "标出 REQBUFS(4) 与 queue_cap = buffer_count - 2",
        "写出 pool 声明在 frame 之前的原因",
        "画出 weak_ptr::lock() 保护 QBUF 的时序"
      ]
    },
    "recallChecklist": [
      "能不看代码说出 HeldFrame 两个成员的声明顺序和析构顺序",
      "能说出 MPLANE NV12 下 num_planes=1 与 non-zero offset 兜底",
      "能说出 wake_fd/poll 毫秒级退出的机制"
    ]
  },
  {
    "id": "t2",
    "code": "T2",
    "title": "零拷贝全链路与 Cache 一致性",
    "chainId": "c2",
    "oneLiner": "让 RGA3、NPU、MPP、Mali GPU 直接通过 dma_fd 读写同一块物理页，用显式 sync 与 (st_dev, st_ino) 缓存守住正确性。",
    "problem": "1080P NV12→640×640 RGB 若走 OpenCV CPU 耗时 11.886 ms（CPU 占满 99.941%）；M12 中若用 CPU 读 MPP 输出的 system-uncached 缓冲裁剪 ROI，带宽仅 1.355 GB/s；若在 Cacheable 缓冲上漏掉 sync，则会因脏缓存行导致检出框异常或花屏。",
    "diagramSvg": "<svg viewBox=\"0 0 680 124\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"DMA-BUF 零拷贝与 Cache 一致性\"><rect x=\"10\" y=\"20\" width=\"126\" height=\"72\" rx=\"8\" class=\"v2-box\"/><text x=\"73\" y=\"48\" text-anchor=\"middle\" class=\"v2-t1\">MPP NV12</text><text x=\"73\" y=\"66\" text-anchor=\"middle\" class=\"v2-t2\">system-uncached</text><text x=\"73\" y=\"82\" text-anchor=\"middle\" class=\"v2-t2\">CPU读 1.355 GB/s</text><path d=\"M136 56 L176 56\" class=\"v2-arr\"/><rect x=\"178\" y=\"20\" width=\"150\" height=\"72\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"253\" y=\"48\" text-anchor=\"middle\" class=\"v2-t1\">RGA3 硬件直读</text><text x=\"253\" y=\"66\" text-anchor=\"middle\" class=\"v2-t2\">letterbox / ROI 裁剪</text><text x=\"253\" y=\"82\" text-anchor=\"middle\" class=\"v2-t2\">1.89–1.99 ms</text><path d=\"M328 56 L368 56\" class=\"v2-arr\"/><rect x=\"370\" y=\"20\" width=\"138\" height=\"72\" rx=\"8\" class=\"v2-box\"/><text x=\"439\" y=\"48\" text-anchor=\"middle\" class=\"v2-t1\">RKNN / NPU</text><text x=\"439\" y=\"66\" text-anchor=\"middle\" class=\"v2-t2\">rknn_mem_sync</text><text x=\"439\" y=\"82\" text-anchor=\"middle\" class=\"v2-t2\">out 0.249 ms</text><path d=\"M508 56 L544 56\" class=\"v2-arr\"/><rect x=\"546\" y=\"20\" width=\"124\" height=\"72\" rx=\"8\" class=\"v2-box\"/><text x=\"608\" y=\"48\" text-anchor=\"middle\" class=\"v2-t1\">Mali OpenCL</text><text x=\"608\" y=\"66\" text-anchor=\"middle\" class=\"v2-t2\">(st_dev, st_ino)</text><text x=\"608\" y=\"82\" text-anchor=\"middle\" class=\"v2-t2\">N=30 1.361 ms</text></svg>",
    "mechanism": "RK3588 的 DMA 硬件（RGA/VPU/NPU/GPU）不与 CPU L1/L2 Cache 自动保持一致性（非 IO-coherent）。三条路径策略不同：① 输入给 RGA/NPU 切到 system-uncached-dma32，免除 CPU flush 开销与 H1 脏行问题；② NPU 输出零拷贝读之前调用 rknn_mem_sync(FROM_DEVICE)；③ Mali OpenCL 通过 cl_arm_import_memory_dma_buf 直接导入 fd，并用 fstat 得到的 (st_dev, st_ino) 作 LRU 缓存键防止 fd 号复用串缓冲。",
    "codeExcerpt": {
      "file": "src/kernels/opencl_mask_gemm.cpp:294-301 & src/preprocess/rga_processor.cpp:216-230",
      "lines": "294-301 / 216-230",
      "keySymbols": "fstat_dmabuf_id(), wrapbuffer_fd_t(), imcheck(), improcess()",
      "code": "bool fstat_dmabuf_id(int fd, DmabufFileId& out) noexcept {\n    if (fd < 0) return false;\n    struct stat st{};\n    if (::fstat(fd, &st) != 0) return false;\n    out.dev = static_cast<std::uint64_t>(st.st_dev);\n    out.ino = static_cast<std::uint64_t>(st.st_ino);\n    return true;\n}\n// ... 省略：见 src/preprocess/rga_processor.cpp:216-230 ...\n    const auto input = wrapbuffer_fd_t(src.dma_fd, src.width, src.height,\n                                       src.hor_stride, src.ver_stride, RK_FORMAT_YCbCr_420_SP);\n    const auto output = wrapbuffer_virtualaddr_t(dst_rgb, dst_w, dst_h, dst_w, dst_h, RK_FORMAT_RGB_888);\n    const im_rect src_rect{x0, y0, cw, ch};\n    const im_rect dst_rect{0, 0, dst_w, dst_h};\n    const IM_STATUS checked = imcheck(input, output, src_rect, dst_rect);\n    if (checked != IM_STATUS_NOERROR && checked != IM_STATUS_SUCCESS) {\n        return false;\n    }\n    im_opt_t options{};\n    options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;\n    const IM_STATUS status = improcess(input, output, {}, src_rect, dst_rect, {},\n                                       -1, nullptr, &options, IM_SYNC);\n    return status == IM_STATUS_SUCCESS;\n}"
    },
    "alternatives": [
      {
        "option": "OpenCV CPU 色彩转换与缩放",
        "pros": "零驱动依赖、任意尺寸",
        "cons": "11.886 ms、占满单核 99.94%",
        "whyNot": "CPU 成为 NPU 前置木桶"
      },
      {
        "option": "GEM Cacheable 缓冲（M3 早期）",
        "pros": "CPU 随机读快",
        "cons": "ARM Cache 行脏数据导致 H1 偶发花框，需手动 sync",
        "whyNot": "输入仅由 RGA 写、NPU 读，选 uncached-dma32 更稳"
      },
      {
        "option": "裸 fd 号作 OpenCL 缓存键",
        "pros": "无需 fstat",
        "cons": "close(A) 后 open(B) 拿到同 fd 号会命中旧 cl_mem",
        "whyNot": "存在严重内存串用 bug（M11 B2-1 已修复）"
      }
    ],
    "metricKeys": [
      "m2_rga_ms",
      "m7_out_sync",
      "m11_b2_opencl",
      "m11_ipc_cpu_y",
      "m12_rga_crop"
    ],
    "pitfalls": [
      "MPP 输出缓冲实测为 system-uncached（源码无 CACHABLE、smaps 含 io、bufinfo 实锤），CPU 读仅 1.355 GB/s，因此必须交给 RGA3 裁剪而非 CPU 整帧读。",
      "RGA 代码（rga_processor.cpp:221-224）已经调用了 imcheck() 校验几何与格式，但失败时仅直接 return false，尚未将 checked 错误码写入日志（后续排查建议补打日志）。",
      "OpenCL 首次冷导入 DMA-BUF 有 0.2383 ms (p50) / 0.3077 ms (p99) 开销，只适合复用缓冲池。"
    ],
    "selfTests": [
      {
        "q": "为什么输入缓冲选 uncached-dma32 而不用 cacheable？",
        "a": "输入图像由 RGA3 DMA 直接写入后立即送 NPU，CPU 不读取像素；uncached 省去 flush 且消除 H1 脏缓存行风险，dma32 确保兼容 32 位寻址外设。"
      },
      {
        "q": "如何用三级证据证明 MPP 解码输出是 uncached？",
        "a": "① mpp_decoder.cpp:62 创建 buffer group 未设 MPP_BUFFER_FLAGS_CACHABLE；② /proc/self/smaps 含 io 标志；③ /sys/kernel/debug/dma_buf/bufinfo 显示 exp_name=system-uncached。"
      },
      {
        "q": "零拷贝在什么消费场景下只有 1.3× 加速，而不是 300×？",
        "a": "当下游消费端是 CPU 且需要顺序读完整个 1080P Y 平面时，读 uncached 内存本身就要 ~3.0 ms，对比 shm_memcpy (4.12 ms) 仅快 1.27×–1.34×。"
      },
      {
        "q": "OpenCL 导入 DMA-BUF 缓存为什么必须用 (st_dev, st_ino) 而不是 fd 整数？",
        "a": "Linux 总是分配最小空闲 fd 号；A 关闭后 B 若拿到同一 fd 号，裸 fd 缓存会误返回 A 对应的旧 cl_mem。"
      },
      {
        "q": "M3 H1 脏缓存行是通过什么实验方法定位的？",
        "a": "2×2 正交实验（Cacheable vs uncached × 单/多核），将故障锁定在 Cacheable GEM 的输入脏行，切到 uncached-dma32 后 50/50 零故障。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 RK3588 上 V4L2/MPP NV12 → RGA3 → RKNN → OpenCL 的内存域图，标清 uncached vs cacheable 和每个 sync 边界。",
      "checkpoints": [
        "标出 RK3588 NPU 非 IO-coherent",
        "注明 uncached CPU 读仅 1.355 GB/s",
        "写出 OpenCL DMA-BUF 缓存 key 为 (st_dev, st_ino) LRU"
      ]
    },
    "recallChecklist": [
      "能对比硬件消费（26.5×–324.1×）与 CPU 全 Y 读（1.27×–1.34×）",
      "能讲清 H1 2×2 正交实验与 uncached-dma32",
      "能说出 OpenCL 缓存 key 用 (st_dev, st_ino) LRU 的原因"
    ]
  },
  {
    "id": "t3",
    "code": "T3",
    "title": "NPU 多核调度与乱序保序",
    "chainId": "c3",
    "oneLiner": "用 rknn_dup_context 共享权重 + 3 个独立 Core worker 并发跑帧，再用 std::map 滑动窗口 ReorderBuffer 保证下游跟踪和推流严格有序。",
    "problem": "RK3588S 有 3 个 NPU 核（共 6 TOPS），若把单帧拆到 3 核（RKNN_NPU_CORE_0_1_2），引入跨核同步和拆分调度开销（推断：未做 CORE_0_1_2 实测，验证需固定频率对比 CORE_0 vs CORE_0_1_2）；而多核并发各自完成不同帧后顺序会打乱，直接送入 ByteTracker 或 MPP 编码器会造成 ID 错乱和时间戳倒退。",
    "diagramSvg": "<svg viewBox=\"0 0 680 124\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"NpuPool 与 ReorderBuffer 保序\"><rect x=\"10\" y=\"30\" width=\"110\" height=\"60\" rx=\"8\" class=\"v2-box\"/><text x=\"65\" y=\"57\" text-anchor=\"middle\" class=\"v2-t1\">输入帧队列</text><text x=\"65\" y=\"75\" text-anchor=\"middle\" class=\"v2-t2\">f0, f1, f2, f3...</text><path d=\"M120 60 L158 30 M120 60 L158 60 M120 60 L158 90\" class=\"v2-arr\"/><rect x=\"160\" y=\"10\" width=\"160\" height=\"30\" rx=\"6\" class=\"v2-box-hi\"/><text x=\"240\" y=\"29\" text-anchor=\"middle\" class=\"v2-t1\">Worker0 · Core 0</text><rect x=\"160\" y=\"45\" width=\"160\" height=\"30\" rx=\"6\" class=\"v2-box-hi\"/><text x=\"240\" y=\"64\" text-anchor=\"middle\" class=\"v2-t1\">Worker1 · Core 1</text><rect x=\"160\" y=\"80\" width=\"160\" height=\"30\" rx=\"6\" class=\"v2-box-hi\"/><text x=\"240\" y=\"99\" text-anchor=\"middle\" class=\"v2-t1\">Worker2 · Core 2</text><path d=\"M320 25 L364 60 M320 60 L364 60 M320 95 L364 60\" class=\"v2-arr\"/><rect x=\"366\" y=\"24\" width=\"150\" height=\"72\" rx=\"8\" class=\"v2-box\"/><text x=\"441\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">ReorderBuffer</text><text x=\"441\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">std::map + window</text><text x=\"441\" y=\"86\" text-anchor=\"middle\" class=\"v2-t2\">丢帧防死等跳过</text><path d=\"M516 60 L548 60\" class=\"v2-arr\"/><rect x=\"550\" y=\"30\" width=\"120\" height=\"60\" rx=\"8\" class=\"v2-box\"/><text x=\"610\" y=\"57\" text-anchor=\"middle\" class=\"v2-t1\">ByteTracker</text><text x=\"610\" y=\"75\" text-anchor=\"middle\" class=\"v2-t2\">严格递增 frame_id</text></svg>",
    "mechanism": "主 context 持有权重（weight_owner），其余 worker 通过 rknn_dup_context() 共享权重内存、各自拥有独立 DMA-BUF 输入缓冲并分别绑死 Core 0/1/2。任务从共享输入队列竞争拉取（抢单制负载均衡），完成后压入 ReorderBuffer：以 std::map<frame_id, Result> 缓存乱序帧，仅当队首等于 next_ 时顺序吐出；若某帧丢失且 newest - next_ ≥ window_，主动推进 next_ 并计数 skipped_ 防死等。 【推断 · 3.917× 超线性】事实：单核 30.404 → 三核首轮 119.087 FPS（3.917×；三轮 119.080–120.436；三核 167/167/166 帧，NPU ~52–54%，JPG 逐字节一致）。原始文档未锁频归因，并列两个假设：A. 异步池把 RGA/CPU 与 NPU 流水重叠而单核基线串行；B. 负载升高触发 DVFS 升频。验证方法：锁定 NPU/DDR/CPU 频率重测 + 单核基线改流水线对照 + ev_probe 录频。",
    "codeExcerpt": {
      "file": "src/inference/reorder_buffer.cpp",
      "lines": "71-92",
      "keySymbols": "ReorderBuffer::advance(), pending_, ready_, skipped_",
      "code": "void ReorderBuffer::advance() {\n    while (!pending_.empty()) {\n        const auto first = pending_.begin();\n        if (first->first == next_) {\n            ready_.push_back(std::move(first->second));\n            pending_.erase(first);\n            if (next_ == std::numeric_limits<std::uint64_t>::max()) {\n                exhausted_ = true;\n                return;\n            }\n            ++next_;\n            continue;\n        }\n        const auto newest = pending_.rbegin()->first;\n        if (!closed_ && newest - next_ < window_) {\n            return;\n        }\n        const auto resume = closed_ ? first->first : std::min(first->first, newest - window_ + 1);\n        skipped_ += resume - next_;\n        next_ = resume;\n    }\n}"
    },
    "alternatives": [
      {
        "option": "单帧三核 CORE_0_1_2",
        "pros": "推断：单帧延迟可能更低（本项目未实测，需锁频跑 ev_eval CORE_0 vs CORE_0_1_2 验证）",
        "cons": "跨核通信与调度开销吞噬吞吐，多路时远不如多实例",
        "whyNot": "网关追求多路高吞吐"
      },
      {
        "option": "每核独立 rknn_init()",
        "pros": "代码简单",
        "cons": "模型权重复制 3 份，LLM/多模型共存时浪费内存",
        "whyNot": "rknn_dup_context 共享权重更省内存"
      },
      {
        "option": "严格按 frame_id % 3 静态分发",
        "pros": "无需抢单锁",
        "cons": "某帧耗时抖动或某核忙时造成队头阻塞",
        "whyNot": "共享队列抢单天然负载均衡"
      }
    ],
    "metricKeys": [
      "m3_3core_fps",
      "m7_3core_fps",
      "m8_6out_fps"
    ],
    "pitfalls": [
      "[推断] M3 实测加速比 3.917×（>3）尚无锁频归因证据：假设 A 为流水线重叠隐藏前置开销，假设 B 为负载拉高触发 DVFS 升频；面试时必须说明假设与锁频验证方法。",
      "必须析构完所有 dup 出来的子 context 之后，才能释放 weight_owner 主 context。",
      "M12 共部署场景下，RT 检测 pool 限制为 2 个 worker 绑 Core0/1，为多模态子进程留出 Core2。"
    ],
    "selfTests": [
      {
        "q": "为什么 3 核 NpuPool 实测加速比达 3.917×（>3）？",
        "a": "[事实] 单核 30.404 → 三核首轮 119.087 FPS（三轮 119.080–120.436，167/167/166 帧，JPG 逐字节一致）。[推断 · 未锁频验证] 假设 A：异步池把 RGA/CPU 与 NPU 重叠执行，单核基线串行；假设 B：DVFS 在三核高负载下升频。验证：锁 NPU/DDR/CPU 频重测并把单核基线改为流水线模式。"
      },
      {
        "q": "rknn_dup_context 析构顺序反了会怎样？",
        "a": "先销毁主 context 会导致共享权重内存失效，其余 worker 访问权重触发段错误或 NPU 异常。"
      },
      {
        "q": "如果上游掉了一帧（frame_id=100 永远不来），ReorderBuffer 会死等吗？",
        "a": "不会。当后续到达的最大 frame_id 与 next_ 之差 ≥ window_ 时，advance() 会主动跳过缺口并累加 skipped_。"
      },
      {
        "q": "为什么用 std::map 而不是固定数组做 pending_？",
        "a": "视频流长测 frame_id 单调递增且窗口内节点极少（通常 ≤8），std::map 插入/擦除 O(log W) 极快（M12 reorder_p50=0.138 ms）且天然支持丢帧空洞。"
      },
      {
        "q": "在单帧低延迟优先场景（如单路交互）会改选什么模式？",
        "a": "[推断] 单帧多核 CORE_0_1_2 可能降低单帧推理延迟（本项目未实测验证），可同时减小 Reorder 窗口以换取最低延迟；验证需锁频对比 CORE_0 vs CORE_0_1_2 的 run_p50。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 3 核 NpuPool 架构与 ReorderBuffer 滑动窗口推演（如收到 12、11、10 时 next_=10 的状态变化）。",
      "checkpoints": [
        "标出 rknn_dup_context 权重共享与独占输入缓冲",
        "写出 window_ 触发跳过条件 newest - next_ >= window_",
        "区分 3.917× 实测事实与双假设推断"
      ]
    },
    "recallChecklist": [
      "能准确复述 3.917× 实测事实与双假设推断 + 锁频验证方案",
      "能手写 ReorderBuffer::advance 的 skip 条件",
      "能说明 rknn_dup_context 的权重保活"
    ]
  },
  {
    "id": "t4",
    "code": "T4",
    "title": "模型部署：量化、图手术与张量排布",
    "chainId": "c4",
    "oneLiner": "理解 PTQ 校准、RKNN 原生 NC1HWC2 分块排布与算子回退边界，用 6-out 图手术 + NEON 归约兼顾吞吐与零精度损失。",
    "problem": "YOLOv8 9 输出 INT8 模型因 ReduceSum 量化底噪导致 8036/8400（95.7%）锚点穿过预筛；若改用 ONNX ReduceMax，又触发 RKNN NPU→CPU 算子回退（3 核暴跌至 96.310 FPS）；CLIP-ViT 若散点做混合量化，频繁的 INT8↔FP16 边界重量化反而拉低余弦相似度。",
    "diagramSvg": "<svg viewBox=\"0 0 680 120\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"6-out 图手术与 NC1HWC2\"><rect x=\"10\" y=\"24\" width=\"136\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"78\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">9-out 原模型</text><text x=\"78\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">score_sum 放行</text><text x=\"78\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">8036/8400 (95.7%)</text><path d=\"M146 58 L178 58\" class=\"v2-arr\"/><rect x=\"180\" y=\"24\" width=\"144\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"252\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">ReduceMax 试探</text><text x=\"252\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">NPU→CPU 回退</text><text x=\"252\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">跌至 96.310 FPS</text><path d=\"M324 58 L356 58\" class=\"v2-arr\"/><rect x=\"358\" y=\"24\" width=\"150\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"433\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">6-out 纯 NPU</text><text x=\"433\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">裁 3 分支 · COCO 500</text><text x=\"433\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">Δ=0.0000 pp</text><path d=\"M508 58 L540 58\" class=\"v2-arr\"/><rect x=\"542\" y=\"24\" width=\"128\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"606\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">NC1HWC2 NEON</text><text x=\"606\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">5×vld1q_s8 归约</text><text x=\"606\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">158.227 FPS</text></svg>",
    "mechanism": "RK3588 NPU 内部采用 NC1HWC2（c2=16 对 INT8）分块存储，同一像素的 16 个连续通道在内存中相邻。6-out 图手术删掉无用的 score_sum 分支，直接把 3 个尺度的 bbox 和 cls 张量以原生 INT8 NC1HWC2 吐出，CPU 用 compute_i8_cutoff() 在整数域预计算阈值，再用 5×vld1q_s8 + vmaxvq_s8 连续扫 80 类通道最大值。",
    "codeExcerpt": {
      "file": "src/kernels/neon_postprocess.cpp",
      "lines": "57-82",
      "keySymbols": "native_index(), dequant_i8(), compute_i8_cutoff()",
      "code": "inline std::size_t native_index(const NativeTensorView& t, int c, int h, int w) {\n    if (t.layout == TensorLayout::Nc1hwc2) {\n        const int c1 = c / t.c2;\n        const int c2_idx = c % t.c2;\n        return ((static_cast<std::size_t>(c1) * t.h + h) * t.w_stride + w) * t.c2 + c2_idx;\n    }\n    if (t.layout == TensorLayout::Nhwc) {\n        return (static_cast<std::size_t>(h) * t.w_stride + w) * t.valid_channels + c;\n    }\n    return (static_cast<std::size_t>(c) * t.h + h) * t.w_stride + w;\n}\n\ninline float dequant_i8(const NativeTensorView& t, int q) {\n    return static_cast<float>(q - t.zero_point) * t.scale;\n}\n\ninline int compute_i8_cutoff(const NativeTensorView& t, float threshold) {\n    const double cutoff = std::ceil(static_cast<double>(threshold) / t.scale) + t.zero_point;\n    int result = static_cast<int>(std::clamp(cutoff, -128.0, 128.0));\n    if (result > -128 && dequant_i8(t, result - 1) >= threshold) {\n        --result;\n    } else if (result < 128 && dequant_i8(t, result) < threshold) {\n        ++result;\n    }\n    return result;\n}"
    },
    "alternatives": [
      {
        "option": "ONNX 尾部加 ReduceMax",
        "pros": "可沿用预筛逻辑",
        "cons": "RKNN 切出 NPU→CPU 回退，3 核跌至 96.310 FPS",
        "whyNot": "破坏纯 NPU 流水"
      },
      {
        "option": "YOLOv8n FP16 全量部署",
        "pros": "mAP 38.061% 高 0.56 pp",
        "cons": "慢 9.20× 且受访存主导",
        "whyNot": "M6 帕累托验证 INT8 最优"
      },
      {
        "option": "散点混合精度（M6/M8）",
        "pros": "直觉可保敏感层",
        "cons": "切出大量 INT8↔FP16 边界重量化，M6 output_ms 暴涨、CLIP hybrid 跌至 32.5%",
        "whyNot": "结构化整组保留（hyb_norm）才稳定"
      }
    ],
    "metricKeys": [
      "m6_int8_map",
      "m8_6out_fps",
      "m11_coco500_map",
      "m11_post_combo",
      "m11_clip_1k_hybnorm"
    ],
    "pitfalls": [
      "31 图 parity 只能验证后处理没算错，不能代表精度——精度必须看 COCO 500（37.345%, Δ=0）。",
      "M11 扩至 COCO 1k 后，CLIP hyb_norm 相对纯 i8 仅 +0.6~0.7 pp 且 95% CI 重叠；不可再引用 15 query 的小样本波动。",
      "M11 post_p50 -43.0% 是“6-out + 零拷贝 + NEON”三者组合收益，不可归功于单一因素。"
    ],
    "selfTests": [
      {
        "q": "为什么 NC1HWC2 下标量跨步读会变慢，而 NEON 块读反超？",
        "a": "因为同一空间位置相邻 16 个通道连续存放；标量按 (c, h, w) 跳步访问破坏 Cache 行局部性，NEON vld1q_s8 一条指令即抓满 16 个连续通道。"
      },
      {
        "q": "compute_i8_cutoff 为什么要做 ±1 微调？",
        "a": "浮点除法与 ceil 可能存在舍入误差，用实际 dequant_i8() 回验 ±1 邻格可保证整数域过滤结果与浮点阈值完全等价。"
      },
      {
        "q": "为什么 M6 保留了 20 张校准图的 m2_i8，而没用 100 张混合精度？",
        "a": "16 组帕累托扫描显示混合精度引入 INT8↔FP16 边界转换导致耗时暴涨，收益远不如 Per-Channel INT8 性价比高。"
      },
      {
        "q": "CLIP 散点 hybrid 为什么比纯 INT8 还差（cos_min=0.244）？",
        "a": "散点回退 FP16 在相邻层间切出多次重量化/反量化边界，叠加误差放大；结构化保留 LayerNorm 整组才避免频繁格式切换。"
      },
      {
        "q": "6-out 与 M6 基线的 −0.1532 pp 差异是怎么排查出来的？",
        "a": "核对源 ONNX SHA-256 与 20 张校准图 20/20 完全一致，锁定差异来自 rknn-toolkit2 / librknnrt 1.5.0→2.3.2 编译器产物变化。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 NC1HWC2 的 5D 寻址公式与 9-out → 6-out 图手术裁剪示意，对比 ReduceMax CPU 回退。",
      "checkpoints": [
        "写出 c1=c/c2 与 c2_idx=c%c2 索引公式",
        "标出 COCO 500 Δ=0.0000 pp 与 toolkit 版本差异",
        "解释为何 31 图 parity 不能代替 COCO 500"
      ]
    },
    "recallChecklist": [
      "能写清 NC1HWC2 下标公式",
      "能解释 ReduceMax 回退导致 158→96 FPS",
      "能说出 COCO 500 Δ=0 与 M6 差 −0.1532 pp 的原因"
    ]
  },
  {
    "id": "t5",
    "code": "T5",
    "title": "CPU 侧优化：NEON、perf 与异构调度",
    "chainId": "c5",
    "oneLiner": "遵循 Amdahl 定律先用 perf 找真热点，再用 ARMv8.2 NEON/DotProd 向量化 + A76 绑核/SCHED_FIFO 消除尾延迟抖动，并用 DMC 计数器验证带宽极限。",
    "problem": "端侧 NPU 越快，CPU 侧预处理、后处理、NAL 解析和检索就越容易成为短板。M2 标量后处理耗时 9.49 ms；M5 perf 抓出 h264_nal_types 占 35.37% CPU；单核 512 维 FP32 扫库受限于单核 MLP 无法填满 LPDDR4X 双通道。",
    "diagramSvg": "<svg viewBox=\"0 0 680 118\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"CPU 优化闭环\"><rect x=\"10\" y=\"24\" width=\"142\" height=\"66\" rx=\"8\" class=\"v2-box\"/><text x=\"81\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">perf 定位热点</text><text x=\"81\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">h264_nal 35.37%</text><path d=\"M152 57 L180 57\" class=\"v2-arr\"/><rect x=\"182\" y=\"24\" width=\"148\" height=\"66\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"256\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">NEON / DotProd</text><text x=\"256\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">vdotq_s32 四路展开</text><path d=\"M330 57 L358 57\" class=\"v2-arr\"/><rect x=\"360\" y=\"24\" width=\"148\" height=\"66\" rx=\"8\" class=\"v2-box\"/><text x=\"434\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">A76 绑核 + FIFO</text><text x=\"434\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">P99 170.5→161.5 ms</text><path d=\"M508 57 L536 57\" class=\"v2-arr\"/><rect x=\"538\" y=\"24\" width=\"132\" height=\"66\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"604\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">4×A76 DMC</text><text x=\"604\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">24.3–25.1 GB/s</text></svg>",
    "mechanism": "ARMv8.2 的 vdotq_s32 单条指令完成 16 对 int8 乘累加到 4 个 int32 通道；4 路累加器展开隐藏指令延迟。配合常驻 VectorSearchPool 把 20 万条 512 维向量切分到 4 个绑定 A76（CPU4..7）的线程，热路径预分配零堆分配，将 LPDDR4X DMC 推到 82.2%–84.9% 负载。",
    "codeExcerpt": {
      "file": "src/kernels/vector_index.cpp",
      "lines": "225-246",
      "keySymbols": "dot_neon_i8(), vdotq_s32(), vaddvq_s32()",
      "code": "std::int32_t dot_neon_i8(const std::int8_t* a, const std::int8_t* b, std::size_t dim) noexcept {\n#if defined(__aarch64__) && defined(__ARM_FEATURE_DOTPROD)\n    int32x4_t acc0 = vdupq_n_s32(0);\n    int32x4_t acc1 = vdupq_n_s32(0);\n    int32x4_t acc2 = vdupq_n_s32(0);\n    int32x4_t acc3 = vdupq_n_s32(0);\n    std::size_t i = 0;\n    for (; i + 64 <= dim; i += 64) {\n        acc0 = vdotq_s32(acc0, vld1q_s8(a + i), vld1q_s8(b + i));\n        acc1 = vdotq_s32(acc1, vld1q_s8(a + i + 16), vld1q_s8(b + i + 16));\n        acc2 = vdotq_s32(acc2, vld1q_s8(a + i + 32), vld1q_s8(b + i + 32));\n        acc3 = vdotq_s32(acc3, vld1q_s8(a + i + 48), vld1q_s8(b + i + 48));\n    }\n    for (; i + 16 <= dim; i += 16) {\n        acc0 = vdotq_s32(acc0, vld1q_s8(a + i), vld1q_s8(b + i));\n    }\n    const int32x4_t sum4 = vaddq_s32(vaddq_s32(acc0, acc1), vaddq_s32(acc2, acc3));\n    std::int32_t sum = vaddvq_s32(sum4);\n    for (; i < dim; ++i) {\n        sum += static_cast<std::int32_t>(a[i]) * static_cast<std::int32_t>(b[i]);\n    }\n    return sum;"
    },
    "alternatives": [
      {
        "option": "FP32 标量 / NEON 检索",
        "pros": "零量化损失",
        "cons": "体积 4× 大（390.6 MB @ 200k），受 DDR 带宽限制慢 4×",
        "whyNot": "INT8 量化精度损失 ≤0.5 pp 换 4× 速度与省内存"
      },
      {
        "option": "单核 A76 扫库",
        "pros": "无需线程池",
        "cons": "单核受访存延迟约束仅 11.4–15.9 GB/s",
        "whyNot": "4×A76 可达 24.3–25.1 GB/s"
      },
      {
        "option": "不绑核默认 CFS 调度",
        "pros": "无需 root/CAP_SYS_NICE",
        "cons": "线程漂移到 A55 小核导致 P99 抖动",
        "whyNot": "A76 绑核 + FIFO 收敛尾延迟"
      }
    ],
    "metricKeys": [
      "m2_neon_post",
      "m5_p99_config_c",
      "m8_vec_50k",
      "m11_b3_vector_200k",
      "m12_distractor_524"
    ],
    "pitfalls": [
      "没有 root/CAP_SYS_NICE 时 SCHED_FIFO 会失败，代码中必须做优雅降级告警而不崩溃。",
      "VectorSearchPool 必须在热路径前 prepare() 预分配查询与分片输出缓冲，才能确保零堆分配。",
      "200k 向量扫库在 100 Hz dmc/load 下与理论 eff_bw_gbs 偏差 <2%，证明软件侧已接近物理上限。"
    ],
    "selfTests": [
      {
        "q": "为什么 4 路展开的 acc0..acc3 比单个 acc 更快？",
        "a": "消除相邻 vdotq_s32 之间的写后读（RAW）数据依赖，充分填满 A76 向量执行流水线。"
      },
      {
        "q": "为什么单核 A76 跑 VectorIndex 只有 ~15 GB/s，4 核却能到 25 GB/s？",
        "a": "单核的在途访存请求数（MLP）不足以打满双通道 LPDDR4X，4 核并发才能饱和内存控制器带宽。"
      },
      {
        "q": "perf 采样前为什么要确保有符号表和帧指针？",
        "a": "没有符号表只会看到十六进制地址，缺帧指针则调用栈（callgraph）无法准确展开归因热点函数。"
      },
      {
        "q": "RK3588S 为什么把 RT 检测放 A76、多模态/探针放 A55？",
        "a": "A76 IPC 高、延迟稳，适合实时帧后处理与跟踪；A55 能效高，隔离后台任务防止抢占 RT 核缓存与流水。"
      },
      {
        "q": "vdotq_s32 量化检索在 524 项干扰库里相比 FP32 损失多少？",
        "a": "i8dot Top-5 为 12/24 (50.00%)，fp32 为 13/24 (54.17%)，仅差 1 条，但索引体积缩小约 4×。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 4×A76 上 vdotq_s32 四路累加展开与 NCHW 跨步 vs 按通道连续 NEON 的访存图。",
      "checkpoints": [
        "标出 9.488→2.100 ms 定位手段（perf cache-miss）",
        "写出 4×A76 200k 扫库 24.31–25.11 GB/s 对照 LLM 15.84 GB/s",
        "注明 Config C 调度取舍"
      ]
    },
    "recallChecklist": [
      "能说出 perf 如何定位 NCHW Cache Miss",
      "能用 24.99 vs 15.84 GB/s 证明 DRAM 非 LLM 瓶颈",
      "能说出 Config C 牺牲少许 P99 换稳态吞吐"
    ]
  },
  {
    "id": "t6",
    "code": "T6",
    "title": "并发、IPC 与稳定性工程",
    "chainId": "c6",
    "oneLiner": "用锁外析构有界队列、SCM_RIGHTS 零拷贝 fd 传递、CAS+seqlock 无锁飞行记录仪、sigtimedwait 优雅停机与 12h/30m 长测证明系统零竞态零泄漏。",
    "problem": "多线程/多进程视频系统中最隐蔽的 bug 是：持锁析构触发死锁、信号处理器调 mutex 崩溃、跨进程拷贝 4.18 MB 帧耗时、环形缓冲回绕 data race，以及难以定性的 FD/RSS 泄漏。",
    "diagramSvg": "<svg viewBox=\"0 0 680 120\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"并发与 IPC 架构\"><rect x=\"10\" y=\"24\" width=\"144\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"82\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">BoundedQueue</text><text x=\"82\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">list::splice</text><text x=\"82\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">锁外析构旧帧</text><path d=\"M154 58 L186 58\" class=\"v2-arr\"/><rect x=\"188\" y=\"24\" width=\"152\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"264\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">SCM_RIGHTS</text><text x=\"264\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">FrameLeasePool(16)</text><text x=\"264\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">ROI 裁剪完立即 ACK</text><path d=\"M340 58 L372 58\" class=\"v2-arr\"/><rect x=\"374\" y=\"24\" width=\"152\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"450\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">FlightRecorder</text><text x=\"450\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">CAS + 6×atomic</text><text x=\"450\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">TSan 0 data race</text><path d=\"M526 58 L558 58\" class=\"v2-arr\"/><rect x=\"560\" y=\"24\" width=\"110\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"615\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">优雅退出</text><text x=\"615\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">sigtimedwait</text><text x=\"615\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">FD 3→7 单例</text></svg>",
    "mechanism": "BoundedQueue 用 std::list::splice O(1) 移出被淘汰节点，释放互斥锁后再析构执行 release_cb；AF_UNIX SCM_RIGHTS 跨进程传递 dma_fd（配 MSG_CMSG_CLOEXEC + DMA_BUF_IOCTL_SYNC），消费端 ROI 裁剪完立即发 LeaseReleaseAck；FlightRecorder 对槽位 seq 做 CAS 抢占奇数写态并以 6 个 atomic<uint64_t> 写 payload，修复 TSan 4×50k 回绕竞态。",
    "codeExcerpt": {
      "file": "src/probe/flight_recorder.cpp",
      "lines": "183-209",
      "keySymbols": "FlightRecorder::record(), compare_exchange_strong(), slot.words",
      "code": "void FlightRecorder::record(const TraceEvent& ev) noexcept {\n    if (!header_ || !slots_) return;\n    const std::uint64_t idx = header_->write_idx.fetch_add(1, std::memory_order_relaxed);\n    const std::uint32_t cap = header_->capacity;\n    FlightSlot& slot = slots_[idx & (cap - 1u)];\n\n    // Non-blocking exclusive claim: if another writer currently owns this wrapped slot, drop rather than tear/block.\n    std::uint64_t cur = slot.seq.load(std::memory_order_acquire);\n    if ((cur & 1ull) != 0) {\n        header_->dropped_events.fetch_add(1, std::memory_order_relaxed);\n        return;\n    }\n    const std::uint64_t write_seq = (idx << 1) | 1ull;\n    if (!slot.seq.compare_exchange_strong(cur, write_seq, std::memory_order_acq_rel,\n                                          std::memory_order_relaxed)) {\n        header_->dropped_events.fetch_add(1, std::memory_order_relaxed);\n        return;\n    }\n\n    std::uint64_t raw[6];\n    std::memcpy(raw, &ev, sizeof(raw));\n    for (std::size_t w = 0; w < 6; ++w) {\n        slot.words[w].store(raw[w], std::memory_order_relaxed);\n    }\n    const std::uint64_t commit_seq = (idx + 1ull) << 1;\n    slot.seq.store(commit_seq, std::memory_order_release);\n}"
    },
    "alternatives": [
      {
        "option": "POSIX shm memcpy 传帧",
        "pros": "不涉及 SCM_RIGHTS",
        "cons": "1080P NV12 每帧拷 4.18 MB 耗时 3.083 ms（1.355 GB/s）",
        "whyNot": "硬件消费者场景慢 26.5×–324.1×"
      },
      {
        "option": "mutex 加锁写 Trace",
        "pros": "实现简单",
        "cons": "锁竞争污染实时线程微秒级尾延迟",
        "whyNot": "无锁 seqlock 零阻塞"
      },
      {
        "option": "非原子 memcpy payload",
        "pros": "少写几行",
        "cons": "TSan 4×50k 回绕并发读实测报 data race",
        "whyNot": "改 6×atomic<uint64_t> 通过 TSan"
      }
    ],
    "metricKeys": [
      "m11_ipc_hw",
      "soak_12h_rss",
      "m12_soak_30m",
      "m12_ctest"
    ],
    "pitfalls": [
      "M12 退出 snapshot 显示 before=3→after=7，经 ss/strace 证实全为进程级单例（syslog fd=10、dma_heap fd=11、card1 fd=20、/dev/rga fd=41），业务代码 0 泄漏。",
      "M12 30m 长测 parent_rss +11.61 MiB 的主体（~9.13 MiB）来自 11 个无界 std::vector<double> 逐帧延迟缓冲（108,807 帧），线上长期驻留应改为环形缓冲。",
      "TSan 下闭源 libmali.so.1 退出存在 1 个未 join 内部线程提示，通过 tsan_mali.supp 精确屏蔽，其余 10 个并发测试零屏蔽全绿。"
    ],
    "selfTests": [
      {
        "q": "为什么 BoundedQueue 要在解锁之后再析构被淘汰的旧帧？",
        "a": "因为旧帧析构会调用 release_cb（可能加 BufferPool 锁或执行 QBUF），持队列锁调外部回调易造成 AB-BA 死锁与拉长临界区。"
      },
      {
        "q": "AF_UNIX SCM_RIGHTS 传递 fd 本质上传了什么？",
        "a": "内核在接收进程创建新 fd 号，指向与发送进程同一个 struct file 内核对象（共享引用计数），像素 copied_bytes=0。"
      },
      {
        "q": "FlightRecorder 为什么要 CAS 抢占奇数 seq，而不是直接 fetch_add？",
        "a": "环形缓冲发生套圈回绕时，两个写者可能同时落到同一物理槽位；CAS 确保同一时刻最多一个写者写该槽，冲突时直接 drop 保实时。"
      },
      {
        "q": "如何用 ss + strace 证明 M12 退出多出的 4 个 FD 不是业务泄漏？",
        "a": "抓 startup strace 和 live ss -axnp 逐个对 inode，确认分别为 glibc syslog() socket、mpp dma_heap、rknn /dev/dri/card1 和 librga /dev/rga 单例。"
      },
      {
        "q": "为什么 sigtimedwait 配合 pthread_sigmask 比传统 signal() 安全？",
        "a": "signal() 处理器里只能调 async-signal-safe 函数（不能打日志、不能加锁），而同步阻塞等信号可在正常线程上下文安全完成有序停机。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 FlightRecorder 单个槽位（seq + 6×atomic<uint64_t>）状态机与 SCM_RIGHTS 跨进程传递 DMA-BUF 的内核引用图。",
      "checkpoints": [
        "标出偶数空闲/奇数写态与 CAS 抢占",
        "标出 alignas(64) 消除伪共享",
        "说明 SCM_RIGHTS 分配新 fd 指向同一 struct file"
      ]
    },
    "recallChecklist": [
      "能画出 CAS+seqlock 无锁槽位并讲出 TSan 4×50k 竞态",
      "能讲出 SCM_RIGHTS 与 MSG_CMSG_CLOEXEC",
      "能说出 FD 快照 before=3→after=7 四个单例"
    ]
  },
  {
    "id": "t7",
    "code": "T7",
    "title": "流媒体与网络（MPP / RTSP / MQTT）",
    "chainId": "c7",
    "oneLiner": "1N 通过 MPP 硬编 + RTSP over TCP 推入 MediaMTX，4 号机硬解隔离 4 路故障，叠加零依赖 POSIX MQTT 3.1.1 告警闭环。",
    "problem": "软件 libx264 编码 1080P@15fps 吃满 144.2% CPU；UDP RTSP 易因丢包花屏撕裂；多路并发下若某一路断流或 MQTT Broker 掉线，不得拖垮其余正常视频路；MPP 1.5.0 解码器析构顺序不当还会触发死锁/崩溃。",
    "diagramSvg": "<svg viewBox=\"0 0 680 116\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"流媒体与网络架构\"><rect x=\"10\" y=\"22\" width=\"128\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"74\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">1N MPP 硬编</text><text x=\"74\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">4.804 Mbps · 14.8%</text><path d=\"M138 56 L176 56\" class=\"v2-arr\"/><rect x=\"178\" y=\"22\" width=\"134\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"245\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">RTSP / TCP</text><text x=\"245\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">MediaMTX · 0 花屏</text><path d=\"M312 56 L350 56\" class=\"v2-arr\"/><rect x=\"352\" y=\"22\" width=\"144\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"424\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">4 号机 MPP 硬解</text><text x=\"424\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">1920×1088 · reset</text><path d=\"M496 56 L532 56\" class=\"v2-arr\"/><rect x=\"534\" y=\"22\" width=\"136\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"602\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">POSIX MQTT</text><text x=\"602\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">89,955 条 100%</text></svg>",
    "mechanism": "1N 硬编配置 GOP=15、bf=0、5 Mbps CBR（实测 4.804 Mbps，CPU 降 89.7%），经 TCP 交错模式发给 MediaMTX。4 号机 RtspSource 规范化 Annex-B 并等待 SPS/PPS + IDR 后喂给 MppDecoder；析构前显式调用 api->reset(context) 排空 DPB 防止 MPP 1.5.0 崩溃。MQTT 线程通过非阻塞 socket + WakePipe 独立重连，队列满 DropOldest 绝不反压视频流。",
    "codeExcerpt": {
      "file": "src/codec/mpp_decoder.cpp",
      "lines": "51-78",
      "keySymbols": "~Impl(), api->reset(), output_group(), MPP_DEC_SET_EXT_BUF_GROUP",
      "code": "    ~Impl() {\n        if (!context) return;\n        // Flush the H.264 DPB while its decoder thread is still available.\n        // On the board's MPP 1.5.0 build, destroy can otherwise notify a stopped thread.\n        if (initialized) succeeded(api->reset(context), \"reset H.264 decoder before teardown\");\n        mpp_destroy(context);\n    }\n\n    bool output_group(MppFrame information) {\n        const auto bytes = mpp_frame_get_buf_size(information);\n        auto new_group = std::make_shared<BufferGroup>();\n        if (!bytes || !succeeded(mpp_buffer_group_get_internal(&new_group->value, MPP_BUFFER_TYPE_DRM),\n                                  \"create decoder DRM buffer group\") ||\n            !succeeded(mpp_buffer_group_limit_config(new_group->value, bytes, buf_limit),\n                       \"configure decoder DRM buffer group\") ||\n            !succeeded(api->control(context, MPP_DEC_SET_EXT_BUF_GROUP, new_group->value),\n                       \"bind decoder DRM buffer group\")) {\n            return false;\n        }\n        group = std::move(new_group);\n        if (!succeeded(api->control(context, MPP_DEC_SET_INFO_CHANGE_READY, nullptr), \"approve decoder info change\")) {\n            return false;\n        }\n        EV_LOG_INFO(\"MPP decoder NV12 visible=\", mpp_frame_get_width(information), 'x', mpp_frame_get_height(information),\n                    \" stride=\", mpp_frame_get_hor_stride(information), 'x', mpp_frame_get_ver_stride(information),\n                    \" buffer_bytes=\", bytes, \" max_buffers=\", buf_limit,\n                    \" immediate_out=\", immediate_out ? 1 : 0);\n        return true;"
    },
    "alternatives": [
      {
        "option": "libx264 软编",
        "pros": "兼容性强",
        "cons": "CPU 144.219%，编码耗时 34.012 ms",
        "whyNot": "1N RK3566 算力吃紧，硬编仅 14.804%"
      },
      {
        "option": "RTSP over UDP",
        "pros": "少 TCP 重传开销",
        "cons": "千兆局域网突发易丢包致 P 帧参考链撕裂",
        "whyNot": "局域网 RTT <1 ms，TCP 零花屏更稳"
      },
      {
        "option": "引入第三方 paho-mqtt",
        "pros": "功能全",
        "cons": "增加交叉编译依赖与回调锁复杂性",
        "whyNot": "零依赖手写 POSIX MQTT 3.1.1 轻量可控"
      }
    ],
    "metricKeys": [
      "m3_mpp_bitrate",
      "m3_soak_31m",
      "m4_soak_21m",
      "soak_12h_mqtt"
    ],
    "pitfalls": [
      "MPP 硬解输出不可原地画框！因为它可能仍处于 H.264 DPB 参考帧池中，M3/M12 均先 RGA3 copy_nv12 到独立 OSD 表面再绘制。",
      "M12 回放视频以 -bf 0 编码，因此开启 MPP_DEC_SET_IMMEDIATE_OUT=1 与 buffer_limit=12 后 decode_p50 仍为 16.688 ms（60 FPS 单帧周期下限）。",
      "必须忽略 SIGPIPE，防止 MQTT/RTSP 对端断开直接杀死进程。"
    ],
    "selfTests": [
      {
        "q": "为什么 4 号机 MppDecoder 析构前必须先调 api->reset()？",
        "a": "板端 MPP 1.5.0 若直接 mpp_destroy()，内部 H.264 DPB 刷空可能通知到已停止的线程导致崩溃。"
      },
      {
        "q": "为什么局域网双板推流选 RTSP over TCP 而不是 UDP？",
        "a": "千兆直连 RTT 不到 1 ms，TCP 交错模式可彻底避免 UDP 突发丢包导致 H.264 整段 GOP 花屏。"
      },
      {
        "q": "为什么绝不能直接在 MppDecoder 输出的 NV12 缓冲上画 OSD 框？",
        "a": "该缓冲仍被 VPU 当作后续 P 帧的参考帧（DPB），原地画框会污染后续帧画面。"
      },
      {
        "q": "M12 中把 decoder_immediate_out 设为 true 为什么只降了 0.37 ms？",
        "a": "因为测试视频使用 -bf 0 无 B 帧，解码器本身已处于 1 帧周期输出（16.67 ms @ 60 FPS）。"
      },
      {
        "q": "MQTT 断开时怎么保证不拖垮 4 路视频？",
        "a": "独立 ev-mqtt 线程用非阻塞 socket + 退避重连 + SIGPIPE 忽略，发送队列超 256 条 DropOldest。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 1N→4 号机的 RTSP/TCP 与 MPP 硬编/硬解时序，标清 1080→1088 对齐与 DPB 参考帧隔离。",
      "checkpoints": [
        "手写 1920×1088×1.5 与 UV 错偏 15,360 B",
        "标出 4.804 Mbps vs 裸流 373.25 Mbps",
        "标出 MPP 1.5.0 析构前先 api->reset()"
      ]
    },
    "recallChecklist": [
      "能手算 1080P 裸流 373.25 Mbps 与 4.804 Mbps 压缩比",
      "能说明为何不能直接改 DPB 参考帧",
      "能说出 MPP 1.5.0 先 reset 再 destroy"
    ]
  },
  {
    "id": "t8",
    "code": "T8",
    "title": "异构共部署与性能方法论",
    "chainId": "c8",
    "oneLiner": "用重复实验 + Holm 校正、100 Hz 硬件 DMC 采样、全量 ftrace 归因和 9 段延迟分解，做出经得起追问的端侧性能与 QoS 决策。",
    "problem": "端侧单板同时跑 60 FPS 视觉与 LLM 极易因 NPU/DMC 争用产生超时；更危险的是凭单次 60 s 实验、文件大小估算带宽、截断的 Perfetto JSON 或 24 条纯小库就仓促下结论。",
    "diagramSvg": "<svg viewBox=\"0 0 680 120\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"科学性能方法论\"><rect x=\"10\" y=\"24\" width=\"136\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"78\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">5× 重复 + Holm</text><text x=\"78\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">policy_b 显著</text><text x=\"78\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">限流 p_holm=1.0</text><path d=\"M146 58 L176 58\" class=\"v2-arr\"/><rect x=\"178\" y=\"24\" width=\"146\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"251\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">100 Hz DMC 交叉</text><text x=\"251\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">LLM 15.84 GB/s</text><text x=\"251\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">vs CPU 24.99 GB/s</text><path d=\"M324 58 L354 58\" class=\"v2-arr\"/><rect x=\"356\" y=\"24\" width=\"146\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"429\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">全量 94k ftrace</text><text x=\"429\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">超额等待 9.26/14.01</text><text x=\"429\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">RUNNABLE 0.32 ms</text><path d=\"M502 58 L532 58\" class=\"v2-arr\"/><rect x=\"534\" y=\"24\" width=\"136\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"602\" y=\"50\" text-anchor=\"middle\" class=\"v2-t1\">M12 9 段分解</text><text x=\"602\" y=\"68\" text-anchor=\"middle\" class=\"v2-t2\">pipe_e2e 41.47 ms</text><text x=\"602\" y=\"83\" text-anchor=\"middle\" class=\"v2-t2\">可选 LLM 40.4×</text></svg>",
    "mechanism": "统一端到端主指标 pipe_e2e_ms（包入 MPP → RTSP 发送），同时把 infer_e2e_ms（预处理+NPU+后处理）作为子指标用于对齐微基准与 EWMA 反馈；通过 timerfd+epoll 以 100 Hz 采 /sys/class/devfreq/dmc/load（polling_interval=10 ms），并在同一锁频下跑 4×A76 对照组定位瓶颈在 NPU 通路而非 DRAM。",
    "codeExcerpt": {
      "file": "src/gateway/gateway_runner.cpp",
      "lines": "436-444",
      "keySymbols": "dec_ms, pool_q_ms, rga_ms, npu_ms, post_ms, reorder_ms",
      "code": "                const double dec_ms = (fts.dec_out_us > 0 && fts.pkt_submit_us > 0 && fts.dec_out_us >= fts.pkt_submit_us)\n                    ? static_cast<double>(fts.dec_out_us - fts.pkt_submit_us) / 1000.0 : 0.0;\n                const double pool_q_ms = (fts.dec_out_us > 0 && result.worker_start_us >= fts.dec_out_us)\n                    ? static_cast<double>(result.worker_start_us - fts.dec_out_us) / 1000.0 : 0.0;\n                const double rga_ms = result.preprocess_ms;\n                const double npu_ms = result.timings.run_ms;\n                const double post_ms = result.timings.output_ms + result.timings.postprocess_ms;\n                const double reorder_ms = (result.worker_done_us > 0 && t_pop_us >= result.worker_done_us)\n                    ? static_cast<double>(t_pop_us - result.worker_done_us) / 1000.0 : 0.0;"
    },
    "alternatives": [
      {
        "option": "单次 60 s 实验直接下结论",
        "pros": "省时间",
        "cons": "易受 prefill 相位噪声误导（如 M10 误判 token 限流）",
        "whyNot": "改为 n=5 交错重复 + Holm 校正"
      },
      {
        "option": "仅看 infer_e2e 报网关延迟",
        "pros": "数字漂亮（20 ms）",
        "cons": "隐藏了解码/OSD/编码发送耗时",
        "whyNot": "主指标统一为 pipe_e2e (41.47 ms)"
      },
      {
        "option": "默认开启 0.5B 纯文本 LLM",
        "pros": "输出自然语言",
        "cons": "耗时 3.9 s、6/10 复述、2/10 幻觉",
        "whyNot": "设为可选开关默认关闭（98.75 ms, 40.4×）"
      }
    ],
    "metricKeys": [
      "m11_qos_policy_b",
      "m11_llm_dmc",
      "m11_b4_ftrace",
      "m12_pipe_e2e",
      "m12_vlm_optional"
    ],
    "pitfalls": [
      "B1（LLM 导出 num_npu_core=1）因缺少 x86_64 Linux 环境且 librkllmrt v1.2.1 无运行时 core_mask API，如实标 BLOCKED。",
      "A6 功耗测量因板载无 INA219/INA226 传感器如实标 SKIPPED，绝不估算。",
      "M12 回放视频为 COCO 静态图合成，且 524 项干扰检索显示泛化短语 Top-5 为 50.00%。"
    ],
    "selfTests": [
      {
        "q": "为什么说 Holm 多重比较校正在 A3 里很关键？",
        "a": "同时做 11 组 t 检验会抬高假阳性概率；Holm 校正后核分区 policy_b 依然极显著（p_holm=3.5e-5），自适应限流不显著（p_holm=1.0）。"
      },
      {
        "q": "M11 怎么区分“超额 NPU 等待”与“正常 NPU 推理”？",
        "a": "用实测 NPU_Run 减去 solo_rt_2core 基线 run_p50（16.640 ms），得出 25 帧超额等待 p50/p90 = 9.261 / 14.009 ms。"
      },
      {
        "q": "pipe_e2e 和 infer_e2e 各自的用途边界是什么？",
        "a": "pipe_e2e 是面向用户的端到端主指标（41.474 ms）；infer_e2e（20.155 ms）只用于和微基准对齐以及喂给 EWMA 避免解码周期误触发。"
      },
      {
        "q": "10 条 LLM 抽样审计说明了什么工程决策？",
        "a": "纯文本 0.5B 看不到原图，6/10 复述字段、2/10 幻觉出“人行横道/线圈”，不如模板+CLIP 标签准确且快 40.4×，故默认设为可选关闭。"
      },
      {
        "q": "若具备 x86_64 环境导出 1-core .rkllm，预期会解决哪一类超时？",
        "a": "彻底解除 LLM 与 RT 检测在 NPU Core0/1 上的不可抢占队列碰撞，使 LLM 独占 Core2、RT 独占 Core0/1。"
      }
    ],
    "whiteboard": {
      "prompt": "画出共部署压测中 policy_a/b/c 与 100 Hz DMC / ftrace 采样架构，解释为什么推翻了旧结论。",
      "checkpoints": [
        "标出 policy_b 显著 vs policy_c p_holm=1.0 不显著",
        "标出 94,402 行全量 ftrace vs Perfetto 截断 40k/94k",
        "区分 pipe_e2e 与 infer_e2e"
      ]
    },
    "recallChecklist": [
      "能讲出 M11 主动推翻的 3 个旧结论与统计方法",
      "能说出 94,402 行 ftrace 覆盖 25/25 帧与 RUNNABLE 仅 0.319 ms",
      "能区分 pipe_e2e 41.47 ms 与 infer_e2e 20.16 ms"
    ]
  },
  {
    "id": "t9",
    "code": "T9",
    "title": "产品化网关：事件驱动、跟踪与告警",
    "chainId": "c9",
    "oneLiner": "用 fork 进程隔离 + FrameLeasePool 立即 ACK + ByteTrack 两阶段关联 + 规则引擎 + POSIX MQTT 3.1.1，把算法积木变成可配置、抗阻塞的常驻边缘网关。",
    "problem": "如果把慢速 CLIP/LLM、规则判定、事件存储和检测跟踪全塞进同一进程同步执行，一条告警触发就会拖死 60 FPS 主路解码缓冲池；同时需要从单帧检测框平滑演化出轨迹 ID 与可控告警，并支持 YAML 参数校验与断网重连。",
    "diagramSvg": "<svg viewBox=\"0 0 680 124\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"M12 事件驱动多模态网关\"><rect x=\"8\" y=\"24\" width=\"112\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"64\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">ByteTracker</text><text x=\"64\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">高/低分+Kalman</text><path d=\"M120 58 L148 58\" class=\"v2-arr\"/><rect x=\"150\" y=\"24\" width=\"116\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"208\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">EventEngine</text><text x=\"208\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">入侵/徘徊/越线</text><path d=\"M266 58 L294 58\" class=\"v2-arr\"/><rect x=\"296\" y=\"24\" width=\"128\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"360\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">FrameLeasePool</text><text x=\"360\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">cap=16 先ACK释放</text><path d=\"M424 58 L452 58\" class=\"v2-arr\"/><rect x=\"454\" y=\"24\" width=\"106\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"507\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">fork Worker</text><text x=\"507\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">RGA ROI + CLIP</text><path d=\"M560 58 L584 58\" class=\"v2-arr\"/><rect x=\"586\" y=\"24\" width=\"86\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"629\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">Store/MQTT</text><text x=\"629\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">JSONL+向量</text></svg>",
    "mechanism": "1) 配置加载：gateway_config.cpp (load_gateway_config) 解析 configs/m12_gateway.yaml 并校验几何/阈值/端口；2) 跟踪：ByteTracker::update 先用高分框匹配 confirmed 轨迹，未命中轨迹再用低分框捞回，最后匹配 tentative，结合卡尔曼预测抑制遮挡断轨；3) 规则与 OSD：EventEngine 按足点判定 intrusion / loitering / line_crossing（维护 track_rule_states_ 与 line_counts_），OsdDrawer 仅在 RGA3 copy_nv12 副本上画框；4) 异步隔离：EventDispatcher 从 FrameLeasePool(16) 借出租约并经 AF_UNIX SCM_RIGHTS 把 dma_fd 发给 fork 子进程，子进程用 RGA3 裁完 224×224 ROI 立即 reset fd 并回发 LeaseReleaseAck，然后才跑 CLIP BPE 分词/图像编码与 EventStore 写入，主路解码缓冲不被多模态耗时拖死；5) 告警出口：纯 POSIX TCP MqttClient 3.1.1 实现非阻塞 connect、QoS 0 PUBLISH、keepalive PINGREQ/PINGRESP 与 MSG_NOSIGNAL 防止断连 SIGPIPE；6) LLM 默认关闭：10 条抽样对比无有效增量且耗时 3,988.82 ms，设为可选后事件端到端降至 98.75 ms（快 40.4×）。",
    "codeExcerpt": {
      "file": "src/gateway/frame_lease_pool.cpp",
      "lines": "15-50",
      "keySymbols": "FrameLeasePool::try_acquire(), release(), lock-free drop",
      "code": "std::optional<std::uint64_t> FrameLeasePool::try_acquire(std::shared_ptr<const FrameBuffer> frame) {\n    if (!frame || capacity_ == 0) {\n        std::lock_guard<std::mutex> lock(mutex_);\n        ++exhausted_drops_;\n        return std::nullopt;\n    }\n    std::lock_guard<std::mutex> lock(mutex_);\n    if (active_.size() >= capacity_) {\n        ++exhausted_drops_;\n        return std::nullopt;\n    }\n    const std::uint64_t id = next_lease_id_++;\n    active_.emplace(id, std::move(frame));\n    ++acquired_;\n    if (active_.size() > peak_active_) {\n        peak_active_ = active_.size();\n    }\n    return id;\n}\n\nbool FrameLeasePool::release(std::uint64_t lease_id) {\n    std::shared_ptr<const FrameBuffer> dropped;\n    {\n        std::lock_guard<std::mutex> lock(mutex_);\n        const auto it = active_.find(lease_id);\n        if (it == active_.end()) {\n            ++invalid_releases_;\n            return false;\n        }\n        dropped = std::move(it->second);\n        active_.erase(it);\n        ++released_;\n    }\n    dropped.reset();\n    return true;\n}"
    },
    "codeExcerpts": [
      {
        "file": "src/gateway/frame_lease_pool.cpp",
        "lines": "15-50",
        "keySymbols": "FrameLeasePool::try_acquire(), release(), lock-free drop",
        "code": "std::optional<std::uint64_t> FrameLeasePool::try_acquire(std::shared_ptr<const FrameBuffer> frame) {\n    if (!frame || capacity_ == 0) {\n        std::lock_guard<std::mutex> lock(mutex_);\n        ++exhausted_drops_;\n        return std::nullopt;\n    }\n    std::lock_guard<std::mutex> lock(mutex_);\n    if (active_.size() >= capacity_) {\n        ++exhausted_drops_;\n        return std::nullopt;\n    }\n    const std::uint64_t id = next_lease_id_++;\n    active_.emplace(id, std::move(frame));\n    ++acquired_;\n    if (active_.size() > peak_active_) {\n        peak_active_ = active_.size();\n    }\n    return id;\n}\n\nbool FrameLeasePool::release(std::uint64_t lease_id) {\n    std::shared_ptr<const FrameBuffer> dropped;\n    {\n        std::lock_guard<std::mutex> lock(mutex_);\n        const auto it = active_.find(lease_id);\n        if (it == active_.end()) {\n            ++invalid_releases_;\n            return false;\n        }\n        dropped = std::move(it->second);\n        active_.erase(it);\n        ++released_;\n    }\n    dropped.reset();\n    return true;\n}"
      },
      {
        "file": "src/gateway/event_engine.cpp",
        "lines": "124-148",
        "keySymbols": "EventEngine::update(), Intrusion, Loitering, can_fire()",
        "code": "            if (rule.type == EventRuleType::Intrusion) {\n                const bool inside = point_in_polygon(pt, rule.polygon);\n                if (inside && !state.in_zone && can_fire(rule, state, timestamp_us)) {\n                    state.has_fired = true;\n                    state.last_fire_ts_us = timestamp_us;\n                    emitted.push_back(make_event(rule, track, frame_id, timestamp_us, 0, 0.0));\n                }\n                state.in_zone = inside;\n            } else if (rule.type == EventRuleType::Loitering) {\n                const bool inside = point_in_polygon(pt, rule.polygon);\n                if (inside) {\n                    if (!state.in_zone) {\n                        state.in_zone = true;\n                        state.enter_ts_us = timestamp_us;\n                    }\n                    const double dwell = static_cast<double>(timestamp_us - state.enter_ts_us) / 1e6;\n                    if (dwell >= rule.dwell_s && can_fire(rule, state, timestamp_us)) {\n                        state.has_fired = true;\n                        state.last_fire_ts_us = timestamp_us;\n                        emitted.push_back(make_event(rule, track, frame_id, timestamp_us, 0, dwell));\n                    }\n                } else {\n                    state.in_zone = false;\n                    state.enter_ts_us = 0;\n                }"
      }
    ],
    "alternatives": [
      {
        "option": "单进程线程池跑 CLIP/LLM",
        "pros": "无需 IPC 协议",
        "cons": "OOM/崩溃连带主路，共享内存和调度互相污染",
        "whyNot": "M12 用 fork 子进程物理隔离"
      },
      {
        "option": "等 VLM/CLIP 推理完再释放 dma_fd",
        "pros": "实现简单",
        "cons": "秒级推理锁死 MPP 12 槽解码池",
        "whyNot": "必须先 RGA 裁 ROI 后立即 ACK"
      },
      {
        "option": "引入 libmosquitto / 外部 MQTT SDK",
        "pros": "功能全（含 QoS 1/2）",
        "cons": "增加交叉编译依赖与回调锁复杂度",
        "whyNot": "边缘告警用纯 POSIX MQTT 3.1.1 QoS 0 + DropOldest(256)"
      },
      {
        "option": "默认开启 Qwen2.5-0.5B 描述",
        "pros": "输出自然语言",
        "cons": "3,988.82 ms 慢 40.4× 且抽样有幻觉",
        "whyNot": "默认 llm_enabled=false，保留 YAML 可选开关"
      }
    ],
    "metricKeys": [
      "m12_pipe_e2e",
      "m12_vlm_optional",
      "m12_rga_crop",
      "m12_distractor_524",
      "soak_12h_mqtt"
    ],
    "pitfalls": [
      "EventEngine 仅按 (track_id, rule_idx) 去抖：验收视频中 4 个 intrusion 误报均源自边界框抖动或短时 ID 切换，需在规则层补跨 ID 空间冷却。",
      "MqttClient 为 QoS 0 + clean session，service() 发现任何意外入站字节即断开重连；不适用于要求严格不丢的金融级消息。",
      "RGA3 裁剪 ROI 对坐标偶对齐与最小 16px 有约束，30m 长测 474/494 命中（95.95%），余 20 次触发 CPU 兜底。",
      "M12 评测视频由 COCO 静态图合成（-bf 0），524 项干扰检索 Top-1 仅 8.33%、Top-5 为 50.00%，不可当作真实监控精度宣称。",
      "clip_bpe_tokenizer 依赖正确的 vocab.json / merges.txt，错配会导致文本向量与图像向量完全不对齐。"
    ],
    "selfTests": [
      {
        "q": "FrameLeasePool::release() 为什么把 dropped = std::move(it->second) 移到锁外再 reset()？",
        "a": "FrameBuffer 析构会触发 release_cb 归还底层 MPP/V4L2 缓冲并可能涉及其他锁，移出 mutex 作用域后 reset() 可缩短临界区并防止锁序死锁。"
      },
      {
        "q": "子进程为什么必须在 RGA 裁剪 ROI 完成后立刻发 LeaseReleaseAck，而不是等 CLIP/LLM 算完？",
        "a": "主路 MPP 解码池仅 12 槽；如果等 CLIP（~99 ms）甚至 LLM（~4 s）算完才释放，短时突发告警会迅速耗尽租约并背压卡死主路 60 FPS 解码。"
      },
      {
        "q": "ByteTrack 相比 SORT 多了哪一步？为什么能减少遮挡断轨？",
        "a": "在第一阶段高分框关联未命中的 confirmed 轨迹后，新增第二阶段用低分框（low_match_thresh）去捞回遮挡期间置信度短暂下跌的同一目标。"
      },
      {
        "q": "为什么 MQTT 客户端要加非阻塞 connect + MSG_NOSIGNAL？",
        "a": "默认阻塞 connect 在网线拔掉时会卡死线程；MSG_NOSIGNAL 防止对端断连时内核发 SIGPIPE 直接杀死进程，改为返回 EPIPE 交由重连逻辑处理。"
      },
      {
        "q": "为什么 M12 验收有 4 个 intrusion 误报，而 loitering 为 0？",
        "a": "loitering 要求在多边形内持续停留 ≥ dwell_s（2.5 s），天然过滤瞬时抖动；intrusion 只要足点跨进多边形即触发，且去抖仅按 track_id 隔离，ID 切换会重复触发。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 M12 主进程（MPP→NpuPool→ByteTrack→EventEngine→FrameLeasePool）与 fork 多模态子进程（RGA ROI→ACK→CLIP→EventStore）的完整交互图。",
      "checkpoints": [
        "标出先发 LeaseReleaseAck 再跑 CLIP/LLM",
        "标出 ByteTrack 高/低分两阶段关联",
        "标出 llm_enabled 默认 false 原因与 4 个入侵误报根因"
      ]
    },
    "recallChecklist": [
      "能讲清 FrameLeasePool 先 ACK 再推理的原因",
      "能讲清 ByteTrack 高/低分两阶段关联与卡尔曼预测",
      "能讲清 MQTT 3.1.1 QoS 0、keepalive 与 MSG_NOSIGNAL"
    ]
  },
  {
    "id": "t10",
    "code": "T10",
    "title": "工程化：构建、测试与质量门禁",
    "chainId": "c10",
    "oneLiner": "用分层 CMake（19 库/31 目标）、RPATH 运行时隔离、Release/ASan/TSan 三态门禁与规范化长测流程，把嵌入式 C++ 做成可回归、可证明无竞态/无泄漏的工程。",
    "problem": "端侧嵌入式项目常陷入“只在开发板能编过、一改代码就内存泄漏或数据竞争、升级 SDK 就弄坏系统环境、跑长测断 SSH 就丢日志”的困境；同时闭源 libmali.so.1 未做 TSan 插桩，不能简单照搬桌面端 CI。",
    "diagramSvg": "<svg viewBox=\"0 0 680 124\" class=\"v2-mini-svg\" role=\"img\" aria-label=\"工程化构建测试与长测门禁\"><rect x=\"8\" y=\"24\" width=\"124\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"70\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">CMake 分层</text><text x=\"70\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">19库 / 31目标</text><path d=\"M132 58 L158 58\" class=\"v2-arr\"/><rect x=\"160\" y=\"24\" width=\"126\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"223\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">RPATH 隔离</text><text x=\"223\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">v2.3.2 / v1.2.1</text><path d=\"M286 58 L312 58\" class=\"v2-arr\"/><rect x=\"314\" y=\"24\" width=\"144\" height=\"68\" rx=\"8\" class=\"v2-box-hi\"/><text x=\"386\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">三态 Sanitizer</text><text x=\"386\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">Rel19 ASan19 TSan11</text><path d=\"M458 58 L484 58\" class=\"v2-arr\"/><rect x=\"486\" y=\"24\" width=\"186\" height=\"68\" rx=\"8\" class=\"v2-box\"/><text x=\"579\" y=\"52\" text-anchor=\"middle\" class=\"v2-t1\">长测与恢复规范</text><text x=\"579\" y=\"70\" text-anchor=\"middle\" class=\"v2-t2\">setsid · FD · devfreq</text></svg>",
    "mechanism": "1) CMake 分层（CMakeLists.txt）：ev_build_options 统一 -Wall -Wextra（板端叠加 -Werror）和 C++17，将纯逻辑库（ev_common/postprocess/kernels/npu_pool/tracking/mqtt/dmabuf_ipc/probe_lib/gateway_core）与硬件私有层（ev_capture/preprocess/inference/encoder/decoder/rkllm）解耦，使 x86_64 CI（.github/workflows/ci.yml）能脱离硬件跑核心测试；2) 运行时隔离：通过 EV_RKNN_ROOT 与 EV_RKLLM_ROOT 写入 BUILD_RPATH/INSTALL_RPATH，不动系统 /lib/librknnrt.so（v1.5.0 SHA-256 测前测后校验一致）；3) 19 个单测文件分层覆盖：common、stream_tuning、queue、postprocess、neon_postprocess、mask_kernels（含 fd 复用回归）、vector_index、reorder、npu_pool、h264、osd、tracker、gateway、mqtt、dmabuf_ipc、probe_ring（4×50k 回绕）、event_engine、frame_lease_pool、event_dispatcher；4) 三态门禁：Release (-Werror) 19/19，ASan/LSan (detect_leaks=1) 19/19，TSan 11/11（CMake 显式禁止 ASan/TSan 同目录同开；运行配 tsan_mali.supp 屏蔽闭源 libmali.so.1 退出线程泄漏）；5) 线程调度与堆封装：src/common/thread_scheduling.cpp 封装绑大核 A76 与 SCHED_FIFO 降级；6) 长测纪律：setsid 脱离终端、RSS 平台期核验、退出前后 /proc/self/fd 快照、SOAK_SIGINT_EXIT=0、devfreq 测前保存测后逐字节恢复。",
    "codeExcerpt": {
      "file": "CMakeLists.txt",
      "lines": "25-38",
      "keySymbols": "EV_ENABLE_ASAN, EV_ENABLE_TSAN, -fsanitize=, ev_build_options",
      "code": "if(EV_ENABLE_ASAN AND EV_ENABLE_TSAN)\n    message(FATAL_ERROR \"Build AddressSanitizer and ThreadSanitizer in separate directories\")\nendif()\nif(EV_ENABLE_ASAN OR EV_ENABLE_TSAN)\n    if(MSVC OR NOT CMAKE_CXX_COMPILER_ID MATCHES \"^(GNU|Clang|AppleClang)$\")\n        message(FATAL_ERROR \"Sanitizer builds require GCC or Clang with GNU-style options\")\n    endif()\n    set(ev_sanitizer address)\n    if(EV_ENABLE_TSAN)\n        set(ev_sanitizer thread)\n    endif()\n    target_compile_options(ev_build_options INTERFACE \"-fsanitize=${ev_sanitizer}\" -fno-omit-frame-pointer)\n    target_link_options(ev_build_options INTERFACE \"-fsanitize=${ev_sanitizer}\")\nendif()"
    },
    "codeExcerpts": [
      {
        "file": "CMakeLists.txt",
        "lines": "25-38",
        "keySymbols": "EV_ENABLE_ASAN, EV_ENABLE_TSAN, -fsanitize=, ev_build_options",
        "code": "if(EV_ENABLE_ASAN AND EV_ENABLE_TSAN)\n    message(FATAL_ERROR \"Build AddressSanitizer and ThreadSanitizer in separate directories\")\nendif()\nif(EV_ENABLE_ASAN OR EV_ENABLE_TSAN)\n    if(MSVC OR NOT CMAKE_CXX_COMPILER_ID MATCHES \"^(GNU|Clang|AppleClang)$\")\n        message(FATAL_ERROR \"Sanitizer builds require GCC or Clang with GNU-style options\")\n    endif()\n    set(ev_sanitizer address)\n    if(EV_ENABLE_TSAN)\n        set(ev_sanitizer thread)\n    endif()\n    target_compile_options(ev_build_options INTERFACE \"-fsanitize=${ev_sanitizer}\" -fno-omit-frame-pointer)\n    target_link_options(ev_build_options INTERFACE \"-fsanitize=${ev_sanitizer}\")\nendif()"
      },
      {
        "file": "tests/test_mask_kernels.cpp",
        "lines": "459-488",
        "keySymbols": "fd-reuse regression, (st_dev, st_ino), release_dmabuf()",
        "code": "            // Close output DMA-BUF A and allocate B immediately (same size, same fd number!).\n            ::close(ofd_a);\n            const int ofd_b = alloc_heap(out_bytes);\n            expect(ofd_b >= 0, \"alloc out dma-buf B failed\");\n            expect(ofd_b == ofd_a, \"expected DMA-BUF fd reuse (ofd_b == ofd_a)\");\n\n            fill_f32(ofd_b, out_bytes, -99.0f);\n            fill_f32(pfd_a, proto_bytes, 2.0f);\n            ev::MaskTimings mt2{};\n            expect(cl_gemm.run_full_dmabuf(coeffs.data(), kN, pd, ofd_b, out_bytes, &mt2),\n                   \"second run_full_dmabuf failed\");\n            auto cs2 = cl_gemm.dmabuf_cache_stats();\n            expect(cs2.misses == 3 && cs2.hits == 1,\n                   \"reused DMA-BUF fd B must MISS cache (not reuse A's cl_mem)\");\n\n            // Verify GPU actually wrote sigmoid(2.0) into B.\n            void* out_ptr = ::mmap(nullptr, out_bytes, PROT_READ, MAP_SHARED, ofd_b, 0);\n            expect(out_ptr != MAP_FAILED, \"mmap out_b failed\");\n            const float expected = 1.0f / (1.0f + std::exp(-2.0f));\n            const float got0 = static_cast<const float*>(out_ptr)[0];\n            ::munmap(out_ptr, out_bytes);\n            expect(std::abs(got0 - expected) < 0.02f, \"output DMA-BUF B value mismatch\");\n\n            cl_gemm.release_dmabuf(ofd_b);\n            cl_gemm.release_dmabuf(pfd_a);\n            auto cs3 = cl_gemm.dmabuf_cache_stats();\n            // Only the already-closed ofd_a entry remains (awaiting LRU eviction), proving\n            // ofd_a and ofd_b had distinct (st_dev, st_ino) keys despite sharing the same fd int.\n            expect(cs3.entries == 1, \"expected only closed ofd_a entry to remain after releasing ofd_b and pfd_a\");\n            cl_gemm.clear_dmabuf_cache();"
      }
    ],
    "alternatives": [
      {
        "option": "直接覆盖系统 /lib/librknnrt.so",
        "pros": "省去 RPATH 配置",
        "cons": "污染板端系统环境、无法回溯 v1.5.0 基线",
        "whyNot": "用 EV_RKNN_ROOT/EV_RKLLM_ROOT + RPATH 隔离"
      },
      {
        "option": "只在 Release 下跑手动冒烟",
        "pros": "构建快",
        "cons": "抓不到回绕 data race 与偶发越界/泄漏",
        "whyNot": "必须过 Rel/ASan 19/19 + TSan 11/11"
      },
      {
        "option": "桌面端 Valgrind 替代 ASan/TSan",
        "pros": "无需重编",
        "cons": "板端慢 10–30× 且易与硬件驱动/mmap 冲突",
        "whyNot": "编译器插桩 ASan/TSan 开销低、定位准"
      },
      {
        "option": "同一目录混合开关 ASan + TSan",
        "pros": "看似省目录",
        "cons": "运行时互斥且链接报错",
        "whyNot": "CMakeLists L25 显式 FATAL_ERROR 隔离"
      }
    ],
    "metricKeys": [
      "m12_ctest",
      "m12_soak_30m",
      "soak_12h_rss",
      "m10_probe_cpu"
    ],
    "pitfalls": [
      "CMake 3.18.4 下从源码目录误跑 ctest --test-dir 曾出现 No tests were found 仍退出 0，须先 ctest -N 核对实际执行数。",
      "TSan 运行闭源 libmali.so.1 会报退出线程泄漏，必须配合 tsan_mali.supp；且 TSan 只跑 11/11 并发核心子集，而非全部 19 个带闭源驱动的目标。",
      "多会话同时操作两块物理板会抢占 /dev/video0、mediamtx 与 devfreq，必须遵守物理硬件单写者约束。",
      "压测锁频后若忘记恢复 devfreq（dmc_ondemand / rknpu_ondemand / polling_interval=50），会污染后续所有基准数字。"
    ],
    "selfTests": [
      {
        "q": "为什么 ASan 和 TSan 必须分目录构建？怎么在 CMake 里防呆？",
        "a": "二者运行时库均会接管内存分配/线程调度且 Shadow 内存布局冲突。CMakeLists.txt:25 显式检查 if(EV_ENABLE_ASAN AND EV_ENABLE_TSAN) message(FATAL_ERROR ...)。"
      },
      {
        "q": "为什么 Release/ASan 是 19/19，而 TSan 只有 11/11？",
        "a": "闭源 Mali GPU/RKNN/MPP 库未做 TSan 插桩，无法在全部硬件路径上直接运行；TSan 聚焦 11 个并发/核心子集目标，并配 tsan_mali.supp 屏蔽闭源 libmali 退出线程泄漏（BENCHMARK_M11_M12.md §3.1）。"
      },
      {
        "q": "怎么保证板端用上新版 librknnrt v2.3.2 又不影响系统 v1.5.0？",
        "a": "隔离部署至 /home/cat/edgeinfer-ws/runtimes/rknn2，通过 EV_RKNN_ROOT 注入 CMake BUILD_RPATH/INSTALL_RPATH，并测前测后校验 /lib/librknnrt.so 的 SHA-256。"
      },
      {
        "q": "test_mask_kernels.cpp 里如何回归测试 OpenCL DMA-BUF fd 复用 bug？",
        "a": "分配 ofd_a 并导入缓存 → close(ofd_a) → 立即分配同大小 ofd_b（断言 ofd_b == ofd_a 拿到同一 fd 号）→ 断言再次调用必须 miss cache（misses 2→3）且 GPU 写出正确结果，证明缓存键按 (st_dev, st_ino) 区分。"
      },
      {
        "q": "你怎么证明 12 小时长测不是靠运气不崩，而是真正稳态无泄漏？",
        "a": "脱离 SSH 用 setsid 跑 43,200 s，核对 4 项曲线：① 第 5–12h RSS 中位数恒定 126,948 KiB；② FD 恒 179；③ SoC 38.8°C 无降频；④ 89,955 条 MQTT 100% 校验且退出码为 0。"
      }
    ],
    "whiteboard": {
      "prompt": "画出 19 个 CMake 库分层依赖图、Release/ASan/TSan 三态构建隔离目录，以及 12h/30m 长测验收闭环。",
      "checkpoints": [
        "标出 EV_RKNN_ROOT/EV_RKLLM_ROOT RPATH 隔离",
        "说明为何 TSan 是 11/11 与 tsan_mali.supp",
        "列出 setsid、RSS 平台期、FD 快照、devfreq 恢复"
      ]
    },
    "recallChecklist": [
      "能说出 19 库/31 目标/19 测试分层与 RPATH 隔离",
      "能解释 ASan/LSan 与 TSan 互斥及 tsan_mali.supp 作用",
      "能讲清长测 setsid、SIGINT 退出码与 devfreq 恢复"
    ]
  }
];
  global.EV_MILESTONES_V2 = [
  {
    "id": "m0",
    "code": "M0",
    "line": "dual",
    "title": "环境验证与工程骨架",
    "status": "已验收",
    "goal": "验证 1N 接 IMX415 出图与双板千兆直连，搭建 C++17 Modern CMake 骨架。",
    "problems": [
      "跨板链路与摄像头拓扑未核验",
      "缺少统一日志、计时与零拷贝帧契约"
    ],
    "topicLinks": [
      {
        "id": "t1",
        "label": "T1 V4L2"
      }
    ],
    "metricKeys": [],
    "debugStories": [
      "完成 media-ctl / v4l2-ctl 链路探测与双板 eth0 连通校验，固化 FrameBuffer 抽象。"
    ],
    "limitations": "仅验证环境连通与骨架，尚未实现流采集与推理。"
  },
  {
    "id": "m1",
    "code": "M1",
    "line": "dual",
    "title": "V4L2 采集与有界并发队列",
    "status": "已验收",
    "goal": "脱离 OpenCV 实现纯 C++17 V4L2 DMA-BUF 采集与锁外析构 BoundedQueue。",
    "problems": [
      "rkisp 强制 MPLANE 能力",
      "队列满丢旧帧时易持锁触发外部回调死锁",
      "信号处理器无法安全停机"
    ],
    "topicLinks": [
      {
        "id": "t1",
        "label": "T1 V4L2/DMA-BUF"
      },
      {
        "id": "t6",
        "label": "T6 并发/停机"
      }
    ],
    "metricKeys": [],
    "debugStories": [
      "设计 HeldFrame (Aliasing shared_ptr + weak_ptr) 与 list::splice 锁外析构，通过 ASan/LSan/TSan。"
    ],
    "limitations": "单机采集验证，未接 NPU 与编码。"
  },
  {
    "id": "m2",
    "code": "M2",
    "line": "dual",
    "title": "RGA 零拷贝 + RKNN INT8 + NEON",
    "status": "已验收",
    "goal": "打通单核 YOLOv8n INT8 推理，压低预处理和后处理 CPU 消耗。",
    "problems": [
      "OpenCV 预处理占满单核 99.94% (11.886 ms)",
      "NCHW 标量后处理 Cache Miss 高达 9.49 ms"
    ],
    "topicLinks": [
      {
        "id": "t2",
        "label": "T2 零拷贝"
      },
      {
        "id": "t4",
        "label": "T4 量化"
      },
      {
        "id": "t5",
        "label": "T5 NEON"
      }
    ],
    "metricKeys": [
      "m2_rga_ms",
      "m2_neon_post"
    ],
    "debugStories": [
      "切换 RGA 硬件直写 DMA-BUF（1.990 ms），perf 定位后处理热点并用 NEON 向量化压至 2.100 ms。"
    ],
    "limitations": "单核 30.261 FPS 吞吐有限，尚未并发多核与视频编解码。"
  },
  {
    "id": "m3",
    "code": "M3",
    "line": "dual",
    "title": "3 核 NPU 池、MPP 推流与 H1 排障",
    "status": "已验收",
    "goal": "完成 3 核 NPU 异步池保序、1N MPP 硬编推流与 4 号机硬解端到端 31.5m 长测。",
    "problems": [
      "H1 Cacheable GEM 输入脏缓存行偶发异常",
      "1N libx264 软编吃满 144.2% CPU",
      "MPP 1.5.0 销毁挂死"
    ],
    "topicLinks": [
      {
        "id": "t2",
        "label": "T2 Cache/H1"
      },
      {
        "id": "t3",
        "label": "T3 NPU 多核"
      },
      {
        "id": "t7",
        "label": "T7 MPP/RTSP"
      }
    ],
    "metricKeys": [
      "m3_3core_fps",
      "m3_mpp_bitrate",
      "m3_soak_31m"
    ],
    "debugStories": [
      "[推断] 3.917× 超线性现象未做锁频归因（并列假设 A 流水线重叠 / B DVFS 升频，见 T3）；H1 经 2×2 正交实验定位 Cacheable GEM 并切 uncached-dma32 根治。"
    ],
    "limitations": "单路视频端到端 15 FPS，未接入多路跟踪与告警上报。"
  },
  {
    "id": "m4",
    "code": "M4",
    "line": "dual",
    "title": "多路边缘分析网关与 MQTT",
    "status": "已验收",
    "goal": "实现 4 路并发硬解、共享 3 核池、逐路 ByteTrack 与零依赖 POSIX MQTT 3.1.1。",
    "problems": [
      "单路断流或 Broker 掉线可能拖垮全局",
      "多路共享 NPU 需背压准入"
    ],
    "topicLinks": [
      {
        "id": "t7",
        "label": "T7 流媒体/MQTT"
      },
      {
        "id": "t6",
        "label": "T6 故障隔离"
      }
    ],
    "metricKeys": [
      "m4_soak_21m"
    ],
    "debugStories": [
      "21 分钟 4 路并发 75,623 帧（59.9547 FPS），3,997 条 MQTT 100% 校验，单路断流不影响其余 3 路。"
    ],
    "limitations": "采用 1 真 + 3 回放模拟流；尚未做 A76 绑核与 12h 压测。"
  },
  {
    "id": "m5",
    "code": "M5",
    "line": "dual",
    "title": "系统调优、IMX415 驱动与 12h 压测",
    "status": "已验收",
    "goal": "通过 perf 与绑核/FIFO 压低尾延迟，实机纠偏 IMX415 DTS，完成 12h 跨夜拷机。",
    "problems": [
      "线程跨大小核漂移拉高 P99",
      "1N IMX415 2-lane→rkisp DTS 配置偏差",
      "需证明 12h 零泄漏"
    ],
    "topicLinks": [
      {
        "id": "t5",
        "label": "T5 perf/FIFO"
      },
      {
        "id": "t1",
        "label": "T1 IMX415"
      },
      {
        "id": "t6",
        "label": "T6 12h 稳态"
      }
    ],
    "metricKeys": [
      "m5_p99_config_c",
      "soak_12h_fps",
      "soak_12h_rss",
      "soak_12h_mqtt"
    ],
    "debugStories": [
      "perf 定位 35.37% h264_nal_types；Config C（--pin-a76 --rt-prio 20）将 P99 从 170.5 压至 161.5 ms；12h RSS 第 5–12h 恒定 126,948 KiB。"
    ],
    "limitations": "12h 长测仍为 1 路真机 + 3 路模拟流；1N 结温样本偏高（中位 74.4°C）。"
  },
  {
    "id": "m6",
    "code": "M6",
    "line": "dual",
    "title": "INT8 量化精度回收与带宽画像",
    "status": "已验收",
    "goal": "建立零泄漏 COCO 500 评估工具 ev_eval，扫描 16 组量化配置与 DMC/NPU 频点。",
    "problems": [
      "缺少权威板端 mAP 评估",
      "混合精度直觉能否无痛提点未验证"
    ],
    "topicLinks": [
      {
        "id": "t4",
        "label": "T4 量化/帕累托"
      }
    ],
    "metricKeys": [
      "m6_int8_map"
    ],
    "debugStories": [
      "cv::setNumThreads(0) 修复 TBB arena 泄漏；证实混合精度 output_ms 暴涨陷阱，保留 M2 INT8（37.498%, 9.20×）。"
    ],
    "limitations": "使用旧版 rknn-toolkit2/librknnrt v1.5.0；单板 v2.3.2 深化自 M7 开始。"
  },
  {
    "id": "m7",
    "code": "M7",
    "line": "single",
    "title": "原生 NC1HWC2 零拷贝与掩码",
    "status": "已验收（含 M11 校正）",
    "goal": "在隔离 librknnrt v2.3.2 下去掉 outputs_get() 拷贝并实现 YOLOv8n-seg 三后端。",
    "problems": [
      "INT8 score_sum 误放行 8036/8400 引发标量反转慢（16.717 ms）",
      "标量掩码 N=30 达 57.79 ms"
    ],
    "topicLinks": [
      {
        "id": "t2",
        "label": "T2 零拷贝"
      },
      {
        "id": "t4",
        "label": "T4 NC1HWC2"
      },
      {
        "id": "t5",
        "label": "T5 NEON"
      }
    ],
    "metricKeys": [
      "m7_out_sync",
      "m7_3core_fps"
    ],
    "debugStories": [
      "NEON vld1q_s8+vmaxvq_s8 连续块扫将 post_p50 压至 1.415 ms；M11 B2 用 OpenCL DMA-BUF 将 seg N=30 进一步压至 1.361 ms。"
    ],
    "limitations": "M11 复测校正：31 图 parity 仅作一致性校验，精度以 COCO 500 为准（见口径红线）。"
  },
  {
    "id": "m8",
    "code": "M8",
    "line": "single",
    "title": "ONNX 图手术 · ViT · DotProd",
    "status": "已验收（含 M11 校正）",
    "goal": "通过图手术消除无用分支，探索 CLIP 混合量化与 ARMv8.2 vdotq_s32 检索。",
    "problems": [
      "ReduceMax 改写触发 NPU→CPU 回退（跌至 96.310 FPS）",
      "CLIP 纯 INT8 余弦坍缩",
      "FP32 50k 检索慢"
    ],
    "topicLinks": [
      {
        "id": "t4",
        "label": "T4 图手术/CLIP"
      },
      {
        "id": "t5",
        "label": "T5 DotProd"
      }
    ],
    "metricKeys": [
      "m8_6out_fps",
      "m8_vec_50k",
      "m11_coco500_map"
    ],
    "debugStories": [
      "裁剪 3 个预筛分支做 6-out 纯 NPU 达 158.227 FPS；M11 校正：CLIP 扩至 COCO 1k 后 hyb_norm 较 i8 仅 +0.6~0.7 pp（CI 重叠），见口径红线。"
    ],
    "limitations": "原 15 query CLIP 结果属小样本噪声，已由 M11 A2 校正。"
  },
  {
    "id": "m9",
    "code": "M9",
    "line": "single",
    "title": "SCM_RIGHTS IPC 与 RKLLM 扫频",
    "status": "已验收（含 M11 校正）",
    "goal": "打通跨进程 AF_UNIX SCM_RIGHTS dma-buf 共享并测绘隔离 librkllmrt v1.2.1。",
    "problems": [
      "跨进程 1080P 传输需零拷贝 fd 传递",
      "缺少 W8A8 vs G128 与 DMC×NPU 响应数据"
    ],
    "topicLinks": [
      {
        "id": "t6",
        "label": "T6 IPC"
      },
      {
        "id": "t8",
        "label": "T8 Roofline"
      }
    ],
    "metricKeys": [
      "m11_ipc_hw",
      "m11_ipc_cpu_y",
      "m11_llm_dmc"
    ],
    "debugStories": [
      "G128 Prefill 折损 45–52%。M11 复测校正：作废对比 tmpfs_jpeg 的旧倍数，统一 shm_memcpy 双口径；并用 100 Hz DMC 校正 LLM 实测 15.840 GB/s（见口径红线）。"
    ],
    "limitations": "初版 IPC 基线与文件大小估算带宽均已在 M11 修正。"
  },
  {
    "id": "m10",
    "code": "M10",
    "line": "single",
    "title": "无锁 FlightRecorder 与 QoS 原型",
    "status": "已验收（含 M11 校正）",
    "goal": "构建 POSIX Shm 无锁飞行记录仪、低开销 ev_probe 与异构共部署 QoS 框架。",
    "problems": [
      "初版环形缓冲在 TSan 4×50k 回绕下有 data race",
      "/proc/stat 220.1 µs 使 50 Hz 探针超 1%"
    ],
    "topicLinks": [
      {
        "id": "t6",
        "label": "T6 无锁/TSan"
      },
      {
        "id": "t8",
        "label": "T8 QoS/方法论"
      }
    ],
    "metricKeys": [
      "m10_probe_cpu",
      "m11_qos_policy_b"
    ],
    "debugStories": [
      "CAS+6×atomic 修复 TSan 竞态；分频把探针降至 0.7332% CPU。M11 复测校正：5× 重复 + Holm 表明显著有效的是核分区 policy_b（89.5%→29.5%），token 限流无显著改善（见口径红线）。"
    ],
    "limitations": "单次 60 s 实验结论已被 M11 A3 修正；Perfetto 合并存在 40k/94k 截断。"
  },
  {
    "id": "m11",
    "code": "M11",
    "line": "single",
    "title": "科学复测：为什么我推翻了自己的 3 个结论",
    "status": "已验收（方法论核心）",
    "goal": "用大样本、重复实验、Holm 校正、100 Hz 硬件计数器和全量 ftrace 全面复核 M7–M10，并完成 Part B 收尾整改。",
    "problems": [
      "单次实验与小样本容易制造假阳性结论",
      "OpenCL DMA-BUF 裸 fd 键存在复用串缓存风险",
      "需要区分 DRAM 瓶颈与 NPU 侧访存通路瓶颈"
    ],
    "topicLinks": [
      {
        "id": "t8",
        "label": "T8 性能方法论"
      },
      {
        "id": "t2",
        "label": "T2 OpenCL LRU"
      },
      {
        "id": "t5",
        "label": "T5 4×A76 DMC"
      }
    ],
    "metricKeys": [
      "m11_coco500_map",
      "m11_clip_1k_hybnorm",
      "m11_qos_policy_b",
      "m11_ipc_hw",
      "m11_llm_dmc",
      "m11_b2_opencl",
      "m11_b3_vector_200k",
      "m11_b4_ftrace"
    ],
    "debugStories": [
      "推翻 1（QoS）：5× 重复 + Holm 发现真正显著的是核分区（p_holm=3.5e-5），token 限流 p_holm=1.0。",
      "推翻 2（IPC）：补 shm_memcpy 双口径 + uncached 三级证据，区分 HW 所有权与 CPU 全 Y 读。",
      "推翻 3（LLM 带宽）：100 Hz DMC 实测 LLM 15.84 GB/s vs 同频 4×A76 24.99 GB/s，定位瓶颈在 NPU 侧通路；全量 94,402 行 ftrace 纠偏超时归因。"
    ],
    "limitations": "A6 无硬件功率传感器（SKIPPED）；B1 无 x86_64 Linux 导出 1-core .rkllm（BLOCKED，已备导出脚本与代码钩子）。"
  },
  {
    "id": "m12",
    "code": "M12",
    "line": "single",
    "title": "事件驱动多模态网关与 30m 长测",
    "status": "已验收",
    "goal": "把 M7–M11 模块集成成单命令 YAML 启动的产品级常驻网关，补齐 9 段延迟、FD 审计、干扰检索、LLM 审计与 30m 长测。",
    "problems": [
      "uncached NV12 上 CPU 裁剪缩略图慢",
      "退出快照多出 4 个 FD 需逐一定性",
      "0.5B LLM 是否真有信息增量及小库检索是否高估"
    ],
    "topicLinks": [
      {
        "id": "t9",
        "label": "T9 产品化网关"
      },
      {
        "id": "t10",
        "label": "T10 工程化门禁"
      },
      {
        "id": "t2",
        "label": "T2 RGA ROI 裁剪"
      },
      {
        "id": "t8",
        "label": "T8 延迟分解"
      }
    ],
    "metricKeys": [
      "m12_pipe_e2e",
      "m12_infer_e2e",
      "m12_vlm_optional",
      "m12_rga_crop",
      "m12_distractor_524",
      "m12_soak_30m",
      "m12_ctest"
    ],
    "debugStories": [
      "ss/strace 实证 4 个 FD（syslog/dma_heap/card1/rga）全为进程级单例，业务代码 0 泄漏。",
      "10 条 LLM 抽样 6/10 复述、2/10 幻觉（无增量），设为可选默认关闭（40.4× 提速至 98.75 ms）。",
      "混入 500 张互斥 COCO 干扰图后 Top-5 从 87.5% 降至 50.0%；4 个入侵 FP 逐条归因为 ID 切换与类别误检。"
    ],
    "limitations": "评测视频由 COCO 静态图合成（-bf 0）；524 项干扰检索 Top-1=8.33%；4 个入侵误报源自边界抖动/ID 切换；10 条 LLM 抽样无增量且有幻觉（已默认关闭）；[推断] 30m 长测 parent_rss 91.5→103.4 MiB 怀疑与无界延迟 vector 有关，未做剔除对照实验（验证：改环形缓冲重跑 30m）。"
  }
];
})(typeof window !== 'undefined' ? window : globalThis);
