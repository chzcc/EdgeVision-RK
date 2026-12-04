const milestones = [
  {
    id: 'M0',
    status: 'done',
    badge: '✅ 已验收',
    title: '环境验证与工程骨架',
    desc: '1N 接 IMX415 出图验帧、双板千兆直连、Modern CMake + Logger + ScopedTimer + FrameBuffer。',
    skills: 'Modern CMake · media-ctl / v4l2-ctl · DTS 拓扑 · RAII'
  },
  {
    id: 'M1',
    status: 'done',
    badge: '✅ 已验收',
    title: 'V4L2 采集与有界并发队列',
    desc: '纯 C++17 V4l2Camera（MPLANE + 4× DMA-BUF + eventfd）与 BoundedQueue 锁外析构，通过 ASan/LSan/TSan。',
    skills: 'Aliasing shared_ptr · weak_ptr · list::splice · sigtimedwait'
  },
  {
    id: 'M2',
    status: 'done',
    badge: '✅ 已验收（含 R1–R4）',
    title: 'RGA 零拷贝 + RKNN INT8 + NEON 闭环',
    desc: '鲁班猫 4 实测 RGA 直写 RKNN 共享缓冲 1.99 ms / 8.58% CPU（较 OpenCV 提速 5.97×）；perf 定位 NCHW Cache Miss 并用按通道连续 NEON 向量化将后处理 9.49 → 2.10 ms，单核 INT8 达 30.26 FPS。',
    skills: 'DMA-BUF 零拷贝 · DMA_BUF_IOCTL_SYNC · perf · ARM64 NEON · rknn_dup_context'
  },
  {
    id: 'M3',
    status: 'done',
    badge: '✅ 已验收（A · H1 · B · C）',
    title: '3核 NPU 异步池 + 1N 推流 + 4 号机 MPP 端到端闭环',
    desc: '全阶段闭环验收：Part A/H1 三核 120.245 FPS（50/50 零故障）；Part B 1N MPP DMA-BUF 硬编降 CPU 89.7%；Part C 双板 31.5 分钟长测 14.978 FPS（28,313 帧全画框 · 整板 CPU 6.867% · 三核 NPU ~9.7% · 板内 P50/P99 113.5/182.5 ms），4 号机 Release/ASan/TSan 7/7 全通过。',
    skills: 'rknn_dup_context · uncached-dma32 · MPP 硬解/硬编 · NV12 原地 OSD · RTSP/TCP'
  },
  {
    id: 'M4',
    status: 'done',
    badge: '✅ 已验收（Part A · B）',
    title: '多路边缘分析网关与 MQTT 告警闭环',
    desc: '1N 一真三录（/cam + /sim1..3 ~60 FPS）直连 4 号机四路硬解 + 共享 3 核 INT8 池 + 逐路 ByteTrack + 原地 OSD + 独立 MediaMTX + POSIX MQTT 3.1.1：21 分钟长测 75,623 帧（59.9547 FPS），3,997 条告警 100% 校验，双板 6 轮 CTest 10/10 全绿。',
    skills: 'ChannelInference 准入 · C++17 ByteTrack · WakePipe + poll · POSIX MQTT 3.1.1 · 故障隔离'
  },
  {
    id: 'M5',
    status: 'done',
    badge: '✅ 已验收（A · B · C 全项目结项）',
    title: '系统调优、IMX415 驱动与 12h 跨夜压测闭环',
    desc: 'Part A：PMU perf 揪出 35.37% h264_nal_types，A/B/C/D 矩阵选 Config C（--pin-a76 --rt-prio 20），单路对照证伪 NPU devfreq 假设，实锤 3→6 FD 归因与双板 11/11 全绿；Part B：1N 实机 DTS/media-ctl/V4L2 纠偏 IMX415 2-lane→rkisp→1-plane NV12；Part C：脱离 SSH 双板 12h 跨夜发布 2,592,094 帧（60.0003 FPS）、89,955 条 MQTT 100% 校验、RSS 平台零泄漏。',
    skills: 'PMU perf · A76 绑核/FIFO · 12h 跨夜拷机 · DTS / RKISP / IMX415'
  }
];

const edgeAiModules = [
  {
    id: 'MODULE 01 · ★★★★★',
    accent: 'core',
    statusClass: 'tag-done',
    statusText: '✅ 已细化精讲（见下方笔记）',
    title: '模型导出与计算图优化（ONNX / 算子融合）',
    desc: '打通算法交付的 .pt 权重到 NPU 友好计算图的第一关：已结合 export_yolov8_rknn.py 与 rknn_detector.cpp 拆透全部 4 个分点。',
    topics: [
      'PyTorch → ONNX（Opset / 静态 Shape）',
      'Netron 拆头切图（YOLOv8 9 输出）',
      'Conv + BN + SiLU 与 mean/std 融合',
      '常量折叠与 RepVGG 结构重参数化',
      '板端按 Shape 归组不绑张量名'
    ],
    projectLink: '对应本项目：scripts/export_yolov8_rknn.py & src/inference/rknn_detector.cpp'
  },
  {
    id: 'MODULE 02 · ★★★★★',
    accent: 'core',
    statusClass: 'tag-done',
    statusText: '✅ 核心已精讲上站（见下方专题 2）',
    title: 'INT8 量化压缩、校准与掉点排查（PTQ / 混合精度）',
    desc: '端侧提速近 5× 的头号手段：已结合 review-i8-dma.log 与 export_yolov8_rknn.py 拆透选型全景、仿射/对称非对称推导、Per-Channel 与项目 PTQ 全链路。',
    topics: [
      '选型漏斗：FP16 / PTQ / 混合精度 / QAT',
      '仿射量化实机手算 r=(q-zp)*s',
      '权重对称 + 激活非对称四项代数推导',
      'Per-Tensor vs Per-Channel 硬件取舍',
      'PTQ 校准对比（MinMax / KL / MMSE）',
      '下一步：accuracy_analysis / 混合精度 / QAT 细节'
    ],
    projectLink: '对应本项目：FP16(128.1ms) → INT8(25.9ms) 实测，复盘 20 图域偏移与 score_sum 放行 8,012 格成因'
  },
  {
    id: 'MODULE 03 · ★★★★★',
    accent: 'core',
    statusClass: 'tag-done',
    statusText: '✅ 已细化上站（见下方专题 3）',
    title: 'NPU 内存排布、零拷贝 I/O 与 Cache 同步',
    desc: '已结合 dma_heap.hpp 与 rknn_detector.cpp 拆透 NCHW/NHWC/NC1HWC2、三代零拷贝演进、pass_through 开关、Cache 一致性边界与 TRT 迁移。',
    topics: [
      'NCHW / NHWC / 瑞芯微 NC1HWC2 分块',
      '三代演进：inputs_set → create_mem → from_fd',
      'pass_through = 0 vs 1 透传边界',
      'uncached-dma32 + 逆序析构防泄漏',
      'RKNN ↔ TensorRT 底层概念迁移'
    ],
    projectLink: '对应本项目：M3 H1 切换 system-uncached-dma32 + from_fd，50/50 零故障 & 120.2 FPS'
  },
  {
    id: 'MODULE 04 · ★★★★★',
    accent: 'core',
    statusClass: 'tag-done',
    statusText: '✅ 已细化上站（见下方专题 4）',
    title: '多核 NPU 并发调度与端到端流水线保序',
    desc: '已结合 M3 Part A 120.2 FPS 实测拆透：单帧多核 vs 多实例独立绑核、Little\'s Law 延迟拆解、三级队列背压与 ReorderBuffer 窗口调参。',
    topics: [
      '单帧多核 CORE_0_1_2 vs 多实例 NpuPool',
      'rknn_dup_context + weight_owner 保活',
      'Little\'s Law：吞吐 FPS vs 尾延迟 P99',
      '三级队列：DropOldest / Block / 滑动窗口',
      'ASan 5/5 + TSan 2/2 + 50/50 零故障验证'
    ],
    projectLink: '对应本项目：M3 Part A 达 120.2 FPS（3.92×），详见 #m3-npu-pool 与下方专题 4'
  },
  {
    id: 'MODULE 05 · ★★★★★',
    accent: 'core',
    statusClass: 'tag-done',
    statusText: '✅ 已细化上站（见下方专题 5）',
    title: '前后处理算力卸载与 CPU 热点极致优化',
    desc: '已拆透 Amdahl 端侧木桶效应、数据驱动 perf 5 步调优 SOP、RGA3 卸载 + 16 位键值 NEON 向量化，以及 RK3588S A76 大核绑核与 SCHED_FIFO 策略。',
    topics: [
      'Amdahl 定律：为何 CPU 成 NPU 木桶短板',
      'perf record / report / annotate 5 步 SOP',
      'RGA3 硬件卸载 + 16 位键值 NEON 向量化',
      'RK3588S 异构大小核：A76 绑核防漂移',
      'SCHED_FIFO 实时调度与 P99 尾延迟控制'
    ],
    projectLink: '对应本项目：RGA 11.9→1.99ms + NEON 9.49→2.10ms，三核 120.2 FPS 仅占 0.9 核 CPU'
  },
  {
    id: 'MODULE 06 · ★★★☆☆',
    accent: 'optional',
    statusClass: 'tag-todo',
    statusText: '待展开讨论',
    title: '剪枝、蒸馏与硬件友好的工程取舍边界',
    desc: '部署岗不考从零写剪枝训练代码，但极爱考“硬件视角下的压缩取舍”——避免白剪通道或陷入低 ROI 重训练。',
    topics: [
      '非结构化稀疏剪枝为何 NPU 难加速',
      '结构化通道剪枝与 16/32 通道硬件对齐',
      '知识蒸馏（Logit / Feature 蒸馏）定位',
      '轻量化主干选型（Depthwise 访存瓶颈）',
      '端侧降延迟 5 步实战决策优先级'
    ],
    projectLink: '对应面试定位：作为算法协同与架构决策加分项，紧贴硬件对齐与 ROI 评估'
  }
];

const codeModules = [
  {
    layer: 'common',
    status: 'done',
    badge: 'M0/M1 ✅ 已验收',
    target: 'ev_common',
    title: '底层公共基建：零拷贝帧契约 + 有界并发队列',
    files: 'src/common/{frame_buffer,bounded_queue,dma_buf_sync,logger,scoped_timer}.hpp',
    desc: '零硬件依赖的纯 C++17 基础设施，统一全项目帧描述、线程安全背压、DMA-BUF Cache 同步与耗时埋点。',
    functions: [
      {
        sig: 'struct FrameBuffer { dma_fd, hor_stride, ver_stride, release_cb; }',
        note: '全链路唯一帧抽象，禁用拷贝，析构自动触发 release_cb 归还内核或缓冲池'
      },
      {
        sig: 'BoundedQueue<T>::push(T) / pop(T&) / stop()',
        note: '支持 DropOldest / Block 双策略；std::list::splice 锁内 O(1) 挪节点，锁外析构旧帧防死锁'
      },
      {
        sig: 'sync_dma_buf(int fd, std::uint64_t flags)',
        note: '封装 DMA_BUF_IOCTL_SYNC，在 CPU 写完/读前显式维护 DMA-BUF 缓存一致性'
      },
      {
        sig: 'ScopedTimer / EV_LOG_INFO / EV_LOG_ERROR',
        note: 'steady_clock RAII 作用域计时器与线程安全日志宏'
      }
    ],
    snippetTitle: '查看关键代码：BoundedQueue::push() 锁外析构（bounded_queue.hpp L26–L48）',
    snippet: `bool push(T item) {
    std::list<T> pending;
    pending.push_back(std::move(item));          // 1. 锁外分配节点
    {
        std::unique_lock<std::mutex> lock(mutex_);
        if (policy_ == OverflowPolicy::Block)
            not_full_.wait(lock, [this] { return stopped_ || items_.size() < capacity_; });
        if (stopped_) return false;
        items_.splice(items_.end(), pending);    // 2. 锁内 O(1) 转移所有权
        if (items_.size() > capacity_) {
            pending.splice(pending.end(), items_, items_.begin()); // 挤出最旧帧
            ++dropped_;
        }
    }                                            // 3. 解锁后 pending 析构，锁外触发 release_cb()
    not_empty_.notify_one();
    return true;
}`
  },
  {
    layer: 'capture',
    status: 'done',
    badge: 'M1 ✅ 已验收',
    target: 'ev_capture',
    title: 'Linux V4L2 采集层：MPLANE NV12 + DMA-BUF 导出',
    files: 'src/capture/{v4l2_camera.hpp,v4l2_camera.cpp,capture_demo.cpp}',
    desc: '脱离 OpenCV VideoCapture，直接与瑞芯微 rkisp 协商 1080P MPLANE NV12，支持 4 路 DMA-BUF 零拷贝导出与毫秒级优雅停机。',
    functions: [
      {
        sig: 'V4l2Camera::open() / start()',
        note: 'O_NONBLOCK|O_CLOEXEC 打开设备 → S_FMT 回读 stride → REQBUFS(4) → mmap + VIDIOC_EXPBUF → 首次 QBUF → STREAMON'
      },
      {
        sig: 'std::shared_ptr<FrameBuffer> V4l2Camera::grab(int timeout_ms)',
        note: '强引用保活 BufferPool + 锁外 poll(video_fd, wake_fd) → DQBUF → 坏帧即还 → Aliasing shared_ptr 绑定 weak_ptr 归还回调'
      },
      {
        sig: 'V4l2Camera::stop()',
        note: '写 eventfd 瞬时唤醒阻塞 poll → STREAMOFF；尚在下游的帧析构完毕后逆序 close(dma_fd) → munmap → close(fd)'
      }
    ],
    snippetTitle: '查看关键代码：HeldFrame 别名共享指针生命周期（v4l2_camera.cpp 核心模式）',
    snippet: `struct HeldFrame {
    std::shared_ptr<BufferPool> pool;  // 先声明 → 后析构，确保归还时 fd/mmap 仍存活
    FrameBuffer frame;                 // 后声明 → 先析构，触发 release_cb 归还 QBUF
};
auto held = std::make_shared<HeldFrame>();
held->pool = pool;
std::weak_ptr<BufferPool> weak_pool = pool;
held->frame.release_cb = [weak_pool, index]() noexcept {
    if (auto p = weak_pool.lock()) p->return_buffer(index);
};
return std::shared_ptr<FrameBuffer>(held, &held->frame); // 对外暴露纯 FrameBuffer 接口`
  },
  {
    layer: 'preprocess',
    status: 'done',
    badge: 'M2 ✅ 已验收',
    target: 'ev_preprocess',
    title: 'RK3588 RGA 2D 硬件预处理层：1.99 ms 零拷贝缩放',
    files: 'src/preprocess/{letterbox.hpp,rga_processor.hpp,rga_processor.cpp}',
    desc: '调用瑞芯微 librga (im2d) 硬件一次性完成 NV12→RGB888 色彩转换与等比缩放，支持直写 RKNN 共享 DMA-BUF 且复用 114 灰边。',
    functions: [
      {
        sig: 'LetterboxInfo make_letterbox(src_w, src_h, dst_w, dst_h)',
        note: '计算等比缩放因子 scale、resized_width/height 与居中偏移 pad_x/pad_y，供后处理精确反算原图坐标'
      },
      {
        sig: 'class RgaRgbTarget { invalidate_padding(); padding_fills(); }',
        note: '跟踪目标缓冲的几何参数与 pad 值，分辨率不变时仅填 1 次 114 灰边（padding_fills=1）'
      },
      {
        sig: 'RgaProcessor::letterbox_nv12_to_rgb(const FrameBuffer& src, RgaRgbTarget& target, LetterboxInfo& info)',
        note: '导入源/目标 DMA-BUF fd，单次硬件 improcess 完成 CSC + Resize，CPU 占用由 99.9% 降至 8.58%'
      }
    ],
    snippetTitle: '查看关键代码：RgaRgbTarget 灰边复用与借用目标接口（rga_processor.hpp）',
    snippet: `class RgaRgbTarget {
public:
    explicit RgaRgbTarget(const FrameBuffer& frame) : frame_(frame) {}
    void invalidate_padding() { padding_valid_ = false; }
    std::size_t padding_fills() const { return padding_fills_; }
private:
    friend class RgaProcessor;
    const FrameBuffer& frame_;      // 借用 RknnDetector::dma_input() 共享 DMA-BUF
    LetterboxInfo last_geometry_;   // 几何不变时不重复填充 114 灰边
    bool padding_valid_ = false;
    std::size_t padding_fills_ = 0;
};`
  },
  {
    layer: 'inference',
    status: 'done',
    badge: 'M2 ✅ 已验收',
    target: 'ev_postprocess',
    title: '纯 C++ YOLOv8 解码与 ARM64 NEON 向量化后处理',
    files: 'src/inference/{detection.hpp,yolo_postprocess.hpp,yolo_postprocess.cpp}',
    desc: '完全不依赖 RKNN SDK，支持 INT8/FP16/FP32 与 NCHW/NHWC；通过整数化门槛 + 按通道连续 16 位键值归约将耗时从 9.49 ms 压至 2.10 ms。',
    functions: [
      {
        sig: 'YoloPostProcess::run(const std::array<YoloHead, 3>& heads, const LetterboxInfo& lb, std::vector<Detection>& out)',
        note: '三尺度（80/40/20）联合解码：score_sum 一级初筛 → 分类最大分 → DFL 16-bin 回归 → Letterbox 反算 → 同类 NMS'
      },
      {
        sig: 'integer_threshold(const TensorView& tensor, float threshold)',
        note: '利用仿射量化单调性离线换算 INT8 整数门槛，并对边界做 dequantize 复核，避免对 121.8 万元素做浮点反量化'
      },
      {
        sig: 'reduce_i8_nchw_scores(scores, cells, best_scores_and_classes)',
        note: '外层遍历类别、内层连续扫 cell，将 (score+128)<<7 | (127-class_id) 打包进 uint16_t 触发 GCC 16B NEON 向量化 max'
      },
      {
        sig: 'decode_distance(boxes, cell, side)',
        note: '仅对过阈值的 ~41 个候选框反量化并执行数值稳定 Softmax(x - max) 期望积分'
      }
    ],
    snippetTitle: '查看关键代码：16 位打包键值 NEON 向量化归约（yolo_postprocess.cpp L89–L96）',
    snippet: `// 每个类别平面内存完全连续，内层归约被 GCC 自动向量化为 16 字节 NEON umax 指令
for (int class_id = 0; class_id < class_count; ++class_id) {
    const auto* plane = values + static_cast<std::size_t>(class_id) * cells;
    const int rank = class_rank_mask - class_id; // 同分优先保留更小 class_id
    for (std::size_t cell = 0; cell < cells; ++cell) {
        const auto key = static_cast<std::uint16_t>(((plane[cell] + 128) << class_bits) | rank);
        best[cell] = std::max(best[cell], key);
    }
}`
  },
  {
    layer: 'inference',
    status: 'done',
    badge: 'M2/M3A ✅ 已验收',
    target: 'ev_inference',
    title: 'RKNN NPU 推理引擎：uncached-dma32 零拷贝与多核权重共享',
    files: 'src/inference/{rknn_detector.hpp,rknn_detector.cpp,infer_demo.cpp} · src/common/dma_heap.hpp',
    desc: 'Pimpl + RAII 封装 RKNN Runtime，按 Shape 自动归组 6/9 输出；经 H1 升级从 system-uncached-dma32 分配输入并以 rknn_create_mem_from_fd 导入，彻底根治多核缓存一致性。',
    functions: [
      {
        sig: 'RknnDetector::init() / init_from(const RknnDetector& primary, int core_mask)',
        note: '主实例 rknn_init() 加载模型；副实例调用 rknn_dup_context() 绑定新核，并通过 shared_ptr<const Impl> weight_owner 延长主权重生命周期'
      },
      {
        sig: 'allocate_dma_heap("/dev/dma_heap/system-uncached-dma32") → rknn_create_mem_from_fd()',
        note: '绕开旧 Cacheable GEM 脏缓存行污染；析构严格逆序 rknn_destroy_mem → munmap → close(fd) → rknn_destroy'
      },
      {
        sig: 'RknnDetector::infer_dma_input(lb, out, timings) / infer(...)',
        note: '执行 rknn_run → rknn_outputs_get(INT8 保留整数 want_float=0) → OutputLease RAII 释放 → 分段计时含 RKNN_QUERY_PERF_RUN'
      }
    ],
    snippetTitle: '查看关键代码：uncached-dma32 分配导入与严格逆序析构（rknn_detector.cpp L76–L87, L194–L228）',
    snippet: `// 1. 优先从 uncached DMA heap 分配并导入 RKNN（彻底避开 Cacheable GEM 脏行回写）
constexpr std::array<const char*, 2> heaps{
    "/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached"};
state->input_mem = rknn_create_mem_from_fd(ctx, frame.dma_fd, frame.virt_addr, bytes, 0);
rknn_set_io_mem(ctx, state->input_mem, &attr);
// 2. ~Impl() 严格逆序销毁（10 轮启停 FD 恒定 6，device+inode 核验映射释放）
if (input_mem) rknn_destroy_mem(context, input_mem);
if (input_frame.dma_fd >= 0) { munmap(input_frame.virt_addr, input_frame.size); close(input_frame.dma_fd); }
if (context != 0) rknn_destroy(context);`
  },
  {
    layer: 'inference',
    status: 'done',
    badge: 'M3 Part A ✅ 120.2 FPS',
    target: 'ev_npu_pool',
    title: '三核 NPU 异步并发池与滑动窗口乱序重排器（3.92× 加速）',
    files: 'src/inference/{npu_pool.hpp,npu_pool.cpp,npu_pool_rknn.cpp,reorder_buffer.hpp,reorder_buffer.cpp}',
    desc: '实测从单核 30.5 FPS 飙升至三核 120.2 FPS（跳帧 0，50/50 启动零故障）：3 个 Worker 独占 RGA3 + uncached-dma32 输入，输出经 ReorderBuffer 严格按 frame_id 保序。',
    functions: [
      {
        sig: 'NpuPool::start(const RknnDetectorConfig&, const FrameBuffer& initial_frame)',
        note: '核 0 主加载、核 1/2 init_from 共享权重，启动前首帧串行 Prime 预热各输入缓冲，随后 3 线程无锁并行推理'
      },
      {
        sig: 'NpuPool::submit(shared_ptr<const FrameBuffer>) / pop(InferenceResult&) / stop()',
        note: '输入有界阻塞队列 + 3 工作线程并发消费；结果保留 frame 强引用延续上游租约；stop() 按拒收→排空→join→close 优雅收尾'
      },
      {
        sig: 'ReorderBuffer::push(result) / pop(out) / advance() / close()',
        note: 'std::map<frame_id, InferenceResult> 暂存乱序结果，满足 next_ 立即吐出；newest - next_ >= window_ 自动跳号，take() 锁外移动释放'
      }
    ],
    snippetTitle: '查看关键代码：三核绑定、首帧串行 Prime 与共享权重装配（npu_pool_rknn.cpp L35–L68）',
    snippet: `bool NpuPool::start(const RknnDetectorConfig& config, const FrameBuffer& initial_frame) {
    constexpr std::array<int, 3> masks{RKNN_NPU_CORE_0, RKNN_NPU_CORE_1, RKNN_NPU_CORE_2};
    for (std::size_t i = 0; i < masks.size(); ++i) {
        auto w = std::make_shared<RknnWorker>(worker_config);
        const bool ok = (i == 0) ? w->detector.init() : w->detector.init_from(workers[0]->detector, masks[i]);
        if (!ok) return false;
        w->target.emplace(*w->detector.dma_input());
        workers[i] = std::move(w);
    }
    for (std::size_t i = 0; i < masks.size(); ++i) {
        LetterboxInfo lb;
        if (!workers[i]->rga.letterbox_nv12_to_rgb(initial_frame, *workers[i]->target, lb)) return false; // 串行 Prime
        processors[i] = [w = std::move(workers[i]), m = masks[i]](const FrameBuffer& f, InferenceResult& r) {
            r.core_mask = m; return w->infer(f, r);
        };
    }
    return start(std::move(processors));
}`
  },
  {
    layer: 'stream',
    status: 'done',
    badge: 'M3 Part B ✅ 已验收',
    target: 'ev_ipc + ev_encoder',
    title: '1N 前端 MPP 硬编与 RTSP/TCP 推流端（CPU 降 89.7%）',
    files: 'src/codec/{mpp_encoder.{hpp,cpp},h264_packet.hpp} · src/stream/rtsp_publisher.{hpp,cpp} · src/ipc/ipc_main.cpp',
    desc: 'V4l2Camera 导出 DMA-BUF 经 mpp_buffer_import 零拷贝导入 MPP 硬编（GOP=15、has_b_frames=0、每 IDR 附带 SPS/PPS），RtspPublisher 推送至 MediaMTX /cam 并支持断流退避重连与 closelog() FD 清零。',
    functions: [
      {
        sig: 'MppEncoder::encode(const FrameBuffer& frame, std::vector<H264Packet>& out)',
        note: '支持 DMA-BUF 导入与虚址回退；MPP_ENC_GET_HDR_SYNC 取参数集写 extradata，1N 900 帧实测 CPU 14.80%（较 x264 144.22% 降 89.7%）'
      },
      {
        sig: 'RtspPublisher::publish() / reconnect_on_idr()',
        note: '写失败时释放会话并退避重连，严格等待带 SPS/PPS 的 IDR 关键帧恢复发送（实测约 3s 恢复 15.00 FPS）'
      },
      {
        sig: 'ipc_main.cpp: 析构流水线 → closelog()',
        note: '解决 MPP 日志初始化遗留 /dev/log socket 导致的 ipc_fds 8→9 假象，复验 FD 8→8 零泄漏'
      }
    ],
    snippetTitle: '查看关键代码：等待带 SPS/PPS 的 IDR 与参数集规范化（rtsp_publisher.cpp / mpp_encoder.cpp）',
    snippet: `// MppEncoder 配置每 IDR 自动输出 SPS/PPS，关闭 B 帧减少随机接入与重排延迟
cfg_set_s32(cfg, "rc:gop", 15);
cfg_set_s32(cfg, "h264:profile", 66); // Constrained Baseline (has_b_frames = 0)
mpi->control(ctx, MPP_ENC_SET_HEADER_MODE, &header_mode_each_idr);
// RtspPublisher 断流重连后先等首个 IDR，再重新 ANNOUNCE/SETUP/RECORD 推流`
  },
  {
    layer: 'stream',
    status: 'done',
    badge: 'M3 Part C ✅ 已验收',
    target: 'edge_vision + ev_osd',
    title: '4 号机硬件解码、RGA3 副本保护与原地 NV12 OSD 闭环',
    files: 'src/stream/rtsp_source.* · src/codec/mpp_decoder.* · src/output/osd_drawer.* · src/pipeline/{stream_main.cpp,stream_metrics.hpp}',
    desc: 'RtspSource 等参数集与 IDR → MppDecoder 外部 DRM 池（1920×1088 存储对齐 + 析构前 api->reset 刷 DPB）→ NpuPool 三核推理 → RGA3 复制隔离 P 帧参考面 → DMA_BUF_IOCTL_SYNC 原地画 NV12 框 → MppEncoder 重编码发布。',
    functions: [
      {
        sig: 'MppDecoder::~Impl(): if (initialized) api->reset(ctx); mpp_destroy(ctx);',
        note: '先在解码线程仍存活时刷新 H.264 DPB，再销毁上下文；FrameLease 同时保活解码器与外部 24 块 DRM 缓冲组'
      },
      {
        sig: 'RgaProcessor::copy_nv12() → OsdDrawer::draw(const FrameBuffer&, ...)',
        note: '零 OpenCV/FreeType 依赖：保护 DPB 后按 hor_stride × ver_stride 定位 UV、5×7 点阵白字直写 Y 平面（0.5 ms P50）'
      },
      {
        sig: 'StreamMetrics (0.5 ms 分桶直方图 + 450 ms 过期丢弃)',
        note: '31.5 分钟连续发布 28,313 帧全画框（0 推理/保序丢帧），板内端到端 P50 113.5 ms / P99 182.5 ms'
      }
    ],
    snippetTitle: '查看关键代码：RGA3 隔离 DPB + 原地 NV12 OSD 同步与绘制（stream_main.cpp / osd_drawer.cpp）',
    snippet: `// 1. 有框时先 RGA3 复制到独立 uncached DMA-BUF 避开 P 帧 DPB 参考面（无框直用原帧）
if (annotated) {
    encoder_frame = surface.prepare(*frame);
    if (!encoder_frame || !rga.copy_nv12(*frame, *encoder_frame)) throw std::runtime_error("OSD copy failed");
    osd.draw(*encoder_frame, result.detections); // 内部按 stride 定位 UV 并用 DMA_BUF_IOCTL_SYNC 同步
}
encoder->encode(*encoder_frame, packet);
frame.reset();`
  },
  {
    layer: 'inference',
    status: 'done',
    badge: 'M4 ✅ 多路跟踪与准入',
    target: 'ev_tracking + ChannelInference',
    title: '纯 C++17 ByteTrack 多目标跟踪与逐路背压路由',
    files: 'src/tracking/byte_tracker.{hpp,cpp} · src/pipeline/gateway_inference.hpp',
    desc: '零 OpenCV/Eigen 依赖的 8 维常速 Kalman + 精确匈牙利算法 + 高低分二阶段关联，配合 ChannelInference 按路限 4 帧在途、满额仅舍弃本路新帧且不制造缺口。',
    functions: [
      {
        sig: 'ByteTracker::update(const std::vector<Detection>&)',
        note: '前两帧观测初始化速度及方差 (Var=2R, Cov=R) 修复早交叉串号；高分先匹配、低分续轨、同类门控'
      },
      {
        sig: 'ChannelInference::submit(pool, frame) / InferenceChannels::route()',
        note: 'atomic *in_flight_ >= 4 非阻塞背压丢帧（不分配推理 ID），按 channel_id 路由回各自 ReorderBuffer'
      },
      {
        sig: 'Tracker & Gateway CTest (test_tracker · test_gateway)',
        note: '覆盖 crossing(34)/(104) 逐帧 ID 断言、ch2 饱和/ch9 有序/ch15 空源与迟到租约归零'
      }
    ],
    snippetTitle: '查看关键代码：逐路 4 帧在途配额与 Lease RAII（gateway_inference.hpp L20–L58）',
    snippet: `bool ChannelInference::submit(NpuPool& pool, std::shared_ptr<const FrameBuffer> frame) {
    if (!frame) return false;
    if (*in_flight_ >= capacity) { ++backpressure_drops_; return true; } // 满 4 帧只丢本路新帧
    auto lease = std::make_shared<Lease>(std::move(frame), in_flight_); // 构造 ++*slots，析构 --*slots
    lease->view.frame_id = next_;
    lease->view.channel_id = id_;
    if (!pool.submit(std::shared_ptr<const FrameBuffer>(lease, &lease->view))) return false;
    ++next_; // 只有准入帧才消耗序号，拒收绝不制造保序缺口
    return true;
}`
  },
  {
    layer: 'stream',
    status: 'done',
    badge: 'M4 ✅ 异步 MQTT 3.1.1',
    target: 'ev_mqtt',
    title: '纯 POSIX TCP MQTT 3.1.1 客户端与冷却去重异步上报器',
    files: 'src/output/mqtt_client.{hpp,cpp} · src/output/mqtt_reporter.{hpp,cpp}',
    desc: '不引入 libmosquitto 强耦合：自研 MQTT 3.1.1 clean session / QoS 0 / 心跳 / 指数退避重连客户端，与视频消费线程以有界 DropOldest(256) 队列 + WakePipe/poll 解耦。',
    functions: [
      {
        sig: 'MqttReporter::report(ch, frame_id, ts_us, active, removed)',
        note: '热路径仅短锁拷贝轨迹摘要，按 (channel_id, track_id) 触发 track_new / 5,000ms track_active / track_lost'
      },
      {
        sig: 'WakePipe + ::poll() (替换 std::condition_variable::wait_until)',
        note: '绕开 4 号机 GCC 10.2 旧 libtsan wait_until 误报；停机立醒、退避不被误打断，6 轮 MQTT 单测 FD 恒 5→5'
      },
      {
        sig: 'Broker 故障隔离实测（停机 18.229s）',
        note: '四路视频保持 14.96–15.02 FPS 不断流，重启自动重连续发 134 条；21 分钟长测 3,997/3,997 JSON 校验通过'
      }
    ],
    snippetTitle: '查看关键代码：异步上报事件Schema与非阻塞提交接口（mqtt_reporter.hpp & mqtt-json.log）',
    snippet: `// 消费线程只短临界区入队（默认 capacity=256 DropOldest，不阻塞编码/推流）
mqtt.report(channel.id, frame_id, timestamp_us, tracks, tracker.removed());
// 输出至 edgevision/alerts（ev.alert.v1，21 分钟 3,997/3,997 合法）：
// {"schema":"ev.alert.v1","event":"track_new","channel_id":3,"frame_id":1,"track_id":1,"class_name":"person","score":0.9087}`
  },
  {
    layer: 'tooling',
    status: 'done',
    badge: 'M1–M5 ✅ 11 套全绿',
    target: 'scripts + 11 CTest',
    title: '离线转换 / 12h 脱离监督器与双板 6 轮 11/11 自动化门禁',
    files: 'scripts/{export_yolov8_rknn.py,m4_1n_sim_streams.sh,m5_12h_soak.py} · tests/test_*.cpp',
    desc: '新增 A76 绑核与 FIFO 回退校验（test_stream_tuning）共 11 套 CTest，双板 Release / ASan(-fno-pie) / Full TSan 全部 11/11 通过、0 警告，另加实流 ASan 零诊断。',
    functions: [
      {
        sig: 'validate_onnx() → prepare_calibration() → convert()',
        note: '强校验 640×640 与 6/9 分头输出、校准图按 SHA-256 去重并复用 114 灰边、原子落盘 FP16/INT8 + manifest'
      },
      {
        sig: 'm5_12h_soak.py (start / status / stop · O_CREAT|O_EXCL flock)',
        note: '脱离 SSH 托管 4 路与 1N 供流、单调时钟 43,200/43,500s 定时、逐秒采 RSS/FD/温度/频率，修复多 FFmpeg 发现'
      },
      {
        sig: '11 CTest 矩阵：Release / ASan(-fno-pie) / Full TSan 双板 11/11',
        note: '含 test_stream_tuning 非 root SCHED_FIFO EPERM 回退核验，及 4 号机 20s / 1N 72.7s 实流 ASan 零报错'
      }
    ],
    snippetTitle: '查看关键代码：1N 零重编模拟流与双板脱离监督器退场逻辑（m5_12h_soak.py / CMakeLists.txt）',
    snippet: `# 4 号机 43,200.0004s、1N 43,500.0006s 脱离 SSH 定时协同退场：
#   1N 预算比 4 号机长 300s，确保 4 号机先优雅停机 (DISCONNECT + SIGTERM ~0.37s)，1N 后收尾。
# 全套 11 CTest：common, queue, postprocess, reorder, npu_pool, h264, osd, tracker, gateway, mqtt, stream_tuning`
  },
  {
    layer: 'future',
    status: 'done',
    badge: 'M5 ✅ 调优 · 驱动 · 12h 闭环',
    target: 'thread_scheduling + IMX415',
    title: 'M5 闭环模块：CPU4–7 绑核/FIFO 调优、IMX415 实机驱动考证与 12h 拷机',
    files: 'src/common/thread_scheduling.{hpp,cpp} · src/pipeline/stream_options.{hpp,cpp} · docs/IMX415_DRIVER_NOTES.md',
    desc: '完成 PMU perf（35.37% h264_nal_types）、A/B/C/D 矩阵选 Config C、NPU devfreq 对照证伪、3→6 FD 实锤、1N 2-lane/rkisp/1-plane NV12 驱动笔记，及 12 小时 259 万帧稳态结项。',
    functions: [
      {
        sig: 'affinity_mask(ThreadRole, online_cpus) → configure_current_thread()',
        note: '热线程 (Inference/ChannelOutput) 绑 CPU4–7 A76 (0xf0) + SCHED_FIFO 20；Ingest/MQTT 留 CPU0–3 (0x0f)'
      },
      {
        sig: 'IMX415 (builtin) → 2-lane csi2-dphy0 → rkisp_mainpath (/dev/video0)',
        note: '纠正 4-lane/rkcif/NM12 纸面假设：实板启用 2-lane RAW10，MPLANE 输出 1 平面连续 NV12 (3,110,400B)'
      },
      {
        sig: 'M5 12h Soak：2,592,094 帧 (60.0003 FPS) · 89,955 MQTT · RSS 平台',
        note: '4 RSS Hour 5–12 恒 126,948 KiB (FD=179)，1N 恒 29,228 KiB (FD=22)；保留 1N 微降频与 M2 R5 校准 [?] 边界'
      }
    ],
    snippetTitle: '查看核心源码：热线程 A76 绑核与 SCHED_FIFO 配置策略（thread_scheduling.hpp L5–L24）',
    snippet: `enum class ThreadRole { Ingest, Mqtt, Inference, ChannelOutput };
constexpr bool hot_thread(ThreadRole role) {
    return role == ThreadRole::Inference || role == ThreadRole::ChannelOutput;
}
constexpr unsigned affinity_mask(ThreadRole role, long online_cpus) {
    if (online_cpus < 8) return 0;      // 少于 8 核安全跳过，避免错绑
    return hot_thread(role) ? 0xf0 : 0x0f; // A76 大核 (CPU4–7) vs A55 小核 (CPU0–3)
}`
  }
];

