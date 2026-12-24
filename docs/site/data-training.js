// EdgeVision-RK v2 Interview Training Ground: 3-Tier Pitches, 6 STAR Stories, 8 Follow-Up Chains (5-6 layers), Tough Qs
(function (global) {
  'use strict';

  const EV_PITCHES = {
    s30: {
      title: '30 秒电梯版',
      text: '我基于 RK3566（鲁班猫 1N）和 RK3588S（鲁班猫 4）做了端侧视觉 AI 网关：打通 V4L2 MPLANE DMA-BUF 采集、MPP 硬编硬解、RGA3 预处理、3 核 RKNN INT8 异步推理保序和 MQTT 上报，双板 12 小时跑了 259 万帧（60.0003 FPS）零崩溃；又在单板上深化到 NC1HWC2 零拷贝、6 输出图手术、OpenCL DMA-BUF 掩码、SCM_RIGHTS 跨进程共享、科学复测纠偏和 30 分钟多模态网关长测，Release/ASan 19/19、TSan 11/11 全绿。'
    },
    m2: {
      title: '2 分钟项目速述',
      text: '这个项目分两条线：A 线（M0–M6）是双板智能网关——1N 接 IMX415 用 V4L2 MPLANE 导 DMA-BUF，MPP 硬编 4.804 Mbps（较 x264 降 CPU 89.7%），千兆 RTSP/TCP 推给 4 号机；4 号机硬解后走 RGA3（1.990 ms）、3 核 NPU 异步池（120.245 FPS）和 ReorderBuffer 保序，原地 NV12 OSD 与 POSIX MQTT 告警，1 路真机 + 3 路模拟流稳跑 12 小时（2,592,094 帧、RSS 平台期恒 126,948 KiB、89,955 条告警 100% 校验）。B 线（M7–M12）在单板 RK3588S 上往底层走：6-out 纯 NPU 图手术达 158.227 FPS（COCO 500 mAP 37.345%，Δ=0），OpenCL DMA-BUF（(st_dev, st_ino) LRU）掩码 N=30 压至 1.361 ms，4×A76 DotProd 20 万向量扫描 4.327 ms（24.3–25.1 GB/s）。最后集成成单命令 YAML 多模态网关，30 分钟跑满 108,807 帧、494 事件零丢弃零业务 FD 泄漏。'
    },
    m5: {
      title: '5 分钟深度版（背景 → 架构 → 3 难点 → 结果 → 反思）',
      sections: [
        { k: '背景', v: '端侧 AI 部署常见误区是只调 Python 脚本跑推理，忽略采集、编解码、内存拷贝、并发保序和长测稳定性。我想做一条贴近安防 IPC + 边缘盒子真实架构、用 C++17 从底层打通全链路的系统。' },
        { k: '架构', v: '双板分工：前端 1N 负责 V4L2→MPP→RTSP；后端 4 号机单进程多线程负责解码、RGA、3 核 NpuPool、ReorderBuffer、ByteTrack、OSD 和 MQTT。M12 单板网关进一步用 fork 隔离 A55 多模态子进程，经 AF_UNIX SCM_RIGHTS + FrameLeasePool(16) 传递 DMA-BUF fd，裁剪 ROI 后立即归还租约。' },
        { k: '难点 1 · 零拷贝与 Cache', v: 'M3 的 H1 脏缓存行通过 2×2 正交实验定位到 Cacheable GEM，切 uncached-dma32 根治；M7 绕过 outputs_get 后遇上 INT8 score_sum 误放行 8036/8400 导致标量跨步读变慢，改用 NEON 块扫；M11 把 OpenCL DMA-BUF 缓存键从裸 fd 修成 (st_dev, st_ino) 有界 LRU。' },
        { k: '难点 2 · 图手术与无锁观测', v: 'M8 改 ReduceMax 触发 NPU→CPU 回退暴跌至 96.3 FPS，最终裁剪 3 分支做 6-out 纯 NPU 达 158.227 FPS；M10 用 TSan 4×50k 回绕真抓到 FlightRecorder data race，改 CAS 奇数抢占 + 6×atomic<uint64_t> 修成零竞态。' },
        { k: '难点 3 · 自我审计（M11）', v: '我主动复测推翻了自己 3 个初版结论：① 5× 重复 + Holm 校正证明有效的是核分区（89.5%→29.5%），token 限流不显著；② 作废 IPC 的旧基线倍数，统一 shm_memcpy 双口径并三级实证 uncached；③ 100 Hz DMC 实测 LLM 15.84 GB/s vs 同频 4×A76 24.99 GB/s，定位瓶颈在 NPU 侧访存通路而非 DRAM。' },
        { k: '结果', v: '双板 12h 2,592,094 帧（60.0003 FPS）；M12 单命令网关 30m 108,807 帧、494 事件零丢零错、pipe_e2e 41.47/45.98 ms、Release/ASan 19/19、TSan 11/11。' },
        { k: '反思与未做', v: '明确 3 个后续重点：① 缺少 x86_64 环境尚未重导出 1-core .rkllm（B1 BLOCKED）；② 10 条 0.5B LLM 抽样无增量且有幻觉（已默认关闭），后续可试原生 VLM；③ 规则引擎需加跨 ID 空间去抖降低入侵误报，长测延迟 vector 可改环形缓冲。' }
      ]
    }
  };

  const EV_STAR_STORIES = [
    {
      id: 'star1',
      title: 'H1 Cacheable GEM 脏缓存行（2×2 正交实验）',
      topicId: 't2',
      situation: 'M3 Part A 接入 3 核 NpuPool 后，部分帧偶发检测异常或结果不一致。',
      symptom: '单轮离线多核偶发跳变，难以直接复现，疑似竞争或共享缓冲踩踏。',
      hypotheses: '① 多核共享权重损坏；② RGA 并发写同一输入缓冲；③ Cacheable GEM 未做 Cache flush 导致 NPU 读到脏行。',
      evidence: '固定输入帧，设计 2×2 正交矩阵（Cacheable vs uncached-dma32 × 单核 vs 三核），并隔离每核独立输入缓冲。',
      rootCause: 'RK3588 NPU 非 IO-coherent，Cacheable 缓冲上 CPU/DMA 缓存行未同步导致 NPU 读到旧数据。',
      fix: '输入缓冲切换至 system-uncached-dma32 并通过 rknn_create_mem_from_fd 绑定独立输入；析构严格逆序。',
      result: '50/50 轮零故障，3 核吞吐稳定在 119.080–120.436 FPS（首轮 119.087，峰值 120.245）。',
      lesson: '并发疑难先做正交隔离实验缩圈；无 CPU 像素读的 DMA 共享路径优先 uncached。',
      followUps: ['如果输入缓冲必须给 CPU 读（例如同时做 OCR），你怎么改？', 'uncached-dma32 中的 dma32 限制解决什么问题？', '为什么不用 rknn_inputs_set()？']
    },
    {
      id: 'star2',
      title: 'NC1HWC2 零拷贝反而变慢 → NEON 连续块',
      topicId: 't4',
      situation: 'M7 移除 rknn_outputs_get() 改为直读 NPU 原生 NC1HWC2 INT8 输出张量。',
      symptom: 'output_ms 降至 0.249 ms，但 post_p50 反从 ~4 ms 飙升至 16.717 ms（总体更慢）。',
      hypotheses: '① rknn_mem_sync 开销过大；② 量化预筛失效；③ NC1HWC2 跨步读引发 Cache Miss。',
      evidence: '单独计时 sync 仅 0.416 ms；打印预筛通过率发现 score_sum INT8 底噪放行 8036/8400（95.7%）锚点。',
      rootCause: '预筛近乎失效 + 标量代码按 (c, h, w) 跨步读破坏 NC1HWC2 的 c2=16 连续通道局部性。',
      fix: '用 ARMv8.2 NEON vld1q_s8 + vmaxvq_s8 一次抓满 16 个连续通道做整数域最大值预筛。',
      result: 'post_p50 压至 1.415 ms，1-Core 达 45.467 FPS，3-Core 达 152.482 FPS（CPU −33.0 pp）。',
      lesson: '零拷贝去掉的是搬运，不自动带来局部性；必须按硬件真实排布重写访问内核。',
      followUps: ['为什么不用 NPU 直接算 ReduceMax？', 'NC1HWC2 里 c2 对 FP16 和 INT8 一样吗？', '如果换成 GPU 后处理收益如何？']
    },
    {
      id: 'star3',
      title: 'ReduceMax 触发 NPU→CPU 回退 → 6-out 图手术',
      topicId: 't4',
      situation: 'M8 试图在 ONNX 计算图里把 score_sum 替换为 ReduceMax(axis=1) 根治底噪误放行。',
      symptom: '精度正常，但 3 核吞吐从 153.014 FPS 暴跌至 96.310 FPS（慢 37%）。',
      hypotheses: '① 新图参数量变大；② RKNN 工具链不支持该轴 ReduceMax 导致切出 CPU 回退。',
      evidence: '查看算子部署报告与 PERF_DETAIL，确认尾部 ReduceMax 被切回 CPU 执行并产生额外搬运。',
      rootCause: '引入的算子破坏纯 NPU 执行流水，增加 NPU↔CPU 同步边界。',
      fix: '直接裁剪 3 个预筛分支做 6-out 纯 NPU 模型，CPU 端用 5×vld1q_s8 在整数域快速归约 80 类最大值。',
      result: '3 核推至 158.227 FPS（CPU 60.300%）；M11 COCO 500 复测 mAP=37.345%（Δ=0.0000 pp）。',
      lesson: '算子替换必须看 NPU 编译器是否真正下沉，有时删分支留给 NEON 反而更快。',
      followUps: ['为什么不把整个 NMS 也塞进 ONNX？', 'M11 中 6-out 较 M6 差 0.153 pp 怎么解释？', 'post_p50 降 43% 全靠图手术吗？']
    },
    {
      id: 'star4',
      title: 'TSan 发现 FlightRecorder 回绕竞态 → CAS + seqlock',
      topicId: 't6',
      situation: 'M10 编写跨进程 POSIX Shm 无锁环形记录仪供 RT 线程与多模态子进程共用。',
      symptom: '功能测试正常，但 TSan 4×50k 回绕并发压力测试稳定报 payload data race。',
      hypotheses: '① write_idx 分配冲突；② 槽位回绕时两个写者同时写入非原子 payload 区域。',
      evidence: 'TSan 栈精准指向 slot payload 的 memcpy 与并发读者的读取发生无同步交错。',
      rootCause: '单靠 fetch_add(write_idx) 不阻止慢写者被快写者套圈覆盖。',
      fix: 'alignas(64) 隔离伪共享 + CAS 原子抢占奇数写态（冲突即 drop）+ 6×std::atomic<uint64_t> 分字写 payload + release 发布偶数态。',
      result: 'TSan 并发压力测试 0 data race；最终全项目 TSan 11/11、Release/ASan 19/19 通过。',
      lesson: '无锁结构靠眼睛审不够，必须上 TSan 压力回绕才能逼出极端时序 bug。',
      followUps: ['为什么选择 drop 而不是自旋等槽位释放？', 'words 数组用 memory_order_relaxed 安全吗？', 'TSan 下 libmali 怎么处理的？']
    },
    {
      id: 'star5',
      title: '12 小时跨夜长测：三方互证零泄漏',
      topicId: 't6',
      situation: 'M5 收官需要证明双板 4 路 60 FPS 网关在无人值守下长时间稳定不泄漏。',
      symptom: '短期 5 分钟运行看不出慢泄漏，且 SSH 断开容易杀掉前台监控进程。',
      hypotheses: '可能存在线程栈/堆慢泄漏、FD 累积、热降频或 MQTT 积压 OOM。',
      evidence: 'setsid 脱离 SSH 持续采集 43,200 s（12 h）的 RSS、FD、温度、FPS 与 MQTT 计数。',
      rootCause: '无泄漏；首小时为页表与缓冲池预热爬坡（+1.6 MB）。',
      fix: '固定 4 路 Config C（1 真 + 3 模拟）连续压测并做退出零残留核验。',
      result: '累计 2,592,094 帧（60.0003 FPS），第 5–12h RSS 恒定 126,948 KiB、FD 恒 179、SoC 38.8°C、89,955 条 MQTT 100% 校验。',
      lesson: '“没泄漏”要用平台期 RSS + 恒定 FD + 业务计数三重证据说话，不能只看“没崩”。',
      followUps: ['12h 长测是 4 路真摄像头吗？', 'DMA-BUF 内存为什么不完整体现在 VmRSS 里？', 'M12 30m 长测为什么 RSS 涨了 11.6 MiB？']
    },
    {
      id: 'star6',
      title: 'M11 自我审计：主动推翻自己的 3 个结论',
      topicId: 't8',
      situation: 'M7–M10 完成后开展全面技术审计，检查小样本、单次测试和基线口径漏洞。',
      symptom: '发现 IPC 跨基线对比、QoS 单次 60 s 波动、文件大小虚高带宽估算与 Perfetto 截断四处隐患。',
      hypotheses: '初版部分亮眼数字可能含有噪声或混淆变量。',
      evidence: '执行 5× 交错重复 + Holm 校正、补齐 shm_memcpy 双口径、100 Hz dmc/load 交叉测 4×A76 与 LLM、全量解析 94,402 行 ftrace。',
      rootCause: '单次试验相位差、错误基线（tmpfs_jpeg）与未核实工具链截断（Perfetto 40k/94k）。',
      fix: '建立口径红线集中留档旧值，全站统一更新为 M11 核验结论，并在代码侧修复 OpenCL 裸 fd 键 bug。',
      result: '确证有效结论：核分区 policy_b（89.5%→29.5%）、COCO 500 Δ=0、4×A76 24.99 vs LLM 15.84 GB/s（瓶颈在 NPU 侧通路）。',
      lesson: '工程师的可信度在于敢用更严谨实验推翻自己，而不是包装漂亮数字。',
      followUps: ['为什么 Holm 校正后不干脆删掉 token 限流代码？', '怎么证明你不是靠猜知道 0.047 GB/tok 是残差？', '如果重新做 M10 你第一步会改什么实验设计？']
    }
  ];

  // 8 Follow-up Chains (1-to-1 with T1-T8), EVERY chain has 5-6 layers ending in a counterfactual!
  const EV_CHAINS_V2 = [
    {
      id: 'c1', topicId: 't1', title: 'T1 · 视频采集与 V4L2/DMA-BUF',
      steps: [
        { stage: '1. 是什么', ask: '为什么放弃 OpenCV VideoCapture，改用手写 V4L2 + EXPBUF？', keywords: 'BGR转换、CPU拷贝、dma_fd', ans: 'OpenCV 默认在 CPU 转 BGR 且多次拷贝；手写 V4L2 MPLANE 直接导出 NV12 DMA-BUF fd 供 RGA/MPP 零拷贝使用。' },
        { stage: '2. 为什么', ask: 'rkisp 是 MPLANE 节点，为什么实际只导出了 1 个 plane？', keywords: 'num_planes=1、NV12 vs NM12', ans: '实测协商 V4L2_PIX_FMT_NV12 时驱动返回 num_planes=1（Y 与交错 UV 连续同一物理页），每帧只需 1 个 dma_fd。' },
        { stage: '3. 怎么做', ask: 'HeldFrame 如何用 Aliasing shared_ptr 和 weak_ptr 保证停机不悬空？', keywords: '成员逆序析构、pool在前、weak_ptr.lock()', ans: 'HeldFrame 先声明 pool 后声明 frame，析构时 frame 先回调归还 QBUF（weak_ptr.lock 检查 pool 存活且 streaming=true），最后释放 pool。' },
        { stage: '4. 数据', ask: 'REQBUFS(4) 时为什么 BoundedQueue 容量设为 2？', keywords: 'buffer_count-2、内核至少1块', ans: '4 块中至少 1 块留内核供 ISP DMA 写、至多 1 块在下游消费，排队上限只能是 2 块，否则内核池被拿空断流。' },
        { stage: '5. 边界', ask: '遇到 data_offset != 0 时为什么不暴露 dma_fd？', keywords: '偏移起点、花屏', ans: 'dma_fd 代表整块缓冲起点，非零 offset 会导致下游 RGA/MPP 读偏花屏，故降级仅暴露 virt_addr 并告警。' },
        { stage: '6. 反事实', ask: '如果换成 4K@30fps 或多摄并发，采集层要怎么调整？', keywords: 'DMA 池翻倍、IOMMU/CMA、丢旧帧', ans: '4K 单帧约 12.4 MiB，需重新核算 CMA/dmabuf 配额、确保下游硬编硬解直吃 fd，并严格保持 DropOldest 防积压。' }
      ]
    },
    {
      id: 'c2', topicId: 't2', title: 'T2 · 零拷贝全链路与 Cache 一致性',
      steps: [
        { stage: '1. 是什么', ask: '本项目里的“零拷贝”到底省掉了哪些环节的拷贝？', keywords: 'V4L2→RGA→NPU→MPP、GPU', ans: '省掉了采集→预处理、解码→RGA/OSD、NPU 输入输出（rknn_mem_sync）、分割 proto→GPU（cl_arm_import_memory_dma_buf）及跨进程传帧（SCM_RIGHTS）的像素搬运。' },
        { stage: '2. 为什么', ask: '为什么 RK3588 上 DMA 共享缓冲有时必须显式 sync 或用 uncached？', keywords: '非 IO-coherent、脏缓存行', ans: 'CPU L1/L2 Cache 与 RGA/NPU/VPU DMA 之间不自动 snooping，漏 sync 会读到脏数据（如 M3 H1 偶发故障）。' },
        { stage: '3. 怎么做', ask: 'M11 修复 OpenCL DMA-BUF 缓存串用 bug 的关键改动是什么？', keywords: 'fstat、(st_dev, st_ino)、LRU(64)、release_dmabuf', ans: 'Linux 会立即复用最小空闲 fd 号；将缓存 key 从裸 fd 改为 fstat 获得的 (st_dev, st_ino) 并加 LRU 上限与显式失效接口。' },
        { stage: '4. 数据', ask: 'MPP 输出缓冲是 uncached，实测 CPU 读和 RGA3 裁剪各自表现如何？', keywords: '1.355 GB/s、smaps io、bufinfo、23/24', ans: '三级证据证实为 system-uncached，CPU 顺序读仅 1.355 GB/s；M12 改用 RGA3 硬件直裁 ROI（验收 23/24，长测 474/494=95.95%，均值 1.87–2.16 ms）。' },
        { stage: '5. 边界', ask: 'OpenCL 冷导入一次要多久？什么场景不该用 OpenCL DMA-BUF？', keywords: '0.2383 ms、N≤5选NEON ROI', ans: '冷 clImportMemoryARM p50/p99 为 0.2383/0.3077 ms；当有 ROI 且目标数 N≤5 时，Neon ROI 更快（0.086–0.609 ms），仅 N≥6 或无 ROI 走 OpenCL DMA-BUF。' },
        { stage: '6. 反事实', ask: '如果换成支持硬件 IO-coherent 的新 SoC 或 Jetson 统一内存，策略怎么变？', keywords: '省去显式sync、关注zero-copy API', ans: '硬件一致性平台可减少显式 invalidate/flush 开销，优先使用 cacheable 缓冲配合 CUDA/TensorRT 统一内存池。' }
      ]
    },
    {
      id: 'c3', topicId: 't3', title: 'T3 · NPU 多核调度与保序',
      steps: [
        { stage: '1. 是什么', ask: 'NpuPool 是怎么利用 RK3588S 的 3 个 NPU 核的？', keywords: 'dup_context、独立输入、抢单', ans: '主 context 持有权重，3 个 worker 通过 rknn_dup_context 共享权重并各自绑定 Core0/1/2，从共享队列抢单并发推理。' },
        { stage: '2. 为什么', ask: '为什么不给单帧直接开 CORE_0_1_2？', keywords: '同步损耗、吞吐优先', ans: '单帧跨 3 核会引入核间同步与拆分开销，吞吐远低于 3 核各自独立跑帧的多实例流水线。' },
        { stage: '3. 怎么做', ask: '并发完成后 frame_id 乱序了，ReorderBuffer 怎么处理？', keywords: 'std::map、next_、window_、skipped_', ans: '按 frame_id 存入 std::map，仅当队首等于 next_ 顺序吐出；若缺口持续且 newest-next_ ≥ window_ 则主动跳过防死等。' },
        { stage: '4. 数据', ask: '为什么 M3 实测 3 核加速比是 3.917×（超过 3）？', keywords: '120.245 FPS、流水线重叠', ans: '单核基准串行执行了 RGA 预处理和 NPU 推理，3 核异步池把预处理和推理流水重叠，隐藏了前置耗时。' },
        { stage: '5. 边界', ask: 'M12 共部署网关里为什么只给检测池开 2 个 worker？', keywords: 'Core0/1 vs Core2、核隔离', ans: '保留 Core2 给多模态子进程跑 CLIP 和可选 LLM，减少与实时感知流的核内队列碰撞。' },
        { stage: '6. 反事实', ask: '如果业务变成单路机器人避障、只求最低单帧延迟不求总吞吐，怎么改？', keywords: 'CORE_0_1_2、去重排', ans: '单路单帧无需 ReorderBuffer，可尝试 CORE_0_1_2 降低单帧推理延迟并缩短端到端流水。' }
      ]
    },
    {
      id: 'c4', topicId: 't4', title: 'T4 · 模型部署：量化、图手术与张量排布',
      steps: [
        { stage: '1. 是什么', ask: 'RKNN 的 NC1HWC2 是什么内存排布？', keywords: 'c2=16、通道块连续', ans: '把通道维 C 按硬件宽度 c2=16（INT8）切块，使同一空间像素的 16 个连续通道物理相邻。' },
        { stage: '2. 为什么', ask: 'M7 零拷贝后为什么 INT8 反而比拷贝更慢？', keywords: '8036/8400、底噪、跨步读', ans: 'score_sum 量化底噪让 8036/8400（95.7%）锚点穿透预筛，标量跨步访问 NC1HWC2 导致 post_p50 飙到 16.717 ms。' },
        { stage: '3. 怎么做', ask: '为什么舍弃 ReduceMax 改用 6-out 图手术？', keywords: 'CPU 回退、96.310 vs 158.227', ans: 'ReduceMax(axis=1) 触发 NPU→CPU 回退跌至 96.310 FPS；直接裁掉 3 个预筛分支做 6-out 纯 NPU + 5×vld1q_s8 NEON 归约。' },
        { stage: '4. 数据', ask: '6-out 精度到底怎么证明的？与 M6 差 0.153 pp 怎么回事？', keywords: 'COCO 500、Δ=0、1.5.0→2.3.2', ans: 'COCO 500 上 mAP@0.5:0.95 均为 37.345%（150k 框 max_score_diff=0）；与 M6 37.498% 差 −0.1532 pp 来自 toolkit 1.5.0→2.3.2。' },
        { stage: '5. 边界', ask: '为什么 CLIP 散点混合量化和 15 query 结论都不能盲信？', keywords: '重量化边界、Bootstrap CI', ans: '散点 hybrid 切出频繁 INT8↔FP16 边界反跌至 32.5%；扩至 COCO 1k 后 hyb_norm (37.0%) 与 i8 (36.3%) 的 95% CI 重叠。' },
        { stage: '6. 反事实', ask: '如果换成对量化极其敏感的新检测/分割模型且 mAP 掉 >2 pp，怎么排查？', keywords: 'accuracy_analysis、Per-Channel、整组回退', ans: '先查校准集分布与 Per-Channel 设置，再用逐层余弦分析定位敏感头，优先整组（如全部 LayerNorm/检测头）回退 FP16 而非散点回退。' }
      ]
    },
    {
      id: 'c5', topicId: 't5', title: 'T5 · CPU 侧优化：NEON、perf 与调度',
      steps: [
        { stage: '1. 是什么', ask: '为什么端侧 NPU 项目还要花大力气优化 CPU 侧？', keywords: 'Amdahl、木桶效应', ans: 'NPU 推理压到 18 ms 后，预处理、后处理、NAL 解析和向量检索稍慢就会反客为主拖垮 FPS。' },
        { stage: '2. 为什么', ask: 'M5 怎么定位到优化项，而不是盲猜调参？', keywords: 'perf record/report、35.37%', ans: 'PMU perf 抓到 h264_nal_types 占 35.37%；配合 Config A/B/C/D 矩阵验证绑核和 FIFO 收益。' },
        { stage: '3. 怎么做', ask: 'vdotq_s32 四路展开和常驻线程池是怎么打满带宽的？', keywords: 'MLP、零堆分配、绑 A76', ans: '4 路累加器隐藏指令依赖；VectorSearchPool 预分配缓冲、把 200k 向量分给 4 个绑定 A76 的线程并发扫库。' },
        { stage: '4. 数据', ask: '4×A76 扫 20 万条 512 维 INT8 向量有多快？DMC 实测多少？', keywords: '4.327 ms、24.31/24.99 GB/s', ans: '100 Hz dmc/load 实测 i8dot 24.31 GB/s (82.2%)、fp32 24.99 GB/s (84.5%)，与 eff_bw 偏差 <2%。' },
        { stage: '5. 边界', ask: '非 root 用户跑 SCHED_FIFO 失败怎么办？', keywords: '优雅降级、CAP_SYS_NICE', ans: '捕获 pthread_setschedparam 错误后打 WARN 并回退普通 CFS，不让进程启动失败。' },
        { stage: '6. 反事实', ask: '如果向量库从 20 万涨到 1,000 万条，还能靠暴力扫库吗？', keywords: '4.3×50≈215 ms、HNSW/IVF', ans: '暴力扫 1,000 万条约需 215 ms 且占 ~4.9 GB 内存，超过端侧预算，需切换 IVF-PQ 或 HNSW 等近似索引。' }
      ]
    },
    {
      id: 'c6', topicId: 't6', title: 'T6 · 并发、IPC 与稳定性',
      steps: [
        { stage: '1. 是什么', ask: '跨进程传帧的 AF_UNIX SCM_RIGHTS 和普通 socket 传字节有什么区别？', keywords: 'struct file、引用计数、0 B拷贝', ans: '内核只把打开文件描述符引用复制到接收进程，两进程指向同一 DMA 物理页，pixel copied_bytes=0。' },
        { stage: '2. 为什么', ask: '为什么 M12 多模态子进程必须先裁 ROI 并立即发 ACK，再跑推理？', keywords: '防钉死解码池、FrameLeasePool(16)', ans: '若等 CLIP/LLM 结束再还租约，突发 3–4 个事件就会耗尽母进程 DMA-BUF 缓冲池导致丢帧。' },
        { stage: '3. 怎么做', ask: 'FlightRecorder 怎么修复 TSan 4×50k 回绕竞态？', keywords: 'CAS、奇数写态、6×atomic、alignas(64)', ans: 'alignas(64) 避开伪共享，CAS 抢占奇数写态（冲突 drop），6 个 atomic<uint64_t> 分字写 payload，release 发布偶数态。' },
        { stage: '4. 数据', ask: '12h 与 30m 两次长测各自给出了什么稳定性证据？', keywords: 'RSS 126,948、child_fds Δ=0、SOAK_SIGINT_EXIT=0', ans: 'M5 12h 259 万帧 RSS 第 5–12h 恒 126,948 KiB、FD 恒 179；M12 30m 108,807 帧 494 事件零丢、child_fds 恒 24、退出 FD 归回 3→7 单例。' },
        { stage: '5. 边界', ask: 'M12 30m 长测 parent_rss 涨了 11.61 MiB 怎么解释？', keywords: '11×8B×108807≈9.13 MiB', ans: '主体来自 gateway_runner.cpp 保留的 11 个无界 std::vector<double> 延迟采样数组，并非业务内存泄漏，线上改环形缓冲即可封顶。' },
        { stage: '6. 反事实', ask: '如果要把网关扩成 7×24 小时无人值守，你会加哪些保障？', keywords: '环形直方图、systemd watchdog、心跳重拉', ans: '延迟采样改为固定直方图封顶内存；增加硬件/systemd Watchdog、异常自重启与定期健康指标上报。' }
      ]
    },
    {
      id: 'c7', topicId: 't7', title: 'T7 · 流媒体与网络（MPP / RTSP / MQTT）',
      steps: [
        { stage: '1. 是什么', ask: '双板之间的视频流与告警通道各自选了什么协议？', keywords: 'RTSP/TCP、MediaMTX、MQTT 3.1.1', ans: '视频流走 H.264 + RTSP over TCP（经 MediaMTX 中转）；事件告警走零依赖手写 POSIX MQTT 3.1.1 JSON。' },
        { stage: '2. 为什么', ask: '为什么局域网要走 TCP 交错模式而不是默认 UDP？', keywords: 'P 帧参考链、零花屏', ans: '千兆直连 RTT <1 ms，TCP 重传代价极低，可杜绝 UDP 突发丢包导致 H.264 GOP 花屏撕裂。' },
        { stage: '3. 怎么做', ask: '为什么 MPP 解码输出不能直接画框？析构前为什么要 reset()？', keywords: 'DPB 参考帧、RGA copy_nv12、MPP 1.5.0', ans: '输出缓冲仍被 VPU 当参考帧用，需 RGA3 拷贝到独立 OSD 表面；MPP 1.5.0 销毁前必须 api->reset() 排空 DPB 防崩溃。' },
        { stage: '4. 数据', ask: '1N MPP 硬编相比 libx264 省了多少 CPU？码率多少？', keywords: '14.804% vs 144.219%、4.804 Mbps', ans: '1080P@15fps 目标 5 Mbps CBR 下，硬编实测 4.804 Mbps、CPU 降 89.7%，900 帧零丢。' },
        { stage: '5. 边界', ask: 'M12 开启 MPP_DEC_SET_IMMEDIATE_OUT=1 为何没大幅砍掉 decode 延迟？', keywords: '-bf 0、16.67 ms 单帧周期', ans: '测试视频无 B 帧（-bf 0），decode_p50=16.688 ms 已触及 60 FPS 单帧物理周期下限，只小降 pipe_e2e 0.37/0.70 ms。' },
        { stage: '6. 反事实', ask: '如果跨公网（高丢包/抖动）推流，你会改用什么传输方案？', keywords: 'WebRTC/SRT、自适应码率', ans: '公网 TCP 队头阻塞会放大延迟，应切 SRT/WebRTC（NACK/FEC + 拥塞控制自适应码率）并在端侧保留断线本地缓存。' }
      ]
    },
    {
      id: 'c8', topicId: 't8', title: 'T8 · 异构共部署与性能方法论',
      steps: [
        { stage: '1. 是什么', ask: 'M11 科学复测的核心方法论升级是什么？', keywords: '5×重复、Holm、Bootstrap、100Hz DMC、全量 ftrace', ans: '拒绝单次实验与小样本噪声，引入交错重复 + 多重比较校正 + 硬件计数器交叉对照 + 全量日志解析。' },
        { stage: '2. 为什么', ask: '为什么不能用 infer_e2e 代替 pipe_e2e 作为网关主指标？', keywords: '全链路壁钟、隐藏编解码', ans: 'infer_e2e 剔除了解码/OSD/编码发送，易虚低延迟；主指标必须用 pipe_e2e（41.474 ms），infer_e2e 只作分段与 EWMA 反馈。' },
        { stage: '3. 怎么做', ask: '怎么证明 LLM decode 瓶颈在 NPU 侧访存通路而不是 DRAM？', keywords: '同频对照、4×A76 vs LLM', ans: '同一 DMC=1848 MHz 锁频 + 100 Hz dmc/load：4×A76 扫库 24.31–25.11 GB/s (82–85%)，LLM decode 仅 15.84 GB/s (53.6%)。' },
        { stage: '4. 数据', ask: '全量 94,402 行 ftrace 和 M12 10 条 LLM 抽样各得出了什么关键事实？', keywords: '超额等待 9.26/14.01、RUNNABLE 0.32、LLM 40.4×', ans: '25/25 miss25 帧超额 NPU 等待 p50/p90=9.261/14.009 ms（非 CPU 抢占）；0.5B LLM 6/10 复述、2/10 幻觉无增量，关闭后快 40.4× (98.75 ms)。' },
        { stage: '5. 边界', ask: '当前共部署方案里哪些客观边界尚未解决？', keywords: 'B1 BLOCKED、A6 SKIPPED、524 库 Top-5 50%', ans: '缺 x86_64 环境导 1-core .rkllm（Core0/1 仍会碰撞）；无功率计未测功耗；524 项 COCO 干扰库 Top-5 为 50.00%。' },
        { stage: '6. 反事实', ask: '若拿到 x86_64 Linux 导出了 1-core LLM，你会如何重新验证 QoS？', keywords: '独占 Core2、分 prefill/decode、5×重复', ans: 'LLM 绑独占 Core2、RT 绑 Core0/1，以 n=5 交错重复对比 policy_b vs policy_d_adaptive，并分 prefill/decode 统计 miss25% 与 DMC 负载。' }
      ]
    }
  ];

  const EV_TOUGH_QUESTIONS = [
    {
      id: 'tq1',
      q: '这个项目是你一个人做的吗？用了 AI 吗？哪部分是你写的？',
      intent: '考察诚信、项目主导权和真实理解深度。',
      strategy: '直接坦诚、主动把话题拉到你的架构决策、实验设计和源码走读上，用具体细节证明你真的懂。',
      answer: '核心架构设计、模块边界、实验口径和结果审查由我主导，重复性样板代码和板端跑测脚本借助 AI 编码代理（Codex）提速。我能直接对着源码走读关键路径（如 HeldFrame aliasing 生命周期、FlightRecorder CAS+seqlock、OpenCL (st_dev, st_ino) LRU），也能解释 M11 怎么通过 5× 重复和 Holm 校正推翻自己初版结论。【待用户填写：你个人亲手调试/印象最深的 1–2 个排障瞬间，例如接 IMX415 改 DTS 或抓 perf】',
      link: '#/ref/source'
    },
    {
      id: 'tq2',
      q: '12 小时长测是 4 路真实摄像头吗？',
      intent: '核实工程数据真实性，排查简历注水。',
      strategy: '主动澄清拓扑（1 路真机 + 3 路实景回放模拟流），并说明压测对后端解码、NPU 和 MQTT 链路等价。',
      answer: '不是 4 路真摄像头。硬件只有 1 颗 IMX415（/cam），另外 3 路（/sim1..3）是从 /cam 实录的 1080P@15fps 实景 H.264 码流用 FFmpeg 循环推入。它对后端 4 号机的 MPP 硬解、3 核 NPU、跟踪、OSD 和 MQTT 压力是真实的（累计 2,592,094 帧、89,955 条告警），只是没有验证 4 颗物理 sensor 同时供电散热。',
      link: '#/m/m5'
    },
    {
      id: 'tq3',
      q: '你报的 158.2 FPS 是离线 benchmark 还是真实视频流？',
      intent: '考察是否偷换“纯推理吞吐”与“端到端实流吞吐”口径。',
      strategy: '立刻把三组口径拆开讲清（离线纯推理 vs 回放实流 vs 多模态完整网关）。',
      answer: '158.227 FPS 是离线纯 NPU 推理 + NEON 后处理吞吐（3 核 6-out 模型）；真实 1080P H.264 解码+RGA+NPU 回放是 135.354 FPS（M7）；包含跟踪、规则引擎、OSD、MPP 编码和 RTSP 推流的 M12 完整网关是 60.023 FPS（pipe_e2e p50=41.474 ms）。不同指标我会严格标注测试口径。',
      link: '#/ref/metrics'
    },
    {
      id: 'tq4',
      q: 'LLM 共部署后视频还有约 29.5% 超时，没彻底解决还算成果吗？',
      intent: '考察对硬件物理边界的认知与诚实表达。',
      strategy: '强调“从 89.5% 降到 29.5% 是统计显著收益（p_holm=3.5e-5）”，并清楚给出残余 29.5% 的硬件根因和下一步方案。',
      answer: '算阶段性工程成果。它把超时率从无隔离时的 89.52% 压到了 29.49%（p_holm=3.5e-5），同时证伪了无效的 token 限流。更重要的是我们用全量 ftrace 和 RKLLMExtendParam 源码查清了残余 29.5% 的物理根因：RKNPU 驱动不可抢占 + 现有 1.5B 模型编译固化 3 核（与 RT 碰撞 Core0/1）。由于当前无 x86_64 环境重导出 1-core .rkllm（B1 标 BLOCKED），我没有强行粉饰，而是备好了导出脚本和验证钩子。',
      link: '#/m/m11'
    },
    {
      id: 'tq5',
      q: '你说零拷贝快 324 倍，为什么 CPU 全 Y 读只快 1.3 倍？',
      intent: '测试你是否真正理解零拷贝与 uncached 内存特性。',
      strategy: '用实测带宽（1.355 GB/s）和硬件消费者 vs CPU 消费端的差异一语道破。',
      answer: '324×（0.010 ms vs shm_memcpy 3.119 ms）是“所有权传递”口径——下游是 RGA/NPU 硬件直接吃 dma_fd，CPU 几乎不碰像素；而如果下游是 CPU 要顺序读完整 1080P Y 平面，因为 MPP 输出是 system-uncached，CPU 顺序读本身就受限于 ~1.355 GB/s（~3.0 ms），所以相对 shm_memcpy (4.122 ms) 只快 1.27×–1.34×。这也是 M12 改用 RGA3 做 ROI 裁剪的直接原因。',
      link: '#/topic/t2'
    },
    {
      id: 'tq6',
      q: '换成 Jetson / TensorRT，你在 RK3588 上的经验还有用吗？',
      intent: '考察可迁移的底层方法论，防止被贴“只会调瑞芯微 SDK”标签。',
      strategy: '把“平台无关方法论”与“API 名称映射”分开回答。',
      answer: '核心工程能力 100% 通用，只是换 API：V4L2/DMA-BUF 对应 Argus/NvBufSurface；RGA3 对应 VIC/PVA 硬件预处理；rknn_dup_context 多核池对应多 CUDA Stream / DLA 实例；NC1HWC2 对应 NCHW/TensorCore 排布对齐；rknn_mem_sync 对应 cudaHostAlloc/Unified Memory 同步；而性能排查方法论（perf 找热点、2×2 正交隔离、重复实验+Holm、DMC/Nsight 计数器交叉、TSan/ASan 门禁）跨平台完全复用。',
      link: '#/ref/bg'
    }
  ];

  // Topic assignment map for deduplicating & enriching the existing 128 interviewQuestions
  function inferTopicForQuestion(q) {
    const idNum = parseInt(String(q.id).replace('q', ''), 10);
    const txt = (q.tag + ' ' + q.question).toLowerCase();
    if (/m11 b1|m12 30m|m12 下一步|m12 干扰|m12 可选|m12 9 段|m11 a3|m11 a5|m11 b3|m11 b4|m10|roofline|qos|policy_|ev_probe|dmc/.test(txt)) return 't8';
    if (/v4l2|imx415|mplane|expbuf|vb2|reqbufs|camera|dts/.test(txt)) return 't1';
    if (/rga|cache|h1|uncached|opencl|dmabuf|dma-buf|m7 输出|m12 rga|lru|fd 号/.test(txt)) return 't2';
    if (/npu.*池|dup_context|reorder|保序|3\.9|多核|抢单/.test(txt)) return 't3';
    if (/量化|int8|fp16|ptq|nc1hwc2|reducemax|6-out|clip|hyb_norm|m6|m11 a1|m11 a2|m8/.test(txt)) return 't4';
    if (/neon|perf|vdotq|a76|a55|sched_fifo|绑核|向量|dotprod/.test(txt)) return 't5';
    if (/mpp|rtsp|mediamtx|mqtt|dpb|1088|编码|解码|tcp|udp|m4|断流|码率/.test(txt)) return 't7';
    if (/queue|heldframe|aliasing|weak_ptr|raii|停机|signal|sigtimedwait|flightrecorder|tsan|asan|scm_rights|fork|fd |lease|12h|泄漏/.test(txt)) return 't6';
    if (idNum >= 111 && idNum <= 120) return 't8';
    if (idNum >= 121 && idNum <= 130) return 'role';
    if (q.category === 'v4l2') return 't1';
    if (q.category === 'cpp') return 't6';
    if (q.category === 'ai') return 't4';
    return 't8';
  }

  // Exact IDs superseded by M11-corrected q111-q120 (deduplicated from default bank to keep zero contradictions!)
  const EV_DEDUP_DROP_IDS = new Set([
    'q92', 'q93', 'q94', 'q96', 'q97', 'q98', 'q100', 'q101', 'q102', 'q107', 'q108', 'q109', 'q110'
  ]);

  global.EV_PITCHES = EV_PITCHES;
  global.EV_STAR_STORIES = EV_STAR_STORIES;
  global.EV_CHAINS_V2 = EV_CHAINS_V2;
  global.EV_TOUGH_QUESTIONS = EV_TOUGH_QUESTIONS;
  global.EV_DEDUP_DROP_IDS = EV_DEDUP_DROP_IDS;
  global.inferTopicForQuestion = inferTopicForQuestion;
})(typeof window !== 'undefined' ? window : globalThis);
