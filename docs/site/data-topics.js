// EdgeVision-RK v2: 4-Week Learning Path, 8 Core Technical Topics (8-section template), 13 Milestones (6-section template)
(function (global) {
  'use strict';

  const EV_LEARNING_PATH = [
    {
      week: '第 1 周',
      title: '建立系统全景：能白纸画图并讲 5 分钟',
      goal: '打通从摄像头传感器到 RTSP/MQTT 出口的整条帧流与内存所有权心智模型。',
      tasks: [
        { label: '首页：分清双板线（M0–M6）与单板线（M7–M12）', route: '#/home' },
        { label: '系统全景：分层软件架构与 19 个 CMake 库', route: '#/arch' },
        { label: '一帧图像的旅程：走完 15 站并核对每站数据表', route: '#/arch/journey' },
        { label: '并发与生命周期：点遍 6 种故障模拟器', route: '#/arch/concurrency' }
      ],
      check: '不看网站，在白纸上画出双板架构图和帧流，口述每个箭头上数据的格式（NV12/RGB/INT8/H.264）、所在内存（CMA/system/uncached）和持有对象。'
    },
    {
      week: '第 2 周',
      title: '攻克核心主题：T1–T8 全部达到 L2（能复述）',
      goal: '按“技术问题”而非时间线建立完整知识树，每个主题清楚原理、备选方案和代价。',
      tasks: [
        { label: 'T1 视频采集与 V4L2/DMA-BUF', route: '#/topic/t1' },
        { label: 'T2 零拷贝全链路与 Cache 一致性', route: '#/topic/t2' },
        { label: 'T3 NPU 多核调度与保序', route: '#/topic/t3' },
        { label: 'T4 模型部署：量化、图手术、张量排布', route: '#/topic/t4' },
        { label: 'T5 CPU 侧优化：NEON、perf、调度', route: '#/topic/t5' },
        { label: 'T6 并发、IPC 与稳定性', route: '#/topic/t6' },
        { label: 'T7 流媒体与网络', route: '#/topic/t7' },
        { label: 'T8 异构共部署与性能方法论', route: '#/topic/t8' }
      ],
      check: '合上答案，完成每个主题底部的 5 道自测题，每个主题答对 ≥4 题并标为“能复述”。'
    },
    {
      week: '第 3 周',
      title: '深挖证据与手算：关键数字能算、能查、能纠偏',
      goal: '告别死记硬背，真正掌握每个关键数字的物理公式、测试条件和边界。',
      tasks: [
        { label: '阅读 M11 科学复测：为何推翻自己 3 个结论', route: '#/m/m11' },
        { label: '通读口径红线：清空全部已作废旧数字', route: '#/ref/redlines' },
        { label: '独立做完 4 道手算练习并对照实测', route: '#/ref/calc' },
        { label: '按源码导读走读至少 6 个核心 C++ 文件', route: '#/ref/source' }
      ],
      check: '不看资料讲清 6 个核心指标的测试条件（离线/实流、单/双板、重复次数）；4 道手算误差 <5%。'
    },
    {
      week: '第 4 周',
      title: '抗拷问训练：能扛住 5–6 层连环追问',
      goal: '把技术理解转化为清晰、诚实、有深度的面试表达。',
      tasks: [
        { label: '练熟 30s / 2min / 5min 三档项目自述', route: '#/train' },
        { label: '背通 6 个 STAR 难点故事（含 3 追问）', route: '#/train/star' },
        { label: '刷完 8 条追问树 + 刁钻问题专区（填好个人瞬间）', route: '#/train/tough' },
        { label: '用模拟面试模式完成 3 轮随机拷问', route: '#/train/mock' }
      ],
      check: '8 条追问链每条能顺畅顶住 ≥4 层（含最后一层反事实）；随机抽 20 题掌握率 ≥80%。'
    }
  ];

  // ALL 8 Core Technical Topics — EVERY topic follows the 8-section template with VERBATIM src/ excerpts.
  const EV_TOPICS = [
    {
      id: 't1',
      code: 'T1',
      title: '视频采集与 V4L2 / DMA-BUF',
      chainId: 'c1',
      oneLiner: '脱离 OpenCV 虚拟地址采集，直接用 V4L2 MPLANE + EXPBUF 导出零拷贝 NV12 DMA-BUF，并通过 Aliasing shared_ptr 管好驱动缓冲生命周期。',
      problem: 'OpenCV VideoCapture 在 1080P 下默认把帧转为 BGR 并反复在内核/用户态拷贝；而在 rkisp 驱动上若不按 MPLANE 协商、不控制 buffer 归还顺序，轻则采集失败，重则 STREAMOFF 后消费端归还触发悬空崩溃。',
      diagramSvg: `<svg viewBox="0 0 680 120" class="v2-mini-svg" role="img" aria-label="V4L2 DMA-BUF 采集流程"><rect x="10" y="24" width="110" height="64" rx="8" class="v2-box"/><text x="65" y="52" text-anchor="middle" class="v2-t1">IMX415</text><text x="65" y="70" text-anchor="middle" class="v2-t2">CSI-2 2-lane</text><path d="M120 56 L152 56" class="v2-arr"/><rect x="154" y="24" width="118" height="64" rx="8" class="v2-box"/><text x="213" y="52" text-anchor="middle" class="v2-t1">rkisp vb2</text><text x="213" y="70" text-anchor="middle" class="v2-t2">REQBUFS(4)</text><path d="M272 56 L304 56" class="v2-arr"/><rect x="306" y="24" width="136" height="64" rx="8" class="v2-box-hi"/><text x="374" y="52" text-anchor="middle" class="v2-t1">VIDIOC_EXPBUF</text><text x="374" y="70" text-anchor="middle" class="v2-t2">1-plane NV12 fd</text><path d="M442 56 L474 56" class="v2-arr"/><rect x="476" y="24" width="194" height="64" rx="8" class="v2-box"/><text x="573" y="52" text-anchor="middle" class="v2-t1">HeldFrame (Aliasing)</text><text x="573" y="70" text-anchor="middle" class="v2-t2">析构先 QBUF 再释 pool</text></svg>`,
      mechanism: '瑞芯微 rkisp 声明 V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE，但协商 NV12 时实际 num_planes=1（Y 与 UV 连续）。打开设备带 O_NONBLOCK|O_CLOEXEC，用 poll(video_fd, wake_fd) 阻塞等帧；stop() 写 eventfd 瞬时唤醒避免死等。每块出队帧由 HeldFrame 持有强引用 pool + weak_ptr 回调，对外仅暴露 FrameBuffer 指针。',
      codeExcerpt: {
        file: 'src/capture/v4l2_camera.cpp',
        lines: '427-459',
        keySymbols: 'HeldFrame, weak_ptr<BufferPool>, std::shared_ptr<FrameBuffer>(held, &frame)',
        code: `struct HeldFrame {
    std::shared_ptr<BufferPool> pool; // [1] 先声明→后析构，保证回调执行时 pool 仍存活
    FrameBuffer frame;                // [2] 后声明→先析构，先触发 release_cb
};
auto held = std::make_shared<HeldFrame>();
held->pool = pool;
auto& frame = held->frame;
frame.dma_fd = offset == 0 ? mapped.dma_fd : -1; // [3] 仅当 offset==0 时暴露 DMA-BUF fd
frame.virt_addr = static_cast<unsigned char*>(mapped.address) + offset;
frame.size = bytes_used - offset;
frame.release_cb = [weak_pool = std::weak_ptr<BufferPool>(pool), index]() noexcept {
    if (const auto owner = weak_pool.lock()) {   // [4] 弱引用防循环引用，锁池后归还
        std::lock_guard<std::mutex> lock(owner->mutex);
        owner->return_buffer_locked(index);      // [5] streaming=true 才执行 QBUF
    }
};
return std::shared_ptr<FrameBuffer>(held, &frame); // [6] Aliasing 构造：外部只见 FrameBuffer`
      },
      alternatives: [
        { option: 'OpenCV VideoCapture', pros: 'API 简单、3 行出图', cons: '默认 CPU 转 BGR + 多次拷贝，无法导出 dma_fd', whyNot: '违背全链路零拷贝目标' },
        { option: 'V4L2 USERPTR / read()', pros: '应用可自管缓冲', cons: '触发额外拷贝或难以被 RGA/MPP 直接共享', whyNot: '不如 MMAP + EXPBUF 通用且高效' },
        { option: '单平面 CAPTURE', pros: '结构体简单', cons: 'rkisp 仅支持 MPLANE，协商直接失败', whyNot: '实机驱动能力不支持' }
      ],
      metricKeys: ['soak_12h_fps', 'm3_mpp_bitrate'],
      pitfalls: [
        '1080P NV12 虽用 MPLANE，但实测 num_planes=1（连续平面），不能盲目按多平面 NM12 写。',
        '1N 的 IMX415 在 12h 长测中为 1 路真机 + 3 路回放模拟流，不能表述为 4 路真摄像头。',
        'REQBUFS(4) 时 BoundedQueue 容量需 ≤ buffer_count−2（2 块），防止驱动池被拿空断流。'
      ],
      selfTests: [
        { q: '为什么 HeldFrame 里 pool 必须声明在 frame 之前？', a: 'C++ 类成员按声明逆序析构，确保 frame 的 release_cb 先执行 QBUF 归还内核缓冲，再释放 pool 的 fd 与 mmap。' },
        { q: '为什么 release_cb 里捕获 weak_ptr 而不是直接捕获 shared_ptr？', a: '避免帧或对象意外滞留时与 pool 形成强引用环或延长池寿命；结合 HeldFrame 先强持 pool、stop 时检查 streaming 状态，既防悬空又防循环引用。' },
        { q: 'V4L2 open() 为什么要加 O_NONBLOCK 和 O_CLOEXEC？', a: 'O_NONBLOCK 保证 DQBUF 无帧时立刻返回 EAGAIN 不卡死停机流程；O_CLOEXEC 防止 fork/exec 子进程意外继承摄像头句柄。' },
        { q: 'data_offset 不为 0 时为什么把 dma_fd 设为 -1？', a: 'dma_fd 指向整块缓冲起始位置，若存在非零 offset 而下游直接用 fd 导入，会导致读取起点偏移花屏，因此仅暴露 virt_addr 并告警。' },
        { q: 'stop() 如何瞬时唤醒阻塞在 poll() 上的采集线程？', a: '使用 eventfd 与 video_fd 共同加入 poll()；stop_locked() 置 streaming=false 并 eventfd_write(wake_fd, 1) 毫秒级唤醒退出。' }
      ]
    },
    {
      id: 't2',
      code: 'T2',
      title: '零拷贝全链路与 Cache 一致性',
      chainId: 'c2',
      oneLiner: '让 RGA3、NPU、MPP、Mali GPU 直接通过 dma_fd 读写同一块物理页，用显式 sync 与 (st_dev, st_ino) 缓存守住正确性。',
      problem: '1080P NV12→640×640 RGB 若走 OpenCV CPU 耗时 11.886 ms（CPU 占满 99.941%）；M12 中若用 CPU 读 MPP 输出的 system-uncached 缓冲裁剪 ROI，带宽仅 1.355 GB/s；若在 Cacheable 缓冲上漏掉 sync，则会因脏缓存行导致检出框异常或花屏。',
      diagramSvg: `<svg viewBox="0 0 680 124" class="v2-mini-svg" role="img" aria-label="DMA-BUF 零拷贝与 Cache 一致性"><rect x="10" y="20" width="126" height="72" rx="8" class="v2-box"/><text x="73" y="48" text-anchor="middle" class="v2-t1">MPP NV12</text><text x="73" y="66" text-anchor="middle" class="v2-t2">system-uncached</text><text x="73" y="82" text-anchor="middle" class="v2-t2">CPU读 1.355 GB/s</text><path d="M136 56 L176 56" class="v2-arr"/><rect x="178" y="20" width="150" height="72" rx="8" class="v2-box-hi"/><text x="253" y="48" text-anchor="middle" class="v2-t1">RGA3 硬件直读</text><text x="253" y="66" text-anchor="middle" class="v2-t2">letterbox / ROI 裁剪</text><text x="253" y="82" text-anchor="middle" class="v2-t2">1.89–1.99 ms</text><path d="M328 56 L368 56" class="v2-arr"/><rect x="370" y="20" width="138" height="72" rx="8" class="v2-box"/><text x="439" y="48" text-anchor="middle" class="v2-t1">RKNN / NPU</text><text x="439" y="66" text-anchor="middle" class="v2-t2">rknn_mem_sync</text><text x="439" y="82" text-anchor="middle" class="v2-t2">out 0.249 ms</text><path d="M508 56 L544 56" class="v2-arr"/><rect x="546" y="20" width="124" height="72" rx="8" class="v2-box"/><text x="608" y="48" text-anchor="middle" class="v2-t1">Mali OpenCL</text><text x="608" y="66" text-anchor="middle" class="v2-t2">(st_dev, st_ino)</text><text x="608" y="82" text-anchor="middle" class="v2-t2">N=30 1.361 ms</text></svg>`,
      mechanism: 'RK3588 的 DMA 硬件（RGA/VPU/NPU/GPU）不与 CPU L1/L2 Cache 自动保持一致性（非 IO-coherent）。三条路径策略不同：① 输入给 RGA/NPU 切到 system-uncached-dma32，免除 CPU flush 开销与 H1 脏行问题；② NPU 输出零拷贝读之前调用 rknn_mem_sync(FROM_DEVICE)；③ Mali OpenCL 通过 cl_arm_import_memory_dma_buf 直接导入 fd，并用 fstat 得到的 (st_dev, st_ino) 作 LRU 缓存键防止 fd 号复用串缓冲。',
      codeExcerpt: {
        file: 'src/kernels/opencl_mask_gemm.cpp & src/preprocess/rga_processor.cpp',
        lines: '294-301 / 216-229',
        keySymbols: 'fstat_dmabuf_id(), wrapbuffer_fd_t(), improcess()',
        code: `// opencl_mask_gemm.cpp:294 — 用 inode 唯一标识 DMA-BUF，杜绝裸 fd 复用串缓存
bool fstat_dmabuf_id(int fd, DmabufFileId& out) noexcept {
    if (fd < 0) return false;
    struct stat st{};
    if (::fstat(fd, &st) != 0) return false;
    out.dev = static_cast<std::uint64_t>(st.st_dev);
    out.ino = static_cast<std::uint64_t>(st.st_ino);
    return true;
}
// rga_processor.cpp:216 — 硬件直接按 fd 裁剪 NV12，规避 uncached CPU 整帧读
const auto input = wrapbuffer_fd_t(src.dma_fd, src.width, src.height,
                                   src.hor_stride, src.ver_stride, RK_FORMAT_YCbCr_420_SP);
const auto output = wrapbuffer_virtualaddr_t(dst_rgb, dst_w, dst_h, dst_w, dst_h, RK_FORMAT_RGB_888);
const im_rect src_rect{x0, y0, cw, ch}, dst_rect{0, 0, dst_w, dst_h};
im_opt_t options{}; options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;
return improcess(input, output, {}, src_rect, dst_rect, {}, -1, nullptr, &options, IM_SYNC) == IM_STATUS_SUCCESS;`
      },
      alternatives: [
        { option: 'OpenCV CPU 色彩转换与缩放', pros: '零驱动依赖、任意尺寸', cons: '11.886 ms、占满单核 99.94%', whyNot: 'CPU 成为 NPU 前置木桶' },
        { option: 'GEM Cacheable 缓冲（M3 早期）', pros: 'CPU 随机读快', cons: 'ARM Cache 行脏数据导致 H1 偶发花框，需手动 sync', whyNot: '输入仅由 RGA 写、NPU 读，选 uncached-dma32 更稳' },
        { option: '裸 fd 号作 OpenCL 缓存键', pros: '无需 fstat', cons: 'close(A) 后 open(B) 拿到同 fd 号会命中旧 cl_mem', whyNot: '存在严重内存串用 bug（M11 B2-1 已修复）' }
      ],
      metricKeys: ['m2_rga_ms', 'm7_out_sync', 'm11_b2_opencl', 'm11_ipc_cpu_y', 'm12_rga_crop'],
      pitfalls: [
        'MPP 输出缓冲实测为 system-uncached（源码无 CACHABLE、smaps 含 io、bufinfo 实锤），CPU 读仅 1.355 GB/s，因此必须交给 RGA3 裁剪而非 CPU 整帧读。',
        'RGA3 要求裁剪坐标/宽高偶数对齐、dst_w 为 16 的倍数；M12 长测中有 20/494（4.05%）回退 CPU 路径，后续可补打 imcheck 错误码。',
        'OpenCL 首次冷导入 DMA-BUF 有 0.2383 ms (p50) / 0.3077 ms (p99) 开销，只适合复用缓冲池。'
      ],
      selfTests: [
        { q: '为什么输入缓冲选 uncached-dma32 而不用 cacheable？', a: '输入图像由 RGA3 DMA 直接写入后立即送 NPU，CPU 不读取像素；uncached 省去 flush 且消除 H1 脏缓存行风险，dma32 确保兼容 32 位寻址外设。' },
        { q: '如何用三级证据证明 MPP 解码输出是 uncached？', a: '① mpp_decoder.cpp:62 创建 buffer group 未设 MPP_BUFFER_FLAGS_CACHABLE；② /proc/self/smaps 含 io 标志；③ /sys/kernel/debug/dma_buf/bufinfo 显示 exp_name=system-uncached。' },
        { q: '零拷贝在什么消费场景下只有 1.3× 加速，而不是 300×？', a: '当下游消费端是 CPU 且需要顺序读完整个 1080P Y 平面时，读 uncached 内存本身就要 ~3.0 ms，对比 shm_memcpy (4.12 ms) 仅快 1.27×–1.34×。' },
        { q: 'OpenCL 导入 DMA-BUF 缓存为什么必须用 (st_dev, st_ino) 而不是 fd 整数？', a: 'Linux 总是分配最小空闲 fd 号；A 关闭后 B 若拿到同一 fd 号，裸 fd 缓存会误返回 A 对应的旧 cl_mem。' },
        { q: 'M3 H1 脏缓存行是通过什么实验方法定位的？', a: '2×2 正交实验（Cacheable vs uncached × 单/多核），将故障锁定在 Cacheable GEM 的输入脏行，切到 uncached-dma32 后 50/50 零故障。' }
      ]
    },
    {
      id: 't3',
      code: 'T3',
      title: 'NPU 多核调度与乱序保序',
      chainId: 'c3',
      oneLiner: '用 rknn_dup_context 共享权重 + 3 个独立 Core worker 并发跑帧，再用 std::map 滑动窗口 ReorderBuffer 保证下游跟踪和推流严格有序。',
      problem: 'RK3588S 有 3 个 NPU 核（共 6 TOPS），若把单帧拆到 3 核（RKNN_NPU_CORE_0_1_2），跨核同步和权重搬运损耗大，吞吐远低于 3 倍；而多核并发各自完成不同帧后顺序会打乱，直接送入 ByteTracker 或 MPP 编码器会造成 ID 错乱和时间戳倒退。',
      diagramSvg: `<svg viewBox="0 0 680 124" class="v2-mini-svg" role="img" aria-label="NpuPool 与 ReorderBuffer 保序"><rect x="10" y="30" width="110" height="60" rx="8" class="v2-box"/><text x="65" y="57" text-anchor="middle" class="v2-t1">输入帧队列</text><text x="65" y="75" text-anchor="middle" class="v2-t2">f0, f1, f2, f3...</text><path d="M120 60 L158 30 M120 60 L158 60 M120 60 L158 90" class="v2-arr"/><rect x="160" y="10" width="160" height="30" rx="6" class="v2-box-hi"/><text x="240" y="29" text-anchor="middle" class="v2-t1">Worker0 · Core 0</text><rect x="160" y="45" width="160" height="30" rx="6" class="v2-box-hi"/><text x="240" y="64" text-anchor="middle" class="v2-t1">Worker1 · Core 1</text><rect x="160" y="80" width="160" height="30" rx="6" class="v2-box-hi"/><text x="240" y="99" text-anchor="middle" class="v2-t1">Worker2 · Core 2</text><path d="M320 25 L364 60 M320 60 L364 60 M320 95 L364 60" class="v2-arr"/><rect x="366" y="24" width="150" height="72" rx="8" class="v2-box"/><text x="441" y="52" text-anchor="middle" class="v2-t1">ReorderBuffer</text><text x="441" y="70" text-anchor="middle" class="v2-t2">std::map + window</text><text x="441" y="86" text-anchor="middle" class="v2-t2">丢帧防死等跳过</text><path d="M516 60 L548 60" class="v2-arr"/><rect x="550" y="30" width="120" height="60" rx="8" class="v2-box"/><text x="610" y="57" text-anchor="middle" class="v2-t1">ByteTracker</text><text x="610" y="75" text-anchor="middle" class="v2-t2">严格递增 frame_id</text></svg>`,
      mechanism: '主 context 持有权重（weight_owner），其余 worker 通过 rknn_dup_context() 共享权重内存、各自拥有独立 DMA-BUF 输入缓冲并分别绑死 Core 0/1/2。任务从共享输入队列竞争拉取（抢单制负载均衡），完成后压入 ReorderBuffer：以 std::map<frame_id, Result> 缓存乱序帧，仅当队首等于 next_ 时顺序吐出；若某帧丢失且 newest - next_ ≥ window_，主动推进 next_ 并计数 skipped_ 防死等。',
      codeExcerpt: {
        file: 'src/inference/reorder_buffer.cpp',
        lines: '71-90',
        keySymbols: 'ReorderBuffer::advance(), pending_, ready_, skipped_',
        code: `void ReorderBuffer::advance() {
    while (!pending_.empty()) {
        const auto first = pending_.begin();          // [1] std::map 保证首元素 frame_id 最小
        if (first->first == next_) {
            ready_.push_back(std::move(first->second)); // [2] 命中期望帧，移入就绪队列
            pending_.erase(first);
            if (next_ == std::numeric_limits<std::uint64_t>::max()) {
                exhausted_ = true; return;
            }
            ++next_;                                  // [3] 推进期望序号，继续检查连号帧
            continue;
        }
        const auto newest = pending_.rbegin()->first;
        if (!closed_ && newest - next_ < window_) {   // [4] 未超滑窗且未关闭，继续等待缺口帧
            return;
        }
        const auto resume = closed_ ? first->first : std::min(first->first, newest - window_ + 1);
        skipped_ += resume - next_;                   // [5] 超窗放弃丢失帧，记录 skipped 防死锁
        next_ = resume;
    }
}`
      },
      alternatives: [
        { option: '单帧三核 CORE_0_1_2', pros: '单帧延迟略低', cons: '跨核通信与调度开销吞噬吞吐，多路时远不如多实例', whyNot: '网关追求多路高吞吐' },
        { option: '每核独立 rknn_init()', pros: '代码简单', cons: '模型权重复制 3 份，LLM/多模型共存时浪费内存', whyNot: 'rknn_dup_context 共享权重更省内存' },
        { option: '严格按 frame_id % 3 静态分发', pros: '无需抢单锁', cons: '某帧耗时抖动或某核忙时造成队头阻塞', whyNot: '共享队列抢单天然负载均衡' }
      ],
      metricKeys: ['m3_3core_fps', 'm7_3core_fps', 'm8_6out_fps'],
      pitfalls: [
        'M3 实测加速比 3.917× 看似“超线性”，实则是因为单核同步基准串行了预处理与推理，而 3 核池流水线把 RGA 预处理与 NPU 推理重叠执行了。',
        '必须析构完所有 dup 出来的子 context 之后，才能释放 weight_owner 主 context。',
        'M12 共部署场景下，RT 检测 pool 限制为 2 个 worker 绑 Core0/1，为多模态子进程留出 Core2。'
      ],
      selfTests: [
        { q: '为什么 3 核 NpuPool 的加速比能达到 3.917×（大于 3）？', a: '因为单核基线是预处理+推理+后处理串行，而 3 核异步池把 RGA 预处理和 NPU 推理并行流水化隐藏了前置开销。' },
        { q: 'rknn_dup_context 析构顺序反了会怎样？', a: '先销毁主 context 会导致共享权重内存失效，其余 worker 访问权重触发段错误或 NPU 异常。' },
        { q: '如果上游掉了一帧（frame_id=100 永远不来），ReorderBuffer 会死等吗？', a: '不会。当后续到达的最大 frame_id 与 next_ 之差 ≥ window_ 时，advance() 会主动跳过缺口并累加 skipped_。' },
        { q: '为什么用 std::map 而不是固定数组做 pending_？', a: '视频流长测 frame_id 单调递增且窗口内节点极少（通常 ≤8），std::map 插入/擦除 O(log W) 极快（M12 reorder_p50=0.138 ms）且天然支持丢帧空洞。' },
        { q: '在单帧低延迟优先场景（如单路交互）会改选什么模式？', a: '可改用单帧多核 CORE_0_1_2 或减小 Reorder 窗口，牺牲部分多路总吞吐以换取单帧最低延迟。' }
      ]
    },
    {
      id: 't4',
      code: 'T4',
      title: '模型部署：量化、图手术与张量排布',
      chainId: 'c4',
      oneLiner: '理解 PTQ 校准、RKNN 原生 NC1HWC2 分块排布与算子回退边界，用 6-out 图手术 + NEON 归约兼顾吞吐与零精度损失。',
      problem: 'YOLOv8 9 输出 INT8 模型因 ReduceSum 量化底噪导致 8036/8400（95.7%）锚点穿过预筛；若改用 ONNX ReduceMax，又触发 RKNN NPU→CPU 算子回退（3 核暴跌至 96.310 FPS）；CLIP-ViT 若散点做混合量化，频繁的 INT8↔FP16 边界重量化反而拉低余弦相似度。',
      diagramSvg: `<svg viewBox="0 0 680 120" class="v2-mini-svg" role="img" aria-label="6-out 图手术与 NC1HWC2"><rect x="10" y="24" width="136" height="68" rx="8" class="v2-box"/><text x="78" y="50" text-anchor="middle" class="v2-t1">9-out 原模型</text><text x="78" y="68" text-anchor="middle" class="v2-t2">score_sum 放行</text><text x="78" y="83" text-anchor="middle" class="v2-t2">8036/8400 (95.7%)</text><path d="M146 58 L178 58" class="v2-arr"/><rect x="180" y="24" width="144" height="68" rx="8" class="v2-box"/><text x="252" y="50" text-anchor="middle" class="v2-t1">ReduceMax 试探</text><text x="252" y="68" text-anchor="middle" class="v2-t2">NPU→CPU 回退</text><text x="252" y="83" text-anchor="middle" class="v2-t2">跌至 96.310 FPS</text><path d="M324 58 L356 58" class="v2-arr"/><rect x="358" y="24" width="150" height="68" rx="8" class="v2-box-hi"/><text x="433" y="50" text-anchor="middle" class="v2-t1">6-out 纯 NPU</text><text x="433" y="68" text-anchor="middle" class="v2-t2">裁 3 分支 · COCO 500</text><text x="433" y="83" text-anchor="middle" class="v2-t2">Δ=0.0000 pp</text><path d="M508 58 L540 58" class="v2-arr"/><rect x="542" y="24" width="128" height="68" rx="8" class="v2-box-hi"/><text x="606" y="50" text-anchor="middle" class="v2-t1">NC1HWC2 NEON</text><text x="606" y="68" text-anchor="middle" class="v2-t2">5×vld1q_s8 归约</text><text x="606" y="83" text-anchor="middle" class="v2-t2">158.227 FPS</text></svg>`,
      mechanism: 'RK3588 NPU 内部采用 NC1HWC2（c2=16 对 INT8）分块存储，同一像素的 16 个连续通道在内存中相邻。6-out 图手术删掉无用的 score_sum 分支，直接把 3 个尺度的 bbox 和 cls 张量以原生 INT8 NC1HWC2 吐出，CPU 用 compute_i8_cutoff() 在整数域预计算阈值，再用 5×vld1q_s8 + vmaxvq_s8 连续扫 80 类通道最大值。',
      codeExcerpt: {
        file: 'src/kernels/neon_postprocess.cpp',
        lines: '60-82',
        keySymbols: 'native_index(), compute_i8_cutoff(), dequant_i8()',
        code: `// [1] NC1HWC2 索引：c1 块内 c2=16 个通道在物理内存中连续相邻
const int c2_idx = c % t.c2;
return ((static_cast<std::size_t>(c1) * t.h + h) * t.w_stride + w) * t.c2 + c2_idx;
// [2] 整数域阈值反算：避免对 8400×80 个候选逐个做浮点反量化
inline int compute_i8_cutoff(const NativeTensorView& t, float threshold) {
    const double cutoff = std::ceil(static_cast<double>(threshold) / t.scale) + t.zero_point;
    int result = static_cast<int>(std::clamp(cutoff, -128.0, 128.0));
    if (result > -128 && dequant_i8(t, result - 1) >= threshold) --result;
    else if (result < 128 && dequant_i8(t, result) < threshold) ++result;
    return result;
}`
      },
      alternatives: [
        { option: 'ONNX 尾部加 ReduceMax', pros: '可沿用预筛逻辑', cons: 'RKNN 切出 NPU→CPU 回退，3 核跌至 96.310 FPS', whyNot: '破坏纯 NPU 流水' },
        { option: 'YOLOv8n FP16 全量部署', pros: 'mAP 38.061% 高 0.56 pp', cons: '慢 9.20× 且受访存主导', whyNot: 'M6 帕累托验证 INT8 最优' },
        { option: '散点混合精度（M6/M8）', pros: '直觉可保敏感层', cons: '切出大量 INT8↔FP16 边界重量化，M6 output_ms 暴涨、CLIP hybrid 跌至 32.5%', whyNot: '结构化整组保留（hyb_norm）才稳定' }
      ],
      metricKeys: ['m6_int8_map', 'm8_6out_fps', 'm11_coco500_map', 'm11_post_combo', 'm11_clip_1k_hybnorm'],
      pitfalls: [
        '31 图 parity 只能验证后处理没算错，不能代表精度——精度必须看 COCO 500（37.345%, Δ=0）。',
        'M11 扩至 COCO 1k 后，CLIP hyb_norm 相对纯 i8 仅 +0.6~0.7 pp 且 95% CI 重叠；不可再引用 15 query 的小样本波动。',
        'M11 post_p50 -43.0% 是“6-out + 零拷贝 + NEON”三者组合收益，不可归功于单一因素。'
      ],
      selfTests: [
        { q: '为什么 NC1HWC2 下标量跨步读会变慢，而 NEON 块读反超？', a: '因为同一空间位置相邻 16 个通道连续存放；标量按 (c, h, w) 跳步访问破坏 Cache 行局部性，NEON vld1q_s8 一条指令即抓满 16 个连续通道。' },
        { q: 'compute_i8_cutoff 为什么要做 ±1 微调？', a: '浮点除法与 ceil 可能存在舍入误差，用实际 dequant_i8() 回验 ±1 邻格可保证整数域过滤结果与浮点阈值完全等价。' },
        { q: '为什么 M6 保留了 20 张校准图的 m2_i8，而没用 100 张混合精度？', a: '16 组帕累托扫描显示混合精度引入 INT8↔FP16 边界转换导致耗时暴涨，收益远不如 Per-Channel INT8 性价比高。' },
        { q: 'CLIP 散点 hybrid 为什么比纯 INT8 还差（cos_min=0.244）？', a: '散点回退 FP16 在相邻层间切出多次重量化/反量化边界，叠加误差放大；结构化保留 LayerNorm 整组才避免频繁格式切换。' },
        { q: '6-out 与 M6 基线的 −0.1532 pp 差异是怎么排查出来的？', a: '核对源 ONNX SHA-256 与 20 张校准图 20/20 完全一致，锁定差异来自 rknn-toolkit2 / librknnrt 1.5.0→2.3.2 编译器产物变化。' }
      ]
    },
    {
      id: 't5',
      code: 'T5',
      title: 'CPU 侧优化：NEON、perf 与异构调度',
      chainId: 'c5',
      oneLiner: '遵循 Amdahl 定律先用 perf 找真热点，再用 ARMv8.2 NEON/DotProd 向量化 + A76 绑核/SCHED_FIFO 消除尾延迟抖动，并用 DMC 计数器验证带宽极限。',
      problem: '端侧 NPU 越快，CPU 侧预处理、后处理、NAL 解析和检索就越容易成为短板。M2 标量后处理耗时 9.49 ms；M5 perf 抓出 h264_nal_types 占 35.37% CPU；单核 512 维 FP32 扫库受限于单核 MLP 无法填满 LPDDR4X 双通道。',
      diagramSvg: `<svg viewBox="0 0 680 118" class="v2-mini-svg" role="img" aria-label="CPU 优化闭环"><rect x="10" y="24" width="142" height="66" rx="8" class="v2-box"/><text x="81" y="50" text-anchor="middle" class="v2-t1">perf 定位热点</text><text x="81" y="68" text-anchor="middle" class="v2-t2">h264_nal 35.37%</text><path d="M152 57 L180 57" class="v2-arr"/><rect x="182" y="24" width="148" height="66" rx="8" class="v2-box-hi"/><text x="256" y="50" text-anchor="middle" class="v2-t1">NEON / DotProd</text><text x="256" y="68" text-anchor="middle" class="v2-t2">vdotq_s32 四路展开</text><path d="M330 57 L358 57" class="v2-arr"/><rect x="360" y="24" width="148" height="66" rx="8" class="v2-box"/><text x="434" y="50" text-anchor="middle" class="v2-t1">A76 绑核 + FIFO</text><text x="434" y="68" text-anchor="middle" class="v2-t2">P99 170.5→161.5 ms</text><path d="M508 57 L536 57" class="v2-arr"/><rect x="538" y="24" width="132" height="66" rx="8" class="v2-box-hi"/><text x="604" y="50" text-anchor="middle" class="v2-t1">4×A76 DMC</text><text x="604" y="68" text-anchor="middle" class="v2-t2">24.3–25.1 GB/s</text></svg>`,
      mechanism: 'ARMv8.2 的 vdotq_s32 单条指令完成 16 对 int8 乘累加到 4 个 int32 通道；4 路累加器展开隐藏指令延迟。配合常驻 VectorSearchPool 把 20 万条 512 维向量切分到 4 个绑定 A76（CPU4..7）的线程，热路径预分配零堆分配，将 LPDDR4X DMC 推到 82.2%–84.9% 负载。',
      codeExcerpt: {
        file: 'src/kernels/vector_index.cpp',
        lines: '225-246',
        keySymbols: 'dot_neon_i8(), vdotq_s32(), vaddvq_s32()',
        code: `std::int32_t dot_neon_i8(const std::int8_t* a, const std::int8_t* b, std::size_t dim) noexcept {
#if defined(__aarch64__) && defined(__ARM_FEATURE_DOTPROD)
    int32x4_t acc0 = vdupq_n_s32(0), acc1 = vdupq_n_s32(0); // [1] 4 路独立累加器隐藏流水延迟
    int32x4_t acc2 = vdupq_n_s32(0), acc3 = vdupq_n_s32(0);
    std::size_t i = 0;
    for (; i + 64 <= dim; i += 64) {                       // [2] 每轮处理 64 字节 INT8
        acc0 = vdotq_s32(acc0, vld1q_s8(a + i),      vld1q_s8(b + i));
        acc1 = vdotq_s32(acc1, vld1q_s8(a + i + 16), vld1q_s8(b + i + 16));
        acc2 = vdotq_s32(acc2, vld1q_s8(a + i + 32), vld1q_s8(b + i + 32));
        acc3 = vdotq_s32(acc3, vld1q_s8(a + i + 48), vld1q_s8(b + i + 48));
    }
    for (; i + 16 <= dim; i += 16)
        acc0 = vdotq_s32(acc0, vld1q_s8(a + i), vld1q_s8(b + i));
    const int32x4_t sum4 = vaddq_s32(vaddq_s32(acc0, acc1), vaddq_s32(acc2, acc3));
    std::int32_t sum = vaddvq_s32(sum4);                   // [3] 横向归约 4 通道得到 int32 点积
    for (; i < dim; ++i) sum += static_cast<std::int32_t>(a[i]) * static_cast<std::int32_t>(b[i]);
    return sum;
#endif
}`
      },
      alternatives: [
        { option: 'FP32 标量 / NEON 检索', pros: '零量化损失', cons: '体积 4× 大（390.6 MB @ 200k），受 DDR 带宽限制慢 4×', whyNot: 'INT8 量化精度损失 ≤0.5 pp 换 4× 速度与省内存' },
        { option: '单核 A76 扫库', pros: '无需线程池', cons: '单核受访存延迟约束仅 11.4–15.9 GB/s', whyNot: '4×A76 可达 24.3–25.1 GB/s' },
        { option: '不绑核默认 CFS 调度', pros: '无需 root/CAP_SYS_NICE', cons: '线程漂移到 A55 小核导致 P99 抖动', whyNot: 'A76 绑核 + FIFO 收敛尾延迟' }
      ],
      metricKeys: ['m2_neon_post', 'm5_p99_config_c', 'm8_vec_50k', 'm11_b3_vector_200k', 'm12_distractor_524'],
      pitfalls: [
        '没有 root/CAP_SYS_NICE 时 SCHED_FIFO 会失败，代码中必须做优雅降级告警而不崩溃。',
        'VectorSearchPool 必须在热路径前 prepare() 预分配查询与分片输出缓冲，才能确保零堆分配。',
        '200k 向量扫库在 100 Hz dmc/load 下与理论 eff_bw_gbs 偏差 <2%，证明软件侧已接近物理上限。'
      ],
      selfTests: [
        { q: '为什么 4 路展开的 acc0..acc3 比单个 acc 更快？', a: '消除相邻 vdotq_s32 之间的写后读（RAW）数据依赖，充分填满 A76 向量执行流水线。' },
        { q: '为什么单核 A76 跑 VectorIndex 只有 ~15 GB/s，4 核却能到 25 GB/s？', a: '单核的在途访存请求数（MLP）不足以打满双通道 LPDDR4X，4 核并发才能饱和内存控制器带宽。' },
        { q: 'perf 采样前为什么要确保有符号表和帧指针？', a: '没有符号表只会看到十六进制地址，缺帧指针则调用栈（callgraph）无法准确展开归因热点函数。' },
        { q: 'RK3588S 为什么把 RT 检测放 A76、多模态/探针放 A55？', a: 'A76 IPC 高、延迟稳，适合实时帧后处理与跟踪；A55 能效高，隔离后台任务防止抢占 RT 核缓存与流水。' },
        { q: 'vdotq_s32 量化检索在 524 项干扰库里相比 FP32 损失多少？', a: 'i8dot Top-5 为 12/24 (50.00%)，fp32 为 13/24 (54.17%)，仅差 1 条，但索引体积缩小约 4×。' }
      ]
    },
    {
      id: 't6',
      code: 'T6',
      title: '并发、IPC 与稳定性工程',
      chainId: 'c6',
      oneLiner: '用锁外析构有界队列、SCM_RIGHTS 零拷贝 fd 传递、CAS+seqlock 无锁飞行记录仪、sigtimedwait 优雅停机与 12h/30m 长测证明系统零竞态零泄漏。',
      problem: '多线程/多进程视频系统中最隐蔽的 bug 是：持锁析构触发死锁、信号处理器调 mutex 崩溃、跨进程拷贝 4.18 MB 帧耗时、环形缓冲回绕 data race，以及难以定性的 FD/RSS 泄漏。',
      diagramSvg: `<svg viewBox="0 0 680 120" class="v2-mini-svg" role="img" aria-label="并发与 IPC 架构"><rect x="10" y="24" width="144" height="68" rx="8" class="v2-box"/><text x="82" y="50" text-anchor="middle" class="v2-t1">BoundedQueue</text><text x="82" y="68" text-anchor="middle" class="v2-t2">list::splice</text><text x="82" y="83" text-anchor="middle" class="v2-t2">锁外析构旧帧</text><path d="M154 58 L186 58" class="v2-arr"/><rect x="188" y="24" width="152" height="68" rx="8" class="v2-box-hi"/><text x="264" y="50" text-anchor="middle" class="v2-t1">SCM_RIGHTS</text><text x="264" y="68" text-anchor="middle" class="v2-t2">FrameLeasePool(16)</text><text x="264" y="83" text-anchor="middle" class="v2-t2">ROI 裁剪完立即 ACK</text><path d="M340 58 L372 58" class="v2-arr"/><rect x="374" y="24" width="152" height="68" rx="8" class="v2-box-hi"/><text x="450" y="50" text-anchor="middle" class="v2-t1">FlightRecorder</text><text x="450" y="68" text-anchor="middle" class="v2-t2">CAS + 6×atomic</text><text x="450" y="83" text-anchor="middle" class="v2-t2">TSan 0 data race</text><path d="M526 58 L558 58" class="v2-arr"/><rect x="560" y="24" width="110" height="68" rx="8" class="v2-box"/><text x="615" y="50" text-anchor="middle" class="v2-t1">优雅退出</text><text x="615" y="68" text-anchor="middle" class="v2-t2">sigtimedwait</text><text x="615" y="83" text-anchor="middle" class="v2-t2">FD 3→7 单例</text></svg>`,
      mechanism: 'BoundedQueue 用 std::list::splice O(1) 移出被淘汰节点，释放互斥锁后再析构执行 release_cb；AF_UNIX SCM_RIGHTS 跨进程传递 dma_fd（配 MSG_CMSG_CLOEXEC + DMA_BUF_IOCTL_SYNC），消费端 ROI 裁剪完立即发 LeaseReleaseAck；FlightRecorder 对槽位 seq 做 CAS 抢占奇数写态并以 6 个 atomic<uint64_t> 写 payload，修复 TSan 4×50k 回绕竞态。',
      codeExcerpt: {
        file: 'src/probe/flight_recorder.cpp',
        lines: '183-209',
        keySymbols: 'FlightRecorder::record(), compare_exchange_strong(), slot.words',
        code: `void FlightRecorder::record(const TraceEvent& ev) noexcept {
    if (!header_ || !slots_) return;
    const std::uint64_t idx = header_->write_idx.fetch_add(1, std::memory_order_relaxed);
    FlightSlot& slot = slots_[idx & (header_->capacity - 1u)];
    std::uint64_t cur = slot.seq.load(std::memory_order_acquire);
    if ((cur & 1ull) != 0) {                              // [1] 奇数表示有其他写者占槽，宁丢不阻塞
        header_->dropped_events.fetch_add(1, std::memory_order_relaxed); return;
    }
    const std::uint64_t write_seq = (idx << 1) | 1ull;
    if (!slot.seq.compare_exchange_strong(cur, write_seq, // [2] CAS 原子抢占写入权，防回绕覆盖
            std::memory_order_acq_rel, std::memory_order_relaxed)) {
        header_->dropped_events.fetch_add(1, std::memory_order_relaxed); return;
    }
    std::uint64_t raw[6]; std::memcpy(raw, &ev, sizeof(raw));
    for (std::size_t w = 0; w < 6; ++w)
        slot.words[w].store(raw[w], std::memory_order_relaxed); // [3] 6×atomic 消除 TSan 竞态
    slot.seq.store((idx + 1ull) << 1, std::memory_order_release); // [4] 写回偶数发布完整快照
}`
      },
      alternatives: [
        { option: 'POSIX shm memcpy 传帧', pros: '不涉及 SCM_RIGHTS', cons: '1080P NV12 每帧拷 4.18 MB 耗时 3.083 ms（1.355 GB/s）', whyNot: '硬件消费者场景慢 26.5×–324.1×' },
        { option: 'mutex 加锁写 Trace', pros: '实现简单', cons: '锁竞争污染实时线程微秒级尾延迟', whyNot: '无锁 seqlock 零阻塞' },
        { option: '非原子 memcpy payload', pros: '少写几行', cons: 'TSan 4×50k 回绕并发读实测报 data race', whyNot: '改 6×atomic<uint64_t> 通过 TSan' }
      ],
      metricKeys: ['m11_ipc_hw', 'soak_12h_rss', 'm12_soak_30m', 'm12_ctest'],
      pitfalls: [
        'M12 退出 snapshot 显示 before=3→after=7，经 ss/strace 证实全为进程级单例（syslog fd=10、dma_heap fd=11、card1 fd=20、/dev/rga fd=41），业务代码 0 泄漏。',
        'M12 30m 长测 parent_rss +11.61 MiB 的主体（~9.13 MiB）来自 11 个无界 std::vector<double> 逐帧延迟缓冲（108,807 帧），线上长期驻留应改为环形缓冲。',
        'TSan 下闭源 libmali.so.1 退出存在 1 个未 join 内部线程提示，通过 tsan_mali.supp 精确屏蔽，其余 10 个并发测试零屏蔽全绿。'
      ],
      selfTests: [
        { q: '为什么 BoundedQueue 要在解锁之后再析构被淘汰的旧帧？', a: '因为旧帧析构会调用 release_cb（可能加 BufferPool 锁或执行 QBUF），持队列锁调外部回调易造成 AB-BA 死锁与拉长临界区。' },
        { q: 'AF_UNIX SCM_RIGHTS 传递 fd 本质上传了什么？', a: '内核在接收进程创建新 fd 号，指向与发送进程同一个 struct file 内核对象（共享引用计数），像素 copied_bytes=0。' },
        { q: 'FlightRecorder 为什么要 CAS 抢占奇数 seq，而不是直接 fetch_add？', a: '环形缓冲发生套圈回绕时，两个写者可能同时落到同一物理槽位；CAS 确保同一时刻最多一个写者写该槽，冲突时直接 drop 保实时。' },
        { q: '如何用 ss + strace 证明 M12 退出多出的 4 个 FD 不是业务泄漏？', a: '抓 startup strace 和 live ss -axnp 逐个对 inode，确认分别为 glibc syslog() socket、mpp dma_heap、rknn /dev/dri/card1 和 librga /dev/rga 单例。' },
        { q: '为什么 sigtimedwait 配合 pthread_sigmask 比传统 signal() 安全？', a: 'signal() 处理器里只能调 async-signal-safe 函数（不能打日志、不能加锁），而同步阻塞等信号可在正常线程上下文安全完成有序停机。' }
      ]
    },
    {
      id: 't7',
      code: 'T7',
      title: '流媒体与网络（MPP / RTSP / MQTT）',
      chainId: 'c7',
      oneLiner: '1N 通过 MPP 硬编 + RTSP over TCP 推入 MediaMTX，4 号机硬解隔离 4 路故障，叠加零依赖 POSIX MQTT 3.1.1 告警闭环。',
      problem: '软件 libx264 编码 1080P@15fps 吃满 144.2% CPU；UDP RTSP 易因丢包花屏撕裂；多路并发下若某一路断流或 MQTT Broker 掉线，不得拖垮其余正常视频路；MPP 1.5.0 解码器析构顺序不当还会触发死锁/崩溃。',
      diagramSvg: `<svg viewBox="0 0 680 116" class="v2-mini-svg" role="img" aria-label="流媒体与网络架构"><rect x="10" y="22" width="128" height="68" rx="8" class="v2-box-hi"/><text x="74" y="50" text-anchor="middle" class="v2-t1">1N MPP 硬编</text><text x="74" y="68" text-anchor="middle" class="v2-t2">4.804 Mbps · 14.8%</text><path d="M138 56 L176 56" class="v2-arr"/><rect x="178" y="22" width="134" height="68" rx="8" class="v2-box"/><text x="245" y="50" text-anchor="middle" class="v2-t1">RTSP / TCP</text><text x="245" y="68" text-anchor="middle" class="v2-t2">MediaMTX · 0 花屏</text><path d="M312 56 L350 56" class="v2-arr"/><rect x="352" y="22" width="144" height="68" rx="8" class="v2-box-hi"/><text x="424" y="50" text-anchor="middle" class="v2-t1">4 号机 MPP 硬解</text><text x="424" y="68" text-anchor="middle" class="v2-t2">1920×1088 · reset</text><path d="M496 56 L532 56" class="v2-arr"/><rect x="534" y="22" width="136" height="68" rx="8" class="v2-box"/><text x="602" y="50" text-anchor="middle" class="v2-t1">POSIX MQTT</text><text x="602" y="68" text-anchor="middle" class="v2-t2">89,955 条 100%</text></svg>`,
      mechanism: '1N 硬编配置 GOP=15、bf=0、5 Mbps CBR（实测 4.804 Mbps，CPU 降 89.7%），经 TCP 交错模式发给 MediaMTX。4 号机 RtspSource 规范化 Annex-B 并等待 SPS/PPS + IDR 后喂给 MppDecoder；析构前显式调用 api->reset(context) 排空 DPB 防止 MPP 1.5.0 崩溃。MQTT 线程通过非阻塞 socket + WakePipe 独立重连，队列满 DropOldest 绝不反压视频流。',
      codeExcerpt: {
        file: 'src/codec/mpp_decoder.cpp',
        lines: '51-73',
        keySymbols: 'api->reset(), mpp_buffer_group_get_internal(), MPP_DEC_SET_EXT_BUF_GROUP',
        code: `~Impl() {
    if (!context) return;
    // [1] 在解码线程尚存活时先 reset 刷空 H.264 DPB，规避板端 MPP 1.5.0 销毁挂死/崩溃
    if (initialized) succeeded(api->reset(context), "reset H.264 decoder before teardown");
    mpp_destroy(context);
}
bool output_group(MppFrame information) {
    const auto bytes = mpp_frame_get_buf_size(information);
    auto new_group = std::make_shared<BufferGroup>();
    if (!bytes || !succeeded(mpp_buffer_group_get_internal(&new_group->value, MPP_BUFFER_TYPE_DRM), ...)
        || !succeeded(mpp_buffer_group_limit_config(new_group->value, bytes, buf_limit), ...)
        || !succeeded(api->control(context, MPP_DEC_SET_EXT_BUF_GROUP, new_group->value), ...))
        return false; // [2] 未设 CACHABLE 标志 → 输出为 system-uncached DMA-BUF
    group = std::move(new_group);
    return succeeded(api->control(context, MPP_DEC_SET_INFO_CHANGE_READY, nullptr), ...);
}`
      },
      alternatives: [
        { option: 'libx264 软编', pros: '兼容性强', cons: 'CPU 144.219%，编码耗时 34.012 ms', whyNot: '1N RK3566 算力吃紧，硬编仅 14.804%' },
        { option: 'RTSP over UDP', pros: '少 TCP 重传开销', cons: '千兆局域网突发易丢包致 P 帧参考链撕裂', whyNot: '局域网 RTT <1 ms，TCP 零花屏更稳' },
        { option: '引入第三方 paho-mqtt', pros: '功能全', cons: '增加交叉编译依赖与回调锁复杂性', whyNot: '零依赖手写 POSIX MQTT 3.1.1 轻量可控' }
      ],
      metricKeys: ['m3_mpp_bitrate', 'm3_soak_31m', 'm4_soak_21m', 'soak_12h_mqtt'],
      pitfalls: [
        'MPP 硬解输出不可原地画框！因为它可能仍处于 H.264 DPB 参考帧池中，M3/M12 均先 RGA3 copy_nv12 到独立 OSD 表面再绘制。',
        'M12 回放视频以 -bf 0 编码，因此开启 MPP_DEC_SET_IMMEDIATE_OUT=1 与 buffer_limit=12 后 decode_p50 仍为 16.688 ms（60 FPS 单帧周期下限）。',
        '必须忽略 SIGPIPE，防止 MQTT/RTSP 对端断开直接杀死进程。'
      ],
      selfTests: [
        { q: '为什么 4 号机 MppDecoder 析构前必须先调 api->reset()？', a: '板端 MPP 1.5.0 若直接 mpp_destroy()，内部 H.264 DPB 刷空可能通知到已停止的线程导致崩溃。' },
        { q: '为什么局域网双板推流选 RTSP over TCP 而不是 UDP？', a: '千兆直连 RTT 不到 1 ms，TCP 交错模式可彻底避免 UDP 突发丢包导致 H.264 整段 GOP 花屏。' },
        { q: '为什么绝不能直接在 MppDecoder 输出的 NV12 缓冲上画 OSD 框？', a: '该缓冲仍被 VPU 当作后续 P 帧的参考帧（DPB），原地画框会污染后续帧画面。' },
        { q: 'M12 中把 decoder_immediate_out 设为 true 为什么只降了 0.37 ms？', a: '因为测试视频使用 -bf 0 无 B 帧，解码器本身已处于 1 帧周期输出（16.67 ms @ 60 FPS）。' },
        { q: 'MQTT 断开时怎么保证不拖垮 4 路视频？', a: '独立 ev-mqtt 线程用非阻塞 socket + 退避重连 + SIGPIPE 忽略，发送队列超 256 条 DropOldest。' }
      ]
    },
    {
      id: 't8',
      code: 'T8',
      title: '异构共部署与性能方法论',
      chainId: 'c8',
      oneLiner: '用重复实验 + Holm 校正、100 Hz 硬件 DMC 采样、全量 ftrace 归因和 9 段延迟分解，做出经得起追问的端侧性能与 QoS 决策。',
      problem: '端侧单板同时跑 60 FPS 视觉与 LLM 极易因 NPU/DMC 争用产生超时；更危险的是凭单次 60 s 实验、文件大小估算带宽、截断的 Perfetto JSON 或 24 条纯小库就仓促下结论。',
      diagramSvg: `<svg viewBox="0 0 680 120" class="v2-mini-svg" role="img" aria-label="科学性能方法论"><rect x="10" y="24" width="136" height="68" rx="8" class="v2-box"/><text x="78" y="50" text-anchor="middle" class="v2-t1">5× 重复 + Holm</text><text x="78" y="68" text-anchor="middle" class="v2-t2">policy_b 显著</text><text x="78" y="83" text-anchor="middle" class="v2-t2">限流 p_holm=1.0</text><path d="M146 58 L176 58" class="v2-arr"/><rect x="178" y="24" width="146" height="68" rx="8" class="v2-box-hi"/><text x="251" y="50" text-anchor="middle" class="v2-t1">100 Hz DMC 交叉</text><text x="251" y="68" text-anchor="middle" class="v2-t2">LLM 15.84 GB/s</text><text x="251" y="83" text-anchor="middle" class="v2-t2">vs CPU 24.99 GB/s</text><path d="M324 58 L354 58" class="v2-arr"/><rect x="356" y="24" width="146" height="68" rx="8" class="v2-box-hi"/><text x="429" y="50" text-anchor="middle" class="v2-t1">全量 94k ftrace</text><text x="429" y="68" text-anchor="middle" class="v2-t2">超额等待 9.26/14.01</text><text x="429" y="83" text-anchor="middle" class="v2-t2">RUNNABLE 0.32 ms</text><path d="M502 58 L532 58" class="v2-arr"/><rect x="534" y="24" width="136" height="68" rx="8" class="v2-box"/><text x="602" y="50" text-anchor="middle" class="v2-t1">M12 9 段分解</text><text x="602" y="68" text-anchor="middle" class="v2-t2">pipe_e2e 41.47 ms</text><text x="602" y="83" text-anchor="middle" class="v2-t2">可选 LLM 40.4×</text></svg>`,
      mechanism: '统一端到端主指标 pipe_e2e_ms（包入 MPP → RTSP 发送），同时把 infer_e2e_ms（预处理+NPU+后处理）作为子指标用于对齐微基准与 EWMA 反馈；通过 timerfd+epoll 以 100 Hz 采 /sys/class/devfreq/dmc/load（polling_interval=10 ms），并在同一锁频下跑 4×A76 对照组定位瓶颈在 NPU 通路而非 DRAM。',
      codeExcerpt: {
        file: 'src/gateway/gateway_runner.cpp',
        lines: '436-444',
        keySymbols: 'dec_ms, pool_q_ms, rga_ms, npu_ms, post_ms, reorder_ms',
        code: `// M12 9 段全链路分段打点（单位 ms）：主指标 pipe_e2e，infer_e2e 仅作子指标
const double dec_ms = (fts.dec_out_us > 0 && fts.pkt_submit_us > 0 && fts.dec_out_us >= fts.pkt_submit_us)
    ? static_cast<double>(fts.dec_out_us - fts.pkt_submit_us) / 1000.0 : 0.0;
const double pool_q_ms = (fts.dec_out_us > 0 && result.worker_start_us >= fts.dec_out_us)
    ? static_cast<double>(result.worker_start_us - fts.dec_out_us) / 1000.0 : 0.0;
const double rga_ms = result.preprocess_ms;
const double npu_ms = result.timings.run_ms;
const double post_ms = result.timings.output_ms + result.timings.postprocess_ms;
const double reorder_ms = (result.worker_done_us > 0 && t_pop_us >= result.worker_done_us)
    ? static_cast<double>(t_pop_us - result.worker_done_us) / 1000.0 : 0.0;`
      },
      alternatives: [
        { option: '单次 60 s 实验直接下结论', pros: '省时间', cons: '易受 prefill 相位噪声误导（如 M10 误判 token 限流）', whyNot: '改为 n=5 交错重复 + Holm 校正' },
        { option: '仅看 infer_e2e 报网关延迟', pros: '数字漂亮（20 ms）', cons: '隐藏了解码/OSD/编码发送耗时', whyNot: '主指标统一为 pipe_e2e (41.47 ms)' },
        { option: '默认开启 0.5B 纯文本 LLM', pros: '输出自然语言', cons: '耗时 3.9 s、6/10 复述、2/10 幻觉', whyNot: '设为可选开关默认关闭（98.75 ms, 40.4×）' }
      ],
      metricKeys: ['m11_qos_policy_b', 'm11_llm_dmc', 'm11_b4_ftrace', 'm12_pipe_e2e', 'm12_vlm_optional'],
      pitfalls: [
        'B1（LLM 导出 num_npu_core=1）因缺少 x86_64 Linux 环境且 librkllmrt v1.2.1 无运行时 core_mask API，如实标 BLOCKED。',
        'A6 功耗测量因板载无 INA219/INA226 传感器如实标 SKIPPED，绝不估算。',
        'M12 回放视频为 COCO 静态图合成，且 524 项干扰检索显示泛化短语 Top-5 为 50.00%。'
      ],
      selfTests: [
        { q: '为什么说 Holm 多重比较校正在 A3 里很关键？', a: '同时做 11 组 t 检验会抬高假阳性概率；Holm 校正后核分区 policy_b 依然极显著（p_holm=3.5e-5），自适应限流不显著（p_holm=1.0）。' },
        { q: 'M11 怎么区分“超额 NPU 等待”与“正常 NPU 推理”？', a: '用实测 NPU_Run 减去 solo_rt_2core 基线 run_p50（16.640 ms），得出 25 帧超额等待 p50/p90 = 9.261 / 14.009 ms。' },
        { q: 'pipe_e2e 和 infer_e2e 各自的用途边界是什么？', a: 'pipe_e2e 是面向用户的端到端主指标（41.474 ms）；infer_e2e（20.155 ms）只用于和微基准对齐以及喂给 EWMA 避免解码周期误触发。' },
        { q: '10 条 LLM 抽样审计说明了什么工程决策？', a: '纯文本 0.5B 看不到原图，6/10 复述字段、2/10 幻觉出“人行横道/线圈”，不如模板+CLIP 标签准确且快 40.4×，故默认设为可选关闭。' },
        { q: '若具备 x86_64 环境导出 1-core .rkllm，预期会解决哪一类超时？', a: '彻底解除 LLM 与 RT 检测在 NPU Core0/1 上的不可抢占队列碰撞，使 LLM 独占 Core2、RT 独占 Core0/1。' }
      ]
    }
  ];

  // Unified 6-section Milestone Archive (M0-M12)
  const EV_MILESTONES_V2 = [
    {
      id: 'm0', code: 'M0', line: 'dual', title: '环境验证与工程骨架', status: '已验收',
      goal: '验证 1N 接 IMX415 出图与双板千兆直连，搭建 C++17 Modern CMake 骨架。',
      problems: ['跨板链路与摄像头拓扑未核验', '缺少统一日志、计时与零拷贝帧契约'],
      topicLinks: [{ id: 't1', label: 'T1 V4L2' }],
      metricKeys: [],
      debugStories: ['完成 media-ctl / v4l2-ctl 链路探测与双板 eth0 连通校验，固化 FrameBuffer 抽象。'],
      limitations: '仅验证环境连通与骨架，尚未实现流采集与推理。'
    },
    {
      id: 'm1', code: 'M1', line: 'dual', title: 'V4L2 采集与有界并发队列', status: '已验收',
      goal: '脱离 OpenCV 实现纯 C++17 V4L2 DMA-BUF 采集与锁外析构 BoundedQueue。',
      problems: ['rkisp 强制 MPLANE 能力', '队列满丢旧帧时易持锁触发外部回调死锁', '信号处理器无法安全停机'],
      topicLinks: [{ id: 't1', label: 'T1 V4L2/DMA-BUF' }, { id: 't6', label: 'T6 并发/停机' }],
      metricKeys: [],
      debugStories: ['设计 HeldFrame (Aliasing shared_ptr + weak_ptr) 与 list::splice 锁外析构，通过 ASan/LSan/TSan。'],
      limitations: '单机采集验证，未接 NPU 与编码。'
    },
    {
      id: 'm2', code: 'M2', line: 'dual', title: 'RGA 零拷贝 + RKNN INT8 + NEON', status: '已验收',
      goal: '打通单核 YOLOv8n INT8 推理，压低预处理和后处理 CPU 消耗。',
      problems: ['OpenCV 预处理占满单核 99.94% (11.886 ms)', 'NCHW 标量后处理 Cache Miss 高达 9.49 ms'],
      topicLinks: [{ id: 't2', label: 'T2 零拷贝' }, { id: 't4', label: 'T4 量化' }, { id: 't5', label: 'T5 NEON' }],
      metricKeys: ['m2_rga_ms', 'm2_neon_post'],
      debugStories: ['切换 RGA 硬件直写 DMA-BUF（1.990 ms），perf 定位后处理热点并用 NEON 向量化压至 2.100 ms。'],
      limitations: '单核 30.261 FPS 吞吐有限，尚未并发多核与视频编解码。'
    },
    {
      id: 'm3', code: 'M3', line: 'dual', title: '3 核 NPU 池、MPP 推流与 H1 排障', status: '已验收',
      goal: '完成 3 核 NPU 异步池保序、1N MPP 硬编推流与 4 号机硬解端到端 31.5m 长测。',
      problems: ['H1 Cacheable GEM 输入脏缓存行偶发异常', '1N libx264 软编吃满 144.2% CPU', 'MPP 1.5.0 销毁挂死'],
      topicLinks: [{ id: 't2', label: 'T2 Cache/H1' }, { id: 't3', label: 'T3 NPU 多核' }, { id: 't7', label: 'T7 MPP/RTSP' }],
      metricKeys: ['m3_3core_fps', 'm3_mpp_bitrate', 'm3_soak_31m'],
      debugStories: ['2×2 正交实验定位 H1 切到 uncached-dma32（50/50 零故障）；析构前 api->reset() 修复 DPB 销毁崩溃；硬编实测 4.804 Mbps。'],
      limitations: '单路视频端到端 15 FPS，未接入多路跟踪与告警上报。'
    },
    {
      id: 'm4', code: 'M4', line: 'dual', title: '多路边缘分析网关与 MQTT', status: '已验收',
      goal: '实现 4 路并发硬解、共享 3 核池、逐路 ByteTrack 与零依赖 POSIX MQTT 3.1.1。',
      problems: ['单路断流或 Broker 掉线可能拖垮全局', '多路共享 NPU 需背压准入'],
      topicLinks: [{ id: 't7', label: 'T7 流媒体/MQTT' }, { id: 't6', label: 'T6 故障隔离' }],
      metricKeys: ['m4_soak_21m'],
      debugStories: ['21 分钟 4 路并发 75,623 帧（59.9547 FPS），3,997 条 MQTT 100% 校验，单路断流不影响其余 3 路。'],
      limitations: '采用 1 真 + 3 回放模拟流；尚未做 A76 绑核与 12h 压测。'
    },
    {
      id: 'm5', code: 'M5', line: 'dual', title: '系统调优、IMX415 驱动与 12h 压测', status: '已验收',
      goal: '通过 perf 与绑核/FIFO 压低尾延迟，实机纠偏 IMX415 DTS，完成 12h 跨夜拷机。',
      problems: ['线程跨大小核漂移拉高 P99', '1N IMX415 2-lane→rkisp DTS 配置偏差', '需证明 12h 零泄漏'],
      topicLinks: [{ id: 't5', label: 'T5 perf/FIFO' }, { id: 't1', label: 'T1 IMX415' }, { id: 't6', label: 'T6 12h 稳态' }],
      metricKeys: ['m5_p99_config_c', 'soak_12h_fps', 'soak_12h_rss', 'soak_12h_mqtt'],
      debugStories: ['perf 定位 35.37% h264_nal_types；Config C（--pin-a76 --rt-prio 20）将 P99 从 170.5 压至 161.5 ms；12h RSS 第 5–12h 恒定 126,948 KiB。'],
      limitations: '12h 长测仍为 1 路真机 + 3 路模拟流；1N 结温样本偏高（中位 74.4°C）。'
    },
    {
      id: 'm6', code: 'M6', line: 'dual', title: 'INT8 量化精度回收与带宽画像', status: '已验收',
      goal: '建立零泄漏 COCO 500 评估工具 ev_eval，扫描 16 组量化配置与 DMC/NPU 频点。',
      problems: ['缺少权威板端 mAP 评估', '混合精度直觉能否无痛提点未验证'],
      topicLinks: [{ id: 't4', label: 'T4 量化/帕累托' }],
      metricKeys: ['m6_int8_map'],
      debugStories: ['cv::setNumThreads(0) 修复 TBB arena 泄漏；证实混合精度 output_ms 暴涨陷阱，保留 M2 INT8（37.498%, 9.20×）。'],
      limitations: '使用旧版 rknn-toolkit2/librknnrt v1.5.0；单板 v2.3.2 深化自 M7 开始。'
    },
    {
      id: 'm7', code: 'M7', line: 'single', title: '原生 NC1HWC2 零拷贝与掩码', status: '已验收（含 M11 校正）',
      goal: '在隔离 librknnrt v2.3.2 下去掉 outputs_get() 拷贝并实现 YOLOv8n-seg 三后端。',
      problems: ['INT8 score_sum 误放行 8036/8400 引发标量反转慢（16.717 ms）', '标量掩码 N=30 达 57.79 ms'],
      topicLinks: [{ id: 't2', label: 'T2 零拷贝' }, { id: 't4', label: 'T4 NC1HWC2' }, { id: 't5', label: 'T5 NEON' }],
      metricKeys: ['m7_out_sync', 'm7_3core_fps'],
      debugStories: ['NEON vld1q_s8+vmaxvq_s8 连续块扫将 post_p50 压至 1.415 ms；M11 B2 用 OpenCL DMA-BUF 将 seg N=30 进一步压至 1.361 ms。'],
      limitations: 'M11 复测校正：31 图 parity 仅作一致性校验，精度以 COCO 500 为准（见口径红线）。'
    },
    {
      id: 'm8', code: 'M8', line: 'single', title: 'ONNX 图手术 · ViT · DotProd', status: '已验收（含 M11 校正）',
      goal: '通过图手术消除无用分支，探索 CLIP 混合量化与 ARMv8.2 vdotq_s32 检索。',
      problems: ['ReduceMax 改写触发 NPU→CPU 回退（跌至 96.310 FPS）', 'CLIP 纯 INT8 余弦坍缩', 'FP32 50k 检索慢'],
      topicLinks: [{ id: 't4', label: 'T4 图手术/CLIP' }, { id: 't5', label: 'T5 DotProd' }],
      metricKeys: ['m8_6out_fps', 'm8_vec_50k', 'm11_coco500_map'],
      debugStories: ['裁剪 3 个预筛分支做 6-out 纯 NPU 达 158.227 FPS；M11 校正：CLIP 扩至 COCO 1k 后 hyb_norm 较 i8 仅 +0.6~0.7 pp（CI 重叠），见口径红线。'],
      limitations: '原 15 query CLIP 结果属小样本噪声，已由 M11 A2 校正。'
    },
    {
      id: 'm9', code: 'M9', line: 'single', title: 'SCM_RIGHTS IPC 与 RKLLM 扫频', status: '已验收（含 M11 校正）',
      goal: '打通跨进程 AF_UNIX SCM_RIGHTS dma-buf 共享并测绘隔离 librkllmrt v1.2.1。',
      problems: ['跨进程 1080P 传输需零拷贝 fd 传递', '缺少 W8A8 vs G128 与 DMC×NPU 响应数据'],
      topicLinks: [{ id: 't6', label: 'T6 IPC' }, { id: 't8', label: 'T8 Roofline' }],
      metricKeys: ['m11_ipc_hw', 'm11_ipc_cpu_y', 'm11_llm_dmc'],
      debugStories: ['G128 Prefill 折损 45–52%。M11 复测校正：作废对比 tmpfs_jpeg 的旧倍数，统一 shm_memcpy 双口径；并用 100 Hz DMC 校正 LLM 实测 15.840 GB/s（见口径红线）。'],
      limitations: '初版 IPC 基线与文件大小估算带宽均已在 M11 修正。'
    },
    {
      id: 'm10', code: 'M10', line: 'single', title: '无锁 FlightRecorder 与 QoS 原型', status: '已验收（含 M11 校正）',
      goal: '构建 POSIX Shm 无锁飞行记录仪、低开销 ev_probe 与异构共部署 QoS 框架。',
      problems: ['初版环形缓冲在 TSan 4×50k 回绕下有 data race', '/proc/stat 220.1 µs 使 50 Hz 探针超 1%'],
      topicLinks: [{ id: 't6', label: 'T6 无锁/TSan' }, { id: 't8', label: 'T8 QoS/方法论' }],
      metricKeys: ['m10_probe_cpu', 'm11_qos_policy_b'],
      debugStories: ['CAS+6×atomic 修复 TSan 竞态；分频把探针降至 0.7332% CPU。M11 复测校正：5× 重复 + Holm 表明显著有效的是核分区 policy_b（89.5%→29.5%），token 限流无显著改善（见口径红线）。'],
      limitations: '单次 60 s 实验结论已被 M11 A3 修正；Perfetto 合并存在 40k/94k 截断。'
    },
    {
      id: 'm11', code: 'M11', line: 'single', title: '科学复测：为什么我推翻了自己的 3 个结论', status: '已验收（方法论核心）',
      goal: '用大样本、重复实验、Holm 校正、100 Hz 硬件计数器和全量 ftrace 全面复核 M7–M10，并完成 Part B 收尾整改。',
      problems: ['单次实验与小样本容易制造假阳性结论', 'OpenCL DMA-BUF 裸 fd 键存在复用串缓存风险', '需要区分 DRAM 瓶颈与 NPU 侧访存通路瓶颈'],
      topicLinks: [{ id: 't8', label: 'T8 性能方法论' }, { id: 't2', label: 'T2 OpenCL LRU' }, { id: 't5', label: 'T5 4×A76 DMC' }],
      metricKeys: ['m11_coco500_map', 'm11_clip_1k_hybnorm', 'm11_qos_policy_b', 'm11_ipc_hw', 'm11_llm_dmc', 'm11_b2_opencl', 'm11_b3_vector_200k', 'm11_b4_ftrace'],
      debugStories: [
        '推翻 1（QoS）：5× 重复 + Holm 发现真正显著的是核分区（p_holm=3.5e-5），token 限流 p_holm=1.0。',
        '推翻 2（IPC）：补 shm_memcpy 双口径 + uncached 三级证据，区分 HW 所有权与 CPU 全 Y 读。',
        '推翻 3（LLM 带宽）：100 Hz DMC 实测 LLM 15.84 GB/s vs 同频 4×A76 24.99 GB/s，定位瓶颈在 NPU 侧通路；全量 94,402 行 ftrace 纠偏超时归因。'
      ],
      limitations: 'A6 无硬件功率传感器（SKIPPED）；B1 无 x86_64 Linux 导出 1-core .rkllm（BLOCKED，已备导出脚本与代码钩子）。'
    },
    {
      id: 'm12', code: 'M12', line: 'single', title: '事件驱动多模态网关与 30m 长测', status: '已验收',
      goal: '把 M7–M11 模块集成成单命令 YAML 启动的产品级常驻网关，补齐 9 段延迟、FD 审计、干扰检索、LLM 审计与 30m 长测。',
      problems: ['uncached NV12 上 CPU 裁剪缩略图慢', '退出快照多出 4 个 FD 需逐一定性', '0.5B LLM 是否真有信息增量及小库检索是否高估'],
      topicLinks: [{ id: 't2', label: 'T2 RGA ROI' }, { id: 't6', label: 'T6 FD 审计/长测' }, { id: 't7', label: 'T7 MPP 低延迟' }, { id: 't8', label: 'T8 9 段分解' }],
      metricKeys: ['m12_pipe_e2e', 'm12_infer_e2e', 'm12_vlm_optional', 'm12_rga_crop', 'm12_distractor_524', 'm12_soak_30m', 'm12_ctest'],
      debugStories: [
        'ss/strace 实证 4 个 FD（syslog/dma_heap/card1/rga）全为进程级单例，业务代码 0 泄漏。',
        '10 条 LLM 抽样 6/10 复述、2/10 幻觉（无增量），设为可选默认关闭（40.4× 提速至 98.75 ms）。',
        '混入 500 张互斥 COCO 干扰图后 Top-5 从 87.5% 降至 50.0%；4 个入侵 FP 逐条归因为 ID 切换与类别误检。'
      ],
      limitations: '回放视频由 COCO 静态图合成（-bf 0）；30m 长测 parent_rss +11.61 MiB 含 9.13 MiB 无界延迟 vector（已注明改进方案）。'
    }
  ];

  global.EV_LEARNING_PATH = EV_LEARNING_PATH;
  global.EV_TOPICS = EV_TOPICS;
  global.EV_MILESTONES_V2 = EV_MILESTONES_V2;
})(typeof window !== 'undefined' ? window : globalThis);