const captureSteps = [
  {
    phase: '启动前准备',
    short: '信号屏蔽与启动',
    title: 'Step 1 · 线程创建前屏蔽 SIGINT / SIGTERM',
    ref: 'src/capture/capture_demo.cpp (L244–L253)',
    calls: 'pthread_sigmask(SIG_BLOCK, {SIGINT, SIGTERM}) → run(options, signals)',
    why: '先在主线程屏蔽退出信号，后续创建的采集/消费线程会自动继承屏蔽字；主线程在循环里通过 sigtimedwait() 同步收信号，再在普通上下文中安全调用 queue.stop() 与 camera.stop()，彻底避开信号处理函数（async-signal-safe）里不能加 mutex 的大坑。',
    edge: '如果直接写 signal(SIGINT, handler) 并在 handler 里写日志或操作 mutex，压测时极易触发死锁或内存损坏。'
  },
  {
    phase: 'PHASE 1 · open()',
    short: '打开设备与格式协商',
    title: 'Step 2 · open() + QUERYCAP + VIDIOC_S_FMT 回读校验',
    ref: 'src/capture/v4l2_camera.cpp (L98–L172)',
    calls: '::open(O_RDWR | O_NONBLOCK | O_CLOEXEC) → xioctl(QUERYCAP) → xioctl(S_FMT)',
    why: 'O_NONBLOCK 保证 DQBUF 无帧时立刻返回 EAGAIN 而不卡死；O_CLOEXEC 防止子进程意外继承设备 fd。通过 device_caps 确认支持 STREAMING 后，优先尝试 MPLANE NV12（兼容瑞芯微 rkisp），失败再回退单平面。',
    edge: 'V4L2 的 S_FMT 是“协商”而非命令——驱动可能静默修改宽、高或 bytesperline！代码严格回读实际尺寸并校验 stride >= width 且 sizeimage >= stride * height * 3 / 2。'
  },
  {
    phase: 'PHASE 1 · open()',
    short: '缓冲池映射与导出',
    title: 'Step 3 · eventfd + REQBUFS(4) + QUERYBUF/mmap/EXPBUF + 首次 QBUF',
    ref: 'src/capture/v4l2_camera.cpp (L174–L249, L303–L319)',
    calls: 'eventfd(0, EFD_CLOEXEC|EFD_NONBLOCK) → REQBUFS(4) → 4×[QUERYBUF → mmap → EXPBUF] → 4×QBUF',
    why: '在局部 shared_ptr<BufferPool> 上完成全套准备，最后才 pool_ = std::move(pool) 发布；4 块 MMAP 缓冲分别导出 DMA-BUF fd 并全部提前 QBUF 入内核队列，满足 ISP 开流前至少持有空缓冲的要求。',
    edge: '强异常安全与优雅降级：① prepare() 任意一步失败，局部 pool 析构自动关闭已打开 fd 并 munmap；② 若驱动不支持 VIDIOC_EXPBUF，仅打印告警并降级用 MMAP 虚拟地址读帧。'
  },
  {
    phase: 'PHASE 2 · start()',
    short: '启动硬件流与线程',
    title: 'Step 4 · VIDIOC_STREAMON 开流并启动双线程流水线',
    ref: 'src/capture/v4l2_camera.cpp (L321–L339) & capture_demo.cpp (L159–L197)',
    calls: 'xioctl(fd, VIDIOC_STREAMON, &type) → FrameQueue(buffer_count - 2) → async(consumer/producer)',
    why: 'open() 与 start() 拆开，确保只有硬件开流成功后才分配队列和拉起工作线程。队列容量固定为 buffer_count - 2（4-2=2），保证 1 块在消费、最多 2 块在队列、至少 1 块留在内核给 ISP DMA 写入。',
    edge: 'start() 会检查 pool_->stopped：一旦停流，禁止对同一个 BufferPool 直接重开，避免旧帧释放回调与新流状态冲突。'
  },
  {
    phase: 'PHASE 3 · grab()',
    short: '锁外 poll 与双检锁',
    title: 'Step 5 · 强引用保活 + 锁外 poll(video_fd, wake_fd) + 持锁重查',
    ref: 'src/capture/v4l2_camera.cpp (L341–L382)',
    calls: 'pool = pool_; → ::poll({{fd, POLLIN}, {wake_fd, POLLIN}}, 2, 200ms) → lock(pool->mutex)',
    why: '先拷贝一份局部 shared_ptr<BufferPool> 再锁外 poll，既不会长时间霸占 mutex 阻塞帧归还（QBUF），又能确保即便另一线程调用 stop() 交出 pool_，正在 poll 的 fd 也不会被提前 close()。',
    edge: '分支处理精细：超时 / EINTR / wake_fd 触发都安全返回空指针；poll 返回 POLLERR|POLLHUP|POLLNVAL 则判定设备异常，立即 stop_locked() 关流。'
  },
  {
    phase: 'PHASE 3 · grab()',
    short: 'DQBUF 与坏帧兜底',
    title: 'Step 6 · VIDIOC_DQBUF 取帧、坏帧即还与 HeldFrame 异常安全封装',
    ref: 'src/capture/v4l2_camera.cpp (L384–L452)',
    calls: 'xioctl(DQBUF) → 校验 FLAG_ERROR/bytesused/offset → make_shared<HeldFrame> → aliasing shared_ptr',
    why: '通过 xioctl 自动重试被信号打断的 DQBUF；确认无坏帧标志且长度足够后，构造 HeldFrame{pool, frame} 并用别名 shared_ptr<FrameBuffer>(held, &frame) 对外暴露，填 steady_clock 时间戳与 weak_ptr 归还回调。',
    edge: '三重防泄漏：① 遇到坏帧/短帧立刻 return_buffer_locked(index) 归还驱动；② 若 data_offset≠0，dma_fd 置 -1 降级为 virt_addr+offset；③ try/catch 包裹构造，一旦抛异常必先 QBUF 归还槽位。'
  },
  {
    phase: 'PHASE 4A · 帧流转与归还',
    short: '零拷贝入队与 QBUF',
    title: 'Step 7 · BoundedQueue 传递句柄，末引用析构自动 QBUF 复用',
    ref: 'src/capture/capture_demo.cpp (L135–L186) & bounded_queue.hpp (L26–L66)',
    calls: 'queue.push(std::move(frame)) → queue.pop(frame) → dump_frame() → frame.reset() → QBUF',
    why: '生产与消费线程之间只传递 shared_ptr<FrameBuffer>，像素全程停留在原 V4L2 缓冲中（0 拷贝）。消费完调 frame.reset()（或队列满被 DropOldest 在锁外析构），触发 ~FrameBuffer() → release_cb() → QBUF 回到内核。',
    edge: '存图时 dump_frame() 严格按 hor_stride 逐行写 width 字节并跳过对齐填充，UV 从 stride * ver_stride 处读 height/2 行，换分辨率也不花屏。'
  },
  {
    phase: 'PHASE 4B · stop() 停机',
    short: '优雅停机与逆序清理',
    title: 'Step 8 · eventfd 瞬时唤醒 + STREAMOFF + ~BufferPool 严格逆序回收',
    ref: 'src/capture/v4l2_camera.cpp (L86–L96, L268–L281, L463–L471)',
    calls: 'queue.stop() → camera.stop() → eventfd_write(wake_fd, 1) → STREAMOFF → ~BufferPool()',
    why: 'stop() 移出 camera.pool_ 后持 pool->mutex 置 streaming=false、写 wake_fd 唤醒阻塞中的 poll()（实测 27ms 内退出）并关流。消费者排空队列里已有帧后，最后一帧析构才会释放 HeldFrame::pool，触发 ~BufferPool()。',
    edge: '严格逆序清理顺序：先 stop_locked() → buffers.clear()（先 close(dma_fd) 再 munmap）→ close(wake_fd) → close(video_fd)，板端实测进程 FD 严格 4 → 4 零泄漏。'
  }
];

