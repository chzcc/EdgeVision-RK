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
    desc: 'Part A：PMU perf 揪出 35.37% h264_nal_types，A/B/C/D 矩阵选 Config C（--pin-a76 --rt-prio 20），单路对照证伪 NPU devfreq 假设，实锤 3→6 FD 归因与双板 Rel/ASan 19/19 全绿；Part B：1N 实机 DTS/media-ctl/V4L2 纠偏 IMX415 2-lane→rkisp→1-plane NV12；Part C：脱离 SSH 双板 12h 跨夜发布 2,592,094 帧（60.0003 FPS）、89,955 条 MQTT 100% 校验、RSS 平台零泄漏。',
    skills: 'PMU perf · A76 绑核/FIFO · 12h 跨夜拷机 · DTS / RKISP / IMX415'
  },
  {
    id: 'M6',
    status: 'done',
    badge: '✅ 已验收（A · B · C · 全 7 阶段结项）',
    title: 'INT8 量化精度回收与 NPU 带宽画像',
    desc: 'Part A：构建零泄漏板端 ev_eval（cv::setNumThreads(0) 修复 TBB arena 泄漏，RGA3 1px 偏移清零），在 COCO val2017 500 图验证 INT8 (37.498%) 仅较 FP16 (38.061%) 掉 0.5625 pp；Part B：Docker 1.5.0 扫 16 组配置证实 Per-Channel (+1.015 pp) 收益与混合精度 output_ms 暴涨陷阱，诚实保留 M2 INT8（单核 28.984 ms / 9.20×，三核 119.101 FPS）；Part C：DMC/NPU 独立扫频与 RKNN_QUERY_PERF_DETAIL 交叉证成 FP16 70.73% 偏访存 vs INT8 偏算力，want_float=0 削去最高 49.3% 输出扩宽耗时，沉淀 QUANTIZATION_NOTES.md。',
    skills: 'COCO 500 图 ev_eval · Per-Channel vs Layer · 混合精度帕累托 · DMC/NPU 双扫频 · PERF_DETAIL · want_float'
  },
  {
    id: 'M7',
    status: 'done',
    badge: '✅ 已完成（单板深化 · 810aceb）',
    title: '原生 NC1HWC2 零拷贝 + NEON + YOLOv8n-seg 三后端',
    desc: '隔离 librknnrt v2.3.2，31 图零重叠校验 count_mismatch=0、min_iou=0.999998；破解 INT8 score_sum 8036/8400 跨步读反转慢（16.717→1.415 ms），1-Core 45.467 FPS、3-Core 152.482 FPS（CPU −33.0 pp）、1080P 300 帧回放 135.354 FPS；YOLOv8n-seg N=30 ROI NEON 3.5588 ms，揭示 Mali-G610 OpenCL dispatch 拐点（3.3004 ms）。',
    skills: 'NC1HWC2 · rknn_mem_sync · vld1q_s8/vmaxvq_s8 · 4×8 Tiled GEMM · OpenCL half4'
  },
  {
    id: 'M8',
    status: 'done',
    badge: '✅ 已完成（单板深化 · 099cfbb）',
    title: 'ONNX 图手术 + CLIP-ViT 混合量化 + DotProd 检索',
    desc: '6 输出纯 NPU + NEON 达 158.227 FPS（CPU 60.300%）。CLIP hyb_norm 在 15 query 上恢复 73.6%（COCO 1k 校后）（M11 扩至 COCO 1k 校正为较 i8 仅 +0.6~0.7 pp、CI 重叠）。ARMv8.2 vdotq_s32 M=50k 1.793 ms（M11 4×A76 M=200k 4.31 ms / 24.3–25.1 GB/s）。',
    skills: 'ONNX 图手术 · 6-out NEON · CLIP hyb_norm · vdotq_s32 · VectorIndex'
  },
  {
    id: 'M9',
    status: 'done',
    badge: '✅ 已完成（单板深化 · b22d22e）',
    title: 'SCM_RIGHTS dma-buf 零拷贝 IPC + RKLLM Roofline',
    desc: 'AF_UNIX SCM_RIGHTS 零拷贝传 1080P NV12（M11 统一以 shm_memcpy 为基线：HW 所有权 26.5×–324.1×，CPU 全 Y 读 1.27×–1.34×；原 26.5×–324.1×（HW，已复测） 作废）。RKLLM W8A8 vs G128 测绘（M11 100 Hz DMC 实测 decode 15.84 GB/s / 53.6%）。',
    skills: 'AF_UNIX SCM_RIGHTS · MSG_CMSG_CLOEXEC · librkllmrt · W8A8 vs G128 · Roofline'
  },
  {
    id: 'M10',
    status: 'done',
    badge: '✅ 已完成（单板深化 · 71aa7e6）',
    title: 'Perfetto 无锁飞行记录仪 + 异构 NPU/DMC QoS 调度',
    desc: 'POSIX Shm FlightRecorder（CAS + 6×atomic）修复 TSan 回绕竞态；ev_probe 分频降至 0.7332% 单核。单次 policy_c 降 miss25 3.0×（policy_b）（M11 5×重复+Holm 校正：真正显著的是核分区 policy_b 89.5%→29.5%，token 限流无显著差异）。',
    skills: 'FlightRecorder seqlock · timerfd+epoll · fork 隔离 · A76 FIFO · Perfetto · EWMA QoS'
  },
  {
    id: 'M11',
    status: 'done',
    badge: '✅ 已验收（Part A · B + 审计整改）',
    title: '科学复测校正 · OpenCL DMA-BUF · 4×A76 扫库 · 全量 ftrace',
    desc: 'COCO 500 6-out Δ=0.0000 pp；CLIP 1k Bootstrap 校正；QoS 5×+Holm 证伪 token 限流；作废 26.5×–324.1×（HW，已复测）；100 Hz DMC 实测 LLM 15.84 vs 4×A76 24.3–25.1 GB/s；OpenCL DMA-BUF (st_dev, st_ino) LRU N=30 1.361 ms（冷导入 0.238 ms）；全量 94k ftrace 超额 NPU 等待 9.26/14.01 ms。',
    skills: 'Bootstrap CI · Holm 校正 · DMC 采样 · cl_arm_import_memory_dma_buf · (st_dev,st_ino) LRU · ftrace'
  },
  {
    id: 'M12',
    status: 'done',
    badge: '✅ 已验收（单命令网关 + 30m 长测）',
    title: '事件驱动多模态网关与 30 分钟稳定性闭环',
    desc: 'edge_vision --config configs/m12_gateway.yaml 单命令启动：9 段延迟分解（pipe_e2e 41.47/45.98 ms, -bf 0）、RGA ROI 裁剪（23/24）、FD 单例审计（3→7 零泄漏）、524 项 COCO 干扰检索（Top-5 50.0%）、LLM 抽样后设为可选（98.75 ms, 40.4×）、30m 108,807 帧 494 事件零丢弃，Release/ASan 19/19、TSan 11/11。',
    skills: 'YAML 网关 · FrameLeasePool · RGA3 ROI · ClipBpeTokenizer · EventStore HTTP · 30m Soak'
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
    desc: '新增 A76 绑核与 FIFO 回退校验（test_stream_tuning）共 11 套 CTest，双板 Release / ASan / Full TSan 全部 11/11 通过、0 警告，另加实流 ASan 零诊断。',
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
        sig: '11 CTest 矩阵：Release / ASan / Full TSan 双板 11/11',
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
    snippetTitle: '查看核心源码：热线程 A76 绑核与 SCHED_FIFO 配置策略（thread_scheduling.hpp）',
    snippet: `enum class ThreadRole { Ingest, Mqtt, Inference, ChannelOutput };
constexpr bool hot_thread(ThreadRole role) {
    return role == ThreadRole::Inference || role == ThreadRole::ChannelOutput;
}
constexpr unsigned affinity_mask(ThreadRole role, long online_cpus) {
    if (online_cpus < 8) return 0;      // 少于 8 核安全跳过，避免错绑
    return hot_thread(role) ? 0xf0 : 0x0f; // A76 大核 (CPU4–7) vs A55 小核 (CPU0–3)
}`
  },
  {
    layer: 'future',
    status: 'done',
    badge: 'M6 ✅ 量化 · 帕累托 · 带宽画像',
    target: 'ev_eval + QUANTIZATION_NOTES',
    title: 'M6 闭环模块：板端 COCO ev_eval 评测、16 组量化帕累托与 DMC/NPU 带宽归因',
    files: 'src/inference/eval_main.cpp · src/inference/rknn_detector.{hpp,cpp} · src/preprocess/letterbox.hpp · docs/QUANTIZATION_NOTES.md',
    desc: '实现复用线上 RGA3 + RKNN + YoloPostProcess 的零泄漏评测程序 ev_eval，在冻结 500 图 COCO 上跑通 ONNX FP32 / 板端 FP16 / INT8 与 16 组 Toolkit2 1.5.0 扫描，并以 DMC/NPU 双扫频 + PERF_DETAIL + want_float A/B 揭示访存与算力边界。',
    functions: [
      {
        sig: 'RgaProcessor::letterbox_rgb_to_rgb() & make_rgb_letterbox()',
        note: '绕开 NV12 4:2:0 色度下采样，统一把 RGA3 拒绝的 1 像素居中偏移置 0（500/500 几何严格对齐，209142 IoU 0.999772）'
      },
      {
        sig: 'YoloPostProcess::fp16_to_float() & raw_fp16_output (want_float=0)',
        note: '绕过 Runtime 默认 FP16→FP32 整张量扩宽：m2_fp16 output_ms 12.941→8.167 ms（-36.9%），hybrid 10.786→5.467 ms（-49.3%）'
      },
      {
        sig: 'RKNN_QUERY_PERF_DETAIL (--perf-detail) & cv::setNumThreads(0)',
        note: '输出 158/98/110 行算子周期分布揭示 ConvExSwish 融合差异；ev_eval 关 TBB 线程池通过 ASan/LSan 实机零泄漏'
      }
    ],
    snippetTitle: '查看关键源码：M6 评测零拷贝 + Raw FP16 输出与 TBB 零泄漏设置',
    snippet: `// 1) src/inference/eval_main.cpp — 关闭 OpenCV TBB arena 防 ASan/LSan 泄漏:
cv::setNumThreads(0);

// 2) src/inference/rknn_detector.cpp — M6 Part C 原生 FP16 输出路径 (want_float=0):
//    原生读出 2,436,000 B (或 hybrid 1,755,600 B)，YoloPostProcess::fp16_to_float 按需解码
//    IoU 1.000000 零偏差，output_ms 净省 36.9% (FP16) / 49.3% (hybrid_head_outputs)`
  },
  {
    layer: 'future',
    status: 'done',
    badge: 'M7–M8 ✅ 原生算子 · 图手术 · ViT · DotProd',
    target: 'neon_postprocess / mask_gemm / vector_index',
    title: 'M7–M8 单板算子库：NC1HWC2 零拷贝、3 后端掩码与 ARMv8.2 DotProd 检索',
    files: 'src/inference/{tensor_view,rknn_segmenter,rknn_clip}.* · src/kernels/{neon_postprocess,mask_gemm,opencl_mask_gemm,vector_index}.* · scripts/{onnx_surgery_yolov8,export_clip_rknn}.py',
    desc: '在隔离 librknnrt v2.3.2 下打通 NC1HWC2 原生零拷贝与 6 输出纯 NPU NEON 归约（158.227 FPS），实现 Scalar/NEON 4×8/Mali-G610 half4 三后端分割掩码，落地 CLIP-ViT hyb_norm（28 层）与 512 维 vdotq_s32 向量检索（M=50,000 1.793 ms）。',
    functions: [
      { sig: 'scan_i8_nc1hwc2_c2_16_neon()', note: '5×vld1q_s8 + vmaxq_s8 寄存器归约 80 类，消除 score_sum 分支并推至 3-Core 158.227 FPS' },
      { sig: 'NeonMaskGemm / OpenCLMaskGemm', note: 'N=30 ROI NEON 3.5588 ms；OpenCL kernel 4.3973 ms + dispatch 3.3004 ms (cos=1.0000)' },
      { sig: 'VectorIndex (NeonDotProdI8)', note: 'L2 归一化 + vdotq_s32 64 路展开，M=50,000 内存 24.60 MiB、14.39 GB/s、3.81× vs NEON FP32' }
    ],
    snippetTitle: '查看 M7–M8 核心地址公式与算子策略',
    snippet: `// NC1HWC2 硬件对齐偏移（必须使用驱动返回的 w_stride 与 c2）:
// c1 = c / c2; c2_idx = c % c2;
// elem_offset = (((c1 * H + h) * w_stride) + w) * c2 + c2_idx;
// M8 6-out: 裁掉 3 个 score_sum 分支，直接由 NEON 按 c2=16 块求 80 类最大值`
  },
  {
    layer: 'future',
    status: 'done',
    badge: 'M9–M10 ✅ IPC · RKLLM · Perfetto · QoS',
    target: 'dmabuf_ipc / rkllm_runner / ev_probe / qos_bench',
    title: 'M9–M10 系统底座：SCM_RIGHTS 零拷贝 IPC、RKLLM 访存瓶颈与无锁 QoS 调度',
    files: 'src/ipc/dmabuf_ipc.* · src/inference/rkllm_runner.* · src/probe/{flight_recorder,soc_probe,ev_probe_main}.* · src/pipeline/qos_bench_main.cpp · tools/to_perfetto.py',
    desc: '实现跨进程 AF_UNIX SCM_RIGHTS dma-buf 共享（0.393 ms / 26.5×–324.1×（HW，已复测））、隔离 librkllmrt v1.2.1 Roofline 基准（15.84 GB/s（100 Hz DMC 实测））、无锁 POSIX Shm FlightRecorder + 分频 ev_probe（0.7332% CPU）与 EWMA 自适应 Token Pacing QoS（miss25% 89.5%→29.5%（policy_b）），全项目 CTest 16/16 全绿。',
    functions: [
      { sig: 'send_frame_fd() / recv_frame_fd()', note: '64B FrameIpcHeader + SCM_RIGHTS + MSG_CMSG_CLOEXEC + IOCTL_SYNC，0 B 拷贝' },
      { sig: 'FlightRecorder::record()', note: 'alignas(64) + CAS 抢占奇数写态 + 6×std::atomic<uint64_t> seqlock，TSan 0 race' },
      { sig: 'SoCProbe & policy_c_adaptive', note: '/proc/stat 降频至 5 Hz、NPU/DMC 保持 50 Hz；rt_ewma_us>12ms 按 3× 退避至 20 ms 上限' }
    ],
    snippetTitle: '查看 M10 无锁 seqlock 提交与自适应退避口径',
    snippet: `// FlightRecorder::record() 关键无锁提交顺序：
// 1) CAS slot.seq: even -> (idx << 1) | 1ull  (失败直接 dropped_events++)
// 2) words[0..5].store(payload_words[i], memory_order_relaxed)
// 3) slot.seq.store((idx + 1ull) << 1, memory_order_release)
// QoS policy_c_adaptive: ewma > 12000 us => sleep_us = min(20000, (ewma - 12000) * 3)`
  },
  {
    layer: 'future',
    status: 'done',
    badge: 'M11–M12 ✅ 复测收尾 · 多模态网关',
    target: 'OpenClMaskGemm / VectorSearchPool / ev_gateway_core',
    title: 'M11–M12 产品闭环：(st_dev, st_ino) LRU、4×A76 扫库与单命令 YAML 多模态网关',
    files: 'src/kernels/{opencl_mask_gemm,vector_index}.* · src/preprocess/rga_processor.* · src/gateway/{event_engine,frame_lease_pool,event_dispatcher,gateway_config,clip_bpe_tokenizer,event_store,multimodal_worker,gateway_runner}.*',
    desc: 'M11 完成 OpenCL DMA-BUF (st_dev, st_ino) 有界 LRU + release_dmabuf()（N=30 1.361 ms, 冷导入 0.238 ms）、4×A76 VectorSearchPool（200k 4.31 ms / 24.3–25.1 GB/s）与全量 94k ftrace 分析；M12 集成单命令 YAML 多模态网关（pipe_e2e 41.47/45.98 ms, RGA ROI 裁剪 23/24, 30m 108,807 帧 494 事件零泄漏，Release/ASan 19/19、TSan 11/11）。',
    functions: [
      { sig: 'LruDmabufCache + fstat_dmabuf_id(fd)', note: '以 (st_dev, st_ino) 替代裸 fd 号防关闭复用串缓存，支持 release_dmabuf() 显式失效' },
      { sig: 'RgaProcessor::crop_resize_nv12_to_rgb()', note: 'DMA-BUF 直裁 224×224 RGB888 规避 uncached NV12 整帧 CPU 读（长测 474/494=95.95%）' },
      { sig: 'EventDispatcher + FrameLeasePool(16)', note: 'SCM_RIGHTS 38 µs 分发 + ROI 裁剪完立即 LeaseReleaseAck，绝不钉死解码器池' }
    ],
    snippetTitle: '查看 M11 (st_dev, st_ino) 缓存键与 M12 可选 LLM 默认配置',
    snippet: `// M11 B2-1: 用 (st_dev, st_ino) 作为 DMA-BUF cl_mem 缓存键 + LRU(64)
struct DmabufFileId { dev_t dev; ino_t ino; };
// M12 configs/m12_gateway.yaml:
//   input: { decoder_immediate_out: true, decoder_buffer_limit: 12 }
//   multimodal: { enabled: true, llm_enabled: false } // 98.75 ms vs 3,988.82 ms (40.4x)`
  }
];

const captureSteps = [
  {
    phase: '启动前准备',
    short: '信号屏蔽与启动',
    title: 'Step 1 · 线程创建前屏蔽 SIGINT / SIGTERM',
    ref: 'src/capture/capture_demo.cpp · main()',
    calls: 'pthread_sigmask(SIG_BLOCK, {SIGINT, SIGTERM}) → run(options, signals)',
    why: '先在主线程屏蔽退出信号，后续创建的采集/消费线程会自动继承屏蔽字；主线程在循环里通过 sigtimedwait() 同步收信号，再在普通上下文中安全调用 queue.stop() 与 camera.stop()，彻底避开信号处理函数（async-signal-safe）里不能加 mutex 的大坑。',
    edge: '如果直接写 signal(SIGINT, handler) 并在 handler 里写日志或操作 mutex，压测时极易触发死锁或内存损坏。'
  },
  {
    phase: 'PHASE 1 · open()',
    short: '打开设备与格式协商',
    title: 'Step 2 · open() + QUERYCAP + VIDIOC_S_FMT 回读校验',
    ref: 'src/capture/v4l2_camera.cpp · V4l2Camera::open()',
    calls: '::open(O_RDWR | O_NONBLOCK | O_CLOEXEC) → xioctl(QUERYCAP) → xioctl(S_FMT)',
    why: 'O_NONBLOCK 保证 DQBUF 无帧时立刻返回 EAGAIN 而不卡死；O_CLOEXEC 防止子进程意外继承设备 fd。通过 device_caps 确认支持 STREAMING 后，优先尝试 MPLANE NV12（兼容瑞芯微 rkisp），失败再回退单平面。',
    edge: 'V4L2 的 S_FMT 是“协商”而非命令——驱动可能静默修改宽、高或 bytesperline！代码严格回读实际尺寸并校验 stride >= width 且 sizeimage >= stride * height * 3 / 2。'
  },
  {
    phase: 'PHASE 1 · open()',
    short: '缓冲池映射与导出',
    title: 'Step 3 · eventfd + REQBUFS(4) + QUERYBUF/mmap/EXPBUF + 首次 QBUF',
    ref: 'src/capture/v4l2_camera.cpp · BufferPool 初始化与 prepare()',
    calls: 'eventfd(0, EFD_CLOEXEC|EFD_NONBLOCK) → REQBUFS(4) → 4×[QUERYBUF → mmap → EXPBUF] → 4×QBUF',
    why: '在局部 shared_ptr<BufferPool> 上完成全套准备，最后才 pool_ = std::move(pool) 发布；4 块 MMAP 缓冲分别导出 DMA-BUF fd 并全部提前 QBUF 入内核队列，满足 ISP 开流前至少持有空缓冲的要求。',
    edge: '强异常安全与优雅降级：① prepare() 任意一步失败，局部 pool 析构自动关闭已打开 fd 并 munmap；② 若驱动不支持 VIDIOC_EXPBUF，仅打印告警并降级用 MMAP 虚拟地址读帧。'
  },
  {
    phase: 'PHASE 2 · start()',
    short: '启动硬件流与线程',
    title: 'Step 4 · VIDIOC_STREAMON 开流并启动双线程流水线',
    ref: 'src/capture/v4l2_camera.cpp · start() & capture_demo.cpp',
    calls: 'xioctl(fd, VIDIOC_STREAMON, &type) → FrameQueue(buffer_count - 2) → async(consumer/producer)',
    why: 'open() 与 start() 拆开，确保只有硬件开流成功后才分配队列和拉起工作线程。队列容量固定为 buffer_count - 2（4-2=2），保证 1 块在消费、最多 2 块在队列、至少 1 块留在内核给 ISP DMA 写入。',
    edge: 'start() 会检查 pool_->stopped：一旦停流，禁止对同一个 BufferPool 直接重开，避免旧帧释放回调与新流状态冲突。'
  },
  {
    phase: 'PHASE 3 · grab()',
    short: '锁外 poll 与双检锁',
    title: 'Step 5 · 强引用保活 + 锁外 poll(video_fd, wake_fd) + 持锁重查',
    ref: 'src/capture/v4l2_camera.cpp · V4l2Camera::grab()',
    calls: 'pool = pool_; → ::poll({{fd, POLLIN}, {wake_fd, POLLIN}}, 2, 200ms) → lock(pool->mutex)',
    why: '先拷贝一份局部 shared_ptr<BufferPool> 再锁外 poll，既不会长时间霸占 mutex 阻塞帧归还（QBUF），又能确保即便另一线程调用 stop() 交出 pool_，正在 poll 的 fd 也不会被提前 close()。',
    edge: '分支处理精细：超时 / EINTR / wake_fd 触发都安全返回空指针；poll 返回 POLLERR|POLLHUP|POLLNVAL 则判定设备异常，立即 stop_locked() 关流。'
  },
  {
    phase: 'PHASE 3 · grab()',
    short: 'DQBUF 与坏帧兜底',
    title: 'Step 6 · VIDIOC_DQBUF 取帧、坏帧即还与 HeldFrame 异常安全封装',
    ref: 'src/capture/v4l2_camera.cpp · dequeue_locked() & HeldFrame',
    calls: 'xioctl(DQBUF) → 校验 FLAG_ERROR/bytesused/offset → make_shared<HeldFrame> → aliasing shared_ptr',
    why: '通过 xioctl 自动重试被信号打断的 DQBUF；确认无坏帧标志且长度足够后，构造 HeldFrame{pool, frame} 并用别名 shared_ptr<FrameBuffer>(held, &frame) 对外暴露，填 steady_clock 时间戳与 weak_ptr 归还回调。',
    edge: '三重防泄漏：① 遇到坏帧/短帧立刻 return_buffer_locked(index) 归还驱动；② 若 data_offset≠0，dma_fd 置 -1 降级为 virt_addr+offset；③ try/catch 包裹构造，一旦抛异常必先 QBUF 归还槽位。'
  },
  {
    phase: 'PHASE 4A · 帧流转与归还',
    short: '零拷贝入队与 QBUF',
    title: 'Step 7 · BoundedQueue 传递句柄，末引用析构自动 QBUF 复用',
    ref: 'src/capture/capture_demo.cpp & bounded_queue.hpp',
    calls: 'queue.push(std::move(frame)) → queue.pop(frame) → dump_frame() → frame.reset() → QBUF',
    why: '生产与消费线程之间只传递 shared_ptr<FrameBuffer>，像素全程停留在原 V4L2 缓冲中（0 拷贝）。消费完调 frame.reset()（或队列满被 DropOldest 在锁外析构），触发 ~FrameBuffer() → release_cb() → QBUF 回到内核。',
    edge: '存图时 dump_frame() 严格按 hor_stride 逐行写 width 字节并跳过对齐填充，UV 从 stride * ver_stride 处读 height/2 行，换分辨率也不花屏。'
  },
  {
    phase: 'PHASE 4B · stop() 停机',
    short: '优雅停机与逆序清理',
    title: 'Step 8 · eventfd 瞬时唤醒 + STREAMOFF + ~BufferPool 严格逆序回收',
    ref: 'src/capture/v4l2_camera.cpp · ~BufferPool() / stop()',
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
    ref: 'src/preprocess/rga_processor.cpp · validate_frames()',
    calls: 'check(wstride % 16 == 0 && dst.hor_stride % 16 == 0 && src.size >= Y + Y/2)',
    why: 'RGA 硬件 DMA 突发读写要求 hor_stride 严格 16 像素对齐，且 YUV420 (NV12) 的 UV 平面宽高都是 Y 的一半，故宽、高、ver_stride 必须全为偶数；前置校验 Y + UV 总字节数防硬件 DMA 越界。',
    edge: '最经典花屏根因：hor_stride 错会导致每行错位出现斜条纹；ver_stride 错（如 1080 误填 1088）会让 UV 起点偏移多出 1920×8 = 15,360 字节，直接半屏绿/紫偏色！'
  },
  {
    phase: 'STEP 2 · 几何计算',
    short: 'Letterbox 精确缩放',
    title: 'Step 2 · 等比缩放计算 + 记录取整后 resized_w/h',
    ref: 'src/preprocess/letterbox.hpp · make_letterbox() & rga_processor.cpp',
    calls: 'make_letterbox(1920, 1080, 640, 640) → scale=1/3, resized=640×360, pad=(0, 140)',
    why: '保持原始长宽比避免目标被压扁失真；1080P 等比缩成 640×360 居中放入 640×640，上下各留 140 行 114 灰边。同时显式保存 lround 取整后的 resized_width/height，供后处理用实际比例反算原图坐标。',
    edge: '如果只用浮点 nominal scale 反算而非 resized_width / src_width，遇到非整除分辨率时边缘检测框会出现亚像素漂移。'
  },
  {
    phase: 'STEP 3 · 描述与预检',
    short: '零拷贝绑定与 BT601',
    title: 'Step 3 · wrapbuffer_fd_t 零拷贝封装 + BT601_FULL + imcheck()',
    ref: 'src/preprocess/rga_processor.cpp · wrap_rga_buffer()',
    calls: 'wrapbuffer_fd_t(dma_fd, ..., RK_FORMAT_YCbCr_420_SP / RGB_888) → color_space_mode=BT601_FULL → imcheck()',
    why: '源和目标只要带有效 dma_fd 就直接走零拷贝描述符，否则无感回退 virtualaddr_t；显式设置 IM_YUV_TO_RGB_BT601_FULL 匹配 1N IMX415 吐出的全量程 [0..255] NV12，并用 imcheck() 提前拦下硬件不支持的矩形参数。',
    edge: '若漏配 BT601_FULL 默认走 Limited Range [16..235]，整张输入图发白偏灰，直接拉低模型置信度；排查时务必先导出 RGA 中间 RGB 图做二分定位。'
  },
  {
    phase: 'STEP 4 · 灰边复用',
    short: '首帧同步填灰 =1',
    title: 'Step 4 · RgaRgbTarget 灰边复用 + DMA_BUF_IOCTL_SYNC 刷 Cache',
    ref: 'src/preprocess/rga_processor.cpp · prepare_padding() & dma_buf_sync.hpp',
    calls: 'if (!same_padding) { sync_dma_buf(START|WRITE) → memset(114) → fence(seq_cst) → sync_dma_buf(END|WRITE) }',
    why: '① 稳定分辨率下上下 140 行 114 灰边每帧不变，仅首帧填一次（实测 padding_fills=1）；② RKNN 分配的共享缓冲物理地址可能 >4 GiB，调 RGA2 imfill 会报 MMU 越界，故利用共享映射 virt_addr 由 CPU 仅填灰边条带，并用 DMA_BUF_IOCTL_SYNC 把 Cache 刷回 DDR。',
    edge: '若 CPU memset 后不调 DMA_BUF_IOCTL_SYNC，新灰边滞留在 L1/L2 Cache 中，NPU 直接从 DDR 读到的会是随机脏数据；外部若改写过目标缓冲需调用 target.invalidate_padding()。'
  },
  {
    phase: 'STEP 5 · 核心调度',
    short: '锁定 RGA3 64位核',
    title: 'Step 5 · 显式锁定 IM_SCHEDULER_RGA3_CORE0 | RGA3_CORE1',
    ref: 'src/preprocess/rga_processor.cpp · configure_rga3_core()',
    calls: 'if (dst.dma_fd >= 0) options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;',
    why: 'RK3588S 拥有 2 个 64 位寻址的 RGA3 核和 1 个仅支持 32 位地址（≤4 GiB）的 RGA2 核。当输出指向 RKNN DMA-BUF 时，显式把任务限定在 RGA3 核上，既杜绝 >4G 地址报错，也避免 RGA2 与 RGA3 之间的细微缩放差异。',
    edge: '在 8 GB / 16 GB 内存板卡上，仅靠偶发测试可能恰好分配到 4 GiB 以下物理页而掩盖问题；锁定 RGA3 才能保证长时拷机和 M3 三核多缓冲 100% 稳定。'
  },
  {
    phase: 'STEP 6 · 硬件直写',
    short: 'improcess 同步落盘',
    title: 'Step 6 · improcess(IM_SYNC) 一步完成 CSC + 缩放直写 RKNN 输入',
    ref: 'src/preprocess/rga_processor.cpp · process() & npu_pool_rknn.cpp',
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
    ref: 'src/capture/v4l2_camera.cpp · V4l2Camera::open() / prepare()'
  },
  {
    id: 'q2',
    category: 'cpp',
    tag: '智能指针 / 生命周期',
    question: '采集帧放进多线程队列后怎么归还驱动？如果相机提前析构了怎么办？',
    focus: '高频核心追问：考察 RAII、shared_ptr 别名构造、weak_ptr 防悬空与析构顺序。',
    answer:
      '我把内核 mmap 映射和 DMA-BUF fd 封装在 BufferPool 中，每帧用 struct HeldFrame { shared_ptr<BufferPool> pool; FrameBuffer frame; } 配合 aliasing shared_ptr<FrameBuffer>(held, &frame) 返回给下游，而 release_cb 只捕获 weak_ptr<BufferPool>。由于结构体逆序析构，最后一处持有者释放帧时先执行 frame 的 release_cb（lock 成功后若流仍在跑就 QBUF 归还），再释放 pool 引用；即使相机提前 stop 或析构，已持有的帧依然安全可读，最后一帧释放时进程 FD 实测严格 4→4 回收。',
    ref: 'src/capture/v4l2_camera.cpp · dequeue_locked() & HeldFrame'
  },
  {
    id: 'q3',
    category: 'cpp',
    tag: '并发 / 死锁预防',
    question: '端侧推理跟不上采集速度时队列满了怎么办？直接 pop_front() 有什么坑？',
    focus: '考察实时系统背压策略（DropOldest）以及锁粒度 / 锁顺序死锁意识。',
    answer:
      '实时视觉不能用无界队列（会 OOM），也不能阻塞采集导致画面延迟越积越大，所以采用容量为 buffer_count - 2 的 DropOldest 有界队列，丢弃最旧帧保实时性。隐藏的坑是：被丢帧析构时会触发 release_cb，内部会加 BufferPool::mutex 并调 ioctl(VIDIOC_QBUF)。如果直接在队列锁内 pop_front()，不仅拉长临界区，还可能引发 AB-BA 锁顺序死锁。我用 std::list::splice 把被丢节点 O(1) 移到锁外栈上局部容器，解锁后再析构。',
    ref: 'src/common/bounded_queue.hpp · BoundedQueue<T>::push/pop'
  },
  {
    id: 'q4',
    category: 'v4l2',
    tag: 'Linux 系统编程',
    question: '采集线程阻塞在等待摄像头帧时，如何做到收到 Ctrl+C 后毫秒级优雅退出？',
    focus: '考察 Linux poll + eventfd 机制，以及多线程下的异步信号安全问题。',
    answer:
      '分两层解决：第一，采集线程用 poll() 同时监听 video_fd 和一个 Linux eventfd（wake_fd），stop() 时调用 eventfd_write(wake_fd, 1) 立刻唤醒 poll，实测 27ms 内停止；第二，主线程在创建子线程前用 pthread_sigmask 屏蔽 SIGINT/SIGTERM，再由主线程同步调用 sigtimedwait() 收信号，避免在非 async-signal-safe 的信号回调里直接操作 mutex 或日志。',
    ref: 'src/capture/v4l2_camera.cpp · grab()/stop() & capture_demo.cpp'
  },
  {
    id: 'q5',
    category: 'cpp',
    tag: '多线程同步',
    question: '条件变量 wait() 为什么一定要带谓词（Predicate）？stop() 之后消费者怎么收尾？',
    focus: '考察 POSIX / C++ 条件变量虚假唤醒（Spurious Wakeup）与队列优雅排空语义。',
    answer:
      '操作系统可能在没有 notify 的情况下唤醒 wait()（虚假唤醒），或者唤醒后资源已被其他消费者抢走，所以必须用 wait(lock, pred) 在持有互斥锁时循环重查条件。调用 stop() 时先加锁置 stopped_ = true 再 notify_all()，生产者立刻返回 false 停止入队，消费者在 items_ 为空前继续把队列里剩余帧排空，排空后返回 false 安全退出线程。',
    ref: 'src/common/bounded_queue.hpp · BoundedQueue<T>::pop/stop'
  },
  {
    id: 'q6',
    category: 'debug',
    tag: '质量与排查',
    question: '你怎么证明自己写的嵌入式 C++ 代码没有内存泄漏、FD 泄漏或数据竞争？',
    focus: '考察工程化验证意识，区分“跑通 Demo”和“可交付工程”。',
    answer:
      '我把检测直接集成进 CMake：编译开启 -Wall -Wextra -Werror；在鲁班猫 1N 和鲁班猫 4 两块 ARM64 板子上开 ASan + LSan 跑完 CTest 和 150 帧实机采集及 SIGINT/SIGTERM 退出，0 报错 0 泄漏；对 4 生产者 × 4 消费者的队列压测还单独跑了 ThreadSanitizer（TSan）确认无数据竞争；并专门写了生命周期验证，确认相机析构后释放所有帧，/proc/<pid>/fd 计数从 4 精确回到 4。',
    ref: 'CMakeLists.txt & docs/ENV_REPORT.md'
  },
  {
    id: 'q7',
    category: 'v4l2',
    tag: 'V4L2 内核架构',
    question: '讲一下 Linux V4L2 驱动框架里 v4l2_device、v4l2_subdev、video_device 和 vb2_queue 的关系？',
    focus: '海康/大华/影石/瑞芯微 Camera 岗位必考内核框架题。',
    answer:
      'v4l2_device 是多媒体子系统的顶层总管，挂载在 media_device 下；v4l2_subdev 用来抽象管线里各个独立硬件模块（如我们 1N 上的 imx415、csi2-dphy0、rkisp-csi、rkisp-isp），通过设备树 remote-endpoint 和 v4l2_async_notifier 异步绑定成 Media Controller 拓扑；video_device 负责向用户态注册字符设备节点（如 /dev/video0）并承接 open/ioctl/mmap；vb2_queue 则是 Videobuf2 引擎，统一管理帧缓冲的内存分配、状态机与 DMA 队列流转。',
    ref: 'docs/ENV_REPORT.md · 1N IMX415 拓扑'
  },
  {
    id: 'q8',
    category: 'v4l2',
    tag: 'vb2 / 中断机制',
    question: '用户态调用 VIDIOC_QBUF、poll() 和 VIDIOC_DQBUF 时，内核 vb2 内部发生了什么？',
    focus: '考察是否真正理解“硬件 DMA + 帧中断唤醒用户态”的底层机制。',
    answer:
      'vb2 内部维护 queued_list 和 done_list 两条队列。用户态 QBUF 后，vb2 把缓冲挂入 queued_list 并回调驱动的 buf_queue()，驱动将物理/IOMMU 地址写入 ISP DMA 寄存器；ISP 写完一整帧后触发帧结束中断（EOF IRQ），中断处理程序调用 vb2_buffer_done(vb, VB2_BUF_STATE_DONE) 将该缓冲移入 done_list 并 wake_up(&q->done_wq)；这会唤醒阻塞在 poll() 上的采集线程返回 POLLIN，随后用户态 DQBUF 摘下该帧，全程不经过 CPU 拷贝像素。',
    ref: 'src/capture/v4l2_camera.cpp · BufferPool / grab() / dequeue_locked()'
  },
  {
    id: 'q9',
    category: 'v4l2',
    tag: 'DMA-BUF / 内存模型',
    question: 'V4L2 的 MMAP、USERPTR 和 DMA-BUF 模式有什么区别？你们项目为什么选 MMAP + VIDIOC_EXPBUF？',
    focus: '考察零拷贝原理与嵌入式异构硬件（ISP/RGA/MPP/NPU）之间共享缓冲的实战经验。',
    answer:
      'read/write 会发生一次 copy_to_user 拷贝，性能最差；MMAP 由内核分配连续/IOMMU 内存并映射到用户态，采集本身 0 拷贝；USERPTR 由用户态分配内存传给内核，容易受物理页不连续和 Cache 一致性困扰。我们项目采用 MMAP 分配 4 块缓冲，再用 VIDIOC_EXPBUF 导出 4 个标准 Linux DMA-BUF fd——既保留了用户态 mmap 调试验图的便利，又能直接把 fd 传给下游 RGA/MPP 硬件实现跨子系统零拷贝。',
    ref: 'src/capture/v4l2_camera.cpp · prepare() / EXPBUF'
  },
  {
    id: 'q10',
    category: 'v4l2',
    tag: 'ISP / 3A 原理',
    question: '为什么接上 IMX415 后必须运行 rkaiq_3A_server？如果没跑会看到什么现象？',
    focus: '考察对真实 MIPI RAW Sensor + ISP 软硬件协同的理解（区别于自带 ISP 的 USB 摄像头）。',
    answer:
      '普通 USB 摄像头模组内部自带简易 ISP，直接吐 YUV/MJPEG；而 IMX415 是 MIPI RAW10 Sensor，吐出的是未处理的 Bayer 原始数据（绿色通道占 50%），必须依赖 SoC 硬件 ISP + 用户态 rkaiq_3A_server 闭环：rkisp 输出 3A 统计帧，rkaiq 结合标定的 IQ JSON 实时计算 AE（曝光/增益）和 AWB（白平衡），一方面通过 I2C 调 IMX415 寄存器，另一方面把参数缓冲写回 rkisp-input-params。如果 3A 没跑或 IQ 不匹配，画面就会严重偏绿、过暗或过曝。',
    ref: 'docs/ENV_REPORT.md · RKISP / AIQ 3A 状态'
  },
  {
    id: 'q11',
    category: 'cpp',
    tag: '异常安全 / RAII',
    question: '相机 open() 中途失败、grab() 构造帧抛异常、以及 ~BufferPool() 析构清理顺序分别怎么保证不泄漏？',
    focus: '考察工业级 C++ 的强异常安全保证与 Linux 驱动资源逆序释放意识。',
    answer:
      '三处形成闭环：① open() 先在局部 shared_ptr<BufferPool> 里执行 prepare()，全部成功才 move 给成员 pool_，任意一步失败局部对象自动析构回滚；② grab() 在 VIDIOC_DQBUF 成功后用 try/catch 包裹 HeldFrame 构造，一旦内存分配抛异常，catch 里先调 return_buffer_locked(index) 把出队槽位还回驱动再重抛，防止驱动缓冲槽位永久丢失；③ ~BufferPool() 严格按“stop_locked() 停流 → buffers.clear()（每个 MappedBuffer 先 close(dma_fd) 再 munmap）→ close(wake_fd) → close(video_fd)”的逆序释放，避免关闭设备 fd 时内核还挂着映射或 DMA-BUF 引用。',
    ref: 'src/capture/v4l2_camera.cpp · BufferPool / HeldFrame / release_cb'
  },
  {
    id: 'q12',
    category: 'v4l2',
    tag: 'Linux 系统调用细节',
    question: '为什么封装 xioctl 对 EINTR 自动重试，但 poll() 收到 EINTR 却直接返回？VIDIOC_S_FMT 为什么要回读校验？',
    focus: '考察实战细节：区分可重试的系统调用与可中断等待，以及 V4L2 驱动协商语义。',
    answer:
      'ioctl 属于短平快的控制调用（如 S_FMT/QBUF/DQBUF），被无关信号（如调试器/定时器）打断返回 EINTR 时应当立即重试以完成状态转换；而 poll() 是等待点，被 EINTR 打断时返回空指针把控制权交回外层循环，可以第一时间重新检查 cancelled 标志决定是否退出。另外，V4L2 规范规定 VIDIOC_S_FMT 是“请求协商”，驱动可能把不支持的分辨率或行对齐静默改成最接近的值并写回原结构体，所以必须回读实际 width/height/bytesperline/sizeimage 做严格校验，防止后续越界读取或花屏。',
    ref: 'src/capture/v4l2_camera.cpp · V4l2Camera Pimpl & open/grab'
  },
  {
    id: 'q13',
    category: 'v4l2',
    tag: 'QBUF/DQBUF / Cache',
    question: 'VIDIOC_QBUF 和 VIDIOC_DQBUF 本质在做什么？STREAMOFF 后残留帧还能 QBUF 吗？和 CPU/DMA Cache 一致性有什么关系？',
    focus: '嵌入式应用与多媒体驱动交界处的必考深挖题：考察缓冲区所有权、停流状态机与 ARM DMA Cache 同步。',
    answer:
      '本质是固定编号缓冲池在用户态和 ISP 硬件之间的所有权交接（0 像素拷贝）：QBUF 由用户态指定 index 还回空缓冲给内核 queued_list，承诺 CPU 不再读写；DQBUF 由内核从 done_list 摘下已写满的帧并写回 index 与 bytesused，承诺归还前硬件不覆盖。两个关键深挖点：① VIDIOC_STREAMOFF 会清空内核 queued/done 队列，所以停流后残留帧释放时绝不能再 QBUF，必须像本项目 return_buffer_locked() 那样持锁确认 if (streaming)；② ARM SoC 上 ISP DMA 直写 DDR 不经 CPU Cache，内核 vb2 在 QBUF/DQBUF 的 prepare/finish 钩子里会自动执行 dma_sync_sg_for_device / for_cpu，防止 CPU 通过 mmap 读到 Cache 里的脏旧图像。',
    ref: 'src/capture/v4l2_camera.cpp · ~BufferPool() / dequeue_locked()'
  },
  {
    id: 'q14',
    category: 'v4l2',
    tag: '缓冲容量建模 / 乒乓',
    question: 'V4L2 的 buffer_count 为什么默认申请 4 块而不是 2 块或 16 块？rkisp 乒乓缓冲和队列容量 buffer_count - 2 怎么推导？',
    focus: '考察嵌入式系统资源建模与 Trade-off 权衡能力，以及是否理解 ISP 硬件双缓冲机制。',
    answer:
      'buffer_count 不是内核写死的，而是用户态通过 VIDIOC_REQBUFS 申请并由驱动按 min_buffers_needed 和可用内存回写协商确定的。rkisp 硬件内部采用 Active + Shadow 两组 DMA 地址寄存器实现帧结束中断（EOF IRQ）无缝乒乓切换，驱动手里没空缓冲时只能切到 dummy buffer 悄悄丢帧。单路采集下 4 块（1080P NV12 仅 ~12.4 MB）是甜点值：消费线程占 1 块 + BoundedQueue 占 2 块 + 驱动保底 1 块；2 块会导致队列容量为 0 无法解耦且低于驱动底线，16~32 块则会浪费 CMA 内存并放大端到端延迟（Bufferbloat）。未来 M3 接入 3 核 NPU 并发时，则应按“驱动保底(2) + 队列容量 + 下游并发在途帧数”扩容，并优先以 REQBUFS 回写的实际数量计算队列容量。',
    ref: 'src/capture/v4l2_camera.hpp · BufferConfig & capture_demo.cpp'
  },
  {
    id: 'q15',
    category: 'cpp',
    tag: 'Linux 信号 / 自死锁',
    question: '为什么传统信号处理函数里不能加 mutex，连 printf / malloc / std::recursive_mutex 都不行？多线程 C++ 怎么优雅处理 Ctrl+C？',
    focus: 'Linux C++ 嵌入式应用高频杀手锏题：考察 async-signal-safe 原理、调用栈自死锁与同步信号处理架构。',
    answer:
      '信号处理函数不是在另一个线程里跑，而是内核暂停当前线程、在同一条调用栈顶强行插队执行。如果该线程刚拿到 mutex 还没解锁就被 Ctrl+C 打断，回调里再抢同一把锁会立刻“单线程自死锁”（屋外的自己等被冻住的屋里的自己开门）；换 recursive_mutex 也不行，因为被中断线程可能正改链表改到一半，重入直接破坏数据结构不变量；而 printf、std::cout、malloc、Logger 底层都藏着隐藏全局锁，照样会自死锁或踩坏堆。正确做法是起线程前用 pthread_sigmask 屏蔽 SIGINT/SIGTERM（子线程自动继承屏蔽字），再由主线程通过 sigtimedwait() 同步收信号（进阶可用 Linux signalfd 接入 poll/epoll），在普通线程上下文里安全加锁、打日志并停机。',
    ref: 'src/capture/capture_demo.cpp · sigtimedwait 停机主循环'
  },
  {
    id: 'q16',
    category: 'v4l2',
    tag: 'MPLANE / 多平面细节',
    question: '什么是 V4L2 的 MPLANE？为什么用了 MPLANE 但 NV12 的 num_planes 还是 1？BufferRequest 禁拷贝和 data_offset 降级分别防什么坑？',
    focus: '瑞芯微/海思/高通等 SoC Camera 开发必问细节：区分色彩平面与内存平面，考察真实手写驱动接口经验。',
    answer:
      'MPLANE（V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE）用 v4l2_plane 数组描述帧缓冲，既支持多块不连续内存也向下兼容单块连续内存；瑞芯微 rkisp 只声明 MPLANE 能力，若按网上 USB 教程写单平面会直接报 EINVAL。必须分清色彩平面与内存平面：V4L2_PIX_FMT_NV12 的 Y 和 UV 紧挨在同一块连续缓冲里，所以 num_planes=1；而带 M 后缀的 NV12M 才是 Y/UV 分放两块独立物理内存（num_planes=2）。工程细节上：① MPLANE 中 buffer.length 变为平面个数且 buffer.m.planes=&plane 自引用，因此 BufferRequest 必须禁用拷贝防悬空指针；② 若硬件在帧头塞元数据导致 plane.data_offset!=0，因 dma_fd 总指向偏移 0，代码主动置 dma_fd=-1 降级走 virt_addr+offset 防止下游 RGA 错位。',
    ref: 'src/capture/v4l2_camera.cpp · xioctl() / open() / dequeue_locked()'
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
    ref: 'CMakeLists.txt & docs/ENV_REPORT.md (Sanitizer 构建)'
  },
  {
    id: 'q19',
    category: 'cpp',
    tag: '并发容器 / STL 选型',
    question: 'BoundedQueue 为什么非要用 std::list::splice，而不用 std::deque + 锁内 std::move 到局部变量再锁外析构？',
    focus: '考察对 STL 底层内存模型与锁粒度极致优化的理解。',
    answer:
      'std::list::splice 就像“火车车厢直接改指针换轨”，不触发 new/delete，也不调用元素 T 的拷贝、移动或析构函数（严格 O(1) 且 noexcept）。对比 std::deque：① deque::push_back 可能在队列锁内触发扩容和 malloc 堆分配，而 list 可以提前在锁外把节点 new 好再进锁 splice；② deque 把旧元素移出到栈上局部变量仍要在锁内调用 T 的移动构造，若 T 移动开销大或可能抛异常会破坏临界区安全；③ 同理，pop(T& out) 也先 splice 到局部 popped 再解锁赋值，防止覆盖调用者 out 原有 shared_ptr 在锁内触发 release_cb() 与 VIDIOC_QBUF。',
    ref: 'src/common/bounded_queue.hpp · BoundedQueue<T>::push/pop'
  },
  {
    id: 'q20',
    category: 'cpp',
    tag: '智能指针 / 双指针设计',
    question: 'HeldFrame 里已经有了 shared_ptr<BufferPool> pool，为什么 frame.release_cb 里还要再存一个 weak_ptr<BufferPool>？不能用裸指针或删掉 HeldFrame 吗？',
    focus: 'C++ 所有权深挖题：考察职责分离、防御性编程与回调防环引用规范。',
    answer:
      '两个指针职责完全不同：① HeldFrame::pool（强引用）专职「保命」，只要外部握着 shared_ptr<FrameBuffer>，mmap 与 dma_fd 绝不释放；② release_cb 里的 weak_ptr 专职「找人还盘子」，因为通用结构体 ~FrameBuffer() 看不到外层 HeldFrame，必须自带句柄调 QBUF。不能用裸指针 BufferPool*，是因为一旦未来有人写反成员顺序或延后调用回调会直接 Use-After-Free，而 weak_ptr::lock() 能防御性安全跳过；也不建议删掉 HeldFrame 改让 release_cb 捕获强引用 shared_ptr，否则生命周期会脆弱地寄生在回调对象上（清空 release_cb 即崩），且违背工业级 C++ “强所有权归结构体成员、回调只持 weak_ptr 防循环引用”的规范。另外 Aliasing shared_ptr 只是把原生 16 字节双指针（控制块指针 + 对象指针）拆开使用，零额外内存开销。',
    ref: 'src/capture/v4l2_camera.cpp · dequeue_locked() & HeldFrame'
  },
  {
    id: 'q21',
    category: 'ai',
    tag: 'RGA / Stride 对齐',
    question: 'OpenCV CPU 预处理 vs RK3588S RGA 硬件预处理实测差多少？用 librga 做 NV12 Letterbox 有哪些容易踩的坑？',
    focus: '端侧 AI 工程落地核心题：考察硬件加速量化收益、DMA 对齐约束与色彩空间细节。',
    answer:
      '鲁班猫 4 实测（1920×1080 NV12 → 640×640 RGB888）：OpenCV CPU 需 11.886–12.270 ms 且单核 CPU 占满 99.94%；RGA 虚拟地址降到 3.700 ms（36.87% CPU）；RGA DMA 输入降到 2.794 ms（24.57% CPU）；RGA 直写 RKNN 共享 DMA-BUF 缓冲终版仅 1.990 ms、CPU 8.584%（提速 5.97×、CPU 直降 91.4 个百分点，且带框 JPG 与复制对照逐字节一致）。4 个高频坑点：① 几何硬约束：NV12 宽/高/ver_stride 必为偶数，hor_stride 必须 16 像素对齐，前置 imcheck() 防花屏；② 色彩空间：全量程 NV12 必须配 IM_YUV_TO_RGB_BT601_FULL；③ 灰边缓存：RgaRgbTarget 首帧刷 114 灰边后缓存（padding_fills=1）；④ 坐标精度：保留取整后 resized_width/height 独立反算 scale_x/scale_y。',
    ref: 'src/preprocess/rga_processor.cpp · RgaProcessor::process()'
  },
  {
    id: 'q22',
    category: 'ai',
    tag: 'RKNN / 模型分头部署',
    question: 'YOLOv8n 转 RKNN 时为什么要做成 9 路分头输出，而不是把 DFL 和后处理留在 NPU 图里？',
    focus: '端侧模型部署高频题：考察 NPU 算子亲和度、INT8 量化精度保护与部署架构取舍。',
    answer:
      'YOLOv8n 原版末端包含 Reshape、Softmax(DFL)、坐标拼接与大尺度张量解码。如果把后处理塞进 NPU 图里：① Softmax、坐标加减与大动态范围数值在 INT8 非对称量化下极易严重掉精度，导致检测框整体漂移；② 这些非卷积算子在 NPU 上往往会回退 CPU 或拆成多段子图，反而引入频繁的数据搬运开销。按瑞芯微官方推荐拆成 80×80 / 40×40 / 20×20 三尺度共 9 路分头输出（每尺度 boxes 64ch + scores 80ch + score_sum 1ch），让 NPU 专注高密度的卷积运算，把 DFL 解码和 NMS 留给纯 C++ 精准执行，同时用 OutputLease RAII 确保每次推理必调 rknn_outputs_release。',
    ref: 'src/inference/rknn_detector.cpp · RknnDetector::init / set_io_mem'
  },
  {
    id: 'q23',
    category: 'ai',
    tag: 'INT8 量化 / 整数预过滤',
    question: 'INT8 PTQ 量化后怎么在纯 C++ 后处理里做“整数阈值预过滤”？score_sum 剪枝阈值为什么要减去两个 scale？',
    focus: '端侧 AI 后处理核心优化题：考察定点仿射量化数学与边界防漏检意识。',
    answer:
      '先在 rknn_outputs_get 时对 INT8 输出置 want_float=0，避免 Runtime 把 8400×145≈121.8 万个元素全部盲目转成 FP32。根据仿射量化公式 real = (q - zp) * scale，提前把浮点 conf_threshold 换算为整数门槛 cutoff = ceil(th / scale) + zp（并做双向舍入边界校准，用 128 作不可达哨兵）。遍历网格时先做两级整数剪枝：① 用 score_sum < sum_cutoff 过滤大片背景；② 再用 int8 整数扫 80 类找最大类别，只有过门槛的极少数候选格才执行浮点反量化。其中 sum_threshold 特意减去 score_sum.scale + scores.scale，是因为两个张量各自独立量化，向下取整可能让 score_sum 略低于真实类别和，留出两个量化步长容差可彻底避免一级初筛误杀真实目标。',
    ref: 'src/inference/yolo_postprocess.cpp · YoloPostProcess::run()'
  },
  {
    id: 'q24',
    category: 'ai',
    tag: 'DFL 解码 / 数值稳定',
    question: '讲一下 YOLOv8 的 DFL（Distribution Focal Loss）解码原理，为什么 Softmax 前必须减去最大值？',
    focus: '目标检测算法工程化必考题：考察 Anchor-Free DFL 原理、浮点溢出防护与坐标还原。',
    answer:
      'YOLOv8 不再直接回归框的 4 个距离实数，而是把网格中心到左、上、右、下 4 条边的距离各自离散为 0..15 共 16 个概率分布 bin（所以 boxes 通道数是 4×16=64）。解码时先对每条边的 16 个 logits 做 Softmax 得到概率分布 w[i]，再求加权期望 dist = Σ(w[i] * i) / Σw[i]，最后按 ((cell_x ± dist) * stride - pad_x) / scale_x 还原回原图坐标并 clamp 到图像边界内。计算 exp() 前必须先减去 16 个数中的最大值 largest（Max-Subtraction Softmax），数学上等价于分子分母同除 e^largest，却能把指数参数全压到 ≤ 0，彻底避免 exp() 上溢变成 Inf/Inf=NaN。',
    ref: 'src/inference/yolo_postprocess.cpp · decode_distance / NEON NMS'
  },
  {
    id: 'q25',
    category: 'ai',
    tag: '量化实测复盘 / 调优闭环',
    question: '实测中 YOLOv8n INT8 首轮后处理为什么反比 FP16 慢（9.49 ms vs 1.46 ms），后来怎么一口气优化到单核 30.26 FPS 的？精度掉了多少？',
    focus: '极高含金量的实战复盘题：展示“实测暴露异常 → 量化计数 + perf 剖析 → 精准定位修复 → 复测达标”的完整工程闭环。',
    answer:
      '先看精度：20 张 COCO 校准图下主目标（两人+两台显示器）跨模型 IoU 达 0.9715–0.9924，仅少 1 个 0.258 低分盆栽框、办公桌框略收窄（IoU 0.4739）。再看性能闭环：首轮 INT8 推理虽快了 4.03×（136.1→33.7 ms），但后处理却占了 9.488 ms。加计数发现 score_sum 对 FP16 筛剩 125 格，对 INT8 却穿透了 8,012/8,400 格；再用 perf 采样发现 YoloPostProcess::run 独吞 46.85% 周期，全死在 NCHW 跨步 6,400B 的 L1 Cache Miss！把分类归约改为“按通道外循环 + 内层连续扫描 + 16 位键值 NEON 向量化”后，后处理直接压到 2.100 ms（提速 4.52×），叠加 RGA→RKNN 共享零拷贝（input 0.000 ms，推理 28.787 ms），单核串行直接冲上 30.261 FPS（进程 CPU 32.05%）！',
    ref: 'docs/BENCHMARK_TEMPLATE.md (§3.1) & src/inference/yolo_postprocess.cpp · reduce_i8_nchw_scores()'
  },
  {
    id: 'q26',
    category: 'ai',
    tag: 'perf / NEON 向量化',
    question: '16 位打包键值 ((plane[cell] + 128) << 7) | (127 - class_id) 是怎么把后处理两轮压到 2.10 ms 的？它怎么保证同分保留低类别 ID？',
    focus: '大厂嵌入式 C++ / 性能优化面试必杀题：考察数据布局局部性、位编码技巧与编译器自动 NEON 向量化条件。',
    answer:
      '初版外层遍历 cell、内层跨 80 类跳跃 6,400 字节（perf 实测占 46.85% 周期，9.488 ms）。优化走了扎实的两轮：① 第一轮仅改成按通道连续扫，但分数和类别分开维护，分支仍阻断向量化，耗时还剩 6.776 ms；② 第二轮把分数与类别打包进一个 uint16_t：高 8 位存 int8+128（把 -128..127 映射为单调无符号 0..255），低 7 位逆序存 127-class_id（分数相同时 class_id 越小低位越大，无符号 max 自动保留低 ID，与原逻辑严格等价）。内层变成纯无分支 best[cell] = std::max(best[cell], key)，GCC 向量化报告确认生成 16 字节 NEON 向量循环，正式 200 次压至 2.100 ms（提速 4.52×），且各阶段计数与带框 JPG 逐字节一致！',
    ref: 'src/inference/yolo_postprocess.cpp · reduce_i8_nchw_scores() & docs/M2_DEBUG_LESSONS.md'
  },
  {
    id: 'q27',
    category: 'ai',
    tag: 'DMA-BUF 零拷贝 / 硬件排雷',
    question: 'DMA-BUF → RGA → RKNN 共享零拷贝落地时踩了什么硬件坑（RGA2 >4G 限制）？FP16 共享输入为何总吞吐略降？',
    focus: '真机实战排雷题：直接区分跑过真实 RK3588 板端与只看过官方 Demo 的候选人，同时考察严谨归因意识。',
    answer:
      '两个关键真机发现：① 8 GB 鲁班猫 4 上 rknn_create_mem 分配的物理页可能超出 4 GB（32 位上限），首次调用 RGA2 imfill 刷灰边直接报 RGA_MMU unsupported memory larger than 4G；解法是首次灰边改由 CPU memset(114) 并用 DMA_BUF_IOCTL_SYNC（START/END WRITE）保证 Cache 一致性，后续 199 帧只由 RGA 同步写内容区（padding_fills=1），耗时压至 1.990 ms / 8.58% CPU；② 对 FP16 共享输入，分段实测表明逐帧 input 从 55.653 ms 归零到 0.000 ms，但本轮 SDK run 从 68.742 ms 升至 128.116 ms，导致总吞吐（6.544 vs 6.761 FPS）未升。面试时应严格区分已证实的分段数据与尚未做受控实验的内部归因（如 Runtime 调度、输入转换位置或频率波动），而 INT8 共享路径已实测稳定提速至 30.261 FPS。',
    ref: 'src/common/dma_buf_sync.hpp & src/preprocess/rga_processor.cpp · prepare_padding()'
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
    id: 'q31',
    category: 'ai',
    tag: 'ONNX 导出 / 图契约',
    question: 'PyTorch 转 ONNX 再转 RKNN 为什么必须锁死静态 Shape？rknn.config 里的 mean/std 融合有什么用？板端为什么要按 Shape 而不是按张量名归组输出？',
    focus: '考察端侧部署链路契约设计意识：编译期内存静态规划、输入归一化卸载与防脆弱解析。',
    answer:
      '① 端侧 NPU（如 RK3588）离线编译时需静态规划每层片上 SRAM 与 DDR 复用地址，不支持动态分辨率，所以 export_yolov8_rknn.py 在转换前先用 validate_onnx() 强检输入为 (1,3,640,640) 与 6/9 分头输出，同时锁死 Toolkit2 1.5.0 与板载 librknnrt.so 1.5.0 匹配并生成 SHA-256 manifest；② rknn.config(mean_values=[[0,0,0]], std_values=[[255,255,255]]) 把像素 /255.0 归一化直接融进模型首层 NPU 量化系数，让板端 C++ 直接送 UINT8 NHWC，免去 CPU 每帧 122 万次浮点除法；③ 不同版本导出器生成的 ONNX/RKNN 输出张量名和排列顺序容易漂移，rknn_detector.cpp 直接按 (width=80/40/20, channels=64/80/1) 自动归组到 3 尺度 boxes/scores/score_sum，稳健兼容 6 输出和 9 输出模型。',
    ref: 'scripts/export_yolov8_rknn.py & src/inference/rknn_detector.cpp'
  },
  {
    id: 'q32',
    category: 'ai',
    tag: '算子融合 / 重参数化',
    question: '讲一下 Conv+BN+Act 算子融合、常量折叠和 RepVGG 结构重参数化的原理，RepVGG 部署 INT8 时有什么隐藏坑？',
    focus: '端侧 AI 部署经典底层原理题：考察数学推导、内存访存瓶颈理解、防止 NPU 回退 CPU 以及重参数化量化离群值意识。',
    answer:
      '端侧 NPU 多数时候卡在中间特征图反复读写 DDR 的“内存访存瓶颈”。① Conv+BN 数学吸收：推理期 BN 参数全是常数，直接乘进卷积 W/b 让 BN 层消失；② Conv+SiLU 硬件融合：卷积结果留在片上 SRAM 做完激活再写 DDR，访存减半；③ 常量折叠：编译期把 Shape/Gather/Cast 等静态常量分支直接算死删掉，最关键的是防止 NPU 遇非卷积节点切分子图回退 CPU；④ RepVGG 重参数化利用卷积线性可加性，把 3×3 + 1×1(四周补0扩3×3) + Identity(中心为1的单位核) 吸收 BN 后直接权重相加合为单个 3×3 卷积，峰值显存减半。隐藏坑：三路权重叠加到中心像素容易产生极大离群值（Outlier）拉粗 INT8 scale 导致 PTQ 掉点，工程上需用 QARepVGG 或混合精度/QAT 解决。',
    ref: 'scripts/export_yolov8_rknn.py & docs/site/#repvggAndToolkit'
  },
  {
    id: 'q33',
    category: 'ai',
    tag: '仿射量化 / 硬件推导',
    question: '为什么工业界 NPU / TensorRT 普遍采用「权重对称 Per-Channel + 激活非对称 Per-Tensor」？请结合你项目实机日志说明。',
    focus: '量化底层原理王牌追问：考察能否从乘累加四项展开推导出硬件开销，而非死背结论。',
    answer:
      '把卷积乘加展开为 S_W·S_X·(q_W·q_X - Z_X·q_W - Z_W·q_X + Z_W·Z_X)：① 激活项 -Z_X·q_W 全是离线编译期已知常数，可直接求和吸收到 INT32 bias 中（板端 0 开销），而激活经 ReLU/SiLU/Sigmoid 后严重偏斜（实测日志 output[1] Sigmoid 概率 zp=-128 贴底，若对称会白白浪费负半轴降级成 INT7；output[0] DFL logits [-8.24,+25.10] 对称化会让步长变粗 51%），所以激活必须用非对称；② 权重项 -Z_W·q_X 中的 q_X 每帧实时变化，若 Z_W≠0 必须在线求和极拖慢硬件，且权重天然零中心对称，故强制 Z_W=0 直接消灭该项；③ 粒度上，权重给每个输出通道独立 S_W,c 只需在 INT32 累加结束后做一次通道级重缩放，既防止跨通道幅值悬殊毁掉小通道信息，又不破坏 NPU 阵列并行度。',
    ref: 'outputs/edgevision-m2-review/review-i8-dma.log & src/inference/yolo_postprocess.cpp'
  },
  {
    id: 'q34',
    category: 'ai',
    tag: 'PTQ 架构 / 校准算法',
    question: '讲一下你项目当前的 PTQ 全链路架构，为什么不直接用 FP16 或一上来做 QAT？MinMax、KL 散度、MMSE 校准有什么区别？',
    focus: '考察端侧 AI 部署的工程 ROI 选型思维、全链路对齐细节与校准算法权衡。',
    answer:
      '① 选型逻辑：板端实测单核 FP16 run_ms=128.12 ms（仅 6.54 FPS），三核全开也不足 20 FPS；INT8 压到 25.88 ms（30.26 FPS，提速近 5×）。我们在量化前通过 9 路分头截断 + Clip[0,1] 避开了 Softmax 与跨量级量化灾区，因此零重训的静态 PTQ 就能让大目标 IoU 达 0.9715–0.9924，完全无需一上来投入标注与 GPU 跑 QAT；② 现行 PTQ 闭环：prepare_calibration() 先做 SHA-256 去重与 114 灰边同构 Letterbox → rknn.build() 默认用 asymmetric_quantized-8 + channel + normal 跑 Observer 采样并离线折叠 Requantize 乘移位与 bias → 板端 want_float=0 原样取 1.2 MB INT8，用整数门槛 + NEON 归约只对 41 候选做反量化；③ 校准算法差异：MinMax（normal）死守全局极值极怕离群点；KL 散度建 2048 桶直方图寻找信息损失最小的截断阈值（需 100+ 样本防直方图稀疏）；MMSE 直接在截断误差与舍入误差间迭代最小化 L2 重建误差，常更贴合框回归头。',
    ref: 'scripts/export_yolov8_rknn.py & src/inference/rknn_detector.cpp'
  },
  {
    id: 'q35',
    category: 'ai',
    tag: '精度排查 / M2 复盘',
    question: '你项目 M2 实测 INT8 漏掉了盆栽框、办公桌框收窄（IoU 0.4739），且 score_sum 放行了 8,012/8,400 格，你怎么按优先级排查与调优？',
    focus: '考察面对真实掉点时是否具备“先数据、再定位、后回退、最后重训”的严谨排障闭环，以及区分实测事实与推断的工程素养。',
    answer:
      '严格按工程 ROI 从高到低推进：① 先治域偏移（最高性价比）：M2 仅用 20 张 COCO 通用图校准，实机日志显示 output[1] 最大覆盖概率仅 0.853，且与 IMX415 室内光照/视角存在明显域偏移——第一步补采 100~200 张真实 IMX415 场景图重校准，对比 normal / kl_divergence / mmse；② 逐层定量定位：跑 rknn.accuracy_analysis() 对比 FP16 与 INT8 每一层的余弦相似度，同时导出各头 score_sum 分布直方图，验证“80 路 ReduceSum 累加是否放大了每通道微小正偏舍入误差”的假设；③ 局部混合精度：若定位到仅 1~3 个敏感层（如首层 Conv 或回归头）余弦相似度断崖下跌，用 hybrid_quantization 将其回退至 FP16，用极小耗时代价换回高精度；④ 只有上述全部穷尽仍不达标时，才启动 QAT 微调。',
    ref: 'docs/BENCHMARK_TEMPLATE.md (§3.1) & docs/M2_DEBUG_LESSONS.md'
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
    question: '讲一次你最核心的硬件缓存一致性排障经历：如何定位并根治三核偶发检测异常（43/120 → 0/120，50/50 零故障）？',
    focus: '王牌排障题：考察面对偶发并发 Bug 时的科学二分隔离、正交实验设计、区分实证与推断以及资源零泄漏验证。',
    answer:
      'M3 Part A 首次三核短跑 10 次有 3 次在预热帧（ID 1/2）报检测结果不一致。我们拒绝靠重试掩盖，做三步定位：① 双探针二分：先用预制同份 RGB 喂 3 核，串/并行均稳定输出 7 框（排除 RKNN 权重共享 Bug）；再在并发 RGA 写后直接比对原始 RGB 哈希，立刻抓到像素哈希异常，锁定在 RGA→RKNN 输入缓冲；② 2×2 正交实验（每组 3 Worker×40 帧=120 帧，保留双 RGA3 并发）：旧 rknn_create_mem（Cacheable GEM）无论整块填还是仅填上下灰边+内存屏障都污染 43/120 和 40/120；一旦换用应用层 /dev/dma_heap/system-uncached-dma32（回退 system-uncached）+ rknn_create_mem_from_fd 导入，两种填充方式异常全部归零（0/120 & 0/120），确证根因在旧可缓存映射的 CPU/RGA 缓存一致性（合理推断为脏缓存行回写覆盖 RGA 写入）；③ 终极复验：析构严格按 rknn_destroy_mem→munmap→close(fd)→rknn_destroy 逆序释放，最终 Release 连续 50/50 独立启动 0 失败、JPG 与单核逐字节一致，A/B 交替中位数反升 +4.1% 至 120.245 FPS，ASan 下 10 轮硬件池启停 FD 恒定 6（F_GETFD + device/inode 核验映射释放）。',
    ref: 'docs/ENV_REPORT.md (§H1) & src/inference/rknn_detector.cpp · ~Impl() / init_dma()'
  },
  {
    id: 'q38',
    category: 'cpp',
    tag: '并发保序 / 锁外释放',
    question: '三核异步推理完成顺序会乱，ReorderBuffer 怎么做到既严格按 frame_id 保序又不会因丢帧死等？为什么 take() 要先解锁再移动赋值？',
    focus: '考察并发数据结构设计、滑动窗口容错边界以及 C++ 锁粒度与 RAII 析构重入防呆。',
    answer:
      '① 乱序暂存与连续吐出：ReorderBuffer 内部用 std::map<uint64_t, InferenceResult> pending_ 按 frame_id 有序暂存乱序到达的结果，push() 后调用 advance()：只要 pending_.begin()->first == next_，就不断移入 ready_ 队列并递增 next_；② 滑动窗口防死等：若上游丢帧导致某个 next_ 永远不来，一旦最新到达帧 newest - next_ >= window_（或 close() 关流），advance() 自动把 next_ 推进到合法起点并累加 skipped_，避免整条流水线永久卡死（M3 500 帧实测 skipped=0）；③ 锁外移交：InferenceResult 持有 shared_ptr<const FrameBuffer> 延续上游 DMA 缓冲租约，take() 把 ready_.front() 挪到局部变量后先 lock.unlock() 再执行 out = std::move(result)，防止覆盖调用方旧 out 时在持锁状态下触发 ~FrameBuffer() 里的 release_cb()（如 V4L2 QBUF），避免锁重入或拖长临界区。',
    ref: 'src/inference/reorder_buffer.hpp & src/inference/reorder_buffer.cpp'
  },
  {
    id: 'q39',
    category: 'ai',
    tag: 'NC1HWC2 / pass_through',
    question: '解释 NCHW、NHWC 和瑞芯微 NC1HWC2 三种内存排布的本质区别；rknn_set_io_mem 的 pass_through=0 和 1 有什么区别，你们为何填 0？',
    focus: '端侧 NPU 底层高频题：考察对硬件矩阵乘加访存排布与零拷贝透传边界的理解。',
    answer:
      '① 排布区别：NCHW 同通道空间像素连续（适合 CPU 按通道 NEON 归约，故本项目 9 路输出用 NCHW）；NHWC 同像素 RGB 紧邻（天然契合 RGA3 输出，故本项目输入交 NHWC）；NC1HWC2 是 NPU 原生硬件分块排布，把通道 C 按 MAC 阵列宽度（RK3588 INT8 为 C2=16、FP16 为 8）切成 C1 块，每像素一次 DMA 突发即可读满 16 通道喂饱并行乘加器（类似 TensorRT 的 NC/32HW32）；② pass_through 开关：设 0（本项目选择）表示应用交付标准 UINT8 NHWC，由 Runtime/硬件自动完成 /255 量化（pixel-128）与内部重排，既无缝衔接 RGA3 又保持 input_ms=0.000 ms；设 1 则跳过所有转换，要求应用自行提供对齐好的原生 INT8 NC1HWC2，仅适合多模型级联（上一模型原生输出直喂下一模型）。',
    ref: 'src/inference/rknn_detector.cpp · set_io_mem() & docs/site/#npuPassThroughAndTrt'
  },
  {
    id: 'q40',
    category: 'ai',
    tag: '零拷贝演进 / TRT 迁移',
    question: '你们项目的 RKNN 零拷贝 I/O 经历了哪三代演进？外部导入 DMA-BUF 析构顺序有何讲究？这套经验如何迁移到 NVIDIA TensorRT？',
    focus: '考察架构演进深度、内核资源生命周期掌控力，以及跨平台举一反三能力。',
    answer:
      '① 三代演进：第 1 代 rknn_inputs_set() 每帧拷贝（INT8 跌至 26.09 FPS、FP16 输入耗时 55.65 ms）；第 2 代 M2 用 rknn_create_mem + rknn_set_io_mem 令 input=0 ms（30.26 FPS），但暴露 RGA2 >4G 地址限制与 M3 三核 Cacheable GEM 脏行污染（43/120）；第 3 代 M3 H1 改由应用层从 /dev/dma_heap/system-uncached-dma32 分配（回退 system-uncached）并调 rknn_create_mem_from_fd 导入，实现 0/120 污染、50/50 零故障且三核中位数升至 120.245 FPS；② 逆序析构铁律：rknn_destroy_mem（先解 NPU IOMMU 引用）→ munmap → close(dma_fd) → rknn_destroy，ASan 10 轮启停 FD 恒定 6；③ 迁移到 TensorRT：DMA-BUF + rknn_create_mem_from_fd + set_io_mem 对应 Jetson 的 NvBufSurface/EGLImage 映射 CUDA Device Ptr + IExecutionContext::setTensorAddress()，RGA IM_SYNC 对应 CUDA Event 跨流同步，底层本质都是“前处理硬件直写共享物理内存 + 闭环内存/缓存/同步三层次”。',
    ref: 'src/common/dma_heap.hpp & src/inference/rknn_detector.cpp · ~Impl()'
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
      '① 先 reset 再 destroy：板端为 librockchip-mpp1 1.5.0-1，Part C 独立评审指出 H.264 DPB 清理若直接进 mpp_destroy，可能在销毁阶段向已停止的解码线程发通知；修订后对已初始化上下文先调 api->reset(context)，让 DPB 在解码线程仍可用时安全刷新，再调 mpp_destroy；② FrameLease 双重保活：FrameLease 同时持有解码器实例和外部 DRM 缓冲组共享指针，保证末帧退出或覆盖时缓冲组与解码上下文均仍有效；③ 局限与未做：最终 4 号机 Release SIGINT 0.268s、ASan SIGTERM 5.282s、31.5m 长测 SIGTERM 0.468s 均零报错退出且无 /proc 残留，但缺少修订前带该 DPB 崩溃栈的对照组，复述时需如实区分“代码时序与评审依据”和“实测退出表现”。',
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
    id: 'q50',
    category: 'debug',
    tag: '板内延迟口径 & 分段剖析',
    question: '4 号机长测的 113.5 / 182.5 ms 延迟到底包含哪些阶段？如何客观界定未测量段与下一轮瓶颈？',
    focus: '考察大厂极其看重的“口径严谨度”：不夸大延迟范围、按分段直方图精准定位下一轮优化目标。',
    answer:
      '① 口径边界：113.5 ms (P50) / 182.5 ms (P99) 是鲁班猫 4 板内单调时钟从 av_read_frame 返回访问单元到输出 av_write_frame 成功的端到端耗时（28,313 帧、0.5 ms 分桶；第 2 分钟 vs 末分钟窗口均值 82.33→90.50 ms 无积压），因跨板 SEI 采集时间戳未启用，它不含 1N 采集编流与 Windows 播放渲染；② 分段剖析：全链 10 段直方图显示，硬件解码 66.5 / 129.0 ms（含收包等帧）和硬编输出 10.5 / 64.0 ms（IDR 帧尾部）远大于 RGA/NPU/OSD（分别仅 ~2/26/0.5 ms），直接指导了 M5 用 perf 与异构绑核重点治理码流与尾部延迟。',
    ref: 'src/pipeline/stream_metrics.hpp & docs/M3_DEBUG_LESSONS.md (§5.6)'
  },
  {
    id: 'q51',
    category: 'cpp',
    tag: 'ReorderBuffer 延迟上界与实测',
    question: '三核乱序重排可能引入的最大延迟是多少？你们在板端有没有实际验证过？',
    focus: '考察并发系统尾延迟定量分析能力，以及严谨区分“端到端实测包含重排”与“纯重排独立打点缺口”的工程诚实度。',
    answer:
      '① 三层封顶上界：常态下三核并行 NPU 耗时 P50 26.0 / P99 31.5 / max 51.2 ms，核间快慢差引起的纯重排等待通常仅数毫秒、极端约 25–50 ms；最坏窗口滞留受 window_ 限制（Part C 为 NpuPool(4,4) window_=4，M4 演进收紧至 capacity=4, window_=3），15 FPS 下最多攒 3~4 帧（~200–267 ms）即触发 newest - next_ >= window_ 跳号；编码前另有 max_lag_ms = 450.0 硬上限，超时直接 stale_drops 丢弃防雪崩；② 实际验证与边界：31.5 分钟长测 28,313 帧 reorder_skips_total=0，含重排在内的板内总延迟 P50 113.5 / P99 182.5 / max 247.025 ms，1,884 个逐秒窗口 reorder_queue 均值仅 0.031（仅第 3 秒启动建连峰值 7、第 4 秒清零）；另加 120.245 FPS 50/50 零跳过与 TSan 7/7 600 帧并发单测。同时如实界定边界：现有 10 段直方图未对 push()→pop() 纯重排等待单独打点，也未在板端人为对单核注入 +100 ms 延迟测试。',
    ref: 'src/inference/reorder_buffer.cpp & src/pipeline/stream_main.cpp'
  },
  {
    id: 'q52',
    category: 'v4l2',
    tag: 'Linux IPC 选型与项目映射',
    question: 'Linux 教材里的管道、消息队列、信号量、共享内存，你们核心视频链路为什么几乎没直接调 pipe/mq_open/shm_open/sem_t，反而选了“单进程多线程 + DMA-BUF mmap + 独立 MediaMTX”？',
    focus: '考察能否把 Linux 系统编程八股文（进程/线程/IPC）真正结合 1080p 零拷贝与故障隔离诉求讲清选型理由。',
    answer:
      '① 进程边界按“隔离 vs 搬运”划线：1N 与 4 号机拆出 MediaMTX 独立进程负责 RTSP 协议栈与多客户端慢读隔离，重启分析不掉监听；而分析链自身（解码→预处理→3核NPU→OSD→编码）全合入单进程多线程（ev_ipc 与 edge_vision），天然共享虚拟地址与 dma_fd，避开跨进程 shm_open + SCM_RIGHTS 传 fd 与状态探活开销；② 为什么不用 pipe / mq_open：两者都要经过内核缓冲区多次数据拷贝且不适合 4.18 MB NV12 帧，本机跨进程分发改用 TCP 回环 Socket（仅验证脚本 m0_camera_preview.py 用过 pipe），同进程改用 zero-copy 的 BoundedQueue 与 ReorderBuffer 传轻量句柄；③ 为什么说是“变体共享内存”：驱动导出的 dma_fd 通过 mmap(..., MAP_SHARED, fd, 0) + DMA_BUF_IOCTL_SYNC 与 V4L2/MPP/RGA/NPU 共享同一块物理内存页，比普通 shm_open 更贴近嵌入式零拷贝本质。',
    ref: 'src/pipeline/stream_main.cpp & src/capture/v4l2_camera.cpp & src/common/bounded_queue.hpp'
  },
  {
    id: 'q53',
    category: 'v4l2',
    tag: 'SIGPIPE / std::mutex / sem_t',
    question: 'ev_ipc 和 edge_vision 启动时为什么要调 signal(SIGPIPE, SIG_IGN)？另外代码里的 std::mutex、atomic 与 POSIX pthread_mutex_t、sem_t 有什么联系和取舍？',
    focus: '考察 Linux 信号实战盲区（SIGPIPE 杀进程）以及 C++17 并发库在 Linux NPTL 下的底层本质。',
    answer:
      '① SIGPIPE 保命机制：当通过 RTSP/TCP 推流时若对端 MediaMTX 或客户端意外断开，继续往该 socket 写数据时内核默认发送 SIGPIPE 直接终止整个进程；启动时配合 pthread_sigmask(SIGINT/SIGTERM) + sigtimedwait 的同时设置 signal(SIGPIPE, SIG_IGN)，就能让 write 返回 -1 (EPIPE)，交由推流逻辑报错重连而非进程猝死；② std::mutex 与 POSIX 互斥锁：在 Linux GCC (libstdc++) 下，std::mutex 与 std::condition_variable 底层直接封装 pthread_mutex_t（futex）和 pthread_cond_t，且与 std::thread (NPTL pthread) 无缝配合 pthread_sigmask；③ 为什么用 atomic + cond_var 替代 sem_t：如 gateway_inference.hpp 用 atomic<size_t> *in_flight_ < 4 配合 Lease RAII 析构 --*slots 实现无阻塞槽位准入（计数信号量思想），队列用 mutex_ + not_full_/not_empty_ 条件变量取代 sem_init/sem_wait，因为 stop() 时条件变量配合谓词 notify_all() 可干净安全地唤醒全部等待线程不卡死。',
    ref: 'src/ipc/ipc_main.cpp & src/pipeline/stream_main.cpp & src/pipeline/gateway_inference.hpp'
  },
  {
    id: 'q54',
    category: 'ai',
    tag: '缓存一致性深挖 & 预热失败',
    question: '追问到底：H1 为什么“缩小灰边条带 + 加内存屏障”在旧 rknn_create_mem 上还是错 40/120，而换成 system-uncached-dma32 + rknn_create_mem_from_fd 就能彻底实现缓存一致？',
    focus: '考察底层硬件缓存一致性本质：区分“内存指令屏障”与“D-Cache 刷脏”，以及 uncached DMA heap 如何从页表根除撕裂。',
    answer:
      '① 预热失败的本质与危害：infer_demo 在正式计时前会连跑 15 帧同一静态图做预热并要求每帧框完全一致；10 次独立启动有 3 次在帧 ID 1/2 报错（3 核首帧算成 3 个互不相同的损坏 RGB 哈希）。真实 RTSP 流没有参考图比对，35.8% 的污染率会静默变成漏检、误报和框抖动；② 为什么加屏障还错 40/120：atomic_thread_fence(seq_cst) 只保证 CPU 访存指令顺序，不会把 L1/L2 D-Cache 里的 64B 脏缓存行推回 DDR 或作废；只要页还是 Cacheable GEM，CPU 写灰边或初始化残留的脏行就可能延后驱逐覆盖 RGA3 DMA 直写 DDR 的图像；③ 为什么 uncached-dma32 根治：通过 /dev/dma_heap/system-uncached-dma32 分配并以 mmap(MAP_SHARED) 映射后，CPU 页表走非缓存/写合并属性，完全旁路 L1/L2 D-Cache、不产生任何 Dirty 行；再配合 DMA_BUF_SYNC_START/END + fence 收口后交给 RGA3 IM_SYNC 和 rknn_create_mem_from_fd，CPU/RGA3/NPU 看到同一份物理 DDR，实现 0/120 污染与 50/50 零故障（同时严谨标注：旧脏行精确驱逐时序无硬件跟踪，属实验确证基础上的合理机制推断）。',
    ref: 'src/inference/rknn_detector.cpp · init_dma() & src/preprocess/rga_processor.cpp · prepare_padding()'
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
    tag: 'M4 跨板 TSan (B2) & WakePipe',
    question: '为什么 M4 Part A 首轮 1N TSan 能过 wait_until，4 号机却报 double lock of a mutex？WakePipe + poll() 是怎么根治的？',
    focus: '考察并发同步与运行时排障：条件变量 wait_until 误报归因、WakePipe + poll() 替代方案及双板全绿签字口径。',
    answer:
      '① B2 定位：4 号机 TSan 在 test_gateway 与 MqttReporter 报 double lock of a mutex，但两板 Release/ASan 全通过；两条栈均落在 condition_variable::wait_until 返回后，归因到旧版 libtsan.so.0 对定时条件变量解锁拦截漏记；② 修复方案：MqttReporter 丢弃锁内 timed wait，改用自关闭非阻塞 RAII WakePipe + 锁外按单调时钟期限 ::poll()（停机与入队瞬时唤醒，且不打断重连退避），客户端 socket 等待也配唤醒管道，test_gateway 改原子定时轮询；③ 双板全量 TSan 实现 10/10 全绿，六轮 MQTT 单测 FD 严格 5→5。',
    ref: 'src/output/mqtt_reporter.cpp & src/output/osd_drawer.cpp & docs/M4_DEBUG_LESSONS.md (§3.2–§3.4)'
  },
  {
    id: 'q59',
    category: 'v4l2',
    tag: 'M4 异步 MQTT 3.1.1 & 故障注入隔离',
    question: '为什么选择纯 POSIX TCP MQTT 3.1.1 + DropOldest(256) 而不直接调 libmosquitto 或同步发？如何实证断一路源 / 断 Broker 的故障隔离？',
    focus: '考察 DoD 5/6：热路径解耦、冷却去重周期，以及按故障窗口对比健康通道的数据审计方法。',
    answer:
      '① 架构解耦：消费线程仅在极短锁内拷贝事件到 DropOldest(256) 队列（宁丢最旧告警不阻塞视频流），后台线程做 JSON 转义、按 (ch, track_id) 去重与 5,000 ms track_active 冷却、0.5s→5s 退避重连，零外部 C 库强依赖且回环 Mock 可测（同时如实说明 M4 仅实现 clean session / QoS 0，未测 QoS 1/TLS）；② 双故障隔离实测：实流单停 sim2 12.024 s（ch2 14 个零窗），ch0/1/3 仍保持 14.941/15.012/15.012 FPS 且停后 ch2 自动找回 IDR 恢复（首恢复窗 15 入/7 发布）；单停 mosquitto 18.229 s（18 窗），四路视频稳跑 14.963–15.019 FPS，mqtt_connected 1→0→1、drops=0、重启后原订阅续收 134 条。',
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
      '① PMU 实测排行：使用 perf record / report --stdio 离线分离采集，在 4 路 5 Mbps 带载采集 1,820 个硬件 cycles 样本（0 lost）：Self cycles 第一名是 ev-output 线程在 MppEncoder::encode 取包后扫描 Annex-B 起始码的 ev::h264_nal_types（35.37%），远超 ev::YoloPostProcess::run（7.99%）、decode_distance（2.43%）及内核 __pi___inval_dcache_area（2.06%）；② 工程启示：硬件编解码只是把像素压缩搬给 VPU，但每路硬编输出包后软件层若仍做逐字节起始码扫描解析，四路聚合起来反而成了 CPU 头号热点（同时也严格说明，librknnrt.so 部分栈只解析到地址且本轮尚未对“优化扫描后”做对比测速）。',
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
    tag: 'M5 RSS 平台 · 温控 [?] · 局限与未做',
    question: '如何用 12 小时 RSS 与双板温控数据严谨证明“无泄漏、4 号机无热降频”，同时把 1N 高温区间微降频、内核 commit 等保留为诚实 [?] 边界？',
    focus: '考察资深工程师的证据分寸感：区分平缓平台期 vs 微小 OLS 斜率、区分未见降频日志 vs 缺失亚秒级限频探针。',
    answer:
      '① 零泄漏证据链（三方互证）：4 号机 edge_vision 第 5–12 小时每小时 RSS 中位数严格锁死在 126,948 KiB（s=60 起仅预热爬坡 +1.6 MB，FD 恒 179）；1N ev_ipc 第 2–12 小时中位数严格锁死在 29,228 KiB（FD 恒 22）；mosquitto(5,964K/8) 与 mqtt-json(1,804K/6) 零变化；叠加 Part A 双板 11/11 ASan/LSan + Full TSan 与实流 ASan（4 20s / 1N 72.7s）零报错，可明确结论主应用无持续内存/句柄泄漏；② 温控与 [?] 边界：4 号机整夜 43,200 样本 SoC 仅 37.92–41.62°C（0 次触及 75°C trip，NPU 恒 1 GHz）；而 1N 43,500 样本中位数 74.44°C、18,195 样本 ≥75°C（最高 76.88°C），热区仍采到 CPU 1.8 GHz 且内核无降频日志，但因未逐秒采冷却设备态与频率上限，诚实将“1N 短时亚秒级微降频”与“板端未含 source 树的精确内核 commit”、“M2 100+ 实拍校准混合量化”均保留为开放边界。',
    ref: 'docs/BENCHMARK_TEMPLATE.md (§5.2–§5.3) & docs/M5_DEBUG_LESSONS.md (§5.4, §6.2)'
  },
  {
    id: 'q69',
    category: 'ai',
    tag: 'M6 INT8 整体掉点 vs 口径对齐',
    question: 'M6 冻结 COCO val2017 500 张实测中，INT8 相比板端 FP16 到底掉了多少精度？你是怎么确保跨端评测口径严格一致的？',
    focus: '考察零泄漏评测集冻结、RGA RGB 几何一致（1px 偏移置 0）与单类 top-1 / conf=0.001 / NMS=0.7 口径对齐。',
    answer:
      '① 精确数值：以种子 20261207 从 COCO val2017 抽取 500 图，按 COCO ID 与 SHA-256 断言与校准集交集为 0；统一 letterbox、每格单类 top-1、conf=0.001、NMS=0.7、max_det=300 后，PC ONNX FP32 mAP@0.5:0.95 为 38.4168%，鲁班猫 4 FP16 为 38.0608%（−0.3561 pp），INT8（20 图 normal）为 37.4982%，即 INT8 相比板端 FP16 掉点 0.5625 个百分点（AP50 为 51.6117% vs 52.5052%）；② 口径对齐与排坑：RGA3 在 640×637 图拒绝 1px 居中偏移后，板端与 PC 统一将 1px 前导偏移置 0 留灰在右侧/底部，500/500 几何逐项一致，单图 209142 跨端同目标 IoU 高达 0.999772，另调 cv::setNumThreads(0) 消除了 OpenCV TBB 线程 arena 泄漏。',
    ref: 'docs/QUANTIZATION_NOTES.md (§2, §5 #1) & src/preprocess/letterbox.hpp & src/inference/eval_main.cpp'
  },
  {
    id: 'q70',
    category: 'ai',
    tag: 'M6 长尾逐类暴跌 vs 均值掩盖',
    question: '为什么“总体 mAP 只掉 0.56 个百分点”不能说明量化没有风险？单类与尺度分布实际发生了什么变化？',
    focus: '考察区分全局均值 AP 与长尾类别退化、小目标退化（FP32→FP16）以及阈值临界漏检的能力。',
    answer:
      '整体均值会严重掩盖单一类别与特定尺度的分布畸变：① 相对 FP16，INT8 下 APl 从 55.496% 跌至 54.216%（−1.281 pp），而逐类最大跌幅出现 parking meter −11.650 pp（55.446% → 43.795%）、oven −5.093 pp、bed −4.989 pp、toilet −4.237 pp、suitcase −4.097 pp（bear 则因临界框波动反升 +4.630 pp）；② 尺度错位分解：小目标 APs 的主要跌幅其实发生在 FP32 → FP16（23.512% → 21.748%，−1.763 pp），而不是 INT8；③ 在实拍帧 m2_sample.nv12 上，INT8 仍漏检低置信度盆栽（FP16 0.258），办公桌框与 FP16 的 IoU 仅 0.473892（右边界缩至 ~727 vs 1,449）。',
    ref: 'docs/QUANTIZATION_NOTES.md (§2, §5 #2) & outputs/edgevision-m6-part-a/board4-i8-per-class.csv'
  },
  {
    id: 'q71',
    category: 'ai',
    tag: 'M6 Per-Channel vs Per-Layer',
    question: '同样用 normal 和 100 张校准图，为什么逐通道（channel）量化比逐层（layer）量化高出 +1.015 个百分点，而延迟几乎不变？',
    focus: '考察卷积核通道幅值长尾分布原理、共享 scale 动态范围挤压与 RK3588 NPU 硬件支持。',
    answer:
      '① 数据对比：Part B 控制算法为 normal、校准 100 图仅变粒度时，channel_normal_100 mAP 达 37.466313%，而 layer_normal_100 仅为 36.451788%，差距高达 +1.014524 pp；同时 CORE_0 P50 延迟几乎一致（28.835 ms vs 29.625 ms，三核均为 ~119–120 FPS）；② 物理原理：卷积层不同输出通道卷积核权重幅值常差数倍甚至十倍，逐层量化全张量共享一个 scale，少数大权重通道会把阈值撑宽，迫使幅值较小通道大量有效码值坍缩为零；逐通道为每个输出卷积核独立拟合尺度，几乎不增加硬件 MAC 延迟即可挽回整 1 个百分点的精度。',
    ref: 'docs/QUANTIZATION_NOTES.md (§1, §2, §5 #3) & docs/BENCHMARK_TEMPLATE.md (§6.2)'
  },
  {
    id: 'q72',
    category: 'ai',
    tag: 'M6 校准规模方差与 KL/MMSE 对比',
    question: 'PTQ 校准图是不是越多越好？KL 散度和 MMSE 算法为什么在 YOLOv8n 上反而输给了简单快速的 MinMax（normal）？',
    focus: '考察样本方差收敛曲线、检测任务分布长尾特征以及避免“迷信复杂算法”的实证意识。',
    answer:
      '① 校准规模看“收敛而非盲大”：随机抽自剩余 4,500 图的嵌套集合上，channel_normal 随 20 → 100 → 300 张从 37.1567% → 37.4663% → 37.4877% 单调收敛（与旧 20 图 m2_i8 基线 37.4982% 仅差 0.0105 pp），证明 20 张校准存在约 ~0.34 pp 的抽样方差，100–300 张即可稳态收敛；② 算法实测：同 100 张下 kl_divergence（37.0180%）与 mmse（37.0180%）均比 normal（37.4663%）低 ~0.45 pp（且构图耗时更久：300 图 kl 需 77.2 s vs normal 49.3 s）；因为 KL/MMSE 的局部直方图剪裁在检测头/激活分布非单峰或大动态峰值时反而切丢关键尾部信息，且张量重建误差小不等于 COCO 检测 AP 高，最终选型必须以冻结评估集实测 AP 为准。',
    ref: 'docs/QUANTIZATION_NOTES.md (§1, §2, §5 #4) & outputs/edgevision-m6-part-b/summary-all-configs.csv'
  },
  {
    id: 'q73',
    category: 'ai',
    tag: 'M6 混合精度选层坑点',
    question: 'accuracy_analysis 指出 Top-10 敏感层都在检测头，为什么把这些敏感层或整个检测头输出升回 FP16 后，mAP 不升反降？',
    focus: '考察局部分析与端到端目标差距、上游误差累积（entire_cosine）以及算子融合重命名坑点。',
    answer:
      '① 实测结果：Top-10 最敏感张量全集中在检测头 model.22/cv3.* 分类卷积与 ReduceSum/Sigmoid/Clip（首层 /model.22/cv3.2/cv3.2.2/Conv_output_0 单层余弦 0.98695）；但实测 5 档混合精度（top2 37.418%、top5 37.419%、top10 37.295%、head_cls3 37.419%、head_outputs 37.422%）全部低于纯 INT8 channel_normal_100（37.466%）；② 三点深因：一、末端 FP16 仍吃前端 INT8 量化传播后的污染激活（cv3.1.1 处累积余弦已降到 0.978385）；二、余弦相似度评估静态像素重建，与依赖类别/框分布排序的 COCO mAP 并非单调映射；三、插入混合边界会在模型中间切出额外 exDataConvert 类型转换算子，破坏原有融合并拉高时延。',
    ref: 'docs/QUANTIZATION_NOTES.md (§3, §5 #5) & docs/reviews/M6_PART_B_REVIEW.md'
  },
  {
    id: 'q74',
    category: 'ai',
    tag: 'M6 帕累托选型与诚实工程边界',
    question: 'M6 原设定了“把 INT8 掉点回收 ≥50%”的目标，但实验全部未达到，你最终选了哪个模型？如何在简历和面试中体面解释“未达目标”？',
    focus: '考察工程师的工程 ROI 判断、1.3× 延迟约束与“拒绝无效调参、以实测决定回退或保留基线”的成熟度。',
    answer:
      '最终决定保留 **M2 INT8**（或方差更稳的 channel_normal_300）：以 M2 INT8 P50 28.984 ms × 1.3 = 37.6792 ms 为预算红线，top10 P50（37.975 ms）直接超预算，而预算内最高的新候选 channel_normal_300（37.4877%，28.890 ms）较 M2 INT8（37.4982%）仍差 −0.0105 pp，回收率 −1.86%（保留基线回收率 0%）。面试高分表达：坦承纯 PTQ/仅放开末端混合在“1.3× 延迟约束内”已逼近天花板——M2 INT8 用仅 0.56 pp 精度代价换来了单核 **9.20×** 加速（266.8→28.98 ms）、三核 **4.88×** 吞吐（24.4→119.1 FPS）和 **−52.9%** 体积；若业务确实卡那 0.56 pp 或特定类别暴跌，理性边界是从 QAT（量化感知训练）或更换更大骨干入手，而非盲堆混合精度破坏吞吐。',
    ref: 'docs/QUANTIZATION_NOTES.md (§2, §5 #6) & outputs/edgevision-m6-part-b/recommendation.json'
  },
  {
    id: 'q75',
    category: 'ai',
    tag: 'M6 PERF_DETAIL 算术强度归因',
    question: '如何利用 RKNN_QUERY_PERF_DETAIL 逐层表结合算术强度（ops/B），判断同一个模型的不同层究竟卡在访存还是算力？',
    focus: '考察 Roofline 算术强度思维、编译器 ConvExSwish 算子融合对比与测量隔离方法。',
    answer:
      '① 编译器融合直接决定图形状：关闭采集测绝对速度，打开 RKNN_FLAG_COLLECT_PERF_MASK 看占比。FP16 未能融合 Conv 与 SiLU，切出 158 行 NPU 算子，70.73% 耗时被 SDK 归为偏访存（最慢单行 exSwish:/model.0/act/Sigmoid_2swish 1,594 µs），迫使高分辨激活在 NPU/DDR 间反复写回；而 INT8 融合成 ConvExSwish 仅剩 98 行（50,523 → 17,166 µs），48.75% 偏向计算；② 同模内部层次分化：在 m2_i8 中，首层大特征图 Conv:/model.0（占比 11.72%，2,012 µs）算术强度仅 ~30.85 ops/B 显著偏访存，而检测头深层 Conv:/model.22/cv3.0/cv3.0.1（3.40%）通道多空间小，高达 ~681.61 ops/B 典型偏计算——绝不能用单一“模型偏算力/访存”概括所有层。',
    ref: 'docs/QUANTIZATION_NOTES.md (§4, §5 #7) & docs/BENCHMARK_TEMPLATE.md (§6.3)'
  },
  {
    id: 'q76',
    category: 'debug',
    tag: 'M6 DMC vs NPU 双时钟交叉扫频',
    question: '在 RK3588S 上怎么通过硬件调频实验，实证区分“模型卡在 DDR 带宽（访存墙）”还是“卡在 NPU MAC 算力（计算墙）”？三核并发下结论有变化吗？',
    focus: '考察跨时钟正交隔离方法（DMC 528–1848 vs NPU 300–1000 MHz）、单核与多核并发下的带宽竞争效应。',
    answer:
      '① 单核正交双扫频法（鲁班猫 4 sysfs 锁频并在 trap 自动恢复）：固定 NPU 1000 MHz 扫 DMC（528→1560→1848 MHz），m2_fp16 的 run_ms 暴降 −54.36%（246.39 → 112.44 ms），幅度高于固定 DMC 1848 MHz 扫 NPU（300→1000 MHz 降 −40.18%），坐实 FP16 显性受 DDR 带宽掣肘；而 m2_i8 与 hybrid_head_outputs 在 NPU 扫频时降幅达 −60.51% / −61.61%，远大于 DMC 扫频的 −21.86% / −26.83%，证实单核 INT8 显著偏 NPU 算力受限；② 三核并发重新暴露 DDR 争用：虽然单核 INT8 偏算力，但在 POOL3 三核同时拉取权重和激活竞争统一 DDR 时，将 DMC 从 528 拉升至 1848 MHz 仍把 m2_i8 三核吞吐拉高 +59.95%（75.00 → 119.96 FPS，FP16 更是 +149.68%），证明高并发多核系统必须把 DMC DDR 高频锁作为关键工程底座。',
    ref: 'docs/QUANTIZATION_NOTES.md (§4, §5 #8) & outputs/edgevision-m6-part-c/4/sensitivity.csv'
  },
  {
    id: 'q77',
    category: 'ai',
    tag: 'M6 hybrid output_ms 暴涨与 want_float A/B',
    question: '为什么混合精度把 3 个框输出张量升为 FP16 后 output_ms 从 ~2.9 ms 暴涨到 ~10 ms？使用 want_float=0 原生输出能省回多少且需要注意什么？',
    focus: '考察张量字节数扩张（1.22MB→4.87MB）、Runtime 默认 FP32 扩宽路径与服务级吞吐复测原则。',
    answer:
      '① 根因：3 个尺度共有 80²+40²+20² = 8,400 个网格×145 元素 = 1,218,000 个值。纯 INT8 读出仅 1.22 MB 且直接走整数阈值路径（output_ms ~2.9 ms）；混合模型仅把 3 组框分布（537,600 元素）升为 FP16，但 librknnrt 在默认 want_float=1 下只要见到浮点输出就强行整张量在 CPU 侧扩宽转为 FP32 吐出，使混合模型默认输出膨胀至 2,830,800 B（FP16 全图扩至 4,872,000 B），于是混合模型的 output_ms 跳涨到 9.973–10.786 ms，三核跌至 90–92 FPS；② want_float=0 A/B 实测：改由应用 YoloPostProcess::fp16_to_float() 按需只解码过阈值的候选框后，同频对照下混合模型 output_ms 从 10.786→5.467 ms（净省 5.319 ms / −49.3%），m2_fp16 从 12.941→8.167 ms（−36.9%），检测框 IoU 全 1.000000；但同时留意该次 FP16 raw 跑分中 run_ms 出现 +8.758 ms 波动导致总 FPS 略低，因此输出节省不能机械等价为线上吞吐提升，切换时须整条服务重跑压测确认。',
    ref: 'docs/QUANTIZATION_NOTES.md (§4, §5 #9) & outputs/edgevision-m6-part-c/4/want-float-ab.json'
  },
  {
    id: 'q78',
    category: 'debug',
    tag: 'M6 DMA-BUF 零拷贝口径 vs InputOperator 54,898 µs',
    question: '明明已经用 DMA-BUF 绑定输入且应用打印 input_ms = 0.000 ms，为什么 PERF_DETAIL 里 FP16 的 InputOperator 还是报出 54,898 µs？这解释了 M2 的什么历史疑惑？',
    focus: '考察穿透 SDK 日志辨别“API 调用计时 vs Runtime 内部图阶段执行”并闭环历史实验矛盾的能力。',
    answer:
      '① 概念辨析：rknn_create_mem_from_fd + rknn_set_io_mem 绑定的是外部分配的输入缓冲句柄，使应用侧 rknn_inputs_set() 的拷贝壁垒消失（因此应用计时 input_ms = 0.000 ms）；但进入 rknn_run() 后，尤其是 FP16 模型需要由 Runtime 内部 CPU/硬件做输入格式与 layout（如 NC1HWC2）重排时，RKNN_QUERY_PERF_DETAIL 把这部分耗时归在 InputOperator 名下（m2_fp16.txt 高达 54,898 µs）；② 闭环 M2 历史悬案：这也一次性彻底解释了为什么 M2 实测“FP16 共享 DMA-BUF run=128 ms”与“传统复制 inputs_set input=55.6 ms + run=68.7 ms = 124.3 ms”总耗时如此接近——省掉的不是布局转换本身，只是把它从 rknn_inputs_set 挪进了 rknn_run 内部的 InputOperator，而绝对性能基线须以关闭 PERF_DETAIL 采集的跑分为准。',
    ref: 'docs/QUANTIZATION_NOTES.md (§4, §5 #10) & outputs/edgevision-m6-part-c/4/perf_detail/m2_fp16.txt'
  },
  // M7 (q79–q86)
  {
    id: 'q79',
    category: 'ai',
    tag: 'M7 标量零拷贝反转慢',
    question: '为什么零拷贝去掉了 rknn_outputs_get，标量解析反而让单核 INT8 从 24.77 ms 退化到 37.19 ms？',
    focus: '考察 NC1HWC2 非紧凑布局、INT8 ReduceSum 预筛失效叠加跨步离散读与 NEON 连续块归约。',
    answer:
      'outputs_get 花 3.131 ms 把数据整理成紧凑 NCHW，但随后只需 2.213 ms 遍历。零拷贝在 INT8 下因为 score_sum 预筛误放行了 8036/8400（95.7%）个格子，标量代码对非缓存友好的 NC1HWC2 做 80 通道跨步离散读，导致 post_p50 飙升到 16.717 ms。改用 NEON vld1q_s8 按 c2=16 连续块读取并用 vmaxvq_s8 过滤后，post_p50 降到 1.415 ms，整帧达到 45.467 FPS。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§2, §6 #1) & src/kernels/neon_postprocess.cpp'
  },
  {
    id: 'q80',
    category: 'ai',
    tag: 'M7 FP16 vs INT8 预筛差异',
    question: '为什么同一个 YOLOv8n 模型在 FP16 下几乎没有遇到 score_sum 预筛失效？',
    focus: '考察量化零点/舍入误差在多通道求和下的累积效应。',
    answer:
      '实测 table_a_det.log 显示，同一张图在 INT8 下 after_sum=8036，而在 FP16 下仅 after_sum=51（0.61%），最终 after_conf 分别是 40 和 42。FP16 动态范围大，没有 INT8 80 通道量化零点累积溢出的问题。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§6 #2) & docs/site/M7_M10_SITE_DATA.json'
  },
  {
    id: 'q81',
    category: 'cpp',
    tag: 'M7 3 核池零拷贝收益',
    question: '3 核 NPU 池下零拷贝 + NEON 带来了多少真实吞吐与 CPU 收益？',
    focus: '考察单核 vs 多核并发收益拆解与 CPU 余量释放。',
    answer:
      '在 table_a_pool.log（INT8 workers=3）中，吞吐从 132.506 FPS 提升到 152.482 FPS（+15.1%），frame_p99 从 27.208 ms 降到 24.349 ms，更重要的是整机 CPU 占用从 99.954% 降到 66.939%（节省 33 个百分点），把 CPU 算力留给解码和后处理。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§6 #3) & docs/BENCHMARK_M7_M10.md (§1)'
  },
  {
    id: 'q82',
    category: 'v4l2',
    tag: 'M7 1080P 全链路回放',
    question: '在 1080P H.264 硬解 + RGA3 + NPU 全链路回放下，M7 实测指标是多少？',
    focus: '考察端到端确定性回放验证口径与多模块联调收益。',
    answer:
      'table_c_replay.log 300 帧真实视频回放（coco_real_1080p.h264）中，3 核 NPU 池配合零拷贝 NEON 达到 135.354 FPS（对比基线 119.879 FPS，+12.9%），e2e_p50=21.600 ms，e2e_p99=26.621 ms，CPU 占用由 99.274% 降至 72.244%。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§6 #4) & src/pipeline/replay_bench_main.cpp'
  },
  {
    id: 'q83',
    category: 'debug',
    tag: 'M7 rknn_mem_sync 开销',
    question: '调用 rknn_mem_sync(..., RKNN_MEMORY_SYNC_FROM_DEVICE) 是必需的吗？开销多大？',
    focus: '考察非一致性 DMA 缓存失效契约与实测开销权衡。',
    answer:
      '是必需的。NPU DMA 写入内存后不会自动令所有 CPU Cache 行失效，不调用 sync 会读到脏缓存。实测该同步耗时极低，table_b_seg.log 中 INT8 seg 为 0.416 ms，FP16 seg 为 1.051 ms。ASan/LSan 跑完 det 30 轮 + seg 20 轮确认 0 内存泄漏。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§3, §6 #5) & src/inference/rknn_segmenter.cpp'
  },
  {
    id: 'q84',
    category: 'ai',
    tag: 'M7 OpenCL half4 精度',
    question: 'Mali-G610 OpenCL 用 half4 做 YOLOv8n-seg 掩码加速时精度损失有多少？',
    focus: '考察异构 GPU 半精度算子精度验证口径（余弦 + 二值化 IoU）。',
    answer:
      '与 CPU FP32 标量参考对比，在 N=1..30 区间内（INT8 与 FP16 两组模型），余弦相似度稳定为 cos=1.0000，二值化掩码 iou=0.9991–0.9996，完全满足检测分割需求。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§5, §6 #6) & src/kernels/opencl_mask_gemm.cpp'
  },
  {
    id: 'q85',
    category: 'debug',
    tag: 'M7 UMA dispatch 拐点',
    question: '既然 Mali-G610 GPU 在 N=30 时 kernel 比 CPU 快，为什么当前生产默认还是 NEON ROI？',
    focus: '考察端到端耗时 vs 纯设备 kernel 耗时以及 DMA-BUF 零拷贝导入演进路径。',
    answer:
      'N=30 时 GPU 纯 kernel 只要 4.3973 ms（NEON full 6.8327 ms），但当前 OpenCL 路径的 host map/memcpy 调度耗时达 3.3004 ms，总耗时 7.7233 ms 反而高于 neon full 和 neon roi（3.5588 ms）。在接入 cl_arm_import_memory_dma_buf 消除拷贝前，ROI NEON 是端到端最优选择。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§5, §6 #7) & src/kernels/mask_gemm.cpp'
  },
  {
    id: 'q86',
    category: 'debug',
    tag: 'M7 31 图 COCO Parity',
    question: '31 张真实 COCO 图像的 Parity 校验如何避免“只在单张图上蒙对”？',
    focus: '考察多尺度密集目标跨图数值等价性验证设计。',
    answer:
      '使用 31 张零重叠、含多尺度/密集目标的 COCO 真实图片（INT8 共 161 个框、FP16 共 168 个框）跑端到端对比，结果数量偏差 count_mismatch=0，全局最小 IoU 均达到 0.999998，最大置信度差值 0.0，证明 NC1HWC2 布局公式与量化反算完全等价。',
    ref: 'docs/M7_OPERATOR_AND_ZEROCOPY_NOTES.md (§6 #8) & scripts/check_m7_parity.py'
  },
  // M8 (q87–q94)
  {
    id: 'q87',
    category: 'ai',
    tag: 'M8 ReduceSum 底噪累积',
    question: '为什么 YOLOv8n INT8 的 score_sum 预筛会放行 8036/8400 个网格？',
    focus: '考察非对称 INT8 量化在 ReduceSum 算子下的误差放大机制。',
    answer:
      '因为 score_sum 是对 80 个类别概率做 ReduceSum 并做非对称 INT8 量化。低分背景通道的量化零点与舍入误差在 80 个通道上累加后超过阈值，导致 95.7% 的网格无法被预筛剪枝，把未向量化的标量零拷贝 post_p50 拖慢到 22.561 ms。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§1.1, §4 #1)'
  },
  {
    id: 'q88',
    category: 'ai',
    tag: 'M8 ReduceMax CPU 回退',
    question: '把 ReduceSum 换成 ReduceMax 后预筛降到了 40/8400，为什么反而不能用？',
    focus: '考察 NPU 算子支持矩阵与 CPU Fallback 的严重并发惩罚。',
    answer:
      'ReduceMax(axis=1) 虽然把 after_sum 从 8036 压到 40、把 NEON post_p50 压到 0.182 ms，但 RKNN NPU 将该算子回退到 CPU 执行，导致单核 run_p50 从 19.699 ms 恶化到 30.869 ms，3 核池吞吐从 153.014 FPS 暴跌到 96.310 FPS，CPU 占用飙升至 152.670%。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§1.2, §4 #2) & scripts/onnx_surgery_yolov8.py'
  },
  {
    id: 'q89',
    category: 'ai',
    tag: 'M8 内部层 FP16 边界',
    question: 'yolov8n_maxhead_hybrid_i8 为什么没有触发 M6 那种 +10 ms 的输出暴涨？',
    focus: '考察“混合精度仅锁内部敏感层” vs “暴露 FP16 网络输出”的根本区别。',
    answer:
      'M6 把检测头输出张量暴露为 FP16，触发了外部传输体积翻倍与 SDK 的 FP16→FP32 转换开销（输出阶段增至 9.973 ms）。M8 的 hybrid 仅将 3 个内部 cv3.{0,1,2}.1/conv/Conv_output_0 固定为 FP16，9 个网络输出仍保持 INT8 NC1HWC2，因此单核 out_p50 只有 0.099 ms、run_p50 仅增加 0.318 ms。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§1.3, §4 #3)'
  },
  {
    id: 'q90',
    category: 'ai',
    tag: 'M8 6 输出纯 NPU 裁剪',
    question: '最终 yolov8n_6out_i8 为什么比原始 9 输出更快、CPU 更省？',
    focus: '考察软硬件协同切分（裁剪低效图分支 + NEON 寄存器归约）。',
    answer:
      '裁剪掉 3 个 score_sum 分支后，NPU 全程纯硬件执行，无 CPU 回退且省去 3 个输出张量写回；同时 scan_i8_nc1hwc2_c2_16_neon 利用 NC1HWC2 的 c2=16 连续布局，用 5 条 vld1q_s8 + vmaxq_s8 在寄存器内直接对 8400 个锚点做 80 类最大值归约。实测 3 核池达到 158.227 FPS（对比 9 输出 153.014 FPS），CPU 占用从 66.718% 降至 60.300%。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§1.4, §4 #4) & src/kernels/neon_postprocess.cpp'
  },
  {
    id: 'q91',
    category: 'ai',
    tag: 'M8 CLIP-ViT INT8 坍缩',
    question: 'CLIP-ViT-B/32 转纯 INT8 为什么精度下降明显，Simulator 表现如何？',
    focus: '考察 Transformer LayerNorm / 残差支路动态范围与逐层误差累积分析。',
    answer:
      'Simulator 分析 225 层显示，误差主要来自 exNorm（pre_layrnorm single_cos=0.98727、layers.{0..4}/layer_norm2 0.99471–0.99522）和残差 Add（layers.11/Add_1_output_0-rs single_cos=0.88219），逐层放大后到末层 image_embeds 时 entire_cos 跌至 0.56074。板端 31 图实测 cos_mean=0.8179，下游 R@1_i8dot 降至 86.6667%。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§2.1, §4 #5) & scripts/export_clip_rknn.py'
  },
  {
    id: 'q92',
    category: 'ai',
    tag: 'M8 散点 hybrid vs hyb_norm',
    question: '为什么按 Simulator 排序做局部混合量化（hybrid）反而让余弦均值降到 0.7733？',
    focus: '考察计算图内频繁 INT8↔FP16 重量化边界引发的额外截断误差。',
    answer:
      'hybrid 散点固定了 26 个高敏感 Add/SDPA/部分 LayerNorm 节点，在计算图中切出大量 INT8 ↔ FP16 重量化边界，反而在岛屿交界引入更多定标截断误差（cos_mean 从 0.8179 降至 0.7733，run_p50 增至 95.1181 ms）。改用 hyb_norm 仅系统性固定全部 LayerNorm 与末层投影（28 层）后，run_p50 降至 92.8983 ms，cos_mean 恢复至 0.8195，R@1_i8dot 提升到 73.6%（COCO 1k 校后）。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§2.2–2.3, §4 #6)'
  },
  {
    id: 'q93',
    category: 'cpp',
    tag: 'M8 vdotq_s32 DDR Roofline',
    question: 'ARMv8.2 vdotq_s32 在 512 维向量检索上提速 3.81× 的物理瓶颈是什么？',
    focus: '考察低算术强度（2 FLOP/elem）算子超出 Cache 后的内存访存瓶颈与 4:2:1 字节比。',
    answer:
      '当库规模达到 M=10,000 ~ 50,000（FP32 占 19.53 ~ 97.66 MiB）超出 CPU Cache 后，向量点积受限于约 14.4–15.0 GB/s 的 DDR 带宽上限。INT8（每向量 512 B + 4 B scale）把单向量字节数压至 FP32 的约 1/4（24.60 MiB vs 97.66 MiB），在相同 DDR 带宽（14.39 GB/s）下直接把 M=50,000 的 p50 从 6840.28 µs 降至 1793.12 µs（相对标量 FP32 22955.60 µs 加速 12.80×）。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§3, §4 #7) & src/kernels/vector_index.cpp'
  },
  {
    id: 'q94',
    category: 'cpp',
    tag: 'M8 VectorIndex 并发门禁',
    question: '如何保证 VectorIndex 的跨平台行为正确且无内存/并发隐患？',
    focus: '考察硬件指令动态探测、边界校验与 Sanitizer 并发测试设计。',
    answer:
      'vector_index.cpp 在每向量添加和查询时执行统一的 L2 归一化与 NaN/Inf 校验，并通过 has_native_fp16() / has_native_dotprod() 探测硬件能力（native_fp16=1, native_dotprod=1）；test_vector_index.cpp 覆盖边界输入、同分最小 ID tie-break、M=256/2048 Top-1/Top-5 一致性与 4 线程并发查询，在 Release/ASan/TSan 下全量通过，ev_clip_bench 也在板端 ASan/LSan 确认 0 泄漏。',
    ref: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md (§4 #8) & tests/test_vector_index.cpp'
  },
  // M9 (q95–q102)
  {
    id: 'q95',
    category: 'v4l2',
    tag: 'M9 AF_UNIX SCM_RIGHTS',
    question: '为什么跨进程传递 dma-buf fd 需要通过 AF_UNIX SCM_RIGHTS，而不是直接把 fd 整数写进管道或共享内存？',
    focus: '考察内核进程 fd 表隔离与 struct file / dma_buf 引用传递本质。',
    answer:
      '文件描述符整数仅在当前进程的内核 fd 表中有意义。只有通过 AF_UNIX 控制消息 SCM_RIGHTS（dmabuf_ipc.cpp 的 send_frame_fd / recv_frame_fd），内核才会在接收方进程分配新 fd 并使其指向同一个内核 struct file 和底层 dma_buf 物理内存，从而实现 copied_bytes=0、rtt_p50=0.393 ms 的跨进程零拷贝共享。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§1.1, §4 #1) & src/ipc/dmabuf_ipc.cpp'
  },
  {
    id: 'q96',
    category: 'v4l2',
    tag: 'M9 跨进程 IOCTL_SYNC',
    question: '消费端通过 SCM_RIGHTS 收到 dma-buf fd 并 mmap 后，为什么还要调用 DMA_BUF_IOCTL_SYNC？',
    focus: '考察跨 IP DMA 与 CPU Cache 一致性同步区间配对。',
    answer:
      'MppDecoder 等硬件 IP 直接通过 DMA 写物理内存，绕过了 ARM CPU Cache。消费端若不先执行 DMA_BUF_IOCTL_SYNC（DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ，见 dma_buf_sync.hpp）令对应缓存行失效，CPU 可能读到残留的陈旧缓存数据；同时读取结束后调用 DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ 闭合同步区间。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§1.2, §4 #2) & src/common/dma_buf_sync.hpp'
  },
  {
    id: 'q97',
    category: 'cpp',
    tag: 'M9 跨进程 FrameBuffer 生命期',
    question: '如果生产端发送完 dma-buf fd 后立刻销毁自己的 FrameBuffer，消费端会踩到野指针吗？',
    focus: '考察内核引用计数托管物理页与用户态 shared_ptr 解耦。',
    answer:
      '不会。内核通过 struct file 引用计数管理底层 dma_buf 内存生命周期：只要消费端在 recv_frame_fd() 收到新 fd 后由 import_ipc_frame() 接管进 std::shared_ptr<FrameBuffer>，即便生产端本地 close 了自己的 fd，物理页仍由消费端的 struct file 引用保持存活，直到消费端 shared_ptr 析构触发 release_cb 执行 munmap 与 close(owned_fd) 才真正归还内存。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§1.2, §4 #3) & src/common/frame_buffer.hpp'
  },
  {
    id: 'q98',
    category: 'debug',
    tag: 'M9 26.5×–324.1×（HW，已复测） 与 CRC 分离',
    question: 'ev_ipc_bench 实测 26.5×–324.1×（HW，已复测） RTT 加速是怎么测出来的？为什么把 CRC32 校验放在 warmup 帧？',
    focus: '考察微秒级基准测量隔离原则（防止校验 CPU 淹没 IPC 延迟）。',
    answer:
      '在 100 帧真实 1080P NV12（4,177,920 B）测试中，zerocopy_scm_rights 实测 send_p50=0.025 ms、rtt_p50=0.393 ms、rtt_p99=0.813 ms，而走 NV12→BGR→JPEG(Q=90)→tmpfs→解码的 tmpfs_jpeg 方案（平均 JPEG 323.800 KB）rtt_p50=43.133 ms、rtt_p99=57.867 ms，加速比达 26.5×–324.1×（HW，已复测）。程序将无查表逐比特 sample_y_crc32 放在前 20 帧 warmup 验证零拷贝正确性（crc_mismatches=0），正式 100 帧仅做 IOCTL_SYNC 与页面触达，避免毫秒级 CRC 掩盖 0.393 ms 的真实 IPC 延迟。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§1.3, §4 #4) & src/ipc/dmabuf_ipc_bench_main.cpp'
  },
  {
    id: 'q99',
    category: 'ai',
    tag: 'M9 W8A8 vs G128',
    question: '同一 Qwen2.5-0.5B 模型，为什么分组量化 W8A8_G128 体积只大 9.11%，推理却慢这么多？',
    focus: '考察分组尺度反量化对硬件大块 INT8 MAC 流水线与有效带宽的破坏。',
    answer:
      'W8A8_G128 将权重从 793.57 MB 增至 865.83 MB（+9.11%），但在 DMC=1848 MHz, NPU=1000 MHz 下 decode_tok_s 下降了 −24.16%..−25.80%、prefill_tok_s 下降了 −45.15%..−51.51%。原因是每 128 个权重的分组尺度引入额外元数据结构及细粒度反量化/重定标计算，破坏了硬件连续大块 INT8 MAC 流水线，使 Prefill 算力大幅折损并拉低 Decode 有效带宽（17.00 → 13.81 GB/s）。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§2, §4 #5) & docs/site/M7_M10_SITE_DATA.json'
  },
  {
    id: 'q100',
    category: 'ai',
    tag: 'M9 LPDDR4X 访存瓶颈证明',
    question: '怎么证明 RK3588 上 Qwen2.5-1.5B W8A8 的 Decode 阶段卡在 LPDDR4X 访存瓶颈而不是 NPU 算力？',
    focus: '考察 DMC vs NPU 正交扫频归因方法与理论峰值利用率计算。',
    answer:
      '两项直接实验证据：① 固定 DMC=1848 MHz，将 NPU 从 700 MHz 升到 1000 MHz，decode_tok_s 仅从 9.587 升到 9.735 tok/s（+1.54%），prefill_tok_s 持平（195.061 → 194.070 tok/s），有效带宽卡在 15.84–19.91 GB/s（29.57 GB/s 理论峰值的 66.3%–67.3%）；② 固定 NPU=1000 MHz，将 DMC 从 528 MHz 升到 1848 MHz，decode_tok_s 直接从 3.814 跃升 2.54× 至 9.670 tok/s。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§3.2, §4 #6)'
  },
  {
    id: 'q101',
    category: 'ai',
    tag: 'M9 0.5B vs 1.5B 反比验证',
    question: '0.5B 与 1.5B 模型对比如何进一步验证 Roofline 带宽模型？',
    focus: '考察 decode_tok_s ≈ BW_eff / model_bytes 第一性原理公式验证。',
    answer:
      '根据 decode_tok_s ≈ BW_eff / model_bytes，1.5B W8A8（2.04 GB）与 0.5B W8A8（0.79 GB）的模型字节数之比为 2.58×。在 DMC=528 MHz 极度带宽受限工况下，0.5B 实测 9.232 tok/s、1.5B 实测 3.814 tok/s，速度比为 2.42×（带宽利用率 73.2%（DMC 实测均值区间） 与 73.2%（100 Hz DMC 实测）），与重量反比高度吻合；在 DMC=1848 MHz 下速度比也维持在 2.17×–2.19×。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§3.1, §4 #7)'
  },
  {
    id: 'q102',
    category: 'debug',
    tag: 'M9 NPU 300 vs 700 MHz',
    question: '既然 NPU 700 → 1000 MHz 对 1.5B LLM 几乎没提速，那为什么不能把 NPU 一直降到 300 MHz 省电？',
    focus: '考察 Roofline 拐点两侧算力受限与带宽受限区域的切换。',
    answer:
      '因为 300 MHz 会跌回算力受限区间。实测 DMC=1848 MHz 下将 NPU 降至 300 MHz 时，1.5B 的 decode_tok_s 从 9.735 骤降至 5.825 tok/s（有效带宽利用率从 67.32% 跌至 40.28%），prefill_tok_s 也从 194.070 跌至 133.489 tok/s（300 → 1000 MHz 提速 +45.38%）。实测拐点表明：700 MHz 才是兼顾饱和带宽与能效的合理工作点。',
    ref: 'docs/M9_RKLLM_ROOFLINE_AND_IPC_NOTES.md (§3.2, §4 #8)'
  },
  // M10 (q103–q110)
  {
    id: 'q103',
    category: 'cpp',
    tag: 'M10 FlightRecorder & TSan',
    question: '为什么 FlightRecorder 选择无锁 POSIX shm + CAS + 6 个 atomic<uint64_t>？TSan 测出了什么真实问题？',
    focus: '考察无锁多生产者环形队列、伪共享消除、C++ 内存模型与 TSan 回绕竞态。',
    answer:
      '在多进程微秒级追踪中，互斥锁跨进程抖动会扭曲真实延迟分布。flight_recorder.hpp 采用 alignas(64) FlightSlot 与写前 CAS 抢占奇数序列号 seq（竞争失败直接丢弃并计入 dropped_events，绝不阻塞热路径）。TSan 在 test_probe_ring.cpp（4 线程 × 50,000 次写入触发 8192 槽位高频回绕）下捕获到旧版非原子结构体拷贝在套圈回绕时存在 data race；将 48 B TraceEvent 拆分为 std::atomic<uint64_t> words[6] 原子字配合 s1 == s2 seqlock 校验后，ASan/LSan 和 TSan 均 0 告警通过。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§1, §5 #1) & src/probe/flight_recorder.hpp'
  },
  {
    id: 'q104',
    category: 'debug',
    tag: 'M10 ev_probe 分频优化',
    question: 'ev_probe 如何在 50 Hz 下将单核开销控制在 1% 以内？/proc/stat 为什么会成为最大瓶颈？',
    focus: '考察 timerfd+epoll 零堆分配轮询与内核 procfs 节点单读成本 profiling。',
    answer:
      'soc_probe.cpp 通过 timerfd + epoll 驱动、启动预打开 6 个只读 FD 并反复 pread(..., 0) 到栈上缓冲区实现零堆分配轮询。逐文件实测发现 /proc/stat 单次 pread 高达 220.1 µs（内核 show_stat() 遍历全核统计与数百项中断表），占 50 Hz 总开销约 91%，远高于 rknpu/load（8.7 µs）与 dmc/load（7.2 µs）。用 slow_div 将 4 个慢变节点降至 5 Hz、保留 NPU/DMC 50 Hz 后，独立开销从 1.4224% 降至 0.6759%（3 s）/ 0.7332%（10 s），共部署线程级仅 0.461%–0.529%。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§2, §5 #2) & src/probe/soc_probe.cpp'
  },
  {
    id: 'q105',
    category: 'v4l2',
    tag: 'M10 fork() 进程隔离',
    question: '为什么 M10 把 RKLLM 放到 fork() 子进程里，而不是直接作为主进程里的一个后台线程？',
    focus: '考察大内存模型运行时隔离、分配器碎片与独立亲和性管理。',
    answer:
      'Qwen2.5-1.5B W8A8 仅模型权重与运行时内存就占用 ~2.5 GiB（VmHWM=2539.426 MiB），且 librkllmrt.so v1.2.1 内部有独立的线程池、工作队列与 CPU 亲和性配置。通过 fork() 进程隔离配合 64 B SharedQoS 匿名共享内存和 POSIX shm FlightRecorder，既能隔离堆内存碎片与库内锁竞争，又能独立管理子进程的 CPU0..3 小核绑定与生命周期。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§3, §5 #3) & src/pipeline/qos_bench_main.cpp'
  },
  {
    id: 'q106',
    category: 'debug',
    tag: 'M10 enabled_cpus_num>=3',
    question: '为什么把实时流绑到 A76 CPU4/5 SCHED_FIFO prio 50 而把 RKLLM 放 A55 CPU0..3，却不能设 enabled_cpus_num=2？',
    focus: '考察预编译模型属性约束与异构大小核调度分工收益。',
    answer:
      '实测预编译模型携带 npu_core_num=3 属性，librkllmrt v1.2.1 强制要求 enabled_cpus_num >= npu_core_num，传 2 会初始化失败。改用 4 个 A55 小核（mask=0x0f）满足需求，实时检测 NpuPool（2 worker）绑 A76 CPU4/5 + SCHED_FIFO prio 50。该隔离将实时后处理 post_p50 从 0.898 ms 压低至 0.235–0.239 ms（3.8×），而 RKLLM 仅由 6.635 降至 6.354 tok/s。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§3, §5 #4) & src/inference/rkllm_runner.cpp'
  },
  {
    id: 'q107',
    category: 'cpp',
    tag: 'M10 policy_c_adaptive 优势',
    question: '消融实验里 policy_c_adaptive 比 policy_b 和固定 5 ms / 15 ms 限流好在哪里？',
    focus: '考察闭环 EWMA 反馈限流 vs 开环静态休眠的尾延迟与吞吐帕累托权衡。',
    answer:
      'policy_b 仅做核与 CPU 分区，miss25_pct 从 89.318% 降至 26.196%；固定 5 ms / 15 ms 休眠则维持在 25.090% / 26.147%，无差别拖慢 LLM。policy_c_adaptive 根据实时 rt_ewma_us（超 12 ms 按 3× 比例退避、上限 20 ms）按需让出窗口，把 miss25_pct 进一步压低至 29.5%（policy_b，已复测）（较 policy_a 89.5%→29.5%（policy_b））、e2e_p99 降至 33.057 ms（−4.57 ms），且 llm_tok_s=6.022 tok/s 仍高于固定 5 ms 的 5.922 tok/s（保持 90.8%）。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§4, §5 #5) & docs/site/M7_M10_SITE_DATA.json'
  },
  {
    id: 'q108',
    category: 'debug',
    tag: 'M10 Perfetto 跨轨道归因',
    question: '如何通过 Perfetto Trace 跨轨道数据证实调度策略确实改变了底层硬件行为？',
    focus: '考察端到端软件事件与底层 NPU/DMC 硬件计数器的交叉对齐验证。',
    answer:
      '对比 policy_a（6284 事件）与 policy_c（5067 事件）：policy_a 下 3 核 NPU 均值拉平（C0=67.5%, C1=67.8%, C2=66.9%），DMC_Load 均值 49.9%（峰值 73%）；policy_c 下实时流退出 Core 2 且捕获 LLM_Pace_Sleep=84 次（20.00 ms），NPU_C2 均值骤降至 26.3%，DMC_Load 均值降至 42.5%（峰值 69%），对应 E2E_Frame P50 从 28.44 ms 降至 23.81 ms。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§4, §5 #6) & tools/to_perfetto.py'
  },
  {
    id: 'q109',
    category: 'debug',
    tag: 'M10 未追平 solo_rt 根因',
    question: '为什么 policy_c_adaptive 把 miss25% 降了 4.7 倍，却仍未追平 solo_rt（miss25%=0%）？',
    focus: '考察坦诚界定内核驱动不可抢占、模型核数写死与共享内存带宽三大硬件边界。',
    answer:
      '三个硬件与运行时边界叠加：① RKNPU v0.9.8 内核驱动作业队列不可抢占，单步 LLM_Decode_Step（平均 145.60 ms）一旦入队就会阻塞同核实时帧直到结束；② 现有 .rkllm 编译为 npu_core_num=3，导致 Core 0/1 依然被实时检测与 LLM 共享（policy_c 下 C0=69.71%, C1=70.35%）；③ 1.5B 每 token 搬运 ~2.04 GB 权重，与 1080P 实时流共享同一套 LPDDR4X 控制器。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§4, §5 #7)'
  },
  {
    id: 'q110',
    category: 'ai',
    tag: 'M10 下一步演进方向',
    question: '如果要把共部署的 miss25% 继续压向 0%，下一步最根本的工程改动是什么？',
    focus: '考察架构根因消除（空间核隔离）叠加时间带宽整形的组合思路。',
    answer:
      '核心是解除 NPU 物理核共享：使用 RKLLM-Toolkit 将背景 LLM 重新导出编译为 npu_core_num=1 并绑定至独占的 Core 2，实时检测 NpuPool 独占 Core 0/1，彻底消除 RKNPU 不可抢占队列的核内排队碰撞；在此基础上保留 rt_ewma_us 自适应限流即可专职控制 LPDDR4X DMC 带宽竞争。',
    ref: 'docs/M10_PERFETTO_AND_QOS_NOTES.md (§4, §5 #8)'
  },

  // M11 (q111–q120)
  {
    id: 'q111',
    category: 'ai',
    tag: 'M11 A1/R2 精度溯源',
    question: 'yolov8n_6out_i8 在 COCO 500 上与 9-out 精度完全一致，但为何比 M6 基线（37.498%）低了 0.153 pp？',
    focus: '考察跨版本量化产物溯源能力与严谨的多变量归因意识。',
    answer:
      '逐条比对 150,000 个框证实 6-out 与 9-out 的 max_score_diff=0、max_bbox_diff=1.831e-4 px，COCOeval 有效位全等（0.37345）。与 M6 的 -0.1532 pp 差异，经核查源 ONNX SHA-256 与 20 张校准图 20/20 完全一致，差异来自 rknn-toolkit2 / librknnrt 从 1.5.0 升级至 2.3.2 后的图编译/量化产物不同；同时明确 post_p50 -43.0%（32.80→18.70 ms）是 6-out + 零拷贝 + NEON 三者组合收益。',
    ref: 'docs/BENCHMARK_M11_M12.md (§1.2) & docs/M11_RECHECK_AND_CLOSEOUT_NOTES.md'
  },
  {
    id: 'q112',
    category: 'ai',
    tag: 'M11 A2 CLIP 1k Bootstrap',
    question: '为什么 CLIP 量化评估从小样本 15 query 扩到 COCO 1k 后，必须推翻 M8 的 +6.67 pp 结论？',
    focus: '考察统计学置信区间意识与小样本过拟合识别。',
    answer:
      '15 条 query 时仅 1 条命中波动就是 ±6.67 pp，无法区分 hyb_norm 与纯 i8。扩至 1,000 对独立图文并做 10,000 次 Bootstrap 计算 95% CI 后，fp16 R@1=46.5% [43.4, 49.6]，hyb_norm=37.0% [34.1, 40.0]，i8=36.3% [33.3, 39.3]——两者仅差 +0.6~0.7 pp 且置信区间高度重叠；真正显著劣化的是散点 hybrid（32.5%, cos_min=0.2439）。',
    ref: 'docs/BENCHMARK_M11_M12.md (§1.3)'
  },
  {
    id: 'q113',
    category: 'debug',
    tag: 'M11 A3 QoS 推翻复盘',
    question: '为什么说 M10 的 token 级限流“被推翻了”？面试中如何严谨交代？',
    focus: '考察可重复实验设计（交错重复、多重比较校正）与诚实复盘。',
    answer:
      '单次 60 s 实验易受 prefill 次数与相位影响（policy_b 完成 6.0 次，policy_c_adaptive 仅 5.0 次）。扩至 5 次交错重复并做双侧 Welch t 检验 + Holm–Bonferroni 校正后：核分区 policy_b 将 miss25 从 89.52±1.85% 降至 29.49±5.59%（p_holm=3.5e-5，真正显著）；而 policy_c_adaptive（31.43±3.83%）与 policy_b 无显著差异（p_holm=1.0），反降 LLM 吞吐 -0.30 tok/s（p_holm=1.6e-4）。',
    ref: 'docs/BENCHMARK_M11_M12.md (§1.4)'
  },
  {
    id: 'q114',
    category: 'v4l2',
    tag: 'M11 A4/R1 IPC 校正',
    question: '为什么作废 M9 的 26.5×–324.1×（HW，已复测）？MPP 输出缓冲为 uncached 怎么三级实证？',
    focus: '考察公平基准设计与 DMA-BUF 缓存属性排查手段。',
    answer:
      'M9 对比的是跨帧来源的 tmpfs_jpeg（不同 JPEG 体积与实时解码干扰）。M11 统一以同源 8 帧池的 shm_memcpy 为基线给出双口径：硬件消费者所有权传递快 26.5×–324.1×（冷 miss 0.062 ms），CPU 全 Y 读仅快 1.27×–1.34×（3.085–3.239 vs 4.122 ms）。三级证据确认 MPP 输出是 uncached（CPU 读仅 1.355 GB/s）：① mpp_decoder.cpp:62 未设 CACHABLE；② /proc/self/smaps 含 io 标志；③ dma_buf/bufinfo 显示 exp_name=system-uncached。',
    ref: 'docs/BENCHMARK_M11_M12.md (§1.5)'
  },
  {
    id: 'q115',
    category: 'ai',
    tag: 'M11 A5/R3 100 Hz DMC',
    question: '怎么证明按 .rkllm 文件大小估算的 19.95 GB/s 虚高？0.047 GB/tok 是什么？',
    focus: '考察硬件计数器校验方法与严格区分“实测值”和“未归因残差”。',
    answer:
      '用 DecodeWindowHook 限定纯 decode 窗口并以 100 Hz 采 /sys/class/devfreq/dmc/load（~92% 新鲜跳变），测得 1848 MHz 实际 DRAM 流量为 15.840 GB/s（53.57% 利用率，而非 67%），即 1.624 GB/tok。二进制扫描定位 RKRK NPU 主体权重段为 1.565 GB（前置 479.66 MB 与理论 FP16 词表 466.75 MB 吻合，未逐 token 全量流式读），加 KV cache ~0.012 GB 得 1.577 GB/tok，余下 0.047 GB/tok 明确标为“未归因残差”，删去“定量闭合”表述。',
    ref: 'docs/BENCHMARK_M11_M12.md (§1.6)'
  },
  {
    id: 'q116',
    category: 'ai',
    tag: 'M11 B1 BLOCKED',
    question: '在 librkllmrt v1.2.1 上为何 B1（LLM 单 NPU 核）只能标 BLOCKED，而不能靠改 CPU 掩码替代？',
    focus: '考察运行时 API 边界与工程诚实度。',
    answer:
      '检查 RKLLMExtendParam 确认仅有 base_domain_id、embed_flash、enabled_cpus_num/mask 等字段，无运行时 NPU core_mask 参数。num_npu_core 是在 x86_64 rkllm-toolkit 编译期固化进 .rkllm 产物的；当前 Mac（arm64）与板端（aarch64）均无 x86_64 Linux/Docker，故如实标 BLOCKED，并备妥 export_rkllm_1core.py 与 policy_d_* 代码钩子。',
    ref: 'docs/BENCHMARK_M11_M12.md (§2.2)'
  },
  {
    id: 'q117',
    category: 'cpp',
    tag: 'M11 B2-1/B2-2 LRU 缓存',
    question: 'OpenClMaskGemm 用裸 fd 号缓存 cl_mem 有什么致命 bug？如何修复并量化冷导入成本？',
    focus: '考察 Linux fd 回收复用语义、inode 唯一标识与 OpenCL 生命周期管理。',
    answer:
      'Linux 会把最小可用 fd 号立即复用给新分配的 DMA-BUF：若缓冲 A 关闭后缓冲 B 拿到同一 fd 号，裸 fd key 会命中 A 的失效 cl_mem 导致读写错内存。修复方案：key 改为 fstat(fd) 得到的 (st_dev, st_ino)，升级 O(1) 有界 LRU（上限 64），暴露 release_dmabuf(fd) 显式失效接口，并新增真机 fd 复用单测通过三态 CTest；B2-2 独立测得冷 clImportMemoryARM p50/p99 = 0.2383 / 0.3077 ms。',
    ref: 'src/kernels/opencl_mask_gemm.cpp & docs/BENCHMARK_M11_M12.md (§2.3)'
  },
  {
    id: 'q118',
    category: 'ai',
    tag: 'M11 B3-1 带宽对照',
    question: '如何通过实验直接证明 Qwen2.5-1.5B decode 的瓶颈不在 LPDDR4X DRAM，而在 NPU 侧访存通路？',
    focus: '考察跨工作负载同频对照组构建能力。',
    answer:
      '在完全相同的 DMC=1848 MHz 锁频下，用同一个 100 Hz dmc/load 采样器测 4×A76 VectorSearchPool（M=200k）：neon_fp32 实测 24.99 GB/s（84.52%，与 eff_bw 偏差仅 0.76%），neon_dotprod_i8 实测 24.31 GB/s（82.20%，耗时 4.327 ms）。同频下全局 DRAM 稳达 24.3–25.1 GB/s，而 A5 LLM decode 仅打到 15.84 GB/s（53.57%），说明瓶颈不在 DRAM 物理带宽，而在 NPU 侧访存通路/算子串行化。',
    ref: 'docs/BENCHMARK_M11_M12.md (§2.4)'
  },
  {
    id: 'q119',
    category: 'debug',
    tag: 'M11 B4-1 全量 ftrace',
    question: '为什么不能再说超时帧“excess_npu 9.261 ms（94,402 条全量 ftrace） 来自队列阻塞”？全量 ftrace 统计给出了什么修正？',
    focus: '考察 D 态统计口径严谨性与 Trace 工具截断排查意识。',
    answer:
      '两个关键原因：① frame_701 的 D 态（31.911 ms）同时包含 ~16.64 ms 正常 NPU 推理执行时间，不能笼统等同于纯队列阻塞；② Perfetto JSON 因体积截断只合并了 40,000 / 94,366 条内核事件。改用 analyze_m11_b4.py 全量解析 94,402 行覆盖全部 25/25 个 miss25 帧：超额 NPU 等待（NPU_Run − 16.640）p50/p90 = 9.261 / 14.009 ms（max 15.697），而 CPU RUNNABLE 仅 p50/p90 = 0.319 / 0.393 ms。',
    ref: 'docs/BENCHMARK_M11_M12.md (§2.5)'
  },
  {
    id: 'q120',
    category: 'v4l2',
    tag: 'M11 B4 非 root 降级',
    question: '非 root 用户运行 ev_probe 读不到 /sys/kernel/debug/rknpu/load 时怎么保证不写伪造数据？',
    focus: '考察可观测性组件权限降级与故障安全设计。',
    answer:
      'SoCProbe 初始化打开 debugfs 失败时仅打印一次带 errno 的 WARN，将 npu_load_valid=false、npu_core*_pct=-1 并跳过向 FlightRecorder 写入 NPU_C*_Pct（杜绝写入误导性的 0%）。其余 DMC/CPU/温度/内存采样正常维持在 0.6017% 单核 CPU 开销并退出 0。',
    ref: 'docs/BENCHMARK_M11_M12.md (§2.5)'
  },

  // M12 (q121–q130)
  {
    id: 'q121',
    category: 'cpp',
    tag: 'M12 fork 进程隔离',
    question: '为什么不直接在一个进程里用线程池跑 YOLOv8 和多模态模型，而要 fork 独立子进程？',
    focus: '考察边缘产品级故障域隔离、调度域划分与防孤儿机制。',
    answer:
      '四重工程隔离：① 故障与内存隔离（RKLLM 占用独立 NPU 上下文与大块权重，子进程崩溃不拖垮 60 FPS 主流，配合 prctl(PR_SET_PDEATHSIG, SIGTERM) 防孤儿）；② 调度域隔离（子进程绑 A55 CPU0..3，父进程 RT 绑 A76 CPU4..5 SCHED_FIFO 50，cpu_pct 仅 19.1%）；③ NPU 核隔离（Core0/1 vs Core2）；④ 运行时隔离（系统 /lib/librknnrt.so v1.5.0 全程只读未动）。',
    ref: 'docs/M12_MULTIMODAL_GATEWAY_NOTES.md (§1, §4 Q1)'
  },
  {
    id: 'q122',
    category: 'cpp',
    tag: 'M12 立即 ACK 归还租约',
    question: '为什么消费端必须在裁剪完 ROI 后立即返回 LeaseReleaseAck，而不是等多模态推理完？',
    focus: '考察缓冲池生命周期与防止慢路径反压实时流的设计。',
    answer:
      '若等 CLIP（~94 ms）和可选 LLM（~3.9 s）全跑完才归还租约，母进程 MppDecoder 的 DMA-BUF 缓冲池会被长时间钉死，突发 3–4 个事件即会引发丢帧或池耗尽。实现中子进程拿到 dma_fd 后立即用 RGA3 裁出 224×224 ROI 并马上发送 LeaseReleaseAck（24B POD），实测 30 分钟 494/494 事件零丢弃、零残留租约。',
    ref: 'src/gateway/multimodal_worker.cpp & docs/M12_MULTIMODAL_GATEWAY_NOTES.md (§2.2)'
  },
  {
    id: 'q123',
    category: 'ai',
    tag: 'M12 RGA3 ROI 裁剪',
    question: '多模态缩略图与 CLIP 预处理如何规避 uncached NV12 整帧 CPU 读瓶颈？',
    focus: '考察 M11 A4 发现向 M12 工程架构的闭环落地。',
    answer:
      'M11 A4 已实证 MPP 输出为 system-uncached，CPU 顺序读仅 1.355 GB/s。因此 M12 在 RgaProcessor 新增 crop_resize_nv12_to_rgb()，直接 wrapbuffer_fd_t 导入 NV12 DMA-BUF 交由 RGA3 硬件裁剪缩放至 224×224 RGB888；验收 23/24、30m 长测 474/494（95.95%）走硬件路径（均值 1.868–2.164 ms），仅异常边界回退 CPU。',
    ref: 'src/preprocess/rga_processor.cpp & docs/BENCHMARK_M11_M12.md (§3.2)'
  },
  {
    id: 'q124',
    category: 'debug',
    tag: 'M12 9 段延迟分解',
    question: '主指标 pipe_e2e_p50 = 41.474 ms 由哪几段组成？为什么开启 dec_imm=1 改善有限？',
    focus: '考察端到端延迟分段打点与视频编码 GOP/B 帧物理下限分析。',
    answer:
      '9 段实测（最终验收）：decode=16.688 + npu=18.175 + enc_pub=4.458 + rga=1.887 + osd=1.015 + post/reorder/pool_q/track_ev≈0.54 ms（分段 p50 和 42.759 ms）。因合成视频采用 -bf 0 无 B 帧，decode 16.688 ms 已触及 60 FPS 单帧物理周期下限（16.67 ms），故 MPP_DEC_SET_IMMEDIATE_OUT=1 + buffer_limit=12 仅带来 p50 -0.37 / p99 -0.70 ms 收益但零错帧；EWMA 仍反馈 infer_e2e 子指标（20.155 ms）。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.2)'
  },
  {
    id: 'q125',
    category: 'v4l2',
    tag: 'M12 FD 单例审计',
    question: '进程退出快照显示 gateway_fds before=3 after=7，多出的 4 个 FD 是泄漏吗？怎么证明？',
    focus: '考察 Linux /proc/self/fd、ss 与 strace 联合排障能力。',
    answer:
      '用 ss -axnp 与 strace -e trace=socket,openat -f 逐个定性：① fd=10（AF_UNIX SOCK_DGRAM，对端 /run/systemd/journal/dev-log inode 33833）是 librockchip_mpp 初始化触发的 glibc syslog() 单例；② fd=11 /dev/dma_heap/system-uncached（mpp）；③ fd=20 /dev/dri/card1（librknnrt）；④ fd=41 /dev/rga（librga）。本项目自开的 socketpair、SoCProbe、mpp_service、DMA-BUF 与 TCP socket 均已干净关闭，业务代码 0 泄漏。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.4)'
  },
  {
    id: 'q126',
    category: 'debug',
    tag: 'M12 4 个入侵 FP 归因',
    question: '为什么 loitering 误报为 0%，而 intrusion 出现 4 个误报？逐条根因是什么？',
    focus: '考察跟踪器/规则引擎联动误差分析与工程改进思路。',
    answer:
      '统一窗口 [start-15, end+60] 下 TP=19/FP=5（4 intrusion + 1 line_crossing）：ev=3（car）与 ev=6（bus）系目标入区边界框宽抖动触发 ByteTracker ID 切换，绕过 (track_id, rule_id) 去抖；ev=5（GT bus 误检 truck 且切 ID，CLIP 判对 bus）；ev=11（GT horse 局部细长框误检 person，CLIP 判对 horse）；ev=19（越线 car ID 切换）。改进方向：增加跨 ID 空间 IoU 短窗去抖。另注明评测视频由 COCO 静态图合成。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.3)'
  },
  {
    id: 'q127',
    category: 'ai',
    tag: 'M12 524 项干扰检索',
    question: '为什么在 24 事件纯库上 Top-5 高达 87.5–91.7%，混入 500 张 COCO 干扰图后掉到 50.0%？',
    focus: '考察检索评测防作弊意识与 INT8 量化影响隔离。',
    answer:
      '24 条稀疏纯库会严重高估真实检索准确率。混入 500 张与 GT 互斥的真实 COCO val2017 图片（总量 524）后，i8dot Top-1=2/24 (8.33%)、Top-5=12/24 (50.00%)，fp32 Top-5=13/24 (54.17%)，说明 INT8 量化仅差 1 条且扫库 p50/p99 仅 327.24/349.12 µs。主因是查询为泛化短语（如 "a car driving on the road"），在真图库中存在大量语义等价图片，叠加 hyb_norm 相对 fp16 约 9.5 pp 的 R@1 损失。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.3)'
  },
  {
    id: 'q128',
    category: 'ai',
    tag: 'M12 可选 LLM 决策',
    question: '为什么最终把 Qwen2.5-0.5B 设为默认关闭的可选模块（llm_enabled: false）？',
    focus: '考察大模型端侧落地的 ROI 判断与幻觉检测意识。',
    answer:
      '抽样 10 条并列对比 Qwen2.5-0.5B 与“模板 + CLIP top_tag”：6/10 直接复述 prompt 已知字段（3.9–4.9 s/条），其余改写中 ev=17 幻觉出“人行横道”并漏掉 person、ev=19 幻觉出“线圈”，无任何可验证的新增视觉事实。设为可选开关默认关闭后，事件处理延迟从 3,988.82 ms 骤降至 98.75 ms（快 40.4×），infer_miss25 从 6.573% 降至 0.568%。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.3)'
  },
  {
    id: 'q129',
    category: 'debug',
    tag: 'M12 30m 长测与 RSS 分析',
    question: '30 分钟长测中 parent_rss 从 91.5 MiB 涨到 103.4 MiB，是内存泄漏吗？',
    focus: '考察长测趋势判断与精确到字节的内存归因能力。',
    answer:
      '1,803 s 跑满 108,807 帧（60.004 FPS）、494/494 事件零丢零错、child_fds 恒 24（Δ=0）、SOAK_SIGINT_EXIT=0、shm=0。parent_rss 增长 +11.61 MiB 的主体来自 gateway_runner.cpp 保留的 11 个无界 std::vector<double> 逐帧延迟采样数组（11 × 8 B × 108,807 ≈ 9.13 MiB）；child_rss +5.94 MiB 收敛趋平（后 10 min 仅 +0.76 MiB，含 494 向量与 JSON）。长周期线上部署改为固定环形缓冲即可封顶。',
    ref: 'docs/BENCHMARK_M11_M12.md (§3.5)'
  },
  {
    id: 'q130',
    category: 'ai',
    tag: 'M12 下一步演进',
    question: '基于 M11–M12 实测结果，如果给你一周继续迭代，优先级最高的三件事是什么？',
    focus: '考察架构演进优先级排序（解封硬件边界 > 质量 > 工程健壮性）。',
    answer:
      '① 在 x86_64 Linux 上用 rkllm-toolkit==1.2.1 导出 num_npu_core=1 的 Qwen2.5-1.5B（解封 M11 B1，实测真正独占 Core2 的 QoS 曲线）；② 验证匹配 librkllmrt v1.2.1 的原生多模态 VLM（如 Qwen2-VL-2B）替换无增量的纯文本 0.5B；③ 在 EventEngine 增加空间 IoU/中心距离短窗跨 ID 去抖消除入侵类重复误报，并把延迟采样数组改为环形缓冲封顶 RSS。',
    ref: 'docs/M12_MULTIMODAL_GATEWAY_NOTES.md (§4 Q10)'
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
  if (!grid) return;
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
let currentChain = 'all';
const mastered = loadMastered();

const chainAssignments = {
  capture: new Set(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'q11', 'q12', 'q13', 'q14', 'q15', 'q16', 'q17', 'q18', 'q52', 'q53']),
  cache: new Set(['q23', 'q24', 'q25', 'q29', 'q33', 'q34', 'q36', 'q37', 'q38', 'q54']),
  perf: new Set(['q20', 'q21', 'q22', 'q26', 'q27', 'q28', 'q39', 'q40', 'q41', 'q42', 'q43', 'q44', 'q51']),
  media: new Set(['q19', 'q45', 'q46', 'q47', 'q48', 'q50', 'q55', 'q56', 'q57', 'q58', 'q59', 'q60', 'q61', 'q62', 'q63', 'q66', 'q67', 'q68']),
  quant: new Set(['q31', 'q32', 'q35', 'q64', 'q65', 'q69', 'q70', 'q71', 'q72', 'q73', 'q74', 'q75', 'q76', 'q77', 'q78']),
  singleboard: new Set([
    'q79', 'q80', 'q81', 'q82', 'q83', 'q84', 'q85', 'q86',
    'q87', 'q88', 'q89', 'q90', 'q91', 'q92', 'q93', 'q94',
    'q95', 'q96', 'q97', 'q98', 'q99', 'q100', 'q101', 'q102',
    'q103', 'q104', 'q105', 'q106', 'q107', 'q108', 'q109', 'q110'
  ]),
  m11m12: new Set([
    'q111', 'q112', 'q113', 'q114', 'q115', 'q116', 'q117', 'q118', 'q119', 'q120',
    'q121', 'q122', 'q123', 'q124', 'q125', 'q126', 'q127', 'q128', 'q129', 'q130'
  ])
};

function getQuestionChain(id) {
  for (const [chain, set] of Object.entries(chainAssignments)) {
    if (set.has(id)) {
      return chain;
    }
  }
  return 'capture';
}

const deepDiveChains = [
  {
    id: 'capture',
    num: '链路 1',
    title: '采集与生命周期链',
    subtitle: 'V4L2 MPLANE → vb2 乒乓缓冲 → EXPBUF → Aliasing shared_ptr 防悬空 → BoundedQueue 锁外析构',
    sectionTarget: 'diagrams',
    tabTarget: '',
    steps: [
      {
        stage: '第 1 问 · 协议与平面',
        ask: '为什么不用普通 V4L2_BUF_TYPE_VIDEO_CAPTURE 而必须走 MPLANE，且只导 1 个 plane？',
        ans: '瑞芯微 rkisp1 内核驱动强制声明 VIDEO_CAPTURE_MPLANE 能力；但我们实测协商 V4L2_PIX_FMT_NV12 时 num_planes = 1（Y 与交错 UV 连续同一物理平面，3,110,400 B），而非多平面 NM12，从而每帧仅 1 次 mmap + 1 个 dma_fd。',
        why: '考察驱动能力实查与连续 NV12 vs NV12M 辨析（相关底层：V4l2Camera::open()）'
      },
      {
        stage: '第 2 问 · 内核缓冲池',
        ask: 'REQBUFS(4) 和 BoundedQueue 容量设为 buffer_count - 2 的数学闭环是什么？',
        ans: '4 块 vb2 乒乓缓冲始终构成动态闭环：至少 1 块留在内核供 ISP DMA 实时写入不丢帧，最多 2 块位于 BoundedQueue 排队，至多 1 块在下游消费者手中处理，绝不把内核驱动池拿空卡死。',
        why: '考察双端异步生产-消费的缓冲队列边界计算'
      },
      {
        stage: '第 3 问 · 句柄导出',
        ask: 'VIDIOC_EXPBUF 导出 dma_fd 后，如果遇到 data_offset != 0 怎么办？',
        ans: 'EXPBUF 按 plane 0 导出整块 DMA-BUF 起点 fd；当驱动填报 data_offset != 0 时，dma_fd 仅指向偏移 0 不含元数据跳距，V4l2Camera 会把导出 FrameBuffer 的 dma_fd 置 -1 强制禁传硬件，由下游回退到 virt_addr + offset，防硬件吞进错位脏数据。',
        why: '考察 DMA-BUF 零拷贝偏移语义与边界防守意识'
      },
      {
        stage: '第 4 问 · C++ 生命周期',
        ask: '~V4l2Camera() 停机时如何确保下游消费者还在读的帧不 Use-After-Free？',
        ans: '用 Aliasing shared_ptr<FrameBuffer>(held, &held->frame)：控制块托管 HeldFrame（强引用保活 BufferPool），对外指针却直指纯净 FrameBuffer；直到最后一帧的消费者全部释放后，pool 才按严格逆序 close(dma_fd) → munmap → close(fd) 销毁，FD 恒 4 → 4。',
        why: '考察现代 C++ 别名智能指针、weak_ptr 解耦与 RAII 逆序回收'
      },
      {
        stage: '第 5 问 · 并发防死锁',
        ask: 'DropOldest 丢帧时释放回调要调 QBUF 抢 pool 锁，BoundedQueue 为何不会死锁？',
        ans: 'BoundedQueue 在 push() 与 pop() 中用 std::list::splice 把被挤出的旧节点 O(1) 挪进栈上局部 std::list，先退出互斥锁作用域 unlock()，再由局部 list 自动析构触发 release_cb() → QBUF，彻底消灭锁内析构重入死锁。',
        why: '考察零分配 splice 换轨与锁外析构设计（相关：#cpp17-embedded）'
      }
    ]
  },
  {
    id: 'cache',
    num: '链路 2',
    title: '缓存一致性链',
    subtitle: 'RGA2 4G 寻址 → H1 预热失败 → 双探针与 2×2 正交 → Non-coherent DMA 64B 脏行 → dmb ish → uncached vs IOCTL_SYNC',
    sectionTarget: 'm3-npu-pool',
    tabTarget: 'm3-h1',
    steps: [
      {
        stage: '第 1 问 · RGA2 4G 坑',
        ask: '共享 RKNN 输入缓冲后，为什么调 RGA2 imfill 会报 unsupported memory larger than 4G？',
        ans: 'RK3588S 只有 RGA3 双核支持 64 位地址，RGA2 仅支持 32 位物理地址（< 4 GiB）。一旦内核从高端内存分配缓冲，RGA2 MMU 即报错；解法是改由 CPU 首帧写一次灰边、逐帧 improcess() 显式锁定 IM_SCHEDULER_RGA3_CORE0 | RGA3_CORE1。',
        why: '考察异构芯片硬件地址位宽差异与问题定位'
      },
      {
        stage: '第 2 问 · H1 预热失败',
        ask: '3 核并行预热偶发 3/10 失败怎么表现？为何比普通崩掉更危险？',
        ans: '对同一张静态图连跑前两帧，三核首帧竟算出互不相同的损坏 RGB 哈希导致检测框漂移。它最危险的是“线上静默错漏检”——RTSP 真实流没有参考图可核对，遇到 35.8% 像素污染只会悄悄漏检或闪误报且 70% 短跑侥幸通过。',
        why: '考察对待偶发并发数据故障的工程洁癖与风险判断'
      },
      {
        stage: '第 3 问 · 二分与正交',
        ask: '怎样用双探针 + 2×2 正交实验把嫌疑从 RKNN 权重锁死到输入缓冲？',
        ans: '探针 A 喂预制同份 RGB 进 3 核，串并行均稳定 7 框（排除 rknn_dup_context 权重）；探针 B 写后算 RGB 哈希抓到三核哈希分裂；随后 2×2 正交（120 帧/组）证实在旧 rknn_create_mem 上仅写灰边+屏障仍错 40/120，而切 uncached-dma32 双双降至 0/120。',
        why: '考察控制变量排查与科学实验设计能力'
      },
      {
        stage: '第 4 问 · 硬件断层',
        ask: '为什么会污染 DDR？64B Cache Line 发生了什么？',
        ans: 'L1–L3 MESI 仅对 CPU 核间一致；RGA3/NPU 走 Non-coherent DMA 直连物理 DDR 无硬件 Snoop。旧 Cacheable (MT_NORMAL) 映射下，CPU 写灰边留在 D-Cache 的 Dirty=1 缓存行会在 RGA3 写完图像后按替换时序延后驱逐回写，踩坏相邻 64B 对齐块像素。',
        why: '考察 ARM 存储层次、Non-coherent DMA 与 64B 脏行物理机制'
      },
      {
        stage: '第 5 问 · 为什么 dmb ish 失效',
        ask: '都加了 std::atomic_thread_fence(seq_cst)，为什么依然错 40/120？',
        ans: 'ARM64 上 seq_cst 编译为 dmb ish 内存屏障，只约束多核 CPU 访存指令序和 Store Buffer 排空，绝不会把 L1/L2 D-Cache 中的脏行清刷（Clean）进 DDR，也不会作废（Invalidate）旧行。',
        why: '高频杀手题：彻底区分指令序屏障与物理缓存维护'
      },
      {
        stage: '第 6 问 · 选型边界',
        ask: '什么时候选 system-uncached-dma32，什么时候必须用 cacheable + IOCTL_SYNC？',
        ans: '外设传外设（V4L2/MPP → RGA3 → NPU，CPU 不碰像素）首选 uncached-dma32（MT_NORMAL_NC，零脏行且省去刷 Cache 开销，50/50 零故障且三核 +4.1% 达 120.245 FPS）；CPU 要算图（Part C 原地画 NV12 OSD）必须切回 cacheable + 成对 DMA_BUF_IOCTL_SYNC，否则读 uncached 穿透 DDR 暴慢。',
        why: '考察根据访问模式决定页表 Cache 属性的架构边界感'
      }
    ]
  },
  {
    id: 'perf',
    num: '链路 3',
    title: '性能优化与并发链',
    subtitle: 'perf 定位 NCHW Cache Miss → 16 位键值无分支 NEON → 3 核 dup_context 与 DVFS 3.92× → ReorderBuffer 最大延迟上界',
    sectionTarget: 'm2-diagrams',
    tabTarget: '',
    steps: [
      {
        stage: '第 1 问 · perf 揪真凶',
        ask: '为什么 INT8 推理降到 28.8 ms 了，CPU 后处理反从 FP16 的 1.46 ms 涨到 9.49 ms？',
        ans: '用 perf stat / record 揪出占 CPU 周期 46.85% 的 NCHW Cache Miss：8,400 个网格×80 类别时跨行跳转读取使 64B L1 Cache Line 几乎全浪费（外加未早退与重复量化遍历）。',
        why: '考察先用 perf 找热点再做缓存友好访存重构'
      },
      {
        stage: '第 2 问 · NEON 无分支加速',
        ask: '怎么通过数据布局重写 + 16 位键值 NEON 归约把后处理压到 2.10 ms（4.52×）？',
        ans: '① 提前做 INT8 整数域阈值淘汰跳过大面积背景格、用 score_sum 早退；② 把跨平面读改为按通道连续扫满 L1 Cache Line；③ 用 ARM64 NEON 16 位索引键值拼接无分支向量归约同步求最大值与类别号，跨过 30.26 FPS 单核实时红线。',
        why: '考察 ARM64 SIMD 向量化与消除分支误预测实战'
      },
      {
        stage: '第 3 问 · 多核共享与超线性 3.92×',
        ask: '单核 30.5 FPS，3 个 NPU 核并行为什么能跑到 120.2 FPS（3.92× > 3×）？怎么省内存？',
        ans: '① 用 rknn_dup_context() 衍生副核并配 shared_ptr<const Impl> weight_owner 共享只读模型权重，省去双份权重内存且防主核先析构悬空；② 3 核分别绑定 CORE_0/1/2 并行不抢占单核计算单元，压低单核空闲间歇并触发 NPU/内存系统 DVFS 推高工作频点（单路对照后证实双板稳定在 1 GHz）。',
        why: '考察 NPU 多实例架构、rknn_dup_context 生命周期与超线性成因辨析'
      },
      {
        stage: '第 4 问 · ReorderBuffer 延迟上界',
        ask: '三核并行后乱序重排，最坏会把延迟拖多大？怎么防止单帧卡死拖垮整条流？',
        ans: '常态因 3 核耗时差仅增加数毫秒；最坏受三道硬边界封顶：逐路 ChannelInference 限制 in_flight ≤ 4（防单路占满公共 16 槽位，且未准入帧不发 frame_id 避免假缺口），ReorderBuffer 滑动窗口 window_ = 3（或 M3 window_ = 4）到距自动 skip，编码入口另有 max_lag_ms = 450 ms 陈旧丢弃防线——M4 21m 与 M5 12h 全程 reorder_skips = 0。',
        why: '考察并发保序器背压模型、滑动窗口跳过与端到端尾延迟界定'
      }
    ]
  },
  {
    id: 'media',
    num: '链路 4',
    title: '音视频与稳定性链',
    subtitle: 'MPP 1088 对齐与 DPB 只读保护 → 原地 NV12 OSD → 4 路背压与 MQTT 断连隔离 → A76 绑核/FIFO → 12h 零泄漏',
    sectionTarget: 'm4-gateway',
    tabTarget: '',
    steps: [
      {
        stage: '第 1 问 · 1088 与 DPB',
        ask: 'MPP 解码出的 1080p 帧为什么要按 1088 算 UV 起点、按 1080 裁剪，且不能直接在解码帧画框？',
        ans: 'VPU 硬件按 16×16 宏块对齐，1080 向上对齐到 ver_stride = 1088，若用 1080×1920 算 UV 起点会少算 8 行（15,360 B）致半屏绿紫；且解码帧仍作为 DPB 参考面被后续 P 帧引用，必须先用 RGA3 复制出独立 NV12 副本再画框，保护参考面纯净。',
        why: '考察视频编解码宏块对齐与 H.264 参考帧生命周期'
      },
      {
        stage: '第 2 问 · 零 OpenCV OSD',
        ask: '为什么不用 OpenCV 画框？原地 NV12 OSD 耗时多少？',
        ans: '整帧 NV12↔BGR 转换加 cv::putText 吃满 CPU 且被迫把主网关链接 30MB+ OpenCV。自研 OsdDrawer 用 5×7 点阵直写独立 NV12 副本的 Y 平面与偶数对齐 UV 分量，画 CH<id>+#<track_id> P50 仅 0.5 ms，主网关全程 0 OpenCV 依赖。',
        why: '考察端侧内存带宽意识与摆脱重型依赖工程取舍'
      },
      {
        stage: '第 3 问 · 故障与退避隔离',
        ask: '四路网关中突然拔掉 1 路相机或搞挂 MQTT Broker，为什么其余路画面不掉帧？',
        ans: '4 路 RtspSource/MppDecoder/ByteTracker 按通道物理隔离，停 sim2 12.024 s 期间健康 3 路稳跑 ~15 FPS 且恢复等 IDR 重置 DPB；告警端在视频线程仅向 DropOldest(256) 队列入队，POSIX MQTT 线程用 WakePipe + poll() 与指数退避重连，停 Broker 18.229 s 零掉帧。',
        why: '考察高可用网关故障域隔离与热路径非阻塞解耦'
      },
      {
        stage: '第 4 问 · 异构调度与 FIFO',
        ask: 'M5 用 perf 揪出 35.37% h264 热点后，Config C 相对仅绑核 B 解决了什么问题？',
        ans: 'A55（CPU0–3）吸收收流与 MQTT 等 I/O 干扰，A76（CPU4–7，独占 512KB L2 + 双 NEON）承载推理与输出，同时加 --rt-prio 20（SCHED_FIFO）。仅绑核的 B 仍被普通后台切换抢出 512.76 ms 尖峰，FIFO 的微秒抢占与无时间片剥夺将最高路 P99 从 170.5 压至 161.5 ms（Max 278.5 ms）。',
        why: '考察 Linux 异构大小核硬件分工与 CFS vs SCHED_FIFO 尾延迟本质'
      },
      {
        stage: '第 5 问 · 12h 零泄漏铁证',
        ask: '脱离 SSH 跑 12 小时后，怎么从内存与句柄曲线严谨证明“零泄漏”和“无热降频”？',
        ans: '12h 累计 2,592,094 帧（60.0003 FPS，仅差 16 帧）、89,955 条 MQTT 100% 校验：4 号机 RSS 第 5–12 小时中位数严格锁死在 126,948 KiB（FD 恒 179），1N 恒 29,228 KiB（FD 恒 22），4 号机 SoC 最高 41.6°C（0 次触 75°C）；叠加双板 ASan/TSan Rel/ASan 19/19 全绿与 live FD 3→6 溯源，形成闭合证据链。',
        why: '考察长稳拷机异常排查与严谨统计口径'
      }
    ]
  },
  {
    id: 'quant',
    num: '链路 5',
    title: '端侧量化与驱动链',
    subtitle: '9 输出拆头与 want_float=0 → PTQ 掉点与 per-channel 收益 → DMC/NPU 扫频归因 → IMX415 DTS/Media/3A 闭环',
    sectionTarget: 'm6-quant',
    tabTarget: 'm6-pareto',
    steps: [
      {
        stage: '第 1 问 · 9 输出与 want_float',
        ask: 'YOLOv8 为什么要砍掉 Detect 后端导出 9 路张量？want_float=0 为何省去近一半输出耗时？',
        ans: '保留 DFL/Softmax/NMS 会迫使 NPU 回退低效标量或失去硬件定点优化；导出 3 尺度 boxes/scores/score_sum 9 路张量后可纯 C++17 INT8 早筛+NEON 解码。而在 M6 实测发现混合/FP16 默认 want_float=1 会由 Runtime 整张量扩宽为 FP32（4.87 MB），切到 want_float=0 按需转浮点后 output_ms 净省 36.9%–49.3%（IoU 1.000000）。',
        why: '考察端侧算子边界划分与 SDK 张量扩宽底层成本'
      },
      {
        stage: '第 2 问 · PTQ 掉点与粒度',
        ask: 'COCO 500 图零泄漏评测中，为什么 per-channel 胜出 +1.015 pp 而混合精度却失效？',
        ans: 'M2 INT8 整体仅掉 0.5625 pp（38.061%→37.498%，但 parking meter 等长尾类掉 11.65 pp）。100 图扫频证明 channel（37.466%）独立拟合卷积核尺度比 layer（36.452%）高 +1.015 pp 且延迟持平；而末端混合精度因前端累积误差与新增 exDataConvert+FP32 扩宽反不如纯 INT8 且掉至 90 FPS，故在 1.3× 预算内诚实保留 9.20× 加速的 M2 INT8。',
        why: '考察穿透均值看长尾、PTQ 物理机制与拒绝低 ROI 调参的判断力'
      },
      {
        stage: '第 3 问 · 双扫频访存归因',
        ask: '怎么靠实验定量分辨模型到底卡 DDR 带宽还是 NPU 算力？',
        ans: '正交扫频 + RKNN_QUERY_PERF_DETAIL：DMC 528→1848 MHz 让 FP16 run_ms 降 −54.36%（70.73% 偏访存，因 Conv 与 exSwish 未融合切出 158 行）；INT8 融合为 ConvExSwish（98 行）随 NPU 300→1000 MHz 降 −60.51%，证明单核偏算力——但三核并发时 DMC 仍把吞吐拉升 +59.95% 暴露统一内存争用。',
        why: '考察 Roofline 算术强度与系统级调频对照验证能力'
      },
      {
        stage: '第 4 问 · IMX415 驱动全栈',
        ask: '1N 上 IMX415 的实际驱动链是什么？lsmod 看不见与出图偏绿全黑怎么依次排查？',
        ans: '1N 为内置驱动（modinfo 报 builtin），live DTS 双向解析证实仅启用 2-lane CSI-2 → csi2-dphy0 → rkisp_mainpath（rkcif disabled）。排查从 I2C1(0x1a) ID 0xe0 → v4l2_async_notifier → media-ctl 链路 pad 尺寸与 RAW10 格式 → 检查 rkaiq_3A.service 加载 /etc/iqfiles/*.json 与日志 first params buf queue 确认 3A 闭环生效，最终由 V4l2Camera 导出 1-plane NV12 送 MPP。',
        why: '考察 Linux V4L2/Media Controller/ISP 3A 全栈驱动贯通能力'
      }
    ]
  },
  {
    id: 'singleboard',
    num: '链路 6',
    title: '单板算子·大模型与异构QoS链',
    subtitle: 'NC1HWC2 零拷贝 NEON → 6-out 图手术 & CLIP hyb_norm → vdotq_s32 Roofline → SCM_RIGHTS IPC → RKLLM 访存瓶颈 → Perfetto & EWMA QoS',
    sectionTarget: 'm7-zerocopy',
    tabTarget: 'm7-det',
    steps: [
      {
        stage: '第 1 问 · NC1HWC2 零拷贝陷阱',
        ask: 'M7 去掉 rknn_outputs_get 后为什么标量直读反而慢了 12.4 ms，NEON 如何反转？',
        ans: 'INT8 ReduceSum 量化底噪使 8036/8400（95.7%）锚点穿透预筛，标量跨步离散读 NC1HWC2 导致 post_p50 飙至 16.717 ms；改用 vld1q_s8 抓 c2=16 连续通道块 + vmaxvq_s8 压至 1.415 ms，3 核达 152.482 FPS（CPU −33.0 pp），1080P 回放 135.354 FPS。',
        why: '考察 NPU 原生内存排布、Cache 局部性与 ARMv8.2 SIMD 归约'
      },
      {
        stage: '第 2 问 · 图手术与 ViT 量化',
        ask: '为什么 ReduceMax 改写不能用而 6-out 最优？CLIP 散点 hybrid 为何反跌？',
        ans: 'ReduceMax(axis=1) 触发 NPU→CPU 回退，3 核暴跌至 96.310 FPS；裁剪 3 个分支做 6 输出纯 NPU + 5×vld1q_s8 冲至 158.227 FPS（CPU 60.300%）。CLIP-ViT 散点固定 26 层切出 INT8↔FP16 重量化边界使 cos_mean 跌至 0.7733；系统锁定全部 24 个 LayerNorm + 投影（28 层 hyb_norm）恢复 R@1_i8dot=73.6%（COCO 1k 校后）。',
        why: '考察 NPU 算子回退边界与 Transformer 混合量化拓扑规律'
      },
      {
        stage: '第 3 问 · DotProd DDR Roofline',
        ask: '512 维向量库 M=50,000 时 vdotq_s32 为何恰好快 3.81×？',
        ans: '超出 Cache 后算术强度仅 2 FLOP/elem，卡死 ~14.4–15.0 GB/s DDR 访存瓶颈；INT8 每向量 516 B 相对 FP32 2048 B 近似 1/4（24.60 vs 97.66 MiB），同带宽下延迟从 6840.28 µs 压至 1793.12 µs（12.80× vs 标量）。',
        why: '考察第一性原理 Roofline 访存瓶颈验证与 SIMD 定点点积'
      },
      {
        stage: '第 4 问 · 跨进程 dma-buf IPC',
        ask: '检测与 LLM 分进程时怎么做到 0.393 ms（26.5×–324.1×（HW，已复测））传 1080P NV12 且不野指针？',
        ans: 'AF_UNIX SCM_RIGHTS 传递 dma-buf fd（配 MSG_CMSG_CLOEXEC 与 64B POD 头），内核让接收方 fd 指向同一 struct file（引用计数保活，copied_bytes=0）；读取前做 DMA_BUF_IOCTL_SYNC 失效 Cache，并把逐比特 CRC32 分离到 warmup 防止掩盖真实 IPC 延迟。',
        why: '考察 Linux 内核句柄传递、DMA 一致性与跨进程生命周期'
      },
      {
        stage: '第 5 问 · RKLLM 访存瓶颈',
        ask: '怎么实证 Qwen2.5-1.5B Decode 卡在 LPDDR4X 而不是 NPU？G128 为何更慢？',
        ans: 'DMC 1848 MHz 下 NPU 700→1000 MHz Decode 仅 +1.54%，实测有效带宽锁定 15.84 GB/s（100 Hz DMC 实测）（理论峰值的 67%）；NPU 300 MHz 则跌回算力受限（5.825 tok/s）。G128 体积仅 +9.11% 但细粒度反量化打断流水，Prefill 跌 45–52%、Decode 跌 24–26%。',
        why: '考察端侧大模型能效拐点与量化算子硬件亲和性'
      },
      {
        stage: '第 6 问 · 无锁观测与异构 QoS',
        ask: '同板跑 60 FPS + 1.5B LLM 时如何做到 0 竞态观测与 3.0×（policy_b） 降超时率？',
        ans: 'FlightRecorder 用 alignas(64) + CAS 抢占奇数写态 + 6×atomic<uint64_t> 修复 TSan 回绕竞态；ev_probe 分频把 /proc/stat（220.1 µs）降至 5 Hz，50 Hz 独立开销仅 0.7332%。初版单次测得 policy_c_adaptive 降 miss25 3.0×（policy_b），但经 M11 5×重复+Holm 校正后真正显著的是核分区 policy_b（89.5%→29.5%，p_holm=3.5e-5），token 限流无显著改善（详见链路 7）。',
        why: '考察无锁并发原语、系统 profiling 与异构 SoC 软硬边界判断'
      }
    ]
  },
  {
    id: 'm11m12',
    num: '链路 7',
    title: '科学复测·内核归因与多模态网关链',
    subtitle: '5×重复+Holm 纠偏 → uncached 三级实证 → 100 Hz DMC 交叉 → 94k ftrace 全量归因 → YAML 多模态网关与 30m 长测',
    sectionTarget: 'm11-closeout',
    tabTarget: 'm11-corrections',
    steps: [
      {
        stage: '第 1 问 · 统计推翻噪声',
        ask: 'M11 扩样本和 5× 重复后，推翻了哪些 M8–M10 初版结论？',
        ans: '① CLIP 扩至 COCO 1k + Bootstrap 后 hyb_norm 较 i8 仅 +0.6~0.7 pp（CI 重叠）；② QoS 5× 重复 + Holm 校正后真正显著的是核分区 policy_b（89.5%→29.5%, p_holm=3.5e-5），policy_c_adaptive（31.4%）无显著差异（p_holm=1.0）。',
        why: '考察实验严谨性、多重比较校正与诚实复盘能力'
      },
      {
        stage: '第 2 问 · IPC 与 uncached',
        ask: '为什么作废 26.5×–324.1×（HW，已复测）？什么时候零拷贝快 324×、什么时候只快 1.3×？',
        ans: '统一以同源 shm_memcpy 为基线：硬件消费者所有权传递快 26.5×–324.1×（冷 miss 0.062 ms），CPU 全 Y 读仅快 1.27×–1.34×。经源码/smaps io/bufinfo 三级实证 MPP 输出为 system-uncached（CPU 读仅 1.355 GB/s）。',
        why: '考察消费端访存模型与 Linux DMA-BUF 缓存属性排查'
      },
      {
        stage: '第 3 问 · NPU 路径 vs DRAM',
        ask: '如何用 100 Hz DMC 采样证明 LLM decode 瓶颈在 NPU 侧访存通路而不是 DRAM？',
        ans: '同频 DMC=1848 MHz 下 4×A76 扫库实测达 24.31–25.11 GB/s（82–85% DMC），而 A5 LLM decode 仅 15.84 GB/s（53.6% DMC）；且 .rkllm 主体权重段 1.565G + KV 0.012G 与 1.624 GB/tok 间余 0.047 GB/tok 未归因残差。',
        why: '考察对照实验设计、硬件计数器交叉校验与边界表述严谨性'
      },
      {
        stage: '第 4 问 · 全量 ftrace 与 LRU',
        ask: '如何修复 OpenCL fd 复用 bug，并用全量 ftrace 纠正 excess_npu 9.261 ms（94,402 条全量 ftrace） 表述？',
        ans: 'DMA-BUF 缓存 key 改 fstat (st_dev, st_ino) 有界 LRU + release_dmabuf()（冷导入 0.238 ms）；全量解析 94,402 行 ftrace（注明 Perfetto 仅合 40k/94k）覆盖 25/25 miss25 帧：超额 NPU 等待 p50/p90=9.26/14.01 ms，RUNNABLE 仅 0.32/0.39 ms。',
        why: '考察内核 fd 语义、底层跟踪分析与严谨因果归因'
      },
      {
        stage: '第 5 问 · 多模态网关架构',
        ask: 'M12 如何串联全链路并规避 uncached 读、FD 泄漏与无增量 LLM 开销？',
        ans: 'fork 隔离 + SCM_RIGHTS 38 µs + RGA3 ROI 裁剪（23/24）后立即发 ACK；9 段打点拆透 pipe_e2e=41.47 ms（-bf 0 单帧 16.7 + NPU 18.2 + enc_pub 4.5 ms）；ss/strace 证实退出 4 个 FD 全是进程级单例；10 条 LLM 抽样无增量且有幻觉，默认设可选（98.75 ms, 40.4×）。',
        why: '考察端到端系统工程集成、性能拆解与 AI 落地 ROI 判断'
      },
      {
        stage: '第 6 问 · 干扰检索与 30m 长测',
        ask: '如何在真实口径下验收检索准确率与 30 分钟稳定性？',
        ans: '混入 500 张互斥 COCO 干扰图（库总量 524）后 Top-5 为 50.00%（327.24 µs），揭示纯 24 库高估；30m 长测跑满 108,807 帧（60.004 FPS）、494/494 事件零丢零错、child_fds 恒 24（Δ=0）、parent_rss +11.6 MiB（含 9.13 MiB 延迟 vector），SOAK_SIGINT_EXIT=0、Release/ASan 19/19、TSan 11/11。',
        why: '考察产品级验收标准、诚实披露短板与稳定性证明链'
      }
    ]
  }
];

function jumpToTarget(sectionId, tabName) {
  if (typeof window !== 'undefined' && typeof window.__docJump === 'function') {
    window.__docJump(sectionId, tabName);
    return;
  }
  if (tabName && typeof document.querySelector === 'function') {
    const tabBtn = document.querySelector(`.tab[data-tab="${tabName}"]`);
    if (tabBtn) {
      tabBtn.click();
    }
  }
  const target = sectionId ? document.getElementById(sectionId) : null;
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function initResumeAnchors() {
  const buttons = document.querySelectorAll('[data-jump-section]');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      jumpToTarget(btn.dataset.jumpSection, btn.dataset.jumpTab || '');
    });
  });
}

function initDeepDiveChains() {
  const container = document.getElementById('deepDiveChains');
  if (!container) {
    return;
  }

  let activeChainId = deepDiveChains[0].id;

  function renderChain() {
    const chain = deepDiveChains.find((c) => c.id === activeChainId) || deepDiveChains[0];
    const totalSteps = deepDiveChains.reduce((acc, c) => acc + c.steps.length, 0);
    container.innerHTML = `
      <div class="panel-header" style="margin-bottom: 6px;">
        <div>
          <h3>${deepDiveChains.length} 条大厂“一问到底”连环追问树（按技术深挖路径记忆）</h3>
          <p>面试官通常从简历一个点顺藤摸瓜连追 4–6 问；选定一条链路即可串起完整底层逻辑与应答节奏</p>
        </div>
        <span class="status-pill status-done">${deepDiveChains.length} 条主链 · ${totalSteps} 个关键追问节点</span>
      </div>

      <div class="chain-selector" role="tablist" aria-label="面试连环追问链切换">
        ${deepDiveChains
          .map(
            (c) => `
          <button type="button" class="chain-btn ${c.id === chain.id ? 'active' : ''}" role="tab" aria-selected="${c.id === chain.id}" data-chain-tab="${c.id}">
            <span class="chain-btn-num">${escapeHtml(c.num)} · ${c.steps.length} 问</span>
            <div class="chain-btn-title">${escapeHtml(c.title)}</div>
          </button>
        `
          )
          .join('')}
      </div>

      <div class="chain-detail-box">
        <div class="chain-detail-head">
          <div>
            <h4>${escapeHtml(chain.num)}：${escapeHtml(chain.title)}</h4>
            <p style="margin: 3px 0 0; font-size: 12.5px; color: var(--muted);">${escapeHtml(chain.subtitle)}</p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="arch-inspector-btn" data-chain-filter="${escapeHtml(chain.id)}">
              下方展开本链完整题卡 ↓
            </button>
            <button type="button" class="arch-inspector-btn" data-chain-jump-sec="${escapeHtml(chain.sectionTarget)}" data-chain-jump-tab="${escapeHtml(chain.tabTarget)}">
              跳转对应专题原理图 →
            </button>
          </div>
        </div>

        <div class="chain-steps-list">
          ${chain.steps
            .map(
              (s) => `
            <article class="chain-step-card">
              <div class="chain-step-top">
                <span class="chain-step-badge">${escapeHtml(s.stage)}</span>
              </div>
              <div class="chain-step-ask">${escapeHtml(s.ask)}</div>
              <p class="chain-step-ans">${escapeHtml(s.ans)}</p>
              <div class="chain-step-why">💡 ${escapeHtml(s.why)}</div>
            </article>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-chain-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeChainId = btn.dataset.chainTab;
        renderChain();
      });
    });

    container.querySelectorAll('[data-chain-filter]').forEach((filterBtn) => {
      filterBtn.addEventListener('click', () => {
        if (typeof document.querySelector === 'function') {
          const resetDomainBtn = document.querySelector('#filterBar [data-filter="all"]');
          if (resetDomainBtn) {
            resetDomainBtn.click();
          }
          const targetBtn = document.querySelector(`#chainFilterBar [data-chain-filter-btn="${filterBtn.dataset.chainFilter}"]`);
          if (targetBtn) {
            targetBtn.click();
          }
        }
        const qa = document.getElementById('qaList');
        if (qa) {
          qa.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    container.querySelectorAll('[data-chain-jump-sec]').forEach((jumpSecBtn) => {
      jumpSecBtn.addEventListener('click', () => {
        jumpToTarget(jumpSecBtn.dataset.chainJumpSec, jumpSecBtn.dataset.chainJumpTab);
      });
    });
  }

  renderChain();
}

function updateMasteryCount() {
  const el = document.getElementById('masteryCount');
  el.textContent = `${mastered.size} / ${interviewQuestions.length}`;
}

function renderQuestions() {
  const list = document.getElementById('qaList');
  const filtered = interviewQuestions.filter((q) => {
    const matchCategory = currentFilter === 'all' || q.category === currentFilter;
    const matchChain = currentChain === 'all' || getQuestionChain(q.id) === currentChain;
    return matchCategory && matchChain;
  });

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
  const domainBar = document.getElementById('filterBar');
  if (domainBar) {
    const buttons = domainBar.querySelectorAll('.filter-btn');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.filter || 'all';
        buttons.forEach((b) => b.classList.toggle('active', b === btn));
        renderQuestions();
      });
    });
  }

  const chainBar = document.getElementById('chainFilterBar');
  if (chainBar) {
    const chainButtons = chainBar.querySelectorAll('[data-chain-filter-btn]');
    chainButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentChain = btn.dataset.chainFilterBtn || 'all';
        chainButtons.forEach((b) => b.classList.toggle('active', b === btn));
        renderQuestions();
      });
    });
  }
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
    layerName: 'Layer 4 · 离线压测、基准与评测工具',
    layerClass: 'is-pure',
    title: 'ev_infer_demo (+ ev_eval · capture_demo) — 离线基准与 COCO 评测二进制',
    subtitle: 'CMake 可执行目标 (EXECUTABLE) · 全仓唯一允许链接 OpenCV 的压测/评测/校验程序',
    cmakeDeps: ['LINK: ev_preprocess', 'LINK: ev_inference', 'LINK: ${OpenCV_LIBS} (唯一 OpenCV 用户)'],
    files: 'src/inference/infer_demo.cpp, src/inference/eval_main.cpp, src/capture/capture_demo.cpp',
    symbols: 'main(), RgaProcessor::letterbox_rgb_to_rgb(), cv::setNumThreads(0), 3核 NpuPool 压测与 COCO ev_eval',
    why: '把 OpenCV 读图/画框限制在独立 demo 与 ev_eval 工具中（ev_eval 调 cv::setNumThreads(0) 通过 ASan/LSan 零泄漏），既跑通 120.245 FPS 三核基准、H1 50/50 探针与 M6 500 张 COCO 量化评估，又保证主网关 edge_vision 零 OpenCV 依赖。',
    snippetTitle: 'CMakeLists.txt 评测与工具隔离声明',
    snippet: `# 全仓只有 demo 与 ev_eval 允许链接 OpenCV，避免重依赖污染 edge_vision 主网关:
add_executable(ev_infer_demo src/inference/infer_demo.cpp)
target_link_libraries(ev_infer_demo PRIVATE ev_preprocess ev_inference \${OpenCV_LIBS})
add_executable(ev_eval src/inference/eval_main.cpp)
target_link_libraries(ev_eval PRIVATE ev_preprocess ev_inference \${OpenCV_LIBS})`
  },
  tests_scripts: {
    layerName: 'Layer 4 · 离线单测、长测与量化运维脚本',
    layerClass: 'is-pure',
    title: '11 套 CTest + M5/M6 运维与量化脚本 (M0–M6 全绿验证体系)',
    subtitle: '纯 C++17 Layer 2/1 测试集 (可开 ASan/TSan) + 12h 拷机与 M6 COCO/Toolkit2/扫频脚本',
    cmakeDeps: ['TEST TARGET: 11 CTest (含 test_postprocess · test_stream_tuning)', 'LINK: 仅 Layer 2 + Layer 1 (无板端 SDK)'],
    files: 'tests/test_*.cpp, scripts/m5_12h_soak.py, scripts/m6_{quant_sweep,plot_pareto,run_part_c,eval_onnx,coco_score}.py',
    symbols: 'CTest 11/11 (ASan/TSan 零竞争), m5_12h_soak.py, m6_quant_sweep.py (16 组扫描), m6_run_part_c.py',
    why: '把并发队列、保序器、字节追踪与后处理（含 M6 新增低阈值 score_sum 与 1px RGA 逆映射测试）全部收入 Layer 2/1，双板 6 轮 Release/ASan/TSan 稳定 Rel/ASan 19/19 全绿；M6 进一步自动化 16 组 Toolkit2 转换、DMC/NPU 扫频与 sysfs 恢复。',
    snippetTitle: '离线 Sanitizers + M5/M6 全流程验证边界',
    snippet: `# 1) 纯 C++17 核心层零硬件依赖直接跑 19/19 CTest (含 test_postprocess & test_stream_tuning)
ctest --output-on-failure   # 双板 Release / ASan / Full TSan 全部 Rel/ASan 19/19 全绿

# 2) M5 12h 跨夜 (2,592,094 帧 / 89,955 MQTT) + M6 量化精度/带宽 (COCO 500 图 / 16 组 / DMC-NPU 扫频)`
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
    layerName: 'Layer 2 · 纯 C++17 核心引擎 (19/19 CTest)',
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

if (!window.EV_PORTAL_V2) {
  initNavDropdown();
  renderMilestones();
  initCodeArch();
  initCaptureStepper();
  initRgaStepper();
  initResumeAnchors();
  initDeepDiveChains();
  initFilters();
  renderQuestions();
}
initArchInspector();
renderEdgeAiFramework();
initTabs();

const journeyModes = {
  dataflow: {
    label: '数据流模式',
    banner:
      '<strong>当前视角 · 数据流模式：</strong>追踪图像像素格式演进（<code>RAW10 3864×2192 → NV12 1920×1080 → H.264 4.88M → DRM NV12(1088) → RGB640 + NV12 OSD</code>）、载体形态及跨板边界。',
    borderColor: '#2563eb'
  },
  thread: {
    label: '线程调度模式',
    banner:
      '<strong>当前视角 · 线程调度模式：</strong>展示每个阶段归属设备、进程与线程名，以及 M5 Config C 的大小核分工（<code>A55 CPU0–3</code> 收流/MQTT vs <code>A76 CPU4–7 + SCHED_FIFO 20</code> 推理/输出）。',
    borderColor: '#7c3aed'
  },
  memory: {
    label: '内存所有权模式',
    banner:
      '<strong>当前视角 · 内存所有权模式：</strong>透视物理页归属、C++17 RAII 句柄（<code>Aliasing shared_ptr</code> / <code>Lease</code> / <code>weight_owner</code>）、DPB 保护与锁外释放时机。',
    borderColor: '#0d9488'
  },
  dmabuf: {
    label: 'DMA-BUF 生命周期模式',
    banner:
      '<strong>当前视角 · DMA-BUF 生命周期模式：</strong>跟踪物理内存三形态切换（<code>EXPBUF dma_fd</code> → <code>EXT_DMA</code> / <code>from_fd</code> → <code>virt_addr + IOCTL_SYNC</code> → <code>QBUF/回池</code>）与 Cache 一致性防线。',
    borderColor: '#059669'
  },
  perf: {
    label: '性能耗时模式',
    banner:
      '<strong>当前视角 · 性能耗时模式：</strong>标出各阶段实测耗时（M3 Part C <code>P50/P99</code> 与 M4/M5 <code>60 FPS</code>）及主要热点（RGA <code>1.99ms</code>、NEON <code>2.10ms</code>、OSD <code>0.5ms</code>、<code>h264_nal_types 35.37%</code>）。',
    borderColor: '#d97706'
  },
  fault: {
    label: '异常处理模式',
    banner:
      '<strong>当前视角 · 异常处理模式：</strong>揭秘短帧丢弃、<code>-EPIPE</code> 校验、断连 3s 重建、<code>in_flight≤4</code> 逐路背压、<code>window_=3</code> 防死等与 <code>12s 停源 / 18.2s 停 Broker</code> 隔离。',
    borderColor: '#dc2626'
  }
};

const journeyNodes = [
  {
    id: 'imx415',
    step: '01',
    short: 'IMX415',
    title: '① IMX415 物理传感器（野火 8MP CMOS）',
    role: '光学采集与 RAW10 曝光输出（仅受 I2C1 控制，不碰 DDR 帧内存）',
    device: '鲁班猫 1N（RK3566 · I2C1 总线 1-001a）',
    process: 'Linux 内核（CONFIG_VIDEO_IMX415=y，built-in 驱动）',
    thread: '传感器硬件行场扫描（由 imx415_s_stream(1) 触发 0x3000=0 退出待机）',
    inFormat: '自然光成像 + 37.125 MHz xvclk 时钟 + I2C1 100 kHz 控制指令',
    outFormat: 'SGBRG10_1X10（10-bit RAW Bayer，sensor pad 实读 3864×2192 @ 15 FPS）',
    carrier: 'CMOS 光电 ADC 数字行像素流（仅内部行 FIFO）',
    owner: 'Sensor 片上硬件寄存器（完全不分配系统内存或 vb2 缓冲）',
    copyStatus: '0 次内存拷贝（仅 I2C 写曝光/增益/VTS 控制寄存器）',
    syncMethod: 'VTS/HTS 硬件行场时序（2192 + vblank 58 = 2250）+ rkaiq 曝光反馈',
    releaseTiming: 'imx415_s_stream(0) 写 0x3000=1 进 standby，pm_runtime_put() 空闲下电',
    source: 'drivers/media/i2c/imx415.c（imx415_probe / imx415_s_stream / imx415_set_ctrl）· docs/IMX415_DRIVER_NOTES.md',
    latency: '15 FPS 标称帧周期 66.67 ms/帧（Pad 实读 @10000/150000）',
    qa: '面试追问：Sensor 驱动到底管什么、不管什么？',
    qaAns:
      'Sensor 驱动只管「通过 I2C 写初始化表与动态曝光/增益 + 用 v4l2_subdev_pad_ops 声明 RAW10 MBus 格式」，既不理解 NV12，也绝不碰 DMA 引擎与 vb2_queue 缓冲分配。',
    modeSub: {
      dataflow: 'RAW10 3864×2192',
      thread: 'Kernel · I2C 1-001a',
      memory: '无 DDR 占用',
      dmabuf: '未进入 DDR 缓冲',
      perf: '15 FPS · 66.7ms/帧',
      fault: '无应答→I2C NACK'
    },
    modeNotes: {
      dataflow: '原始光学信号在传感器内完成 10-bit ADC，输出未去马赛克的 SGBRG10_1X10 Bayer 原始阵列。',
      thread: '由内核内置 imx415 驱动响应 I2C 控制（lsmod 不可见，须查 /sbin/modinfo imx415 呈 builtin）。',
      memory: 'Sensor 层仅有片上极小行 FIFO，不向内核 vb2 或 CMA/IOMMU 申请帧存。',
      dmabuf: '此节点尚未产生 DMA-BUF 或 dma_fd；物理 DDR 帧缓冲要等到 ISP 后端写入时才创建。',
      perf: '实板 vblank=58、VTS=2250、LINK_FREQ=446 MHz、PIXEL_RATE=178.4 MHz，严格输出 15 FPS。',
      fault: '若 i2cdetect 见 "--" 多为供电/时钟/RST 极性写反；I2C 查 Chip ID 0x311a 必须等于 0xe0。'
    }
  },
  {
    id: 'mipi_csi2',
    step: '02',
    short: 'MIPI CSI-2',
    title: '② MIPI CSI-2 2-Lane 高速接收（D-PHY + CSI）',
    role: '物理层差分时钟恢复 + 协议解包还原 RAW10 像素总线',
    device: '鲁班猫 1N（RK3566：/csi2-dphy0 + rkisp-csi-subdev）',
    process: 'Linux 内核（subdev2: rockchip-csi2-dphy0 → subdev1: rkisp-csi-subdev）',
    thread: '纯硬件物理接收解包（PHY 时钟采样 + 协议层 SOF/EOF 识别）',
    inFormat: '1.2V 高速差分串行信号（data-lanes = <1 2>，实测约 892 Mbps/lane）',
    outFormat: '并行还原的 SGBRG10_1X10 像素流（送入 rkisp-isp-subdev）',
    carrier: 'MIPI CSI-2 D-PHY 差分电平与 CSI 协议长/短数据包',
    owner: 'D-PHY / CSI 硬件内部流式 FIFO（无 DDR 缓冲区）',
    copyStatus: '0 次内存拷贝（纯硬件串并转换与协议解包）',
    syncMethod: 'Media Controller 拓扑校验 + OF Graph 双向 remote-endpoint 绑定 + SOF/EOF 包同步',
    releaseTiming: 'VIDIOC_STREAMOFF 按接收端→发送端顺序停流，D-PHY 进入低功耗 LP 状态',
    source: 'DTS /csi2-dphy0 (0xd4/0x7d) & drivers/media/platform/rockchip/isp/ · IMX415_DRIVER_NOTES.md',
    latency: '硬件流式穿透传输（约 892 Mbps/lane 实时串并解包）',
    qa: '面试追问：1N 设备树和 D-PHY 最容易踩什么硬伤？',
    qaAns:
      '参考驱动模式表同时含 2-lane 与 4-lane，但野火模组到 1N 只接了 2 条数据线；imx415 与 csi2-dphy0 两端 DTS 必须同时写死 data-lanes = <1 2>，且不可误查已 disabled 的 /rkcif_mipi_lvds 支路。',
    modeSub: {
      dataflow: '2-lane 892Mbps',
      thread: 'Kernel · DPHY0/CSI',
      memory: '流式传输无 DDR',
      dmabuf: '硬件总线未写 DDR',
      perf: 'Link 446 MHz',
      fault: 'Pad不齐→-EPIPE'
    },
    modeNotes: {
      dataflow: '将两路 892 Mbps/lane 高速差分信号实时解包还原成并行 Bayer 帧。',
      thread: '内核靠 v4l2_async_notifier 在总线探测顺序不确定时完成 imx415 ↔ dphy0 ↔ rkisp 绑定。',
      memory: '纯高速透传通道，内部仅存极短 PHY/CSI 缓冲，不占用应用或 DDR 帧池。',
      dmabuf: '尚在 SoC 内部像素总线流动，还未落盘到 DMA-BUF 物理页。',
      perf: 'MIPI 速率按 446MHz DDR × 2 × 2 ÷ 10 计算，硬件零延迟损耗。',
      fault: '上下游 Pad 分辨率/Bayer 码有任意一级不匹配，STREAMON 立即返回 -EPIPE。'
    }
  },
  {
    id: 'isp',
    step: '03',
    short: 'ISP (3A)',
    title: '③ 瑞芯微硬件 ISP & 3A 反馈闭环（rkisp + rkaiq）',
    role: 'RAW10 去马赛克/BLC/AWB/缩放 + DMA 直接写 DDR',
    device: '鲁班猫 1N（RK3566：/rkisp@fdff0000 /dev/media0）',
    process: '内核 rkisp-isp-subdev（subdev0）+ 用户态守护进程 rkaiq_3A_server',
    thread: 'ISP 硬件流水线 + rkaiq_3A_server（/etc/init.d/rkaiq_3A.sh 拉起，PID 常驻）',
    inFormat: 'SGBRG10_1X10（3864×2192，ISP 内先 Crop (12,16)/3840×2160）',
    outFormat: 'YUYV8_2X8 → rkisp_mainpath (/dev/video0) 缩放为 1920×1080 全量程 NV12',
    carrier: '像素直写 DDR + /dev/video8（statistics）上报与 /dev/video9（params）参数下发',
    owner: 'ISP DMA 将像素直接写向 vb2 分配的物理 DDR（Active / Shadow 双寄存器接力）',
    copyStatus: '0 次 CPU 拷贝（硬件 ISP 处理 + 硬件 DMA 写入 DDR）',
    syncMethod: 'Active + Shadow 乒乓切换；写满一帧触发 EOF 硬中断 → vb2_buffer_done(DONE) 唤醒 poll()',
    releaseTiming: 'EOF 中断将完成帧从 vb2 queued_list 移入 done_list；若队列扣空则切 dummy buffer 扔帧',
    source: 'rkisp 驱动 (dev/video0,8,9) & /etc/iqfiles/imx415_CMK-OT1522-FG3_CS-P1150-IRC-8M-FAU.json',
    latency: '与 15 FPS 曝光节拍同步实时输出 1080P 连续 NV12（3,110,400 B）',
    qa: '面试追问：为什么刚点亮摄像头常偏绿/全黑？如何验证 3A 闭环已工作？',
    qaAns:
      'IMX415 输出绿色占 50% 的 RAW Bayer，必须先在 RAW 域做黑电平(BLC)再 Demosaic、AWB；需确认 rkaiq_3A_server 加载对应模组 IQ JSON 且 dmesg 出现 first params buf queue、controls 曝光增益随光线跳变。',
    modeSub: {
      dataflow: 'RAW→1080P NV12',
      thread: 'ISP+rkaiq_3A',
      memory: 'Active/Shadow DMA',
      dmabuf: '首次写入 DDR 物理页',
      perf: '15FPS 同步完成',
      fault: '缺队列→dummy扔帧'
    },
    modeNotes: {
      dataflow: 'ISP 先裁剪 3840×2160，经过 BLC→Demosaic→AWB→CCM→缩放，从 /dev/video0 吐出连续 1-plane NV12。',
      thread: 'rkaiq_3A_server 独立于采流进程运行在用户态，经 video8/video9 与 I2C 闭环调参。',
      memory: 'vb2 先预留 queued_list 物理地址进 Shadow 寄存器；ISP EOF 中断瞬间交接所有权到 done_list。',
      dmabuf: '这是物理 DDR 帧诞生之地！内核 dma_sync_sg_for_cpu/device 自动维护这里与 CPU 的缓存一致性。',
      perf: '全硬件管线，15 FPS 连续出帧 CPU 无需触碰任何 RAW 像素。',
      fault: '如果用户态没在 STREAMON 前填满 queued_list，ISP 只能落回 dummy buffer 悄悄丢帧；无 3A 则画面偏绿。'
    }
  },
  {
    id: 'v4l2_dmabuf',
    step: '04',
    short: 'V4L2/DMA-BUF',
    title: '④ V4L2 Buffer & DMA-BUF FD（V4l2Camera + BoundedQueue）',
    role: 'DQBUF 领帧 + EXPBUF 导 fd + Aliasing shared_ptr 跨线程零拷贝排队',
    device: '鲁班猫 1N（RK3566 · 用户空间 /dev/video0）',
    process: 'ev_ipc（src/ipc/ipc_main.cpp）',
    thread: 'ev_ipc producer 采集线程（std::async(std::launch::async)）+ BoundedQueue',
    inFormat: 'vb2 MPLANE NV12 MMAP 队列（num_planes = 1，4 块内核缓冲）',
    outFormat: 'std::shared_ptr<FrameBuffer>（1920×1080 NV12，hor/ver_stride=1920/1080，3,110,400 B）',
    carrier: 'dma_fd（VIDIOC_EXPBUF O_CLOEXEC|O_RDWR）+ mmap virt_addr + Aliasing shared_ptr(HeldFrame)',
    owner: 'V4l2Camera::BufferPool（HeldFrame 强引用保活 BufferPool，release_cb 仅持 weak_ptr）',
    copyStatus: '0 次 CPU 拷贝（V4L2_MEMORY_MMAP 零 copy_to_user + 队列仅 move 16B 控制块指针）',
    syncMethod: '::poll(video_fd, wake_fd) 支持 eventfd 毫秒唤醒；BoundedQueue(cap = 4-2 = 2, DropOldest)',
    releaseTiming: '下游 MPP 编完释放最后一份 shared_ptr → 回调 return_buffer_locked → 仍在开流则调 QBUF 归还内核；析构逆序 close(dma_fd)→munmap→close(fd)',
    source: 'src/capture/v4l2_camera.cpp (BufferPool, BufferRequest, grab) & src/common/bounded_queue.hpp',
    latency: '1N 实机稳定 14.99–15.01 FPS（0 丢帧）；收到 SIGINT/SIGTERM 停机仅 ~27 ms 退出',
    qa: '面试追问：为何 BoundedQueue 用 list::splice 锁外析构？为何 MPLANE BufferRequest 要禁拷贝？',
    qaAns:
      '① 队列满淘汰旧帧时若在持锁状态下析构 shared_ptr，恰逢末引用会触发 release_cb → QBUF 抢池锁导致锁重入/毛刺；splice 挪出锁外析构彻底根治；② MPLANE 下 m.planes=&plane 自引用，拷贝会悬空！',
    modeSub: {
      dataflow: 'NV12 1-plane',
      thread: 'ev_ipc · producer',
      memory: 'Aliasing 保活池',
      dmabuf: 'EXPBUF 导出 dma_fd',
      perf: '15.0 FPS 0丢帧',
      fault: '短帧→QBUF扔回'
    },
    modeNotes: {
      dataflow: '实测 S_FMT 返回 num_planes=1 的连续 NV12（非 2-plane NV12M），每帧仅 1 次 mmap + 1 个 dma_fd。',
      thread: 'producer 线程循环 ::poll(video_fd, eventfd)，与 consumer 线程经 BoundedQueue 解耦。',
      memory: 'cap = buffer_count - 2 = 2 确保至少 1 块留在内核给 ISP DMA，最多 2 块排队 + 1 块正在消费。',
      dmabuf: 'VIDIOC_EXPBUF 导出的 dma_fd 是跨硬件通行证；若驱动填了 data_offset!=0 则主动置 dma_fd=-1 防错位。',
      perf: '1080p 3.11 MB 像素全程零 memcpy，队列吞吐耗时可忽略（纯指针交换）。',
      fault: 'DQBUF 非阻塞 EAGAIN 正常等待；损坏/短帧立刻 QBUF 还池；STREAMOFF 前置 streaming=false 防退场重入。'
    }
  },
  {
    id: 'mpp_encoder_1n',
    step: '05',
    short: 'MPP Enc (1N)',
    title: '⑤ 1N 端 MPP H.264 硬编码器（MppEncoder）',
    role: 'EXT_DMA 导入 dma_fd 硬压成 5 Mbps H.264 Annex-B（降 CPU 89.7%）',
    device: '鲁班猫 1N（RK3566 VPU 硬件编码核）',
    process: 'ev_ipc（src/ipc/ipc_main.cpp）',
    thread: 'ev_ipc consumer 编码发布线程（encode_frames()）',
    inFormat: '1920×1080 NV12 dma_fd（hor_stride=1920, ver_stride=1080）',
    outFormat: 'H.264 Annex-B H264Packet（CBR ~4.804 Mbps，GOP=15，无 B 帧 bf=0）',
    carrier: '输入端 EXT_DMA 零拷贝导 dma_fd → 输出端拷贝压缩 H264Packet',
    owner: '编码期间持原始 shared_ptr<FrameBuffer>；输出包属 H264Packet (vector<uint8_t>)',
    copyStatus: '输入原始 NV12（3.11 MB）0 次 CPU 像素拷贝；仅将数十 KB 压缩码流包拷出',
    syncMethod: '同步提交并持帧直至取包完成，防 ISP 提前覆写；关闭前调 closelog() 清理 /dev/log',
    releaseTiming: 'MppEncoder::encode() 返回后局部 frame 释放（或 next loop 覆盖），触发 V4L2 QBUF 还池',
    source: 'src/codec/mpp_encoder.cpp（MppEncoder::open, encode）& src/ipc/ipc_main.cpp',
    latency: 'M3 Part B 同源 900 帧实测：平均 20.332 ms/帧，CPU 从软编 144.219% 降至 14.804%（降 89.7%）',
    qa: '面试追问：只传 dma_fd 给 MPP 而不保留 shared_ptr 到编码结束会出什么事？',
    qaAns:
      'fd 引用计数只保底层页不被释放，但不代表 V4L2 不复写！如果提前 QBUF 把槽位还给 rkisp，ISP 下一帧中断会直接覆盖正在编码的内存；必须等 encode() 返回才放开 shared_ptr。',
    modeSub: {
      dataflow: 'NV12→H.264 5M',
      thread: 'ev_ipc · consumer',
      memory: '持帧到encode完',
      dmabuf: 'EXT_DMA 导 fd 终站',
      perf: '20.3ms · 降CPU89.7%',
      fault: '提交败→reset/重建'
    },
    modeNotes: {
      dataflow: '把高达 373 Mbps 的 1080p@15fps NV12 裸流硬件压缩 ~76× 到 4.804 Mbps H.264 Annex-B。',
      thread: '运行在 ev_ipc consumer 线程，若消费队列因异常抛错，立即调 stop() 同步唤醒 producer 退出。',
      memory: '若遇到 data_offset!=0（无 dma_fd）兼容路径，自动回退 mpp_buffer_write(virt_addr)。',
      dmabuf: '这是 1N 侧物理 DDR 零拷贝链路的最后一跳——encode() 一返回，该物理块即经 QBUF 归还摄像头。',
      perf: '900 帧实测耗时 20.332 ms（x264 需 34.012 ms），整板 CPU 仅 14.804%。',
      fault: '编码提交/取包异常时先调 reset()，连续失败则销毁重建 MPP 上下文；退场调 closelog() 使 FD 严格 8→8。'
    }
  },
  {
    id: 'mediamtx_1n',
    step: '06',
    short: 'MediaMTX 1N',
    title: '⑥ 1N MediaMTX 转发 & 千兆直连网络（Ethernet eth0）',
    role: '本机推流解耦 + M4/M5 一真三录供 4 路 + eth0 千兆直连跨板传输',
    device: '鲁班猫 1N (:8554 /cam + /sim1..3) → eth0 (192.168.10.1 ↔ 192.168.10.2)',
    process: '独立 mediamtx 进程 + （M4/M5）3 个 FFmpeg -stream_loop -1 -c:v copy 进程',
    thread: 'ev_ipc RtspPublisher + MediaMTX RTSP/TCP 会话转发协程',
    inFormat: 'H.264 Annex-B TCP 推流（GOP=15，每 IDR 附带 SPS/PPS）',
    outFormat: 'RTSP over TCP（RTP 封装，4.804 Mbps/路，4 路共 ~20 Mbps）',
    carrier: 'TCP Socket 字节流 / 跨板以太网 IP 包',
    owner: 'Linux 内核 TCP 发送缓冲 SKB → 网卡 DMA → 4 号机核态 Socket 接收缓冲',
    copyStatus: '跨物理板卡网络传输（脱离单机共享内存边界，但带宽比裸流压缩了 ~76×）',
    syncMethod: 'RtspPublisher 等带头 IDR 建连/重连；主进程设 SIGPIPE=SIG_IGN 防止对端关闭打死进程',
    releaseTiming: 'TCP 发送确认后释放核态 SKB；推送失败立刻销毁当前 FFmpeg AVFormatContext 会话',
    source: 'src/stream/rtsp_publisher.cpp（open, publish）& scripts/m4_1n_sim_streams.sh',
    latency: '双板 eth0 平均 RTT 仅 0.680 / 0.695 ms（0% 丢包）；M4 供四路期间 1N 整板 CPU 仅 23.381%',
    qa: '面试追问：为何多路供流用「一真三录 (-c:v copy)」？为什么选 RTSP/TCP 而不选 UDP？',
    qaAns:
      '① 1N 单路软编 CPU 就达 144%，用 -c:v copy 复放实景录制 clip 省去编码开销（1N 整板仅 23.4%）且可独立启停 sim2 做故障注入；② UDP 一旦丢分片会导致 H.264 P 帧持续花屏，千兆有线配 RTSP/TCP 稳如磐石。',
    modeSub: {
      dataflow: 'RTSP/TCP ~4.88M',
      thread: '独立 mediamtx 进程',
      memory: '内核 SKB 跨板界',
      dmabuf: '跨板不共享 dma_fd',
      perf: 'RTT 0.68ms · 4路23%CPU',
      fault: '断流等IDR ~3s自愈'
    },
    modeNotes: {
      dataflow: '跨机通信只能走编码后的 H.264 码流；/cam 为实采活体流，/sim1..3 为同源 12s 实景无 B 帧循环。',
      thread: 'MediaMTX 拆成独立进程，分析主程序重启也不掉 :8554 端口监听，并隔离下游客户端慢读。',
      memory: '此处跨越了单机 DDR 边界，进入内核网络协议栈 SKB 缓冲。',
      dmabuf: '物理上已跨主板，不再复用 1N 的 dma_fd（后续由 4 号机硬解重构新的 DRM dma_fd）。',
      perf: '比 Wi-Fi（最高 120ms+ 抖动）稳出两个数量级，支撑 12h 259 万帧近零丢帧。',
      fault: '重启 MediaMTX 实测约 3s 等到下一 IDR 后恢复 15.00 FPS；全进程 ignore SIGPIPE 防 EPIPE 猝死。'
    }
  },
  {
    id: 'ffmpeg_pull',
    step: '07',
    short: 'FFmpeg 拉流',
    title: '⑦ 4 号机 FFmpeg 拉流接入（RtspSource）',
    role: '每路独立 TCP 拉流解析为带时间戳与代际号的 H264Packet',
    device: '鲁班猫 4（RK3588S · M5 Config C 分配至 Cortex-A55 小核 CPU0–3）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: '每路独立收流线程 ev-ingest（ThreadRole::Ingest，共 4 条）',
    inFormat: 'RTSP over TCP（来自 1N :8554/cam 或 /sim1..3）',
    outFormat: '标准 H.264 Annex-B 访问单元 H264Packet（pts_us + session generation）',
    carrier: 'FFmpeg AVPacket → H264Packet（vector<uint8_t>）',
    owner: 'FFmpeg libavformat 解复用器 → C++ 局部 H264Packet',
    copyStatus: 'Socket 接收压缩帧（若源流为 AVCC 格式则做 Annex-B 起始码转换）',
    syncMethod: '独立 avformat interrupt 超时回调 + generation 会话代际递增值，支持瞬间停机打断',
    releaseTiming: 'MppDecoder::submit() 喂完硬件后 H264Packet 局部对象即刻释放',
    source: 'src/stream/rtsp_source.cpp（RtspSource::read, stop, generation）& src/pipeline/stream_main.cpp',
    latency: '15.0 FPS 逐帧按到达流节拍送入硬解；M5 perf 实测 4 条 ev-ingest 线程各占仅 2.00–2.43% CPU',
    qa: '面试追问：为什么 Config C 把 ev-ingest 放在 A55 小核，把推理/输出绑在 A76 大核？',
    qaAns:
      'I/O 网络收包与解码提交对 L2 带宽和双 NEON 算力不敏感，放在高能效 A55（CPU0–3）吸收网络扰动，把独占 512KB L2 与乱序 4-wide 的 A76（CPU4–7）完全留给推理与 OSD！',
    modeSub: {
      dataflow: 'RTSP→Annex-B 包',
      thread: 'ev-ingest (A55 0-3)',
      memory: '每路私有不跨锁',
      dmabuf: '尚未建 DRM 解码面',
      perf: '仅占 2.0-2.4% CPU',
      fault: '停sim2 12s其余稳15FPS'
    },
    modeNotes: {
      dataflow: '保证送入 MPP 解码器的是干净的 H.264 Annex-B 字节流访问单元，带单调时间戳。',
      thread: '4 路完全私有的 ev-ingest 线程，互不抢锁，A55 核从容吞下 4 路 RTSP 收包与硬解提交。',
      memory: '每帧压缩数据包仅几十 KB，随 submit() 结束立即回收，零长期驻留堆内存。',
      dmabuf: '此处仍在压缩域（H264Packet），下一步送入 MPP 解码器才会落入 4 号机 DRM DMA-BUF 物理池。',
      perf: '实测 CPU 消耗极微；拉流等包时间含在 M3 Part C「MPP 解码 66.5 ms」统计段内。',
      fault: 'M4 单停 sim2 12.024s 实测：ch2 自愈重连等 IDR，同时 ch0/1/3 全程稳居 14.94–15.01 FPS！'
    }
  },
  {
    id: 'mpp_decoder',
    step: '08',
    short: 'MPP Decoder',
    title: '⑧ 4 号机 MPP 硬件解码器（MppDecoder · 全链核心分叉点！）',
    role: '硬解出 1920×1088 DRM NV12 → 一边经 RGA/NPU 推理，一边保留原帧至 OSD 隔离复制',
    device: '鲁班猫 4（RK3588S VPU 硬件解码核）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-ingest（取出解码 FrameBuffer 后调 ChannelInference::submit() 投递进 NpuPool）',
    inFormat: 'H.264 Annex-B H264Packet',
    outFormat: '宏块对齐 NV12（可见 1920×1080，hor_stride=1920, ver_stride=1088，单块 4,177,920 B）',
    carrier: 'std::shared_ptr<const FrameBuffer> → 经 Lease Aliasing 保活同时携带 DRM dma_fd 与 virt_addr',
    owner: '每路专属 24 块外部 DRM Buffer Group（输出面仍保留在 H.264 DPB 作后续 P 帧参考帧！）',
    copyStatus: '0 次 CPU 像素拷贝；NPU 分支与显示合流分支共享同一份物理 DRM 帧（Zero-copy Fork）',
    syncMethod: 'ChannelInference::submit() 先查 in_flight < 4 准入再发 frame_id（防伪缺口），入 NpuPool',
    releaseTiming: 'Lease 一直活到【保序取出 + OSD 复制 + 编码完 frame.reset()】才 --*in_flight_ 并归还 DRM 池',
    source: 'src/codec/mpp_decoder.cpp（submit, receive, DRM池）& src/pipeline/gateway_inference.hpp（Lease）',
    latency: 'M3 Part C（含等包收流）P50 66.5 ms / P99 129.0 ms（M5 测过 IMMEDIATE_OUT 但尾部不均未启用）',
    qa: '面试追问：为什么这里必须分叉并行保留原帧？为什么退场销毁不能直接调 mpp_destroy()？',
    qaAns:
      '① RGA 把帧缩成 640×640 送 NPU 时，原 1080p DRM 帧须留到推理完画框重编（不能等重编时重新读流），更因仍作 DPB 参考帧绝不可就地涂改；② 退场前先对已初始化上下文调 api->reset(context) 刷新 DPB 再销毁防通知停滞线程。',
    modeSub: {
      dataflow: 'H.264→NV12 (1088行)',
      thread: 'ev-ingest → submit()',
      memory: '24块DRM池 · DPB参考',
      dmabuf: 'DRM fd 分叉共指同页',
      perf: 'P50 66.5 / P99 129ms',
      fault: '先准入in_flight≤4再发ID'
    },
    modeNotes: {
      dataflow: '硬件强制按 16 行对齐产生 ver_stride=1088（4,177,920 B），比 1080 多出 8 行盲区，下游算 UV 必须认 1088！',
      thread: 'ev-ingest 线程调 submit() 时先查原路 in_flight_ < 4 才入共享池，慢路满 4 帧直接原路丢弃不卡池。',
      memory: 'ChannelInference::Lease 用 Aliasing shared_ptr 套壳原 DRM 帧，构造 ++*slots、末析构 --*slots。',
      dmabuf: '这是 4 号机零拷贝最核心的物理源头：同一 dma_fd 左转喂给 RGA3 缩放，右转经 ReorderBuffer 去往隔离副本。',
      perf: 'M3 时段测量含 RTSP 收包等待共 66.5 ms；M5 试过 MPP_DEC_SET_IMMEDIATE_OUT 降 ch0 到 2.5 ms 但恶化 ch3，坚守默认更稳。',
      fault: '【核心防坑】超限流弃帧绝不递增 frame_id，保证 ReorderBuffer 永不见到假空洞（21m & 12h 跳帧严格为 0）。'
    }
  },
  {
    id: 'rga_scale',
    step: '09',
    short: 'RGA 缩放',
    title: '⑨ RGA3 硬件缩放与 Letterbox（RgaProcessor）',
    role: '从 DRM dma_fd 硬件读取 NV12 → CSC + 缩放直接写进 RKNN 共享 uncached-dma32',
    device: '鲁班猫 4（RK3588S 双核 IM_SCHEDULER_RGA3_CORE0 | RGA3_CORE1）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-npu 推理 Worker 线程内执行（A76 大核 CPU4–7 + SCHED_FIFO 20）',
    inFormat: '1920×1080 NV12 dma_fd（hor_stride=1920, ver_stride=1088）',
    outFormat: '640×640 RGB888（内容 640×360 居中 + 上下各 140 行 114 灰边，首次写 1 次）',
    carrier: '输入 DRM dma_fd → 输出直写 Worker 独占的 system-uncached-dma32（rknn_create_mem_from_fd）',
    owner: '3 个 NPU Worker 各自复用自己预分配好的 1 块 640×640 RGB uncached DMA-BUF（零运行期分配）',
    copyStatus: 'Hardware Blit（0 次 CPU 像素拷贝！且彻底跳过 rknn_inputs_set 内部复制）',
    syncMethod: 'improcess(..., IM_SYNC) 硬件同步写完 DDR 后直呼 rknn_run()；uncached 页表旁路 L1/L2 D-Cache',
    releaseTiming: 'RGA Blit 完成即交棒 RKNN；仅当分辨率/灰边变时重新 memset(114)（实测 padding_fills=1）',
    source: 'src/preprocess/rga_processor.cpp（letterbox_nv12_to_rgb, prepare_padding）& rknn_detector.cpp',
    latency: 'M2 复测 200 帧均值：1.990 ms（CPU 8.58%，较 OpenCV 11.89ms 提速 5.97×）；M3 实流 P50 2.5 ms / P99 3.0 ms',
    qa: '面试追问：为什么不用 RGA2 写灰边？H1 的「Non-coherent DMA 64B 脏行覆写」怎么在这解决的？',
    qaAns:
      'RGA2 只认 32 位 <4G 地址会报错，改锁定 RGA3 双核并由 CPU 首帧写灰边；旧 Cacheable 内存因 CPU dmb ish 刷不掉 L1/L2 脏行致 RGA 写完被随机踩坏（2×2 正交错 40/120），换 uncached-dma32 旁路 Cache 实现 50/50 零故障且吞吐反升 +4.1%！',
    modeSub: {
      dataflow: 'NV12→RGB640 灰边',
      thread: 'ev-npu (A76+FIFO)',
      memory: 'Worker 独占 1 块缓冲',
      dmabuf: 'uncached-dma32 零脏行',
      perf: '1.99ms (快5.97×)',
      fault: '避 RGA2 4G + H1 归零'
    },
    modeNotes: {
      dataflow: '一步到位完成 YUV→RGB 色域转换（CSC）+ 缩放 + Letterbox 偏移贴图（padding=140），M6 还修复了 1px 偏移精度坑。',
      thread: '紧跟在 NPU Worker 取单之后于同一条 A76+FIFO 线程内同步调用 RGA3，无额外跨线程切换。',
      memory: '每个 NPU Worker 只保有一块固定的 640×640 RGB 目标槽，NPU 算完才能被该 Worker 下一帧复用。',
      dmabuf: 'system-uncached-dma32（MT_NORMAL_NC）直通 DDR 不进 CPU D-Cache + GFP_DMA32 低 4G 纵深防御，省去逐帧刷 Cache！',
      perf: 'OpenCV 耗 11.886 ms (99.94% CPU) → RGA3 共享零拷贝压到 1.990 ms (8.58% CPU)。',
      fault: '正交对照实锤修复 H1 预热 3/10 失败（0/120 损坏帧），并发全绿 50/50 独立启动通过。'
    }
  },
  {
    id: 'rknn_npu',
    step: '10',
    short: 'RKNN NPU',
    title: '⑩ RKNN 三核并发池推理（NpuPool + RknnDetector）',
    role: 'rknn_dup_context 共享 1 份权重 × 3 核并行抢单执行 YOLOv8n INT8',
    device: '鲁班猫 4（RK3588S 6 TOPS 三核 NPU：CORE_0 / CORE_1 / CORE_2）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: '3 个常驻 Worker 线程 ev-npu（绑 A76 大核 CPU4–7 + SCHED_FIFO 20）',
    inFormat: '640×640×3 UINT8 NHWC（mean=0, std=255 融在 NPU 首层系数，免 CPU 浮点除）',
    outFormat: 'YOLOv8n INT8 3 尺度 9 输出（boxes/scores/score_sum，want_float=0 原生 INT8）',
    carrier: 'rknn_set_io_mem 持久绑定 DMA-BUF（input_ms=0.000）+ shared_ptr<const Impl> weight_owner 共享权重',
    owner: '主 context 由 weight_owner 保活只读权重（防副核先析构悬空），各核独享输入/输出 tensor',
    copyStatus: '输入 0.000 ms 零拷贝；设 want_float=0 禁止 Runtime INT8→FP32 扩宽（省高达 49.3% output 耗时）',
    syncMethod: 'NpuPool 有界输入队列（Block，容量 16 = 4路×4）抢单并发 → rknn_run() 在各自独立核心跑',
    releaseTiming: '取完输出立刻 rknn_outputs_release()；NpuPool::stop() 逆序停输入→join 全员→关输出→free 模型',
    source: 'src/inference/npu_pool.cpp, npu_pool_rknn.cpp (worker->infer), rknn_detector.cpp',
    latency: '离线三核 119.1 / 120.245 FPS（3.917× 单核 30.5）；M4/M5 四路实流单帧 NPU P50 17.5–18.5 ms（三核 ~30.2% 均衡）',
    qa: '面试追问：M4 四路实流 NPU P50 为何从 M3 单路 26 ms 降到 18 ms？真的是降频消失了吗？',
    qaAns:
      'M5 用同板/同源/同温对比 rknpu_ondemand vs performance，60 秒频率全钉死 1,000 MHz（单路均 25.0 vs 25.5 ms），直接证伪「低频驻留」猜测，将四路并发下的加速如实标为并行/缓存竞争受控 [?] 边界！',
    modeSub: {
      dataflow: 'NHWC U8 → 9路 INT8',
      thread: '3× ev-npu (A76+FIFO)',
      memory: 'dup共享权重 + weight_owner',
      dmabuf: 'set_io_mem 零提交',
      perf: '120.2FPS · 18ms实流',
      fault: '异常capture保号ok=false'
    },
    modeNotes: {
      dataflow: '导出期静态锁 (1,3,640,640) 并按 Shape 归组 6/9 输出张量；COCO 500 图验证 INT8 (37.50%) 较 FP16 仅掉 0.5625 pp。',
      thread: '3 个 ev-npu 各自绑定单 NPU Core，M5 stat 实测三线程各自占用仅 10.95–11.71% 单核 CPU。',
      memory: 'weight_owner + rknn_dup_context 省去两份模型内存且保证即使先删主核也不会悬空副核指针。',
      dmabuf: '初始化绑一次 rknn_set_io_mem 后每帧 input_ms = 0.000 ms（连带 pass_through=1）。',
      perf: 'M3 单核 30.5 → 三核 120.2 FPS（DVFS+并发超线性 3.92×）；M6 实证 per-channel 比 per-layer 高 +1.015 pp。',
      fault: 'worker 内 try/catch 捕获单帧推理异常时必须保留原 frame_id 置 ok=false 吐出，防止打断 ReorderBuffer 保序！'
    }
  },
  {
    id: 'post_bytetrack',
    step: '11',
    short: '后处理/跟踪',
    title: '⑪ NEON 后处理 + 分路保序 + C++17 ByteTracker + 异步 MQTT',
    role: '16 位键值无分支解码 + ReorderBuffer 严序还帧 + 8D 卡尔曼匹配与告警隔离',
    device: '鲁班猫 4（RK3588S · 后处理 A76 → 保序/跟踪 A76 → MQTT A55）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-npu（YoloPostProcess）→ ResultSink 路由 → ev-output（ByteTracker）→ ev-mqtt（A55）',
    inFormat: 'INT8 3 尺度 9 输出张量（int8_t*，仅 41 格需 DFL 解码）',
    outFormat: 'std::vector<TrackedObject>（track_id + 框）+ 5,000 ms 冷却的 ev.alert.v1 MQTT JSON',
    carrier: 'InferenceResult（含 frame_id, channel_id 与原帧 Lease 指针）；MQTT 经 DropOldest(256)',
    owner: '0 OpenCV / 0 Eigen（手写定长 4×4 求逆）；ReorderBuffer 按通道独立小锁管理 std::map',
    copyStatus: '极小 vector std::move 移交；ReorderBuffer::take() 先 lock.unlock() 再移动赋值，零锁重入死锁',
    syncMethod: 'ResultSink 无锁按只读 map 路由 → ReorderBuffer (window_=3) 保时间步长 Δt=1 → WakePipe + ::poll()',
    releaseTiming: 'InferenceResult 消费完释放 detections；超滑窗 newest - next_ >= 3 自动 skip 防永久卡死（实测 0 skips）',
    source: 'src/inference/yolo_postprocess.cpp, reorder_buffer.cpp (take/advance), tracking/byte_tracker.cpp, output/mqtt_reporter.cpp',
    latency: 'INT8 后处理：9.488 ms → 2.100 ms（提速 4.52×，M3 P50 2.5 ms）；12h 累计发 89,955 条 MQTT 100% 合法',
    qa: '面试追问：为何手写 ByteTrack 而不上 ReID？B1 早交叉串号与 B2 TSan 误报是怎么修的？',
    qaAns:
      '① ReID 按人头乘法吃光 NPU，改用「纯运动 8D 卡尔曼 + 高低分二阶段 + 同类门控」不花 1 ms NPU 算力；② B1 用第 1、2 帧 z2-z1 初速度+2R 协方差根治早交叉；③ B2 用 WakePipe+poll 替代 wait_until 消除 4 号机 TSan double lock 误报！',
    modeSub: {
      dataflow: '张量→TrackedObject',
      thread: 'npu→output + ev-mqtt',
      memory: 'take()先解锁再移动',
      dmabuf: '原DRM帧随Lease前行',
      perf: '2.10ms (NEON快4.52×)',
      fault: 'Broker挂18s零丢帧'
    },
    modeNotes: {
      dataflow: '整数门槛 + score_sum 过滤掉无效网格，NEON 16 位键值同时取最大类与分数，再经 ByteTrack 绑定永久 track_id。',
      thread: '后处理压在 ev-npu 尾段以复用 cache，随后无锁路由到专属路 ev-output；MqttReporter 跑在 A55 + WakePipe。',
      memory: 'ReorderBuffer 仅存储带智能指针租约的轻量结构体；take() 先解锁再赋给 out，防止旧帧析构在锁内触发 QBUF/Lease 销毁。',
      dmabuf: '此刻带框坐标算完了！随着 InferenceResult 里携带的原 DRM shared_ptr，马上和原图在下一跳汇合。',
      perf: 'perf 揪出 46.85% 死在 NCHW 跨步 Miss，按通道连续扫直接压至 2.100 ms，跨过 30.26 FPS 单核红线。',
      fault: '强停 mosquitto Broker 18.229s 期间视频线程仅写 DropOldest(256)，四路零掉帧并重连补发 134 条！'
    }
  },
  {
    id: 'rga_isolate_copy',
    step: '12',
    short: 'RGA 隔离副本',
    title: '⑫ RGA3 OSD 隔离副本（关键合流 node：保护 DPB 参考面！）',
    role: '仅当本帧存在目标（annotated=true）时复制独立可写 NV12，否则零耗时直通',
    device: '鲁班猫 4（RK3588S 双核 RGA3 CORE0 | CORE1）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-output 通道输出线程（绑 A76 大核 CPU4–7 + SCHED_FIFO 20）',
    inFormat: '【双支合流】：① 原 1920×1080 NV12 DRM 帧（ver_stride=1088）+ ② TrackedObject[] 检测跟踪框',
    outFormat: '有框帧：独立可写的 1920×1080 NV12 uncached 副本；无目标空帧：原 DRM 帧直接传给编码器',
    carrier: 'DMA-BUF 句柄之间拷贝：src drm dma_fd → RGA3 → dst surface dma_fd',
    owner: '每通道私有一块可复用隔离 OSD Surface（避免每帧重申请，仅尺寸变化时重建）',
    copyStatus: '有框时触发 1 次 RGA3 硬件 NV12→NV12 Blit（0 CPU 拷贝）；无目标时 0 次拷贝直通跳过！',
    syncMethod: '入口先判 max_lag_ms = 450 ms 过期扔帧（防积压雪崩）；RGA3 IM_SYNC 完成后才移交 CPU OSD 画框',
    releaseTiming: '复制完成后该步不再需要向原帧写像素，原解码帧继续持有直到 MPP 重编码彻底结束才 reset()',
    source: 'src/pipeline/stream_main.cpp（ChannelPipeline output loop）& src/preprocess/rga_processor.cpp（copy_nv12）',
    latency: 'M3 Part C 实测：OSD 前 NV12 RGA 复制 P50 2.0 ms / P99 2.5 ms（无框帧为 0 ms）',
    qa: '面试追问：为什么不能省掉这 2 ms 复制，直接用 CPU 在解码出的原 DRM 帧上画绿框？',
    qaAns:
      'H.264 帧间压缩需要把 I/P 帧保存在 DPB 参考缓冲池里给后续 P 帧作运动补偿预测！如果在原解码表面涂上绿色框，后面连续十几帧画面都会把这几个绿框当作纹理背景拖着跑！',
    modeSub: {
      dataflow: '双支合流 · DPB保护',
      thread: 'ev-output (A76+FIFO)',
      memory: '每路独立 OSD Surface',
      dmabuf: 'dma_fd→dma_fd 硬件复制',
      perf: '有框 2.0ms / 无框 0ms',
      fault: 'max_lag>450ms 陈旧丢弃'
    },
    modeNotes: {
      dataflow: '两条路线在此汇合：上方 AI 分支带着框坐标下来，下方原 DRM NV12 帧经 ReorderBuffer 保序后到达。',
      thread: '从这站开始全程处于按路隔离的 ev-output 线程，A76 + SCHED_FIFO 20 保住极低尾部抖动。',
      memory: '每通道复用专属的可写 Surface 副本，避免动态分配；同时牢牢保护上游 24 块 DRM DPB 池绝对只读。',
      dmabuf: '通过 RGA3 dma_fd → dma_fd 完成 NV12 复制；接下来画框前再切换到 virt_addr 并行准备写入。',
      perf: '有框仅 2.0 ms，无目标空帧判断 annotated=false 后令 encoder_frame = frame.get() 直接跳进第 14 站！',
      fault: '在发送和复制入口检查单帧板内耗时是否超出 max_lag_ms=450ms，超时果断 stale_drops 防系统雪崩。'
    }
  },
  {
    id: 'nv12_osd',
    step: '13',
    short: 'NV12 OSD',
    title: '⑬ 原地 NV12 点阵绘制（OsdDrawer · 0 OpenCV 依赖）',
    role: '用 5×7 点阵字模直接修改独立副本 Y 与 UV 字节（画框 + CH<id>+#<track_id>）',
    device: '鲁班猫 4（RK3588S Cortex-A76 大核 CPU4–7）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-output（与前一站共享 A76 大核 Cache）',
    inFormat: '隔离后的 1920×1080 NV12 副本 + TrackedObject[]',
    outFormat: '完成绿色追踪框与通道/ID 字符叠加的 1920×1080 NV12',
    carrier: '切换至 virt_addr 用户态虚拟地址原地绘制，绘前后配对 DMA_BUF_IOCTL_SYNC',
    owner: '同一个通道复用 NV12 OSD 副本（0 额外堆内存，0 OpenCV 运行库依赖）',
    copyStatus: '0 次 NV12↔BGR 全帧色彩转换与拷贝，仅精准涂改边框/文字对应的数 KB Y/UV 像素',
    syncMethod: '绘制前后调用 DMA_BUF_IOCTL_SYNC (START/END) + 内存屏障将脏 Cache 行刷新落盘 DDR 供 VPU 读取',
    releaseTiming: '绘制完毕紧接着把同一个副本的 dma_fd 递给第 14 站 MppEncoder',
    source: 'src/output/osd_drawer.cpp（OsdDrawer::draw()）& src/common/dma_buf_sync.hpp',
    latency: 'M3 Part C 实测：NV12 OSD 原地绘制 P50 仅 0.5 ms / P99 1.0 ms',
    qa: '面试追问：手写原地画 NV12 框最容易出哪两个低级 Bug？为什么不调用 OpenCV putText？',
    qaAns:
      '① 1080p MPP 缓冲高对齐是 ver_stride=1088，UV 起点必须算 1920×1088（误用 1080 会少 15,360B 导致下半屏绿条错位）；② UV 必须按 2×2 偶数坐标对齐写入并做 Cache SYNC；放弃 OpenCV 则直接砍掉 30MB+ 重库并省去全帧 NV12↔BGR 带宽。',
    modeSub: {
      dataflow: '原地叠加 绿框+ID',
      thread: 'ev-output (A76+FIFO)',
      memory: '复用副本 · 0 OpenCV',
      dmabuf: '切回 virt_addr+IOCTL_SYNC',
      perf: '仅 0.5 ms (P99 1.0ms)',
      fault: '1088步长用test_osd拦'
    },
    modeNotes: {
      dataflow: '只在副本 Y 平面写入边框高亮与 5×7 点阵字形，在偶数对齐 UV 平面写入绿色色度，生成视觉清晰边框。',
      thread: '与 RGA 复制、MPP 编码同在 ev-output 线程顺次执行，A76 L1/L2 Cache 命中极佳。',
      memory: '彻底脱离 OpenCV Mat 内存拷贝，主分析网关 edge_vision 实现零 OpenCV 依赖编译。',
      dmabuf: '典型「CPU 要算图，切用 virt_addr + DMA_BUF_IOCTL_SYNC」边界教材：写完一定要刷回 DDR，不然下一跳硬编看不见绿框！',
      perf: '实测仅 0.5 ms（相比 NV12→BGR→画框→NV12 的十几毫秒和满核 CPU 降维打击）。',
      fault: '2048×1088 等对齐越界风险已在 tests/test_osd.cpp 写入单元测试守门。'
    }
  },
  {
    id: 'mpp_encoder_4',
    step: '14',
    short: 'MPP Enc (4)',
    title: '⑭ 4 号机 MPP 硬件重编码（MppEncoder · M5 perf 热点揭秘！）',
    role: 'EXT_DMA 导入带框 NV12 压回 5 Mbps H.264 → 完成后立刻归还上游 DRM 解码租约',
    device: '鲁班猫 4（RK3588S VPU 硬件编码核 · 四路并发）',
    process: 'edge_vision（src/pipeline/stream_main.cpp）',
    thread: 'ev-output 提交编码（并由其 4 个子 MPP 编码线程继承 SCHED_FIFO 20）',
    inFormat: '带框 OSD 副本或直通空帧 NV12（dma_fd，ver_stride 按来源传 1088 或 1080）',
    outFormat: '带智能追踪框的 H.264 Annex-B H264Packet（5 Mbps，GOP=15，无 B 帧）',
    carrier: '输入 EXT_DMA 导 dma_fd → 输出 H264Packet；编码后触发原 DRM frame.reset()',
    owner: '编码完成一瞬间释放最后一份原帧 shared_ptr → Lease 计数减一并归还 DRM 池！',
    copyStatus: '输入 4.18 MB NV12 0 次 CPU 拷贝；仅输出几十 KB H.264 压缩包',
    syncMethod: '同步等待 VPU 单帧取包；M5 perf 揪出取包后逐字节扫起始码的 ev::h264_nal_types 为最大 CPU 热点',
    releaseTiming: '【生命周期闭环】encode() 返回即触发 frame.reset()，真正完成这帧 DRM 缓冲与 in_flight 租约的最终归还',
    source: 'src/codec/mpp_encoder.cpp（MppEncoder::encode()）& src/pipeline/stream_main.cpp',
    latency: 'M3 Part C P50 10.5 ms / P99 64.0 ms（IDR 主导）；M5 perf 揭示 ev::h264_nal_types 占 35.37% Self Cycles',
    qa: '面试追问：M5 用 perf 测 4 路并发网关，为什么第一名 CPU 热点不是推理或后处理而是 h264_nal_types？',
    qaAns:
      'VPU 虽把高负载像素压缩全干完了，但四路每帧取包后软件层仍调 ev::h264_nal_types 逐字节扫描 00 00 00 01 找 SPS/PPS/IDR 边界，1,820 个 PMU 样本实锤它吃掉 35.37% CPU 周期——典型“测量驱动发现隐藏瓶颈”案例！',
    modeSub: {
      dataflow: '带框NV12→H.264',
      thread: 'ev-output + 子MPP继承FIFO',
      memory: 'frame.reset()还DRM',
      dmabuf: '导fd读完→完结闭环',
      perf: '10.5ms · NAL扫占35.4%',
      fault: '4核并发encode出错重建'
    },
    modeNotes: {
      dataflow: '正确按来源区分 ver_stride=1088（无框直通 DRM 帧）与隔离副本（1080/1088）送入 VPU。',
      thread: 'M5 实证启动时 ev-output 设置的 SCHED_FIFO 20 与 A76 亲和性会被其底层 4 条 MPP 线程继承。',
      memory: '编码一结束即刻 frame.reset()，释放自第 8 站一直背到这里的 ChannelInference::Lease，in_flight_ 立刻 -1！',
      dmabuf: 'VPU 通过 dma_fd 硬件读取带框 DDR 内容，全程零 RGB 转换与回拷。',
      perf: 'P50 10.5 ms，IDR 帧冲高 P99 至 64.0 ms；M5 PMU 采样确认软件扫 NAL 为头号 CPU 热点（35.37%）。',
      fault: '提交/取包异常支持上下文 reset/重建；无帧停机保证编码完毕再析构清理，不留僵尸线程。'
    }
  },
  {
    id: 'rtsp_out',
    step: '15',
    short: 'RTSP 输出',
    title: '⑮ 4 号机 MediaMTX RTSP 输出（/ev0..3 · 12h 跨夜闭环终点）',
    role: '推送多路实时追踪画面流（60.0003 FPS 12h 稳态 + 全系统 0 泄漏退场）',
    device: '鲁班猫 4（本机 MediaMTX :8554/ev0..3 → PC FFplay / 验流客户端）',
    process: 'edge_vision（RtspPublisher::publish）→ 独立 mediamtx 进程',
    thread: 'ev-output 推流尾段（4 条线程 M5 实测各占 6.38–7.38% 单核 CPU）',
    inFormat: 'H.264 Annex-B H264Packet（带 CH<id>+#<track_id> 追踪绿框）',
    outFormat: 'RTSP over TCP 媒体流（rtsp://192.168.1.135:8554/ev0..3，无 B 帧）',
    carrier: 'av_write_frame TCP Socket 报文 → 客户端 FFplay / NUT 验帧',
    owner: 'TCP 发送完毕释放内核 SKB，主进程无任何挂留视频页，FD/RSS 维持稳定平台',
    copyStatus: '压缩流本地回环 TCP 发至 MediaMTX 转发，主进程全路径闭环清零',
    syncMethod: '写失败只断当前 RTSP 会话等待下个 IDR 重连，绝不拖垮上游；SIGINT/SIGTERM 有序收敛退出 0',
    releaseTiming: '一帧旅程圆满结束！12h 运行期 edge_vision RSS 恒定 126,948 KiB、4 路退出双板残留进程与端口均为 0',
    source: 'src/stream/rtsp_publisher.cpp（publish）& src/pipeline/stream_metrics.hpp & M5 12h_soak.py',
    latency: '单段 publish P50 0.5ms；M3 113.5/182.5ms；M4 21m 59.95 FPS；M5 Config C 12h 2,592,094 帧 60.0003 FPS（P99 161.5ms）',
    qa: '面试追问：12h 跨夜压测怎么验收“真长稳、零泄漏、退场清零”？板内延迟统计有什么边界？',
    qaAns:
      '① 脱离 SSH 跑 43,200 s 发布 2,592,094 帧（丢帧仅 0.0006%，89,955 条 MQTT 100% 校验），RSS 锁在 126,948 KiB 零攀升、SoC 38.8°C 零降频；② 如实标注延迟从 4 号机 av_read_frame 到 av_write_frame 计（因未插跨板 SEI，不含 1N 与播放端）。',
    modeSub: {
      dataflow: 'RTSP /ev0..3 输出',
      thread: 'ev-output (6.4-7.4% CPU)',
      memory: 'RSS恒126.9MB · 0泄漏',
      dmabuf: '主进程无帧页残留',
      perf: '12h 60.0003 FPS ✅',
      fault: '11/11全绿 · 断流IDR重连'
    },
    modeNotes: {
      dataflow: '1080p带绿框追踪画面以 ~5 Mbps/路实时输出，Windows 拉流全帧 -xerror 解码退出 0、PTS 严增。',
      thread: 'ev-output（OSD+重编+推流）总共仅耗 6.38–7.38% 单核，在 Config C 下四路丝滑齐跑。',
      memory: '从 04 站开始流转的 FrameBuffer 至此彻底清零归还；12h 曲线证实 RSS 平坦、FD 退场 probe 严格归属。',
      dmabuf: '全链条闭环收官：1N 与 4 号机各司其职，板内全程走 dma_fd + virt_addr/SYNC 边界清晰、零冗余搬运。',
      perf: '全项目终局成绩单：12 小时 2,592,094 帧稳态 60.0003 FPS、P99 161.5 ms（Max 278.5 ms）、SoC 38.8°C。',
      fault: '停源、停 Broker、非 root 回退 FIFO、ASan/TSan Rel/ASan 19/19 全绿、12h 跨夜断网不断机全部实测闭环！'
    }
  }
];

const JOURNEY_LAST_STATE_KEY = 'edgevision_journey_last_v1';

const journey7Stages = [
  {
    num: '01',
    title: '摄像头光学采集与 DMA 导出',
    board: '鲁班猫 1N (RK3566)',
    nodes: '① IMX415 → ② CSI-2 → ③ ISP → ④ V4L2/EXPBUF',
    entryNode: 'v4l2_dmabuf',
    desc: 'I2C 1-001a 控参 + 2-lane RAW10 → rkisp 3A 闭环输出 1-plane NV12 → EXPBUF 导出 dma_fd。'
  },
  {
    num: '02',
    title: 'VPU 硬件 H.264 编码',
    board: '鲁班猫 1N (RK3566)',
    nodes: '⑤ MPP H.264 Encoder',
    entryNode: 'mpp_encoder_1n',
    desc: '零拷贝导入 dma_fd → 4.804 Mbps Annex-B 码流（GOP=15, 0 B帧），CPU 仅 14.8%。'
  },
  {
    num: '03',
    title: 'RTSP 网络推流与千兆拉流',
    board: 'eth0 千兆直连 (0.68ms)',
    nodes: '⑥ MediaMTX → ⑦ FFmpeg RtspSource',
    entryNode: 'ffmpeg_pull',
    desc: 'MediaMTX 独立进程隔离分发；4 号机 A55 线程走 RTSP/TCP 拉流并等待 SPS/PPS+IDR。'
  },
  {
    num: '04',
    title: 'VPU 硬件解码与双路分叉',
    board: '鲁班猫 4 (RK3588S)',
    nodes: '⑧ MPP Decoder (24× DRM 1088行)',
    entryNode: 'mpp_decoder',
    desc: '核心分叉点！产出 1920×1088 只读 NV12（DPB 参考保护）→ 经 ChannelInference(in_flight≤4) 提交。'
  },
  {
    num: '05',
    title: 'RGA 预处理与 3 核 NPU 并发',
    board: '鲁班猫 4 (RK3588S)',
    nodes: '⑨ RGA3 Letterbox → ⑩ RKNN 3核池',
    entryNode: 'rknn_npu',
    desc: 'RGA3 1.99ms 写入 uncached-dma32 640 RGB → CORE_0/1/2 rknn_dup_context 抢单（120.2 FPS）。'
  },
  {
    num: '06',
    title: 'NEON 解码 · 跟踪与隔离 OSD',
    board: '鲁班猫 4 (RK3588S)',
    nodes: '⑪ 后处理/ByteTrack → ⑫ 隔离副本 → ⑬ NV12 OSD',
    entryNode: 'rga_isolate_copy',
    desc: 'ReorderBuffer 恢复帧序 → 无 ReID 8D Kalman 跟踪 → 有框才用 RGA 隔离复制并在 NV12 原地画框。'
  },
  {
    num: '07',
    title: '重编码输出与异步 MQTT 上报',
    board: '鲁班猫 4 (RK3588S)',
    nodes: '⑭ MPP Enc → ⑮ RTSP 输出 & MQTT Worker',
    entryNode: 'rtsp_out',
    desc: '重编 H.264 推 /ev0..3（12h 60.0003 FPS）与异步 POSIX TCP MQTT（断连 18.2s 不断流）双路并进。'
  }
];

function initFrameJourney() {
  const viewBar = document.getElementById('journeyViewBar');
  const overview7El = document.getElementById('journeyOverview7');
  const detailArea = document.getElementById('journeyDetailArea');
  const modeBar = document.getElementById('journeyModeBar');
  const modeBanner = document.getElementById('journeyModeBanner');
  const svgWrap = document.getElementById('journeyDiagramWrap');
  const stepRail = document.getElementById('journeyStepRail');
  const inspector = document.getElementById('journeyInspector');
  if (!svgWrap || !inspector || typeof svgWrap.querySelectorAll !== 'function') {
    return;
  }

  const svgNodes = Array.from(svgWrap.querySelectorAll('.journey-node[data-journey-node]'));
  const modeButtons = modeBar ? Array.from(modeBar.querySelectorAll('[data-journey-mode]')) : [];
  const viewButtons = viewBar ? Array.from(viewBar.querySelectorAll('[data-journey-view]')) : [];

  let savedJourney = {};
  try {
    const raw = localStorage.getItem(JOURNEY_LAST_STATE_KEY);
    if (raw) savedJourney = JSON.parse(raw) || {};
  } catch {
    savedJourney = {};
  }

  let activeView = savedJourney.view === 'detail15' ? 'detail15' : 'overview7';
  let activeMode = savedJourney.mode && journeyModes[savedJourney.mode] ? savedJourney.mode : 'dataflow';
  let activeNodeId =
    savedJourney.node && journeyNodes.some((n) => n.id === savedJourney.node) ? savedJourney.node : 'mpp_decoder';

  function persistJourneyState() {
    try {
      localStorage.setItem(
        JOURNEY_LAST_STATE_KEY,
        JSON.stringify({ view: activeView, mode: activeMode, node: activeNodeId })
      );
    } catch {
      // Ignore storage errors
    }
  }

  function setJourneyView(viewName) {
    activeView = viewName === 'detail15' ? 'detail15' : 'overview7';
    viewButtons.forEach((btn) => {
      const act = btn.dataset.journeyView === activeView;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', String(act));
    });
    if (overview7El) overview7El.hidden = activeView !== 'overview7';
    if (detailArea) detailArea.hidden = activeView !== 'detail15';
    persistJourneyState();
  }

  if (overview7El) {
    overview7El.innerHTML = journey7Stages
      .map(
        (st) => `
      <button type="button" class="journey-stage7-card" data-stage-entry="${escapeHtml(st.entryNode)}">
        <div class="journey-stage7-top">
          <span class="journey-stage7-num">STAGE ${escapeHtml(st.num)}</span>
          <span class="journey-stage7-board">${escapeHtml(st.board)}</span>
        </div>
        <div class="journey-stage7-title">${escapeHtml(st.title)}</div>
        <div class="journey-stage7-desc">${escapeHtml(st.desc)}</div>
        <div class="journey-stage7-go">${escapeHtml(st.nodes)} · 点此展开细节 →</div>
      </button>
    `
      )
      .join('');

    overview7El.querySelectorAll('[data-stage-entry]').forEach((card) => {
      card.addEventListener('click', () => {
        setJourneyView('detail15');
        renderJourneyNode(card.dataset.stageEntry, { syncUrl: true });
      });
    });
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => setJourneyView(btn.dataset.journeyView));
  });

  if (stepRail) {
    stepRail.innerHTML = journeyNodes
      .map(
        (n) =>
          `<button type="button" class="journey-step-pill" data-journey-pill="${escapeHtml(n.id)}">${escapeHtml(n.step)} ${escapeHtml(n.short)}</button>`
      )
      .join('');
  }
  const railButtons = stepRail ? Array.from(stepRail.querySelectorAll('[data-journey-pill]')) : [];

  function syncModeVisuals() {
    const modeInfo = journeyModes[activeMode] || journeyModes.dataflow;
    modeButtons.forEach((btn) => {
      const isActive = btn.dataset.journeyMode === activeMode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    if (modeBanner) {
      if (typeof modeBanner.setAttribute === 'function') {
        modeBanner.setAttribute('data-mode', activeMode);
      }
      modeBanner.innerHTML = `<div>${modeInfo.banner}</div><span class="tag tag-done">已切换为重点精简视图 · 点击下方可展开全部 13 项</span>`;
    }
    svgNodes.forEach((g) => {
      const nodeId = g.dataset.journeyNode;
      const data = journeyNodes.find((item) => item.id === nodeId);
      if (!data) {
        return;
      }
      const subEl = g.querySelector('.journey-node-sub');
      if (subEl && data.modeSub && data.modeSub[activeMode]) {
        subEl.textContent = data.modeSub[activeMode];
      }
      const isPerfHotspot =
        activeMode === 'perf' && (nodeId === 'mpp_encoder_4' || nodeId === 'rknn_npu' || nodeId === 'rga_scale' || nodeId === 'mpp_decoder');
      const isFaultKey =
        activeMode === 'fault' && (nodeId === 'v4l2_dmabuf' || nodeId === 'mpp_decoder' || nodeId === 'post_bytetrack' || nodeId === 'rga_isolate_copy');
      g.classList.toggle('is-hotspot', isPerfHotspot);
      g.classList.toggle('is-fault', isFaultKey);
    });
    persistJourneyState();
  }

  function buildFocusedCards(node, nextNode, modeNote) {
    if (activeMode === 'thread') {
      return [
        { label: '所在设备', val: node.device },
        { label: '所在进程', val: node.process },
        { label: '所在线程', val: node.thread },
        { label: '调度 / 同步与等待条件', val: node.syncMethod }
      ];
    }
    if (activeMode === 'memory') {
      return [
        { label: '内存所有者', val: node.owner },
        { label: '数据载体', val: node.carrier },
        { label: '是否发生拷贝', val: node.copyStatus },
        { label: '资源释放条件与时机', val: node.releaseTiming }
      ];
    }
    if (activeMode === 'dmabuf') {
      return [
        { label: 'DMA-BUF 载体形态', val: node.carrier },
        { label: '映射与所有权池', val: node.owner },
        { label: '硬件/Cache 同步方式', val: node.syncMethod },
        { label: 'FD / 内存释放时机', val: node.releaseTiming }
      ];
    }
    if (activeMode === 'perf') {
      return [
        { label: '实测耗时 / 吞吐', val: node.latency },
        { label: '执行硬件设备', val: node.device },
        { label: '拷贝与带宽开销', val: node.copyStatus },
        { label: '性能定位与调优重点', val: modeNote }
      ];
    }
    if (activeMode === 'fault') {
      return [
        { label: '本节点典型异常与影响范围', val: modeNote },
        { label: '故障隔离 / 同步边界', val: node.syncMethod },
        { label: '异常处理后的释放行为', val: node.releaseTiming },
        { label: '源码防线位置', val: node.source, isCode: true }
      ];
    }
    // Default: dataflow
    return [
      { label: '输入格式', val: node.inFormat },
      { label: '输出格式', val: node.outFormat },
      { label: '核心处理动作', val: node.role },
      { label: '下一站去向', val: nextNode ? `${nextNode.step} ${nextNode.title}` : '终端 RTSP 播放 / 录制闭环结束' }
    ];
  }

  function syncUrlForNode(nodeId) {
    if (typeof window === 'undefined' || !window.location) return;
    const h = window.location.hash || '';
    if (h.startsWith('#/project/frame-journey')) {
      const targetHash = `#/project/frame-journey/${nodeId}`;
      if (h !== targetHash && typeof window.history.replaceState === 'function') {
        window.history.replaceState(null, '', targetHash);
        const routeBadge = document.getElementById('docRouteBadge');
        if (routeBadge) routeBadge.textContent = targetHash;
        try {
          localStorage.setItem('edgevision_doc_last_route_v1', JSON.stringify(targetHash));
        } catch {
          // Ignore storage error
        }
      }
    }
  }

  function renderJourneyNode(id, opts = {}) {
    const idx = journeyNodes.findIndex((item) => item.id === id);
    if (idx === -1) {
      return;
    }
    activeNodeId = id;
    const node = journeyNodes[idx];
    const prevNode = idx > 0 ? journeyNodes[idx - 1] : null;
    const nextNode = idx < journeyNodes.length - 1 ? journeyNodes[idx + 1] : null;
    const modeInfo = journeyModes[activeMode] || journeyModes.dataflow;
    const modeNote = (node.modeNotes && node.modeNotes[activeMode]) || '';

    svgNodes.forEach((g) => {
      const match = g.dataset.journeyNode === id;
      g.classList.toggle('active', match);
      g.setAttribute('aria-pressed', String(match));
    });
    railButtons.forEach((b) => {
      b.classList.toggle('active', b.dataset.journeyPill === id);
    });

    const focusedCards = buildFocusedCards(node, nextNode, modeNote);
    const allSpecs = [
      { label: '所在设备', val: node.device },
      { label: '所在进程', val: node.process },
      { label: '所在线程', val: node.thread },
      { label: '输入格式', val: node.inFormat },
      { label: '输出格式', val: node.outFormat },
      { label: '数据载体', val: node.carrier },
      { label: '内存所有者', val: node.owner },
      { label: '是否发生拷贝', val: node.copyStatus },
      { label: '同步方式', val: node.syncMethod },
      { label: '资源释放时机', val: node.releaseTiming, span: 'span-2' },
      { label: '实测耗时', val: node.latency },
      { label: '对应源码', val: node.source, span: 'span-3', isCode: true }
    ];

    if (inspector.style) {
      inspector.style.borderLeftColor = modeInfo.borderColor;
    }
    inspector.innerHTML = `
      <div class="journey-inspector-head">
        <div>
          <div class="arch-inspector-badges">
            <span class="arch-chip">第 ${escapeHtml(node.step)} / 15 站</span>
            <span class="arch-chip">当前聚焦：${escapeHtml(modeInfo.label)}</span>
          </div>
          <h4 class="arch-inspector-title">${escapeHtml(node.title)}</h4>
          <p class="arch-inspector-sub">${escapeHtml(node.role)}</p>
        </div>
        <div class="journey-nav-btns">
          <button type="button" class="arch-inspector-btn" data-journey-step="${prevNode ? escapeHtml(prevNode.id) : ''}" ${prevNode ? '' : 'disabled'}>
            ← 上一站${prevNode ? ` (${escapeHtml(prevNode.short)})` : ''}
          </button>
          <button type="button" class="arch-inspector-btn" data-journey-step="${nextNode ? escapeHtml(nextNode.id) : ''}" ${nextNode ? '' : 'disabled'}>
            下一站${nextNode ? ` (${escapeHtml(nextNode.short)})` : ''} →
          </button>
        </div>
      </div>

      <div class="journey-spotlight" style="border-left-color: ${escapeHtml(modeInfo.borderColor)};">
        <strong>🔍 ${escapeHtml(modeInfo.label)}核心聚焦：</strong>${escapeHtml(modeNote)}
      </div>

      <div class="journey-focus-grid">
        ${focusedCards
          .map(
            (s) => `
          <div class="journey-spec-item">
            <div class="journey-spec-label">${escapeHtml(s.label)}</div>
            <div class="journey-spec-val">${s.isCode ? `<code>${escapeHtml(s.val)}</code>` : escapeHtml(s.val)}</div>
          </div>`
          )
          .join('')}
      </div>

      <details class="journey-details">
        <summary>📋 查看该节点全部技术细节（13 项完整字段与源码路径） ▾</summary>
        <div class="journey-spec-grid">
          ${allSpecs
            .map(
              (s) => `
            <div class="journey-spec-item ${s.span || ''}">
              <div class="journey-spec-label">${escapeHtml(s.label)}</div>
              <div class="journey-spec-val">${s.isCode ? `<code>${escapeHtml(s.val)}</code>` : escapeHtml(s.val)}</div>
            </div>`
            )
            .join('')}
        </div>
      </details>

      <details class="journey-details journey-qa-details">
        <summary>💡 面试高频追问：${escapeHtml(node.qa)} ▾</summary>
        <div class="journey-qa-box" style="margin-top: 10px;">
          <div class="journey-qa-title">💡 ${escapeHtml(node.qa)}</div>
          <div class="journey-qa-body">${escapeHtml(node.qaAns)}</div>
        </div>
      </details>
    `;

    inspector.querySelectorAll('[data-journey-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.journeyStep;
        if (targetId) {
          renderJourneyNode(targetId, { syncUrl: true });
        }
      });
    });

    persistJourneyState();
    if (opts.syncUrl) {
      syncUrlForNode(id);
    }
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeMode = btn.dataset.journeyMode || 'dataflow';
      syncModeVisuals();
      renderJourneyNode(activeNodeId, { syncUrl: false });
    });
  });

  svgNodes.forEach((node) => {
    node.addEventListener('click', () => renderJourneyNode(node.dataset.journeyNode, { syncUrl: true }));
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        renderJourneyNode(node.dataset.journeyNode, { syncUrl: true });
      }
    });
  });

  railButtons.forEach((btn) => {
    btn.addEventListener('click', () => renderJourneyNode(btn.dataset.journeyPill, { syncUrl: true }));
  });

  if (typeof window !== 'undefined') {
    window.__journeySelectNode = (nodeId) => {
      setJourneyView('detail15');
      renderJourneyNode(nodeId, { syncUrl: false });
    };
  }

  setJourneyView(activeView);
  syncModeVisuals();
  renderJourneyNode(activeNodeId, { syncUrl: false });

  // Interactive 3-Core ReorderBuffer Out-of-Order Execution Demo
  const stageEl = document.getElementById('reorderAnimStage');
  const playBtn = document.getElementById('reorderAnimPlayBtn');
  const stepBtn = document.getElementById('reorderAnimStepBtn');
  const resetBtn = document.getElementById('reorderAnimResetBtn');
  if (stageEl) {
    const frames = [
      {
        title: 't=0 · 顺序投递入共享 NpuPool::input_ 队列（next_ = 100）',
        c0: [{ id: 100, st: 'running', txt: '帧 100 (重帧推理中…)' }],
        c1: [{ id: 101, st: 'running', txt: '帧 101 (推理中…)' }],
        c2: [{ id: 102, st: 'running', txt: '帧 102 (推理中…)' }],
        finished: [],
        pending: [],
        output: [],
        note: '3 个 worker 同时从有界输入池领走 100/101/102，帧 103 在输入队列排队。'
      },
      {
        title: 't=1 · Core 1 率先完成帧 101，Core 1 紧接领走帧 103',
        c0: [{ id: 100, st: 'running', txt: '帧 100 (仍在推理)' }],
        c1: [{ id: 101, st: 'done', txt: '101 完工' }, { id: 103, st: 'running', txt: '帧 103 (推理中)' }],
        c2: [{ id: 102, st: 'running', txt: '帧 102 (即将完工)' }],
        finished: ['101'],
        pending: ['101 (等 100)'],
        output: [],
        note: '101 != next_(100)！ReorderBuffer 将 101 暂存 std::map pending_ 并继续等待 100。'
      },
      {
        title: 't=2 · Core 2 完成帧 102（连续两帧在 Core 0 前完工）',
        c0: [{ id: 100, st: 'running', txt: '帧 100 (收尾中)' }],
        c1: [{ id: 101, st: 'done', txt: '101' }, { id: 103, st: 'running', txt: '帧 103' }],
        c2: [{ id: 102, st: 'done', txt: '102 完工' }],
        finished: ['101', '102'],
        pending: ['101', '102'],
        output: [],
        note: '完成顺序已达 101 → 102，但 100 仍在途且未超过滑窗上限(window=3)，严格阻塞保序。'
      },
      {
        title: 't=3 · Core 0 完成帧 100！触发 ReorderBuffer::advance() 连环冲刷',
        c0: [{ id: 100, st: 'done', txt: '100 完工!' }],
        c1: [{ id: 101, st: 'done', txt: '101' }, { id: 103, st: 'running', txt: '帧 103' }],
        c2: [{ id: 102, st: 'done', txt: '102' }],
        finished: ['101', '102', '100'],
        pending: [],
        output: ['100', '101', '102'],
        note: '100 一到立刻与 pending_ 中已就绪的 101、102 一次性按序推进 ready_ 队列并唤醒输出线程！'
      },
      {
        title: 't=4 · Core 1 完成帧 103，直接匹配 next_=103 秒速放行',
        c0: [{ id: 100, st: 'done', txt: '100' }],
        c1: [{ id: 101, st: 'done', txt: '101' }, { id: 103, st: 'done', txt: '103 完工' }],
        c2: [{ id: 102, st: 'done', txt: '102' }],
        finished: ['101', '102', '100', '103'],
        pending: [],
        output: ['100', '101', '102', '103'],
        note: '输入 100→101→102→103，完成 101→102→100→103，经 ReorderBuffer 吐出严格保持 100→101→102→103，保护 ByteTrack 时间单调性！'
      }
    ];
    let animIdx = 0;
    let timer = null;

    function renderAnim() {
      const f = frames[animIdx];
      const renderChips = (list) =>
        list.length
          ? list.map((x) => `<span class="reorder-chip ${x.st}">${escapeHtml(x.txt)}</span>`).join('')
          : `<span style="font-size:11.5px; color:var(--subtle);">空闲</span>`;
      stageEl.innerHTML = `
        <div style="font-size:13px; font-weight:700; color:var(--primary); margin-bottom:10px;">${escapeHtml(f.title)}</div>
        <div class="reorder-cores-grid">
          <div class="reorder-core-lane"><div class="reorder-core-title">NPU Core 0</div><div class="reorder-bar-row">${renderChips(f.c0)}</div></div>
          <div class="reorder-core-lane"><div class="reorder-core-title">NPU Core 1</div><div class="reorder-bar-row">${renderChips(f.c1)}</div></div>
          <div class="reorder-core-lane"><div class="reorder-core-title">NPU Core 2</div><div class="reorder-bar-row">${renderChips(f.c2)}</div></div>
        </div>
        <div class="reorder-status-row">
          <div class="reorder-stage-box"><strong>实际推理完成顺序</strong>${f.finished.length ? f.finished.map((x) => `<span class="reorder-chip waiting">${escapeHtml(x)}</span>`).join(' → ') : '等待中…'}</div>
          <div class="reorder-stage-box"><strong>ReorderBuffer pending_ (std::map)</strong>${f.pending.length ? f.pending.map((x) => `<span class="reorder-chip waiting">${escapeHtml(x)}</span>`).join(' ') : '空'}</div>
          <div class="reorder-stage-box"><strong>严格保序输出 (ready_)</strong>${f.output.length ? f.output.map((x) => `<span class="reorder-chip done">${escapeHtml(x)}</span>`).join(' → ') : '等待帧 100…'}</div>
        </div>
        <div style="margin-top:8px; font-size:12px; color:var(--muted);">💡 ${escapeHtml(f.note)}</div>
      `;
    }

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        if (timer) clearInterval(timer);
        animIdx = 0;
        renderAnim();
        timer = setInterval(() => {
          if (animIdx < frames.length - 1) {
            animIdx += 1;
            renderAnim();
          } else {
            clearInterval(timer);
            timer = null;
          }
        }, 1200);
      });
    }
    if (stepBtn) {
      stepBtn.addEventListener('click', () => {
        if (timer) { clearInterval(timer); timer = null; }
        animIdx = (animIdx + 1) % frames.length;
        renderAnim();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (timer) { clearInterval(timer); timer = null; }
        animIdx = 0;
        renderAnim();
      });
    }
    renderAnim();
  }
}

initFrameJourney();

// ============================================================================
// Documentation 3-Column Portal Engine (Hash Router, Sidebar, TOC, Search, Mastery)
// ============================================================================
const DOC_MASTERY_KEY = 'edgevision_doc_mastery_v1';
const DOC_LAST_ROUTE_KEY = 'edgevision_doc_last_route_v1';
const DOC_THEME_KEY = 'edgevision_doc_theme_v1';
const DOC_INTERVIEW_MODE_KEY = 'edgevision_doc_interview_mode_v1';

const docGroups = [
  { id: 'arch-core', label: '核心架构专题（P0/P1）' },
  { id: 'project', label: '双板网关实战（M0–M6）' },
  { id: 'single-board', label: '单板端侧深化（M7–M12）' },
  { id: 'foundations', label: '基础知识体系' },
  { id: 'interview', label: '面试冲刺训练' }
];

const docChapters = [
  {
    id: 'home',
    group: null,
    route: '#/home',
    breadcrumb: '学习首页',
    title: '学习首页 · 双板全景与 M0–M12 演进',
    short: '学习首页',
    goal: '总览 鲁班猫 1N (RK3566) + 鲁班猫 4 (RK3588S) 双板网关 (M0–M6) 与单板端侧深化、复测及多模态网关 (M7–M12) 全 13 阶段交付成果。',
    sections: ['overview', 'roadmap'],
    children: []
  },
  {
    id: 'frame-journey',
    group: 'arch-core',
    route: '#/project/frame-journey',
    breadcrumb: '核心架构专题 / 一帧旅程',
    title: '《一帧图像的旅程》· 7 步概览 × 15 站 × 6 工程视角',
    short: '🎞️ 一帧图像的旅程',
    goal: '先用 7 步概览建立心智模型，再点击展开 15 站拓扑并切换 6 种工程聚焦视角（同步 URL、可交互演示 3 核保序）。',
    sections: ['frame-journey'],
    children: [
      { route: '#/project/frame-journey/v4l2_dmabuf', label: '04 · V4L2 → DMA-BUF FD', journeyNode: 'v4l2_dmabuf' },
      { route: '#/project/frame-journey/mpp_decoder', label: '08 · MPP 硬解与分叉点', journeyNode: 'mpp_decoder' },
      { route: '#/project/frame-journey/rknn_npu', label: '10 · RKNN 3核 NPU 推理', journeyNode: 'rknn_npu' },
      { route: '#/project/frame-journey/rga_isolate_copy', label: '12 · RGA 隔离副本防 DPB 污染', journeyNode: 'rga_isolate_copy' }
    ]
  },
  {
    id: 'design-decisions',
    group: 'arch-core',
    route: '#/project/design-decisions',
    breadcrumb: '核心架构专题 / 设计决策',
    title: '项目需求与 12 项核心架构设计决策（为什么这样设计）',
    short: '📐 架构设计决策 (P0)',
    goal: '从 1.49 Gbps 原始视频超限等定量约束出发，按「需求 → 可选方案 → 选择 → 理由 → 代价 → 验证」推导全部 12 项设计决策。',
    sections: ['design-decisions-doc'],
    children: [
      { route: '#/project/design-decisions#dd-nv12-math', label: '01 为何不传原始 NV12 (1.49Gbps)', anchor: 'dd-nv12-math' },
      { route: '#/project/design-decisions#dd-matrix', label: '02 12 项架构决策推导卡', anchor: 'dd-matrix' }
    ]
  },
  {
    id: 'lifecycle',
    group: 'arch-core',
    route: '#/project/lifecycle',
    breadcrumb: '核心架构专题 / 程序生命周期',
    title: '《一个程序的生命周期》：从启动、运行到零泄漏退出',
    short: '🔄 程序生命周期 (P0)',
    goal: '对照 ipc_main.cpp 与 stream_main.cpp 源码理清信号屏蔽、首帧启动 NpuPool、失败回滚与严格停机 join 顺序。',
    sections: ['lifecycle-doc'],
    children: [
      { route: '#/project/lifecycle#lc-overview-svg', label: '01 启动到退出全景流程图', anchor: 'lc-overview-svg' },
      { route: '#/project/lifecycle#lc-code-trace', label: '02 双程序调用与释放对照', anchor: 'lc-code-trace' },
      { route: '#/project/lifecycle#lc-deep-qa', label: '03 7 大并发停机追问精讲', anchor: 'lc-deep-qa' }
    ]
  },
  {
    id: 'objects',
    group: 'arch-core',
    route: '#/project/objects',
    breadcrumb: '核心架构专题 / 核心对象',
    title: '核心数据结构与对象关系（13 个 C++ 类 & 7 层内存模型）',
    short: '🧱 核心对象关系 (P0)',
    goal: '拆解 13 个核心 C++ 类的创建/持有/修改/析构契约，并严格区分 FrameBuffer、控制块、FD、virt_addr 与 DPB 参考帧。',
    sections: ['objects-doc'],
    children: [
      { route: '#/project/objects#obj-map-panel', label: '01 13 个核心 C++ 对象地图', anchor: 'obj-map-panel' },
      { route: '#/project/objects#obj-7layer-svg', label: '02 7 层所有权与内存实体图', anchor: 'obj-7layer-svg' }
    ]
  },
  {
    id: 'concurrency-map',
    group: 'arch-core',
    route: '#/project/concurrency-map',
    breadcrumb: '核心架构专题 / 线程与阻塞',
    title: '《线程、队列与阻塞关系图》：edge_vision 并发与 6 种故障模拟',
    short: '🧵 线程队列阻塞图 (P0)',
    goal: '基于源码实态查清全部 14 个应用线程与 4 类队列的容量/锁/唤醒边界，并切换 6 种运行故障场景推演水位与释放。',
    sections: ['concurrency-map-doc'],
    children: []
  },
  {
    id: 'memory-budget',
    group: 'arch-core',
    route: '#/project/memory-budget',
    breadcrumb: '核心架构专题 / 内存预算',
    title: '《一帧图像到底占用了多少内存》：对齐计算与系统三账对比',
    short: '💾 单帧与系统内存 (P1)',
    goal: '精确核算单帧 NV12/1088 对齐/RGB/Tensor 字节数，对比四路理论值、配置上限与 126,948 KiB 实测 VmRSS 差异。',
    sections: ['memory-budget-doc'],
    children: [
      { route: '#/project/memory-budget#mem-single-frame', label: '01 单帧理论与对齐占用', anchor: 'mem-single-frame' },
      { route: '#/project/memory-budget#mem-system-budget', label: '02 系统预算与 RSS 归因', anchor: 'mem-system-budget' }
    ]
  },
  {
    id: 'quickstart',
    group: 'arch-core',
    route: '#/project/quickstart',
    breadcrumb: '核心架构专题 / 从零运行',
    title: '项目从零构建与运行手册（12 步实机操作 · 3 种实验模式）',
    short: '🚀 从零运行手册 (P0)',
    goal: '从硬件确认、直连网络、CMake 编译与 19/19 CTest 到 MediaMTX、ev_ipc、edge_vision 与 MQTT 验收的完整实机指令链。',
    sections: ['quickstart-doc'],
    children: []
  },
  {
    id: 'm0',
    group: 'project',
    route: '#/project/m0',
    breadcrumb: '项目实战 / M0 工程底座',
    title: 'M0 · 环境搭建 · 4 层架构与 Modern CMake 13 库',
    short: 'M0 环境与架构',
    goal: '掌握「无硬件逻辑 vs SDK 私有封装」的 4 层解耦规范、13 个静态库拼装方式、以及双板实测数据与 ASan/TSan 门禁。',
    sections: ['code-arch', 'metrics'],
    children: [
      { route: '#/project/m0', label: '01 分层软件架构图', anchor: 'code-arch' },
      { route: '#/project/m0/code-map', label: '02 CMake 13 库代码地图', anchor: 'codeArchGrid' },
      { route: '#/project/m0/metrics', label: '03 板端实测证据墙 & ASan', anchor: 'metrics' }
    ]
  },
  {
    id: 'm1',
    group: 'project',
    route: '#/project/m1',
    breadcrumb: '项目实战 / M1 图像采集',
    title: 'M1 · V4L2 图像采集 · DMA-BUF 与并发队列',
    short: 'M1 V4L2 图像采集',
    goal: '理解 MPLANE 1-plane NV12 采集、VIDIOC_EXPBUF 导出 DMA-BUF、缓冲配额公式以及 Aliasing shared_ptr 与锁外析构防死锁。',
    sections: ['diagrams'],
    defaultTab: 'm1-overview',
    children: [
      { route: '#/project/m1', label: '01 全链路框图 & 方案对比', tab: 'm1-overview' },
      { route: '#/project/m1/dmabuf', label: '02 DMA-BUF 零拷贝 & 配额', tab: 'dataflow' },
      { route: '#/project/m1/capture', label: '03 采集完整流程 (open→stop)', tab: 'v4l2' },
      { route: '#/project/m1/lifetime', label: '04 Aliasing 指针生命周期', tab: 'lifetime' },
      { route: '#/project/m1/queue', label: '05 BoundedQueue 锁外析构', tab: 'queue' }
    ]
  },
  {
    id: 'm2',
    group: 'project',
    route: '#/project/m2',
    breadcrumb: '项目实战 / M2 AI 推理',
    title: 'M2 · RGA3 硬件预处理 · RKNN 与 NEON 后处理',
    short: 'M2 AI 推理与优化',
    goal: '掌握 RGA3 硬件 Letterbox 零拷贝（1.99 ms）、9 输出 YOLOv8n 拆头与 INT8 16-bit 无分支 NEON 后处理（4.52×）。',
    sections: ['m2-diagrams'],
    defaultTab: 'm2-overview',
    children: [
      { route: '#/project/m2', label: '01 M2 全链路与 5 大难题', tab: 'm2-overview' },
      { route: '#/project/m2/rga', label: '02 RGA 7 步硬件零拷贝', tab: 'm2-rga' },
      { route: '#/project/m2/neon', label: '03 NEON 无分支 DFL 后处理', tab: 'm2-neon' },
      { route: '#/project/m2/int8', label: '04 INT8 量化与单核 30 FPS', tab: 'm2-int8' },
      { route: '#/project/m2/debug', label: '05 M2 实机排障与版本契约', tab: 'm2-debug' }
    ]
  },
  {
    id: 'm3',
    group: 'project',
    route: '#/project/m3',
    breadcrumb: '项目实战 / M3 音视频与多核池',
    title: 'M3 · 三核 NPU 池 · MPP 硬编解 · H1 缓存一致性',
    short: 'M3 音视频 & H1 排障',
    goal: '吃透 rknn_dup_context 3 核并行池（120.2 FPS）、Non-coherent DMA H1 2×2 正交排查、滑动窗口保序与原地 NV12 OSD。',
    sections: ['m3-npu-pool'],
    defaultTab: 'm3-arch',
    children: [
      { route: '#/project/m3', label: '01 三核架构总览 & 120 FPS', tab: 'm3-arch' },
      { route: '#/project/m3/dataflow', label: '02 数据流与零拷贝三形态', tab: 'm3-dataflow' },
      { route: '#/project/m3/reorder', label: '03 ReorderBuffer 与 DPB 隔离', tab: 'm3-reorder' },
      { route: '#/project/m3/concurrency', label: '04 并发原语与停机防线', tab: 'm3-concurrency' },
      { route: '#/project/m3/perf', label: '05 三核吞吐 3.92× 与 DVFS', tab: 'm3-perf' },
      { route: '#/project/m3/h1', label: '06 H1 缓存一致性排障 ★', tab: 'm3-h1' },
      { route: '#/project/m3/stream', label: '07 MPP + NV12 OSD + RTSP', tab: 'm3-stream' },
      { route: '#/project/m3/cases', label: '08 实机经典排障案例', tab: 'm3-cases' },
      { route: '#/project/m3/practice', label: '09 90s 口播与 12h 收尾', tab: 'm3-practice' }
    ]
  },
  {
    id: 'm4',
    group: 'project',
    route: '#/project/m4',
    breadcrumb: '项目实战 / M4 多路网关',
    title: 'M4 · 四路 60 FPS 边缘分析网关 · ByteTrack · MQTT',
    short: 'M4 多路分析网关',
    goal: '理解「状态私有、算力池化」设计：先准入（in_flight<=4）再发 frame_id、纯 C++17 无 ReID ByteTrack 与断连 18.2s 隔离。',
    sections: ['m4-gateway'],
    defaultTab: 'm4-flow',
    children: [
      { route: '#/project/m4', label: '01 四路流水线与准入保序', tab: 'm4-flow' },
      { route: '#/project/m4/decisions', label: '02 ByteTrack & 异步 MQTT', tab: 'm4-decisions' },
      { route: '#/project/m4/debug', label: '03 双故障隔离实证', tab: 'm4-debug' },
      { route: '#/project/m4/soak', label: '04 21 分钟四路稳态指标', tab: 'm4-soak' },
      { route: '#/project/m4/practice', label: '05 M4 60s 口播 & 问答', tab: 'm4-practice' }
    ]
  },
  {
    id: 'm5',
    group: 'project',
    route: '#/project/m5',
    breadcrumb: '项目实战 / M5 调优驱动与 12h',
    title: 'M5 · 大小核 SCHED_FIFO 调优 · IMX415 驱动 · 12h 拷机',
    short: 'M5 性能优化 & 12h',
    goal: '掌握 perf 定位 35.37% H.264 热点、Config C (A55+A76+FIFO20 P99 161.5ms)、IMX415 DTS/3A 闭环与 12h 259 万帧验证。',
    sections: ['m5-tuning'],
    defaultTab: 'm5-overview',
    children: [
      { route: '#/project/m5', label: '01 M5 三阶段闭环总览', tab: 'm5-overview' },
      { route: '#/project/m5/perf', label: '02 perf 热点 & Config A-D', tab: 'm5-perf' },
      { route: '#/project/m5/driver', label: '03 IMX415 DTS 与 3A 闭环', tab: 'm5-driver' },
      { route: '#/project/m5/debug', label: '04 7 大 Debug & 11/11 门禁', tab: 'm5-debug' },
      { route: '#/project/m5/soak', label: '05 12h 259 万帧曲线与边界', tab: 'm5-soak' },
      { route: '#/project/m5/practice', label: '06 M5 90s 口播与练习', tab: 'm5-practice' }
    ]
  },
  {
    id: 'm6',
    group: 'project',
    route: '#/project/m6',
    breadcrumb: '项目实战 / M6 量化与带宽',
    title: 'M6 · COCO 500 图 INT8 帕累托 · DMC/NPU 双扫频',
    short: 'M6 模型量化与带宽',
    goal: '量化评估 INT8 mAP 损失 (-0.5625 pp)、channel vs layer (+1.015 pp)、混合精度取舍、DMC DDR 扫频与 want_float=0 优化。',
    sections: ['m6-quant'],
    defaultTab: 'm6-eval',
    children: [
      { route: '#/project/m6', label: '01 COCO 500 图与实机排障', tab: 'm6-eval' },
      { route: '#/project/m6/pareto', label: '02 16 组帕累托方案对比', tab: 'm6-pareto' },
      { route: '#/project/m6/bandwidth', label: '03 DMC/NPU 扫频 & want_float', tab: 'm6-bandwidth' },
      { route: '#/project/m6/interview', label: '04 面试关注点与 60s 口播', tab: 'm6-interview' }
    ]
  },
  {
    id: 'single-board-overview',
    group: 'single-board',
    route: '#/project/single-board-overview',
    breadcrumb: '单板深化 / 全景流程图总览',
    title: 'M7–M12 单板深化全景流程图 · 链路定位、复测与网关总览',
    short: '🗺️ 单板深化全景流程图',
    goal: '一图看清 M7–M12 分别作用于单板 RK3588S 链路的哪一段、解决了什么核心瓶颈、M11 做了哪些关键校正以及 M12 如何闭环成网关。',
    sections: ['single-board-overview'],
    children: [
      { route: '#/project/single-board-overview#sb-flowchart-panel', label: '01 交互式全链路流程图', anchor: 'sb-flowchart-panel' },
      { route: '#/project/single-board-overview#sb-mapping-table', label: '02 M7–M12 链路问题与收益总表', anchor: 'sb-mapping-table' }
    ]
  },
  {
    id: 'm7',
    group: 'single-board',
    route: '#/project/m7',
    breadcrumb: '单板深化 / M7 零拷贝与掩码',
    title: 'M7 · 原生 NC1HWC2 零拷贝 · NEON · YOLOv8n-seg 三后端',
    short: 'M7 零拷贝 & seg 掩码',
    goal: '破解 INT8 score_sum 8036/8400 跨步读反转慢，掌握 NEON 连续块归约（152.482 FPS / CPU −33 pp）与 Mali-G610 UMA dispatch 拐点。',
    sections: ['m7-zerocopy'],
    defaultTab: 'm7-overview',
    children: [
      { route: '#/project/m7', label: '01 全景 · 31图 Parity & 排障', tab: 'm7-overview' },
      { route: '#/project/m7/det', label: '02 DET 单/三核 & 1080P 回放', tab: 'm7-det' },
      { route: '#/project/m7/seg', label: '03 seg 三后端与 UMA 拐点', tab: 'm7-seg' },
      { route: '#/project/m7/notes', label: '04 60s 口播 · 8 追问 · 锚点', tab: 'm7-notes' }
    ]
  },
  {
    id: 'm8',
    group: 'single-board',
    route: '#/project/m8',
    breadcrumb: '单板深化 / M8 图手术与 ViT',
    title: 'M8 · ONNX 图手术 · CLIP-ViT 混合量化 · vdotq_s32 检索',
    short: 'M8 图手术 · ViT · DotProd',
    goal: '理解 ReduceMax CPU 回退与 6 输出纯 NPU（158.227 FPS）、CLIP hyb_norm 28 层恢复（73.6%（COCO 1k 校后））与 50k 向量 DDR Roofline（1.793 ms）。',
    sections: ['m8-surgery'],
    defaultTab: 'm8-yolo',
    children: [
      { route: '#/project/m8', label: '01 YOLOv8n 四代图手术', tab: 'm8-yolo' },
      { route: '#/project/m8/clip', label: '02 CLIP-ViT 与 225层敏感度', tab: 'm8-clip' },
      { route: '#/project/m8/vector', label: '03 vdotq_s32 DDR Roofline', tab: 'm8-vector' },
      { route: '#/project/m8/notes', label: '04 60s 口播 · 8 追问 · 锚点', tab: 'm8-notes' }
    ]
  },
  {
    id: 'm9',
    group: 'single-board',
    route: '#/project/m9',
    breadcrumb: '单板深化 / M9 IPC 与 RKLLM',
    title: 'M9 · SCM_RIGHTS dma-buf 零拷贝 IPC · RKLLM Roofline 访存瓶颈',
    short: 'M9 零拷贝 IPC & RKLLM',
    goal: '掌握跨进程 AF_UNIX SCM_RIGHTS 零拷贝（0.393 ms / 26.5×–324.1×（HW，已复测））、W8A8 vs G128 折损与 LPDDR4X 15.84 GB/s（100 Hz DMC 实测） 访存瓶颈实证。',
    sections: ['m9-llm-ipc'],
    defaultTab: 'm9-ipc',
    children: [
      { route: '#/project/m9', label: '01 SCM_RIGHTS dma-buf IPC', tab: 'm9-ipc' },
      { route: '#/project/m9/matrix', label: '02 3模型×3长度 (W8A8 vs G128)', tab: 'm9-matrix' },
      { route: '#/project/m9/roofline', label: '03 DMC×NPU Roofline 扫频', tab: 'm9-roofline' },
      { route: '#/project/m9/notes', label: '04 60s 口播 · 8 追问 · 锚点', tab: 'm9-notes' }
    ]
  },
  {
    id: 'm10',
    group: 'single-board',
    route: '#/project/m10',
    breadcrumb: '单板深化 / M10 Perfetto & QoS',
    title: 'M10 · Perfetto 无锁飞行记录仪 · 单芯片异构 QoS 调度',
    short: 'M10 Perfetto & 异构 QoS',
    goal: '掌握 POSIX Shm CAS+seqlock 无锁环、ev_probe 分频（0.7332% CPU）、7 组 QoS 消融（miss25% 89.5%→29.5%（policy_b））与三大硬件边界。',
    sections: ['m10-qos'],
    defaultTab: 'm10-probe',
    children: [
      { route: '#/project/m10', label: '01 FlightRecorder & ev_probe', tab: 'm10-probe' },
      { route: '#/project/m10/qos', label: '02 7组共部署 QoS 消融', tab: 'm10-qos-ablation' },
      { route: '#/project/m10/perfetto', label: '03 Perfetto 跨轨道与边界', tab: 'm10-perfetto' },
      { route: '#/project/m10/notes', label: '04 60s 口播 · 8 追问 · 锚点', tab: 'm10-notes' }
    ]
  },
  {
    id: 'm11',
    group: 'single-board',
    route: '#/project/m11',
    breadcrumb: '单板深化 / M11 复测与收尾',
    title: 'M11 · 科学复测校正 · OpenCL DMA-BUF · 4×A76 扫库 · 全量 ftrace',
    short: 'M11 复测校正 & 收尾',
    goal: '掌握 M11 Part A 复测纠偏（Holm/Bootstrap/uncached/DMC）、B2-1 (st_dev, st_ino) LRU、B3-1 4×A76 带宽对照与 B4-1 全量 94k ftrace 归因。',
    sections: ['m11-closeout'],
    defaultTab: 'm11-part-a',
    children: [
      { route: '#/project/m11', label: '01 Part A 复测校正 (A1–A6)', tab: 'm11-part-a' },
      { route: '#/project/m11/part-b', label: '02 Part B 收尾与整改 (B1–B5)', tab: 'm11-part-b' },
      { route: '#/project/m11/corrections', label: '03 面试红黑榜（5 大校正）', tab: 'm11-corrections' },
      { route: '#/project/m11/notes', label: '04 60s 口播 · 10 追问 · 锚点', tab: 'm11-notes' }
    ]
  },
  {
    id: 'm12',
    group: 'single-board',
    route: '#/project/m12',
    breadcrumb: '单板深化 / M12 多模态网关',
    title: 'M12 · 事件驱动多模态网关 · 9 段分解与 30 分钟长测',
    short: 'M12 多模态网关 & 长测',
    goal: '掌握单命令 YAML 多模态网关、9 段延迟分解（pipe_e2e 41.47 ms）、RGA ROI 裁剪、FD 单例审计、524 项干扰检索与 30m 长测证据。',
    sections: ['m12-gateway'],
    defaultTab: 'm12-arch',
    children: [
      { route: '#/project/m12', label: '01 架构与核心模块', tab: 'm12-arch' },
      { route: '#/project/m12/latency', label: '02 9 段延迟分解 & FD 审计', tab: 'm12-latency' },
      { route: '#/project/m12/eval', label: '03 干扰检索 · 描述 · 误报 · 30m', tab: 'm12-eval' },
      { route: '#/project/m12/notes', label: '04 60s 口播 · 10 追问 · 锚点', tab: 'm12-notes' }
    ]
  },

  // Foundations
  {
    id: 'cpp',
    group: 'foundations',
    route: '#/cpp',
    breadcrumb: '基础知识 / C / C++17',
    title: 'C / C++17 嵌入式实战（左值右值 · 移动 · Lambda · RAII · 并发）',
    short: 'C / C++17 核心实战',
    goal: '将现代 C++ 核心语言机制与 EdgeVision-RK 源码深度绑定：从 O(1) Move-only fd、Aliasing 智能指针到 ARMv8 弱内存序。',
    sections: ['cpp17-embedded'],
    children: [
      { route: '#/cpp', label: '总纲 · 三大实战支柱', anchor: 'cpp17-pillars' },
      { route: '#/cpp/lvalue-rvalue', label: '01 左值、右值与引用分工', anchor: 'cpp17-values' },
      { route: '#/cpp/move', label: '02 移动语义与五法则', anchor: 'cpp17-move' },
      { route: '#/cpp/lambda', label: '03 Lambda 与表达式捕获', anchor: 'cpp17-lambda' },
      { route: '#/cpp/raii', label: '04 RAII 与智能指针 ★', anchor: 'cpp17-raii' },
      { route: '#/cpp/concurrency', label: '05 并行与并发 & ARM 内存序', anchor: 'cpp17-concurrency' }
    ]
  },
  {
    id: 'linux',
    group: 'foundations',
    route: '#/linux',
    breadcrumb: '基础知识 / Linux 驱动 (V4L2)',
    title: 'Linux V4L2 摄像头驱动从 0 到 1（L0–L5 + 30 讲提炼）',
    short: 'Linux V4L2 驱动精讲',
    goal: '结合 30 讲系统知识与 1N IMX415 源码，理清 v4l2_device/subdev/video_device、DTS OF Graph、probe/ops、3A 闭环与 vb2。',
    sections: ['v4l2-deep'],
    defaultTab: 'v4l2-l0',
    children: [
      { route: '#/linux', label: 'L0 硬件双面与五对象全景', tab: 'v4l2-l0' },
      { route: '#/linux/dts', label: 'L1 设备树 DTS 与 OF Graph', tab: 'v4l2-l1' },
      { route: '#/linux/sensor', label: 'L2 Sensor 驱动精读 (imx415)', tab: 'v4l2-l2' },
      { route: '#/linux/mc-3a', label: 'L3 异步绑定 · MC 与 3A 闭环', tab: 'v4l2-l3' },
      { route: '#/linux/vb2', label: 'L4 vb2 引擎与四层零拷贝', tab: 'v4l2-l4' },
      { route: '#/linux/bringup', label: 'L5 1N 排障手册 & 30 讲索引', tab: 'v4l2-l5' }
    ]
  },
  {
    id: 'linux-ipc',
    group: 'foundations',
    route: '#/linux/ipc',
    breadcrumb: '基础知识 / Linux 系统编程',
    title: 'Linux IPC · eventfd / Self-Pipe 唤醒与异步信号安全',
    short: 'Linux IPC & 信号停机',
    goal: '理解单进程共享 DMA-BUF vs MediaMTX 进程分离边界、eventfd/WakePipe + poll() 唤醒与 pthread_sigmask + sigtimedwait 安全退出。',
    sections: ['linux-ipc-doc'],
    children: [
      { route: '#/linux/ipc#ipc-boundary', label: '01 进程边界与隔离决策', anchor: 'ipc-boundary' },
      { route: '#/linux/ipc#ipc-mechanisms', label: '02 IPC 与唤醒原语对比表', anchor: 'ipc-mechanisms' },
      { route: '#/linux/ipc#ipc-signal-flow', label: '03 统一唤醒闭环图', anchor: 'ipc-signal-flow' },
      { route: '#/linux/ipc#ipc-code', label: '04 源码片段与面试追问', anchor: 'ipc-code' }
    ]
  },
  {
    id: 'network',
    group: 'foundations',
    route: '#/network',
    breadcrumb: '基础知识 / 网络编程',
    title: '网络编程 · RTSP/TCP 流媒体与零依赖 POSIX MQTT 3.1.1',
    short: '网络编程 (RTSP/MQTT)',
    goal: '理解千兆 RTSP Interleaved TCP、RtspSource 等 IDR 状态机、手写非阻塞 POSIX MQTT 客户端与 SIGPIPE 隔离机制。',
    sections: ['network-doc'],
    children: [
      { route: '#/network#net-rtsp', label: '01 RTSP/TCP vs UDP 选型', anchor: 'net-rtsp' },
      { route: '#/network#net-mqtt', label: '02 手写 POSIX MQTT 3.1.1', anchor: 'net-mqtt' },
      { route: '#/network#net-code', label: '03 非阻塞发包与高频追问', anchor: 'net-code' }
    ]
  },
  {
    id: 'os',
    group: 'foundations',
    route: '#/os',
    breadcrumb: '基础知识 / 操作系统与体系结构',
    title: '操作系统 · Cache 一致性 · ARMv8 内存序 · 异构调度',
    short: '操作系统 & 硬件体系',
    goal: '打通 CPU L1–L3 Cache 与伪共享、Non-coherent DMA 与 MT_NORMAL_NC、dmb ish 边界、IOMMU 页表及大小核 SCHED_FIFO 调度。',
    sections: ['os-doc'],
    children: [
      { route: '#/os#os-cache-dma', label: '01 Cache · 伪共享 & DMA', anchor: 'os-cache-dma' },
      { route: '#/os#os-memory-order', label: '02 ARMv8 弱内存序 & dmb', anchor: 'os-memory-order' },
      { route: '#/os#os-vmem-sched', label: '03 IOMMU · 调度与 ASan', anchor: 'os-vmem-sched' }
    ]
  },
  {
    id: 'edge-ai',
    group: 'foundations',
    route: '#/edge-ai',
    breadcrumb: '基础知识 / 端侧 AI 部署',
    title: '端侧 AI 部署完整框架（图优化 · 量化 · 排布 · 并发 · 卸载）',
    short: '端侧 AI 部署框架',
    goal: '建立面向 RKNN / TensorRT 的通用端侧部署方法论：ONNX 9 输出截断、仿射量化推导、NC1HWC2 零拷贝、多核调度与 NEON 卸载。',
    sections: ['edge-ai-guide'],
    children: [
      { route: '#/edge-ai', label: '01 五大支柱全景', anchor: 'edge-ai-guide' },
      { route: '#/edge-ai/graph', label: '02 图导出与 9 输出拆头', anchor: 'edgeAiNotes' },
      { route: '#/edge-ai/ptq', label: '03 量化原理与直尺速通', anchor: 'quantDecisionMatrix' },
      { route: '#/edge-ai/layout', label: '04 NPU 排布与零拷贝', anchor: 'npuLayoutAndZeroCopy' },
      { route: '#/edge-ai/sched', label: '05 多核并发与 NEON 卸载', anchor: 'multiCoreScheduling' }
    ]
  },

  // Interview Training
  {
    id: 'interview-cockpit',
    group: 'interview',
    route: '#/interview/cockpit',
    breadcrumb: '面试训练 / 考前 10 分钟速查',
    title: '⚡ 面试 10 分钟速查中控台 & 全项目实测证据墙',
    short: '⚡ 10 分钟速查中控台',
    goal: '临场考前快速过一遍：3 分钟项目全景总述稿、10 个防混淆核心指标卡、简历条目直达映射与全阶段 Benchmark/ASan 证据。',
    sections: ['interview-cockpit', 'metrics'],
    children: []
  },
  {
    id: 'interview-chains',
    group: 'interview',
    route: '#/interview/chains',
    breadcrumb: '面试训练 / 连环追问',
    title: '🌳 7 条大厂“一问到底”连环追问树',
    short: '🌳 7 条连环追问树',
    goal: '模拟大厂技术面深挖路径：沿着因果链连串应答 4–6 问（含 M7–M10 单板算子链与 M11–M12 复测·多模态网关链）。',
    sections: ['interview'],
    defaultAnchor: 'deepDiveChains',
    children: []
  },
  {
    id: 'interview-bank',
    group: 'interview',
    route: '#/interview/bank',
    breadcrumb: '面试训练 / 去重题库',
    title: '📝 去重交互式面试题库（支持单题直达 #/interview/q23）',
    short: '📝 去重题库 (支持单题 URL)',
    goal: '按技术域与 7 条追问链筛选刷题并打卡（含 M7–M12 新增 52 题），支持通过独立链接直接定位高难追问。',
    sections: ['interview'],
    defaultAnchor: 'qaList',
    children: [
      { route: '#/interview/bank', label: '全部 去重题库浏览', anchor: 'qaList' },
      { route: '#/interview/q2', label: '直达 Q2 · Aliasing 生命周期', questionId: 'q2' },
      { route: '#/interview/q23', label: '直达 Q23 · INT8 整数预过滤 ★', questionId: 'q23' },
      { route: '#/interview/q54', label: '直达 Q54 · H1 缓存一致性', questionId: 'q54' },
      { route: '#/interview/q79', label: '直达 Q79 · NC1HWC2 反转慢', questionId: 'q79' },
      { route: '#/interview/q90', label: '直达 Q90 · 6-out 158.2 FPS', questionId: 'q90' },
      { route: '#/interview/q113', label: '直达 Q113 · Holm 推翻限流', questionId: 'q113' },
      { route: '#/interview/q118', label: '直达 Q118 · 4×A76 vs LLM DMC', questionId: 'q118' },
      { route: '#/interview/q125', label: '直达 Q125 · FD 单例审计', questionId: 'q125' },
      { route: '#/interview/q127', label: '直达 Q127 · 524 项干扰检索', questionId: 'q127' }
    ]
  }
];

function initDocPortal() {
  if (typeof window === 'undefined' || !document.body || typeof document.createElement !== 'function') {
    return;
  }

  const sidebarEl = document.getElementById('docSidebar');
  const pageHeaderEl = document.getElementById('docPageHeader');
  const mainEl = document.getElementById('docMain');
  const tocEl = document.getElementById('docToc');
  const pagerEl = document.getElementById('docPager');
  const restoredBannerEl = document.getElementById('docRestoredBanner');
  const restoredTextEl = document.getElementById('docRestoredText');
  const restoredCloseBtn = document.getElementById('docRestoredClose');
  const overallProgressEl = document.getElementById('docOverallProgressText');
  const progressPillBtn = document.getElementById('docProgressPill');
  const interviewModeBtn = document.getElementById('docInterviewModeBtn');
  const themeBtn = document.getElementById('docThemeBtn');
  const themeIconEl = document.getElementById('docThemeIcon');
  const themeLabelEl = document.getElementById('docThemeLabel');

  const searchModal = document.getElementById('docSearchModal');
  const searchOpenBtn = document.getElementById('docSearchOpenBtn');
  const searchCloseBtn = document.getElementById('docSearchCloseBtn');
  const searchBackdrop = document.getElementById('docSearchBackdrop');
  const searchInput = document.getElementById('docSearchInput');
  const searchResults = document.getElementById('docSearchResults');

  if (!sidebarEl || !pageHeaderEl || !mainEl || !tocEl || !pagerEl) {
    return;
  }

  // Load persisted states
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage errors
    }
  }

  const chapterMastery = loadJson(DOC_MASTERY_KEY, {});
  const collapsedGroups = new Set();
  const collapsedChapters = new Set();

  function getChapterChecks(chapterId) {
    const rec = chapterMastery[chapterId] || {};
    return {
      understand: Boolean(rec.understand),
      source: Boolean(rec.source),
      implement: Boolean(rec.implement),
      interview: Boolean(rec.interview)
    };
  }

  function countChapterDone(chapterId) {
    const c = getChapterChecks(chapterId);
    return (c.understand ? 1 : 0) + (c.source ? 1 : 0) + (c.implement ? 1 : 0) + (c.interview ? 1 : 0);
  }

  function updateOverallProgress() {
    const totalChecks = docChapters.length * 4;
    let doneChecks = 0;
    docChapters.forEach((ch) => {
      doneChecks += countChapterDone(ch.id);
    });
    const pct = totalChecks ? Math.round((doneChecks / totalChecks) * 100) : 0;
    if (overallProgressEl) {
      overallProgressEl.textContent = `${pct}%`;
    }
  }

  // Theme & Interview Mode
  function applyTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (themeBtn) themeBtn.setAttribute('aria-pressed', String(dark));
    if (themeIconEl) themeIconEl.textContent = dark ? '☀️' : '🌙';
    if (themeLabelEl) themeLabelEl.textContent = dark ? '亮色' : '暗黑';
  }

  let isDark = loadJson(DOC_THEME_KEY, false) === true;
  applyTheme(isDark);
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      isDark = !isDark;
      saveJson(DOC_THEME_KEY, isDark);
      applyTheme(isDark);
    });
  }

  function applyInterviewMode(on) {
    document.body.classList.toggle('interview-mode', on);
    if (interviewModeBtn) interviewModeBtn.setAttribute('aria-pressed', String(on));
  }
  let isInterviewMode = loadJson(DOC_INTERVIEW_MODE_KEY, false) === true;
  applyInterviewMode(isInterviewMode);
  if (interviewModeBtn) {
    interviewModeBtn.addEventListener('click', () => {
      isInterviewMode = !isInterviewMode;
      saveJson(DOC_INTERVIEW_MODE_KEY, isInterviewMode);
      applyInterviewMode(isInterviewMode);
    });
  }

  if (progressPillBtn) {
    progressPillBtn.addEventListener('click', () => {
      window.location.hash = '#/interview/cockpit';
    });
  }

  // Resolve route descriptor -> { chapter, tab, anchor, questionId, journeyNode, normalizedRoute }
  const routeExactMap = new Map();
  docChapters.forEach((ch) => {
    routeExactMap.set(ch.route, { chapter: ch, tab: ch.defaultTab || null, anchor: ch.defaultAnchor || null });
    (ch.children || []).forEach((child) => {
      const baseChildRoute = child.route.split('#').slice(0, 2).join('#');
      const trailingAnchor = child.route.split('#')[2] || child.anchor || null;
      routeExactMap.set(child.route, {
        chapter: ch,
        tab: child.tab || ch.defaultTab || null,
        anchor: trailingAnchor,
        questionId: child.questionId || null,
        journeyNode: child.journeyNode || null
      });
      if (baseChildRoute && !routeExactMap.has(baseChildRoute)) {
        routeExactMap.set(baseChildRoute, {
          chapter: ch,
          tab: child.tab || ch.defaultTab || null,
          anchor: trailingAnchor,
          questionId: child.questionId || null,
          journeyNode: child.journeyNode || null
        });
      }
    });
  });

  // Tab -> Route reverse map
  const tabToRouteMap = new Map();
  docChapters.forEach((ch) => {
    (ch.children || []).forEach((c) => {
      if (c.tab) {
        tabToRouteMap.set(c.tab, c.route);
      }
    });
  });

  function findChapterByElementId(elId) {
    if (!elId) return null;
    const el = document.getElementById(elId);
    if (!el) return null;
    const ownerSection = el.closest('main#docMain > section');
    if (!ownerSection) return null;
    return docChapters.find((ch) => ch.sections.includes(ownerSection.id)) || null;
  }

  function resolveHash(rawHash) {
    let h = (rawHash || '').trim();
    if (!h || h === '#') {
      return { chapter: docChapters[0], tab: null, anchor: null, canonicalRoute: '#/home' };
    }

    // Legacy hash aliases (#overview, #cpp17-raii, #diagrams, #interview, etc.)
    if (!h.startsWith('#/')) {
      const bareId = h.replace(/^#/, '');
      if (bareId === 'frame-journey') return resolveHash('#/project/frame-journey');
      if (bareId === 'interview-cockpit' || bareId === 'metrics') return resolveHash('#/interview/cockpit');
      if (bareId === 'interview') return resolveHash('#/interview/bank');
      const owner = findChapterByElementId(bareId);
      if (owner) {
        const matchedChild = (owner.children || []).find((c) => c.anchor === bareId);
        return {
          chapter: owner,
          tab: (matchedChild && matchedChild.tab) || owner.defaultTab || null,
          anchor: bareId,
          canonicalRoute: (matchedChild && matchedChild.route) || `${owner.route}#${bareId}`
        };
      }
      return { chapter: docChapters[0], tab: null, anchor: null, canonicalRoute: '#/home' };
    }

    // Exact match first
    if (routeExactMap.has(h)) {
      const m = routeExactMap.get(h);
      return { ...m, canonicalRoute: h };
    }

    // Interview single question deep link: #/interview/q23 or #/interview/23
    const qMatch = h.match(/^#\/interview\/(?:q)?(\d+)$/i);
    if (qMatch) {
      const qId = `q${qMatch[1]}`;
      const bankCh = docChapters.find((c) => c.id === 'interview-bank');
      return { chapter: bankCh, tab: null, anchor: null, questionId: qId, canonicalRoute: `#/interview/${qId}` };
    }

    // Frame journey single node deep link: #/project/frame-journey/<nodeId>
    const jMatch = h.match(/^#\/project\/frame-journey\/([a-z0-9_]+)$/i);
    if (jMatch) {
      const jCh = docChapters.find((c) => c.id === 'frame-journey');
      return { chapter: jCh, tab: null, anchor: null, journeyNode: jMatch[1], canonicalRoute: h };
    }

    // Sub-anchor inside a doc route: #/linux/ipc#ipc-mechanisms or #/cpp#cpp17-raii
    const secondHashIdx = h.indexOf('#', 2);
    if (secondHashIdx !== -1) {
      const baseRoute = h.slice(0, secondHashIdx);
      const subAnchor = h.slice(secondHashIdx + 1);
      if (routeExactMap.has(baseRoute)) {
        const m = routeExactMap.get(baseRoute);
        return { ...m, anchor: subAnchor, canonicalRoute: h };
      }
    }

    // Prefix fallback by chapter route
    const chPrefix = [...docChapters]
      .sort((a, b) => b.route.length - a.route.length)
      .find((c) => h.startsWith(c.route));
    if (chPrefix) {
      return { chapter: chPrefix, tab: chPrefix.defaultTab || null, anchor: null, canonicalRoute: h };
    }

    return { chapter: docChapters[0], tab: null, anchor: null, canonicalRoute: '#/home' };
  }

  let currentChapter = docChapters[0];
  let currentCanonicalRoute = '#/home';
  let isInitialRestoring = false;

  // Render Left Sidebar
  function renderSidebar() {
    const homeCh = docChapters[0];
    const homeActive = currentChapter.id === 'home';

    const groupsHtml = docGroups
      .map((grp) => {
        const items = docChapters.filter((ch) => ch.group === grp.id);
        const isGroupCollapsed = collapsedGroups.has(grp.id);
        return `
          <div class="doc-nav-group ${isGroupCollapsed ? 'collapsed' : ''}" data-doc-group="${grp.id}">
            <button type="button" class="doc-nav-group-toggle" data-toggle-group="${grp.id}">
              <span>${isGroupCollapsed ? '▸' : '▾'} ${escapeHtml(grp.label)}</span>
              <span>${items.length}</span>
            </button>
            <div class="doc-nav-group-list">
              ${items
                .map((ch) => {
                  const hasChildren = ch.children && ch.children.length > 0;
                  const isChActive = currentChapter.id === ch.id;
                  const isChCollapsed = hasChildren && collapsedChapters.has(ch.id);
                  const done = countChapterDone(ch.id);
                  return `
                    <div class="doc-chapter-wrap ${isChCollapsed ? 'collapsed' : ''}" data-doc-chapter="${ch.id}">
                      <div class="doc-chapter-row">
                        <button type="button" class="doc-chapter-caret ${hasChildren ? '' : 'is-leaf'}" data-toggle-chapter="${ch.id}" aria-label="展开或折叠子节">
                          ${isChCollapsed ? '▸' : '▾'}
                        </button>
                        <a href="${escapeHtml(ch.route)}" class="doc-chapter-link ${isChActive ? 'active' : ''}" title="${escapeHtml(ch.title)}">
                          <span class="doc-chapter-title">${escapeHtml(ch.short)}</span>
                          <span class="doc-chapter-badge ${done === 4 ? 'is-done' : ''}">${done === 4 ? '✓' : `${done}/4`}</span>
                        </a>
                      </div>
                      ${
                        hasChildren
                          ? `<div class="doc-sub-list">
                              ${ch.children
                                .map((sub) => {
                                  const subActive = currentCanonicalRoute === sub.route || (sub.route.includes('#') && currentCanonicalRoute === sub.route);
                                  return `<a href="${escapeHtml(sub.route)}" class="doc-sub-link ${subActive ? 'active' : ''}">${escapeHtml(sub.label)}</a>`;
                                })
                                .join('')}
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');

    sidebarEl.innerHTML = `
      <a href="#/home" class="doc-sidebar-home ${homeActive ? 'active' : ''}">
        <span>🏠 学习首页 · 双板全景</span>
        <span class="doc-chapter-badge ${countChapterDone('home') === 4 ? 'is-done' : ''}">${countChapterDone('home')}/4</span>
      </a>
      ${groupsHtml}
    `;

    sidebarEl.querySelectorAll('[data-toggle-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = btn.dataset.toggleGroup;
        if (collapsedGroups.has(g)) collapsedGroups.delete(g);
        else collapsedGroups.add(g);
        renderSidebar();
      });
    });

    sidebarEl.querySelectorAll('[data-toggle-chapter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const cid = btn.dataset.toggleChapter;
        if (collapsedChapters.has(cid)) collapsedChapters.delete(cid);
        else collapsedChapters.add(cid);
        renderSidebar();
      });
    });
  }

  // Copy helper
  function copyText(text, btn, defaultHtml) {
    const done = () => {
      if (!btn) return;
      btn.classList.add('copied');
      const prev = defaultHtml || btn.innerHTML;
      btn.textContent = '已复制 ✓';
      setTimeout(() => {
        btn.classList.remove('copied');
        btn.innerHTML = prev;
      }, 1600);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // Ignore fallback failure
      }
      document.body.removeChild(ta);
      done();
    }
  }

  function buildFullShareUrl(route) {
    const base = window.location.href.split('#')[0];
    return `${base}${route}`;
  }

  // Render Page Header
  function renderPageHeader() {
    const done = countChapterDone(currentChapter.id);
    pageHeaderEl.innerHTML = `
      <div class="doc-breadcrumb-row">
        <div class="doc-breadcrumb">
          <span>文档手册</span>
          <span>›</span>
          <span>${escapeHtml(currentChapter.breadcrumb)}</span>
        </div>
        <div class="doc-header-actions">
          <span class="doc-route-code" id="docRouteBadge">${escapeHtml(currentCanonicalRoute)}</span>
          <button type="button" class="doc-copy-url-btn" id="docCopyPageUrlBtn">🔗 复制本节独立 URL</button>
          <span class="tag ${done === 4 ? 'tag-done' : 'tag-wip'}">本章掌握 ${done}/4</span>
        </div>
      </div>
      <h1 class="doc-page-title">${escapeHtml(currentChapter.title)}</h1>
      <p class="doc-learning-goal"><strong>🎯 学习目标：</strong>${escapeHtml(currentChapter.goal)}</p>
      <div class="doc-interview-banner">🎯 面试模式已开启：下方页面已高亮所有口播标准稿、追问考点框与关键实验数据口径。</div>
    `;

    const copyBtn = document.getElementById('docCopyPageUrlBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        copyText(buildFullShareUrl(currentCanonicalRoute), copyBtn, '🔗 复制本节独立 URL');
      });
    }
  }

  // Render Bottom Previous / Next Pager
  function renderPager() {
    const idx = docChapters.findIndex((c) => c.id === currentChapter.id);
    const prevCh = idx > 0 ? docChapters[idx - 1] : null;
    const nextCh = idx >= 0 && idx < docChapters.length - 1 ? docChapters[idx + 1] : null;

    pagerEl.innerHTML = `
      ${
        prevCh
          ? `<a href="${escapeHtml(prevCh.route)}" class="doc-pager-card prev">
              <span class="doc-pager-dir">← 上一节</span>
              <span class="doc-pager-title">${escapeHtml(prevCh.short)}</span>
              <span class="doc-pager-sub">${escapeHtml(prevCh.breadcrumb)}</span>
            </a>`
          : `<div></div>`
      }
      ${
        nextCh
          ? `<a href="${escapeHtml(nextCh.route)}" class="doc-pager-card next">
              <span class="doc-pager-dir">下一节 →</span>
              <span class="doc-pager-title">${escapeHtml(nextCh.short)}</span>
              <span class="doc-pager-sub">${escapeHtml(nextCh.breadcrumb)}</span>
            </a>`
          : `<div></div>`
      }
    `;
  }

  // Attach copyable `#` anchor buttons on visible headings and populate Right TOC + 4-Check Mastery
  let tocItemsCache = [];
  function renderRightToc() {
    const activeSections = currentChapter.sections
      .map((sid) => document.getElementById(sid))
      .filter(Boolean);

    // Check if primary section has tabs
    const tabBtns = [];
    activeSections.forEach((sec) => {
      sec.querySelectorAll('.tabs .tab').forEach((tb) => tabBtns.push(tb));
    });

    // Collect visible headings (avoid hidden tab panels)
    const headings = [];
    let autoCounter = 1;
    activeSections.forEach((sec) => {
      const els = sec.querySelectorAll('h2, h3');
      els.forEach((h) => {
        const tabPanel = h.closest('.tab-panel');
        if (tabPanel && !tabPanel.classList.contains('active')) {
          return;
        }
        const hostPanel = h.closest('.panel') || h;
        const targetId = hostPanel.id || h.id || `doc-sec-${currentChapter.id}-${autoCounter++}`;
        if (!hostPanel.id && !h.id) {
          h.id = targetId;
        }
        // Attach copy anchor button once
        if (!h.querySelector('.doc-anchor-btn')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'doc-anchor-btn';
          btn.title = '复制本小节直达链接';
          btn.textContent = '#';
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const subRoute = `${currentChapter.route}#${targetId}`;
            window.history.replaceState(null, '', subRoute);
            copyText(buildFullShareUrl(subRoute), btn, '#');
          });
          h.appendChild(btn);
        }
        const cleanTitle = Array.from(h.childNodes)
          .filter((n) => !(n.nodeType === 1 && n.classList.contains('doc-anchor-btn')))
          .map((n) => n.textContent || '')
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanTitle) {
          headings.push({
            id: targetId,
            el: h,
            label: cleanTitle,
            level: h.tagName === 'H2' ? 2 : 3
          });
        }
      });
    });

    tocItemsCache = headings;

    const checks = getChapterChecks(currentChapter.id);
    const doneCount = countChapterDone(currentChapter.id);

    const tabsTocHtml = tabBtns.length
      ? `
        <div class="doc-toc-title" style="margin-bottom:6px;">📑 本章分节标签</div>
        <div class="doc-toc-list" style="margin-bottom:14px;">
          ${tabBtns
            .map((tb) => {
              const tName = tb.dataset.tab;
              const isAct = tb.classList.contains('active');
              const tRoute = tabToRouteMap.get(tName) || '';
              return `<button type="button" class="doc-toc-link ${isAct ? 'active' : ''}" data-toc-tab="${escapeHtml(tName)}" data-toc-route="${escapeHtml(tRoute)}">${escapeHtml(tb.textContent.trim())}</button>`;
            })
            .join('')}
        </div>
      `
      : '';

    const headingsHtml = headings.length
      ? headings
          .slice(0, 18)
          .map(
            (item, i) => `
          <button type="button" class="doc-toc-link ${item.level === 3 && headings.some((x) => x.level === 2) ? 'is-sub' : ''}" data-toc-scroll="${escapeHtml(item.id)}">
            <span>${String(i + 1).padStart(2, '0')}. ${escapeHtml(item.label.length > 26 ? `${item.label.slice(0, 26)}…` : item.label)}</span>
          </button>
        `
          )
          .join('')
      : `<div style="font-size:12px; color:var(--subtle);">当前视图无更多子标题</div>`;

    tocEl.innerHTML = `
      ${tabsTocHtml}
      <div class="doc-toc-title">本页目录</div>
      <div class="doc-toc-list" id="docTocHeadingList">${headingsHtml}</div>
      <hr class="doc-toc-divider" />
      <div class="doc-mastery-box">
        <div class="doc-mastery-head">
          <strong>学习状态（本章）</strong>
          <span class="doc-mastery-score" id="docChapterMasteryScore">${doneCount} / 4</span>
        </div>
        <div class="doc-mastery-list">
          <label class="doc-mastery-item">
            <input type="checkbox" data-doc-check="understand" ${checks.understand ? 'checked' : ''} />
            <span>理解原理</span>
          </label>
          <label class="doc-mastery-item">
            <input type="checkbox" data-doc-check="source" ${checks.source ? 'checked' : ''} />
            <span>阅读源码</span>
          </label>
          <label class="doc-mastery-item">
            <input type="checkbox" data-doc-check="implement" ${checks.implement ? 'checked' : ''} />
            <span>独立实现</span>
          </label>
          <label class="doc-mastery-item">
            <input type="checkbox" data-doc-check="interview" ${checks.interview ? 'checked' : ''} />
            <span>面试讲解</span>
          </label>
        </div>
      </div>
      <div class="doc-toc-quick-card">
        <strong>直达与检索提示</strong><br/>
        • 按 <code>Ctrl+K</code> 全局搜索任意概念或 Q1–Q去重题库号<br/>
        • 悬停标题点击 <code>#</code> 可复制该小节独立 URL<br/>
        • 阅读位置与勾选状态自动保存在本地
      </div>
    `;

    tocEl.querySelectorAll('[data-toc-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetRoute = btn.dataset.tocRoute;
        const tabName = btn.dataset.tocTab;
        if (targetRoute) {
          window.location.hash = targetRoute;
        } else if (tabName) {
          const domTab = document.querySelector(`.tab[data-tab="${tabName}"]`);
          if (domTab) domTab.click();
          renderRightToc();
        }
      });
    });

    tocEl.querySelectorAll('[data-toc-scroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const el = document.getElementById(btn.dataset.tocScroll);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    tocEl.querySelectorAll('[data-doc-check]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const field = cb.dataset.docCheck;
        if (!chapterMastery[currentChapter.id]) {
          chapterMastery[currentChapter.id] = {};
        }
        chapterMastery[currentChapter.id][field] = cb.checked;
        saveJson(DOC_MASTERY_KEY, chapterMastery);
        updateOverallProgress();
        renderSidebar();
        const sc = document.getElementById('docChapterMasteryScore');
        if (sc) sc.textContent = `${countChapterDone(currentChapter.id)} / 4`;
        const tag = pageHeaderEl.querySelector('.doc-header-actions .tag');
        if (tag) {
          const d = countChapterDone(currentChapter.id);
          tag.textContent = `本章掌握 ${d}/4`;
          tag.className = `tag ${d === 4 ? 'tag-done' : 'tag-wip'}`;
        }
      });
    });
  }

  // Sync URL hash whenever user manually clicks an internal .tab button
  document.querySelectorAll('.tabs .tab').forEach((tb) => {
    tb.addEventListener('click', () => {
      const mappedRoute = tabToRouteMap.get(tb.dataset.tab);
      if (mappedRoute && window.location.hash !== mappedRoute) {
        currentCanonicalRoute = mappedRoute;
        window.history.replaceState(null, '', mappedRoute);
        saveJson(DOC_LAST_ROUTE_KEY, mappedRoute);
        renderSidebar();
        const badge = document.getElementById('docRouteBadge');
        if (badge) badge.textContent = mappedRoute;
      }
      setTimeout(renderRightToc, 20);
    });
  });

  // Activate a resolved route
  function activateResolvedRoute(rawHash, options = {}) {
    const resolved = resolveHash(rawHash);
    currentChapter = resolved.chapter;
    currentCanonicalRoute = resolved.canonicalRoute || resolved.chapter.route;

    // Expand group & chapter in sidebar
    if (currentChapter.group) collapsedGroups.delete(currentChapter.group);
    collapsedChapters.delete(currentChapter.id);

    // Show only target sections
    const allSections = mainEl.querySelectorAll(':scope > section');
    allSections.forEach((sec) => {
      sec.classList.toggle('doc-section-active', currentChapter.sections.includes(sec.id));
    });

    // Activate matching tab if applicable
    if (resolved.tab) {
      const tabBtn = document.querySelector(`.tab[data-tab="${resolved.tab}"]`);
      if (tabBtn && !tabBtn.classList.contains('active')) {
        tabBtn.click();
      }
    }

    // Special deep links: single interview question (#/interview/q23)
    document.querySelectorAll('.qa-card.qa-highlight').forEach((c) => c.classList.remove('qa-highlight'));
    if (resolved.questionId) {
      const resetDom = document.querySelector('#filterBar [data-filter="all"]');
      if (resetDom) resetDom.click();
      const resetChain = document.querySelector('#chainFilterBar [data-chain-filter-btn="all"]');
      if (resetChain) resetChain.click();
    }

    // Special deep link: Frame Journey single node (#/project/frame-journey/v4l2_dmabuf)
    if (resolved.journeyNode) {
      if (typeof window.__journeySelectNode === 'function') {
        window.__journeySelectNode(resolved.journeyNode);
      } else {
        const jPill = document.querySelector(`[data-journey-pill="${resolved.journeyNode}"]`);
        if (jPill) jPill.click();
      }
    }

    renderSidebar();
    renderPageHeader();
    renderPager();
    renderRightToc();

    if (!options.skipSave) {
      saveJson(DOC_LAST_ROUTE_KEY, currentCanonicalRoute);
    }

    // Scroll handling: use instant deterministic scroll on route change
    const scrollTargetTop = (el, centerOffset) => {
      const rect = el.getBoundingClientRect();
      const absTop = rect.top + window.scrollY;
      const offset = centerOffset ? Math.max(82, Math.floor((window.innerHeight - Math.min(rect.height, 400)) / 2)) : 78;
      window.scrollTo({ top: Math.max(0, absTop - offset), behavior: 'instant' });
    };

    requestAnimationFrame(() => {
      if (resolved.questionId) {
        const card = document.querySelector(`.qa-card[data-id="${resolved.questionId}"]`);
        if (card) {
          if (!card.classList.contains('open')) {
            const sumBtn = card.querySelector('.qa-summary');
            if (sumBtn) sumBtn.click();
          }
          card.classList.add('qa-highlight');
          scrollTargetTop(card, true);
          return;
        }
      }

      if (resolved.anchor) {
        const target = document.getElementById(resolved.anchor);
        if (target) {
          scrollTargetTop(target, false);
          return;
        }
      }

      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }

  // Expose cross-jump handler for resume anchors & deepDiveChains buttons
  window.__docJump = (sectionId, tabName) => {
    let targetRoute = null;
    if (tabName && tabToRouteMap.has(tabName)) {
      targetRoute = tabToRouteMap.get(tabName);
    } else if (sectionId) {
      const owner = findChapterByElementId(sectionId);
      if (owner) {
        targetRoute = owner.route === `#/${sectionId}` ? owner.route : `${owner.route}#${sectionId}`;
      }
    }
    if (targetRoute) {
      window.location.hash = targetRoute;
    } else {
      activateResolvedRoute(`#${sectionId || ''}`);
    }
  };

  // ScrollSpy for Right TOC headings
  let spyTick = false;
  window.addEventListener('scroll', () => {
    if (spyTick || !tocItemsCache.length) return;
    spyTick = true;
    requestAnimationFrame(() => {
      spyTick = false;
      let activeId = tocItemsCache[0].id;
      const offset = 110;
      for (const item of tocItemsCache) {
        const rect = item.el.getBoundingClientRect();
        if (rect.top <= offset) {
          activeId = item.id;
        }
      }
      tocEl.querySelectorAll('[data-toc-scroll]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tocScroll === activeId);
      });
    });
  }, { passive: true });

  // Global Ctrl+K Search Index & Modal
  const searchIndex = [];
  function buildSearchIndex() {
    if (searchIndex.length) return;
    docChapters.forEach((ch) => {
      searchIndex.push({
        kind: '章节',
        title: ch.title,
        sub: `${ch.breadcrumb} · ${ch.goal}`,
        route: ch.route,
        keywords: `${ch.short} ${ch.title} ${ch.goal}`.toLowerCase()
      });
      (ch.children || []).forEach((sub) => {
        searchIndex.push({
          kind: '小节',
          title: `${ch.short} › ${sub.label}`,
          sub: ch.breadcrumb,
          route: sub.route,
          keywords: `${ch.short} ${sub.label} ${sub.route}`.toLowerCase()
        });
      });
    });

    if (typeof journeyNodes !== 'undefined' && Array.isArray(journeyNodes)) {
      journeyNodes.forEach((jn) => {
        searchIndex.push({
          kind: '旅程节点',
          title: `${jn.step} ${jn.title}`,
          sub: `${jn.device} · ${jn.process} · ${jn.carrier}`,
          route: `#/project/frame-journey/${jn.id}`,
          keywords: `${jn.title} ${jn.short} ${jn.carrier} ${jn.source} ${jn.qa}`.toLowerCase()
        });
      });
    }

    if (typeof interviewQuestions !== 'undefined' && Array.isArray(interviewQuestions)) {
      interviewQuestions.forEach((q) => {
        searchIndex.push({
          kind: '面试题',
          title: `${q.id.toUpperCase()} · ${q.question}`,
          sub: `${q.tag} · ${q.ref}`,
          route: `#/interview/${q.id}`,
          keywords: `${q.id} ${q.tag} ${q.question} ${q.focus} ${q.answer} ${q.ref}`.toLowerCase()
        });
      });
    }

    if (typeof codeModules !== 'undefined' && Array.isArray(codeModules)) {
      codeModules.forEach((cm) => {
        searchIndex.push({
          kind: '代码库',
          title: `${cm.target} · ${cm.title}`,
          sub: `${cm.files} · ${cm.desc}`,
          route: '#/project/m0/code-map',
          keywords: `${cm.target} ${cm.title} ${cm.files} ${cm.desc}`.toLowerCase()
        });
      });
    }

    if (typeof designDecisionsData !== 'undefined' && Array.isArray(designDecisionsData)) {
      designDecisionsData.forEach((dd) => {
        searchIndex.push({
          kind: '设计决策',
          title: `${dd.question} → ${dd.choice}`,
          sub: dd.reason,
          route: '#/project/design-decisions',
          keywords: `${dd.question} ${dd.choice} ${dd.reason} ${dd.tradeoff} ${dd.verified}`.toLowerCase()
        });
      });
    }

    if (typeof coreObjectsData !== 'undefined' && Array.isArray(coreObjectsData)) {
      coreObjectsData.forEach((obj) => {
        searchIndex.push({
          kind: '核心对象',
          title: `${obj.name} (${obj.role})`,
          sub: obj.definedAt,
          route: '#/project/objects',
          keywords: `${obj.name} ${obj.role} ${obj.definedAt} ${obj.fields} ${obj.faults}`.toLowerCase()
        });
      });
    }
  }

  let selectedSearchIdx = 0;
  let currentMatches = [];

  function renderSearchResults(query) {
    buildSearchIndex();
    const q = (query || '').trim().toLowerCase();
    currentMatches = q
      ? searchIndex.filter((item) => item.keywords.includes(q) || item.route.toLowerCase().includes(q)).slice(0, 24)
      : searchIndex.slice(0, 14);

    if (selectedSearchIdx >= currentMatches.length) {
      selectedSearchIdx = 0;
    }

    if (!currentMatches.length) {
      searchResults.innerHTML = `<div style="padding:20px; text-align:center; color:var(--subtle); font-size:13px;">未找到与 “${escapeHtml(query)}” 匹配的内容，换个关键词（如 dma_fd、raii、q23、ByteTrack、3A）试试</div>`;
      return;
    }

    searchResults.innerHTML = currentMatches
      .map(
        (m, idx) => `
      <button type="button" class="doc-search-item ${idx === selectedSearchIdx ? 'active' : ''}" data-search-route="${escapeHtml(m.route)}">
        <div>
          <div class="doc-search-item-title">[${escapeHtml(m.kind)}] ${escapeHtml(m.title)}</div>
          <div class="doc-search-item-sub">${escapeHtml(m.sub)}</div>
        </div>
        <span class="doc-search-item-route">${escapeHtml(m.route)}</span>
      </button>
    `
      )
      .join('');

    searchResults.querySelectorAll('[data-search-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.searchRoute;
        closeSearchModal();
        window.location.hash = target;
      });
    });
  }

  function openSearchModal(initialQuery) {
    if (!searchModal) return;
    searchModal.hidden = false;
    selectedSearchIdx = 0;
    if (searchInput) {
      searchInput.value = initialQuery || '';
      renderSearchResults(searchInput.value);
      setTimeout(() => searchInput.focus(), 10);
    }
  }

  function closeSearchModal() {
    if (!searchModal) return;
    searchModal.hidden = true;
  }

  if (searchOpenBtn) searchOpenBtn.addEventListener('click', () => openSearchModal(''));
  if (searchCloseBtn) searchCloseBtn.addEventListener('click', closeSearchModal);
  if (searchBackdrop) searchBackdrop.addEventListener('click', closeSearchModal);

  if (searchModal) {
    searchModal.querySelectorAll('[data-search-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (searchInput) {
          searchInput.value = chip.dataset.searchPreset;
          selectedSearchIdx = 0;
          renderSearchResults(searchInput.value);
          searchInput.focus();
        }
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      selectedSearchIdx = 0;
      renderSearchResults(searchInput.value);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentMatches.length) {
          selectedSearchIdx = (selectedSearchIdx + 1) % currentMatches.length;
          renderSearchResults(searchInput.value);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentMatches.length) {
          selectedSearchIdx = (selectedSearchIdx - 1 + currentMatches.length) % currentMatches.length;
          renderSearchResults(searchInput.value);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = currentMatches[selectedSearchIdx];
        if (chosen) {
          closeSearchModal();
          window.location.hash = chosen.route;
        }
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchModal && searchModal.hidden) openSearchModal('');
      else closeSearchModal();
    } else if (e.key === 'Escape' && searchModal && !searchModal.hidden) {
      closeSearchModal();
    }
  });

  if (restoredCloseBtn && restoredBannerEl) {
    restoredCloseBtn.addEventListener('click', () => {
      restoredBannerEl.hidden = true;
    });
  }

  // Handle initial route & auto-restore last reading position
  window.addEventListener('hashchange', () => {
    if (restoredBannerEl && !isInitialRestoring) restoredBannerEl.hidden = true;
    isInitialRestoring = false;
    activateResolvedRoute(window.location.hash);
  });

  updateOverallProgress();

  const initialHash = window.location.hash;
  if (!initialHash || initialHash === '#') {
    const savedRoute = loadJson(DOC_LAST_ROUTE_KEY, null);
    if (savedRoute && typeof savedRoute === 'string' && savedRoute !== '#/home') {
      isInitialRestoring = true;
      window.history.replaceState(null, '', savedRoute);
      activateResolvedRoute(savedRoute, { instant: true, skipSave: true });
      if (restoredBannerEl && restoredTextEl) {
        restoredTextEl.textContent = `📌 已自动恢复上次阅读位置：${currentChapter.title} (${savedRoute})`;
        restoredBannerEl.hidden = false;
      }
    } else {
      window.history.replaceState(null, '', '#/home');
      activateResolvedRoute('#/home', { instant: true });
    }
  } else {
    activateResolvedRoute(initialHash, { instant: true });
  }
}

if (!window.EV_PORTAL_V2) initDocPortal();

// ============================================================================
// P0/P1 Architecture & System Explorers Data + Renderers
// ============================================================================
const designDecisionsData = [
  {
    id: 'dd1',
    question: '为什么使用双板？',
    choice: '鲁班猫 1N (RK3566) + 鲁班猫 4 (RK3588S)',
    short: '模拟真实前端 IPC + 后端分析网关',
    demand: '既要完成 MIPI Sensor 采集推流，又要承担多路硬解、6 TOPS INT8 NPU 推理与重编码，模拟海康/大华工业级生产拓扑。',
    options: 'A. 单板 RK3588S 自采自推（缺少网络视频流边界）；B. RK3566 + RK3588S 双板千兆直连分工。',
    reason: '真实安防与机器人边缘盒往往前端相机远端部署、后端分析机房集中接入；双板天然引入编码、网络抖动、重连等工程课题。',
    tradeoff: '增加跨板 H.264 编解码、RTSP 建链延迟与双机时间/配置协同管理成本。',
    verified: '双板 eth0 RTT 0.68ms；12h 跨夜跑满 2,592,094 帧、60.0003 FPS 零崩溃。'
  },
  {
    id: 'dd2',
    question: '为什么摄像头接在 RK3566？',
    choice: '采集推流与 AI 分析物理分离',
    short: '硬件专长分工与网络化部署',
    demand: '让前段专心做好 IMX415 2-lane CSI、rkisp 3A 与编码推流，避免采集与 NPU 抢占同一套 DDR/CPU。',
    options: 'A. 摄像头直插 RK3588S；B. 接 RK3566 作前端智能 IPC，经千兆网供流 1 真 + 3 模拟流。',
    reason: 'RK3566 自带独立 ISP + MPP H.264 硬编足够喂满 1080P15 采集编码，4 号机全力服务 4 路 RTSP 解码与 3 核 NPU。',
    tradeoff: '必须解决 1N Linux 6.1 DTS 2-lane 与 rkaiq_3A_server 闭环，及千兆网线 4 路并发。',
    verified: '1N 12h05m 发布 652,509 帧 0 丢帧，VmRSS 稳居 29,228 KiB（FD=22）。'
  },
  {
    id: 'dd3',
    question: '为什么使用 RTSP？',
    choice: '独立 MediaMTX 进程 + RTSP over TCP',
    short: '流接入解耦与客户端通用兼容性',
    demand: '兼容多路 FFmpeg 拉流、Windows VLC/ffprobe 抽检验帧，并防止慢速拉流客户端拖垮分析/采集主进程。',
    options: 'A. 裸 TCP 自定义二进制协议；B. 进程内自写 RTSP Server；C. 独立 MediaMTX + RTSP/TCP。',
    reason: 'MediaMTX 将外部多播放器会话、缓冲与分析进程彻底隔离；RTSP over TCP 消除 UDP 丢 MTU 导致整组 P 帧花屏的风险。',
    tradeoff: '多出一个守护进程，且需处理推流重连时 Wait-IDR 与 MediaMTX 队列大小。',
    verified: '30:05 连续拉流 27,066 帧 drop=0、-xerror exit=0；短暂重启 MediaMTX 约 3s 自动重连。'
  },
  {
    id: 'dd4',
    question: '为什么使用 H.264？',
    choice: 'MPP 硬件 H.264 编码（Annex-B，GOP=15，无 B 帧）',
    short: '压缩 76× 适配千兆网且保低延迟',
    demand: '四路 1080P15 原始 NV12 高达 1.49 Gbps，直接超过千兆以太网理论带宽，必须压缩后经网口传输。',
    options: 'A. 传原始 NV12（1.49 Gbps 爆网）；B. MJPEG；C. libx264 软编（CPU 144.2%）；D. MPP 硬编。',
    reason: 'MPP 硬件将带宽从 373.25 Mbps 压到 4.804 Mbps，1N CPU 仅占 14.8%（较软编降 89.7%），无 B 帧避免重排延迟。',
    tradeoff: '引入单帧硬编 (~20.3ms on 1N / ~10.5ms on 4) 与硬解 (~66.5ms P50) 延迟，且需维护 Annex-B + SPS/PPS/IDR 门禁。',
    verified: 'ev_ipc 实测每帧编码 20.332 ms、码率 4.804 Mbps、CPU 14.804%。'
  },
  {
    id: 'dd5',
    question: '为什么使用 NV12？',
    choice: '硬件全链路统一 1-plane / 对齐 NV12',
    short: '打通 ISP → V4L2 → MPP → RGA → OSD',
    demand: '减少 CPU 色彩空间转换（如 NV12↔BGR888 吃光单核且倍增带宽），让外设直接消费同一格式。',
    options: 'A. 采集即转 BGR888；B. 2-plane NV12M（双 FD）；C. 连续 1-plane NV12。',
    reason: '1N rkisp、MPP 硬编/硬解、RGA3 缩放与自研 OsdDrawer 全部原生认 NV12；1-plane 每帧只需 1 次 mmap 和 1 个 dma_fd。',
    tradeoff: '4 号机 MPP 解码输出强制按 16 行对齐为 ver_stride=1088，下游计算 UV 起点必须严守 1920×1088（否则提前 15,360 B 花屏）。',
    verified: '1N 实测 1-plane 3,110,400 B；4 号机 test_osd 单测锁定 2048×1088 边界防线。'
  },
  {
    id: 'dd6',
    question: '为什么使用 DMA-BUF？',
    choice: '跨硬件外设传 dma_fd + CPU 算图走 IOCTL_SYNC',
    short: '物理页直通外设，消除全帧 CPU 拷贝',
    demand: '每帧 3–4 MB 图像在多路 60 FPS 下若靠 CPU memcpy 搬运，将产生 GB/s 级 DDR 压力并冲刷 L2/L3 Cache。',
    options: 'A. 用户态 memcpy 虚地址；B. V4L2 USERPTR；C. DMA-BUF FD（外设用 uncached-dma32，OSD 写隔离副本）。',
    reason: 'V4L2 EXPBUF、MPP DRM 池、RGA3 与 RKNN 均可通过 fd 直接映射 IOMMU 页表访问物理 DDR。',
    tradeoff: '必须解决 RK3588S Non-coherent DMA 缓存撕裂（M3 H1）并严格管理多核并发释放生命周期。',
    verified: 'RGA 直写 RKNN DMA-BUF 将预处理压至 1.990 ms（CPU 8.58%）；H1 切换 uncached-dma32 达成 50/50 零故障。'
  },
  {
    id: 'dd7',
    question: '为什么使用有界队列？',
    choice: 'BoundedQueue（DropOldest 采集端 / Block 推理池）',
    short: '兜底内存水位并控制实时端到端延迟',
    demand: '下游 NPU 或网络偶发抖动时，必须既不无限积压引发 OOM，又不让画面变成几秒前的“历史录像”。',
    options: 'A. std::queue 无界队列；B. 全部无限阻塞；C. 采集/MQTT 用 DropOldest，NPU 池配合准入用 Block。',
    reason: 'ev_ipc 用 buffer_count-2 (容量2) DropOldest；4 号机前置 in_flight<=4 准入丢旧，确保积压有绝对上界且延迟不漂移。',
    tradeoff: '满载超额时会丢弃老帧；且 pop/drop 必须用 std::list::splice 在锁外析构 shared_ptr 防死锁。',
    verified: 'test_queue 验证 4P4C ASan/TSan 零竞争；12h 拷机 4 号机丢帧率仅 0.0006%。'
  },
  {
    id: 'dd8',
    question: '为什么每路独立保序？',
    choice: 'ChannelInference + 独立 ReorderBuffer',
    short: '避免跨路互相拖累与假编号缺口',
    demand: '4 路并发共享 3 核 NPU 池时，第 0 路断流或延迟波动绝不能卡死第 1–3 路输出。',
    options: 'A. 全局单一把 ReorderBuffer；B. 不保序直接画框；C. 每路独立 ChannelInference + ReorderBuffer。',
    reason: '各自只按本路单调 frame_id 排序，ResultSink 无锁按 channel_id 路由分发；且先过 in_flight<=4 准入才发 frame_id，消除假缺口。',
    tradeoff: '若 NPU Core 间耗时差异拉大，ReorderBuffer 最坏保留 window_=3 帧租约直到前置帧到达。',
    verified: '21m 与 12h 压测四路 reorder_skips 全部为 0；单路注入断流期间其余三路保持 15 FPS 零受累。'
  },
  {
    id: 'dd9',
    question: '为什么共享 NPU Pool？',
    choice: '单一 3 核任务池（rknn_dup_context 共享权重）',
    short: '兼顾 DVFS 高频与 4 路削峰填谷',
    demand: '4 路流如何高效利用 RK3588S 3 个独立 NPU 核心？',
    options: 'A. 4 路各绑 1 个独享实例（多出 1 路抢核且权重翻 4 倍）；B. RKNN NPU_CORE_AUTO；C. 单 3 核池 CORE_0/1/2。',
    reason: '共享权重节省内存、避免核间冷迁，且 4 路任何一路空窗瞬间算力立刻补给其余 3 路，吃满最高 1GHz DVFS。',
    tradeoff: '4 路并发抢 3 核引入乱序完成问题，必须配套 ChannelInference 准入与 ReorderBuffer。',
    verified: '三核离线达 120.245 FPS（单核 3.92×）；21m 四路核载极度均衡：30.01% / 30.34% / 30.35%。'
  },
  {
    id: 'dd10',
    question: '为什么使用 ByteTrack？',
    choice: '纯 C++17 手写无 ReID ByteTracker（8D Kalman + 匈牙利）',
    short: '跨帧赋予 track_id 消除漏检闪烁与告警风暴',
    demand: '需要稳定的目标 track_id 以支持 MQTT 5 秒冷却去重（否则每帧都会重复报警）且不能抢占 NPU 算力。',
    options: 'A. 每帧无状态直接上报；B. DeepSORT（加跑 ReID CNN 模型）；C. 无 ReID ByteTrack + 同类门控。',
    reason: '省去 N×FPS 次 ReID NPU 推理，利用低分框第二阶段匹配捞回短时遮挡目标，并仅限 Tracked 状态防漂移。',
    tradeoff: '手写 4×4 矩阵求逆与精确匈牙利匹配算法；依赖前级 ReorderBuffer 保证 Δt=1 单调推进。',
    verified: '0 OpenCV/Eigen 依赖直接跑通 ASan/TSan CTest；12h 准确输出 89,955 条带 track_id JSON。'
  },
  {
    id: 'dd11',
    question: '为什么 MQTT 异步发送？',
    choice: 'ev-mqtt 独立线程 + DropOldest(256) + WakePipe + poll()',
    short: '彻底隔离网络阻塞与 Broker 离线故障',
    demand: 'MQTT 连接与 TCP 重传超时若跑在视频输出线程里，Broker 掉线一秒就会拖崩 60 FPS 视频流。',
    options: 'A. 输出线程同步 send()；B. 引入 libmosquitto 外部重库；C. 手写纯 C++17 POSIX TCP + WakePipe。',
    reason: '输出线程调 report() 只是纳秒级进队列并写 1 字节管道，全局忽略 SIGPIPE 后 Broker 彻底崩溃也不影响视频流。',
    tradeoff: '需手工编码 MQTT 3.1.1 变长报文头与非阻塞 connect/KeepAlive 状态机。',
    verified: '强杀 Mosquitto Broker 18.229 秒期间四路 60 FPS 零掉帧、零阻塞；12h 89,955/89,955 条 100% 校验。'
  },
  {
    id: 'dd12',
    question: '为什么需要 RGA 隔离副本？',
    choice: '有框帧用 RGA3 拷贝至可复用的 uncached DMA-BUF 再画 OSD',
    short: '严守 H.264 解码器 DPB 参考帧只读边界',
    demand: '必须在输出视频上画检测框与 track_id，又绝不能写坏 H.264 P 帧正在参考的原解码帧表面。',
    options: 'A. 直接在 MppDecoder 输出帧画框（导致残影雪花传染）；B. 每帧无条件拷贝；C. 仅在有框时用 RGA 隔离复制（OsdSurface）。',
    reason: 'H.264 解码器可能仍在用输出帧作后续 P 帧参考（DPB）；按路复用一块 uncached OsdSurface 仅耗时 2.0 ms 且零内存增长。',
    tradeoff: '多分配每路 ~2.99 MiB 的隔离表面及 2 ms RGA blit 开销；无框帧跳过直接零拷贝进编码器。',
    verified: '实流长测 30:05 全帧带框无任何 DPB 撕裂拖尾残影。'
  }
];

function initDesignDecisionExplorer() {
  const root = document.getElementById('designDecisionExplorer');
  if (!root) return;
  let activeId = designDecisionsData[0].id;

  function render() {
    const item = designDecisionsData.find((d) => d.id === activeId) || designDecisionsData[0];
    root.innerHTML = `
      <div class="doc-explorer-cols">
        <div class="doc-selector-list">
          ${designDecisionsData
            .map(
              (d, idx) => `
            <button type="button" class="doc-selector-btn ${d.id === item.id ? 'active' : ''}" data-dd-id="${d.id}">
              <div class="doc-selector-title">${String(idx + 1).padStart(2, '0')}. ${escapeHtml(d.question)}</div>
              <div class="doc-selector-sub">${escapeHtml(d.choice)}</div>
            </button>
          `
            )
            .join('')}
        </div>
        <div class="doc-detail-card">
          <div class="arch-inspector-badges">
            <span class="arch-chip">当前选择：${escapeHtml(item.choice)}</span>
            <span class="tag tag-done">${escapeHtml(item.short)}</span>
          </div>
          <h4>${escapeHtml(item.question)}</h4>
          <div class="doc-derivation-chain">
            <div class="doc-deriv-step is-full">
              <div class="doc-deriv-label">① 需求约束（Demand）</div>
              ${escapeHtml(item.demand)}
            </div>
            <div class="doc-deriv-step is-full">
              <div class="doc-deriv-label">② 可选方案（Alternatives）</div>
              ${escapeHtml(item.options)}
            </div>
            <div class="doc-deriv-step">
              <div class="doc-deriv-label">③ 当前方案（Decision）</div>
              <strong>${escapeHtml(item.choice)}</strong>
            </div>
            <div class="doc-deriv-step">
              <div class="doc-deriv-label">④ 选择理由（Rationale）</div>
              ${escapeHtml(item.reason)}
            </div>
            <div class="doc-deriv-step">
              <div class="doc-deriv-label">⑤ 引入的代价（Trade-off）</div>
              ${escapeHtml(item.tradeoff)}
            </div>
            <div class="doc-deriv-step">
              <div class="doc-deriv-label">⑥ 板端实测验证（Verified）</div>
              ${escapeHtml(item.verified)}
            </div>
          </div>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-dd-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeId = btn.dataset.ddId;
        render();
      });
    });
  }
  render();
}

const lifecyclePrograms = {
  edge_vision: {
    name: '4 号机分析网关：edge_vision (src/pipeline/stream_main.cpp)',
    summary: '多路 RTSP 拉流 → MPP 硬解 → 首帧懒启动 3 核 NPU 池 → 每路保序/跟踪/OSD/编码/MQTT 全闭环',
    phases: [
      { stage: '1. CLI 参数解析', calls: 'ev::parse_stream_options(argc, argv)', detail: '校验 --model、1..4 路 --channel ID,SRC,OUT、--pool(1|3)、--pin-a76、--rt-prio(1..99) 及 MQTT 配置，生成 client_id="edgevision-<pid>"。' },
      { stage: '2. 信号屏蔽 & 基线', calls: 'pthread_sigmask(SIG_BLOCK, SIGINT|SIGTERM) · signal(SIGPIPE, SIG_IGN) · open_fds()', detail: '在派生任何工作线程前屏蔽停机信号（工作线程自动继承），忽略 SIGPIPE 防止半关闭 Socket 误杀进程，记录 before FD 快照。' },
      { stage: '3. 构造 Gateway 与组件', calls: 'Gateway pipeline(options) → InferenceChannels · NpuPool · ChannelPipeline · MqttReporter', detail: 'InferenceChannels 创建每路 ChannelInference(capacity=4, ReorderBuffer(0,3))；NpuPool 构造容纳 4×4=16 的 Block 输入池；MqttReporter 立即起 ev-mqtt 线程。' },
      { stage: '4. 启动各路流水线线程', calls: 'channel->start(pool_, start_pool, reporter) · 启动 runner 线程', detail: '先起 output_ (ev-output，若设 --pin-a76/--rt-prio 则绑 A76+FIFO)，再起 input_ (ev-ingest，A55 收流硬解)。注意此时 NPU Pool 尚未开启 workers！' },
      { stage: '5. 首帧触发 NpuPool 启动', calls: 'Gateway::start_pool(first_frame) → start_mutex_ → NpuPool::start(config, first_frame)', detail: '任一路收到第一帧解码 NV12 时加 start_mutex_ 互斥进入，Core 0 加载 RKNN，Core 1/2 用 init_from() 复制上下文并串行 RGA 预热 3 个输入缓冲，随后派生 3 个 ev-npu 线程并置 accepting_=true。' },
      { stage: '6. 主线程停机监测', calls: 'while (!finished) sigtimedwait(&signals, 100ms) + pipeline.report(1s)', detail: '主线程每 100ms 轮询等待 SIGINT/SIGTERM 并每秒输出各路/总网关吞吐；收到信号后调 pipeline.stop() 打断 RtspSource。' },
      { stage: '7. 严格有序停机与资源清零', calls: 'stop() → join_input() → pool_.stop() → channels_inference_.close() → join_output() → reporter_->stop() → closelog()', detail: '上游全部停流退出后再停 NPU 池（input_.stop() + join 3 workers + output_.close()），随后关每路 ReorderBuffer 并等待 output_ 编码发完在途帧，最后停 MQTT 并核对 open_fds() == before。' }
    ]
  },
  ev_ipc: {
    name: '1N 采集推流端：ev_ipc (src/ipc/ipc_main.cpp)',
    summary: 'IMX415 V4L2 MPLANE 采图 → BoundedQueue(buffer_count-2) → MPP 硬编 H.264 → RTSP 推往 MediaMTX',
    phases: [
      { stage: '1. CLI 参数解析', calls: 'parse_options(argc, argv)', detail: '校验 --device (/dev/video0)、偶数宽高、--fps 15、--bitrate、--url (rtsp://...) 与可选目标帧数 --frames。' },
      { stage: '2. 信号屏蔽与清理掩码', calls: 'pthread_sigmask(SIG_BLOCK, SIGINT|SIGTERM) · signal(SIGINT/TERM, SIG_DFL) · signal(SIGPIPE, SIG_IGN)', detail: '防止后台监督器继承被忽略的 SIGINT；记录 open_fd_count() 初始快照 before。' },
      { stage: '3. 启动 V4l2Camera', calls: 'camera.open() → camera.start() · FrameQueue queue(buffer_count - 2)', detail: '协商 1920×1080 1-plane NV12，申请 4 块 mmap+EXPBUF 驱动缓冲；queue 容量设为 4 - 2 = 2（保留驱动与处理在途余量）。' },
      { stage: '4. 派生消费与生产异步任务', calls: 'std::async(launch::async, encode_frames) · std::async(launch::async, grab loop)', detail: '消费者首帧弹出时按实际 stride 初始化 MppEncoder 与 RtspPublisher（带 encoder.headers() SPS/PPS）；生产者 loop 调 camera.grab(200ms) 若 5s 无帧则报错退出。' },
      { stage: '5. 主线程等待与停机', calls: 'sigtimedwait(&signals, 100ms) → stop(): cancelled=true; queue.stop(); camera.stop()', detail: 'producer 跑完 --frames 或收到信号立即调用 stop()，camera.stop() 写 eventfd 毫秒级唤醒 poll() 退出抓帧。' },
      { stage: '6. join 异步任务与 FD 快照', calls: 'producer.get() → consumer.get() → ~V4l2Camera() → ::closelog() → open_fd_count()', detail: '注意额外调 ::closelog() 释放 MPP 首次开启编码器时在进程内打开的 syslog socket，确保退出 FD 快照与 before 严格一致（22 归位）。' }
    ]
  }
};

function initLifecycleExplorer() {
  const root = document.getElementById('lifecycleExplorer');
  if (!root) return;
  let activeProg = 'edge_vision';

  function render() {
    const p = lifecyclePrograms[activeProg];
    root.innerHTML = `
      <div class="doc-chip-grid">
        <button type="button" class="arch-inspector-btn ${activeProg === 'edge_vision' ? 'active' : ''}" data-lc-prog="edge_vision">4 号机主网关：edge_vision</button>
        <button type="button" class="arch-inspector-btn ${activeProg === 'ev_ipc' ? 'active' : ''}" data-lc-prog="ev_ipc">1N 前端采集：ev_ipc</button>
      </div>
      <div class="doc-detail-card">
        <h4>${escapeHtml(p.name)}</h4>
        <p style="margin:0 0 12px; font-size:13px; color:var(--muted);">${escapeHtml(p.summary)}</p>
        <div class="sub-table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:170px;">生命周期阶段</th>
                <th style="width:310px;">精确源码调用序列</th>
                <th>设计意图与关键并发保证</th>
              </tr>
            </thead>
            <tbody>
              ${p.phases
                .map(
                  (ph) => `
                <tr>
                  <td><strong>${escapeHtml(ph.stage)}</strong></td>
                  <td><code>${escapeHtml(ph.calls)}</code></td>
                  <td>${escapeHtml(ph.detail)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-lc-prog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeProg = btn.dataset.lcProg;
        render();
      });
    });
  }
  render();
}

const coreObjectsData = [
  {
    name: 'FrameBuffer',
    role: '全链路通用图像帧描述符',
    definedAt: 'src/common/frame_buffer.hpp (struct FrameBuffer)',
    fields: 'frame_id, channel_id, timestamp_us, width, height, hor_stride, ver_stride, format, dma_fd, virt_addr, size, release_cb；显式 = delete 禁止拷贝',
    creator: 'V4l2Camera::dequeue_locked()、MppDecoder::receive()、RknnDetector (dma_input)、OsdSurface',
    holder: '通过 std::shared_ptr<[const] FrameBuffer> 在 BoundedQueue、NpuPool、ReorderBuffer、Output 间传递',
    modifier: 'V4L2/MPP 原帧对外为 const 禁止改像素；RknnDetector 写灰边；OsdSurface 隔离副本允许 OsdDrawer 原地画 Y/UV',
    crossThread: '是：以 16B 控制块指针跨 capture/ingest → npu-worker → output 线程 std::move',
    backingAlloc: '不拥有物理内存：仅引用内核 vb2/DRM/dma_heap 分配的物理页（dma_fd + mmap virt_addr）',
    lifeEnd: '最后一个持有该 shared_ptr 的线程调用 reset() 或离开作用域时触发 ~FrameBuffer()',
    onDestroy: '执行 release_cb()（如 V4L2 VIDIOC_QBUF 还池或释放 MppFrame / Lease）',
    faults: '误允许拷贝会导致 release_cb 双重归还；在队列锁内析构可能引起锁重入死锁；ver_stride=1088 算错导致绿条。'
  },
  {
    name: 'BufferPool',
    role: 'V4L2 内核缓冲池与 mmap/EXPBUF 托管体',
    definedAt: 'src/capture/v4l2_camera.cpp (struct V4l2Camera::BufferPool)',
    fields: 'device fd, wake_fd (eventfd), streaming 标记, slots[4] (virt_addr/size/dma_fd/queued), mutex_',
    creator: 'V4l2Camera::open() 时以 std::make_shared<BufferPool> 分配',
    holder: 'V4l2Camera::pool_ 及每帧 HeldFrame::pool（强引用保活，防相机先析构）',
    modifier: 'V4l2Camera::start/grab/stop 与 release_cb（通过 weak_ptr::lock() 回交缓冲）',
    crossThread: 'pool 对象本身不动，其释放回调可能跨消费线程在末尾归还 QBUF 时调用',
    backingAlloc: '内核 vb2-dma-contig 驱动（VIDIOC_REQBUFS + mmap + VIDIOC_EXPBUF）',
    lifeEnd: '相机关闭且所有已经分发给下游的 HeldFrame 均销毁后释放',
    onDestroy: 'munmap 全部槽位、关闭全部 dma_fd、wake_fd 与 video_fd（FD 实测 4→4 归位）',
    faults: '未等旧帧全释放就重开同设备可能占着 /dev/video0；若 release_cb 拿强引用则有环引用风险。'
  },
  {
    name: 'V4l2Camera',
    role: '1N Linux V4L2 MPLANE 采集封装',
    definedAt: 'src/capture/v4l2_camera.hpp / .cpp',
    fields: 'config_ (1920×1080, buffer_count=4, export_dmabuf=true), mutex_, pool_',
    creator: 'ev_ipc / ev_capture_demo 主运行流程栈上创建',
    holder: '1N 运行函数局部作用域独享（不可拷贝）',
    modifier: 'open() / start() 初始化，grab(timeout_ms) 生产者线程采帧，stop() 停机线程唤醒',
    crossThread: 'grab() 在采集线程阻塞 poll(video_fd, wake_fd)；stop() 可从信号/停机线程安全调用',
    backingAlloc: '委托内部 BufferPool 管理内核缓冲',
    lifeEnd: 'ev_ipc 结束且 producer 退出后在 run() 返回时析构',
    onDestroy: '触发 stop() 并释放 V4l2Camera::pool_ 引用（若仍有在途帧则池延后随帧销毁）',
    faults: '1N 上若 dtb 未开 2-lane 或未跑 rkaiq_3A_server，STREAMON 会失败或采集全黑偏绿。'
  },
  {
    name: 'H264Packet',
    role: '跨网络/编解码器传递的 Annex-B H.264 访问单元',
    definedAt: 'src/codec/h264_packet.hpp',
    fields: 'std::vector<uint8_t> annex_b, timestamp_us, frame_id, keyframe',
    creator: 'MppEncoder::encode() 与 RtspSource::read()（复用局部实例）',
    holder: 'encode_frames / ingest / consume 线程栈局部持有（每帧覆盖写）',
    modifier: '编解码/拉流模块填充 annex_b 与 keyframe 标志（00 00 00 01 SPS/PPS/IDR 扫描）',
    crossThread: '单线程局部复用（先编码出 packet，重置输入 FrameBuffer，再同步 publish）',
    backingAlloc: 'std::vector 堆内存（单帧压缩后仅数十 KB，复用 capacity 避免频繁 malloc）',
    lifeEnd: '线程循环退出离开作用域析构',
    onDestroy: '释放 vector 内部字节缓冲区',
    faults: 'RtspSource 若未将 AVCC 长度头转成 Annex-B 起始码，MPP 解码器直接报错丢弃。'
  },
  {
    name: 'RtspSource',
    role: '4 号机 FFmpeg RTSP/TCP 拉流与等 IDR 恢复器',
    definedAt: 'src/stream/rtsp_source.hpp / .cpp',
    fields: 'url, AVFormatContext, AVBSFContext(h264_mp4toannexb), generation_, discarded_, stop_flag',
    creator: '每路 ChannelPipeline 成员构造时初始化（1..4 路独立隔离）',
    holder: 'ChannelPipeline 独享（每路各自一套，无跨路共享锁）',
    modifier: 'read() 仅在对应通道 ev-ingest 线程调用；stop() 由停机流程触发中断',
    crossThread: '仅 read() 与 stop() 两点交互（原子/中断回调打断 FFmpeg阻塞 IO）',
    backingAlloc: 'FFmpeg AVPacket 内部缓冲按包拷贝转为 H264Packet',
    lifeEnd: 'Gateway 析构、ChannelPipeline 销毁时释放',
    onDestroy: '关闭 RTSP TCP socket 与 AVFormatContext',
    faults: '断流重连后若不跳过首串非 IDR 帧，MPP 会直接输出灰屏马赛克；generation_ 不递增会导致未重置 DPB。'
  },
  {
    name: 'MppDecoder',
    role: 'RK3588S VPU 硬件 H.264 解码与 DRM 池管家',
    definedAt: 'src/codec/mpp_decoder.hpp / .cpp',
    fields: 'std::shared_ptr<Impl> impl_ (MppCtx, MppApi*, group[24], initialized), next_frame_id_',
    creator: 'ChannelPipeline::ingest() 线程栈上按需开启（收到首个 IDR 或流切换时 open()）',
    holder: 'ingest 线程直接持有，并通过 FrameLease::decoder 共享保活给每张未归还的解码帧',
    modifier: 'submit(packet) 送包、receive(frame) 取解码帧；info_change 时绑定 24 块 DRM 池',
    crossThread: 'open/submit/receive 均在 ev-ingest 单线程；帧释放回调可在任意下游线程触发',
    backingAlloc: 'mpp_buffer_group_get_internal(MPP_BUFFER_TYPE_DRM) limit=24, 单块 4,177,920 B',
    lifeEnd: 'ingest 退出且所有该路 FrameLease 销毁后（保证先于 mpp_destroy reset()）',
    onDestroy: '先 api->reset(context) 排空解码线程通知（避开 MPP 1.5.0 销毁挂死），再 mpp_destroy',
    faults: '下游长时间不释放帧租约耗尽 24 块 DRM 池导致 Decode 卡死；直接向输出帧画框破坏 DPB。'
  },
  {
    name: 'NpuPool',
    role: '3 核 RKNN 并发任务调度线程池',
    definedAt: 'src/inference/npu_pool.hpp / .cpp & npu_pool_rknn.cpp',
    fields: 'input_ BoundedQueue(Block, cap=16), output_ ReorderBuffer, workers_[3], processors_[3], sink_, accepting_',
    creator: 'Gateway 构造时创立容器，收到首解码帧后 start(config, first_frame) 拉起 3 个 worker',
    holder: 'Gateway（或单路 infer_demo）独享所有权',
    modifier: 'submit() 由 4 路 ev-ingest 并发投递；process() 由 3 个 ev-npu 线程串行抢单执行',
    crossThread: '多线程汇聚核心枢纽：多生产者 (4 ingest) → Block 队列 → 3 消费者 (npu) → sink',
    backingAlloc: '3 个 RknnWorker 各持独立 RgaRgbTarget(1.23 MB uncached-dma32) 并共享权重',
    lifeEnd: 'Gateway::run() 在 join_input() 之后显式调用 pool_.stop()，最后 ~Gateway 析构',
    onDestroy: '置 accepting_=false → input_.stop() → join 3 worker 线程 → 清 processors_ → output_.close()',
    faults: '如果不串行预热 3 个输入缓冲会踩 librga 1.9.2 H1 首帧撕裂；停机顺序反了会导致 worker 悬空。'
  },
  {
    name: 'ChannelInference',
    role: '单路并发准入限流与 Lease 租约控制器',
    definedAt: 'src/pipeline/gateway_inference.hpp',
    fields: 'capacity=4, next_ (单调帧号), ReorderBuffer results_(0, 3), std::atomic<size_t> in_flight_',
    creator: 'InferenceChannels 在 Gateway 启动前一次性按通道 ID 创建在 std::map（结构只读不变）',
    holder: 'InferenceChannels::channels_ 拥有；ChannelPipeline 持引用；Lease 持 shared_ptr<atomic> 计数',
    modifier: 'submit() 仅由该路 ingest 线程调；route() 由任意 NPU worker 调 results().push()',
    crossThread: 'in_flight_ 原子加减跨 ingest 分配与 output 帧析构（Lease 归零才释放！）',
    backingAlloc: '无图像缓冲：通过 Lease 将原 MppDecoder 帧与 view FrameBuffer 绑在一起',
    lifeEnd: '所有 NPU worker 停机且 output 线程排空后随 Gateway 销毁',
    onDestroy: 'map 析构清理尚未消费的尾部结果租约',
    faults: '若准入失败也递增 next_ 会在 ReorderBuffer 制造假缺口；capacity×4 不匹配池容会导致某路饿死跨路。'
  },
  {
    name: 'ReorderBuffer',
    role: '滑动窗口乱序恢复器（按路保序核心）',
    definedAt: 'src/inference/reorder_buffer.hpp / .cpp',
    fields: 'window_=3, next_, std::map pending_, std::deque ready_, mutex_, condition_variable ready_changed_',
    creator: 'ChannelInference 内嵌构造（或独立 NpuPool 默认成员）',
    holder: '归属各路 ChannelInference 独有，互不加锁干扰',
    modifier: 'push() 接收 NPU 结果并用 advance() 推进滑窗；pop()/try_pop() 消费有序结果',
    crossThread: '3 个 ev-npu worker 调 push()，对应路 ev-output 线程调 pop()；take() 先 unlock 再 move 赋出！',
    backingAlloc: '仅在 pending_/ready_ 中持有轻量 InferenceResult（框坐标 + frame shared_ptr）',
    lifeEnd: 'channels_inference_.close() 唤醒等待，join_output() 后析构',
    onDestroy: '清空未取结果并释放持有的帧租约',
    faults: '如果 take() 在持锁下直接执行 out = std::move(...) 覆盖旧 frame，可能触发锁内还帧死锁！'
  },
  {
    name: 'RknnDetector',
    role: 'RKNN Runtime 推理会话与 DMA-BUF 零拷贝引擎',
    definedAt: 'src/inference/rknn_detector.hpp / .cpp',
    fields: 'context (rknn_context), input_mem (rknn_tensor_mem*), input_frame (system-uncached-dma32), decoder (YoloPostProcess)',
    creator: 'NpuPool::start() 内 3 个 RknnWorker 各自创建（Core 0 调 init，Core 1/2 调 init_from）',
    holder: '被 RknnWorker 闭包 std::move 进 NpuPool::processors_[3]',
    modifier: '一个实例绑定一个固定 NPU 核，严格由对应单个 ev-npu 线程串行调用 infer_dma_input()',
    crossThread: '严禁跨线程共享同一 context；权重靠 rknn_dup_context 内部引用共享只读',
    backingAlloc: 'input_frame 从 /dev/dma_heap/system-uncached-dma32 分配 640×640×3 = 1,228,800 B；输出用 want_float=0 int8 缓冲',
    lifeEnd: 'pool_.stop() 清除 processors_ 时全部 RknnWorker 销毁',
    onDestroy: '严格先 rknn_destroy_mem(context, input_mem) → munmap + close(dma_fd) → rknn_destroy(context)',
    faults: '忘记先调 rknn_destroy_mem 或用 cached 内存未 sync 会致 H1 花屏或泄漏；3 个核不要放进 1 个无保护上下文。'
  },
  {
    name: 'ByteTracker',
    role: '纯 C++17 零依赖多目标跟踪器（无 ReID）',
    definedAt: 'src/tracking/byte_tracker.hpp / .cpp',
    fields: 'config_ (high 0.50/low 0.10/buf 30/min_hits 2), tracks_ (8D Kalman), removed_, next_id_',
    creator: '每路 ChannelPipeline 构造时独享创建（各路追踪 ID 与状态彻底隔离）',
    holder: '归属单路 ChannelPipeline::tracker_',
    modifier: '仅在对应路 ev-output 线程按有序帧序列调用 update(detections)',
    crossThread: '完全无锁单线程（依赖上游 ReorderBuffer 保序确保 Δt=1）',
    backingAlloc: '纯 CPU std::vector 小对象 + 定长 float 8×8 状态矩阵（零 Eigen/OpenCV）',
    lifeEnd: '随 ChannelPipeline 析构销毁',
    onDestroy: '释放轨迹 vector',
    faults: '若未先经 ReorderBuffer 保序，乱序帧会让卡尔曼滤波器预测直接发散；跨类别不门控会人车串号。'
  },
  {
    name: 'MqttReporter',
    role: '非阻塞告警异步上报器（5s 冷却 + Self-Pipe）',
    definedAt: 'src/output/mqtt_reporter.hpp / .cpp + mqtt_client.hpp / .cpp',
    fields: 'Impl: MqttClient (POSIX TCP), WakePipe (pipe2), queue_ (cap=256), cooldown (5000ms), worker thread',
    creator: 'Gateway 构造时若配置了 --mqtt HOST:PORT 则 emplace 启动',
    holder: 'Gateway 全局共享 1 个实例（4 路 output 线程并发调 report()）',
    modifier: '4 路 ev-output 加短锁去重入队并写 WakePipe；ev-mqtt 单线程出队封装 ev.alert.v1 发送',
    crossThread: '多线程无阻塞写入 → 单个 ev-mqtt 线程独立网络发送（与视频输出全隔离）',
    backingAlloc: '纯文本 Alert/JSON std::deque（cap=256，仅几十 KB）',
    lifeEnd: 'Gateway::run() 在所有 output 线程退出后调用 reporter_->stop() join ev-mqtt',
    onDestroy: '写 WakePipe 唤醒 poll() 排空后退出线程，关闭 pipe fd 与 TCP socket',
    faults: '未全局忽略 SIGPIPE 会导致 Broker 断开瞬间进程崩退出；如果写 MQTT 跑在 output 线程则网络抖动全路卡死。'
  },
  {
    name: 'MppEncoder',
    role: 'VPU 硬件 H.264 编码器（支持 DMA-BUF 导入）',
    definedAt: 'src/codec/mpp_encoder.hpp / .cpp',
    fields: 'MppEncoderConfig (w/h/hor_stride/ver_stride/fps/bitrate), headers_ (SPS+PPS), impl_',
    creator: 'ev_ipc 或 ChannelPipeline::consume 首帧拿到实际对齐布局时延迟 open()',
    holder: '1N 编码线程 / 4 号机各路 ev-output 线程各自独享（流尺寸变化会 reset 重建）',
    modifier: 'encode(input, packet)：当 input.dma_fd >= 0 时通过 mpp_buffer_import 零拷贝送入硬件编码',
    crossThread: '每实例严格单线程同步调用，编码完毕立即返回，不保留跨帧写依赖',
    backingAlloc: '内部仅编码输出码流缓冲，输入直接引用传入 NV12 dma_fd（无额外大块帧池）',
    lifeEnd: '输出线程退出或流分辨率变化重开时销毁',
    onDestroy: 'mpp_destroy 释放编码器硬件上下文',
    faults: '如果 1N/4 号机直接把带框写入与参考帧同一块缓冲区就会污染后续 P 帧；4 号机必传独立 OsdSurface。'
  }
];

function initObjectMapExplorer() {
  const root = document.getElementById('objectMapExplorer');
  if (!root) return;
  let activeName = 'FrameBuffer';

  function render() {
    const obj = coreObjectsData.find((o) => o.name === activeName) || coreObjectsData[0];
    root.innerHTML = `
      <div class="doc-chip-grid">
        ${coreObjectsData
          .map(
            (o) => `
          <button type="button" class="arch-inspector-btn ${o.name === obj.name ? 'active' : ''}" data-obj-name="${escapeHtml(o.name)}">
            ${escapeHtml(o.name)}
          </button>
        `
          )
          .join('')}
      </div>
      <div class="doc-detail-card">
        <div class="arch-inspector-badges">
          <span class="arch-chip"><code>${escapeHtml(obj.name)}</code></span>
          <span class="tag tag-done">${escapeHtml(obj.role)}</span>
        </div>
        <h4>${escapeHtml(obj.name)} · 10 维生命周期与内存契约</h4>
        <div class="doc-derivation-chain">
          <div class="doc-deriv-step"><div class="doc-deriv-label">1. 定义位置</div><code>${escapeHtml(obj.definedAt)}</code></div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">2. 关键字段</div><code>${escapeHtml(obj.fields)}</code></div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">3. 谁负责创建</div>${escapeHtml(obj.creator)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">4. 谁持有它</div>${escapeHtml(obj.holder)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">5. 谁可以修改</div>${escapeHtml(obj.modifier)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">6. 在哪些线程间传递</div>${escapeHtml(obj.crossThread)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">7. 底层内存由谁分配</div>${escapeHtml(obj.backingAlloc)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">8. 生命周期何时结束</div>${escapeHtml(obj.lifeEnd)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">9. 析构后发生什么</div>${escapeHtml(obj.onDestroy)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">10. 哪些错误会泄漏或花屏</div>${escapeHtml(obj.faults)}</div>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-obj-name]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeName = btn.dataset.objName;
        render();
      });
    });
  }
  render();
}

const concScenarios = [
  {
    id: 'normal',
    label: '✅ 正常运行（4 路 60 FPS）',
    summary: '4 路 ev-ingest 以 ~15 FPS/路投递，ChannelInference::in_flight_ 稳态 1–2，NpuPool::input_ 队列深度长期 0–2，3 个 ev-npu 核载均衡（~30%/核），输出与 MQTT 零阻塞。',
    states: {
      ingest: { st: 'state-ok', note: '4 线程在 CPU0–3 (A55) 平稳收流硬解；每路 in_flight_ ≤ 4 顺畅发单。' },
      npu_queue: { st: 'state-ok', note: '深度长期 0–2（上限 16），Block 策略不触发等待，无 backpressure_drops。' },
      npu_workers: { st: 'state-ok', note: '3 线程抢单（CPU4–7 A76 + FIFO），RGA 2ms + INT8 28ms 稳态消化 60 FPS。' },
      reorder: { st: 'state-ok', note: '每路独立 std::map，window_=3，reorder_skips = 0（轻微乱序瞬间冲刷）。' },
      output: { st: 'state-ok', note: '4 线程在 A76+FIFO 运行 ByteTrack + RGA 隔离复制 + OSD + MPP 重编推流。' },
      mqtt: { st: 'state-ok', note: '队列深度 ~0（上限 256），ev-mqtt 在 A55 通过 WakePipe 唤醒发送 JSON。' }
    }
  },
  {
    id: 'npu_slow',
    label: '⚠️ NPU 推理速度下降',
    summary: '当单核推理突然变慢（如降频或高目标负载）超过 60 FPS 消化能力：每路 in_flight_ 先顶满 4，后续解码帧在 ChannelInference::submit() 主动触发 backpressure_drops_（丢弃超额新帧）并归还解码器 DRM 缓冲！',
    states: {
      ingest: { st: 'state-warn', note: '并不阻塞！*in_flight_ >= 4 时 submit() 立即 ++backpressure_drops_ 丢帧并释放原帧回 DRM 池，保持实时追踪最新画面。' },
      npu_queue: { st: 'state-warn', note: '最高总水位被 4 路 × 4 严格封顶为 16（等于容量），不会触发跨路无限等待导致某路饿死！' },
      npu_workers: { st: 'state-block', note: '3 个 ev-npu 线程满负荷 100% 运算，成为全系统吞吐瓶颈。' },
      reorder: { st: 'state-ok', note: '因被准入丢弃的帧不消耗 frame_id，ReorderBuffer 编号严格连续，无假缺口！' },
      output: { st: 'state-warn', note: 'pop() 短暂等待，输出帧率随 NPU 实际产能平滑降频但不堆积旧延迟。' },
      mqtt: { st: 'state-ok', note: '无异常堆积，正常发送告警。' }
    }
  },
  {
    id: 'ch_drop',
    label: '🔌 某一路视频断流（如 ch0）',
    summary: '仅影响 ch0：ch0 的 ev-ingest 在 RtspSource::read() 重试（2s IO 超时 + 500ms 退避等待 IDR），ch0 的 ev-output 阻塞在 ReorderBuffer::pop()；ch1–ch3 照常以 45 FPS 总速运行，NPU 算力自动让渡给其余三路！',
    states: {
      ingest: { st: 'state-block', note: '仅 ch0 ev-ingest 停在 RtspSource 断流重连；ch1–ch3 完全不受影响继续喂流。' },
      npu_queue: { st: 'state-ok', note: 'ch0 在途逐步清空归 0，剩余算力直接全额服务 ch1–ch3，三核利用率无浪费。' },
      npu_workers: { st: 'state-ok', note: '3 核照常消费 ch1–ch3 任务，零交叉阻塞。' },
      reorder: { st: 'state-warn', note: 'ch0 ReorderBuffer 静止等待下一帧；ch1–ch3 独立门锁，reorder_skips 保持 0。' },
      output: { st: 'state-warn', note: 'ch0 ev-output 挂在条件变量休眠省电；ch1–ch3 输出线程稳态 15 FPS/路推流。' },
      mqtt: { st: 'state-ok', note: 'ch0 若有久未出现目标，可按 track_buffer 到期触发 track_lost 事件后回归静默。' }
    }
  },
  {
    id: 'mqtt_off',
    label: '🌐 MQTT Broker 离线',
    summary: 'Broker 断连仅隔离在 ev-mqtt 单线程与 256 深度 DropOldest 队列内！4 路 60 FPS 视频采集、解码、NPU 推理与 RTSP 推流全程零阻塞、零掉帧（实测 18.229 秒离线零掉帧）。',
    states: {
      ingest: { st: 'state-ok', note: '全速正常运行，完全感知不到 MQTT 异常。' },
      npu_queue: { st: 'state-ok', note: '全速正常运行。' },
      npu_workers: { st: 'state-ok', note: '全速正常运行。' },
      reorder: { st: 'state-ok', note: '全速正常运行。' },
      output: { st: 'state-ok', note: 'report() 加短锁压入告警后立即解锁继续编码发 RTSP，永不等待 TCP Socket！' },
      mqtt: { st: 'state-block', note: 'ev-mqtt 进入非阻塞退避重连（SIGPIPE 已忽略）；队列超过 256 条才从队头 DropOldest 并计数 mqtt_drops。' }
    }
  },
  {
    id: 'enc_slow',
    label: '🐢 某一帧输出编码变慢',
    summary: '若单路 ev-output（OSD + MPP 编码 + RTSP 发流）临时卡顿：age_ms(*frame) > 450 ms 触发 StaleDrop 保护实时性；若连续卡慢导致该路 in_flight_ 积压到 4（因为帧租约延续到编码发布完成才 reset），则该路会自动在上游限流保护！',
    states: {
      ingest: { st: 'state-warn', note: '当该路积压 4 帧（正在输出 + Reorder + NPU 合计达 capacity=4）时，该路主动丢新帧限流，不影响其余三路！' },
      npu_queue: { st: 'state-ok', note: '其它 3 路仍可在剩余 12 个池配额内正常排队，绝不会被慢输出通道霸占公共池！' },
      npu_workers: { st: 'state-ok', note: 'NPU worker 只调 sink() 非阻塞投递进 ReorderBuffer，不被耗时的 MPP 编码拖垮。' },
      reorder: { st: 'state-warn', note: 'ready_ 队列可能短时囤积 <=3 帧等待该路 ev-output 消费。' },
      output: { st: 'state-block', note: '卡慢路径的 ev-output 线程耗时升高；一旦帧龄 > 450 ms 直接 StaleDrop 跳过编码以追回实时延迟。' },
      mqtt: { st: 'state-ok', note: '不受影响。' }
    }
  },
  {
    id: 'sigint',
    label: '🛑 用户按下 Ctrl+C (SIGINT / SIGTERM)',
    summary: '主线程 sigtimedwait() 捕获信号 → pipeline.stop() 中断所有 RtspSource → 等 4 路 ingest 退出 → NpuPool::stop() 排空输入并 join 3 worker → 关 4 路 ReorderBuffer → 等 4 路 output 退出 → WakePipe 停 ev-mqtt → FD 零泄漏退场！',
    states: {
      ingest: { st: 'state-block', note: 'RtspSource::stop() 置原子停机标志打断 FFmpeg IO，4 路 ev-ingest 迅速退出并 join_input() 回收。' },
      npu_queue: { st: 'state-warn', note: 'NpuPool::stop() 置 accepting_=false 并调用 input_.stop()，广播唤醒等待线程排空池中已有任务后关闭。' },
      npu_workers: { st: 'state-warn', note: '3 个 ev-npu worker 处理完队列余帧后跳出 pop() 循环，由 pool_.stop() 逐个 join() 安全退出。' },
      reorder: { st: 'state-warn', note: 'channels_inference_.close() 关停各路条件变量，放行剩余有序帧。' },
      output: { st: 'state-warn', note: '4 路 ev-output 取完残余有序结果退出并由 join_output() 回收，所有帧 shared_ptr 清零还 DRM 池。' },
      mqtt: { st: 'state-warn', note: 'reporter_->stop() 往 WakePipe 写 1 字节秒级打断 poll()，join ev-mqtt 线程后打印 stream_fds before==after。' }
    }
  }
];

const concThreadsAndQueues = [
  { name: 'main / runner 线程', creator: 'src/pipeline/stream_main.cpp · main() / run()', prod: 'OS 信号 + 1s 定时器', cons: 'Gateway::stop() / pipeline.report()', dtype: 'sigset_t / StreamMetrics', cap: '1 线程', full: '跳过重入', empty: 'sigtimedwait(100ms)', lock: 'start_mutex_ (仅首帧)', wake: 'sigtimedwait + finished atomic', stop: 'runner.join() 后打印 FD 快照' },
  { name: '4 × ev-ingest 线程', creator: 'ChannelPipeline::start() · input_ (CPU0–3 A55)', prod: 'RtspSource + MppDecoder', cons: 'ChannelInference::submit() → NpuPool', dtype: 'shared_ptr<const FrameBuffer> (Lease)', cap: '每路 in_flight_ ≤ 4', full: '丢弃超额新帧(++backpressure_drops_)并不占 frame_id', empty: 'AVFormat/FFmpeg poll 2s 超时', lock: '不持大锁（atomic 查 in_flight_）', wake: 'RtspSource::stop() (AVIOInterruptCB)', stop: 'Gateway::run() 先于 pool_.stop() 执行 join_input()' },
  { name: 'NpuPool::input_ 队列', creator: 'NpuPool::NpuPool() (BoundedQueue, Block)', prod: '4 × ev-ingest 线程', cons: '3 × ev-npu worker 线程', dtype: 'std::shared_ptr<const FrameBuffer>', cap: '4 × 4 = 16（等于 4 路原子准入总和）', full: 'OverflowPolicy::Block（因前端准入≤16，正常永不跨路阻塞）', empty: 'not_empty_.wait(lock, stopped || !items.empty)', lock: 'BoundedQueue::mutex_（splice O(1) 锁外赋值）', wake: 'not_empty_.notify_one() / stop() notify_all()', stop: 'NpuPool::stop() 置 accepting_=false 并调用 input_.stop()' },
  { name: '3 × ev-npu worker 线程', creator: 'NpuPool::start() · workers_[3] (CPU4–7 A76 + FIFO)', prod: 'NpuPool::input_', cons: 'ResultSink → InferenceChannels::route()', dtype: 'InferenceResult (frame + detections + timings)', cap: '3 个独立 RKNN/RGA 实例', full: '串联处理当前帧后立即归还取下一单', empty: '阻塞在 NpuPool::input_.pop()', lock: '各自 RknnWorker 私有无锁，仅 route() 入目标路小锁', wake: 'input_.stop() 广播唤醒排空后退出', stop: 'NpuPool::stop() 内 workers_[0..2].join()' },
  { name: '4 × ReorderBuffer 队列', creator: 'InferenceChannels (每路 ChannelInference 私有)', prod: '任意 ev-npu worker (经 ResultSink)', cons: '对应单路 ev-output 线程', dtype: 'InferenceResult (按 frame_id std::map 排序)', cap: '滑动窗口 window_ = 3', full: '不丢失；队首缺号超过 window_=3 时滑窗跳过防死等', empty: 'ready_changed_.wait(lock, closed || !ready.empty)', lock: '每路独立 mutex_；take() 先 unlock 再 std::move 移出', wake: 'advance() 就绪 notify_all() / close()', stop: 'pool_.stop() join 全部 worker 后调 channels_inference_.close()' },
  { name: '4 × ev-output 线程', creator: 'ChannelPipeline::start() · output_ (CPU4–7 A76 + FIFO)', prod: '对应单路 ReorderBuffer', cons: 'OsdDrawer + MppEncoder + RtspPublisher + MqttReporter', dtype: '有序 InferenceResult', cap: '4 线程 (每路 1 个)', full: '帧龄 > 450 ms 触发 StaleDrop 保实时', empty: '阻塞在 ReorderBuffer::pop()', lock: '各自独立 ByteTracker / OsdSurface / MppEncoder 无交叉锁', wake: 'ReorderBuffer::close()', stop: 'channels_inference_.close() 之后执行 join_output()' },
  { name: '1 × ev-mqtt + 告警队列', creator: 'MqttReporter::Impl() (CPU0–3 A55)', prod: '4 × ev-output 调 report()', cons: 'ev-mqtt POSIX TCP Client', dtype: 'ev.alert.v1 Alert struct (std::deque)', cap: '256 (DropOldest), cooldown=5000 ms', full: '弹出最旧告警(++drops)保证视频零阻塞', empty: 'WakePipe self-pipe + poll() 定时心跳休眠', lock: 'MqttReporter 队列短锁（复制数据即 unlock + notify）', wake: 'WakePipe::notify() 写 1 字节唤醒 poll()', stop: 'join_output() 全停后调用 reporter_->stop() join' }
];

function initConcurrencyMapExplorer() {
  const root = document.getElementById('concurrencyMapExplorer');
  if (!root) return;
  let activeScenarioId = 'normal';
  let activeSpecIdx = 1;

  function render() {
    const sc = concScenarios.find((s) => s.id === activeScenarioId) || concScenarios[0];
    const spec = concThreadsAndQueues[activeSpecIdx] || concThreadsAndQueues[0];
    const nodes = [
      { key: 'ingest', title: '4 × ev-ingest (A55)' },
      { key: 'npu_queue', title: 'ChannelInference(4) + NPU 池(16)' },
      { key: 'npu_workers', title: '3 × ev-npu Workers (A76+FIFO)' },
      { key: 'reorder', title: '4 × ReorderBuffer (window=3)' },
      { key: 'output', title: '4 × ev-output (A76+FIFO)' },
      { key: 'mqtt', title: '队列(256) + 1 × ev-mqtt (A55)' }
    ];

    root.innerHTML = `
      <div class="conc-scenario-bar">
        ${concScenarios
          .map(
            (s) => `
          <button type="button" class="arch-inspector-btn ${s.id === sc.id ? 'active' : ''}" data-conc-sc="${s.id}">
            ${escapeHtml(s.label)}
          </button>
        `
          )
          .join('')}
      </div>
      <div class="journey-spotlight" style="border-left-color: #2563eb; margin-top:0;">
        <strong>🎬 场景推演（${escapeHtml(sc.label)}）：</strong>${escapeHtml(sc.summary)}
      </div>

      <div class="conc-grid">
        ${nodes
          .map((n) => {
            const info = sc.states[n.key];
            return `
            <div class="conc-node-card ${info.st}">
              <div class="conc-node-title"><span>${escapeHtml(n.title)}</span></div>
              <div class="conc-node-meta">${escapeHtml(info.note)}</div>
            </div>
          `;
          })
          .join('')}
      </div>

      <div class="doc-detail-card" style="margin-top: 16px;">
        <div class="panel-header" style="margin-bottom:10px;">
          <div>
            <h4>02. 点击线程 / 队列查看全部 10 项工程规格（源自源码实态）</h4>
          </div>
        </div>
        <div class="doc-chip-grid">
          ${concThreadsAndQueues
            .map(
              (item, idx) => `
            <button type="button" class="arch-inspector-btn ${idx === activeSpecIdx ? 'active' : ''}" data-conc-spec="${idx}">
              ${escapeHtml(item.name)}
            </button>
          `
            )
            .join('')}
        </div>
        <div class="doc-derivation-chain">
          <div class="doc-deriv-step"><div class="doc-deriv-label">1. 谁创建它</div><code>${escapeHtml(spec.creator)}</code></div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">2. 生产者 / 上游</div>${escapeHtml(spec.prod)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">3. 消费者 / 下游</div>${escapeHtml(spec.cons)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">4. 存储数据类型</div><code>${escapeHtml(spec.dtype)}</code></div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">5. 容量与默认值</div>${escapeHtml(spec.cap)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">6. 队列满策略</div>${escapeHtml(spec.full)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">7. 队列空策略</div>${escapeHtml(spec.empty)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">8. 持锁范围与保护对象</div>${escapeHtml(spec.lock)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">9. 唤醒机制</div>${escapeHtml(spec.wake)}</div>
          <div class="doc-deriv-step"><div class="doc-deriv-label">10. 退出与 join 顺序</div>${escapeHtml(spec.stop)}</div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-conc-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeScenarioId = btn.dataset.concSc;
        render();
      });
    });
    root.querySelectorAll('[data-conc-spec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSpecIdx = Number(btn.dataset.concSpec);
        render();
      });
    });
  }
  render();
}

const quickstartModes = {
  demo: {
    title: '入口 A · 单模块 Demo（独立理解 V4L2 采集 / RGA+RKNN 推理）',
    summary: '先脱离 RTSP 网络与多线程队列，单独验证 1N 采集 dump 与 4 号机单帧/并发池推理 benchmark。',
    cmds: `# 1N 鲁班猫采集测试（150 帧 1080P NV12 + ASan 检漏）\n./build/ev_capture_demo --device /dev/video0 --width 1920 --height 1080 --frames 150 --dump /tmp/m1_sample.nv12\n\n# 4 号机 RK3588S 3 核 NPU 推理测速\nsudo -n ./build-release/ev_infer_demo --model models/yolov8n_i8.rknn --pool 3 --dma`
  },
  single: {
    title: '入口 B · 单路端到端（1N 活体相机 → 4 号机完整 AI 流水线 → RTSP）',
    summary: '在 1N 开 MediaMTX + ev_ipc 推 /cam，在 4 号机开 MediaMTX + edge_vision (--src/--out)，用 VLC/FFmpeg 拉流验框。',
    cmds: `# 1N 上启动分发与推流\n~/.local/bin/mediamtx-v1.21.3 scripts/m3b_mediamtx.yml &\n./build-ipc/ev_ipc --device /dev/video0 --width 1920 --height 1080 --fps 15 --bitrate 5000000 --url rtsp://127.0.0.1:8554/cam\n\n# 4 号机上启动单路分析\n~/.local/bin/mediamtx-v1.21.3 scripts/m3c_mediamtx.yml &\n./build-release/edge_vision --src rtsp://192.168.10.1:8554/cam --model models/yolov8n_i8.rknn --pool 3 --out rtsp://127.0.0.1:8554/ev`
  },
  multi4: {
    title: '入口 C · 四路并发 + ByteTrack + MQTT + Config C 12h 完整生产流',
    summary: '1N 启动 /cam 真相机 + /sim1..3 模拟流（共 60 FPS），4 号机挂 4 路 --channel、Mosquitto 与 A76+FIFO 实时调度。',
    cmds: `# 1N 推荐用脱离 SSH 监督器同时拉起 /cam 与 /sim1..3\npython3 scripts/m5_12h_soak.py start --board 1n --duration-s 43200 --clip sim1.mp4 sim2.mp4 sim3.mp4\n\n# 4 号机按 Config C (A76 绑核 + SCHED_FIFO 20) 启动四路边缘网关\n./release/edge_vision --model models/yolov8n_i8.rknn --pool 3 \\\n  --mqtt 127.0.0.1:1883 --mqtt-topic edgevision/alerts --alert-cooldown-ms 5000 --track-buffer 30 \\\n  --channel 0,rtsp://192.168.10.1:8554/cam,rtsp://127.0.0.1:8554/ev0 \\\n  --channel 1,rtsp://192.168.10.1:8554/sim1,rtsp://127.0.0.1:8554/ev1 \\\n  --channel 2,rtsp://192.168.10.1:8554/sim2,rtsp://127.0.0.1:8554/ev2 \\\n  --channel 3,rtsp://192.168.10.1:8554/sim3,rtsp://127.0.0.1:8554/ev3 \\\n  --pin-a76 --rt-prio 20`
  }
};

const quickstartSteps12 = [
  { step: '01', title: '硬件接线准备', board: '物理双板', pre: '野火 IMX415 2-lane 排线插入 1N CSI0；千兆网线直连两板 eth0。', cmd: 'ssh cat@192.168.1.139 "uname -a" && ssh cat@192.168.1.135 "uname -a"', log: 'Linux 6.1.99-rk356x #9 (1N) / Linux 5.10.160 #16 (4)', fail: 'SSH 无法登录或 CSI 排线反插导致无硬件回应。', src: 'docs/ENV_REPORT.md' },
  { step: '02', title: '确认双板千兆直连网络', board: '1N + 4', pre: 'NetworkManager 持久化 eth0 静态 IP：1N=192.168.10.1/24，4=192.168.10.2/24（ipv4.never-default=yes）。', cmd: 'ping -I eth0 -c 5 192.168.10.2', log: '5 packets transmitted, 5 received, 0% loss, rtt avg ~0.68 ms', fail: '错误走 wlan0 Wi-Fi 导致 RTT 飙到 28–120 ms 且丢帧。', src: 'docs/ENV_REPORT.md' },
  { step: '03', title: '检查系统与硬件库依赖', board: '1N + 4', pre: '1N 装有 MPP/FFmpeg/rkaiq_3A_server；4 号机确认 librga.so.2、librknnrt.so (1.5.0)、librockchip_mpp.so.1。', cmd: 'ldconfig -p | grep -E "rga|rknn|rockchip_mpp"', log: 'librga.so.2, librknnrt.so, librockchip_mpp.so.1 均在缓存路径中', fail: '头文件与 Runtime 版本不匹配；需锁死 third_party/rknn/include。', src: 'CMakeLists.txt' },
  { step: '04', title: '确认 IMX415 /dev/video0 活体链路', board: '鲁班猫 1N', pre: 'uEnv.txt 已加载 imx415-3840x2160-15fps dtbo；rkaiq_3A_server 正在运行。', cmd: 'i2cdetect -y 1; media-ctl -p -d /dev/media0; dmesg | grep "first params"', log: '0x1a 显示 UU · IMX415→dphy0→rkisp [ENABLED] · first params buf queue', fail: '3A 服务未启动导致 RAW10 偏绿或黑屏；格式不一致触发 -EPIPE。', src: 'docs/IMX415_DRIVER_NOTES.md' },
  { step: '05', title: '核对 RKNN 模型与 SHA-256', board: '鲁班猫 4', pre: '确保 models/yolov8n_i8.rknn (3,782,484 B) 与 yolov8n_manifest.json 完整就位。', cmd: 'sha256sum models/yolov8n_i8.rknn models/yolov8n_fp16.rknn', log: '与 models/yolov8n_manifest.json 记录的 SHA-256 完全匹配', fail: '误把未截断 1 输出 ONNX 当成 9 输出分头模型传入后处理崩溃。', src: 'scripts/export_yolov8_rknn.py' },
  { step: '06', title: 'CMake 编译与 19/19 CTest 门禁', board: '1N (rk=OFF) + 4 (rk=ON)', pre: '两板分目录 Release 编译（或开启 EV_ENABLE_ASAN=ON / EV_ENABLE_TSAN=ON 单独目录验漏）。', cmd: 'cmake -S . -B release -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS="-Wall -Wextra -Werror" -DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON -DEV_BUILD_RK3588=ON && cmake --build release --parallel 3 && (cd release && ctest --output-on-failure)', log: '100% tests passed, 0 tests failed out of 11', fail: '同时开 ASan 和 TSan 被 CMakeLists 拦截；未装 OpenCV 开发包触发 find_package 报错。', src: 'CMakeLists.txt' },
  { step: '07', title: '启动 MediaMTX 分发中心', board: '1N & 4', pre: '二进制安装于 ~/.local/bin/mediamtx-v1.21.3，端口 :8554 无残留占用。', cmd: '~/.local/bin/mediamtx-v1.21.3 scripts/m4_4_mediamtx.yml', log: 'INF [RTSP] listener opened on :8554 (TCP)', fail: '旧进程未清理占住 8554 端口，需先 ss -ltnp 检查清空。', src: 'scripts/m4_4_mediamtx.yml' },
  { step: '08', title: '启动 RK3566 采集与模拟推流', board: '鲁班猫 1N', pre: '1N MediaMTX 已监听 :8554。', cmd: './release/ev_ipc --device /dev/video0 --width 1920 --height 1080 --fps 15 --bitrate 5000000 --url rtsp://127.0.0.1:8554/cam', log: 'MPP H.264 1920x1080 stride=1920x1080 fps=15 bitrate=5000000; publish_drops=0', fail: '忘记设偶数宽高或未加 rtsp:// 前缀直接抛 invalid_argument。', src: 'src/ipc/ipc_main.cpp' },
  { step: '09', title: '启动 RK3588S 多路分析网关', board: '鲁班猫 4', pre: '4 号机 Mosquitto (:1883) 与 MediaMTX (:8554) 已就绪，1N /cam 已推流。', cmd: './release/edge_vision --model models/yolov8n_i8.rknn --pool 3 --mqtt 127.0.0.1:1883 --channel 0,rtsp://192.168.10.1:8554/cam,rtsp://127.0.0.1:8554/ev0 --pin-a76 --rt-prio 20', log: 'gateway_stats input_fps=15.0 output_fps=15.0 npu_queue=0 mqtt_connected=1', fail: '非 root 运行未授权 CAP_SYS_NICE 会打印 WARN SCHED_FIFO denied 并自动回退 SCHED_OTHER。', src: 'src/pipeline/stream_main.cpp' },
  { step: '10', title: '拉流查看可视化检测输出', board: 'Windows PC / 板端', pre: '确保能连通 4 号机 :8554/ev0。', cmd: 'ffplay -rtsp_transport tcp rtsp://192.168.1.135:8554/ev0', log: '1920×1080 15.00 FPS 流畅显示，带类别/置信度/#track_id 框，无底部绿条', fail: '未强制 TCP 改走 UDP 在无线弱网下可能花屏掉包。', src: 'src/output/osd_drawer.cpp' },
  { step: '11', title: '订阅并校验 MQTT 告警 JSON', board: '鲁班猫 4', pre: 'Mosquitto 已在 127.0.0.1:1883 运行。', cmd: 'mosquitto_sub -h 127.0.0.1 -p 1883 -t edgevision/alerts', log: '{"schema":"ev.alert.v1","event":"track_active","channel_id":0,"track_id":1,"class_name":"person",...}', fail: '若未开 --tracking 或没检测到新目标，默认仅在触发态发送不会无脑刷屏。', src: 'src/output/mqtt_reporter.cpp' },
  { step: '12', title: '正常停机与 FD / 进程归零校验', board: '1N + 4', pre: '使用 Ctrl+C / SIGTERM 优雅停止（禁直接 kill -9 测退场），或用监督脚本 stop 子命令。', cmd: 'kill -TERM <pid>; ss -H -ltnp | grep -E "8554|1883"', log: 'Received SIGTERM, workers joined; stream_fds before=4 after=4 (0 残留)', fail: '如果先于 input_ 强杀下游会导致残留锁或 FD 未归位；严禁绕过信号直接 kill -9。', src: 'scripts/m5_12h_soak.py' }
];

function initQuickstartExplorer() {
  const root = document.getElementById('quickstartExplorer');
  if (!root) return;
  let activeMode = 'multi4';
  let activeStepIdx = 0;

  function render() {
    const m = quickstartModes[activeMode];
    const st = quickstartSteps12[activeStepIdx];
    root.innerHTML = `
      <div class="doc-chip-grid">
        <button type="button" class="arch-inspector-btn ${activeMode === 'demo' ? 'active' : ''}" data-qs-mode="demo">单模块 Demo</button>
        <button type="button" class="arch-inspector-btn ${activeMode === 'single' ? 'active' : ''}" data-qs-mode="single">单路端到端</button>
        <button type="button" class="arch-inspector-btn ${activeMode === 'multi4' ? 'active' : ''}" data-qs-mode="multi4">四路并发 + Config C</button>
      </div>
      <div class="doc-detail-card" style="margin-bottom: 16px;">
        <h4>${escapeHtml(m.title)}</h4>
        <p style="margin:0 0 10px; font-size:13px; color:var(--muted);">${escapeHtml(m.summary)}</p>
        <pre class="code-pre"><code>${escapeHtml(m.cmds)}</code></pre>
      </div>

      <h4 style="margin:0 0 10px; font-size:15px;">12 步实机运行 Playbook（点击步骤查看详细指令与排障）</h4>
      <div class="doc-explorer-cols">
        <div class="doc-selector-list">
          ${quickstartSteps12
            .map(
              (item, idx) => `
            <button type="button" class="doc-selector-btn ${idx === activeStepIdx ? 'active' : ''}" data-qs-step="${idx}">
              <div class="doc-selector-title">${escapeHtml(item.step)}. ${escapeHtml(item.title)}</div>
              <div class="doc-selector-sub">${escapeHtml(item.board)}</div>
            </button>
          `
            )
            .join('')}
        </div>
        <div class="doc-detail-card">
          <div class="arch-inspector-badges">
            <span class="arch-chip">步骤 ${escapeHtml(st.step)} / 12</span>
            <span class="tag tag-done">执行板卡：${escapeHtml(st.board)}</span>
          </div>
          <h4>${escapeHtml(st.step)}. ${escapeHtml(st.title)}</h4>
          <div class="doc-derivation-chain">
            <div class="doc-deriv-step is-full"><div class="doc-deriv-label">前置条件</div>${escapeHtml(st.pre)}</div>
            <div class="doc-deriv-step is-full"><div class="doc-deriv-label">已验收命令</div><pre class="code-pre" style="margin:4px 0 0;"><code>${escapeHtml(st.cmd)}</code></pre></div>
            <div class="doc-deriv-step"><div class="doc-deriv-label">正常日志 / 预期现象</div><code>${escapeHtml(st.log)}</code></div>
            <div class="doc-deriv-step"><div class="doc-deriv-label">常见失败原因</div>${escapeHtml(st.fail)}</div>
            <div class="doc-deriv-step is-full"><div class="doc-deriv-label">对应源码 / 配置参考</div><code>${escapeHtml(st.src)}</code></div>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-qs-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMode = btn.dataset.qsMode;
        render();
      });
    });
    root.querySelectorAll('[data-qs-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeStepIdx = Number(btn.dataset.qsStep);
        render();
      });
    });
  }
  render();
}

initDesignDecisionExplorer();
initLifecycleExplorer();
initObjectMapExplorer();
initConcurrencyMapExplorer();

// ============================================================================
// M7–M10 Data-Driven Interactive SVG Charts & Tables (Synced to M7_M10_SITE_DATA.json)
// ============================================================================
const M7_M10_FALLBACK_DATA = null;

function m710Fmt(val, digits = 2) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(digits) : '-';
}

function m710BarChartSvg({
  width = 760,
  height = 270,
  pad = { t: 28, r: 24, b: 64, l: 58 },
  categories = [],
  series = [],
  yLabel = '',
  yMax = null,
  digits = 1,
  refLine = null
}) {
  const pw = width - pad.l - pad.r;
  const ph = height - pad.t - pad.b;
  let maxVal = yMax;
  if (!maxVal || maxVal <= 0) {
    maxVal = 0;
    series.forEach((s) => s.values.forEach((v) => { if (v > maxVal) maxVal = v; }));
    maxVal = maxVal > 0 ? maxVal * 1.18 : 1;
  }
  const ticks = 4;
  const yPos = (v) => pad.t + ph - Math.min(1, Math.max(0, v / maxVal)) * ph;

  let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const val = (maxVal / ticks) * i;
    const y = yPos(val);
    grid += `<line class="m710-grid" x1="${pad.l}" y1="${y.toFixed(1)}" x2="${width - pad.r}" y2="${y.toFixed(1)}" />`;
    grid += `<text class="m710-axis-text" x="${pad.l - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${m710Fmt(val, val >= 100 ? 0 : digits)}</text>`;
  }

  let refSvg = '';
  if (refLine && Number.isFinite(refLine.value)) {
    const ry = yPos(refLine.value);
    refSvg = `<line x1="${pad.l}" y1="${ry.toFixed(1)}" x2="${width - pad.r}" y2="${ry.toFixed(1)}" stroke="${refLine.color || '#dc2626'}" stroke-width="1.6" stroke-dasharray="6 4" />` +
      `<text x="${width - pad.r - 4}" y="${(ry - 5).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="${refLine.color || '#dc2626'}">${escapeHtml(refLine.label)}</text>`;
  }

  const groupW = pw / Math.max(1, categories.length);
  const innerGap = 6;
  const usableW = groupW * 0.72;
  const barW = Math.max(10, (usableW - innerGap * (series.length - 1)) / Math.max(1, series.length));

  let bars = '';
  categories.forEach((cat, ci) => {
    const gx = pad.l + ci * groupW + (groupW - usableW) / 2;
    const labelLines = String(cat).split('\n');
    const cx = pad.l + (ci + 0.5) * groupW;
    labelLines.forEach((line, li) => {
      bars += `<text class="m710-axis-text" x="${cx.toFixed(1)}" y="${(pad.t + ph + 18 + li * 13).toFixed(1)}" text-anchor="middle">${escapeHtml(line)}</text>`;
    });

    series.forEach((s, si) => {
      const v = Number(s.values[ci]) || 0;
      const bx = gx + si * (barW + innerGap);
      const by = yPos(v);
      const bh = Math.max(2, pad.t + ph - by);
      const fill = s.colors ? s.colors[ci] : s.color;
      bars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${fill}" opacity="0.92">` +
        `<title>${escapeHtml(cat.replace('\n', ' '))} · ${escapeHtml(s.name)}: ${m710Fmt(v, s.digits != null ? s.digits : digits)}</title></rect>`;
      if (categories.length <= 7 || series.length === 1) {
        bars += `<text class="m710-val-text" x="${(bx + barW / 2).toFixed(1)}" y="${Math.max(13, by - 5).toFixed(1)}" text-anchor="middle">${m710Fmt(v, s.digits != null ? s.digits : digits)}</text>`;
      }
    });
  });

  const yTitle = yLabel
    ? `<text class="m710-axis-title" x="15" y="${(pad.t + ph / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 15 ${(pad.t + ph / 2).toFixed(1)})">${escapeHtml(yLabel)}</text>`
    : '';

  const legend = series.length > 1
    ? `<div class="m710-legend">${series.map((s) => `<span class="m710-legend-item"><i class="m710-legend-swatch" style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`).join('')}</div>`
    : '';

  return `<div class="m710-svg-box"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(yLabel || 'chart')}">` +
    `<rect class="m710-plot-bg" x="${pad.l}" y="${pad.t}" width="${pw}" height="${ph}" rx="6" />` +
    grid + bars + refSvg + yTitle + `</svg></div>${legend}`;
}

function m710LineChartSvg({
  width = 760,
  height = 268,
  pad = { t: 28, r: 28, b: 50, l: 64 },
  xLabels = [],
  series = [],
  yLabel = '',
  yMax = null,
  digits = 2,
  refLine = null
}) {
  const pw = width - pad.l - pad.r;
  const ph = height - pad.t - pad.b;
  let maxVal = yMax;
  if (!maxVal || maxVal <= 0) {
    maxVal = 0;
    series.forEach((s) => s.values.forEach((v) => { if (v > maxVal) maxVal = v; }));
    maxVal = maxVal > 0 ? maxVal * 1.18 : 1;
  }
  const ticks = 4;
  const xPos = (i) => pad.l + (xLabels.length <= 1 ? pw / 2 : (i / (xLabels.length - 1)) * pw);
  const yPos = (v) => pad.t + ph - Math.min(1, Math.max(0, v / maxVal)) * ph;

  let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const val = (maxVal / ticks) * i;
    const y = yPos(val);
    grid += `<line class="m710-grid" x1="${pad.l}" y1="${y.toFixed(1)}" x2="${width - pad.r}" y2="${y.toFixed(1)}" />`;
    grid += `<text class="m710-axis-text" x="${pad.l - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${m710Fmt(val, val >= 100 ? 0 : digits)}</text>`;
  }

  let xAxis = '';
  xLabels.forEach((lbl, i) => {
    const x = xPos(i);
    xAxis += `<text class="m710-axis-text" x="${x.toFixed(1)}" y="${(pad.t + ph + 20).toFixed(1)}" text-anchor="middle">${escapeHtml(lbl)}</text>`;
  });

  let refSvg = '';
  if (refLine && Number.isFinite(refLine.value)) {
    const ry = yPos(refLine.value);
    refSvg = `<line x1="${pad.l}" y1="${ry.toFixed(1)}" x2="${width - pad.r}" y2="${ry.toFixed(1)}" stroke="${refLine.color || '#dc2626'}" stroke-width="1.6" stroke-dasharray="6 4" />` +
      `<text x="${pad.l + 8}" y="${Math.max(15, ry - 6).toFixed(1)}" font-size="10.5" font-weight="700" fill="${refLine.color || '#dc2626'}">${escapeHtml(refLine.label)}</text>`;
  }

  let lines = '';
  series.forEach((s) => {
    const pts = s.values.map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`).join(' ');
    lines += `<polyline fill="none" stroke="${s.color}" stroke-width="${s.width || 2.5}" stroke-dasharray="${s.dash || ''}" points="${pts}" stroke-linecap="round" stroke-linejoin="round" />`;
    s.values.forEach((v, i) => {
      const cx = xPos(i);
      const cy = yPos(v);
      lines += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="${s.color}" stroke="#ffffff" stroke-width="1.5">` +
        `<title>${escapeHtml(s.name)} @ ${escapeHtml(xLabels[i])}: ${m710Fmt(v, s.digits != null ? s.digits : digits)}</title></circle>`;
      if (s.labelAll || i === s.values.length - 1) {
        const dy = s.labelOffset != null ? s.labelOffset : -9;
        lines += `<text class="m710-val-text" x="${cx.toFixed(1)}" y="${Math.max(13, cy + dy).toFixed(1)}" text-anchor="${i === s.values.length - 1 && !s.labelAll ? 'end' : 'middle'}">${m710Fmt(v, s.digits != null ? s.digits : digits)}</text>`;
      }
    });
  });

  const yTitle = yLabel
    ? `<text class="m710-axis-title" x="15" y="${(pad.t + ph / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 15 ${(pad.t + ph / 2).toFixed(1)})">${escapeHtml(yLabel)}</text>`
    : '';

  const legend = `<div class="m710-legend">${series.map((s) => `<span class="m710-legend-item"><i class="m710-legend-swatch" style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`).join('')}</div>`;

  return `<div class="m710-svg-box"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(yLabel || 'line chart')}">` +
    `<rect class="m710-plot-bg" x="${pad.l}" y="${pad.t}" width="${pw}" height="${ph}" rx="6" />` +
    grid + xAxis + refSvg + lines + yTitle + `</svg></div>${legend}`;
}

function initM7M10Dashboard() {
  if (typeof window === 'undefined' || !document.getElementById('m7DetChartMount')) {
    return;
  }

  let data = M7_M10_FALLBACK_DATA;
  const state = {
    m7DetQuant: 'int8',
    m7SegQuant: 'int8',
    m7SegView: 'total',
    m8VectorMetric: 'latency',
    m9MatrixMetric: 'decode',
    m10QosMetric: 'miss25'
  };

  function renderM7() {
    const parityMount = document.getElementById('m7ParityMount');
    if (parityMount) {
      const rows = data.m7.parity_31_coco.map((r) => `
        <tr class="is-best">
          <td><code>${escapeHtml(r.model)}</code></td>
          <td>${r.images}</td>
          <td>${r.baseline_dets}</td>
          <td>${r.candidate_dets}</td>
          <td><span class="m710-badge-ok">${r.count_mismatch}</span></td>
          <td><strong>${r.min_iou}</strong></td>
          <td><code>${r.max_score_diff}</code></td>
        </tr>`).join('');
      parityMount.innerHTML = `<div class="m710-table-scroll"><table>
        <thead><tr><th>模型</th><th>零重叠图数</th><th>基线框数</th><th>零拷贝框数</th><th>数量偏差</th><th>全局最小 IoU</th><th>最大分数差</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
    }

    const detMount = document.getElementById('m7DetChartMount');
    if (detMount) {
      const q = state.m7DetQuant;
      const qUp = q.toUpperCase();
      const single = q === 'int8'
        ? data.m7.table_a_det_1core.filter((r) => r.quant === 'INT8')
        : data.m7.table_a_det_1core.filter((r) => r.quant === 'FP16' && r.group === '--raw-fp16');
      const pool = data.m7.table_a_pool_3core.filter((r) => r.quant === qUp);
      const cats = single.map((r) => r.variant.replace('zerocopy_nc1hwc2_', 'zc_').replace('outputs_get_default', 'default'));
      const singleSvg = m710BarChartSvg({
        height: 245,
        categories: cats,
        yLabel: '吞吐 FPS',
        digits: 2,
        series: [{ name: '1-Core FPS', color: q === 'int8' ? '#059669' : '#2563eb', colors: ['#64748b', '#d97706', '#059669'], values: single.map((r) => r.fps), digits: 2 }]
      });
      const poolSvg = m710BarChartSvg({
        height: 245,
        categories: pool.map((r) => r.variant.replace('zerocopy_nc1hwc2_', 'zc_').replace('outputs_get_default', 'default')),
        yLabel: '3-Core FPS / CPU%',
        digits: 1,
        series: [
          { name: '3-Core FPS', color: '#059669', values: pool.map((r) => r.fps), digits: 1 },
          { name: '进程 CPU (%)', color: '#2563eb', values: pool.map((r) => r.cpu_pct), digits: 1 }
        ]
      });
      const tableRows = single.map((r) => `
        <tr class="${r.variant.includes('neon') ? 'is-best' : (r.variant.includes('scalar') ? 'is-warn' : '')}">
          <td><code>${escapeHtml(r.variant)}</code></td>
          <td>${r.after_sum} / ${r.after_conf}</td>
          <td>${m710Fmt(r.run_p50_ms, 3)}</td>
          <td>${m710Fmt(r.out_p50_ms, 3)}</td>
          <td><strong>${m710Fmt(r.post_p50_ms, 3)}</strong></td>
          <td>${m710Fmt(r.total_p50_ms, 3)}</td>
          <td><strong>${m710Fmt(r.fps, 3)}</strong></td>
          <td>${m710Fmt(r.cpu_pct, 3)}%</td>
        </tr>`).join('');
      const poolRows = pool.map((r) => `
        <tr class="${r.variant.includes('neon') ? 'is-best' : ''}">
          <td><code>${escapeHtml(r.variant)}</code> (3-worker)</td>
          <td><strong>${m710Fmt(r.fps, 3)}</strong></td>
          <td>${m710Fmt(r.out_p50_ms, 3)}</td>
          <td>${m710Fmt(r.post_p50_ms, 3)}</td>
          <td>${m710Fmt(r.frame_p50_ms, 3)} / ${m710Fmt(r.frame_p99_ms, 3)}</td>
          <td><strong>${m710Fmt(r.cpu_pct, 3)}%</strong></td>
        </tr>`).join('');

      detMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">Table A · 单核 DET 与 3-Core NPU Pool 吞吐/CPU 对比（<code>bus.jpg</code>）</h3>
              <p class="m710-chart-sub">对比 <code>outputs_get_default</code>、<code>zerocopy_nc1hwc2_scalar</code> 与 <code>zerocopy_nc1hwc2_neon</code>，突出 INT8 标量反转慢与 3 核池省 CPU 33 pp。</p>
            </div>
            <div class="m710-toggle-group">
              <button type="button" class="m710-toggle-btn ${q === 'int8' ? 'active' : ''}" data-m7-det-q="int8">INT8</button>
              <button type="button" class="m710-toggle-btn ${q === 'fp16' ? 'active' : ''}" data-m7-det-q="fp16">FP16</button>
            </div>
          </div>
          <div class="m710-dual-grid">
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">单核 (${q.toUpperCase()}) · 吞吐 FPS</div>${singleSvg}</div>
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">3-Core Pool (${q.toUpperCase()}) · FPS vs CPU%</div>${poolSvg}</div>
          </div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>1-Core 方案 (${q.toUpperCase()})</th><th>after_sum/conf</th><th>run_p50</th><th>out_p50</th><th>post_p50</th><th>total_p50</th><th>FPS</th><th>CPU%</th></tr></thead>
            <tbody>${tableRows}</tbody>
          </table></div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>3-Core Pool (${q.toUpperCase()})</th><th>FPS</th><th>out_p50</th><th>post_p50</th><th>frame P50/P99 (ms)</th><th>CPU%</th></tr></thead>
            <tbody>${poolRows}</tbody>
          </table></div>
        </div>`;

      detMount.querySelectorAll('[data-m7-det-q]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m7DetQuant = btn.dataset.m7DetQ;
          renderM7();
        });
      });
    }

    const replayMount = document.getElementById('m7ReplayMount');
    if (replayMount) {
      const rp = data.m7.table_c_replay;
      const rows = rp.map((r) => `
        <tr class="${r.variant.includes('neon') ? 'is-best' : ''}">
          <td>${r.workers} 核</td>
          <td><code>${escapeHtml(r.variant)}</code></td>
          <td><strong>${m710Fmt(r.fps, 3)}</strong></td>
          <td>${m710Fmt(r.prep_p50_ms, 3)}</td>
          <td>${m710Fmt(r.run_p50_ms, 3)}</td>
          <td>${m710Fmt(r.out_p50_ms, 3)}</td>
          <td>${m710Fmt(r.post_p50_ms, 3)}</td>
          <td>${m710Fmt(r.e2e_p50_ms, 3)} / ${m710Fmt(r.e2e_p99_ms, 3)}</td>
          <td>${m710Fmt(r.cpu_pct, 3)}%</td>
        </tr>`).join('');
      replayMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">Table C · 1080P 300 帧 H.264 硬解 + RGA3 + NPU 全链路回放</h3>
              <p class="m710-chart-sub"><code>coco_real_1080p.h264</code> 确定性回放：3 核零拷贝 + NEON 提速 <strong>+12.9%</strong>、CPU 直降 <strong>−27.0 pp</strong></p>
            </div>
          </div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>Worker</th><th>变体</th><th>FPS</th><th>prep</th><th>run</th><th>out</th><th>post</th><th>E2E P50/P99 (ms)</th><th>CPU%</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
    }

    const segMount = document.getElementById('m7SegChartMount');
    if (segMount) {
      const q = state.m7SegQuant;
      const list = q === 'int8' ? data.m7.table_b_seg_int8 : data.m7.table_b_seg_fp16;
      const e2e = data.m7.seg_e2e_summary[q];
      const ns = [...new Set(list.map((r) => r.n))].sort((a, b) => a - b);
      const find = (n, backend, mode) => list.find((r) => r.n === n && r.backend === backend && r.mode === mode);
      const series = state.m7SegView === 'total'
        ? [
            { name: 'scalar full', color: '#94a3b8', dash: '5 4', values: ns.map((n) => find(n, 'scalar', 'full')?.total_p50_ms || 0), digits: 2 },
            { name: 'opencl total (含 dispatch)', color: '#d97706', values: ns.map((n) => find(n, 'opencl_half4', 'full')?.total_p50_ms || 0), digits: 2 },
            { name: 'neon full', color: '#2563eb', values: ns.map((n) => find(n, 'neon', 'full')?.total_p50_ms || 0), digits: 2 },
            { name: 'opencl compute (纯 kernel)', color: '#0d9488', dash: '4 3', values: ns.map((n) => find(n, 'opencl_half4', 'full')?.compute_p50_ms || 0), digits: 2 },
            { name: 'neon roi', color: '#059669', values: ns.map((n) => find(n, 'neon', 'roi')?.total_p50_ms || 0), digits: 2 }
          ]
        : [
            { name: 'opencl total', color: '#d97706', values: ns.map((n) => find(n, 'opencl_half4', 'full')?.total_p50_ms || 0), digits: 2, labelAll: true },
            { name: 'opencl compute (kernel)', color: '#059669', values: ns.map((n) => find(n, 'opencl_half4', 'full')?.compute_p50_ms || 0), digits: 2, labelAll: true },
            { name: 'opencl dispatch (map/memcpy)', color: '#dc2626', values: ns.map((n) => find(n, 'opencl_half4', 'full')?.dispatch_p50_ms || 0), digits: 2, labelAll: true },
            { name: 'neon full (参照)', color: '#2563eb', dash: '5 4', values: ns.map((n) => find(n, 'neon', 'full')?.total_p50_ms || 0), digits: 2 }
          ];
      const svg = m710LineChartSvg({
        height: 278,
        xLabels: ns.map((n) => `N=${n}`),
        yLabel: '耗时 P50 (ms)',
        digits: 1,
        series
      });
      const rows = ns.map((n) => {
        const sc = find(n, 'scalar', 'full');
        const nf = find(n, 'neon', 'full');
        const nr = find(n, 'neon', 'roi');
        const oc = find(n, 'opencl_half4', 'full');
        return `<tr class="${n === 30 ? 'is-best' : ''}">
          <td><strong>N=${n}</strong></td>
          <td>${m710Fmt(sc?.total_p50_ms, 4)}</td>
          <td>${m710Fmt(nf?.total_p50_ms, 4)}</td>
          <td><strong>${m710Fmt(nr?.total_p50_ms, 4)}</strong></td>
          <td>${m710Fmt(oc?.compute_p50_ms, 4)}</td>
          <td>${m710Fmt(oc?.dispatch_p50_ms, 4)}</td>
          <td>${m710Fmt(oc?.total_p50_ms, 4)}</td>
          <td><code>${m710Fmt(oc?.cos, 4)} / ${m710Fmt(oc?.iou, 4)}</code></td>
        </tr>`;
      }).join('');
      segMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">Table B · <code>YOLOv8n-seg</code> 三后端掩码延迟与 Mali-G610 UMA 拐点</h3>
              <p class="m710-chart-sub">E2E (${q.toUpperCase()}): run_p50=<code>${e2e.run_p50_ms} ms</code> · sync_p50=<code>${e2e.sync_p50_ms} ms</code> · dets=${e2e.dets}</p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <div class="m710-toggle-group">
                <button type="button" class="m710-toggle-btn ${q === 'int8' ? 'active' : ''}" data-m7-seg-q="int8">INT8</button>
                <button type="button" class="m710-toggle-btn ${q === 'fp16' ? 'active' : ''}" data-m7-seg-q="fp16">FP16</button>
              </div>
              <div class="m710-toggle-group">
                <button type="button" class="m710-toggle-btn ${state.m7SegView === 'total' ? 'active' : ''}" data-m7-seg-v="total">全后端对比</button>
                <button type="button" class="m710-toggle-btn ${state.m7SegView === 'uma' ? 'active' : ''}" data-m7-seg-v="uma">OpenCL UMA 拆解</button>
              </div>
            </div>
          </div>
          ${svg}
          <div class="m710-table-scroll"><table>
            <thead><tr><th>目标数</th><th>scalar full</th><th>neon full</th><th>neon roi ★</th><th>opencl compute</th><th>opencl dispatch</th><th>opencl total</th><th>cos / iou</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;

      segMount.querySelectorAll('[data-m7-seg-q]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m7SegQuant = btn.dataset.m7SegQ;
          renderM7();
        });
      });
      segMount.querySelectorAll('[data-m7-seg-v]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m7SegView = btn.dataset.m7SegV;
          renderM7();
        });
      });
    }
  }

  function renderM8() {
    const surgeryMount = document.getElementById('m8SurgeryChartMount');
    if (surgeryMount) {
      const mNames = ['yolov8n_i8.rknn', 'yolov8n_maxhead_i8.rknn', 'yolov8n_maxhead_hybrid_i8.rknn', 'yolov8n_6out_i8.rknn'];
      const shortLabels = ['9-out\n(ReduceSum)', 'maxhead\n(ReduceMax)', 'maxhead_hyb\n(内部FP16)', '6-out ★\n(纯NPU+NEON)'];
      const pick = (arr, m) => arr.find((r) => r.model === m && r.variant === 'zerocopy_nc1hwc2_neon');
      const s1 = mNames.map((m) => pick(data.m8.yolov8n_surgery_1core, m));
      const s3 = mNames.map((m) => pick(data.m8.yolov8n_surgery_3core, m));

      const fpsSvg = m710BarChartSvg({
        height: 256,
        categories: shortLabels,
        yLabel: '吞吐 FPS',
        digits: 1,
        series: [
          { name: '1-Core FPS', color: '#2563eb', values: s1.map((r) => r?.fps || 0), digits: 1 },
          { name: '3-Core FPS', color: '#059669', values: s3.map((r) => r?.fps || 0), digits: 1 }
        ]
      });
      const cpuSvg = m710BarChartSvg({
        height: 256,
        categories: shortLabels,
        yLabel: 'CPU 占用 (%)',
        digits: 1,
        series: [
          { name: '1-Core CPU%', color: '#0d9488', values: s1.map((r) => r?.cpu_pct || 0), digits: 1 },
          { name: '3-Core CPU%', color: '#d97706', values: s3.map((r) => r?.cpu_pct || 0), digits: 1 }
        ]
      });
      const rows = mNames.map((m, i) => `
        <tr class="${i === 3 ? 'is-best' : (i === 1 ? 'is-warn' : '')}">
          <td><code>${escapeHtml(m)}</code></td>
          <td>${s1[i]?.after_sum}</td>
          <td>${m710Fmt(s1[i]?.run_p50_ms, 3)}</td>
          <td>${m710Fmt(s1[i]?.out_p50_ms, 3)}</td>
          <td>${m710Fmt(s1[i]?.post_p50_ms, 3)}</td>
          <td><strong>${m710Fmt(s1[i]?.fps, 3)}</strong></td>
          <td>${m710Fmt(s1[i]?.cpu_pct, 3)}%</td>
          <td><strong>${m710Fmt(s3[i]?.fps, 3)}</strong></td>
          <td>${m710Fmt(s3[i]?.cpu_pct, 3)}%</td>
        </tr>`).join('');
      surgeryMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">YOLOv8n 四代图手术演进（<code>zerocopy_nc1hwc2_neon</code> 实测）</h3>
              <p class="m710-chart-sub">清晰呈现 <code>ReduceMax</code> CPU 回退陷阱 vs <code>6-out</code> 纯 NPU 裁剪 + NEON 归约的全局最优解</p>
            </div>
          </div>
          <div class="m710-dual-grid">
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">1-Core vs 3-Core 吞吐 (FPS)</div>${fpsSvg}</div>
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">1-Core vs 3-Core CPU 占用 (%)</div>${cpuSvg}</div>
          </div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>模型</th><th>after_sum</th><th>1C run</th><th>1C out</th><th>1C post</th><th>1C FPS</th><th>1C CPU%</th><th>3C FPS</th><th>3C CPU%</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
    }

    const clipMount = document.getElementById('m8ClipChartMount');
    if (clipMount) {
      const variants = [
        data.m8.clip_vit_ab.find((r) => r.log === 'vit_ab_norm.log' && r.variant === 'fp16'),
        data.m8.clip_vit_ab.find((r) => r.log === 'vit_ab_norm.log' && r.variant === 'int8'),
        data.m8.clip_vit_ab.find((r) => r.variant === 'hybrid'),
        data.m8.clip_vit_ab.find((r) => r.variant === 'hyb_norm')
      ].filter(Boolean);
      const cats = variants.map((r) => `${r.variant}\n(${r.pinned_fp16_layers}L FP16)`);
      const recallSvg = m710BarChartSvg({
        height: 245,
        categories: cats,
        yLabel: 'R@1_i8dot (%)',
        yMax: 112,
        digits: 1,
        series: [{ name: 'R@1 (i8 dot)', color: '#2563eb', colors: ['#64748b', '#d97706', '#0d9488', '#059669'], values: variants.map((r) => r.r1_i8dot_pct), digits: 2 }]
      });
      const latSvg = m710BarChartSvg({
        height: 245,
        categories: cats,
        yLabel: 'run_p50 (ms)',
        digits: 1,
        series: [{ name: 'run_p50 (ms)', color: '#2563eb', colors: ['#64748b', '#0d9488', '#d97706', '#059669'], values: variants.map((r) => r.run_p50_ms), digits: 1 }]
      });
      const abRows = variants.map((r) => `
        <tr class="${r.variant === 'hyb_norm' ? 'is-best' : (r.variant === 'hybrid' ? 'is-warn' : '')}">
          <td><code>clip_images_${escapeHtml(r.variant)}</code></td>
          <td>${m710Fmt(r.bytes / (1024 * 1024), 2)} MiB</td>
          <td>${r.pinned_fp16_layers}</td>
          <td><strong>${m710Fmt(r.run_p50_ms, 2)}</strong></td>
          <td>${m710Fmt(r.cos_mean, 4)} / ${m710Fmt(r.cos_min, 4)}</td>
          <td>${m710Fmt(r.r1_fp32_pct, 2)}%</td>
          <td><strong>${m710Fmt(r.r1_i8dot_pct, 2)}%</strong></td>
          <td>${m710Fmt(r.r5_i8dot_pct, 2)}%</td>
        </tr>`).join('');
      const sensRows = data.m8.clip_sensitivity_top.layers.map((l) => `
        <tr>
          <td><span class="m710-badge-info">${escapeHtml(l.rank)}</span></td>
          <td><code>${escapeHtml(l.op)}</code></td>
          <td><code>${escapeHtml(l.tensor)}</code></td>
          <td>${l.single_cos}</td>
          <td>${l.entire_cos}</td>
        </tr>`).join('');
      clipMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title"><code>CLIP-ViT-B/32</code> 量化 A/B 对比（31 图 × 15 查询）</h3>
              <p class="m710-chart-sub"><code>clip_text_fp16</code> run_p50=<code>${data.m8.clip_text_fp16.vit_ab_norm.run_p50_ms} ms</code> · <code>hyb_norm</code> 28 层固定较 FP16 提速 <strong>1.77×</strong> 并恢复 R@1=73.6%（COCO 1k 校后）</p>
            </div>
          </div>
          <div class="m710-dual-grid">
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">下游检索精度 R@1_i8dot (%)</div>${recallSvg}</div>
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">板端视觉编码耗时 run_p50 (ms)</div>${latSvg}</div>
          </div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>变体</th><th>模型体积</th><th>FP16 固定层</th><th>run_p50 (ms)</th><th>cos mean/min</th><th>R@1 FP32</th><th>R@1 i8dot</th><th>R@5 i8dot</th></tr></thead>
            <tbody>${abRows}</tbody>
          </table></div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>排名</th><th>算子</th><th>敏感张量（共 ${data.m8.clip_sensitivity_top.total_layers_analyzed} 层，calib=${data.m8.clip_sensitivity_top.calib_count}）</th><th>single_cos</th><th>entire_cos</th></tr></thead>
            <tbody>${sensRows}</tbody>
          </table></div>
        </div>`;
    }

    const vecMount = document.getElementById('m8VectorChartMount');
    if (vecMount) {
      const ms = [...new Set(data.m8.vector_index_roofline.map((r) => r.m))].sort((a, b) => a - b);
      const backends = ['scalar_fp32', 'neon_fp32', 'neon_fp16', 'neon_dotprod_i8'];
      const bColors = { scalar_fp32: '#94a3b8', neon_fp32: '#2563eb', neon_fp16: '#d97706', neon_dotprod_i8: '#059669' };
      const pick = (m, b) => data.m8.vector_index_roofline.find((r) => r.m === m && r.backend === b);
      const isLat = state.m8VectorMetric === 'latency';
      const svg = isLat
        ? m710BarChartSvg({
            height: 265,
            categories: ms.map((m) => `M=${m.toLocaleString()}`),
            yLabel: '查询 P50 (µs)',
            digits: 0,
            series: backends.filter((b) => b !== 'scalar_fp32').map((b) => ({
              name: b,
              color: bColors[b],
              values: ms.map((m) => pick(m, b)?.p50_us || 0),
              digits: 0
            }))
          })
        : m710LineChartSvg({
            height: 265,
            xLabels: ms.map((m) => `M=${m.toLocaleString()}`),
            yLabel: '有效内存带宽 (GB/s)',
            digits: 2,
            refLine: { value: 14.97, color: '#dc2626', label: 'DDR 单核扫描上限 ~14.4–15.0 GB/s' },
            series: backends.filter((b) => b !== 'scalar_fp32').map((b) => ({
              name: b,
              color: bColors[b],
              values: ms.map((m) => pick(m, b)?.bw_gbs || 0),
              digits: 2,
              labelAll: true
            }))
          });
      const rows = data.m8.vector_index_roofline.map((r) => `
        <tr class="${r.backend === 'neon_dotprod_i8' ? 'is-best' : ''}">
          <td><strong>${r.m.toLocaleString()}</strong></td>
          <td><code>${escapeHtml(r.backend)}</code></td>
          <td>${m710Fmt(r.mem_mib, 3)} MiB</td>
          <td><strong>${m710Fmt(r.p50_us, 2)}</strong> / ${m710Fmt(r.p99_us, 2)}</td>
          <td>${m710Fmt(r.bw_gbs, 2)} GB/s</td>
          <td>${m710Fmt(r.top1_pct, 2)}% / ${m710Fmt(r.top5_pct, 2)}%</td>
        </tr>`).join('');
      vecMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">ARMv8.2 <code>vdotq_s32</code> 向量检索 Roofline（D=512, K=5, queries=50）</h3>
              <p class="m710-chart-sub">M=50,000 时 <code>4:2:1</code> 字节比（<code>97.66 : 48.83 : 24.60 MiB</code>）带来 <strong>3.81×</strong> vs NEON FP32、<strong>12.80×</strong> vs 标量加速</p>
            </div>
            <div class="m710-toggle-group">
              <button type="button" class="m710-toggle-btn ${isLat ? 'active' : ''}" data-m8-vec="latency">查询延迟 (µs)</button>
              <button type="button" class="m710-toggle-btn ${!isLat ? 'active' : ''}" data-m8-vec="bw">DDR 带宽 (GB/s)</button>
            </div>
          </div>
          ${svg}
          <div class="m710-table-scroll"><table>
            <thead><tr><th>底库 M</th><th>后端</th><th>内存占用</th><th>P50 / P99 (µs)</th><th>有效带宽</th><th>Top-1 / Top-5</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
      vecMount.querySelectorAll('[data-m8-vec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m8VectorMetric = btn.dataset.m8Vec;
          renderM8();
        });
      });
    }
  }

  function renderM9() {
    const ipcMount = document.getElementById('m9IpcMount');
    if (ipcMount) {
      const spec = data.m9.ipc_dmabuf_vs_tmpfs_jpeg.frame_spec;
      const modes = data.m9.ipc_dmabuf_vs_tmpfs_jpeg.modes;
      const svg = m710BarChartSvg({
        height: 230,
        categories: ['zerocopy\nSCM_RIGHTS', 'tmpfs_jpeg\n(Q=90)'],
        yLabel: '跨进程 RTT P50 / P99 (ms)',
        digits: 2,
        series: [
          { name: 'rtt_p50 (ms)', color: '#059669', values: modes.map((m) => m.rtt_p50_ms), digits: 3 },
          { name: 'rtt_p99 (ms)', color: '#2563eb', values: modes.map((m) => m.rtt_p99_ms), digits: 3 }
        ]
      });
      const rows = modes.map((m) => `
        <tr class="${m.mode.includes('zerocopy') ? 'is-best' : 'is-warn'}">
          <td><code>${escapeHtml(m.mode)}</code></td>
          <td>${m.send_p50_ms != null ? m710Fmt(m.send_p50_ms, 3) : '—'}</td>
          <td><strong>${m710Fmt(m.rtt_p50_ms, 3)}</strong></td>
          <td>${m710Fmt(m.rtt_p99_ms, 3)}</td>
          <td>${m.copied_bytes != null ? `${m.copied_bytes} B` : `avg ${m710Fmt(m.avg_jpg_kb, 1)} KB`}</td>
          <td>${m.speedup_x > 1 ? `<span class="m710-badge-ok">${m710Fmt(m.speedup_x, 3)}× 提速</span>` : '基线'}</td>
        </tr>`).join('');
      ipcMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title"><code>AF_UNIX SCM_RIGHTS</code> <code>dma-buf</code> 零拷贝 IPC vs <code>tmpfs_jpeg</code></h3>
              <p class="m710-chart-sub">帧规格：<code>${spec.width}×${spec.height}</code> NV12 (<code>ver_stride=${spec.ver_stride}</code>, <code>${spec.dma_bytes.toLocaleString()} B</code>, <code>frames=${spec.frames}</code>, <code>warmup=${spec.warmup_frames}</code>)</p>
            </div>
            <span class="status-pill status-done">copied_bytes = 0 · 26.5×–324.1×（HW，已复测） 提速</span>
          </div>
          ${svg}
          <div class="m710-table-scroll"><table>
            <thead><tr><th>方案</th><th>send_p50 (ms)</th><th>rtt_p50 (ms)</th><th>rtt_p99 (ms)</th><th>传输开销</th><th>加速比</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
    }

    const matrixMount = document.getElementById('m9MatrixChartMount');
    if (matrixMount) {
      const m = state.m9MatrixMetric;
      const lens = [125, 371, 699];
      const models = ['qwen2.5-0.5b-w8a8', 'qwen2.5-0.5b-w8a8_g128', 'qwen2.5-1.5b-w8a8'];
      const mColors = { 'qwen2.5-0.5b-w8a8': '#059669', 'qwen2.5-0.5b-w8a8_g128': '#d97706', 'qwen2.5-1.5b-w8a8': '#2563eb' };
      const keyMap = { prefill: 'prefill_tok_s', decode: 'decode_tok_s', bw: 'eff_bw_gbs' };
      const lblMap = { prefill: 'Prefill (tok/s)', decode: 'Decode (tok/s)', bw: '有效带宽 (GB/s)' };
      const pick = (mod, p) => data.m9.llm_models_matrix.find((r) => r.model === mod && r.prefill_tokens === p);
      const svg = m710BarChartSvg({
        height: 260,
        categories: lens.map((l) => `prefill=${l}`),
        yLabel: lblMap[m],
        digits: m === 'prefill' ? 0 : 2,
        series: models.map((mod) => ({
          name: mod,
          color: mColors[mod],
          values: lens.map((l) => pick(mod, l)?.[keyMap[m]] || 0),
          digits: m === 'prefill' ? 1 : 2
        }))
      });
      const rows = data.m9.llm_models_matrix.map((r) => `
        <tr class="${r.model.includes('g128') ? 'is-warn' : ''}">
          <td><code>${escapeHtml(r.model)}</code></td>
          <td>${r.prefill_tokens}</td>
          <td>${m710Fmt(r.prefill_tok_s, 3)}</td>
          <td>${m710Fmt(r.ttft_ms, 2)} ms</td>
          <td><strong>${m710Fmt(r.decode_tok_s, 3)}</strong></td>
          <td>${m710Fmt(r.tpot_p50_ms, 2)} ms</td>
          <td><strong>${m710Fmt(r.eff_bw_gbs, 3)} GB/s</strong></td>
          <td>${m710Fmt(r.vm_hwm_mb, 1)} MiB</td>
        </tr>`).join('');
      matrixMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">3 模型 × 3 输入长度矩阵（<code>DMC=1848 MHz, NPU=1000 MHz, gen=63</code>）</h3>
              <p class="m710-chart-sub"><code>W8A8_G128</code> 体积仅 +9.11%，但 Prefill 折损 <strong>−45.15%..−51.51%</strong>、Decode 折损 <strong>−24.16%..−25.80%</strong></p>
            </div>
            <div class="m710-toggle-group">
              <button type="button" class="m710-toggle-btn ${m === 'decode' ? 'active' : ''}" data-m9-mat="decode">Decode tok/s</button>
              <button type="button" class="m710-toggle-btn ${m === 'prefill' ? 'active' : ''}" data-m9-mat="prefill">Prefill tok/s</button>
              <button type="button" class="m710-toggle-btn ${m === 'bw' ? 'active' : ''}" data-m9-mat="bw">有效带宽 GB/s</button>
            </div>
          </div>
          ${svg}
          <div class="m710-table-scroll"><table>
            <thead><tr><th>模型</th><th>Prompt</th><th>Prefill tok/s</th><th>TTFT</th><th>Decode tok/s</th><th>TPOT P50</th><th>有效带宽</th><th>VmHWM</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
      matrixMount.querySelectorAll('[data-m9-mat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m9MatrixMetric = btn.dataset.m9Mat;
          renderM9();
        });
      });
    }

    const roofMount = document.getElementById('m9RooflineChartMount');
    if (roofMount) {
      const sweep = data.m9.llm_roofline_sweep;
      const dmcSweep = sweep.filter((r) => r.model === 'qwen2.5-1.5b-w8a8' && r.npu_mhz === 1000 && !r.tag.endsWith('_npu_group'));
      const npuSweep = sweep.filter((r) => r.model === 'qwen2.5-1.5b-w8a8' && r.dmc_mhz === 1848 && !r.tag.endsWith('_dmc_group'));
      const dmcSvg = m710LineChartSvg({
        height: 250,
        xLabels: dmcSweep.map((r) => `DMC ${r.dmc_mhz}`),
        yLabel: '带宽 GB/s',
        yMax: 32,
        digits: 1,
        series: [
          { name: '理论峰值 (64-bit LPDDR4X)', color: '#94a3b8', dash: '5 4', values: dmcSweep.map((r) => r.theoretical_peak_gbs), digits: 2, labelAll: true },
          { name: '1.5B 实测有效带宽', color: '#059669', values: dmcSweep.map((r) => r.eff_bw_gbs), digits: 2, labelAll: true, labelOffset: 15 }
        ]
      });
      const npuSvg = m710LineChartSvg({
        height: 250,
        xLabels: npuSweep.map((r) => `NPU ${r.npu_mhz}`),
        yLabel: 'Decode tok/s',
        yMax: 12,
        digits: 1,
        refLine: { value: 9.735, color: '#dc2626', label: 'LPDDR4X 硬墙 ~9.6–9.7 tok/s (15.84 GB/s（100 Hz DMC 实测）)' },
        series: [
          { name: '1.5B Decode (tok/s)', color: '#2563eb', values: npuSweep.map((r) => r.decode_tok_s), digits: 3, labelAll: true }
        ]
      });
      const rows = sweep.map((r) => `
        <tr class="${r.bw_utilization_pct > 85 ? 'is-best' : (r.npu_mhz === 300 ? 'is-warn' : '')}">
          <td><code>${escapeHtml(r.tag)}</code></td>
          <td><strong>${escapeHtml(r.model)}</strong></td>
          <td>${r.dmc_mhz} / ${r.npu_mhz}</td>
          <td>${m710Fmt(r.prefill_tok_s, 3)}</td>
          <td><strong>${m710Fmt(r.decode_tok_s, 3)}</strong></td>
          <td>${m710Fmt(r.eff_bw_gbs, 3)} / ${m710Fmt(r.theoretical_peak_gbs, 2)}</td>
          <td><strong>${m710Fmt(r.bw_utilization_pct, 2)}%</strong></td>
        </tr>`).join('');
      roofMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">受控 <code>DMC × NPU</code> 扫频 Roofline（<code>decode_tok_s ≈ BW_eff / model_bytes</code>）</h3>
              <p class="m710-chart-sub">固定 DMC 1848 MHz 扫 NPU 700→1000 MHz 仅 <strong>+1.54%</strong>（访存瓶颈）；NPU 300 MHz 跌回算力受限区</p>
            </div>
          </div>
          <div class="m710-dual-grid">
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">DMC 扫频 (NPU=1000 MHz) · 实测 vs 理论峰值</div>${dmcSvg}</div>
            <div class="m710-chart-card"><div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">NPU 扫频 (DMC=1848 MHz) · 700 MHz 拐点</div>${npuSvg}</div>
          </div>
          <div class="m710-table-scroll"><table>
            <thead><tr><th>扫频组</th><th>模型</th><th>DMC / NPU (MHz)</th><th>Prefill tok/s</th><th>Decode tok/s</th><th>有效 / 理论 (GB/s)</th><th>利用率</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
    }
  }

  function renderM10() {
    const probeMount = document.getElementById('m10ProbeChartMount');
    if (probeMount) {
      const nodes = data.m10.ev_probe_pread_us;
      const ov = data.m10.ev_probe_overhead_pct;
      const maxUs = Math.max(...nodes.map((n) => n.pread_us));
      const bars = nodes.map((n) => {
        const pct = Math.max(2, (n.pread_us / maxUs) * 100);
        const color = n.pread_us > 100 ? '#dc2626' : (n.freq_hz === 50 ? '#059669' : '#2563eb');
        return `<div class="m710-track-row">
          <div class="m710-track-label" title="${escapeHtml(n.node)}">${escapeHtml(n.node.split('/').pop())} (${n.freq_hz}Hz)</div>
          <div class="m710-track-bg"><div class="m710-track-fill" style="width:${pct.toFixed(1)}%;background:${color};"></div></div>
          <div class="m710-track-val">${m710Fmt(n.pread_us, 1)} µs</div>
        </div>`;
      }).join('');
      const ovSvg = m710BarChartSvg({
        height: 210,
        categories: ['分频前\n50 Hz', '分频后\n(3 s)', '分频后\n(10 s)', '共部署\n(线程低)', '共部署\n(线程高)'],
        yLabel: 'CPU 单核占比 (%)',
        digits: 3,
        refLine: { value: 1.0, color: '#dc2626', label: '1.0% 目标预算' },
        series: [{
          name: 'CPU%',
          color: '#059669',
          colors: ['#d97706', '#059669', '#059669', '#2563eb', '#2563eb'],
          values: [ov.release_50hz_before_split_pct, ov.release_50hz_after_split_3s_pct, ov.release_50hz_after_split_10s_pct, ov.colocated_rusage_thread_min_pct, ov.colocated_rusage_thread_max_pct],
          digits: 3
        }]
      });
      probeMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title"><code>ev_probe</code> 6 节点单次 <code>pread</code> 耗时分布与分频前后 CPU 开销</h3>
              <p class="m710-chart-sub"><code>timerfd + epoll</code> 零堆分配轮询：<code>rknpu/load</code> + <code>dmc/load</code> 维持 50 Hz，其余 4 节点降为 5 Hz (<code>slow_div=10</code>)</p>
            </div>
            <span class="status-pill status-done">独立 10 s: ${ov.release_50hz_after_split_10s_pct}% CPU</span>
          </div>
          <div class="m710-dual-grid">
            <div class="m710-chart-card">
              <div class="m710-chart-sub" style="margin:0 0 10px;font-weight:700;">单次 <code>pread(..., 0)</code> 耗时（<code>/proc/stat</code> 占原总开销 91%）</div>
              <div class="m710-track-bar-wrap">${bars}</div>
            </div>
            <div class="m710-chart-card">
              <div class="m710-chart-sub" style="margin:0 0 6px;font-weight:700;">分频优化前后 CPU 单核开销对比 (%)</div>
              ${ovSvg}
            </div>
          </div>
        </div>`;
    }

    const qosMount = document.getElementById('m10QosChartMount');
    if (qosMount) {
      const m = state.m10QosMetric;
      const list = data.m10.qos_ablation;
      const colocated = list.filter((r) => r.mode !== 'solo_llm');
      const labels = colocated.map((r) => r.mode.replace('policy_c_', 'c_').replace('policy_', 'p_'));
      let svg = '';
      if (m === 'miss25') {
        svg = m710BarChartSvg({
          height: 255,
          categories: labels,
          yLabel: '超时率 miss25 (%)',
          digits: 1,
          series: [{
            name: 'miss25_pct (%)',
            color: '#2563eb',
            colors: ['#059669', '#dc2626', '#d97706', '#2563eb', '#2563eb', '#059669'],
            values: colocated.map((r) => r.miss25_pct || 0),
            digits: 2
          }]
        });
      } else if (m === 'lat') {
        svg = m710BarChartSvg({
          height: 255,
          categories: labels,
          yLabel: 'E2E 延迟 (ms)',
          digits: 1,
          series: [
            { name: 'E2E P50 (ms)', color: '#059669', values: colocated.map((r) => r.e2e_p50_ms || 0), digits: 2 },
            { name: 'E2E P99 (ms)', color: '#d97706', values: colocated.map((r) => r.e2e_p99_ms || 0), digits: 2 }
          ]
        });
      } else {
        const llmList = list.filter((r) => r.mode !== 'solo_rt');
        svg = m710BarChartSvg({
          height: 255,
          categories: llmList.map((r) => r.mode.replace('policy_c_', 'c_').replace('policy_', 'p_')),
          yLabel: 'LLM Decode (tok/s)',
          digits: 2,
          series: [{
            name: 'llm_tok_s',
            color: '#2563eb',
            colors: ['#64748b', '#2563eb', '#0d9488', '#d97706', '#d97706', '#059669'],
            values: llmList.map((r) => r.llm_tok_s || 0),
            digits: 3
          }]
        });
      }

      const rows = list.map((r) => `
        <tr class="${r.mode === 'policy_c_adaptive' ? 'is-best' : (r.mode === 'policy_a' ? 'is-warn' : '')}">
          <td><code>${escapeHtml(r.mode)}</code></td>
          <td>${r.rt_fps != null ? m710Fmt(r.rt_fps, 3) : '—'}</td>
          <td>${r.e2e_p50_ms != null ? `${m710Fmt(r.e2e_p50_ms, 3)} / ${m710Fmt(r.e2e_p99_ms, 3)}` : '—'}</td>
          <td>${r.post_p50_ms != null ? m710Fmt(r.post_p50_ms, 3) : '—'}</td>
          <td>${r.miss25_pct != null ? `<strong>${m710Fmt(r.miss25_pct, 3)}%</strong>` : '—'}</td>
          <td>${r.llm_tok_s != null ? `<strong>${m710Fmt(r.llm_tok_s, 3)}</strong>` : '—'}</td>
          <td>${r.llm_pace_ms != null ? m710Fmt(r.llm_pace_ms, 1) : '—'}</td>
          <td>${r.probe_cpu_pct != null ? `${m710Fmt(r.probe_cpu_pct, 3)}%` : '—'}</td>
        </tr>`).join('');
      qosMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">7 组异构共部署 QoS 消融实验（60 FPS <code>yolov8n_6out_i8</code> + <code>Qwen2.5-1.5B</code>）</h3>
              <p class="m710-chart-sub"><code>policy_c_adaptive</code>（<code>rt_ewma_us &gt; 12 ms</code> 按 3× 退避，上限 20 ms）：<code>miss25%</code> 降 <strong>3.0×（policy_b）</strong>、<code>rt_dropped=0</code>、保留 <strong>90.8%</strong> LLM 吞吐</p>
            </div>
            <div class="m710-toggle-group">
              <button type="button" class="m710-toggle-btn ${m === 'miss25' ? 'active' : ''}" data-m10-qos="miss25">miss25%</button>
              <button type="button" class="m710-toggle-btn ${m === 'lat' ? 'active' : ''}" data-m10-qos="lat">E2E P50/P99</button>
              <button type="button" class="m710-toggle-btn ${m === 'llm' ? 'active' : ''}" data-m10-qos="llm">LLM tok/s</button>
            </div>
          </div>
          ${svg}
          <div class="m710-table-scroll"><table>
            <thead><tr><th>模式</th><th>RT FPS</th><th>E2E P50 / P99 (ms)</th><th>post_p50</th><th>miss25%</th><th>LLM tok/s</th><th>pace_ms</th><th>probe CPU%</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>`;
      qosMount.querySelectorAll('[data-m10-qos]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.m10QosMetric = btn.dataset.m10Qos;
          renderM10();
        });
      });
    }

    const pfMount = document.getElementById('m10PerfettoMount');
    if (pfMount) {
      const a = data.m10.perfetto_trace_stats.policy_a;
      const c = data.m10.perfetto_trace_stats.policy_c;
      const svg = m710BarChartSvg({
        height: 255,
        categories: ['NPU_C0\n均值%', 'NPU_C1\n均值%', 'NPU_C2\n均值%', 'DMC_Load\n均值%', 'DMC_Load\n峰值%'],
        yLabel: '硬件负载 (%)',
        yMax: 90,
        digits: 1,
        series: [
          { name: 'policy_a (无隔离)', color: '#d97706', values: [a.npu_c0_mean_pct, a.npu_c1_mean_pct, a.npu_c2_mean_pct, a.dmc_load_mean_pct, a.dmc_load_peak_pct], digits: 1 },
          { name: 'policy_c (adaptive)', color: '#059669', values: [c.npu_c0_mean_pct, c.npu_c1_mean_pct, c.npu_c2_mean_pct, c.dmc_load_mean_pct, c.dmc_load_peak_pct], digits: 1 }
        ]
      });
      pfMount.innerHTML = `
        <div class="m710-chart-card">
          <div class="m710-chart-header">
            <div>
              <h3 class="m710-chart-title">Perfetto 跨轨道 Trace 对比（末尾 15 s 窗口：<code>policy_a</code> vs <code>policy_c</code>）</h3>
              <p class="m710-chart-sub">总事件 <code>${a.total_events} → ${c.total_events}</code> · 捕获 <code>LLM_Pace_Sleep=${c.llm_pace_sleep_count}</code> 次（<code>${m710Fmt(c.llm_pace_sleep_ms, 2)} ms</code>）· <code>E2E P50 ${a.e2e_frame_p50_ms} → ${c.e2e_frame_p50_ms} ms</code></p>
            </div>
          </div>
          ${svg}
          <div class="m710-highlight-box is-amber">
            <strong>未追平 <code>solo_rt</code>（<code>e2e_p99=23.746 ms, miss25%=0%</code>）的三大硬件边界与下一步</strong>：
            ① <strong>RKNPU <code>v0.9.8</code> 内核队列不可微秒级抢占</strong>（单步 <code>LLM_Decode_Step</code> 均值 <code>${c.llm_decode_step_avg_ms} ms</code>）；
            ② <strong>预编译 3 核 <code>.rkllm</code> 与实时流在 <code>Core0/1</code> 碰撞</strong>（<code>NPU_C0=${c.npu_c0_mean_pct}%</code>, <code>NPU_C1=${c.npu_c1_mean_pct}%</code>，仅 <code>Core2</code> 骤降至 <strong><code>${c.npu_c2_mean_pct}%</code></strong>）；
            ③ <strong>1.5B 每 token ~2.04 GB 共享 LPDDR4X 带宽竞争</strong>。下一步将背景 LLM 重导出为 <strong><code>npu_core_num=1</code> 独占 <code>Core2</code></strong>，即可与独占 <code>Core0/1</code> 的实时流实现物理核彻底隔离。
          </div>
        </div>`;
    }
  }

  function renderAll() {
    renderM7();
    renderM8();
    renderM9();
    renderM10();
  }

  renderAll();

  if (typeof fetch === 'function' && window.location.protocol.startsWith('http')) {
    fetch('./M7_M10_SITE_DATA.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json && json.m7 && json.m8 && json.m9 && json.m10) {
          data = json;
          renderAll();
        }
      })
      .catch(() => {
        // Keep verbatim embedded fallback when offline or served from file://
      });
  }
}

// ============================================================================
// Single-Board Deepening (M7–M12) Interactive Pipeline Flowchart Overview
// ============================================================================
function initSingleBoardFlowOverview() {
  const chartMount = document.getElementById('sbFlowchartMount');
  const matrixMount = document.getElementById('sbFlowMatrixMount');
  if (!chartMount || !matrixMount) return;

  const milestonesMeta = {
    all: {
      id: 'all',
      label: '全部 M7–M12 全景',
      color: '#0f172a',
      title: 'RK3588S 单板深化全景：从「算子零拷贝」到「复测校正 & 多模态网关」全链路闭环',
      stage: '覆盖全 3 个平面（实时视觉主进程 · 跨进程与多模态子进程 · 无锁观测/内核 ftrace 与共享硬件底盘）',
      hw: 'Cortex-A76 (CPU4..7) · Cortex-A55 (CPU0..3) · 3-Core RKNPU v0.9.8 · Mali-G610 · 64-bit LPDDR4X',
      problem: '单板并发演进面对 6 层问题：① NPU 输出拷贝与标量跨步读；② 算子回退 CPU、ViT 量化坍缩与高维检索带宽受限；③ 跨进程传图延迟与 LLM 访存瓶颈；④ 观测锁抖动与实时流/LLM 抢核超时；⑤ 初版小样本/单次测试偏差与缓存 fd 复用漏洞；⑥ 全链路网关集成、uncached 裁剪与长测稳定。',
      solution: 'M7 零拷贝输出与 NEON/OpenCL 掩码 → M8 图手术/ViT/DotProd → M9 SCM_RIGHTS IPC 与 RKLLM 扫频 → M10 无锁 FlightRecorder 与 QoS 原型 → M11 科学复测、OpenCL DMA-BUF LRU、4×A76 DMC 对照与全量 ftrace → M12 单命令 YAML 多模态网关 + 30m 长测。',
      metrics: '3C DET 158.227 FPS (COCO 500 Δ=0) | OpenCL DMA-BUF N=30 1.361 ms | 4×A76 24.3–25.1 vs LLM 15.84 GB/s | policy_b 89.5%→29.5% | M12 60.02 FPS / pipe_e2e 41.47 ms / 30m 108,807 帧 0 泄漏 | CTest 19/19, TSan 11/11',
      route: '#/project/m12',
      routeLabel: '直达 M12 网关总验收 ↗'
    },
    m7: {
      id: 'm7',
      label: 'M7 输出零拷贝 & 掩码',
      color: '#059669',
      title: 'M7 · 打通「NPU 输出侧 DMA → 后处理 / 分割掩码」链路',
      stage: '平面 1 节点 ④ NPU 输出同步 & ⑤ NEON/GPU 后处理与掩码合成',
      hw: 'NPU (Core 0/1/2) + Cortex-A76 NEON + Mali-G610 OpenCL half4',
      problem: '① 默认 rknn_outputs_get() 拷贝重排耗 3.131 ms；② 直读 NC1HWC2 时 INT8 score_sum 误放行 8036/8400 (95.7%)，标量跨步读反把 post_p50 拖至 16.717 ms；③ YOLOv8n-seg 标量全图掩码 N=30 需 57.7904 ms。',
      solution: '以 rknn_mem_sync(FROM_DEVICE) 保证 Cache 一致性（0.416 ms），用 NEON vld1q_s8 + vmaxvq_s8 连续块扫 c2=16 通道；掩码实现 Scalar / NEON 4×8 Tiled GEMM / Mali-G610 三后端（M11 B2 进一步用 OpenCL DMA-BUF 反超至 1.361 ms）。',
      metrics: '1-Core INT8 39.420 → 45.467 FPS (out 3.131→0.249 ms) | 3-Core 132.506 → 152.482 FPS (CPU −33.0 pp) | 1080P 回放 119.879 → 135.354 FPS | seg N=30 57.7904 → 3.5588 ms (M11 DMA-BUF: 1.361 ms)',
      route: '#/project/m7',
      routeLabel: '进入 M7 专题详表 ↗'
    },
    m8: {
      id: 'm8',
      label: 'M8 图手术 & ViT & 检索',
      color: '#2563eb',
      title: 'M8 · 重构「模型计算图 · ViT 量化拓扑 · 向量检索」链路',
      stage: '平面 1 节点 ③ NPU 计算图 & ⑤ 6-out NEON 归约 / DotProd 向量检索',
      hw: 'NPU (Core 0/1/2) + Cortex-A76 ARMv8.2 DotProd (vdotq_s32)',
      problem: '① 9 输出 score_sum 底噪放行 8036/8400，改 ReduceMax 又触发 NPU→CPU 回退（3 核跌至 96.310 FPS）；② CLIP-ViT 纯 INT8 余弦坍缩，散点 hybrid 切出重量化边界反降；③ 512 维 FP32 检索 M=50,000 达 22.96 ms。',
      solution: '① 裁剪 3 个预筛分支做 6 输出纯 NPU + 5×vld1q_s8 归约；② CLIP 系统固定全部 24 个 LayerNorm + 投影共 28 层（hyb_norm）；③ 用 vdotq_s32 实现 INT8 对称量化 L2 向量库（24.60 MiB vs 97.66 MiB）。',
      metrics: 'YOLOv8n 3-Core 153.014 → 158.227 FPS (M11 COCO 500 Δ=0) | CLIP hyb_norm 1k R@1=37.0% (M11 校正 CI 与 i8 重叠) | 50k 检索 1.793 ms (M11 4×A76 200k 4.31 ms)',
      route: '#/project/m8',
      routeLabel: '进入 M8 专题详表 ↗'
    },
    m9: {
      id: 'm9',
      label: 'M9 零拷贝 IPC & LLM 扫频',
      color: '#d97706',
      title: 'M9 · 打通「跨进程 DMA-BUF 零拷贝桥接」并测绘「LLM 扫频」',
      stage: '平面 2 节点 ⑥ AF_UNIX SCM_RIGHTS IPC & ⑦ 隔离 RKLLM v1.2.1 推理',
      hw: 'Linux 内核 file 表 / dma_buf + 3-Core NPU + 64-bit LPDDR4X (DMC)',
      problem: '① 跨进程传 1080P NV12 需规避 CPU 编解码与整帧拷贝；② 缺乏对端侧 LLM（W8A8 vs G128）与 DMC×NPU 频点响应曲线的定量认知。',
      solution: '① AF_UNIX SCM_RIGHTS 传递 dma-buf fd + POD 头 + MSG_CMSG_CLOEXEC + DMA_BUF_IOCTL_SYNC；② 隔离部署 librkllmrt v1.2.1，执行 3 模型×3 长度矩阵与 DMC×NPU 正交扫频。',
      metrics: 'M11 统一基线 shm_memcpy：HW 所有权 26.5×–324.1× (CPU 全Y读 1.27×–1.34×；原 26.5×–324.1×（HW，已复测） 作废) | G128 Prefill −45~−52% | M11 实测 LLM 15.84 GB/s (53.6% DMC)',
      route: '#/project/m9',
      routeLabel: '进入 M9 专题详表 ↗'
    },
    m10: {
      id: 'm10',
      label: 'M10 无锁观测 & 异构 QoS',
      color: '#7c3aed',
      title: 'M10 · 补齐「全栈无锁观测」与「异构共部署 QoS 调度原型」',
      stage: '平面 2 节点 ⑧ Token Pacing + 平面 3 节点 ⑨–⑪ FlightRecorder / ev_probe / Perfetto',
      hw: 'A76 CPU4/5 (SCHED_FIFO 50) · A55 CPU0..3 · POSIX Shm · NPU/DMC 硬件计数器',
      problem: '① 多进程加锁打点扭曲微秒级尾延迟；② ev_probe 全量 50 Hz 读 /proc/stat (220.1 µs) 超 1% 预算；③ 60 FPS 检测与 1.5B LLM 同板无隔离共部署时 miss25_pct 飙至 89.5%。',
      solution: '① 无锁 POSIX Shm FlightRecorder（CAS + 6×atomic<uint64_t>）；② timerfd+epoll 分频降慢节点至 5 Hz；③ fork 隔离 RKLLM 到 A55 四核，RT 绑 A76 FIFO 50 + 2 核 NPU。',
      metrics: 'ev_probe 50 Hz 1.4224% → 0.7332% | post_p50 0.898 → 0.235 ms | M11 5×重复+Holm：核分区 policy_b 89.5%→29.5% (p_holm=3.5e-5)，token 限流无显著改善',
      route: '#/project/m10',
      routeLabel: '进入 M10 专题详表 ↗'
    },
    m11: {
      id: 'm11',
      label: 'M11 科学复测 & 整改收尾',
      color: '#0284c7',
      title: 'M11 · 科学复测纠偏 + OpenCL DMA-BUF LRU + 4×A76 扫库 + 全量 ftrace',
      stage: '跨 3 平面全面核验：A1–A5 复测校正 + B2 (st_dev, st_ino) LRU + B3 DMC 交叉 + B4 全量 94k ftrace',
      hw: 'Mali-G610 cl_arm_import_memory_dma_buf · 4×A76 · DMC 100 Hz · kernel trace-cmd',
      problem: '① M7–M10 存在小样本、单次试验、跨基线 IPC 与 Perfetto 40k/94k 截断隐患；② OpenCL DMA-BUF 裸 fd 键存在复用串缓存风险；③ 需实证 LLM decode 瓶颈在 NPU 侧而非 DRAM。',
      solution: '① COCO 500/1k + Bootstrap CI + 5×重复 Holm + uncached 三级证据 + 100 Hz DMC 交叉；② 缓存 key 改 (st_dev, st_ino) 有界 LRU(64) + release_dmabuf()；③ analyze_m11_b4.py 全量解析 94,402 行 ftrace + 非 root rknpu 降级。',
      metrics: 'COCO 500 Δ=0 | OpenCL DMA-BUF N=30 1.361 ms (冷导入 0.238 ms) | 4×A76 24.3–25.1 GB/s vs LLM 15.84 GB/s | 超额 NPU 等待 9.26/14.01 ms vs RUNNABLE 0.32/0.39 ms',
      route: '#/project/m11',
      routeLabel: '进入 M11 复测与整改详表 ↗'
    },
    m12: {
      id: 'm12',
      label: 'M12 事件驱动多模态网关',
      color: '#e11d48',
      title: 'M12 · 单命令 YAML 事件驱动多模态网关与 30 分钟稳定性闭环',
      stage: '平面 1 节点 ①–⑤ + 平面 2 节点 ⑥–⑧ 融合为常驻生产服务 + 平面 3 FD/9段/30m 验收',
      hw: 'A76 FIFO (Core0/1) + A55 fork (Core2) + RGA3 ROI 裁剪 + MediaMTX + Mosquitto + HTTP',
      problem: '① 缺乏单命令可启动的端到端事件感知网关；② uncached NV12 上 CPU 裁剪缩略图慢；③ 需核查退出 +4 FD、评估 0.5B LLM 信息增量与 500+ 干扰图真实检索表现；④ 需完成 30m 无泄漏长测。',
      solution: '① EventEngine + FrameLeasePool(16) + SCM_RIGHTS 立即 ACK；② RGA3 crop_resize_nv12_to_rgb (23/24)；③ 9 段打点 + MPP dec_imm=1/buf=12；④ 10 条 LLM 审计后设可选（llm_enabled=false）；⑤ 524 项干扰库 + ss/strace FD 审计 + 30m 长测。',
      metrics: 'pipe_e2e 41.47/45.98 ms (60.02 FPS) | infer_miss25 0.568% | vlm_e2e 98.75 ms (40.4×) | 524 库 Top-5 50.0% (327 µs) | 30m 108,807 帧 494 事件 child_fds Δ=0 | CTest 19/19, TSan 11/11',
      route: '#/project/m12',
      routeLabel: '进入 M12 网关详表 ↗'
    }
  };

  const nodes = [
    // Lane 1: Real-time Vision Main Process (y=56..146, h=90)
    { id: 'n1', tags: ['base', 'm9', 'm12'], x: 24, y: 56, w: 158, h: 90, badge: 'M9 + M12', badgeCls: 'sb-badge-m12', title: '① H.264 & MPP 硬解', sub1: 'dec_imm=1 buf=12 (-bf 0)', sub2: '1920×1088 uncached NV12', metric: 'decode 16.69 ms (1帧周期)' },
    { id: 'n2', tags: ['base', 'm12'], x: 204, y: 56, w: 154, h: 90, badge: 'M2/M12', badgeCls: 'sb-badge-base', title: '② RGA3 预处理/OSD', sub1: '1080P→640 letterbox', sub2: 'M12 RGA3 ROI 裁剪 23/24', metric: 'rga 1.89 · osd 1.02 ms' },
    { id: 'n3', tags: ['m8', 'm10', 'm11'], x: 380, y: 56, w: 184, h: 90, badge: 'M8/M10/M11', badgeCls: 'sb-badge-m8', title: '③ NPU 推理与计算图', sub1: '6-out 纯 NPU · Core 0/1', sub2: 'M11 COCO 500 Δ=0.00 pp', metric: 'npu 18.18 ms · 158.2 FPS' },
    { id: 'n4', tags: ['m7', 'm11'], x: 586, y: 56, w: 180, h: 90, badge: 'M7 + M11', badgeCls: 'sb-badge-m11', title: '④ 零拷贝输出 & DMA-BUF', sub1: 'NC1HWC2 rknn_mem_sync', sub2: 'M11 (st_dev,st_ino) LRU', metric: 'seg N=30 1.361 ms (冷0.24)' },
    { id: 'n5', tags: ['m7', 'm8', 'm11', 'm12'], x: 788, y: 56, w: 162, h: 90, badge: 'M7/M8/M11', badgeCls: 'sb-badge-m7', title: '⑤ NEON & 4×A76 检索', sub1: 'vld1q_s8 · vdotq_s32', sub2: 'M11 DMC 24.3–25.1 GB/s', metric: 'post 0.27 · 200k 4.31 ms' },
    { id: 'n12', tags: ['m12'], x: 970, y: 56, w: 128, h: 90, badge: 'M12', badgeCls: 'sb-badge-m12', title: '⑫ 跟踪·规则·推流', sub1: 'ByteTrack+Event', sub2: 'MPP H.264 RTSP', metric: 'enc_pub 4.46 ms' },

    // Lane 2: Cross-Process IPC & Forked Multimodal / RKLLM Subprocess (y=210..300, h=90)
    { id: 'n6', tags: ['m9', 'm11', 'm12'], x: 24, y: 210, w: 238, h: 90, badge: 'M9/M11/M12', badgeCls: 'sb-badge-m9', title: '⑥ SCM_RIGHTS + FrameLeasePool', sub1: 'M11 HW 26.5–324× / Y读 1.3×', sub2: 'M12 16 槽租约 · 立即 ACK', metric: 'Event_Dispatch 38 µs' },
    { id: 'n7', tags: ['m9', 'm10', 'm11'], x: 294, y: 210, w: 280, h: 90, badge: 'M9/M10/M11', badgeCls: 'sb-badge-m11', title: '⑦ 隔离 RKLLM (A55 · v1.2.1)', sub1: 'W8A8 vs G128 · B1 缺 x86_64 BLOCKED', sub2: 'M11 100Hz DMC vs 4×A76 24.99G', metric: '实测 15.84 GB/s (53.6%)' },
    { id: 'n8', tags: ['m10', 'm11'], x: 606, y: 210, w: 230, h: 90, badge: 'M10 + M11', badgeCls: 'sb-badge-m10', title: '⑧ 核分区与 QoS (Holm)', sub1: 'policy_b 89.5%→29.5% (显著)', sub2: 'token 限流 p_holm=1.0 (无差)', metric: 'M11 5× 交错重复校正' },
    { id: 'n13', tags: ['m12'], x: 868, y: 210, w: 230, h: 90, badge: 'M12', badgeCls: 'sb-badge-m12', title: '⑬ CLIP+可选LLM+Store', sub1: 'llm=false 快40.4× (98.75 ms)', sub2: '524 干扰 Top-5 50% · MQTT', metric: '30m 494/494 事件 0 错' },

    // Lane 3: Global Lock-Free Observability & Audit Plane (y=350..440, h=90)
    { id: 'n9', tags: ['m10', 'm12'], x: 24, y: 350, w: 320, h: 90, badge: 'M10 + M12', badgeCls: 'sb-badge-m10', title: '⑨ 无锁 Shm FlightRecorder', sub1: 'CAS + 6×atomic seqlock (TSan 0 race)', sub2: 'M12 9 段打点 + 4 单例 FD 审计', metric: 'pipe_e2e 41.47/45.98 ms' },
    { id: 'n10', tags: ['m10', 'm11'], x: 382, y: 350, w: 320, h: 90, badge: 'M10 + M11', badgeCls: 'sb-badge-m11', title: '⑩ ev_probe 分频 + 非 root 降级', sub1: '/proc/stat 降 5 Hz · NPU/DMC 50 Hz', sub2: 'M11 无权限跳过伪 0% (0.60% CPU)', metric: '独立开销 0.7332% CPU' },
    { id: 'n11', tags: ['m10', 'm11', 'm12'], x: 740, y: 350, w: 358, h: 90, badge: 'M10/M11/M12', badgeCls: 'sb-badge-m12', title: '⑪ 全量 ftrace · CI · 30m 长测验收', sub1: '94,402 行 ftrace (超额等待 9.26/14.01 ms)', sub2: 'CTest Release/ASan 19/19 · TSan 11/11', metric: '30m 108,807 帧 · 0 泄漏' }
  ];

  const edges = [
    { id: 'e1', tags: ['base', 'm12'], d: 'M182 101 L204 101', color: '#64748b', dash: '' },
    { id: 'e2', tags: ['base', 'm8', 'm12'], d: 'M358 101 L380 101', color: '#2563eb', dash: '' },
    { id: 'e3', tags: ['m7', 'm8', 'm11'], d: 'M564 101 L586 101', color: '#0284c7', dash: '' },
    { id: 'e4', tags: ['m7', 'm8', 'm11'], d: 'M766 101 L788 101', color: '#059669', dash: '' },
    { id: 'e13', tags: ['m12'], d: 'M950 101 L970 101', color: '#e11d48', dash: '' },
    // Vertical zero-copy bridge from MPP/Rule engine to SCM_RIGHTS IPC
    { id: 'e5', tags: ['m9', 'm11', 'm12'], d: 'M103 146 L103 210', color: '#d97706', dash: '', label: 'dma-buf fd', lx: 111, ly: 169 },
    { id: 'e6', tags: ['m9', 'm11'], d: 'M262 255 L294 255', color: '#d97706', dash: '' },
    { id: 'e7', tags: ['m10', 'm11'], d: 'M574 255 L606 255', color: '#7c3aed', dash: '' },
    { id: 'e14', tags: ['m12'], d: 'M836 255 L868 255', color: '#e11d48', dash: '' },
    // SharedQoS / Rule feedback
    { id: 'e8', tags: ['m10', 'm12'], d: 'M1034 146 L1034 210', color: '#e11d48', dash: '5 3', label: 'Event / EWMA', lx: 956, ly: 169 },
    // Observability links into Lane 3
    { id: 'e9', tags: ['m10', 'm12'], d: 'M472 146 L472 167 L184 167 L184 350', color: '#7c3aed', dash: '4 4' },
    { id: 'e10', tags: ['m10', 'm11'], d: 'M344 395 L382 395', color: '#0284c7', dash: '4 4' },
    { id: 'e11', tags: ['m10', 'm11', 'm12'], d: 'M702 395 L740 395', color: '#e11d48', dash: '4 4' },
    { id: 'e12', tags: ['m10', 'm11'], d: 'M721 300 L721 350', color: '#7c3aed', dash: '4 4', label: 'ftrace', lx: 728, ly: 325 }
  ];

  const badgeStroke = {
    'sb-badge-m7': '#059669',
    'sb-badge-m8': '#2563eb',
    'sb-badge-m9': '#d97706',
    'sb-badge-m10': '#7c3aed',
    'sb-badge-m11': '#0284c7',
    'sb-badge-m12': '#e11d48',
    'sb-badge-base': '#64748b'
  };

  let activeFilter = 'all';
  let selectedNodeId = null;

  function renderChart() {
    const hasFilter = activeFilter !== 'all';
    const meta = milestonesMeta[activeFilter] || milestonesMeta.all;
    const selectedNode = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) : null;

    const filterBtns = [
      { id: 'all', dot: '#0f172a', text: '全部 M7–M12 全景' },
      { id: 'm7', dot: '#059669', text: 'M7 零拷贝 & 掩码' },
      { id: 'm8', dot: '#2563eb', text: 'M8 图手术 & ViT' },
      { id: 'm9', dot: '#d97706', text: 'M9 IPC & LLM 扫频' },
      { id: 'm10', dot: '#7c3aed', text: 'M10 观测 & QoS' },
      { id: 'm11', dot: '#0284c7', text: 'M11 复测 & 整改' },
      { id: 'm12', dot: '#e11d48', text: 'M12 多模态网关' }
    ].map((b) => `
      <button type="button" class="sb-flow-filter-btn ${activeFilter === b.id ? 'active' : ''}" data-sb-filter="${b.id}">
        <i class="sb-flow-dot" style="background:${b.dot}"></i>${escapeHtml(b.text)}
      </button>`).join('');

    const edgesSvg = edges.map((e) => {
      const hit = !hasFilter || e.tags.includes(activeFilter);
      const markerMap = {
        '#059669': 'sb-arr-g',
        '#2563eb': 'sb-arr-b',
        '#d97706': 'sb-arr-a',
        '#7c3aed': 'sb-arr-p',
        '#0284c7': 'sb-arr-c',
        '#e11d48': 'sb-arr-r'
      };
      const markerId = markerMap[e.color] || 'sb-arr-s';
      const lbl = e.label ? `<text class="sb-edge-label" x="${e.lx}" y="${e.ly}">${escapeHtml(e.label)}</text>` : '';
      return `<g class="sb-edge ${hit ? 'is-hit' : ''}"><path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${hit && hasFilter ? 2.6 : 1.9}" stroke-dasharray="${e.dash}" marker-end="url(#${markerId})" />${lbl}</g>`;
    }).join('');

    const nodesSvg = nodes.map((n) => {
      const hit = !hasFilter || n.tags.includes(activeFilter);
      const isSel = selectedNodeId === n.id;
      const stroke = hit && hasFilter ? badgeStroke[n.badgeCls] : (isSel ? '#2563eb' : '');
      const bw = Math.max(46, n.badge.length * 6.2 + 12);
      return `<g class="sb-node ${hit ? 'is-hit' : ''} ${isSel ? 'is-selected' : ''}" data-sb-node="${n.id}" role="button" tabindex="0" aria-label="${escapeHtml(n.title)}">
        <rect class="sb-node-box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" ${stroke ? `style="stroke:${stroke}"` : ''} />
        <rect class="${n.badgeCls}" x="${n.x + 8}" y="${n.y - 9}" width="${bw.toFixed(0)}" height="17" rx="8.5" />
        <text class="sb-badge-text" x="${(n.x + 8 + bw / 2).toFixed(1)}" y="${n.y + 3}" text-anchor="middle">${escapeHtml(n.badge)}</text>
        <text class="sb-node-title" x="${n.x + 9}" y="${n.y + 25}">${escapeHtml(n.title)}</text>
        <text class="sb-node-sub" x="${n.x + 9}" y="${n.y + 44}">${escapeHtml(n.sub1)}</text>
        <text class="sb-node-sub" x="${n.x + 9}" y="${n.y + 60}">${escapeHtml(n.sub2)}</text>
        <text class="sb-node-metric" x="${n.x + 9}" y="${n.y + 78}">${escapeHtml(n.metric)}</text>
      </g>`;
    }).join('');

    const nodeBanner = selectedNode
      ? `<div style="margin-bottom:8px;font-size:12px;color:var(--muted);">当前选中节点：<strong>${escapeHtml(selectedNode.title)}</strong>（归属：${escapeHtml(selectedNode.badge)}）</div>`
      : '';

    chartMount.innerHTML = `
      <div class="sb-flow-toolbar" role="tablist" aria-label="按里程碑高亮单板深化链路">
        ${filterBtns}
        <span class="sb-flow-hint">提示：点击任意节点或按钮高亮对应段</span>
      </div>
      <div class="sb-flow-svg-wrap">
        <svg viewBox="0 0 1120 500" class="sb-flow-svg ${hasFilter ? 'has-filter' : ''}" role="img" aria-label="M7-M12 单板深化三平面全景流程图">
          <defs>
            <marker id="sb-arr-s" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#64748b" /></marker>
            <marker id="sb-arr-g" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#059669" /></marker>
            <marker id="sb-arr-b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#2563eb" /></marker>
            <marker id="sb-arr-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#d97706" /></marker>
            <marker id="sb-arr-p" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#7c3aed" /></marker>
            <marker id="sb-arr-c" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#0284c7" /></marker>
            <marker id="sb-arr-r" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#e11d48" /></marker>
          </defs>

          <!-- Plane 1 -->
          <rect class="sb-lane-bg" x="12" y="14" width="1096" height="142" rx="12" />
          <text class="sb-lane-tag" x="26" y="34">平面 1 · 实时视觉主进程（Cortex-A76 CPU4/5 · SCHED_FIFO 50 · NPU Core 0/1 · 隔离 librknnrt v2.3.2）</text>

          <!-- Plane 2 -->
          <rect class="sb-lane-bg" x="12" y="176" width="1096" height="134" rx="12" />
          <text class="sb-lane-tag" x="120" y="193">平面 2 · 跨进程零拷贝桥接 &amp; Forked 多模态/LLM 子进程（Cortex-A55 CPU0..3 · NPU Core 2 · librkllmrt v1.2.1）</text>

          <!-- Plane 3 -->
          <rect class="sb-lane-bg" x="12" y="320" width="1096" height="130" rx="12" />
          <text class="sb-lane-tag" x="26" y="336">平面 3 · 全局无锁观测、内核 ftrace 归因与 CI/30m 验收（POSIX Shm · timerfd+epoll · trace-cmd）</text>

          <!-- Edges behind nodes -->
          ${edgesSvg}

          <!-- Nodes -->
          ${nodesSvg}

          <!-- Shared Hardware Chassis Bar -->
          <rect class="sb-bus-bar" x="12" y="460" width="1096" height="30" rx="8" />
          <text class="sb-bus-text" x="560" y="479" text-anchor="middle">共享硬件底盘：RK3588S（4×A76 + 4×A55） | 3-Core RKNPU v0.9.8 | LPDDR4X DMC (4×A76 24.3–25.1 GB/s vs LLM 15.84 GB/s) | Mali-G610 OpenCL</text>
        </svg>
      </div>
      <div class="sb-inspector-card accent-${activeFilter}" id="sbFlowInspector">
        ${nodeBanner}
        <div class="sb-inspector-head">
          <h4 class="sb-inspector-title">${escapeHtml(meta.title)}</h4>
          <a href="${meta.route}" class="sb-jump-link ${activeFilter !== 'all' ? `is-${activeFilter}` : ''}">${escapeHtml(meta.routeLabel)}</a>
        </div>
        <div class="sb-inspector-grid">
          <div class="sb-inspector-box"><div class="sb-inspector-label">作用于链路位置 / 硬件单元</div><strong>${escapeHtml(meta.stage)}</strong><br/>${escapeHtml(meta.hw)}</div>
          <div class="sb-inspector-box"><div class="sb-inspector-label">解决的原链路核心问题</div>${escapeHtml(meta.problem)}</div>
          <div class="sb-inspector-box"><div class="sb-inspector-label">核心优化手段</div>${escapeHtml(meta.solution)}</div>
          <div class="sb-inspector-box"><div class="sb-inspector-label">经 M11/M12 核验的实测收益</div><strong>${escapeHtml(meta.metrics)}</strong></div>
        </div>
      </div>`;

    chartMount.querySelectorAll('[data-sb-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.sbFilter;
        selectedNodeId = null;
        renderChart();
      });
    });

    chartMount.querySelectorAll('[data-sb-node]').forEach((el) => {
      const activate = () => {
        const nid = el.dataset.sbNode;
        const node = nodes.find((n) => n.id === nid);
        if (!node) return;
        selectedNodeId = nid;
        const mTag = [...node.tags].reverse().find((t) => t !== 'base');
        activeFilter = mTag || 'all';
        renderChart();
      };
      el.addEventListener('click', activate);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activate();
        }
      });
    });
  }

  function renderMatrix() {
    const items = ['m7', 'm8', 'm9', 'm10', 'm11', 'm12'].map((k) => milestonesMeta[k]);
    const cards = items.map((m) => `
      <div class="sb-matrix-card is-${m.id}">
        <div class="sb-matrix-head">
          <span class="sb-pill is-${m.id}">${m.id.toUpperCase()}</span>
          <a href="${m.route}" class="sb-jump-link is-${m.id}">${escapeHtml(m.routeLabel)}</a>
        </div>
        <h4 class="sb-matrix-title">${escapeHtml(m.title)}</h4>
        <div class="sb-matrix-stage">📍 ${escapeHtml(m.stage)}</div>
        <div class="sb-matrix-line"><strong>原问题：</strong>${escapeHtml(m.problem)}</div>
        <div class="sb-matrix-line"><strong>优化手段：</strong>${escapeHtml(m.solution)}</div>
        <div class="sb-matrix-line"><strong>实测收益：</strong>${escapeHtml(m.metrics)}</div>
      </div>`).join('');

    const rows = items.map((m) => `
      <tr>
        <td><span class="sb-pill is-${m.id}">${m.id.toUpperCase()}</span></td>
        <td><strong>${escapeHtml(m.stage)}</strong></td>
        <td>${escapeHtml(m.hw)}</td>
        <td>${escapeHtml(m.problem)}</td>
        <td>${escapeHtml(m.solution)}</td>
        <td><strong>${escapeHtml(m.metrics)}</strong></td>
        <td><a href="${m.route}" class="sb-jump-link is-${m.id}">进入 ↗</a></td>
      </tr>`).join('');

    matrixMount.innerHTML = `
      <div class="sb-matrix-grid">${cards}</div>
      <div class="m710-table-scroll" style="margin-top:16px;">
        <table>
          <thead>
            <tr>
              <th>阶段</th>
              <th>链路作用段</th>
              <th>利用硬件单元</th>
              <th>解决的原链路问题</th>
              <th>核心优化手段</th>
              <th>前后实测收益</th>
              <th>详页</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  renderChart();
  renderMatrix();
}

initQuickstartExplorer();
if (!window.EV_PORTAL_V2) initM7M10Dashboard();
initSingleBoardFlowOverview();
if (!window.EV_PORTAL_V2) initDocPortal();