const rgaSteps = [
  {
    phase: 'STEP 1 · 防御校验',
    short: '16px 对齐与边界',
    title: 'Step 1 · NV12 偶数约束、16 像素行对齐与双平面容量校验',
    ref: 'src/preprocess/rga_processor.cpp (L34–L61)',
    calls: 'check(wstride % 16 == 0 && dst.hor_stride % 16 == 0 && src.size >= Y + Y/2)',
    why: 'RGA 硬件 DMA 突发读写要求 hor_stride 严格 16 像素对齐，且 YUV420 (NV12) 的 UV 平面宽高都是 Y 的一半，故宽、高、ver_stride 必须全为偶数；前置校验 Y + UV 总字节数防硬件 DMA 越界。',
    edge: '最经典花屏根因：hor_stride 错会导致每行错位出现斜条纹；ver_stride 错（如 1080 误填 1088）会让 UV 起点偏移多出 1920×8 = 15,360 字节，直接半屏绿/紫偏色！'
  },
  {
    phase: 'STEP 2 · 几何计算',
    short: 'Letterbox 精确缩放',
    title: 'Step 2 · 等比缩放计算 + 记录取整后 resized_w/h',
    ref: 'src/preprocess/letterbox.hpp (L22–L39) & rga_processor.cpp (L63)',
    calls: 'make_letterbox(1920, 1080, 640, 640) → scale=1/3, resized=640×360, pad=(0, 140)',
    why: '保持原始长宽比避免目标被压扁失真；1080P 等比缩成 640×360 居中放入 640×640，上下各留 140 行 114 灰边。同时显式保存 lround 取整后的 resized_width/height，供后处理用实际比例反算原图坐标。',
    edge: '如果只用浮点 nominal scale 反算而非 resized_width / src_width，遇到非整除分辨率时边缘检测框会出现亚像素漂移。'
  },
  {
    phase: 'STEP 3 · 描述与预检',
    short: '零拷贝绑定与 BT601',
    title: 'Step 3 · wrapbuffer_fd_t 零拷贝封装 + BT601_FULL + imcheck()',
    ref: 'src/preprocess/rga_processor.cpp (L64–L80)',
    calls: 'wrapbuffer_fd_t(dma_fd, ..., RK_FORMAT_YCbCr_420_SP / RGB_888) → color_space_mode=BT601_FULL → imcheck()',
    why: '源和目标只要带有效 dma_fd 就直接走零拷贝描述符，否则无感回退 virtualaddr_t；显式设置 IM_YUV_TO_RGB_BT601_FULL 匹配 1N IMX415 吐出的全量程 [0..255] NV12，并用 imcheck() 提前拦下硬件不支持的矩形参数。',
    edge: '若漏配 BT601_FULL 默认走 Limited Range [16..235]，整张输入图发白偏灰，直接拉低模型置信度；排查时务必先导出 RGA 中间 RGB 图做二分定位。'
  },
  {
    phase: 'STEP 4 · 灰边复用',
    short: '首帧同步填灰 =1',
    title: 'Step 4 · RgaRgbTarget 灰边复用 + DMA_BUF_IOCTL_SYNC 刷 Cache',
    ref: 'src/preprocess/rga_processor.cpp (L82–L126) & dma_buf_sync.hpp (L11–L18)',
    calls: 'if (!same_padding) { sync_dma_buf(START|WRITE) → memset(114) → fence(seq_cst) → sync_dma_buf(END|WRITE) }',
    why: '① 稳定分辨率下上下 140 行 114 灰边每帧不变，仅首帧填一次（实测 padding_fills=1）；② RKNN 分配的共享缓冲物理地址可能 >4 GiB，调 RGA2 imfill 会报 MMU 越界，故利用共享映射 virt_addr 由 CPU 仅填灰边条带，并用 DMA_BUF_IOCTL_SYNC 把 Cache 刷回 DDR。',
    edge: '若 CPU memset 后不调 DMA_BUF_IOCTL_SYNC，新灰边滞留在 L1/L2 Cache 中，NPU 直接从 DDR 读到的会是随机脏数据；外部若改写过目标缓冲需调用 target.invalidate_padding()。'
  },
  {
    phase: 'STEP 5 · 核心调度',
    short: '锁定 RGA3 64位核',
    title: 'Step 5 · 显式锁定 IM_SCHEDULER_RGA3_CORE0 | RGA3_CORE1',
    ref: 'src/preprocess/rga_processor.cpp (L127–L132)',
    calls: 'if (dst.dma_fd >= 0) options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;',
    why: 'RK3588S 拥有 2 个 64 位寻址的 RGA3 核和 1 个仅支持 32 位地址（≤4 GiB）的 RGA2 核。当输出指向 RKNN DMA-BUF 时，显式把任务限定在 RGA3 核上，既杜绝 >4G 地址报错，也避免 RGA2 与 RGA3 之间的细微缩放差异。',
    edge: '在 8 GB / 16 GB 内存板卡上，仅靠偶发测试可能恰好分配到 4 GiB 以下物理页而掩盖问题；锁定 RGA3 才能保证长时拷机和 M3 三核多缓冲 100% 稳定。'
  },
  {
    phase: 'STEP 6 · 硬件直写',
    short: 'improcess 同步落盘',
    title: 'Step 6 · improcess(IM_SYNC) 一步完成 CSC + 缩放直写 RKNN 输入',
    ref: 'src/preprocess/rga_processor.cpp (L133–L143) & npu_pool_rknn.cpp (L17–L26)',
    calls: 'improcess(input, output, {}, input_rect, {0,140,640,360}, ..., &options, IM_SYNC)',
    why: '单次硬件 DMA 任务同时完成 NV12→RGB888 色彩转换、1920×1080→640×360 缩放并直写进共享输入缓冲中间区域，耗时仅 1.990 ms（CPU 8.58%）；IM_SYNC 确保写完 DDR 再返回给 rknn_run()，且在 M3 中可由 3 个 NPU Worker 各自独占 RgaRgbTarget 无锁并发。',
    edge: '验收切忌只拿单图死循环——必须像 M2 那样用同一共享缓冲交替写入「实拍帧 → 纯灰帧 → 实拍帧」验证检出严格 7 → 0 → 7，才算真正证明共享缓冲逐帧生效。'
  }
];

const interviewQuestions = [
  {
    id: 'q1',
    category: 'v4l2',
    tag: 'V4L2 / 零拷贝',
    question: '为什么不用 OpenCV VideoCapture，而要自己手写 V4L2 采集？',
    focus: '考察你是否真正懂嵌入式多媒体链路瓶颈，而不是只调高阶库 API。',
    answer:
      'OpenCV 默认会把摄像头帧在 CPU 上转换成 BGR，1080P/4K 下内存拷贝和色彩转换很吃 CPU。手写 V4L2 可以直接和瑞芯微 rkisp 协商 MPLANE NV12 格式，并通过 VIDIOC_EXPBUF 导出 4 个 DMA-BUF fd，后续直接喂给 RGA/MPP 做硬件零拷贝；同时还能用 poll(video_fd, wake_fd) 精确控制超时、坏帧丢弃和毫秒级退出。',
    ref: 'src/capture/v4l2_camera.cpp (L98–L249)'
  },
  {
    id: 'q2',
    category: 'cpp',
    tag: '智能指针 / 生命周期',
    question: '采集帧放进多线程队列后怎么归还驱动？如果相机提前析构了怎么办？',
    focus: '高频核心追问：考察 RAII、shared_ptr 别名构造、weak_ptr 防悬空与析构顺序。',
    answer:
      '我把内核 mmap 映射和 DMA-BUF fd 封装在 BufferPool 中，每帧用 struct HeldFrame { shared_ptr<BufferPool> pool; FrameBuffer frame; } 配合 aliasing shared_ptr<FrameBuffer>(held, &frame) 返回给下游，而 release_cb 只捕获 weak_ptr<BufferPool>。由于结构体逆序析构，最后一处持有者释放帧时先执行 frame 的 release_cb（lock 成功后若流仍在跑就 QBUF 归还），再释放 pool 引用；即使相机提前 stop 或析构，已持有的帧依然安全可读，最后一帧释放时进程 FD 实测严格 4→4 回收。',
    ref: 'src/capture/v4l2_camera.cpp (L412–L451)'
  },
  {
    id: 'q3',
    category: 'cpp',
    tag: '并发 / 死锁预防',
    question: '端侧推理跟不上采集速度时队列满了怎么办？直接 pop_front() 有什么坑？',
    focus: '考察实时系统背压策略（DropOldest）以及锁粒度 / 锁顺序死锁意识。',
    answer:
      '实时视觉不能用无界队列（会 OOM），也不能阻塞采集导致画面延迟越积越大，所以采用容量为 buffer_count - 2 的 DropOldest 有界队列，丢弃最旧帧保实时性。隐藏的坑是：被丢帧析构时会触发 release_cb，内部会加 BufferPool::mutex 并调 ioctl(VIDIOC_QBUF)。如果直接在队列锁内 pop_front()，不仅拉长临界区，还可能引发 AB-BA 锁顺序死锁。我用 std::list::splice 把被丢节点 O(1) 移到锁外栈上局部容器，解锁后再析构。',
    ref: 'src/common/bounded_queue.hpp (L26–L66)'
  },
  {
    id: 'q4',
    category: 'v4l2',
    tag: 'Linux 系统编程',
    question: '采集线程阻塞在等待摄像头帧时，如何做到收到 Ctrl+C 后毫秒级优雅退出？',
    focus: '考察 Linux poll + eventfd 机制，以及多线程下的异步信号安全问题。',
    answer:
      '分两层解决：第一，采集线程用 poll() 同时监听 video_fd 和一个 Linux eventfd（wake_fd），stop() 时调用 eventfd_write(wake_fd, 1) 立刻唤醒 poll，实测 27ms 内停止；第二，主线程在创建子线程前用 pthread_sigmask 屏蔽 SIGINT/SIGTERM，再由主线程同步调用 sigtimedwait() 收信号，避免在非 async-signal-safe 的信号回调里直接操作 mutex 或日志。',
    ref: 'src/capture/v4l2_camera.cpp (L359–L364) & capture_demo.cpp (L198–L252)'
  },
  {
    id: 'q5',
    category: 'cpp',
    tag: '多线程同步',
    question: '条件变量 wait() 为什么一定要带谓词（Predicate）？stop() 之后消费者怎么收尾？',
    focus: '考察 POSIX / C++ 条件变量虚假唤醒（Spurious Wakeup）与队列优雅排空语义。',
    answer:
      '操作系统可能在没有 notify 的情况下唤醒 wait()（虚假唤醒），或者唤醒后资源已被其他消费者抢走，所以必须用 wait(lock, pred) 在持有互斥锁时循环重查条件。调用 stop() 时先加锁置 stopped_ = true 再 notify_all()，生产者立刻返回 false 停止入队，消费者在 items_ 为空前继续把队列里剩余帧排空，排空后返回 false 安全退出线程。',
    ref: 'src/common/bounded_queue.hpp (L50–L76)'
  },
  {
    id: 'q6',
    category: 'debug',
    tag: '质量与排查',
    question: '你怎么证明自己写的嵌入式 C++ 代码没有内存泄漏、FD 泄漏或数据竞争？',
    focus: '考察工程化验证意识，区分“跑通 Demo”和“可交付工程”。',
    answer:
      '我把检测直接集成进 CMake：编译开启 -Wall -Wextra -Werror；在鲁班猫 1N 和鲁班猫 4 两块 ARM64 板子上开 ASan + LSan 跑完 CTest 和 150 帧实机采集及 SIGINT/SIGTERM 退出，0 报错 0 泄漏；对 4 生产者 × 4 消费者的队列压测还单独跑了 ThreadSanitizer（TSan）确认无数据竞争；并专门写了生命周期验证，确认相机析构后释放所有帧，/proc/<pid>/fd 计数从 4 精确回到 4。',
    ref: 'CMakeLists.txt & docs/ENV_REPORT.md (L97–L126)'
  },
  {
    id: 'q7',
    category: 'v4l2',
    tag: 'V4L2 内核架构',
    question: '讲一下 Linux V4L2 驱动框架里 v4l2_device、v4l2_subdev、video_device 和 vb2_queue 的关系？',
    focus: '海康/大华/影石/瑞芯微 Camera 岗位必考内核框架题。',
    answer:
      'v4l2_device 是多媒体子系统的顶层总管，挂载在 media_device 下；v4l2_subdev 用来抽象管线里各个独立硬件模块（如我们 1N 上的 imx415、csi2-dphy0、rkisp-csi、rkisp-isp），通过设备树 remote-endpoint 和 v4l2_async_notifier 异步绑定成 Media Controller 拓扑；video_device 负责向用户态注册字符设备节点（如 /dev/video0）并承接 open/ioctl/mmap；vb2_queue 则是 Videobuf2 引擎，统一管理帧缓冲的内存分配、状态机与 DMA 队列流转。',
    ref: 'docs/ENV_REPORT.md (L42–L48)'
  },
  {
    id: 'q8',
    category: 'v4l2',
    tag: 'vb2 / 中断机制',
    question: '用户态调用 VIDIOC_QBUF、poll() 和 VIDIOC_DQBUF 时，内核 vb2 内部发生了什么？',
    focus: '考察是否真正理解“硬件 DMA + 帧中断唤醒用户态”的底层机制。',
    answer:
      'vb2 内部维护 queued_list 和 done_list 两条队列。用户态 QBUF 后，vb2 把缓冲挂入 queued_list 并回调驱动的 buf_queue()，驱动将物理/IOMMU 地址写入 ISP DMA 寄存器；ISP 写完一整帧后触发帧结束中断（EOF IRQ），中断处理程序调用 vb2_buffer_done(vb, VB2_BUF_STATE_DONE) 将该缓冲移入 done_list 并 wake_up(&q->done_wq)；这会唤醒阻塞在 poll() 上的采集线程返回 POLLIN，随后用户态 DQBUF 摘下该帧，全程不经过 CPU 拷贝像素。',
    ref: 'src/capture/v4l2_camera.cpp (L251–L258, L359–L410)'
  },
  {
    id: 'q9',
    category: 'v4l2',
    tag: 'DMA-BUF / 内存模型',
    question: 'V4L2 的 MMAP、USERPTR 和 DMA-BUF 模式有什么区别？你们项目为什么选 MMAP + VIDIOC_EXPBUF？',
    focus: '考察零拷贝原理与嵌入式异构硬件（ISP/RGA/MPP/NPU）之间共享缓冲的实战经验。',
    answer:
      'read/write 会发生一次 copy_to_user 拷贝，性能最差；MMAP 由内核分配连续/IOMMU 内存并映射到用户态，采集本身 0 拷贝；USERPTR 由用户态分配内存传给内核，容易受物理页不连续和 Cache 一致性困扰。我们项目采用 MMAP 分配 4 块缓冲，再用 VIDIOC_EXPBUF 导出 4 个标准 Linux DMA-BUF fd——既保留了用户态 mmap 调试验图的便利，又能直接把 fd 传给下游 RGA/MPP 硬件实现跨子系统零拷贝。',
    ref: 'src/capture/v4l2_camera.cpp (L214–L249)'
  },
  {
    id: 'q10',
    category: 'v4l2',
    tag: 'ISP / 3A 原理',
    question: '为什么接上 IMX415 后必须运行 rkaiq_3A_server？如果没跑会看到什么现象？',
    focus: '考察对真实 MIPI RAW Sensor + ISP 软硬件协同的理解（区别于自带 ISP 的 USB 摄像头）。',
    answer:
      '普通 USB 摄像头模组内部自带简易 ISP，直接吐 YUV/MJPEG；而 IMX415 是 MIPI RAW10 Sensor，吐出的是未处理的 Bayer 原始数据（绿色通道占 50%），必须依赖 SoC 硬件 ISP + 用户态 rkaiq_3A_server 闭环：rkisp 输出 3A 统计帧，rkaiq 结合标定的 IQ JSON 实时计算 AE（曝光/增益）和 AWB（白平衡），一方面通过 I2C 调 IMX415 寄存器，另一方面把参数缓冲写回 rkisp-input-params。如果 3A 没跑或 IQ 不匹配，画面就会严重偏绿、过暗或过曝。',
    ref: 'docs/ENV_REPORT.md (L48–L51)'
  },
  {
    id: 'q11',
    category: 'cpp',
    tag: '异常安全 / RAII',
    question: '相机 open() 中途失败、grab() 构造帧抛异常、以及 ~BufferPool() 析构清理顺序分别怎么保证不泄漏？',
    focus: '考察工业级 C++ 的强异常安全保证与 Linux 驱动资源逆序释放意识。',
    answer:
      '三处形成闭环：① open() 先在局部 shared_ptr<BufferPool> 里执行 prepare()，全部成功才 move 给成员 pool_，任意一步失败局部对象自动析构回滚；② grab() 在 VIDIOC_DQBUF 成功后用 try/catch 包裹 HeldFrame 构造，一旦内存分配抛异常，catch 里先调 return_buffer_locked(index) 把出队槽位还回驱动再重抛，防止驱动缓冲槽位永久丢失；③ ~BufferPool() 严格按“stop_locked() 停流 → buffers.clear()（每个 MappedBuffer 先 close(dma_fd) 再 munmap）→ close(wake_fd) → close(video_fd)”的逆序释放，避免关闭设备 fd 时内核还挂着映射或 DMA-BUF 引用。',
    ref: 'src/capture/v4l2_camera.cpp (L46–L96, L313–L318, L418–L451)'
  },
  {
    id: 'q12',
    category: 'v4l2',
    tag: 'Linux 系统调用细节',
    question: '为什么封装 xioctl 对 EINTR 自动重试，但 poll() 收到 EINTR 却直接返回？VIDIOC_S_FMT 为什么要回读校验？',
    focus: '考察实战细节：区分可重试的系统调用与可中断等待，以及 V4L2 驱动协商语义。',
    answer:
      'ioctl 属于短平快的控制调用（如 S_FMT/QBUF/DQBUF），被无关信号（如调试器/定时器）打断返回 EINTR 时应当立即重试以完成状态转换；而 poll() 是等待点，被 EINTR 打断时返回空指针把控制权交回外层循环，可以第一时间重新检查 cancelled 标志决定是否退出。另外，V4L2 规范规定 VIDIOC_S_FMT 是“请求协商”，驱动可能把不支持的分辨率或行对齐静默改成最接近的值并写回原结构体，所以必须回读实际 width/height/bytesperline/sizeimage 做严格校验，防止后续越界读取或花屏。',
    ref: 'src/capture/v4l2_camera.cpp (L23–L30, L120–L145, L360–L364)'
  },
  {
    id: 'q13',
    category: 'v4l2',
    tag: 'QBUF/DQBUF / Cache',
    question: 'VIDIOC_QBUF 和 VIDIOC_DQBUF 本质在做什么？STREAMOFF 后残留帧还能 QBUF 吗？和 CPU/DMA Cache 一致性有什么关系？',
    focus: '嵌入式应用与多媒体驱动交界处的必考深挖题：考察缓冲区所有权、停流状态机与 ARM DMA Cache 同步。',
    answer:
      '本质是固定编号缓冲池在用户态和 ISP 硬件之间的所有权交接（0 像素拷贝）：QBUF 由用户态指定 index 还回空缓冲给内核 queued_list，承诺 CPU 不再读写；DQBUF 由内核从 done_list 摘下已写满的帧并写回 index 与 bytesused，承诺归还前硬件不覆盖。两个关键深挖点：① VIDIOC_STREAMOFF 会清空内核 queued/done 队列，所以停流后残留帧释放时绝不能再 QBUF，必须像本项目 return_buffer_locked() 那样持锁确认 if (streaming)；② ARM SoC 上 ISP DMA 直写 DDR 不经 CPU Cache，内核 vb2 在 QBUF/DQBUF 的 prepare/finish 钩子里会自动执行 dma_sync_sg_for_device / for_cpu，防止 CPU 通过 mmap 读到 Cache 里的脏旧图像。',
    ref: 'src/capture/v4l2_camera.cpp (L251–L265, L384–L410)'
  },
  {
    id: 'q14',
    category: 'v4l2',
    tag: '缓冲容量建模 / 乒乓',
    question: 'V4L2 的 buffer_count 为什么默认申请 4 块而不是 2 块或 16 块？rkisp 乒乓缓冲和队列容量 buffer_count - 2 怎么推导？',
    focus: '考察嵌入式系统资源建模与 Trade-off 权衡能力，以及是否理解 ISP 硬件双缓冲机制。',
    answer:
      'buffer_count 不是内核写死的，而是用户态通过 VIDIOC_REQBUFS 申请并由驱动按 min_buffers_needed 和可用内存回写协商确定的。rkisp 硬件内部采用 Active + Shadow 两组 DMA 地址寄存器实现帧结束中断（EOF IRQ）无缝乒乓切换，驱动手里没空缓冲时只能切到 dummy buffer 悄悄丢帧。单路采集下 4 块（1080P NV12 仅 ~12.4 MB）是甜点值：消费线程占 1 块 + BoundedQueue 占 2 块 + 驱动保底 1 块；2 块会导致队列容量为 0 无法解耦且低于驱动底线，16~32 块则会浪费 CMA 内存并放大端到端延迟（Bufferbloat）。未来 M3 接入 3 核 NPU 并发时，则应按“驱动保底(2) + 队列容量 + 下游并发在途帧数”扩容，并优先以 REQBUFS 回写的实际数量计算队列容量。',
    ref: 'src/capture/v4l2_camera.hpp (L16) & capture_demo.cpp (L163–L165)'
  },
  {
    id: 'q15',
    category: 'cpp',
    tag: 'Linux 信号 / 自死锁',
    question: '为什么传统信号处理函数里不能加 mutex，连 printf / malloc / std::recursive_mutex 都不行？多线程 C++ 怎么优雅处理 Ctrl+C？',
    focus: 'Linux C++ 嵌入式应用高频杀手锏题：考察 async-signal-safe 原理、调用栈自死锁与同步信号处理架构。',
    answer:
      '信号处理函数不是在另一个线程里跑，而是内核暂停当前线程、在同一条调用栈顶强行插队执行。如果该线程刚拿到 mutex 还没解锁就被 Ctrl+C 打断，回调里再抢同一把锁会立刻“单线程自死锁”（屋外的自己等被冻住的屋里的自己开门）；换 recursive_mutex 也不行，因为被中断线程可能正改链表改到一半，重入直接破坏数据结构不变量；而 printf、std::cout、malloc、Logger 底层都藏着隐藏全局锁，照样会自死锁或踩坏堆。正确做法是起线程前用 pthread_sigmask 屏蔽 SIGINT/SIGTERM（子线程自动继承屏蔽字），再由主线程通过 sigtimedwait() 同步收信号（进阶可用 Linux signalfd 接入 poll/epoll），在普通线程上下文里安全加锁、打日志并停机。',
    ref: 'src/capture/capture_demo.cpp (L198–L253)'
  },
  {
    id: 'q16',
    category: 'v4l2',
    tag: 'MPLANE / 多平面细节',
    question: '什么是 V4L2 的 MPLANE？为什么用了 MPLANE 但 NV12 的 num_planes 还是 1？BufferRequest 禁拷贝和 data_offset 降级分别防什么坑？',
    focus: '瑞芯微/海思/高通等 SoC Camera 开发必问细节：区分色彩平面与内存平面，考察真实手写驱动接口经验。',
    answer:
      'MPLANE（V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE）用 v4l2_plane 数组描述帧缓冲，既支持多块不连续内存也向下兼容单块连续内存；瑞芯微 rkisp 只声明 MPLANE 能力，若按网上 USB 教程写单平面会直接报 EINVAL。必须分清色彩平面与内存平面：V4L2_PIX_FMT_NV12 的 Y 和 UV 紧挨在同一块连续缓冲里，所以 num_planes=1；而带 M 后缀的 NV12M 才是 Y/UV 分放两块独立物理内存（num_planes=2）。工程细节上：① MPLANE 中 buffer.length 变为平面个数且 buffer.m.planes=&plane 自引用，因此 BufferRequest 必须禁用拷贝防悬空指针；② 若硬件在帧头塞元数据导致 plane.data_offset!=0，因 dma_fd 总指向偏移 0，代码主动置 dma_fd=-1 降级走 virt_addr+offset 防止下游 RGA 错位。',
    ref: 'src/capture/v4l2_camera.cpp (L60–L77, L98–L135, L404–L437)'
  },
  {
    id: 'q17',
    category: 'v4l2',
    tag: '零拷贝全景 / 架构边界',
    question: '简历里写的“零拷贝”具体指哪几层？整条系统真的 100% 零拷贝吗？',
    focus: '面试官用来辨别“背八股”还是“真落地”的经典反问：要求能拆清每一层拷贝消除手段并坦诚界定边界。',
    answer:
      '嵌入式视觉的“零拷贝”核心指“ARM CPU 零整帧像素 memcpy”，在本项目具体落到 4 层：① 内核→用户态（M1 已实现）：V4L2 MMAP 直接映射内核 DMA 缓冲，0 次 copy_to_user；② 跨线程队列（M1 已实现）：BoundedQueue 仅 move 传递 shared_ptr<FrameBuffer> 句柄，3.11MB 像素原地不动；③ 跨硬件外设（M1 已导 dma_fd，M2/M3 对接）：VIDIOC_EXPBUF 导出 DMA-BUF fd 直接喂给 RGA/MPP，各硬件经 IOMMU 共享同一物理内存；④ RGA→NPU（M2 实现中）：用 rknn_create_mem + rknn_set_io_mem 让 RGA 直接写进 NPU 输入缓冲。同时诚实界定边界：专用硬件 DMA 读写 DDR 不耗 CPU 算力；1N 与 4 号机跨千兆网推流必然走网络协议栈（零拷贝发生在各自单板内部）；调试 --dump 存图或 data_offset!=0 降级路径才会由 CPU 读 virt_addr。',
    ref: 'src/capture/v4l2_camera.cpp & docs/ROADMAP.md'
  },
  {
    id: 'q18',
    category: 'debug',
    tag: 'Sanitizers / 原理与盲区',
    question: 'ASan、LSan、TSan 分别查什么？底层原理是什么？为什么板端比 Valgrind 更常用 ASan？它们能查出 FD 泄漏吗？',
    focus: '嵌入式 C++ 调试排错必考题：考察动态检测底层机制、性能取舍以及对工具盲区的清醒认知。',
    answer:
      '三者都是编译器动态插桩检测工具：① ASan 用 Shadow Memory（8B→1B 影子内存）+ Redzone 红区查堆/栈/全局越界、Use-After-Free 与 Double-Free，开销仅 ~2×；② LSan 在 Linux 下默认集成在 ASan 中（detect_leaks=1），进程正常退出前扫描根集合抓堆内存泄漏；③ TSan 用 Vector Clock + Happens-Before 抓多线程数据竞争，因与 ASan 抢占虚拟地址空间而互斥，需单独用 -fsanitize=thread 编译。板端更常用 ASan 是因为 Valgrind 基于动态二进制翻译慢 20~50×（实时采图直接卡死），且 Valgrind Memcheck 抓不到栈/全局越界。关键盲区：ASan/LSan 只能查堆内存，查不到内核文件描述符（FD）泄漏，且 kill -9 强杀无法触发退出扫描，所以我们额外通过 /proc/<pid>/fd 实测确认释放末帧后 FD 严格回到 4→4。',
    ref: 'CMakeLists.txt (L19–L25) & docs/ENV_REPORT.md (L97–L126)'
  },
  {
    id: 'q19',
    category: 'cpp',
    tag: '并发容器 / STL 选型',
    question: 'BoundedQueue 为什么非要用 std::list::splice，而不用 std::deque + 锁内 std::move 到局部变量再锁外析构？',
    focus: '考察对 STL 底层内存模型与锁粒度极致优化的理解。',
    answer:
      'std::list::splice 就像“火车车厢直接改指针换轨”，不触发 new/delete，也不调用元素 T 的拷贝、移动或析构函数（严格 O(1) 且 noexcept）。对比 std::deque：① deque::push_back 可能在队列锁内触发扩容和 malloc 堆分配，而 list 可以提前在锁外把节点 new 好再进锁 splice；② deque 把旧元素移出到栈上局部变量仍要在锁内调用 T 的移动构造，若 T 移动开销大或可能抛异常会破坏临界区安全；③ 同理，pop(T& out) 也先 splice 到局部 popped 再解锁赋值，防止覆盖调用者 out 原有 shared_ptr 在锁内触发 release_cb() 与 VIDIOC_QBUF。',
    ref: 'src/common/bounded_queue.hpp (L26–L66)'
  },
  {
    id: 'q20',
    category: 'cpp',
    tag: '智能指针 / 双指针设计',
    question: 'HeldFrame 里已经有了 shared_ptr<BufferPool> pool，为什么 frame.release_cb 里还要再存一个 weak_ptr<BufferPool>？不能用裸指针或删掉 HeldFrame 吗？',
    focus: '顶级 C++ 所有权深挖题：考察职责分离、防御性编程与回调防环引用规范。',
    answer:
      '两个指针职责完全不同：① HeldFrame::pool（强引用）专职「保命」，只要外部握着 shared_ptr<FrameBuffer>，mmap 与 dma_fd 绝不释放；② release_cb 里的 weak_ptr 专职「找人还盘子」，因为通用结构体 ~FrameBuffer() 看不到外层 HeldFrame，必须自带句柄调 QBUF。不能用裸指针 BufferPool*，是因为一旦未来有人写反成员顺序或延后调用回调会直接 Use-After-Free，而 weak_ptr::lock() 能防御性安全跳过；也不建议删掉 HeldFrame 改让 release_cb 捕获强引用 shared_ptr，否则生命周期会脆弱地寄生在回调对象上（清空 release_cb 即崩），且违背工业级 C++ “强所有权归结构体成员、回调只持 weak_ptr 防循环引用”的规范。另外 Aliasing shared_ptr 只是把原生 16 字节双指针（控制块指针 + 对象指针）拆开使用，零额外内存开销。',
    ref: 'src/capture/v4l2_camera.cpp (L412–L451)'
  },
  {
    id: 'q21',
    category: 'ai',
    tag: 'RGA / Stride 对齐',
    question: 'OpenCV CPU 预处理 vs RK3588S RGA 硬件预处理实测差多少？用 librga 做 NV12 Letterbox 有哪些容易踩的坑？',
    focus: '端侧 AI 工程落地核心题：考察硬件加速量化收益、DMA 对齐约束与色彩空间细节。',
    answer:
      '鲁班猫 4 实测（1920×1080 NV12 → 640×640 RGB888）：OpenCV CPU 需 11.886–12.270 ms 且单核 CPU 占满 99.94%；RGA 虚拟地址降到 3.700 ms（36.87% CPU）；RGA DMA 输入降到 2.794 ms（24.57% CPU）；RGA 直写 RKNN 共享 DMA-BUF 缓冲终版仅 1.990 ms、CPU 8.584%（提速 5.97×、CPU 直降 91.4 个百分点，且带框 JPG 与复制对照逐字节一致）。4 个高频坑点：① 几何硬约束：NV12 宽/高/ver_stride 必为偶数，hor_stride 必须 16 像素对齐，前置 imcheck() 防花屏；② 色彩空间：全量程 NV12 必须配 IM_YUV_TO_RGB_BT601_FULL；③ 灰边缓存：RgaRgbTarget 首帧刷 114 灰边后缓存（padding_fills=1）；④ 坐标精度：保留取整后 resized_width/height 独立反算 scale_x/scale_y。',
    ref: 'src/preprocess/rga_processor.cpp (L29–L120) & docs/BENCHMARK_TEMPLATE.md'
  },
  {
    id: 'q22',
    category: 'ai',
    tag: 'RKNN / 模型分头部署',
    question: 'YOLOv8n 转 RKNN 时为什么要做成 9 路分头输出，而不是把 DFL 和后处理留在 NPU 图里？',
    focus: '端侧模型部署高频题：考察 NPU 算子亲和度、INT8 量化精度保护与部署架构取舍。',
    answer:
      'YOLOv8n 原版末端包含 Reshape、Softmax(DFL)、坐标拼接与大尺度张量解码。如果把后处理塞进 NPU 图里：① Softmax、坐标加减与大动态范围数值在 INT8 非对称量化下极易严重掉精度，导致检测框整体漂移；② 这些非卷积算子在 NPU 上往往会回退 CPU 或拆成多段子图，反而引入频繁的数据搬运开销。按瑞芯微官方推荐拆成 80×80 / 40×40 / 20×20 三尺度共 9 路分头输出（每尺度 boxes 64ch + scores 80ch + score_sum 1ch），让 NPU 专注高密度的卷积运算，把 DFL 解码和 NMS 留给纯 C++ 精准执行，同时用 OutputLease RAII 确保每次推理必调 rknn_outputs_release。',
    ref: 'src/inference/rknn_detector.cpp (L170–L222, L274–L279)'
  },
  {
    id: 'q23',
    category: 'ai',
    tag: 'INT8 量化 / 整数预过滤',
    question: 'INT8 PTQ 量化后怎么在纯 C++ 后处理里做“整数阈值预过滤”？score_sum 剪枝阈值为什么要减去两个 scale？',
    focus: '端侧 AI 后处理核心优化题：考察定点仿射量化数学与边界防漏检意识。',
    answer:
      '先在 rknn_outputs_get 时对 INT8 输出置 want_float=0，避免 Runtime 把 8400×145≈121.8 万个元素全部盲目转成 FP32。根据仿射量化公式 real = (q - zp) * scale，提前把浮点 conf_threshold 换算为整数门槛 cutoff = ceil(th / scale) + zp（并做双向舍入边界校准，用 128 作不可达哨兵）。遍历网格时先做两级整数剪枝：① 用 score_sum < sum_cutoff 过滤大片背景；② 再用 int8 整数扫 80 类找最大类别，只有过门槛的极少数候选格才执行浮点反量化。其中 sum_threshold 特意减去 score_sum.scale + scores.scale，是因为两个张量各自独立量化，向下取整可能让 score_sum 略低于真实类别和，留出两个量化步长容差可彻底避免一级初筛误杀真实目标。',
    ref: 'src/inference/yolo_postprocess.cpp (L60–L75, L152–L196)'
  },
  {
    id: 'q24',
    category: 'ai',
    tag: 'DFL 解码 / 数值稳定',
    question: '讲一下 YOLOv8 的 DFL（Distribution Focal Loss）解码原理，为什么 Softmax 前必须减去最大值？',
    focus: '目标检测算法工程化必考题：考察 Anchor-Free DFL 原理、浮点溢出防护与坐标还原。',
    answer:
      'YOLOv8 不再直接回归框的 4 个距离实数，而是把网格中心到左、上、右、下 4 条边的距离各自离散为 0..15 共 16 个概率分布 bin（所以 boxes 通道数是 4×16=64）。解码时先对每条边的 16 个 logits 做 Softmax 得到概率分布 w[i]，再求加权期望 dist = Σ(w[i] * i) / Σw[i]，最后按 ((cell_x ± dist) * stride - pad_x) / scale_x 还原回原图坐标并 clamp 到图像边界内。计算 exp() 前必须先减去 16 个数中的最大值 largest（Max-Subtraction Softmax），数学上等价于分子分母同除 e^largest，却能把指数参数全压到 ≤ 0，彻底避免 exp() 上溢变成 Inf/Inf=NaN。',
    ref: 'src/inference/yolo_postprocess.cpp (L93–L110, L199–L215)'
  },
  {
    id: 'q25',
    category: 'ai',
    tag: '量化实测复盘 / 调优闭环',
    question: '实测中 YOLOv8n INT8 首轮后处理为什么反比 FP16 慢（9.49 ms vs 1.46 ms），后来怎么一口气优化到单核 30.26 FPS 的？精度掉了多少？',
    focus: '极高含金量的实战复盘题：展示“实测暴露异常 → 量化计数 + perf 剖析 → 精准定位修复 → 复测达标”的完整工程闭环。',
    answer:
      '先看精度：20 张 COCO 校准图下主目标（两人+两台显示器）跨模型 IoU 达 0.9715–0.9924，仅少 1 个 0.258 低分盆栽框、办公桌框略收窄（IoU 0.4739）。再看性能闭环：首轮 INT8 推理虽快了 4.03×（136.1→33.7 ms），但后处理却占了 9.488 ms。加计数发现 score_sum 对 FP16 筛剩 125 格，对 INT8 却穿透了 8,012/8,400 格；再用 perf 采样发现 YoloPostProcess::run 独吞 46.85% 周期，全死在 NCHW 跨步 6,400B 的 L1 Cache Miss！把分类归约改为“按通道外循环 + 内层连续扫描 + 16 位键值 NEON 向量化”后，后处理直接压到 2.100 ms（提速 4.52×），叠加 RGA→RKNN 共享零拷贝（input 0.000 ms，推理 28.787 ms），单核串行直接冲上 30.261 FPS（进程 CPU 32.05%）！',
    ref: 'docs/BENCHMARK_TEMPLATE.md (3.1 节) & src/inference/yolo_postprocess.cpp (L79–L97)'
  },
  {
    id: 'q26',
    category: 'ai',
    tag: 'perf / NEON 向量化',
    question: '16 位打包键值 ((plane[cell] + 128) << 7) | (127 - class_id) 是怎么把后处理两轮压到 2.10 ms 的？它怎么保证同分保留低类别 ID？',
    focus: '大厂嵌入式 C++ / 性能优化面试必杀题：考察数据布局局部性、位编码技巧与编译器自动 NEON 向量化条件。',
    answer:
      '初版外层遍历 cell、内层跨 80 类跳跃 6,400 字节（perf 实测占 46.85% 周期，9.488 ms）。优化走了扎实的两轮：① 第一轮仅改成按通道连续扫，但分数和类别分开维护，分支仍阻断向量化，耗时还剩 6.776 ms；② 第二轮把分数与类别打包进一个 uint16_t：高 8 位存 int8+128（把 -128..127 映射为单调无符号 0..255），低 7 位逆序存 127-class_id（分数相同时 class_id 越小低位越大，无符号 max 自动保留低 ID，与原逻辑严格等价）。内层变成纯无分支 best[cell] = std::max(best[cell], key)，GCC 向量化报告确认生成 16 字节 NEON 向量循环，正式 200 次压至 2.100 ms（提速 4.52×），且各阶段计数与带框 JPG 逐字节一致！',
    ref: 'src/inference/yolo_postprocess.cpp (L14–L15, L79–L97) & docs/M2_DEBUG_LESSONS.md (4.2 节)'
  },
  {
    id: 'q27',
    category: 'ai',
    tag: 'DMA-BUF 零拷贝 / 硬件排雷',
    question: 'DMA-BUF → RGA → RKNN 共享零拷贝落地时踩了什么硬件坑（RGA2 >4G 限制）？FP16 共享输入为何总吞吐略降？',
    focus: '顶级真机实战排雷题：直接区分跑过真实 RK3588 板端与只看过官方 Demo 的候选人，同时考察严谨归因意识。',
    answer:
      '两个关键真机发现：① 8 GB 鲁班猫 4 上 rknn_create_mem 分配的物理页可能超出 4 GB（32 位上限），首次调用 RGA2 imfill 刷灰边直接报 RGA_MMU unsupported memory larger than 4G；解法是首次灰边改由 CPU memset(114) 并用 DMA_BUF_IOCTL_SYNC（START/END WRITE）保证 Cache 一致性，后续 199 帧只由 RGA 同步写内容区（padding_fills=1），耗时压至 1.990 ms / 8.58% CPU；② 对 FP16 共享输入，分段实测表明逐帧 input 从 55.653 ms 归零到 0.000 ms，但本轮 SDK run 从 68.742 ms 升至 128.116 ms，导致总吞吐（6.544 vs 6.761 FPS）未升。面试时应严格区分已证实的分段数据与尚未做受控实验的内部归因（如 Runtime 调度、输入转换位置或频率波动），而 INT8 共享路径已实测稳定提速至 30.261 FPS。',
    ref: 'src/common/dma_buf_sync.hpp & src/preprocess/rga_processor.cpp (L86–L109) & docs/M2_DEBUG_LESSONS.md (3.4/4.3 节)'
  },
  {
    id: 'q28',
    category: 'debug',
    tag: '花屏二分 / Stride 排障',
    question: '端侧视觉链路出现花屏、偏色或检测框整体偏移，你的第一步排查顺序是什么？ver_stride 填错（比如 1080 误填 1088）会怎样？',
    focus: '考察复杂嵌入式多媒体 + AI 长链路的科学排障方法论（二分定位，而非盲改代码）。',
    answer:
      '第一步固定同一张实拍 NV12 原始帧（核对文件长度 3,110,400 B 与 SHA-256），消除场景和曝光干扰；第二步立刻导出 RGA 预处理后的中间 RGB 图做二分：① 如果中间 RGB 图已有花屏或偏色，问题锁定在前端输入/RGA，按序查 V4L2 实际协商格式、Quantization（是否全量程 BT601_FULL）、hor_stride 和 ver_stride——例如连续 NV12 的 UV 偏移是 hor_stride × ver_stride，若把 1080 行误填成 1088 行，UV 读取起点会多偏 1920×8 = 15,360 字节，直接造成色度错位；② 如果中间 RGB 图比例和灰边（640×360 + 上下 140 行 114）完全正常，再查 RKNN 张量描述（fmt/type/zp/scale）和 Letterbox 逆映射坐标公式。',
    ref: 'docs/M2_DEBUG_LESSONS.md (1 / 3.2 / 3.3 节) & src/preprocess/rga_processor.cpp'
  },
  {
    id: 'q29',
    category: 'debug',
    tag: '共享缓冲 / 一致性边界',
    question: '两个硬件加速器共享同一个 DMA-BUF fd 为什么还可能出错？DMA_BUF_IOCTL_SYNC 和同步 RGA 分别保证什么？怎么证明共享缓冲没读到上一帧？',
    focus: '高频底层硬件协同追问：考察能否把“内存共享、Cache 一致性、执行顺序、陈旧帧防呆”彻底拆清。',
    answer:
      '共享同一个 fd 只解决了“指向同一块物理内存”，还必须把三个独立问题全部闭环：① 核心硬件映射限制（如 M2 遇到的 RGA2 4G 物理地址上限导致 imfill 报错）；② Cache 一致性：只要 CPU 通过 mmap 写过共享缓冲（如首次灰边 memset），前后必须用 DMA_BUF_IOCTL_SYNC 的 START/END 刷回 Cache，避免设备读到 DDR 旧数据；③ 跨设备完成顺序：通过同步 RGA 调用（IM_SYNC）建立写入完成边界，再启动 rknn_run。至于如何证明不是在重复读上一帧陈旧画面，单图循环 200 次证明不了——我们用同一共享缓冲交替写入「实拍帧 → 纯灰帧 → 实拍帧」，验证检出数严格变为 7 → 0 → 7，且修改尺寸/灰边值各精确触发一次重填。',
    ref: 'docs/M2_DEBUG_LESSONS.md (3.4 / 3.5 节) & src/common/dma_buf_sync.hpp'
  },
  {
    id: 'q30',
    category: 'debug',
    tag: '工程排障 / 测试真伪',
    question: '容器里跑 ASan 报 DEADLYSIGNAL，或 CTest 打印 No tests were found 却返回退出码 0，怎么隔离环境故障与业务代码 Bug？',
    focus: '考察资深工程师的“最小复现隔离法”与“构建成功 / 跑了测试 / 测试通过”三阶段校验意识。',
    answer:
      '两个真实工程经验：① 绝不盲信退出码 0——在鲁班猫 4 的 CMake 3.18.4 上，参数不兼容导致 CTest 打印 No tests were found!!! 仍返回 0，因此脚本与验收必须进入构建目录先跑 ctest -N 核对测试名单和数量（确认 3/3 实际执行）；② 遇到疑似环境崩溃（如 Debian 12 容器中 PIE ASan 跑 queue 报 DEADLYSIGNAL）时，不要急着改业务代码，先在同环境写一个最小程序 int main() { return 0; } 复现：实测最小 PIE ASan 程序 20 次启动失败 5 次（容器 vm.mmap_rnd_bits=32），立刻将故障从业务代码隔离到容器 PIE 启动条件；改 -fno-pie/-no-pie 复验 3×5 次全过，并拿双板原生 ASan 3/3 结果交叉印证。同理遇到缺 libgomp.so.1 / libopencsd_c_api.so.0 时，按阶段定位后用 ldd 查缺失共享库。',
    ref: 'docs/M2_DEBUG_LESSONS.md (2.3 / 2.4 / 4.1 节)'
  },
  {
    id: 'q31',
    category: 'ai',
    tag: 'ONNX 导出 / 图契约',
    question: 'PyTorch 转 ONNX 再转 RKNN 为什么必须锁死静态 Shape？rknn.config 里的 mean/std 融合有什么用？板端为什么要按 Shape 而不是按张量名归组输出？',
    focus: '考察端侧部署链路契约设计意识：编译期内存静态规划、输入归一化卸载与防脆弱解析。',
    answer:
      '① 端侧 NPU（如 RK3588）离线编译时需静态规划每层片上 SRAM 与 DDR 复用地址，不支持动态分辨率，所以 export_yolov8_rknn.py 在转换前先用 validate_onnx() 强检输入为 (1,3,640,640) 与 6/9 分头输出，同时锁死 Toolkit2 1.5.0 与板载 librknnrt.so 1.5.0 匹配并生成 SHA-256 manifest；② rknn.config(mean_values=[[0,0,0]], std_values=[[255,255,255]]) 把像素 /255.0 归一化直接融进模型首层 NPU 量化系数，让板端 C++ 直接送 UINT8 NHWC，免去 CPU 每帧 122 万次浮点除法；③ 不同版本导出器生成的 ONNX/RKNN 输出张量名和排列顺序容易漂移，rknn_detector.cpp 直接按 (width=80/40/20, channels=64/80/1) 自动归组到 3 尺度 boxes/scores/score_sum，稳健兼容 6 输出和 9 输出模型。',
    ref: 'scripts/export_yolov8_rknn.py (L24–L100) & src/inference/rknn_detector.cpp (L199–L249)'
  },
  {
    id: 'q32',
    category: 'ai',
    tag: '算子融合 / 重参数化',
    question: '讲一下 Conv+BN+Act 算子融合、常量折叠和 RepVGG 结构重参数化的原理，RepVGG 部署 INT8 时有什么隐藏坑？',
    focus: '端侧 AI 部署经典底层原理题：考察数学推导、内存带宽墙理解、防止 NPU 回退 CPU 以及重参数化量化离群值意识。',
    answer:
      '端侧 NPU 多数时候卡在中间特征图反复读写 DDR 的“内存带宽墙”。① Conv+BN 数学吸收：推理期 BN 参数全是常数，直接乘进卷积 W/b 让 BN 层消失；② Conv+SiLU 硬件融合：卷积结果留在片上 SRAM 做完激活再写 DDR，访存减半；③ 常量折叠：编译期把 Shape/Gather/Cast 等静态常量分支直接算死删掉，最关键的是防止 NPU 遇非卷积节点切分子图回退 CPU；④ RepVGG 重参数化利用卷积线性可加性，把 3×3 + 1×1(四周补0扩3×3) + Identity(中心为1的单位核) 吸收 BN 后直接权重相加合为单个 3×3 卷积，峰值显存减半。隐藏坑：三路权重叠加到中心像素容易产生极大离群值（Outlier）拉粗 INT8 scale 导致 PTQ 掉点，工程上需用 QARepVGG 或混合精度/QAT 解决。',
    ref: 'scripts/export_yolov8_rknn.py (L91–L98) & docs/site/#repvggAndToolkit'
  },
  {
    id: 'q33',
    category: 'ai',
    tag: '仿射量化 / 硬件推导',
    question: '为什么工业界 NPU / TensorRT 普遍采用「权重对称 Per-Channel + 激活非对称 Per-Tensor」？请结合你项目实机日志说明。',
    focus: '量化底层原理王牌追问：考察能否从乘累加四项展开推导出硬件开销，而非死背结论。',
    answer:
      '把卷积乘加展开为 S_W·S_X·(q_W·q_X - Z_X·q_W - Z_W·q_X + Z_W·Z_X)：① 激活项 -Z_X·q_W 全是离线编译期已知常数，可直接求和吸收到 INT32 bias 中（板端 0 开销），而激活经 ReLU/SiLU/Sigmoid 后严重偏斜（实测日志 output[1] Sigmoid 概率 zp=-128 贴底，若对称会白白浪费负半轴降级成 INT7；output[0] DFL logits [-8.24,+25.10] 对称化会让步长变粗 51%），所以激活必须用非对称；② 权重项 -Z_W·q_X 中的 q_X 每帧实时变化，若 Z_W≠0 必须在线求和极拖慢硬件，且权重天然零中心对称，故强制 Z_W=0 直接消灭该项；③ 粒度上，权重给每个输出通道独立 S_W,c 只需在 INT32 累加结束后做一次通道级重缩放，既防止跨通道幅值悬殊毁掉小通道信息，又不破坏 NPU 阵列并行度。',
    ref: 'outputs/edgevision-m2-review/review-i8-dma.log (L2–L12) & src/inference/yolo_postprocess.cpp (L62–L77)'
  },
  {
    id: 'q34',
    category: 'ai',
    tag: 'PTQ 架构 / 校准算法',
    question: '讲一下你项目当前的 PTQ 全链路架构，为什么不直接用 FP16 或一上来做 QAT？MinMax、KL 散度、MMSE 校准有什么区别？',
    focus: '考察端侧 AI 部署的工程 ROI 选型思维、全链路对齐细节与校准算法权衡。',
    answer:
      '① 选型逻辑：板端实测单核 FP16 run_ms=128.12 ms（仅 6.54 FPS），三核全开也不足 20 FPS；INT8 压到 25.88 ms（30.26 FPS，提速近 5×）。我们在量化前通过 9 路分头截断 + Clip[0,1] 避开了 Softmax 与跨量级量化灾区，因此零重训的静态 PTQ 就能让大目标 IoU 达 0.9715–0.9924，完全无需一上来投入标注与 GPU 跑 QAT；② 现行 PTQ 闭环：prepare_calibration() 先做 SHA-256 去重与 114 灰边同构 Letterbox → rknn.build() 默认用 asymmetric_quantized-8 + channel + normal 跑 Observer 采样并离线折叠 Requantize 乘移位与 bias → 板端 want_float=0 原样取 1.2 MB INT8，用整数门槛 + NEON 归约只对 41 候选做反量化；③ 校准算法差异：MinMax（normal）死守全局极值极怕离群点；KL 散度建 2048 桶直方图寻找信息损失最小的截断阈值（需 100+ 样本防直方图稀疏）；MMSE 直接在截断误差与舍入误差间迭代最小化 L2 重建误差，常更贴合框回归头。',
    ref: 'scripts/export_yolov8_rknn.py (L48–L111) & src/inference/rknn_detector.cpp (L238–L261)'
  },
  {
    id: 'q35',
    category: 'ai',
    tag: '精度排查 / M2 复盘',
    question: '你项目 M2 实测 INT8 漏掉了盆栽框、办公桌框收窄（IoU 0.4739），且 score_sum 放行了 8,012/8,400 格，你怎么按优先级排查与调优？',
    focus: '考察面对真实掉点时是否具备“先数据、再定位、后回退、最后重训”的严谨排障闭环，以及区分实测事实与推断的工程素养。',
    answer:
      '严格按工程 ROI 从高到低推进：① 先治域偏移（最高性价比）：M2 仅用 20 张 COCO 通用图校准，实机日志显示 output[1] 最大覆盖概率仅 0.853，且与 IMX415 室内光照/视角存在明显域偏移——第一步补采 100~200 张真实 IMX415 场景图重校准，对比 normal / kl_divergence / mmse；② 逐层定量定位：跑 rknn.accuracy_analysis() 对比 FP16 与 INT8 每一层的余弦相似度，同时导出各头 score_sum 分布直方图，验证“80 路 ReduceSum 累加是否放大了每通道微小正偏舍入误差”的假设；③ 局部混合精度：若定位到仅 1~3 个敏感层（如首层 Conv 或回归头）余弦相似度断崖下跌，用 hybrid_quantization 将其回退至 FP16，用极小耗时代价换回高精度；④ 只有上述全部穷尽仍不达标时，才启动 QAT 微调。',
    ref: 'docs/BENCHMARK_TEMPLATE.md (L41–L55, L114) & docs/M2_DEBUG_LESSONS.md (4.1 节)'
  },
  {
    id: 'q36',
    category: 'ai',
    tag: '三核 NPU / DVFS 超线性',
    question: '你们三核 NpuPool 怎么用 rknn_dup_context 共享权重并避免析构崩溃？为什么 3 核能跑出 30.5 → 120.2 FPS（3.92×）的超线性加速？',
    focus: '考察多核异构并发架构、C++ 生命周期安全以及对嵌入式 SoC DVFS 调频特性的实战洞察。',
    answer:
      '① 权重共享与保活：核 0 调 rknn_init() 加载唯一只读权重，核 1/2 调 rknn_dup_context() 派生独立上下文并各自独占 system-uncached-dma32 输入缓冲和 RgaRgbTarget（无锁并发），同时在副实例 Impl 中保存主实例的 shared_ptr<const Impl> weight_owner，确保无论析构顺序如何主权重都最后释放；② 3.92× 超线性加速原因：单核串行时 RGA、NPU、CPU 轮流空闲（Core 0 负载仅 56%、CPU 32%），Linux DVFS 将 NPU/DDR/CPU 留在中低频档位；三核满负荷并发持续拉高负载，触发 DVFS 爬升至高频档，叠加双核 RGA3 预处理与 3 核 NPU 异步重叠隐藏提交取回延迟，实测首轮 119.09 FPS（3.917×）、H1 交替复测中位数达 120.245 FPS，Core 0/1/2 均衡分担 169/164/167 帧且跳帧为 0。',
    ref: 'src/inference/npu_pool_rknn.cpp & src/inference/rknn_detector.cpp & docs/BENCHMARK_TEMPLATE.md (§3.2)'
  },
  {
    id: 'q37',
    category: 'debug',
    tag: '2×2 正交 / 缓存一致性',
    question: '讲一次你最硬核的硬件缓存一致性排障经历：如何定位并根治三核偶发检测异常（43/120 → 0/120，50/50 零故障）？',
    focus: '王牌排障题：考察面对偶发并发 Bug 时的科学二分隔离、正交实验设计、区分实证与推断以及资源零泄漏验证。',
    answer:
      'M3 Part A 首次三核短跑 10 次有 3 次在预热帧（ID 1/2）报检测结果不一致。我们拒绝靠重试掩盖，做三步定位：① 双探针二分：先用预制同份 RGB 喂 3 核，串/并行均稳定输出 7 框（排除 RKNN 权重共享 Bug）；再在并发 RGA 写后直接比对原始 RGB 哈希，立刻抓到像素哈希异常，锁定在 RGA→RKNN 输入缓冲；② 2×2 正交实验（每组 3 Worker×40 帧=120 帧，保留双 RGA3 并发）：旧 rknn_create_mem（Cacheable GEM）无论整块填还是仅填上下灰边+内存屏障都污染 43/120 和 40/120；一旦换用应用层 /dev/dma_heap/system-uncached-dma32（回退 system-uncached）+ rknn_create_mem_from_fd 导入，两种填充方式异常全部归零（0/120 & 0/120），确证根因在旧可缓存映射的 CPU/RGA 缓存一致性（合理推断为脏缓存行回写覆盖 RGA 写入）；③ 终极复验：析构严格按 rknn_destroy_mem→munmap→close(fd)→rknn_destroy 逆序释放，最终 Release 连续 50/50 独立启动 0 失败、JPG 与单核逐字节一致，A/B 交替中位数反升 +4.1% 至 120.245 FPS，ASan 下 10 轮硬件池启停 FD 恒定 6（F_GETFD + device/inode 核验映射释放）。',
    ref: 'docs/ENV_REPORT.md (§H1 缓存一致性复验) & src/inference/rknn_detector.cpp (L76–L87, L194–L228)'
  },
  {
    id: 'q38',
    category: 'cpp',
    tag: '并发保序 / 锁外释放',
    question: '三核异步推理完成顺序会乱，ReorderBuffer 怎么做到既严格按 frame_id 保序又不会因丢帧死等？为什么 take() 要先解锁再移动赋值？',
    focus: '考察并发数据结构设计、滑动窗口容错边界以及 C++ 锁粒度与 RAII 析构重入防呆。',
    answer:
      '① 乱序暂存与连续吐出：ReorderBuffer 内部用 std::map<uint64_t, InferenceResult> pending_ 按 frame_id 有序暂存乱序到达的结果，push() 后调用 advance()：只要 pending_.begin()->first == next_，就不断移入 ready_ 队列并递增 next_；② 滑动窗口防死等：若上游丢帧导致某个 next_ 永远不来，一旦最新到达帧 newest - next_ >= window_（或 close() 关流），advance() 自动把 next_ 推进到合法起点并累加 skipped_，避免整条流水线永久卡死（M3 500 帧实测 skipped=0）；③ 锁外移交：InferenceResult 持有 shared_ptr<const FrameBuffer> 延续上游 DMA 缓冲租约，take() 把 ready_.front() 挪到局部变量后先 lock.unlock() 再执行 out = std::move(result)，防止覆盖调用方旧 out 时在持锁状态下触发 ~FrameBuffer() 里的 release_cb()（如 V4L2 QBUF），避免锁重入或拖长临界区。',
    ref: 'src/inference/reorder_buffer.hpp & src/inference/reorder_buffer.cpp (L41–L87)'
  },
  {
    id: 'q39',
    category: 'ai',
    tag: 'NC1HWC2 / pass_through',
    question: '解释 NCHW、NHWC 和瑞芯微 NC1HWC2 三种内存排布的本质区别；rknn_set_io_mem 的 pass_through=0 和 1 有什么区别，你们为何填 0？',
    focus: '端侧 NPU 底层高频题：考察对硬件矩阵乘加访存排布与零拷贝透传边界的理解。',
    answer:
      '① 排布区别：NCHW 同通道空间像素连续（适合 CPU 按通道 NEON 归约，故本项目 9 路输出用 NCHW）；NHWC 同像素 RGB 紧邻（天然契合 RGA3 输出，故本项目输入交 NHWC）；NC1HWC2 是 NPU 原生硬件分块排布，把通道 C 按 MAC 阵列宽度（RK3588 INT8 为 C2=16、FP16 为 8）切成 C1 块，每像素一次 DMA 突发即可读满 16 通道喂饱并行乘加器（类似 TensorRT 的 NC/32HW32）；② pass_through 开关：设 0（本项目选择）表示应用交付标准 UINT8 NHWC，由 Runtime/硬件自动完成 /255 量化（pixel-128）与内部重排，既无缝衔接 RGA3 又保持 input_ms=0.000 ms；设 1 则跳过所有转换，要求应用自行提供对齐好的原生 INT8 NC1HWC2，仅适合多模型级联（上一模型原生输出直喂下一模型）。',
    ref: 'src/inference/rknn_detector.cpp (L185–L238) & docs/site/#npuPassThroughAndTrt'
  },
  {
    id: 'q40',
    category: 'ai',
    tag: '零拷贝演进 / TRT 迁移',
    question: '你们项目的 RKNN 零拷贝 I/O 经历了哪三代演进？外部导入 DMA-BUF 析构顺序有何讲究？这套经验如何迁移到 NVIDIA TensorRT？',
    focus: '考察架构演进深度、内核资源生命周期掌控力，以及跨平台举一反三能力。',
    answer:
      '① 三代演进：第 1 代 rknn_inputs_set() 每帧拷贝（INT8 跌至 26.09 FPS、FP16 输入耗时 55.65 ms）；第 2 代 M2 用 rknn_create_mem + rknn_set_io_mem 令 input=0 ms（30.26 FPS），但暴露 RGA2 >4G 地址限制与 M3 三核 Cacheable GEM 脏行污染（43/120）；第 3 代 M3 H1 改由应用层从 /dev/dma_heap/system-uncached-dma32 分配（回退 system-uncached）并调 rknn_create_mem_from_fd 导入，实现 0/120 污染、50/50 零故障且三核中位数升至 120.245 FPS；② 逆序析构铁律：rknn_destroy_mem（先解 NPU IOMMU 引用）→ munmap → close(dma_fd) → rknn_destroy，ASan 10 轮启停 FD 恒定 6；③ 迁移到 TensorRT：DMA-BUF + rknn_create_mem_from_fd + set_io_mem 对应 Jetson 的 NvBufSurface/EGLImage 映射 CUDA Device Ptr + IExecutionContext::setTensorAddress()，RGA IM_SYNC 对应 CUDA Event 跨流同步，底层本质都是“前处理硬件直写共享物理内存 + 闭环内存/缓存/同步三层次”。',
    ref: 'src/common/dma_heap.hpp & src/inference/rknn_detector.cpp (L76–L87, L194–L228)'
  },
  {
    id: 'q41',
    category: 'ai',
    tag: '多核调度 / 窗口调参',
    question: 'RK3588 三核 NPU 什么时候选「单帧多核 CORE_0_1_2」，什么时候选「多实例独立绑核 NpuPool」？ReorderBuffer 的 window 设太大或太小分别有什么问题？',
    focus: '考察异构多核系统架构权衡（延迟 vs 吞吐）与有界并发参数设计的工程经验。',
    answer:
      '① 调度模式取舍：单帧多核（CORE_0_1_2）让 3 核切分协作算同一张图，目的是压低单帧延迟，适合超大模型（ViT / 4K 分割），但对 YOLOv8n 这类小模型核间同步开销大、加速比远不及 3×；多实例独立绑核（本项目 NpuPool：CORE_0/1/2 + rknn_dup_context 共享只读权重）零核间同步开销，配合 DVFS 爬频把总吞吐从 30.5 拉到 120.2 FPS（3.92×），是实时视频流与多路分析网关的最优解；② window 调参权衡：设太小（如 1~2）时，3 核间只要出现轻微快慢抖动就会误触发 newest - next_ >= window_ 导致无谓跳帧；设太大则会拉长端到端 P99 尾延迟，并囤积过多持帧的 InferenceResult 导致上游 V4L2/MPP DMA 缓冲槽耗尽。经验上取 2×~4× Worker 数（3 核取 6~12）且严格小于上游可用缓冲配额。',
    ref: 'src/inference/npu_pool.cpp & src/inference/reorder_buffer.cpp & docs/site/#multiCoreScheduling'
  },
  {
    id: 'q42',
    category: 'debug',
    tag: 'perf / 大小核绑核 / FIFO',
    question: '在 RK3588S（4×A76 + 4×A55）上，除了 RGA 硬件卸载和 NEON 向量化，如何用 perf、大核绑核和 SCHED_FIFO 压低系统 P99 尾延迟？',
    focus: '考察嵌入式 Linux 性能调优全栈视野：Profiling 方法论、ARM big.LITTLE 异构核调度与实时优先级风控。',
    answer:
      '遵循“先测量再优化”5 步法：① 用分段计时+分级计数+perf record -e cycles:u -F 499 -g 与 perf annotate 精确定位指令热点（本项目先定位出 46.85% 周期死在跨通道 ldrsb/cmp，经循环重排+16位键值 NEON 压至 2.10 ms，并用 -fopt-info-vec-optimized 核验自动向量化）；② A76 大核绑核：RK3588S 的 CPU0–3 是 A55 小核、CPU4–7 是 A76 大核，通过 pthread_setaffinity_np() 将实时采集、NPU Worker 后处理与编码线程绑到 CPU4–7，避免 Linux CFS 调度器把热线程迁到 A55 小核或跨核迁移导致 L1/L2 Cache 失效、P99 延迟突刺，日志/MQTT 等非关键任务留在 A55；③ SCHED_FIFO 实时调度：给关键帧采集/推流线程配置适度实时优先级防后台守护进程抢占掉帧，同时严禁给忙等循环设 99 最高优先级以免饿死内核线程。',
    ref: 'src/inference/yolo_postprocess.cpp & docs/site/#cpuOffloadAndTuning'
  },
  {
    id: 'q43',
    category: 'v4l2',
    tag: 'MPP 1080 vs 1088 对齐',
    question: '为什么 4 号机 MPP 硬解输出可见高度是 1080，存储高度却是 1088？UV 平面起点怎么算，错用可见高度会偏多少字节？',
    focus: '端侧硬解内存对齐高频题：考察对 YUV NV12 物理步长、外部 DRM 缓冲池与越界防护的精确计算能力。',
    answer:
      '① 硬件对齐规则：RK3588 MPP 硬解 H.264 按 16 像素宏块对齐，1080 不是 16 的倍数（1080/16=67.5），因此向上对齐到 1088（68×16），外部 DRM 池单块容量按 mpp_frame_get_buf_size 配置为 4,177,920 B（最多 24 块）；② 地址计算：NV12 必须按存储步长 hor_stride × ver_stride 定位 UV 起点 = 1920 × 1088 = 2,088,960 B（UV 占 1,044,480 B，像素平面最低 3,133,440 B）；③ 错用后果：若误按可见 1920×1080 算 UV 起点，地址会提前 1920 × (1088 - 1080) = 15,360 B，直接导致底部 8 行出现绿条与色度错位。本项目 RGA 用可见矩形+实际 stride，OSD 按存储 stride 寻址并用 test_osd（故意用 hor_stride=2048, ver_stride=1088 并拒绝截短 UV）单测锁定边界。',
    ref: 'src/codec/mpp_decoder.cpp & src/output/osd_drawer.cpp & tests/test_osd.cpp'
  },
  {
    id: 'q44',
    category: 'v4l2',
    tag: 'DPB 参考面 / 原地 NV12 OSD',
    question: '为什么不能直接在 MPP 硬解出来的 NV12 帧上画框？你们如何在保护参考面的前提下实现“零 NV12→BGR 转换”画框？',
    focus: '考察 H.264 帧间预测（DPB）生命周期理解与硬件 2D 链路零冗余设计能力。',
    answer:
      '① 不能直写原因：H.264 后续 P 帧会继续引用 DPB（Decoded Picture Buffer）里的已解码参考表面做运动补偿预测；如果 CPU 直接把检测框像素覆盖到解码帧上，后续 P 帧会把框的像素一起当作参考纹理带偏甚至产生花屏拖影；② 本项目隔离+原地画框方案：有框帧先通过同步 RGA3（P50 2.0 ms / P99 2.5 ms）把 NV12 复制到独立的 uncached DMA-BUF 副本，再在副本上用 DMA_BUF_IOCTL_SYNC (START/END) 包住 CPU 直接写 Y/UV 平面画框与字符（P50 0.5 ms / P99 1.0 ms），随后直接将副本 fd 导入 MPP 编码器。全程无需任何 NV12↔BGR 色彩空间转换，31.5 分钟长测 28,313 帧全画框无花屏无错行。',
    ref: 'src/pipeline/stream_main.cpp & src/preprocess/rga_processor.cpp & src/output/osd_drawer.cpp'
  },
  {
    id: 'q45',
    category: 'cpp',
    tag: 'MPP 1.5.0 析构 / DPB 刷新',
    question: 'MPP 1.5.0 解码器析构前为什么要先调 api->reset(context) 再调 mpp_destroy？FrameLease 如何保障最后一个帧不悬空？',
    focus: '考察第三方 C SDK 线程/析构时序把控与多资源 RAII 联合保活能力（含严谨证据边界）。',
    answer:
      '① 先 reset 再 destroy：板端为 librockchip-mpp1 1.5.0-1，Part C 独立评审指出 H.264 DPB 清理若直接进 mpp_destroy，可能在销毁阶段向已停止的解码线程发通知；修订后对已初始化上下文先调 api->reset(context)，让 DPB 在解码线程仍可用时安全刷新，再调 mpp_destroy；② FrameLease 双重保活：FrameLease 同时持有解码器实例和外部 DRM 缓冲组共享指针，保证末帧退出或覆盖时缓冲组与解码上下文均仍有效；③ 诚实边界：最终 4 号机 Release SIGINT 0.268s、ASan SIGTERM 5.282s、31.5m 长测 SIGTERM 0.468s 均零报错退出且无 /proc 残留，但缺少修订前带该 DPB 崩溃栈的对照组，复述时需如实区分“代码时序与评审依据”和“实测退出表现”。',
    ref: 'src/codec/mpp_decoder.cpp & docs/M3_DEBUG_LESSONS.md (§5.2)'
  },
  {
    id: 'q46',
    category: 'v4l2',
    tag: 'GOP=15 / B 帧 / 等 IDR 重连',
    question: '你们 1N 推流为什么关掉 B 帧（has_b_frames=0）并设 GOP=15？RTSP 重连成功后，为什么推流端和拉流端还要等待带 SPS/PPS 的 IDR 帧？',
    focus: '考察视频编解码低延迟取舍与流媒体断线重连协议栈健壮性。',
    answer:
      '① 关 B 帧 + 短 GOP 取舍：B 帧需要双向参考未来帧并引入解码显示重排缓冲，会直接抬高实时流端到端延迟；设为 Constrained Baseline (has_b_frames=0) 消除重排等待；GOP=15 对应 15 FPS 即每 1 秒出一个随机接入点，换取重连/新读端 1 秒内秒开画面（代价是更频繁的 I 帧码率开销）；② 重连必须等带 SPS/PPS 的 IDR：RTSP ANNOUNCE/SETUP/RECORD 建连成功只证明 TCP 传输层通了，若直接发 P 帧，新连接的解码器既没有 SPS/PPS（宽高/profile 参数）也缺少参考帧。因此 1N MppEncoder 设 MPP_ENC_HEADER_MODE_EACH_IDR 保证每个 IDR 前必带 SPS/PPS，推流重连（实测约 3s 恢复 15.00 FPS）和 4 号机 RtspSource 均规范化 Annex-B 并等待首帧含参数集的 IDR 才重置解码器。',
    ref: 'src/codec/mpp_encoder.cpp & src/stream/rtsp_publisher.cpp & src/stream/rtsp_source.cpp'
  },
  {
    id: 'q47',
    category: 'debug',
    tag: '软硬编公平对照（降 CPU 89.7%）',
    question: '在 1N 上软件 libx264 和硬件 MPP 编码都能跑出 ~15 FPS（受限于 IMX415 帧率），你怎么设计公平对照来证明 MPP 大幅降本？',
    focus: '考察基准测试（Benchmark）边界对齐思维：帧率被上游限速时，如何对齐输入源、辅助进程成本与计时口径。',
    answer:
      '① 锁定同源同参数：同用 1N IMX415 1920×1080 NV12 采 900 帧、目标 15 FPS / 5 Mbps CBR、GOP=15、bf=0，推同一 TCP MediaMTX；② 对齐采集供帧成本：因 FFmpeg CLI 无法直接打开该 rkisp multiplanar 节点，软件组复用 V4l2Camera 经管道喂给 libx264 ultrafast zerolatency，统计 CPU 时必须把 FFmpeg (135.021%) 与供帧进程 (9.199%) 合并计为 144.219%；③ 对比结果：MPP DMA-BUF 硬编（mpp_buffer_import 零拷贝）仅占 14.804% CPU（编码均耗 20.332 ms vs x264 34.012 ms），在同频 15 FPS 下进程 CPU 直降约 89.7%，彻底把 RK3566 四核解放出来。',
    ref: 'src/ipc/ipc_main.cpp & docs/BENCHMARK_TEMPLATE.md (§4.1)'
  },
  {
    id: 'q48',
    category: 'debug',
    tag: '退出前 FD 3→6 / closelog',
    question: '1N 退出前曾报 FD 8→9，4 号机退出前也打印 stream_fds before=3 after=6，怎么判断是真泄漏还是第三方库静态生命周期？',
    focus: 'Linux 系统级排障必杀题：考察 strace 系统调用跟踪、objdump 反汇编库符号与运行期资源曲线实证方法。',
    answer:
      '不盲目强关句柄，先追内核 open/close 归属：① 1N（Part B）：strace 对照发现多出的 FD 是 MPP 初始化 syslog 产生的 /dev/log socket，在应用统计后才随进程关闭，流水线析构后显式调 closelog() 即复验回 8→8；② 4 号机（Part C）：strace 对齐 /proc/self/fd 时点，证实 /dev/dma_heap/system-uncached 与 /dev/dri/card1 均在应用析构打印之后由库静态析构成功 close；再对板端 librga.so.2.1.0 执行 objdump -d --disassemble=c_RkRgaDeInit 实证其仅有一条 ret 指令，不主动关 /dev/rga 而由进程退出时内核回收；③ 运行期曲线兜底：31.5 分钟长测从第 60s 起 1N FD 恒为 22、4 号机 FD 恒为 80（RSS 零增长），退出后进程回收零残留，确证零泄漏。',
    ref: 'src/ipc/ipc_main.cpp & docs/M3_DEBUG_LESSONS.md (§4.4, §5.4)'
  },
  {
    id: 'q49',
    category: 'debug',
    tag: 'Wi-Fi RTSP 慢读按会话归因',
    question: 'RTSP 走的是可靠 TCP，为什么 Windows 长测早期还是看到损坏宏块与 reader is too slow？怎么证明最终录制链路完全健康？',
    focus: '考察服务端/客户端/无线链路排障隔离能力：区分“TCP 传输不丢包”与“应用发送队列溢出丢包”，以及收/解拆分验证。',
    answer:
      '① 为什么 TCP 也会丢帧：TCP 保序重传不代表应用不丢；当 Wi-Fi（实测 4 号机开 power_save 时 ping 8 次超时 3 次、抖动 431–3,031 ms）出现长达秒级卡顿时，MediaMTX 出包队列（默认 writeQueueSize=512）在发送前就会溢出并主动丢弃老包（reader is too slow），导致客户端收到残缺 P 帧宏块；② 排查与隔离：调大 writeQueueSize=2048、长测期临时关闭 4 号机 wlan0 power_save（测完恢复 on）、Windows 端拆分“RTSP/TCP 原码流录制到 NUT（-c:v copy）”与“离线 -xerror 全帧解码”；③ 按会话 ID 审计：最终 30:05 录制（27,066 帧，drop_frames=0，-xerror 解码 exit=0，PTS 严增最大间隔 137.444 ms），MediaMTX 仅有的 3 条告警按会话 ID 核对全属于录制前 ffprobe 探测会话（82c5e27e），录制会话（0f6b3c89）0 告警。同时严谨标注：队列、关节能与时变 Wi-Fi 共同作用，单因素贡献需逐项控制复跑。',
    ref: 'scripts/m3c_mediamtx.yml & docs/M3_DEBUG_LESSONS.md (§5.5)'
  },
  {
    id: 'q50',
    category: 'debug',
    tag: '板内延迟口径 & Sanitizer 边界',
    question: '4 号机长测的 113.5 / 182.5 ms 延迟到底包含哪些阶段？为什么说 CTest exit=0 或单次 TSan 通过也要核对覆盖边界？',
    focus: '考察大厂极其看重的“口径严谨度”：不夸大延迟范围、不把编译器跳过或空测试当成全覆盖。',
    answer:
      '① 延迟口径与排障方向：113.5 ms (P50) / 182.5 ms (P99) 是鲁班猫 4 板内单调时钟从 av_read_frame 返回访问单元到输出 av_write_frame 成功的端到端耗时（28,313 帧、0.5 ms 分桶；第 2 分钟 vs 末分钟窗口均值 82.33→90.50 ms 无积压），因跨板 SEI 采集时间戳未启用，它不含 1N 采集编流与 Windows 播放渲染；分段看解码 66.5/129.0 ms（含收包等帧）和编码 10.5/64.0 ms 是 M5 优先剖析对象；② 测试门禁边界：4 号机 CTest 3.18.4 在源码根目录跑 --test-dir 会静默报 No tests were found 仍退出 0，必须进构建目录先 ctest -N 确认跑满 7/7；1N 在 GCC 12.2 下 osd_drawer.cpp:174 的 atomic_thread_fence 触发 -Werror=tsan 编译报错（属编译器诊断而非运行时竞争），故 1N 验收并发集 3/3、4 号机 GCC 10.2.1 跑通全量 TSan 7/7。',
    ref: 'src/pipeline/stream_metrics.hpp & docs/M3_DEBUG_LESSONS.md (§2.1–2.2, §5.6)'
  },
  {
    id: 'q51',
    category: 'cpp',
    tag: 'ReorderBuffer 延迟上界与实测',
    question: '三核乱序重排可能引入的最大延迟是多少？你们在板端有没有实际验证过？',
    focus: '考察并发系统尾延迟定量分析能力，以及严谨区分“端到端实测包含重排”与“纯重排独立打点缺口”的工程诚实度。',
    answer:
      '① 三层封顶上界：常态下三核并行 NPU 耗时 P50 26.0 / P99 31.5 / max 51.2 ms，核间快慢差引起的纯重排等待通常仅数毫秒、极端约 25–50 ms；最坏窗口滞留受 window_ 限制（Part C 为 NpuPool(4,4) window_=4，M4 演进收紧至 capacity=4, window_=3），15 FPS 下最多攒 3~4 帧（~200–267 ms）即触发 newest - next_ >= window_ 跳号；编码前另有 max_lag_ms = 450.0 硬上限，超时直接 stale_drops 丢弃防雪崩；② 实际验证与边界：31.5 分钟长测 28,313 帧 reorder_skips_total=0，含重排在内的板内总延迟 P50 113.5 / P99 182.5 / max 247.025 ms，1,884 个逐秒窗口 reorder_queue 均值仅 0.031（仅第 3 秒启动建连峰值 7、第 4 秒清零）；另加 120.245 FPS 50/50 零跳过与 TSan 7/7 600 帧并发单测。同时如实界定边界：现有 10 段直方图未对 push()→pop() 纯重排等待单独打点，也未在板端人为对单核注入 +100 ms 延迟测试。',
    ref: 'src/inference/reorder_buffer.cpp & src/pipeline/stream_main.cpp (L46, L358) & outputs/edgevision-m3-part-c/soak-summary.log'
  },
  {
    id: 'q52',
    category: 'v4l2',
    tag: 'Linux IPC 选型与项目映射',
    question: 'Linux 教材里的管道、消息队列、信号量、共享内存，你们核心视频链路为什么几乎没直接调 pipe/mq_open/shm_open/sem_t，反而选了“单进程多线程 + DMA-BUF mmap + 独立 MediaMTX”？',
    focus: '考察能否把 Linux 系统编程八股文（进程/线程/IPC）真正结合 1080p 零拷贝与故障隔离诉求讲清选型理由。',
    answer:
      '① 进程边界按“隔离 vs 搬运”划线：1N 与 4 号机拆出 MediaMTX 独立进程负责 RTSP 协议栈与多客户端慢读隔离，重启分析不掉监听；而分析链自身（解码→预处理→3核NPU→OSD→编码）全合入单进程多线程（ev_ipc 与 edge_vision），天然共享虚拟地址与 dma_fd，避开跨进程 shm_open + SCM_RIGHTS 传 fd 与状态探活开销；② 为什么不用 pipe / mq_open：两者都要经过内核缓冲区多次数据拷贝且不适合 4.18 MB NV12 帧，本机跨进程分发改用 TCP 回环 Socket（仅验证脚本 m0_camera_preview.py 用过 pipe），同进程改用 zero-copy 的 BoundedQueue 与 ReorderBuffer 传轻量句柄；③ 为什么说是“变体共享内存”：驱动导出的 dma_fd 通过 mmap(..., MAP_SHARED, fd, 0) + DMA_BUF_IOCTL_SYNC 与 V4L2/MPP/RGA/NPU 共享同一块物理内存页，比普通 shm_open 更贴近嵌入式零拷贝本质。',
    ref: 'src/pipeline/stream_main.cpp (L218) & src/capture/v4l2_camera.cpp (L243-255) & src/common/bounded_queue.hpp'
  },
  {
    id: 'q53',
    category: 'v4l2',
    tag: 'SIGPIPE / std::mutex / sem_t',
    question: 'ev_ipc 和 edge_vision 启动时为什么要调 signal(SIGPIPE, SIG_IGN)？另外代码里的 std::mutex、atomic 与 POSIX pthread_mutex_t、sem_t 有什么联系和取舍？',
    focus: '考察 Linux 信号实战盲区（SIGPIPE 杀进程）以及 C++17 并发库在 Linux NPTL 下的底层本质。',
    answer:
      '① SIGPIPE 保命机制：当通过 RTSP/TCP 推流时若对端 MediaMTX 或客户端意外断开，继续往该 socket 写数据时内核默认发送 SIGPIPE 直接终止整个进程；启动时配合 pthread_sigmask(SIGINT/SIGTERM) + sigtimedwait 的同时设置 signal(SIGPIPE, SIG_IGN)，就能让 write 返回 -1 (EPIPE)，交由推流逻辑报错重连而非进程猝死；② std::mutex 与 POSIX 互斥锁：在 Linux GCC (libstdc++) 下，std::mutex 与 std::condition_variable 底层直接封装 pthread_mutex_t（futex）和 pthread_cond_t，且与 std::thread (NPTL pthread) 无缝配合 pthread_sigmask；③ 为什么用 atomic + cond_var 替代 sem_t：如 gateway_inference.hpp 用 atomic<size_t> *in_flight_ < 4 配合 Lease RAII 析构 --*slots 实现无阻塞槽位准入（计数信号量思想），队列用 mutex_ + not_full_/not_empty_ 条件变量取代 sem_init/sem_wait，因为 stop() 时条件变量配合谓词 notify_all() 可干净安全地唤醒全部等待线程不卡死。',
    ref: 'src/ipc/ipc_main.cpp (L252-263) & src/pipeline/stream_main.cpp (L538-570) & src/pipeline/gateway_inference.hpp (L22-69)'
  },
  {
    id: 'q54',
    category: 'ai',
    tag: '缓存一致性深挖 & 预热失败',
    question: '追问到底：H1 为什么“缩小灰边条带 + 加内存屏障”在旧 rknn_create_mem 上还是错 40/120，而换成 system-uncached-dma32 + rknn_create_mem_from_fd 就能彻底实现缓存一致？',
    focus: '考察底层硬件缓存一致性本质：区分“内存指令屏障”与“D-Cache 刷脏”，以及 uncached DMA heap 如何从页表根除撕裂。',
    answer:
      '① 预热失败的本质与危害：infer_demo 在正式计时前会连跑 15 帧同一静态图做预热并要求每帧框完全一致；10 次独立启动有 3 次在帧 ID 1/2 报错（hash[0] 在 3 核上算成 3 个错误 RGB 哈希而非 11651724640896009664）。真实 RTSP 流没有参考图比对，35.8% 的污染率会静默变成漏检、误报和框抖动；② 为什么加屏障还错 40/120：atomic_thread_fence(seq_cst) 只保证 CPU 访存指令顺序，不会把 L1/L2 D-Cache 里的 64B 脏缓存行推回 DDR 或作废；只要页还是 Cacheable GEM，CPU 写灰边或初始化残留的脏行就可能延后驱逐覆盖 RGA3 DMA 直写 DDR 的图像；③ 为什么 uncached-dma32 根治：通过 /dev/dma_heap/system-uncached-dma32 分配并以 mmap(MAP_SHARED) 映射后，CPU 页表走非缓存/写合并属性，完全旁路 L1/L2 D-Cache、不产生任何 Dirty 行；再配合 DMA_BUF_SYNC_START/END + fence 收口后交给 RGA3 IM_SYNC 和 rknn_create_mem_from_fd，CPU/RGA3/NPU 看到同一份物理 DDR，实现 0/120 污染与 50/50 零故障（同时严谨标注：旧脏行精确驱逐时序无硬件跟踪，属实验确证基础上的合理机制推断）。',
    ref: 'src/inference/rknn_detector.cpp (L194-228) & src/preprocess/rga_processor.cpp (L128-168) & docs/M3_DEBUG_LESSONS.md (§3.3)'
  },
  {
    id: 'q55',
    category: 'debug',
    tag: 'M4 模拟供流 & 新旧 CLI 兼容',
    question: 'M4 为什么用 1N“一真三录（-stream_loop -1 -re -c:v copy）”供四路而不实时重编？怎么证明兼容 M3 单路模式？',
    focus: '考察 DoD 1：低负载可重复施压、GOP=15/无 B 帧保留、故障隔离灵活性以及 CLI 回环验证。',
    answer:
      '① 为什么选一真三录：三段从 /cam 顺序录制约 12 秒实景码流（1080p15, GOP=15, has_b_frames=0），用 FFmpeg -stream_loop -1 -re -c:v copy 循环发往 /sim1..3；省去 3 路实时重编开销（M3B 1N 单路软编 CPU 达 144.2%，而 M4 四路稳定供流期间 1N 整板 CPU 仅 23.381%，ev_ipc RSS 28,636→28,900 KiB、FD 恒 22），且三路可独立启停实现确定性故障注入（同时如实说明：未经四路真实传感器物理并发对照）；② CLI 兼容验证：4 号机同时保留 M3 的 --src/--out 单路模式与 M4 的多 --channel 网关模式，双模式都在无帧 RTSP 回环下验完退出，退出码 0、FD 严格 3→3。',
    ref: 'scripts/m4_1n_sim_streams.sh & docs/M4_DEBUG_LESSONS.md (§2.1, §3.4)'
  },
  {
    id: 'q56',
    category: 'cpp',
    tag: 'M4 共享 3 核池 + 逐路准入隔离',
    question: '4 路并发共享 3 核 NPU 时，为什么工人线程完成顺序不能直接给 ByteTracker？如何防止 1 路异常饿死其他 3 路？',
    focus: '考察 DoD 1/2：跨核乱序对追踪器的破坏、channel_id 路由 + 独立 ReorderBuffer，以及 ChannelInference 每路限流与租约控制。',
    answer:
      '① 乱序与路由：3 个 Worker 完成快慢不一，若不按 channel_id 分流和按 frame_id 还原时间序，跟踪器会把前后帧倒置或跨通道错联，直接算错 Kalman 速度与 ID；② 每路准入 ≤4 与背压隔离：ChannelInference 为每路维护独立 in_flight 原子计数（上限 4）与 Lease RAII（租约覆盖排队、推理、保序和 OSD 消费全周期，释放才 --*slots）。某路满 4 帧只丢弃本路最新解码帧并立刻还回 DRM DMA-BUF，且不消耗推理帧号（不制造保序缺口）；③ 验证数据：合成测试故意卡死 1 路（ch2 保留 4 租约+1 背压丢弃），健康路 ch9 依然有序消费且退场租约归零；实流 21 分钟三核 NPU 负载极度均衡（30.01% / 30.34% / 30.35%），四路 reorder_skips 全为 0。',
    ref: 'src/pipeline/gateway_inference.hpp & tests/test_gateway.cpp & docs/M4_DEBUG_LESSONS.md (§2.2)'
  },
  {
    id: 'q57',
    category: 'ai',
    tag: 'M4 纯 C++17 ByteTrack & B1 早交叉',
    question: '为什么不选 SORT 或 DeepSORT，而是手写纯 C++17 ByteTrack？请讲清 B1“早交叉（crossing 34）串号”怎么定位并根治的？',
    focus: '考察 DoD 2/4：高低分两阶段关联规则、零额外 NPU/OpenCV 开销取舍、Kalman 速度初始化与精确协方差推导。',
    answer:
      '① 算法选型：8 维常速 Kalman 配合匈牙利 1-IoU 与同类门控，第一阶段用高分框匹配已确认（含 Lost）轨迹，第二阶段用低分框专门拯救上一帧仍可见的未匹配已确认轨迹（短遮挡不断轨、低分不新建），同时避免 DeepSORT 额外上 NPU 跑 ReID 抢算力、零 OpenCV/Eigen 依赖直接跑双板 Sanitizer；② B1 早交叉排障：初版 crossing(104) 通过但换早交叉 crossing(34) 立刻报 Crossing swapped track IDs——因为单点初始化时 vx=vy=0，前几帧刚建立观测时预测框明显滞后，两目标交叉时预测位置落在对侧导致精确匈牙利指派也能错换 ID；③ 数学修复：对相邻连续的第 1、2 帧命中，直接用 z2 初始化位置、z2−z1 初始化 vx/vy，并按独立同方差 R 写入精确协方差 Var(z2−z1)=2R、Cov(z2,z2−z1)=R（跳帧则走常规 Kalman 更新），此后 crossing(34)/(104) 在两板 6 轮测试均逐帧 ID 全过。',
    ref: 'src/tracking/byte_tracker.cpp & tests/test_tracker.cpp & docs/M4_DEBUG_LESSONS.md (§2.4, §3.1)'
  },
  {
    id: 'q58',
    category: 'cpp',
    tag: 'M4 跨板 TSan (B2) & WakePipe + N1',
    question: '为什么 M4 Part A 首轮 1N (GCC 12.2) TSan 能过 wait_until，4 号机 (GCC 10.2) 却报 double lock of a mutex？又是如何顺带关闭 M3 N1 的？',
    focus: '考察 DoD 3/4：区分编译器插桩误报/运行时兼容性与真实竞争、WakePipe + poll() 替代方案及 6 轮 10/10 双板签字口径。',
    answer:
      '① B2 定位：4 号机上 TSan 在 test_gateway 与 MqttReporter 报错 double lock of a mutex，但两板 Release/ASan 及 1N GCC 12.2 全通过；两条栈均落在 condition_variable::wait_until 后，归因到 4 号机较老 libtsan.so.0 对定时条件变量底层解锁拦截漏记；② 修复方案：MqttReporter 丢弃锁内 timed wait，改用自关闭非阻塞 RAII WakePipe + 锁外按单调时钟期限 ::poll()（既保证停机和入队瞬时唤醒，又不会让重连退避被误打断），客户端 socket 等待也配唤醒管道，test_gateway 改原子定时轮询；③ M3 N1 关闭与门禁成果：在 osd_drawer.cpp 用 #if !defined(__SANITIZE_THREAD__) 屏蔽会触发 GCC 12 -Werror=tsan 的 fence 诊断（保留生产 fence 与 DMA-BUF SYNC），最终 1N 与 4 号机的 Release/ASan(-fno-pie -no-pie)/TSan 六轮配置编译 CTest 全部 10/10（0 警告），六轮 MQTT 单测 FD 严格 5→5。',
    ref: 'src/output/mqtt_reporter.cpp & src/output/osd_drawer.cpp & docs/M4_DEBUG_LESSONS.md (§3.2–§3.4)'
  },
  {
    id: 'q59',
    category: 'v4l2',
    tag: 'M4 异步 MQTT 3.1.1 & 故障注入隔离',
    question: '为什么选择纯 POSIX TCP MQTT 3.1.1 + DropOldest(256) 而不直接调 libmosquitto 或同步发？如何实证断一路源 / 断 Broker 的故障隔离？',
    focus: '考察 DoD 5/6：热路径解耦、冷却去重周期、Debian 11 旧源依赖核验，以及按故障窗口对比健康通道的数据审计方法。',
    answer:
      '① 架构解耦：消费线程仅在极短锁内拷贝事件到 DropOldest(256) 队列（宁丢最旧告警不阻塞视频流），后台线程做 JSON 转义、按 (ch, track_id) 去重与 5,000 ms track_active 冷却、0.5s→5s 退避重连，零外部 C 库强依赖且回环 Mock 可测（同时如实说明 M4 仅实现 clean session / QoS 0，未测 QoS 1/TLS）；② 装源排障与双故障实测：针对 Debian 11 旧源 404/断连，从 Archive 取回 5 包比对 APT SHA-256（apt_match=yes）安装 mosquitto 2.0.11 并关自启；实流单停 sim2 12.024 s（ch2 14 个零窗），ch0/1/3 仍保持 14.941/15.012/15.012 FPS 且停后 ch2 自动找回 IDR 恢复（首恢复窗 15 入/7 发布）；单停 mosquitto 18.229 s（18 窗），四路视频稳跑 14.963–15.019 FPS，mqtt_connected 1→0→1、drops=0、重启后原订阅续收 134 条。',
    ref: 'src/output/mqtt_client.cpp & src/output/mqtt_reporter.cpp & docs/M4_DEBUG_LESSONS.md (§2.5, §4.1–§4.3)'
  },
  {
    id: 'q60',
    category: 'debug',
    tag: 'M4 60 FPS 口径 · NPU [?] · FD 与隐私边界',
    question: 'M4 长测跑出 59.9547 FPS、NPU P50 从 26 ms 降到 18 ms，能不能直接说 NPU 因四路并发提速了 30%？运行时 FD 177 与退出快照 3→6 又怎么解释？',
    focus: '考察 DoD 6/7 极度看重的工程诚实度：区分观察事实与 [?] 待证假设、多维指标边界以及脱敏要求。',
    answer:
      '① NPU 26→18 ms 的严谨边界 [?]：M3 Part C 单路 NPU run_ms P50 为 26 ms，M4 四路下为 18 ms；合理猜测是四路连续到帧减少了 devfreq 低频驻留与升降频等待，但当前 resources.csv 未采样 cur_freq 和 SoC 温度且输入并发同时改变，绝不能直接归因为“并发加速”，已列为 M5 同板固定频率 vs 默认调频的定量对照项；② 59.9547 FPS 口径（1,260s 就绪，总 75,641 入/75,623 出，ch0-3 P50 93.5–102.5 / P99 146.5–167.5 ms）：它是 4 本地发布端吞吐，PC 仅对 /ev0 验了 180s 持续拉流，3,997/3,997 MQTT 通过 schema+生命周期校验；③ FD 177 vs 3→6 [?]：177 是运行期稳态截面（全程恒定不涨、RSS 122,732→123,780 KiB、SIGTERM ~0.37s 退出 0），3→6 是 main 进入前与 closelog() 后快照（fd-probe.c 源码已就位，具体 3 个句柄归属待跑快照实锤）；展示上严守脱敏不放含人像/工位原图。',
    ref: 'outputs/edgevision-m4-part-b/summary.json & outputs/edgevision-m4-part-b/fd-probe.c & docs/M4_DEBUG_LESSONS.md (§5.1–§5.4)'
  },
  {
    id: 'q61',
    category: 'debug',
    tag: 'M5 perf 剖析 35.37% H.264',
    question: 'M5 用 perf 测四路硬编网关时，为什么头号 CPU 自耗时热点既不是 RKNN 后处理也不是 RGA，而是 ev::h264_nal_types (35.37%)？',
    focus: '考察“先测量再优化”：PMU 硬件采样口径、硬件编解码之外隐藏的逐字节 Annex-B 扫描开销，以及诚实报道优化边界。',
    answer:
      '① PMU 实测排行：先按 APT SHA-256 补齐 linux-perf-5.10 (5.10.262) 并拆开离线 record 与 report --stdio，在 4 路 5 Mbps 带载采集 1,820 个硬件 cycles 样本（0 lost）：Self cycles 第一名是 ev-output 线程在 MppEncoder::encode 取包后扫描 Annex-B 起始码的 ev::h264_nal_types（35.37%），远超 ev::YoloPostProcess::run（7.99%）、decode_distance（2.43%）及内核 __pi___inval_dcache_area（2.06%）；② 工程启示：硬件编解码只是把像素压缩搬给 VPU，但每路硬编输出包后软件层若仍做逐字节起始码扫描解析，四路聚合起来反而成了 CPU 头号热点（同时也严格说明，librknnrt.so 部分栈只解析到地址且本轮尚未对“优化扫描后”做对比测速）。',
    ref: 'src/codec/mpp_encoder.cpp & src/codec/h264_packet.hpp & docs/M5_DEBUG_LESSONS.md (§3.1)'
  },
  {
    id: 'q62',
    category: 'cpp',
    tag: 'M5 A76 绑核 + SCHED_FIFO 权衡',
    question: 'M5 Part A 四组调度矩阵里 B 组 (--pin-a76) 最高通道 P99 最低 (154.0 ms)，为什么 12h 拷机却选用 C 组 (--pin-a76 --rt-prio 20)？非 root 与共享锁踩了什么坑？',
    focus: '考察看穿 P99 vs Max 长尾尖峰的权衡能力、thread_scheduling 回退核验以及特权锁 EACCES 修复。',
    answer:
      '① Config C 权衡：180 s 受控对照（每次冷却至 ≤41.5°C）中，A 基线最高通道 P99 170.5 ms / Max 256.9 ms；B 只绑 A76（CPU4–7 给 ev-npu/output、CPU0–3 给 ingest/mqtt）虽将 P99 压到 154.0 ms，但突发 Max 飙至 512.757 ms；C 在绑核基础上为 7 条热路径线程（及继承的 4 条 MPP 编码线程）设 SCHED_FIFO 20，既把最高通道 P99 从 170.5 压到 161.5 ms（ch1–3 更稳居 122–129 ms），又把 Max 锁在 278.531 ms，避免了 B 与 D（501.6 ms）的半秒尖峰；② 非 root 与锁坑：test_stream_tuning 在两板 UID 1000 下实测 FIFO 遇 EPERM 后回退 SCHED_OTHER 并用 pthread_getschedparam 复核；另外首轮 sudo 启动时监督器以创建模式打开已有的 /tmp/edgevision-m3-hardware.lock 触发 EACCES，改为“先只读打开，缺失再 O_CREAT|O_EXCL 创建”后全部复跑通关。',
    ref: 'src/common/thread_scheduling.{hpp,cpp} & tests/test_stream_tuning.cpp & docs/M5_DEBUG_LESSONS.md (§2.1, §3.2)'
  },
  {
    id: 'q63',
    category: 'ai',
    tag: 'M5 devfreq 证伪 & Immediate Out',
    question: 'M5 如何通过对照实验证伪 M4 的“NPU 26→18 ms 源自 devfreq 低频驻留”猜想？MPP_DEC_SET_IMMEDIATE_OUT 效果这么猛为何却没进默认主线？',
    focus: '考察严谨对照方法论：控制变量证伪猜测，以及不因单通道亮眼 P50 而盲目全局开关的工程克制。',
    answer:
      '① NPU devfreq 证伪：在 4 号机固定同一 1N /sim1 源、模型与三核池，在相同热起点（38.85°C）分别用 rknpu_ondemand 与 performance 跑 60 s，结果显示两组 60 个逐秒 cur_freq 均全部钉在 1,000 MHz，且单路 NPU P50/P99 几乎全同（25.0/30.5 ms vs 25.5/30.5 ms），而在四路 rknpu_ondemand 下却又稳复现出 17.5 ms——从而直接证伪“低频驻留”假设，把真正原因（并行提交、缓存/DMA 竞争态势等受控变量）如实保留为 [?]；② Immediate Out 评估：mpp_init 前设 MPP_DEC_SET_IMMEDIATE_OUT 后，ch0/ch1 解码 P50 从 66/63.5 ms 暴降至 2.5/3.5 ms（ch0 总 P99 168→94 ms），但 ch2 仍为 61.5 ms 且 ch3 尾部恶化（106.5→128.5 ms），故将其隔离为实验变体，12h 长测坚守稳健的 Config C + 常规解码组合。',
    ref: 'src/codec/mpp_decoder.cpp & docs/M5_DEBUG_LESSONS.md (§2.2, §3.3)'
  },
  {
    id: 'q64',
    category: 'v4l2',
    tag: 'M5 1N 实机 DTS & lsmod 误区',
    question: '为什么在鲁班猫 1N 上 lsmod 看不到 imx415 模块？你是如何用活体 DTS、media-ctl 与 v4l2-ctl 纠正“4-lane + rkcif + NM12”纸面误判的？',
    focus: '考察嵌入式驱动实机查证能力：built-in 驱动排查、双向 remote-endpoint 解析与单平面 vs 多平面 NV12 API 辨析。',
    answer:
      '① 确认 builtin 驱动：先留意非交互 PATH 缺 /sbin 致 modinfo 报 127，改调 /sbin/modinfo imx415 返回 filename: (builtin)，再用 zgrep CONFIG_VIDEO_IMX415=y /proc/config.gz、modules.builtin 及 sysfs /sys/bus/i2c/devices/1-001a/driver 软链与 kallsyms 符号交叉坐实；② 纠正三条纸面误判：沿 DTS 双向 phandle 与 remote-endpoint 解析并核对 status，确认 IMX415 实际启用 data-lanes = <1 2>（双 lane CSI-2 + 固定 37.125 MHz xvclk）→ rockchip-csi2-dphy0 → rkisp-vir0（rkcif_mipi_lvds 及 sditf 均 disabled！）；media-ctl -p 实查开启链路从 SGBRG10/3864×2192 进 ISP crop 到 3840×2160，由 rkisp_mainpath 输出到 /dev/video0；v4l2-ctl 回读证实虽采用 MPLANE API，FourCC 为 NV12 且 num_planes=1（单连续平面 stride=1920, sizeimage=3,110,400），仅需导出 plane 0 的 dma_fd（同时严守边界：因板端无 source 树，精确驱动 commit 与逐行 I²C 寄存器保留 [?]）。',
    ref: 'docs/IMX415_DRIVER_NOTES.md (§1–§4) & src/capture/v4l2_camera.cpp'
  },
  {
    id: 'q65',
    category: 'v4l2',
    tag: 'M5 imx415 生命周期 · EXPBUF · EAGAIN',
    question: '结合 IMX415 驱动、rkaiq_3A_server 与 V4l2Camera，讲清传感器开流到 VB2 DMA-BUF 所有权流转；EXPBUF 报错、poll 后 EAGAIN、停流挂起分别查什么？',
    focus: '考察 IMX415_DRIVER_NOTES.md §3–§6：驱动层 probe/PM/s_stream/控件、AIQ 3A 闭环，及用户态持帧与 QBUF 生命周期保护。',
    answer:
      '① 全栈串讲：imx415_probe 解析 fwnode lane 数、取时钟/复位/dummy regulator（日志 Failed to get power-gpios 后仍读出芯片 ID 0xe0），异步匹配进媒体图后由 pm_runtime 管上下电，s_stream(1) 重放控件并清 0x3000 standby；rkaiq_3A_server 消费 /dev/video8 ISP 统计经 /dev/video9 反馈回写参数并调 subdev3 曝光/增益/VBLANK（2192+58=2250 → 曝光上限 2242）；② 所有权循环：用户态 REQBUFS(MMAP) → EXPBUF 导出 plane 0 dma_fd → QBUF → STREAMON → poll(video_fd, eventfd) → DQBUF；aliasing shared_ptr + HeldFrame 保证在 MPP 消费完最后一个引用后才调用 release_cb 在持锁开流态下重新 QBUF，避免 fd 虽在却被 ISP 过早覆写花屏；③ 三类排障：EXPBUF 查 MMAP 类型/index/plane 0；poll 后 EAGAIN 为非阻塞竞态正常处理并校验 bytesused；掉帧/挂起对照 CSI/ISP stream 日志与消费者是否未还帧或未唤醒 eventfd。',
    ref: 'docs/IMX415_DRIVER_NOTES.md (§3–§6) & src/capture/v4l2_camera.cpp & src/codec/mpp_encoder.cpp'
  },
  {
    id: 'q66',
    category: 'debug',
    tag: 'M5 12h 脱离监督器与校验器修复',
    question: '12 小时跨夜拷机是怎么脱离 SSH 独立运行并定时协同退出的？演练和离线分析时抓到了哪些监督器与校验器 Bug？',
    focus: '考察大型长稳实验工程化：setsid 脱离会话、O_CREAT|O_EXCL 独占锁、双板时差编排，以及演练 smoke-01 和校验器口径修复。',
    answer:
      '① 脱离守护与协同退场：m5_12h_soak.py 用 start_new_session=True 忽略 SIGHUP 把 stdout/stderr 落本地，配 /tmp/edgevision-m3-hardware.lock (O_RDONLY 后 O_CREAT|O_EXCL 非阻塞 flock) 严守单写者原则，先启 1N 跑满 43,500 s（12h05m）供流、后启 4 号机 Config C 跑 43,200 s（12.000 h），确保 4 号机先在单调时钟到时后发送 DISCONNECT 与 SIGTERM 优雅退场（均 exit=0），1N 随后收尾，全程零 SSH 长连接依赖，回传用字节数+SHA-256 核对 15/12 文件；② 抓出的 3 个工具 Bug：smoke-01 修复多 FFmpeg 子进程与 mqtt-json 独立 PID/stderr 跟踪；Phase 1 修复把逐窗 published 误当累计求差，并对延迟超时的 SSH 就绪窗口改从就绪第 90–119s 板端采样补证；Phase 2 修复 M5 MQTT 校验器拒绝 6 条合法零基 frame_id=0 启动事件的假阳性，随后双校验器核对 89,955/89,955 (100%) 全部合法。',
    ref: 'scripts/m5_12h_soak.py & docs/M5_DEBUG_LESSONS.md (§2.3, §5.1–§5.2)'
  },
  {
    id: 'q67',
    category: 'debug',
    tag: 'M5 12h 帧账 · FD 3→6 实锤 · MQTT',
    question: '12 小时长测里，总输入与发布差 16 帧、每路 s=60 后 0 空发布窗、3→6 FD 退出快照归因，以及 89,955 条 MQTT 怎么严丝合缝地对账？',
    focus: '考察 DoD 账本闭环：区分计数器边界、结合 live FD 探针闭环 M4 遗留问题、核对双校验器零丢失。',
    answer:
      '① 帧账与尾部：4 号机累计输入 2,592,110、解码 2,592,106、编码/发布/标注各 2,592,094 帧（60.0003 FPS，仅差 16 帧 = 0.000617%，Hour 1–12 稳在 60.00104–60.00597 FPS），decode/publish/reorder/inference 丢帧均为 0，仅 Backpressure 11、Stale 1、源拒收 20（计数边界在 input 前）及收尾瞬时在途，s=60 后全通路 0 空窗；1N ev_ipc 发布 652,509 帧 (15.000 FPS, 0 丢帧)；② FD 3→6 最终闭环：M5 live FD 探针在 4 号机实测证实 closelog() 后的额外 3 个描述符正是 /dev/dma_heap/system-uncached、/dev/dri/card1 与 /dev/rga（SDK 进程级析构晚于 main 快照），稳定运行期则严格恒定在 179（1N 恒 22），且事后审计残留进程与监听全为 0；③ MQTT 对账：应用 mqtt_sent=89,955、mqtt_drops=0、reconnects=0，mosquitto_sub 实收 89,955 条零差额，M5 结构校验与 M4 生命周期校验双重 exit=0。',
    ref: 'docs/BENCHMARK_TEMPLATE.md (§5) & docs/M5_DEBUG_LESSONS.md (§3.4, §5.3–§5.5)'
  },
  {
    id: 'q68',
    category: 'debug',
    tag: 'M5 RSS 平台 · 温控 [?] · 诚实边界',
    question: '如何用 12 小时 RSS 与双板温控数据严谨证明“无泄漏、4 号机无热降频”，同时把 1N 高温区间微降频、内核 commit 等保留为诚实 [?] 边界？',
    focus: '考察资深工程师的证据分寸感：区分平缓平台期 vs 微小 OLS 斜率、区分未见降频日志 vs 缺失亚秒级限频探针。',
    answer:
      '① 零泄漏证据链（三方互证）：4 号机 edge_vision 第 5–12 小时每小时 RSS 中位数严格锁死在 126,948 KiB（s=60 起仅预热爬坡 +1.6 MB，FD 恒 179）；1N ev_ipc 第 2–12 小时中位数严格锁死在 29,228 KiB（FD 恒 22）；mosquitto(5,964K/8) 与 mqtt-json(1,804K/6) 零变化；叠加 Part A 双板 11/11 ASan/LSan + Full TSan 与实流 ASan（4 20s / 1N 72.7s）零报错，可明确结论主应用无持续内存/句柄泄漏；② 温控与 [?] 边界：4 号机整夜 43,200 样本 SoC 仅 37.92–41.62°C（0 次触及 75°C trip，NPU 恒 1 GHz）；而 1N 43,500 样本中位数 74.44°C、18,195 样本 ≥75°C（最高 76.88°C），热区仍采到 CPU 1.8 GHz 且内核无降频日志，但因未逐秒采冷却设备态与频率上限，诚实将“1N 短时亚秒级微降频”与“板端未含 source 树的精确内核 commit”、“M2 100+ 实拍校准混合量化”均保留为开放边界。',
    ref: 'docs/BENCHMARK_TEMPLATE.md (§5.2–§5.3) & docs/M5_DEBUG_LESSONS.md (§5.4, §6.2)'
  }
];

const STORAGE_KEY = 'edgevision_rk_mastered_v1';

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function loadMastered() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveMastered(set) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function renderMilestones() {
  const grid = document.getElementById('milestoneGrid');
  grid.innerHTML = milestones
    .map(
      (m) => `
      <article class="ms-card ${m.status}">
        <div class="ms-top">
          <span class="ms-id">${m.id}</span>
          <span class="tag tag-${m.status}">${m.badge}</span>
        </div>
        <h3>${m.title}</h3>
        <p>${m.desc}</p>
        <div class="ms-skills">${m.skills}</div>
      </article>
    `
    )
    .join('');
}

function initTabs() {
  document.querySelectorAll('.tabs').forEach((tabBar) => {
    const group = tabBar.dataset.tabGroup || 'default';
    const tabs = tabBar.querySelectorAll('.tab');
    const panels =
      group === 'default'
        ? document.querySelectorAll('.tab-panel:not([data-panel-group])')
        : document.querySelectorAll(`.tab-panel[data-panel-group="${group}"]`);

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        panels.forEach((p) => {
          p.classList.toggle('active', p.id === `panel-${target}`);
        });
      });
    });
  });
}

let currentFilter = 'all';
const mastered = loadMastered();

function updateMasteryCount() {
  const el = document.getElementById('masteryCount');
  el.textContent = `${mastered.size} / ${interviewQuestions.length}`;
}

function renderQuestions() {
  const list = document.getElementById('qaList');
  const filtered =
    currentFilter === 'all'
      ? interviewQuestions
      : interviewQuestions.filter((q) => q.category === currentFilter);

  list.innerHTML = filtered
    .map((q) => {
      const isMastered = mastered.has(q.id);
      return `
        <article class="qa-card ${isMastered ? 'mastered' : ''}" data-id="${q.id}">
          <button class="qa-summary" type="button" aria-expanded="false">
            <span class="qa-title">${q.question}</span>
            <span class="qa-meta">
              <span class="tag tag-done">${q.tag}</span>
              <span class="qa-chevron">展开 ▾</span>
            </span>
          </button>
          <div class="qa-body">
            <div class="qa-point"><strong>面试官考察点：</strong>${escapeHtml(q.focus)}</div>
            <div class="qa-answer">${escapeHtml(q.answer)}</div>
            <div class="qa-footer">
              <span>对应源码：<code>${escapeHtml(q.ref)}</code></span>
              <label class="master-toggle">
                <input type="checkbox" ${isMastered ? 'checked' : ''} data-master="${q.id}" />
                我已能脱离笔记流畅讲出
              </label>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  list.querySelectorAll('.qa-summary').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.qa-card');
      const open = card.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.querySelector('.qa-chevron').textContent = open ? '收起 ▴' : '展开 ▾';
    });
  });

  list.querySelectorAll('input[data-master]').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const id = e.target.dataset.master;
      const card = e.target.closest('.qa-card');
      if (e.target.checked) {
        mastered.add(id);
        card.classList.add('mastered');
      } else {
        mastered.delete(id);
        card.classList.remove('mastered');
      }
      saveMastered(mastered);
      updateMasteryCount();
    });
  });

  updateMasteryCount();
}

function initFilters() {
  const buttons = document.querySelectorAll('.filter-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filter;
      buttons.forEach((b) => b.classList.toggle('active', b === btn));
      renderQuestions();
    });
  });
}

function initCaptureStepper() {
  const nav = document.getElementById('stepperNav');
  const card = document.getElementById('stepperCard');
  const prevBtn = document.getElementById('stepPrev');
  const nextBtn = document.getElementById('stepNext');
  const counter = document.getElementById('stepCounter');
  if (!nav || !card || !prevBtn || !nextBtn || !counter) {
    return;
  }

  let activeIndex = 0;

  function renderStep() {
    const step = captureSteps[activeIndex];
    nav.innerHTML = captureSteps
      .map(
        (s, idx) => `
        <button type="button" class="step-pill ${idx === activeIndex ? 'active' : ''}" role="tab" aria-selected="${idx === activeIndex}" data-step="${idx}">
          <span class="step-num">${idx + 1}</span>
          <span class="step-label">${s.short}</span>
        </button>
      `
      )
      .join('');

    card.innerHTML = `
      <div class="stepper-card-top">
        <h5 class="stepper-card-title"><span class="tag tag-done">${escapeHtml(step.phase)}</span> ${escapeHtml(step.title)}</h5>
        <span class="stepper-ref">${escapeHtml(step.ref)}</span>
      </div>
      <div class="stepper-calls">${escapeHtml(step.calls)}</div>
      <div class="stepper-grid">
        <div class="stepper-box">
          <strong>核心原理与设计意图</strong>
          ${escapeHtml(step.why)}
        </div>
        <div class="stepper-box warn">
          <strong>常见坑点 / 异常分支处理</strong>
          ${escapeHtml(step.edge)}
        </div>
      </div>
    `;

    counter.textContent = `${activeIndex + 1} / ${captureSteps.length}`;
    prevBtn.disabled = activeIndex === 0;
    nextBtn.disabled = activeIndex === captureSteps.length - 1;

    nav.querySelectorAll('.step-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeIndex = Number(btn.dataset.step);
        renderStep();
      });
    });
  }

  prevBtn.addEventListener('click', () => {
    if (activeIndex > 0) {
      activeIndex -= 1;
      renderStep();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (activeIndex < captureSteps.length - 1) {
      activeIndex += 1;
      renderStep();
    }
  });

  renderStep();
}

function renderEdgeAiFramework() {
  const grid = document.getElementById('edgeAiGrid');
  if (!grid) {
    return;
  }
  grid.innerHTML = edgeAiModules
    .map(
      (m) => `
      <article class="ai-card ${m.accent}">
        <div class="ai-card-head">
          <span class="ai-card-id">${escapeHtml(m.id)}</span>
          <span class="tag ${m.statusClass}">${escapeHtml(m.statusText)}</span>
        </div>
        <h3>${escapeHtml(m.title)}</h3>
        <p>${escapeHtml(m.desc)}</p>
        <div class="ai-chips">
          ${m.topics.map((t) => `<span class="ai-chip">${escapeHtml(t)}</span>`).join('')}
        </div>
        <div class="ai-card-foot"><strong>实战锚点：</strong>${escapeHtml(m.projectLink)}</div>
      </article>
    `
    )
    .join('');
}

function initCodeArch() {
  const grid = document.getElementById('codeArchGrid');
  const filterBar = document.getElementById('codeFilterBar');
  const countBadge = document.getElementById('codeModuleCount');
  if (!grid || !filterBar) {
    return;
  }

  let activeLayer = 'all';

  function renderCodeModules() {
    const items =
      activeLayer === 'all'
        ? codeModules
        : codeModules.filter((m) => m.layer === activeLayer);

    if (countBadge) {
      countBadge.textContent = `${items.length} / ${codeModules.length} 个架构模块`;
    }

    grid.innerHTML = items
      .map(
        (m) => `
        <article class="code-module-card ${m.status}">
          <div class="code-mod-top">
            <span class="code-mod-target">${escapeHtml(m.target)}</span>
            <span class="tag tag-${m.status}">${escapeHtml(m.badge)}</span>
          </div>
          <h4>${escapeHtml(m.title)}</h4>
          <div class="code-mod-files">${escapeHtml(m.files)}</div>
          <p class="code-mod-desc">${escapeHtml(m.desc)}</p>
          <ul class="code-fn-list">
            ${m.functions
              .map(
                (fn) => `
                <li>
                  <span class="code-fn-sig">${escapeHtml(fn.sig)}</span>
                  <span>${escapeHtml(fn.note)}</span>
                </li>
              `
              )
              .join('')}
          </ul>
          <details class="code-snippet-details">
            <summary>${escapeHtml(m.snippetTitle)}</summary>
            <pre class="code-pre"><code>${escapeHtml(m.snippet)}</code></pre>
          </details>
        </article>
      `
      )
      .join('');
  }

  filterBar.querySelectorAll('.code-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLayer = btn.dataset.layer;
      filterBar.querySelectorAll('.code-filter-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderCodeModules();
    });
  });

  renderCodeModules();
}

const archInspectorData = {
  ev_ipc: {
    layerName: 'Layer 4 · 应用进程入口 (1N 端)',
    layerClass: 'is-pure',
    title: 'ev_ipc — 鲁班猫 1N IMX415 采集硬编推流进程',
    subtitle: 'CMake 可执行目标 (EXECUTABLE) · 单进程多线程零拷贝 DMA-BUF 采集编码推流',
    cmakeDeps: ['PUBLIC: 无对外库头', 'LINK: ev_capture', 'LINK: ev_encoder', 'LINK: ev_rtsp_publisher'],
    files: 'src/ipc/ipc_main.cpp',
    symbols: 'main(), sigtimedwait(SIGINT/SIGTERM), V4l2Camera -> BoundedQueue -> MppEncoder(dma_fd) -> RtspPublisher',
    why: '1N 采集端职责单一：只装配 V4L2 采集、MPP 硬编与 FFmpeg RTSP 发布，完全不链接 librga / librknnrt / OpenCV，编译产物体积小且与 MediaMTX 进程边界清晰隔离。',
    snippetTitle: 'CMakeLists.txt + ipc_main.cpp 数据主链',
    snippet: `add_executable(ev_ipc src/ipc/ipc_main.cpp)
target_link_libraries(ev_ipc PRIVATE ev_capture ev_encoder ev_rtsp_publisher)

// 1N 数据流 (12h05m 实测连续输出 652,509 帧零丢帧):
// V4l2Camera (MPLANE 1-plane NV12, EXPBUF dma_fd)
//   -> BoundedQueue (splice 锁外析构)
//   -> MppEncoder (EXT_DMA 导入 dma_fd 硬编 H.264)
//   -> RtspPublisher -> tcp://127.0.0.1:8554/cam`
  },
  edge_vision: {
    layerName: 'Layer 4 · 应用进程入口 (4 号机主网关)',
    layerClass: 'is-private',
    title: 'edge_vision — 鲁班猫 4 多路 AI 分析网关主程序',
    subtitle: 'CMake 可执行目标 (EXECUTABLE) · Config C 全线串联采集/解码/3核AI/跟踪/OSD/推流/MQTT',
    cmakeDeps: ['LINK: ev_decoder', 'LINK: ev_rtsp_source', 'LINK: ev_inference', 'LINK: ev_preprocess', 'LINK: ev_osd', 'LINK: ev_encoder', 'LINK: ev_rtsp_publisher', 'LINK: ev_tracking', 'LINK: ev_mqtt'],
    files: 'src/pipeline/stream_main.cpp, stream_options.hpp, gateway_inference.hpp, stream_metrics.hpp',
    symbols: 'StreamOptions (--pin-a76 / --rt-prio), ChannelInference (capacity = 4), InferenceChannels, MqttReporter',
    why: '整个主网关唯一需要按 Config C 装配全部 Layer 3/2 模块的组合点，且全程 0 OpenCV 依赖；通过每路独立解码与准入令牌把多线程协调收拢在统一调度骨架内。',
    snippetTitle: 'stream_options.hpp + 4 路 Config C 装配摘要',
    snippet: `// stream_options.hpp — Config C 主调度配置 (12h 2,592,094 帧 / 60.0003 FPS):
struct StreamOptions {
  std::vector<ChannelOptions> channels;
  int workers = 3;
  ByteTrackConfig tracker;
  MqttReporterConfig mqtt;
  ThreadScheduling scheduling; // --pin-a76 (CPU 4-7) + --rt-prio (SCHED_FIFO)
};`
  },
  ev_infer_demo: {
    layerName: 'Layer 4 · 离线压测与基准工具',
    layerClass: 'is-pure',
    title: 'ev_infer_demo (+ ev_capture_demo) — 离线基准与验证二进制',
    subtitle: 'CMake 可执行目标 (EXECUTABLE) · 全仓唯一允许链接 OpenCV 的演示/校验程序',
    cmakeDeps: ['LINK: ev_preprocess', 'LINK: ev_inference', 'LINK: ${OpenCV_LIBS} (唯一 OpenCV 用户)'],
    files: 'src/inference/infer_demo.cpp, src/capture/capture_demo.cpp',
    symbols: 'main(), RgaProcessor, RknnDetector, 3核 NpuPool 压测与 50/50 H1 缓存一致性探针',
    why: '把 OpenCV 读图/画框限制在独立 demo 工具里，既方便离线跑 3 核吞吐基准（120.245 FPS 中位数）与 H1 2x2 正交验证（50/50 零失败），又保证主网关二进制轻量化、无 GUI/OpenCV 依赖传递。',
    snippetTitle: 'CMakeLists.txt 工具隔离声明',
    snippet: `# 全仓只有 demo 允许直接链接 OpenCV，避免重依赖污染 edge_vision 主程序:
add_executable(ev_infer_demo src/inference/infer_demo.cpp)
target_link_libraries(ev_infer_demo PRIVATE ev_preprocess ev_inference \${OpenCV_LIBS})`
  },
  tests_scripts: {
    layerName: 'Layer 4 · 离线单测与长测运维工具',
    layerClass: 'is-pure',
    title: '11 套 CTest + 运维校验脚本 (M0–M5 全绿验证体系)',
    subtitle: '纯 C++17 Layer 2/1 测试集 (可开 ASan/TSan) + 12h 跨夜压测与 MQTT 校验脚本',
    cmakeDeps: ['TEST TARGET: 11 CTest (含 test_stream_tuning)', 'LINK: 仅 Layer 2 + Layer 1 (无板端 SDK)'],
    files: 'tests/test_*.cpp, scripts/m5_12h_soak.py 及各里程碑验收脚本',
    symbols: 'CTest 11/11 (ASan/TSan 零竞争), m5_12h_soak.py (RSS 平台期/温控/89,955 条 JSON 校验)',
    why: '把所有并发队列、保序器、字节追踪与帧率解析逻辑抽进 Layer 2/1，就能脱离 RK3588 硬件在主机和双板直接跑 TSan/ASan；M5 还针对 test_stream_tuning 等补齐回归门槛。',
    snippetTitle: '离线 Sanitizers + 12h 长测验证边界',
    snippet: `# 1) 纯 C++17 核心层零硬件依赖直接跑 11/11 CTest (含 test_stream_tuning)
ctest --output-on-failure   # TSan 7/7 零竞争，11/11 全绿

# 2) M5 12 小时跨夜实机长测闭环校验:
#    - 总帧数 2,592,094 (4 路 60.0003 FPS), MQTT 89,955 条 100% 校验
#    - 修复校验器口径误杀后实现 12h 全自动化监控与 RSS/温控采样`
  },
  ev_capture: {
    layerName: 'Layer 3 · 硬件 SDK 私有隔离层',
    layerClass: 'is-private',
    title: 'ev_capture — Linux V4L2 MPLANE 采集与 DMA-BUF 导出库',
    subtitle: 'CMake 静态库 · 隐藏 V4L2 ioctl / poll / eventfd 细节，对外输出标准 FrameBuffer',
    cmakeDeps: ['PUBLIC: ev_common', 'PRIVATE: Linux V4L2 / Kernel Headers'],
    files: 'src/capture/v4l2_camera.hpp, src/capture/v4l2_camera.cpp',
    symbols: 'V4l2Camera, VIDIOC_EXPBUF, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, eventfd 唤醒停机',
    why: '把多平面 V4L2 状态机、EXPBUF 导出 dma_fd 与 eventfd 优雅停机封装在 Pimpl 内；M5 Part B 实机验证 1N 走 2-lane->rkisp 链路时为单平面 NV12 (3,110,400B)。',
    snippetTitle: 'V4L2 零拷贝导出与停机原语',
    snippet: `// 4x VB2 MMAP buffers -> VIDIOC_EXPBUF 导出 dma_fd，直接交由 MppEncoder EXT_DMA 导入
// M5 Part B 1N 实机纠偏结论:
//   - 硬件实际走 2-lane -> rkisp 链路 (rkcif disabled, imx415 builtin)
//   - pixelformat = V4L2_PIX_FMT_NV12 (MPLANE 1-plane, sizeimage = 3,110,400B)`
  },
  ev_preprocess: {
    layerName: 'Layer 3 · 硬件 SDK 私有隔离层 (PRIVATE librga)',
    layerClass: 'is-private',
    title: 'ev_preprocess — RGA3 硬件 Letterbox 缩放与 DPB 隔离副本',
    subtitle: 'CMake 静态库 · 彻底隔离 librga (im2d) 头文件，提供高速色彩转换与隔离拷贝',
    cmakeDeps: ['PUBLIC: ev_common', 'PRIVATE: librga (RGA3 im2d)'],
    files: 'src/preprocess/rga_processor.hpp, src/preprocess/rga_processor.cpp',
    symbols: 'RgaProcessor, Target, Letterbox(640x640 RGB), NV12 DPB 独立副本 (~1.5 ms)',
    why: '① PRIVATE 链接 librga 防止硬件头污染上层；② 解码参考帧被后续 P 帧引用 (DPB)，必须先用 RGA3 异步复制出独立 NV12 副本再交由 OsdDrawer 原地画框，消除花屏竞争。',
    snippetTitle: 'CMake PRIVATE 隔离与双阶段 RGA3 职责',
    snippet: `target_link_libraries(ev_preprocess PUBLIC ev_common PRIVATE \${RGA_LIB})

// 职责 1: NV12 -> Letterbox 640x640 RGB 直写 Worker 独占 uncached-dma32 输入缓冲 (~1.5 ms)
// 职责 2: 从解码 DPB 只读帧高速复制 NV12 独立副本给 OSD+编码链路，避免篡改参考帧`
  },
  ev_inference: {
    layerName: 'Layer 3 · 硬件 SDK 私有隔离层 (PRIVATE librknnrt)',
    layerClass: 'is-private',
    title: 'ev_inference — RKNN 3 核并行推理与缓存一致性封装',
    subtitle: 'CMake 静态库 · 通过 uncached-dma32 + rknn_dup_context 根治预热偶发失效',
    cmakeDeps: ['PUBLIC: ev_postprocess, ev_npu_pool', 'PRIVATE: ev_preprocess, librknnrt'],
    files: 'src/inference/rknn_detector.hpp, rknn_detector.cpp, npu_pool_rknn.cpp',
    symbols: 'RknnDetector, rknn_dup_context, rknn_create_mem_from_fd (uncached-dma32), weight_owner',
    why: '2x2 正交实验定位出旧 rknn_create_mem Cacheable GEM 导致 35.8% RGB 脏缓存行污染；切为 system-uncached-dma32 + rknn_create_mem_from_fd 后取得 50/50 独立启动 0 失败，并用 weight_owner 保活主权重。',
    snippetTitle: 'CMake 链接与 H1 根治架构',
    snippet: `target_link_libraries(ev_inference
  PUBLIC  ev_postprocess ev_npu_pool
  PRIVATE ev_preprocess \${RKNN_LIB}
)
// 每个 NPU Worker 持有:
//   - rknn_dup_context() 派生上下文 + shared_ptr<const Impl> weight_owner 防悬空
//   - 独占 system-uncached-dma32 输入缓冲 (rknn_create_mem_from_fd) 彻底隔离 CPU 脏缓存行`
  },
  ev_codec: {
    layerName: 'Layer 3 · 硬件 SDK 私有隔离层 (PRIVATE librockchip_mpp)',
    layerClass: 'is-private',
    title: 'ev_decoder / ev_encoder — Rockchip MPP 硬件编解码适配层',
    subtitle: 'CMake 静态库 · 隐藏 MPP 上下文/BufferGroup/Flush 细节，M5 perf 调优关键战场',
    cmakeDeps: ['PUBLIC: ev_common', 'PRIVATE: librockchip_mpp'],
    files: 'src/codec/mpp_decoder.hpp, mpp_decoder.cpp, mpp_encoder.hpp, mpp_encoder.cpp',
    symbols: 'MppDecoder, MppEncoder, MPP_DEC_SET_IMMEDIATE_OUT, EXT_DMA, DPB reset, Annex-B NAL 扫描',
    why: '① M4 修复重连 DPB 残留花屏；② M5 perf 热点定位到 35.37% h264_nal_types 字节流扫描开销；③ 通过 EXT_DMA 零拷贝导入 dma_fd 并在切流时安全重建/排空解码器。',
    snippetTitle: 'CMake PRIVATE 隔离与 MPP 关键配置',
    snippet: `target_link_libraries(ev_decoder PUBLIC ev_common PRIVATE \${MPP_LIB})
target_link_libraries(ev_encoder PUBLIC ev_common PRIVATE \${MPP_LIB})
// 关键工程机制:
//   - Decoder 启用 MPP_DEC_SET_IMMEDIATE_OUT 降低首帧吐出延迟，重连重置 DPB
//   - Encoder 通过 EXT_DMA 导入 NV12 dma_fd 进行零拷贝硬编`
  },
  ev_rtsp: {
    layerName: 'Layer 3 · 媒体协议私有隔离层 (PRIVATE FFmpeg)',
    layerClass: 'is-private',
    title: 'ev_rtsp_source / ev_rtsp_publisher — FFmpeg RTSP 拉流与发布器',
    subtitle: 'CMake 静态库 · 屏蔽 AVFormatContext / AVPacket 复杂生命周期，支持等 IDR 重连',
    cmakeDeps: ['ev_rtsp_source: PUBLIC ev_common, PRIVATE avformat avutil avcodec', 'ev_rtsp_publisher: PUBLIC ev_common, PRIVATE avformat avutil'],
    files: 'src/stream/rtsp_source.hpp/.cpp, src/stream/rtsp_publisher.hpp/.cpp',
    symbols: 'RtspSource, RtspPublisher, Annex-B 规范化, Wait-IDR 断线重连状态机',
    why: '把 AVPacket Annex-B 过滤/规范化、TCP 传输超时与断流后丢弃非 IDR 残帧全部封装在 adapter 层内，保证上游/下游在双板网络抖动下不向 MPP 喂入损坏帧。',
    snippetTitle: 'CMake PRIVATE 隔离 FFmpeg 头文件',
    snippet: `target_link_libraries(ev_rtsp_source PUBLIC ev_common PRIVATE \${FFMPEG_DEC_LIBS})
target_link_libraries(ev_rtsp_publisher PUBLIC ev_common PRIVATE \${FFMPEG_PUB_LIBS})
// RtspSource -> 仅对外吐出规范化 Annex-B 帧包并保障重连首帧为 IDR 关键帧`
  },
  ev_postprocess: {
    layerName: 'Layer 2 · 纯 C++17 核心引擎 (11/11 CTest)',
    layerClass: 'is-pure',
    title: 'ev_postprocess — YOLOv8 NEON 定点后处理与 NMS',
    subtitle: 'CMake 静态库 · 纯 C++17 + ev_build_options，无任何板端 SDK 依赖',
    cmakeDeps: ['PUBLIC: ev_build_options (纯 C++17 零 SDK 依赖)'],
    files: 'src/inference/yolo_postprocess.hpp, src/inference/yolo_postprocess.cpp',
    symbols: 'YoloPostProcess, DFL Softmax (16-bit NEON), INT8 整数阈值早滤, NMS',
    why: '借助整数阈值先剔除海量低置信度 Anchor 再做 DFL Softmax 与 NMS，省去无谓反量化；纯 C++17 设计使其可以直接在主机和双板上进行黄金输出回归测试。',
    snippetTitle: '纯算法零 SDK 隔离',
    snippet: `add_library(ev_postprocess STATIC src/inference/yolo_postprocess.cpp)
target_link_libraries(ev_postprocess PUBLIC ev_build_options)
// 零 librknnrt 依赖: 只吃量化张量指针与 scale/zp 参数，输出标准 Detection 列表`
  },
  ev_npu_pool: {
    layerName: 'Layer 2 · 纯 C++17 并发池与保序调度',
    layerClass: 'is-pure',
    title: 'ev_npu_pool + 逐路准入路由 — 3 核负载均衡与严格保序器',
    subtitle: 'CMake 静态库 · 解耦「推理执行背压/乱序并行」与「单路严格递增帧序」',
    cmakeDeps: ['LINK: ev_common, Threads::Threads (纯 C++17 可离板压测)'],
    files: 'src/inference/npu_pool.hpp/.cpp, src/inference/reorder_buffer.hpp, src/pipeline/gateway_inference.hpp',
    symbols: 'NpuPool, ReorderBuffer, ChannelInference (capacity = 4), InferenceChannels',
    why: '3 个 Worker 并行推理必然导致同路帧乱序返回；ChannelInference 先做逐路 atomic in_flight < 4 准入并颁发 Lease RAII 令牌，再由 InferenceChannels 路由至各路 ReorderBuffer 按 frame_id 保序吐出。',
    snippetTitle: 'gateway_inference.hpp 逐路准入契约',
    snippet: `// 逐路并发上限 (ChannelInference::capacity = 4):
bool submit(NpuPool& pool, std::shared_ptr<const FrameBuffer> frame) {
  if (*in_flight_ >= capacity) { ++backpressure_drops_; return true; }
  auto lease = std::make_shared<Lease>(std::move(frame), in_flight_);
  lease->view.frame_id = next_;
  lease->view.channel_id = id_;
  if (!pool.submit(std::shared_ptr<const FrameBuffer>(lease, &lease->view))) return false;
  ++next_; // 丢帧不占用序号，ReorderBuffer 零空洞等待
  return true;
}`
  },
  ev_tracking: {
    layerName: 'Layer 2 · 纯 C++17 多目标跟踪引擎',
    layerClass: 'is-pure',
    title: 'ev_tracking — 0 依赖 ByteTrack (8D Kalman + 精确匈牙利)',
    subtitle: 'CMake 静态库 · 自研线性代数与分配求解器，脱离 OpenCV / Eigen 独立单测',
    cmakeDeps: ['PUBLIC: ev_build_options (纯 C++17 零第三方库依赖)'],
    files: 'src/tracking/byte_tracker.hpp, src/tracking/byte_tracker.cpp',
    symbols: 'ByteTracker::update(), TrackedObject, ByteTrackConfig, 8D Kalman Filter (B1 修复)',
    why: '自实现 8D 卡尔曼状态预测与精确匈牙利指派，彻底绕开 OpenCV/Eigen 版本地狱；M4 Part A 中查清并修复了 Kalman 早期帧交叉导致 track_id 跳变的 B1 缺陷。',
    snippetTitle: 'byte_tracker.hpp 零依赖追踪接口',
    snippet: `add_library(ev_tracking STATIC src/tracking/byte_tracker.cpp)
target_link_libraries(ev_tracking PUBLIC ev_build_options)

// ByteTracker::update() -> 高/低置信度两段关联 + removed() 过期轨迹通知`
  },
  ev_osd: {
    layerName: 'Layer 2 · 纯 C++17 原生 YUV 绘制器',
    layerClass: 'is-pure',
    title: 'ev_osd — 零 OpenCV NV12 5x7 点阵原地画框写字',
    subtitle: 'CMake 静态库 · 直接修改 NV12 Y/UV 平面，消除 RGB 往返转换带宽开销',
    cmakeDeps: ['LINK: ev_common, Threads::Threads (0 OpenCV)'],
    files: 'src/output/osd_drawer.hpp, src/output/osd_drawer.cpp',
    symbols: 'OsdDrawer::draw(const FrameBuffer& frame, const std::vector<TrackedObject>& tracks, int channel_id)',
    why: '不用 cv::Mat / cv::putText，直接在 RGA 复制出来的独立 NV12 FrameBuffer 上写亮度与色度值，省去一次全高清 NV12<->BGR 转换及 30MB+ OpenCV 运行时依赖。',
    snippetTitle: 'osd_drawer.hpp 原地绘制接口',
    snippet: `// src/output/osd_drawer.hpp:
bool draw(const FrameBuffer& frame, const std::vector<TrackedObject>& tracks, int channel_id = -1) const;
// 直接写由 RGA3 隔离复制出的独立 NV12 Y/UV 平面，绘制 "CH<id>+#<track_id>"`
  },
  ev_mqtt: {
    layerName: 'Layer 2 · 纯 C++17 IoT 协议客户端',
    layerClass: 'is-pure',
    title: 'ev_mqtt — 自研 POSIX TCP MQTT 3.1.1 客户端与 WakePipe 异步投递',
    subtitle: 'CMake 静态库 · 无 libmosquitto 依赖，通过 WakePipe 消除 TSan 竞争与停机卡死',
    cmakeDeps: ['LINK: ev_build_options, Threads::Threads (纯 POSIX Socket)'],
    files: 'src/output/mqtt_client.hpp/.cpp, src/output/mqtt_reporter.hpp/.cpp',
    symbols: 'MqttClient, MqttReporter, WakePipe (self-pipe 唤醒), JSON 结构化告警事件',
    why: 'M4 Part A 通过 GCC 10.2 TSan 定位并引入 WakePipe 机制，使阻塞在 poll() 上的发送线程可被 stop() 瞬间无竞争唤醒退出；12h 实测 89,955 条 JSON 事件 100% 校验通过。',
    snippetTitle: 'mqtt_reporter.hpp + WakePipe 停机闭环',
    snippet: `// 1) MqttReporter: 异步事件队列 -> MqttClient (POSIX TCP MQTT 3.1.1 QoS0/QoS1)
// 2) WakePipe 机制: 主线程 stop() 写管道 1 字节立即打断工作线程 poll() 阻塞
//    -> M4 TSan 实测零数据竞争，M5 12h 长测 89,955 条事件全部校验一致`
  },
  ev_common: {
    layerName: 'Layer 1 · 全仓库唯一公共底座',
    layerClass: 'is-pure',
    title: 'ev_common — FrameBuffer 契约 · BoundedQueue · thread_scheduling · DMA 同步原语',
    subtitle: 'CMake 静态库 · 所有 Layer 2/3/4 通过这套底层契约与线程原语交互，解耦跨模块耦合',
    cmakeDeps: ['PUBLIC: ev_build_options, Threads::Threads (所有模块共同底座)'],
    files: 'src/common/frame_buffer.hpp, bounded_queue.hpp, thread_scheduling.hpp, dma_heap.hpp, dma_buf_sync.hpp, logger.hpp, scoped_timer.hpp',
    symbols: 'FrameBuffer (stride/dma_fd/release_cb), BoundedQueue<T>, ThreadScheduling / ThreadRole / configure_current_thread(), IOCTL_SYNC',
    why: '① FrameBuffer + release_cb 让 V4L2/MPP/RGA/OSD 在不同进程与线程间流转时无需知道对方内存来源；② BoundedQueue 用 std::list::splice 把被挤出旧节点移到锁外析构，彻底杜绝释放回调死锁；③ M5 新增 thread_scheduling 把 A76 绑核与 SCHED_FIFO 收拢到统一原语。',
    snippetTitle: 'thread_scheduling.hpp (M5 新增核心契约)',
    snippet: `// src/common/thread_scheduling.hpp — M5 Config C 核心调度原语:
enum class ThreadRole { Ingest, Mqtt, Inference, ChannelOutput };
struct ThreadScheduling {
  bool pin_a76 = false;        // --pin-a76 -> affinity_mask 返回 0xf0 (CPU4-7)
  int  rt_priority = 0;        // --rt-prio -> SCHED_FIFO + 无权限安全回退
};
RealtimeResult configure_current_thread(ThreadRole role, ThreadScheduling options);`
  }
};

function initArchInspector() {
  const inspector = document.getElementById('archInspector');
  const svgWrap = document.getElementById('archDiagramWrap');
  if (!inspector || !svgWrap || typeof svgWrap.querySelectorAll !== 'function') {
    return;
  }

  const nodes = Array.from(svgWrap.querySelectorAll('.arch-node[data-arch-module]'));
  if (!nodes.length) {
    return;
  }

  let activeId = 'edge_vision';

  function renderInspector(id) {
    const info = archInspectorData[id];
    if (!info) {
      return;
    }
    activeId = id;

    nodes.forEach((node) => {
      const isMatch = node.dataset.archModule === id;
      node.classList.toggle('active', isMatch);
      node.setAttribute('aria-pressed', String(isMatch));
    });

    const targetLayer =
      id === 'ev_ipc' || id === 'ev_capture'
        ? 'capture'
        : id === 'ev_preprocess'
        ? 'preprocess'
        : id === 'ev_infer_demo' || id === 'ev_inference' || id === 'ev_postprocess' || id === 'ev_npu_pool' || id === 'ev_tracking'
        ? 'inference'
        : id === 'tests_scripts'
        ? 'tooling'
        : id === 'ev_common'
        ? 'common'
        : 'stream';

    inspector.innerHTML = `
      <div class="arch-inspector-head">
        <div>
          <div class="arch-inspector-badges">
            <span class="arch-chip ${escapeHtml(info.layerClass)}">${escapeHtml(info.layerName)}</span>
            <span class="arch-chip">Target: ${escapeHtml(id)}</span>
          </div>
          <h4 class="arch-inspector-title">${escapeHtml(info.title)}</h4>
          <p class="arch-inspector-sub">${escapeHtml(info.subtitle)}</p>
        </div>
        <div class="arch-inspector-actions">
          <button type="button" class="arch-inspector-btn" data-jump-layer="${escapeHtml(targetLayer)}">
            在下方模块卡片筛选定位 ↓
          </button>
        </div>
      </div>
      <div class="arch-inspector-body">
        <div class="arch-inspector-meta">
          <div class="arch-meta-row">
            <div class="arch-meta-label">CMake 依赖关系</div>
            <div class="arch-chip-list">
              ${info.cmakeDeps
                .map((dep) => {
                  const isPriv = dep.indexOf('PRIVATE') !== -1 || dep.indexOf('OpenCV') !== -1;
                  return `<span class="arch-chip ${isPriv ? 'is-private' : ''}">${escapeHtml(dep)}</span>`;
                })
                .join('')}
            </div>
          </div>
          <div class="arch-meta-row">
            <div class="arch-meta-label">源码文件与核心类 / 原语</div>
            <div class="arch-meta-val"><strong>源码：</strong><code>${escapeHtml(info.files)}</code><br/><strong>关键符号：</strong><code>${escapeHtml(info.symbols)}</code></div>
          </div>
          <div class="arch-meta-row">
            <div class="arch-meta-label">架构设计意图与踩坑闭环</div>
            <div class="arch-meta-val">${escapeHtml(info.why)}</div>
          </div>
        </div>
        <div class="arch-inspector-code-wrap">
          <div class="arch-inspector-code-title">
            <span>${escapeHtml(info.snippetTitle)}</span>
            <span>CMake / C++17</span>
          </div>
          <pre class="arch-inspector-code"><code>${escapeHtml(info.snippet)}</code></pre>
        </div>
      </div>
    `;

    const jumpBtn = inspector.querySelector('[data-jump-layer]');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => {
        const filterBtn = document.querySelector(`#codeFilterBar .code-filter-btn[data-layer="${jumpBtn.dataset.jumpLayer}"]`);
        if (filterBtn) {
          filterBtn.click();
        }
        const grid = document.getElementById('codeArchGrid');
        if (grid) {
          grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }
  }

  nodes.forEach((node) => {
    node.addEventListener('click', () => {
      renderInspector(node.dataset.archModule);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        renderInspector(node.dataset.archModule);
      }
    });
  });

  renderInspector(activeId);
}

function initRgaStepper() {
  const nav = document.getElementById('rgaStepperNav');
  const card = document.getElementById('rgaStepperCard');
  const prevBtn = document.getElementById('rgaStepPrev');
  const nextBtn = document.getElementById('rgaStepNext');
  const counter = document.getElementById('rgaStepCounter');
  if (!nav || !card || !prevBtn || !nextBtn || !counter) {
    return;
  }

  let activeIndex = 0;

  function renderStep() {
    const step = rgaSteps[activeIndex];
    nav.innerHTML = rgaSteps
      .map(
        (s, idx) => `
        <button type="button" class="step-pill ${idx === activeIndex ? 'active' : ''}" role="tab" aria-selected="${idx === activeIndex}" data-step="${idx}">
          <span class="step-num">${idx + 1}</span>
          <span class="step-label">${escapeHtml(s.short)}</span>
        </button>
      `
      )
      .join('');

    card.innerHTML = `
      <div class="stepper-card-top">
        <h5 class="stepper-card-title"><span class="tag tag-done">${escapeHtml(step.phase)}</span> ${escapeHtml(step.title)}</h5>
        <span class="stepper-ref">${escapeHtml(step.ref)}</span>
      </div>
      <div class="stepper-calls">${escapeHtml(step.calls)}</div>
      <div class="stepper-grid">
        <div class="stepper-box">
          <strong>核心原理与硬件设计意图</strong>
          ${escapeHtml(step.why)}
        </div>
        <div class="stepper-box warn">
          <strong>高频坑点 / 实机排雷要点</strong>
          ${escapeHtml(step.edge)}
        </div>
      </div>
    `;

    counter.textContent = `${activeIndex + 1} / ${rgaSteps.length}`;
    prevBtn.disabled = activeIndex === 0;
    nextBtn.disabled = activeIndex === rgaSteps.length - 1;

    nav.querySelectorAll('.step-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeIndex = Number(btn.dataset.step);
        renderStep();
      });
    });
  }

  prevBtn.addEventListener('click', () => {
    if (activeIndex > 0) {
      activeIndex -= 1;
      renderStep();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (activeIndex < rgaSteps.length - 1) {
      activeIndex += 1;
      renderStep();
    }
  });

  renderStep();
}

function initNavDropdown() {
  const dropdowns = Array.from(document.querySelectorAll('.nav-dropdown'));
  if (!dropdowns.length) {
    return;
  }

  function setOpen(dropdown, open) {
    dropdown.classList.toggle('open', open);
    const trigger = dropdown.querySelector('.nav-dropdown-trigger');
    if (trigger) {
      trigger.setAttribute('aria-expanded', String(open));
    }
  }

  function closeAll(except) {
    dropdowns.forEach((dd) => {
      if (dd !== except) {
        setOpen(dd, false);
      }
    });
  }

  dropdowns.forEach((dropdown) => {
    const trigger = dropdown.querySelector('.nav-dropdown-trigger');
    if (!trigger) {
      return;
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !dropdown.classList.contains('open');
      closeAll(dropdown);
      setOpen(dropdown, willOpen);
    });

    dropdown.querySelectorAll('.nav-dropdown-menu a').forEach((link) => {
      link.addEventListener('click', () => {
        setOpen(dropdown, false);
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      });
    });
  });

  document.addEventListener('click', (e) => {
    if (!dropdowns.some((dd) => dd.contains(e.target))) {
      closeAll(null);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAll(null);
    }
  });
}

initNavDropdown();
renderMilestones();
initCodeArch();
initArchInspector();
renderEdgeAiFramework();
initTabs();
initCaptureStepper();
initRgaStepper();
initFilters();
renderQuestions();
