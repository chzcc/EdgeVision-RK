// EdgeVision-RK v3 Interview Training Ground: 3-Tier Pitches, 6 STAR Stories,
// 10 Follow-Up Chains (T1-T10 x 6 layers), 11 Tough Qs, Explicit Topic Map (115 Qs), 12 New T9/T10 Qs.
(function (global) {
  'use strict';
  global.EV_PITCHES = {
  "s30": {
    "title": "30 秒电梯版",
    "text": "我基于 RK3566（鲁班猫 1N）和 RK3588S（鲁班猫 4）做了端侧视觉 AI 网关：打通 V4L2 MPLANE DMA-BUF 采集、MPP 硬编硬解、RGA3 预处理、3 核 RKNN INT8 异步推理保序和 MQTT 上报，双板 12 小时跑了 259 万帧（60.0003 FPS）零崩溃；又在单板上深化到 NC1HWC2 零拷贝、6 输出图手术、OpenCL DMA-BUF 掩码、SCM_RIGHTS 跨进程共享、科学复测纠偏和 30 分钟多模态网关长测，Release/ASan 19/19、TSan 11/11 全绿。"
  },
  "m2": {
    "title": "2 分钟项目速述",
    "text": "这个项目分两条线：A 线（M0–M6）是双板智能网关——1N 接 IMX415 用 V4L2 MPLANE 导 DMA-BUF，MPP 硬编 4.804 Mbps（较 x264 降 CPU 89.7%），千兆 RTSP/TCP 推给 4 号机；4 号机硬解后走 RGA3（1.990 ms）、3 核 NPU 异步池（120.245 FPS）和 ReorderBuffer 保序，原地 NV12 OSD 与 POSIX MQTT 告警，1 路真机 + 3 路模拟流稳跑 12 小时（2,592,094 帧、RSS 平台期恒 126,948 KiB、89,955 条告警 100% 校验）。B 线（M7–M12）在单板 RK3588S 上往底层走：6-out 纯 NPU 图手术达 158.227 FPS（COCO 500 mAP 37.345%，Δ=0），OpenCL DMA-BUF（(st_dev, st_ino) LRU）掩码 N=30 压至 1.361 ms，4×A76 DotProd 20 万向量扫描 4.327 ms（24.3–25.1 GB/s）。最后集成成单命令 YAML 多模态网关，30 分钟跑满 108,807 帧、494 事件零丢弃零业务 FD 泄漏。"
  },
  "m5": {
    "title": "5 分钟深度版（背景 → 架构 → 3 难点 → 结果 → 反思）",
    "sections": [
      {
        "k": "背景",
        "v": "端侧 AI 部署常见误区是只调 Python 脚本跑推理，忽略采集、编解码、内存拷贝、并发保序和长测稳定性。我想做一条贴近安防 IPC + 边缘盒子真实架构、用 C++17 从底层打通全链路的系统。"
      },
      {
        "k": "架构",
        "v": "双板分工：前端 1N 负责 V4L2→MPP→RTSP；后端 4 号机单进程多线程负责解码、RGA、3 核 NpuPool、ReorderBuffer、ByteTrack、OSD 和 MQTT。M12 单板网关进一步用 fork 隔离 A55 多模态子进程，经 AF_UNIX SCM_RIGHTS + FrameLeasePool(16) 传递 DMA-BUF fd，裁剪 ROI 后立即归还租约。"
      },
      {
        "k": "难点 1 · 零拷贝与 Cache",
        "v": "M3 的 H1 脏缓存行通过 2×2 正交实验定位到 Cacheable GEM，切 uncached-dma32 根治；M7 绕过 outputs_get 后遇上 INT8 score_sum 误放行 8036/8400 导致标量跨步读变慢，改用 NEON 块扫；M11 把 OpenCL DMA-BUF 缓存键从裸 fd 修成 (st_dev, st_ino) 有界 LRU。"
      },
      {
        "k": "难点 2 · 图手术与无锁观测",
        "v": "M8 改 ReduceMax 触发 NPU→CPU 回退暴跌至 96.3 FPS，最终裁剪 3 分支做 6-out 纯 NPU 达 158.227 FPS；M10 用 TSan 4×50k 回绕真抓到 FlightRecorder data race，改 CAS 奇数抢占 + 6×atomic<uint64_t> 修成零竞态。"
      },
      {
        "k": "难点 3 · 自我审计（M11）",
        "v": "我主动复测推翻了自己 3 个初版结论：① 5× 重复 + Holm 校正证明有效的是核分区（89.5%→29.5%），token 限流不显著；② 作废 IPC 的旧基线倍数，统一 shm_memcpy 双口径并三级实证 uncached；③ 100 Hz DMC 实测 LLM 15.84 GB/s vs 同频 4×A76 24.99 GB/s，定位瓶颈在 NPU 侧访存通路而非 DRAM。"
      },
      {
        "k": "结果",
        "v": "双板 12h 2,592,094 帧（60.0003 FPS）；M12 单命令网关 30m 108,807 帧、494 事件零丢零错、pipe_e2e 41.47/45.98 ms、Release/ASan 19/19、TSan 11/11。"
      },
      {
        "k": "反思与未做",
        "v": "明确 3 个后续重点：① 缺少 x86_64 环境尚未重导出 1-core .rkllm（B1 BLOCKED）；② 10 条 0.5B LLM 抽样无增量且有幻觉（已默认关闭），后续可试原生 VLM；③ 规则引擎需加跨 ID 空间去抖降低入侵误报，长测延迟 vector 可改环形缓冲。"
      }
    ]
  }
};
  global.EV_STAR_STORIES = [
  {
    "id": "star1",
    "title": "H1 Cacheable GEM 脏缓存行（2×2 正交实验）",
    "topicId": "t2",
    "situation": "M3 Part A 接入 3 核 NpuPool 后，部分帧偶发检测异常或结果不一致。",
    "symptom": "单轮离线多核偶发跳变，难以直接复现，疑似竞争或共享缓冲踩踏。",
    "hypotheses": "① 多核共享权重损坏；② RGA 并发写同一输入缓冲；③ Cacheable GEM 未做 Cache flush 导致 NPU 读到脏行。",
    "evidence": "固定输入帧，设计 2×2 正交矩阵（Cacheable vs uncached-dma32 × 单核 vs 三核），并隔离每核独立输入缓冲。",
    "rootCause": "RK3588 NPU 非 IO-coherent，Cacheable 缓冲上 CPU/DMA 缓存行未同步导致 NPU 读到旧数据。",
    "fix": "输入缓冲切换至 system-uncached-dma32 并通过 rknn_create_mem_from_fd 绑定独立输入；析构严格逆序。",
    "result": "50/50 轮零故障，3 核吞吐稳定在 119.080–120.436 FPS（首轮 119.087，峰值 120.245）。",
    "lesson": "并发疑难先做正交隔离实验缩圈；无 CPU 像素读的 DMA 共享路径优先 uncached。",
    "followUps": [
      "如果输入缓冲必须给 CPU 读（例如同时做 OCR），你怎么改？",
      "uncached-dma32 中的 dma32 限制解决什么问题？",
      "为什么不用 rknn_inputs_set()？"
    ]
  },
  {
    "id": "star2",
    "title": "NC1HWC2 零拷贝反而变慢 → NEON 连续块",
    "topicId": "t4",
    "situation": "M7 移除 rknn_outputs_get() 改为直读 NPU 原生 NC1HWC2 INT8 输出张量。",
    "symptom": "output_ms 降至 0.249 ms，但 post_p50 反从 ~4 ms 飙升至 16.717 ms（总体更慢）。",
    "hypotheses": "① rknn_mem_sync 开销过大；② 量化预筛失效；③ NC1HWC2 跨步读引发 Cache Miss。",
    "evidence": "单独计时 sync 仅 0.416 ms；打印预筛通过率发现 score_sum INT8 底噪放行 8036/8400（95.7%）锚点。",
    "rootCause": "预筛近乎失效 + 标量代码按 (c, h, w) 跨步读破坏 NC1HWC2 的 c2=16 连续通道局部性。",
    "fix": "用 ARMv8.2 NEON vld1q_s8 + vmaxvq_s8 一次抓满 16 个连续通道做整数域最大值预筛。",
    "result": "post_p50 压至 1.415 ms，1-Core 达 45.467 FPS，3-Core 达 152.482 FPS（CPU −33.0 pp）。",
    "lesson": "零拷贝去掉的是搬运，不自动带来局部性；必须按硬件真实排布重写访问内核。",
    "followUps": [
      "为什么不用 NPU 直接算 ReduceMax？",
      "NC1HWC2 里 c2 对 FP16 和 INT8 一样吗？",
      "如果换成 GPU 后处理收益如何？"
    ]
  },
  {
    "id": "star3",
    "title": "ReduceMax 触发 NPU→CPU 回退 → 6-out 图手术",
    "topicId": "t4",
    "situation": "M8 试图在 ONNX 计算图里把 score_sum 替换为 ReduceMax(axis=1) 根治底噪误放行。",
    "symptom": "精度正常，但 3 核吞吐从 153.014 FPS 暴跌至 96.310 FPS（慢 37%）。",
    "hypotheses": "① 新图参数量变大；② RKNN 工具链不支持该轴 ReduceMax 导致切出 CPU 回退。",
    "evidence": "查看算子部署报告与 PERF_DETAIL，确认尾部 ReduceMax 被切回 CPU 执行并产生额外搬运。",
    "rootCause": "引入的算子破坏纯 NPU 执行流水，增加 NPU↔CPU 同步边界。",
    "fix": "直接裁剪 3 个预筛分支做 6-out 纯 NPU 模型，CPU 端用 5×vld1q_s8 在整数域快速归约 80 类最大值。",
    "result": "3 核推至 158.227 FPS（CPU 60.300%）；M11 COCO 500 复测 mAP=37.345%（Δ=0.0000 pp）。",
    "lesson": "算子替换必须看 NPU 编译器是否真正下沉，有时删分支留给 NEON 反而更快。",
    "followUps": [
      "为什么不把整个 NMS 也塞进 ONNX？",
      "M11 中 6-out 较 M6 差 0.153 pp 怎么解释？",
      "post_p50 降 43% 全靠图手术吗？"
    ]
  },
  {
    "id": "star4",
    "title": "TSan 发现 FlightRecorder 回绕竞态 → CAS + seqlock",
    "topicId": "t6",
    "situation": "M10 编写跨进程 POSIX Shm 无锁环形记录仪供 RT 线程与多模态子进程共用。",
    "symptom": "功能测试正常，但 TSan 4×50k 回绕并发压力测试稳定报 payload data race。",
    "hypotheses": "① write_idx 分配冲突；② 槽位回绕时两个写者同时写入非原子 payload 区域。",
    "evidence": "TSan 栈精准指向 slot payload 的 memcpy 与并发读者的读取发生无同步交错。",
    "rootCause": "单靠 fetch_add(write_idx) 不阻止慢写者被快写者套圈覆盖。",
    "fix": "alignas(64) 隔离伪共享 + CAS 原子抢占奇数写态（冲突即 drop）+ 6×std::atomic<uint64_t> 分字写 payload + release 发布偶数态。",
    "result": "TSan 并发压力测试 0 data race；最终全项目 TSan 11/11、Release/ASan 19/19 通过。",
    "lesson": "无锁结构靠眼睛审不够，必须上 TSan 压力回绕才能逼出极端时序 bug。",
    "followUps": [
      "为什么选择 drop 而不是自旋等槽位释放？",
      "words 数组用 memory_order_relaxed 安全吗？",
      "TSan 下 libmali 怎么处理的？"
    ]
  },
  {
    "id": "star5",
    "title": "12 小时跨夜长测：三方互证零泄漏",
    "topicId": "t6",
    "situation": "M5 收官需要证明双板 4 路 60 FPS 网关在无人值守下长时间稳定不泄漏。",
    "symptom": "短期 5 分钟运行看不出慢泄漏，且 SSH 断开容易杀掉前台监控进程。",
    "hypotheses": "可能存在线程栈/堆慢泄漏、FD 累积、热降频或 MQTT 积压 OOM。",
    "evidence": "setsid 脱离 SSH 持续采集 43,200 s（12 h）的 RSS、FD、温度、FPS 与 MQTT 计数。",
    "rootCause": "无泄漏；首小时为页表与缓冲池预热爬坡（+1.6 MB）。",
    "fix": "固定 4 路 Config C（1 真 + 3 模拟）连续压测并做退出零残留核验。",
    "result": "累计 2,592,094 帧（60.0003 FPS），第 5–12h RSS 恒定 126,948 KiB、FD 恒 179、SoC 38.8°C、89,955 条 MQTT 100% 校验。",
    "lesson": "“没泄漏”要用平台期 RSS + 恒定 FD + 业务计数三重证据说话，不能只看“没崩”。",
    "followUps": [
      "12h 长测是 4 路真摄像头吗？",
      "DMA-BUF 内存为什么不完整体现在 VmRSS 里？",
      "M12 30m 长测为什么 RSS 涨了 11.6 MiB？"
    ]
  },
  {
    "id": "star6",
    "title": "M11 自我审计：主动推翻自己的 3 个结论",
    "topicId": "t8",
    "situation": "M7–M10 完成后开展全面技术审计，检查小样本、单次测试和基线口径漏洞。",
    "symptom": "发现 IPC 跨基线对比、QoS 单次 60 s 波动、文件大小虚高带宽估算与 Perfetto 截断四处隐患。",
    "hypotheses": "初版部分亮眼数字可能含有噪声或混淆变量。",
    "evidence": "执行 5× 交错重复 + Holm 校正、补齐 shm_memcpy 双口径、100 Hz dmc/load 交叉测 4×A76 与 LLM、全量解析 94,402 行 ftrace。",
    "rootCause": "单次试验相位差、错误基线（tmpfs_jpeg）与未核实工具链截断（Perfetto 40k/94k）。",
    "fix": "建立口径红线集中留档旧值，全站统一更新为 M11 核验结论，并在代码侧修复 OpenCL 裸 fd 键 bug。",
    "result": "确证有效结论：核分区 policy_b（89.5%→29.5%）、COCO 500 Δ=0、4×A76 24.99 vs LLM 15.84 GB/s（瓶颈在 NPU 侧通路）。",
    "lesson": "工程师的可信度在于敢用更严谨实验推翻自己，而不是包装漂亮数字。",
    "followUps": [
      "为什么 Holm 校正后不干脆删掉 token 限流代码？",
      "怎么证明你不是靠猜知道 0.047 GB/tok 是残差？",
      "如果重新做 M10 你第一步会改什么实验设计？"
    ]
  }
];
  global.EV_CHAINS_V2 = [
  {
    "id": "c1",
    "topicId": "t1",
    "title": "T1 · 视频采集与 V4L2/DMA-BUF",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "为什么放弃 OpenCV VideoCapture，改用手写 V4L2 + EXPBUF？",
        "keywords": "BGR转换、CPU拷贝、dma_fd",
        "ans": "OpenCV 默认在 CPU 转 BGR 且多次拷贝；手写 V4L2 MPLANE 直接导出 NV12 DMA-BUF fd 供 RGA/MPP 零拷贝使用。"
      },
      {
        "stage": "2. 为什么",
        "ask": "rkisp 是 MPLANE 节点，为什么实际只导出了 1 个 plane？",
        "keywords": "num_planes=1、NV12 vs NM12",
        "ans": "实测协商 V4L2_PIX_FMT_NV12 时驱动返回 num_planes=1（Y 与交错 UV 连续同一物理页），每帧只需 1 个 dma_fd。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "HeldFrame 如何用 Aliasing shared_ptr 和 weak_ptr 保证停机不悬空？",
        "keywords": "成员逆序析构、pool在前、weak_ptr.lock()",
        "ans": "HeldFrame 先声明 pool 后声明 frame，析构时 frame 先回调归还 QBUF（weak_ptr.lock 检查 pool 存活且 streaming=true），最后释放 pool。"
      },
      {
        "stage": "4. 数据",
        "ask": "REQBUFS(4) 时为什么 BoundedQueue 容量设为 2？",
        "keywords": "buffer_count-2、内核至少1块",
        "ans": "4 块中至少 1 块留内核供 ISP DMA 写、至多 1 块在下游消费，排队上限只能是 2 块，否则内核池被拿空断流。"
      },
      {
        "stage": "5. 边界",
        "ask": "遇到 data_offset != 0 时为什么不暴露 dma_fd？",
        "keywords": "偏移起点、花屏",
        "ans": "dma_fd 代表整块缓冲起点，非零 offset 会导致下游 RGA/MPP 读偏花屏，故降级仅暴露 virt_addr 并告警。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果换成 4K@30fps 或多摄并发，采集层要怎么调整？",
        "keywords": "DMA 池翻倍、IOMMU/CMA、丢旧帧",
        "ans": "4K 单帧约 12.4 MiB，需重新核算 CMA/dmabuf 配额、确保下游硬编硬解直吃 fd，并严格保持 DropOldest 防积压。"
      }
    ]
  },
  {
    "id": "c2",
    "topicId": "t2",
    "title": "T2 · 零拷贝全链路与 Cache 一致性",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "本项目里的“零拷贝”到底省掉了哪些环节的拷贝？",
        "keywords": "V4L2→RGA→NPU→MPP、GPU",
        "ans": "省掉了采集→预处理、解码→RGA/OSD、NPU 输入输出（rknn_mem_sync）、分割 proto→GPU（cl_arm_import_memory_dma_buf）及跨进程传帧（SCM_RIGHTS）的像素搬运。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么 RK3588 上 DMA 共享缓冲有时必须显式 sync 或用 uncached？",
        "keywords": "非 IO-coherent、脏缓存行",
        "ans": "CPU L1/L2 Cache 与 RGA/NPU/VPU DMA 之间不自动 snooping，漏 sync 会读到脏数据（如 M3 H1 偶发故障）。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "M11 修复 OpenCL DMA-BUF 缓存串用 bug 的关键改动是什么？",
        "keywords": "fstat、(st_dev, st_ino)、LRU(64)、release_dmabuf",
        "ans": "Linux 会立即复用最小空闲 fd 号；将缓存 key 从裸 fd 改为 fstat 获得的 (st_dev, st_ino) 并加 LRU 上限与显式失效接口。"
      },
      {
        "stage": "4. 数据",
        "ask": "MPP 输出缓冲是 uncached，实测 CPU 读和 RGA3 裁剪各自表现如何？",
        "keywords": "1.355 GB/s、smaps io、bufinfo、23/24",
        "ans": "三级证据证实为 system-uncached，CPU 顺序读仅 1.355 GB/s；M12 改用 RGA3 硬件直裁 ROI（验收 23/24，长测 474/494=95.95%，均值 1.87–2.16 ms）。"
      },
      {
        "stage": "5. 边界",
        "ask": "OpenCL 冷导入一次要多久？什么场景不该用 OpenCL DMA-BUF？",
        "keywords": "0.2383 ms、N≤5选NEON ROI",
        "ans": "冷 clImportMemoryARM p50/p99 为 0.2383/0.3077 ms；当有 ROI 且目标数 N≤5 时，Neon ROI 更快（0.086–0.609 ms），仅 N≥6 或无 ROI 走 OpenCL DMA-BUF。"
      },
      {
        "stage": "6. 反事实",
        "ask": "[原理/推断] 如果换成支持硬件 IO-coherent 的新 SoC 或 Jetson 统一内存，策略怎么变？",
        "keywords": "省去显式sync、关注zero-copy API",
        "ans": "[原理/推断，未在 Jetson 实测] 基于公开架构特性类比：硬件一致性平台可减少显式 invalidate/flush sync，但仍需避免 uncached 映射下 CPU 整帧顺序读，并核对统一内存零拷贝 API 的生命周期语义。"
      }
    ]
  },
  {
    "id": "c3",
    "topicId": "t3",
    "title": "T3 · NPU 多核调度与保序",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "NpuPool 是怎么利用 RK3588S 的 3 个 NPU 核的？",
        "keywords": "dup_context、独立输入、抢单",
        "ans": "主 context 持有权重，3 个 worker 通过 rknn_dup_context 共享权重并各自绑定 Core0/1/2，从共享队列抢单并发推理。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么不给单帧直接开 CORE_0_1_2？",
        "keywords": "同步损耗、吞吐优先",
        "ans": "[推断] 单帧跨 3 核可能引入核间同步与拆分开销（本项目未做 CORE_0_1_2 对比实测，需固定频率跑 ev_eval 验证）；多路实时流优先选择 3 核各自独立跑帧的多实例流水线。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "并发完成后 frame_id 乱序了，ReorderBuffer 怎么处理？",
        "keywords": "std::map、next_、window_、skipped_",
        "ans": "按 frame_id 存入 std::map，仅当队首等于 next_ 顺序吐出；若缺口持续且 newest-next_ ≥ window_ 则主动跳过防死等。"
      },
      {
        "stage": "4. 数据 [推断]",
        "ask": "为什么 M3 实测 3 核加速比是 3.917×（超过 3）？",
        "keywords": "119.087 FPS、双假设推断、锁频验证",
        "ans": "[事实] 单核 30.404 → 三核首轮 119.087 FPS（3.917×；三轮 119.080–120.436；167/167/166 帧，NPU ~52–54%，JPG 逐字节一致）。[推断 · 未锁频验证] 假设 A：三核异步池把 RGA/CPU 与 NPU 重叠执行，单核基线串行；假设 B：负载升高触发 DVFS 升频。验证方法：锁定 NPU/DDR/CPU 频率重测、单核基线改流水线对照、ev_probe 记录频点曲线。面试话术：“3.917× 是实测，超过 3 我有两个假设尚未锁频区分……”"
      },
      {
        "stage": "5. 边界",
        "ask": "M12 共部署网关里为什么只给检测池开 2 个 worker？",
        "keywords": "Core0/1 vs Core2、核隔离",
        "ans": "保留 Core2 给多模态子进程跑 CLIP 和可选 LLM，减少与实时感知流的核内队列碰撞。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果业务变成单路机器人避障、只求最低单帧延迟不求总吞吐，怎么改？",
        "keywords": "CORE_0_1_2、去重排",
        "ans": "[推断] 单路低延迟场景可尝试 CORE_0_1_2 并缩小 Reorder 窗口以压低单帧延迟（本项目未实测对比 CORE_0 vs CORE_0_1_2，需锁频验证实际收益与抖动）。"
      }
    ]
  },
  {
    "id": "c4",
    "topicId": "t4",
    "title": "T4 · 模型部署：量化、图手术与张量排布",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "RKNN 的 NC1HWC2 是什么内存排布？",
        "keywords": "c2=16、通道块连续",
        "ans": "把通道维 C 按硬件宽度 c2=16（INT8）切块，使同一空间像素的 16 个连续通道物理相邻。"
      },
      {
        "stage": "2. 为什么",
        "ask": "M7 零拷贝后为什么 INT8 反而比拷贝更慢？",
        "keywords": "8036/8400、底噪、跨步读",
        "ans": "score_sum 量化底噪让 8036/8400（95.7%）锚点穿透预筛，标量跨步访问 NC1HWC2 导致 post_p50 飙到 16.717 ms。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "为什么舍弃 ReduceMax 改用 6-out 图手术？",
        "keywords": "CPU 回退、96.310 vs 158.227",
        "ans": "ReduceMax(axis=1) 触发 NPU→CPU 回退跌至 96.310 FPS；直接裁掉 3 个预筛分支做 6-out 纯 NPU + 5×vld1q_s8 NEON 归约。"
      },
      {
        "stage": "4. 数据",
        "ask": "6-out 精度到底怎么证明的？与 M6 差 0.153 pp 怎么回事？",
        "keywords": "COCO 500、Δ=0、1.5.0→2.3.2",
        "ans": "COCO 500 上 mAP@0.5:0.95 均为 37.345%（150k 框 max_score_diff=0）；与 M6 37.498% 差 −0.1532 pp 来自 toolkit 1.5.0→2.3.2。"
      },
      {
        "stage": "5. 边界",
        "ask": "为什么 CLIP 散点混合量化和 15 query 结论都不能盲信？",
        "keywords": "重量化边界、Bootstrap CI",
        "ans": "散点 hybrid 切出频繁 INT8↔FP16 边界反跌至 32.5%；扩至 COCO 1k 后 hyb_norm (37.0%) 与 i8 (36.3%) 的 95% CI 重叠。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果换成对量化极其敏感的新检测/分割模型且 mAP 掉 >2 pp，怎么排查？",
        "keywords": "accuracy_analysis、Per-Channel、整组回退",
        "ans": "先查校准集分布与 Per-Channel 设置，再用逐层余弦分析定位敏感头，优先整组（如全部 LayerNorm/检测头）回退 FP16 而非散点回退。"
      }
    ]
  },
  {
    "id": "c5",
    "topicId": "t5",
    "title": "T5 · CPU 侧优化：NEON、perf 与调度",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "为什么端侧 NPU 项目还要花大力气优化 CPU 侧？",
        "keywords": "Amdahl、木桶效应",
        "ans": "NPU 推理压到 18 ms 后，预处理、后处理、NAL 解析和向量检索稍慢就会反客为主拖垮 FPS。"
      },
      {
        "stage": "2. 为什么",
        "ask": "M5 怎么定位到优化项，而不是盲猜调参？",
        "keywords": "perf record/report、35.37%",
        "ans": "PMU perf 抓到 h264_nal_types 占 35.37%；配合 Config A/B/C/D 矩阵验证绑核和 FIFO 收益。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "vdotq_s32 四路展开和常驻线程池是怎么打满带宽的？",
        "keywords": "MLP、零堆分配、绑 A76",
        "ans": "4 路累加器隐藏指令依赖；VectorSearchPool 预分配缓冲、把 200k 向量分给 4 个绑定 A76 的线程并发扫库。"
      },
      {
        "stage": "4. 数据",
        "ask": "4×A76 扫 20 万条 512 维 INT8 向量有多快？DMC 实测多少？",
        "keywords": "4.327 ms、24.31/24.99 GB/s",
        "ans": "100 Hz dmc/load 实测 i8dot 24.31 GB/s (82.2%)、fp32 24.99 GB/s (84.5%)，与 eff_bw 偏差 <2%。"
      },
      {
        "stage": "5. 边界",
        "ask": "非 root 用户跑 SCHED_FIFO 失败怎么办？",
        "keywords": "优雅降级、CAP_SYS_NICE",
        "ans": "捕获 pthread_setschedparam 错误后打 WARN 并回退普通 CFS，不让进程启动失败。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果向量库从 20 万涨到 1,000 万条，还能靠暴力扫库吗？",
        "keywords": "4.3×50≈215 ms、HNSW/IVF",
        "ans": "暴力扫 1,000 万条约需 215 ms 且占 ~4.9 GB 内存，超过端侧预算，需切换 IVF-PQ 或 HNSW 等近似索引。"
      }
    ]
  },
  {
    "id": "c6",
    "topicId": "t6",
    "title": "T6 · 并发、IPC 与稳定性",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "跨进程传帧的 AF_UNIX SCM_RIGHTS 和普通 socket 传字节有什么区别？",
        "keywords": "struct file、引用计数、0 B拷贝",
        "ans": "内核只把打开文件描述符引用复制到接收进程，两进程指向同一 DMA 物理页，pixel copied_bytes=0。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么 M12 多模态子进程必须先裁 ROI 并立即发 ACK，再跑推理？",
        "keywords": "防钉死解码池、FrameLeasePool(16)",
        "ans": "若等 CLIP/LLM 结束再还租约，突发 3–4 个事件就会耗尽母进程 DMA-BUF 缓冲池导致丢帧。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "FlightRecorder 怎么修复 TSan 4×50k 回绕竞态？",
        "keywords": "CAS、奇数写态、6×atomic、alignas(64)",
        "ans": "alignas(64) 避开伪共享，CAS 抢占奇数写态（冲突 drop），6 个 atomic<uint64_t> 分字写 payload，release 发布偶数态。"
      },
      {
        "stage": "4. 数据",
        "ask": "12h 与 30m 两次长测各自给出了什么稳定性证据？",
        "keywords": "RSS 126,948、child_fds Δ=0、SOAK_SIGINT_EXIT=0",
        "ans": "M5 12h 259 万帧 RSS 第 5–12h 恒 126,948 KiB、FD 恒 179；M12 30m 108,807 帧 494 事件零丢、child_fds 恒 24、退出 FD 归回 3→7 单例。"
      },
      {
        "stage": "5. 边界",
        "ask": "M12 30m 长测 parent_rss 涨了 11.61 MiB 怎么解释？",
        "keywords": "11×8B×108807≈9.13 MiB",
        "ans": "主体来自 gateway_runner.cpp 保留的 11 个无界 std::vector<double> 延迟采样数组，并非业务内存泄漏，线上改环形缓冲即可封顶。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果要把网关扩成 7×24 小时无人值守，你会加哪些保障？",
        "keywords": "环形直方图、systemd watchdog、心跳重拉",
        "ans": "延迟采样改为固定直方图封顶内存；增加硬件/systemd Watchdog、异常自重启与定期健康指标上报。"
      }
    ]
  },
  {
    "id": "c7",
    "topicId": "t7",
    "title": "T7 · 流媒体与网络（MPP / RTSP / MQTT）",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "双板之间的视频流与告警通道各自选了什么协议？",
        "keywords": "RTSP/TCP、MediaMTX、MQTT 3.1.1",
        "ans": "视频流走 H.264 + RTSP over TCP（经 MediaMTX 中转）；事件告警走零依赖手写 POSIX MQTT 3.1.1 JSON。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么局域网要走 TCP 交错模式而不是默认 UDP？",
        "keywords": "P 帧参考链、零花屏",
        "ans": "千兆直连 RTT <1 ms，TCP 重传代价极低，可杜绝 UDP 突发丢包导致 H.264 GOP 花屏撕裂。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "为什么 MPP 解码输出不能直接画框？析构前为什么要 reset()？",
        "keywords": "DPB 参考帧、RGA copy_nv12、MPP 1.5.0",
        "ans": "输出缓冲仍被 VPU 当参考帧用，需 RGA3 拷贝到独立 OSD 表面；MPP 1.5.0 销毁前必须 api->reset() 排空 DPB 防崩溃。"
      },
      {
        "stage": "4. 数据",
        "ask": "1N MPP 硬编相比 libx264 省了多少 CPU？码率多少？",
        "keywords": "14.804% vs 144.219%、4.804 Mbps",
        "ans": "1080P@15fps 目标 5 Mbps CBR 下，硬编实测 4.804 Mbps、CPU 降 89.7%，900 帧零丢。"
      },
      {
        "stage": "5. 边界",
        "ask": "M12 开启 MPP_DEC_SET_IMMEDIATE_OUT=1 为何没大幅砍掉 decode 延迟？",
        "keywords": "-bf 0、16.67 ms 单帧周期",
        "ans": "测试视频无 B 帧（-bf 0），decode_p50=16.688 ms 已触及 60 FPS 单帧物理周期下限，只小降 pipe_e2e 0.37/0.70 ms。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果跨公网（高丢包/抖动）推流，你会改用什么传输方案？",
        "keywords": "WebRTC/SRT、自适应码率",
        "ans": "公网 TCP 队头阻塞会放大延迟，应切 SRT/WebRTC（NACK/FEC + 拥塞控制自适应码率）并在端侧保留断线本地缓存。"
      }
    ]
  },
  {
    "id": "c8",
    "topicId": "t8",
    "title": "T8 · 异构共部署与性能方法论",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "M11 科学复测的核心方法论升级是什么？",
        "keywords": "5×重复、Holm、Bootstrap、100Hz DMC、全量 ftrace",
        "ans": "拒绝单次实验与小样本噪声，引入交错重复 + 多重比较校正 + 硬件计数器交叉对照 + 全量日志解析。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么不能用 infer_e2e 代替 pipe_e2e 作为网关主指标？",
        "keywords": "全链路壁钟、隐藏编解码",
        "ans": "infer_e2e 剔除了解码/OSD/编码发送，易虚低延迟；主指标必须用 pipe_e2e（41.474 ms），infer_e2e 只作分段与 EWMA 反馈。"
      },
      {
        "stage": "3. 怎么做",
        "ask": "怎么证明 LLM decode 瓶颈在 NPU 侧访存通路而不是 DRAM？",
        "keywords": "同频对照、4×A76 vs LLM",
        "ans": "同一 DMC=1848 MHz 锁频 + 100 Hz dmc/load：4×A76 扫库 24.31–25.11 GB/s (82–85%)，LLM decode 仅 15.84 GB/s (53.6%)。"
      },
      {
        "stage": "4. 数据",
        "ask": "全量 94,402 行 ftrace 和 M12 10 条 LLM 抽样各得出了什么关键事实？",
        "keywords": "超额等待 9.26/14.01、RUNNABLE 0.32、LLM 40.4×",
        "ans": "25/25 miss25 帧超额 NPU 等待 p50/p90=9.261/14.009 ms（非 CPU 抢占）；0.5B LLM 6/10 复述、2/10 幻觉无增量，关闭后快 40.4× (98.75 ms)。"
      },
      {
        "stage": "5. 边界",
        "ask": "当前共部署方案里哪些客观边界尚未解决？",
        "keywords": "B1 BLOCKED、A6 SKIPPED、524 库 Top-5 50%",
        "ans": "缺 x86_64 环境导 1-core .rkllm（Core0/1 仍会碰撞）；无功率计未测功耗；524 项 COCO 干扰库 Top-5 为 50.00%。"
      },
      {
        "stage": "6. 反事实",
        "ask": "若拿到 x86_64 Linux 导出了 1-core LLM，你会如何重新验证 QoS？",
        "keywords": "独占 Core2、分 prefill/decode、5×重复",
        "ans": "LLM 绑独占 Core2、RT 绑 Core0/1，以 n=5 交错重复对比 policy_b vs policy_d_adaptive，并分 prefill/decode 统计 miss25% 与 DMC 负载。"
      }
    ]
  },
  {
    "id": "c9",
    "topicId": "t9",
    "title": "T9 · 产品化网关：事件驱动、跟踪与告警",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "M12 如何把检测模型演进为常驻多模态事件网关？",
        "keywords": "YAML、ByteTrack、EventEngine、fork、SCM_RIGHTS",
        "ans": "单命令 edge_vision --config configs/m12_gateway.yaml 串联 MPP→NpuPool→ByteTrack→EventEngine→OSD/RTSP，同时 fork 独立多模态子进程通过 AF_UNIX SCM_RIGHTS 处理告警事件、CLIP 检索和 JSONL 落盘。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么不把 CLIP/LLM 放进主进程线程池，而要 fork 独立子进程？",
        "keywords": "OOM隔离、故障域、调度隔离",
        "ans": "多模态模型占用数百 MB 内存且耗时达百毫秒至数秒；fork 物理隔离崩溃/OOM 故障域，主进程固定在 A76 实时核保证 60 FPS 不被连带拖死。"
      },
      {
        "stage": "3. 怎么实现",
        "ask": "FrameLeasePool 怎么防止慢速多模态推理锁死主路 MPP 解码池？",
        "keywords": "cap=16、RGA ROI、立即ACK、锁外reset",
        "ans": "主进程从定容 16 的 FrameLeasePool 借出 lease 保活帧，子进程收 fd 后只用 RGA3 裁出 224×224 ROI，立即 dma_fd.reset() 并回发 LeaseReleaseAck，主进程在 ack_loop 解锁后释放 shared_ptr，之后子进程才慢慢跑 CLIP/LLM。"
      },
      {
        "stage": "4. 数据",
        "ask": "M12 验收中有哪些关键指标？哪些是短板？",
        "keywords": "pipe_e2e 41.47ms、98.75ms、95.95%、4 FP",
        "ans": "COCO 合成视频回放：主指标 pipe_e2e 41.474/45.984 ms，rt_fps=60.023；关闭 LLM 后事件处理 98.75 ms（快 40.4×）；RGA3 ROI 命中 95.95%（474/494）；短板是 524 项干扰检索 Top-1 仅 8.33%、Top-5 50.0%，且 intrusion 出现 4 个误报。"
      },
      {
        "stage": "5. 坑与排障",
        "ask": "为什么 loitering 误报为 0，而 intrusion 有 4 个误报？",
        "keywords": "dwell_s、ID切换、track_id去抖",
        "ans": "loitering 要求连续停留 ≥2.5 s 天然滤除瞬时闪烁；EventEngine 的去抖状态仅按 (track_id, rule_idx) 记录，目标靠近边界抖动或短时 ID 切换就会重新触发 intrusion。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果要求告警“网络闪断绝不丢一条”，当前 MQTT 实现怎么改？",
        "keywords": "QoS 1/2、持久化重发、PUBACK",
        "ans": "当前 POSIX MqttClient 为 QoS 0 + clean session + DropOldest(256)。若要求零丢失，需升级 QoS 1（含 Packet ID、PUBACK 等待重传、clean_session=0）并配本地 SQLite/WAL 持久队列做断网补传。"
      }
    ]
  },
  {
    "id": "c10",
    "topicId": "t10",
    "title": "T10 · 工程化：构建、测试与质量门禁",
    "steps": [
      {
        "stage": "1. 是什么",
        "ask": "EdgeVision-RK 的 CMake 目标与测试体系怎么分层？",
        "keywords": "19库、31目标、19测试、ci.yml",
        "ans": "19 个库（18 静态 + ev_build_options）把纯逻辑核心与硬件 SDK 私有层（PRIVATE）解耦，31 个可执行目标含 19 个单测文件，使 x86_64 CI（.github/workflows/ci.yml）能脱离板端跑核心测试。"
      },
      {
        "stage": "2. 为什么",
        "ask": "为什么不直接把新版 librknnrt v2.3.2 覆盖到系统 /lib/？",
        "keywords": "RPATH、SHA-256、可回溯",
        "ans": "覆盖系统库会破坏 M0–M6 的 v1.5.0 复现基线并可能影响其他系统工具；用 EV_RKNN_ROOT/EV_RKLLM_ROOT 写入 BUILD_RPATH/INSTALL_RPATH，并测前测后校验 /lib/librknnrt.so 的 SHA-256。"
      },
      {
        "stage": "3. 怎么实现",
        "ask": "Release、ASan/LSan、TSan 三态门禁怎么防呆与运行？",
        "keywords": "互斥FATAL_ERROR、tsan_mali.supp、detect_leaks",
        "ans": "CMakeLists.txt L25 显式禁止 ASan 与 TSan 同目录同开；Release 加 -Wall -Wextra -Werror；ASan 配 detect_leaks=1:halt_on_error=1；TSan 配 halt_on_error=1:suppressions=tsan_mali.supp 屏蔽闭源 libmali.so.1 退出线程泄漏。"
      },
      {
        "stage": "4. 数据",
        "ask": "为什么 Release/ASan 是 19/19，而 TSan 是 11/11？",
        "keywords": "11/11、闭源未插桩、并发子集",
        "ans": "闭源 Mali GPU/RKNN/MPP 库未做 TSan 插桩，不能对全部硬件路径直接套 TSan；TSan 覆盖 11 个并发/核心子集目标（如 queue/reorder/npu_pool/probe_ring/dmabuf_ipc/gateway 等），最终 11/11 零 data race。"
      },
      {
        "stage": "5. 坑与排障",
        "ask": "长测与测试工具链踩过哪些假通过坑？",
        "keywords": "ctest -N、setsid、devfreq恢复",
        "ans": "① CMake 3.18.4 从源码目录误跑 ctest --test-dir 会报 No tests found 却 exit 0，必须先 ctest -N 核对数量；② 压测锁频后必须测前保存、测后逐字节恢复 devfreq；③ 脱离 SSH 须用 setsid + SIGINT 退出码 0 校验。"
      },
      {
        "stage": "6. 反事实",
        "ask": "如果团队扩展到 10 个人、天天提 PR，你的门禁怎么演进？",
        "keywords": "HIL自托管runner、覆盖率、基准回归",
        "ans": "保留 x86_64 PR 快速门禁（Release/ASan/TSan），新增带物理板单写者锁的夜间 HIL（Hardware-in-the-Loop）自托管 Runner 自动跑 19/19 + 短回放 smoke + 结构化 JSON 延迟回归告警。"
      }
    ]
  }
];
  global.EV_TOUGH_QUESTIONS = [
  {
    "id": "tq1",
    "q": "这个项目是你一个人做的吗？用了 AI 吗？哪部分是你写的？",
    "intent": "考察诚信、项目主导权和真实理解深度。",
    "strategy": "绝对坦诚不夸大AI参与度，立刻把考核锚点拉到“架构理解、实验批判性与现场画图/走读源码能力”上。",
    "answer": "坦诚说：这个项目的需求拆解、架构与内存/生命周期契约定义、实验设计与统计口径、以及最终验收审查由我负责；大部分 C++ 代码实现和板端跑测执行是由 AI 编码代理（Codex）完成的。我逐模块审阅了代码，也主导了 M11 用 5× 重复 + Holm 校正 + 100 Hz DMC 推翻初版 3 个过度结论的审查过程。你可以随便挑一个模块，我可以在白板上画出内存流转、线程边界和失败模式，或者直接对着源码走读关键路径。【待用户填写：你亲手调试过最深的 1–2 个瞬间、你亲自改过的代码片段、以及你在项目中做过的关键取舍】",
    "link": "#/ref/source"
  },
  {
    "id": "tq2",
    "q": "12 小时长测是 4 路真实摄像头吗？",
    "intent": "核实工程数据真实性，排查简历注水。",
    "strategy": "主动澄清拓扑（1 路真机 + 3 路实景回放模拟流），并说明压测对后端解码、NPU 和 MQTT 链路等价。",
    "answer": "不是 4 路真摄像头。硬件只有 1 颗 IMX415（/cam），另外 3 路（/sim1..3）是从 /cam 实录的 1080P@15fps 实景 H.264 码流用 FFmpeg 循环推入。它对后端 4 号机的 MPP 硬解、3 核 NPU、跟踪、OSD 和 MQTT 压力是真实的（累计 2,592,094 帧、89,955 条告警），只是没有验证 4 颗物理 sensor 同时供电散热。",
    "link": "#/m/m5"
  },
  {
    "id": "tq3",
    "q": "你报的 158.2 FPS 是离线 benchmark 还是真实视频流？",
    "intent": "考察是否偷换“纯推理吞吐”与“端到端实流吞吐”口径。",
    "strategy": "立刻把三组口径拆开讲清（离线纯推理 vs 回放实流 vs 多模态完整网关）。",
    "answer": "158.227 FPS 是离线纯 NPU 推理 + NEON 后处理吞吐（3 核 6-out 模型）；真实 1080P H.264 解码+RGA+NPU 回放是 135.354 FPS（M7）；包含跟踪、规则引擎、OSD、MPP 编码和 RTSP 推流的 M12 完整网关是 60.023 FPS（pipe_e2e p50=41.474 ms）。不同指标我会严格标注测试口径。",
    "link": "#/ref/metrics"
  },
  {
    "id": "tq4",
    "q": "LLM 共部署后视频还有约 29.5% 超时，没彻底解决还算成果吗？",
    "intent": "考察对硬件物理边界的认知与诚实表达。",
    "strategy": "强调“从 89.5% 降到 29.5% 是统计显著收益（p_holm=3.5e-5）”，并清楚给出残余 29.5% 的硬件根因和下一步方案。",
    "answer": "算阶段性工程成果。它把超时率从无隔离时的 89.52% 压到了 29.49%（p_holm=3.5e-5），同时证伪了无效的 token 限流。更重要的是我们用全量 ftrace 和 RKLLMExtendParam 源码查清了残余 29.5% 的物理根因：RKNPU 驱动不可抢占 + 现有 1.5B 模型编译固化 3 核（与 RT 碰撞 Core0/1）。由于当前无 x86_64 环境重导出 1-core .rkllm（B1 标 BLOCKED），我没有强行粉饰，而是备好了导出脚本和验证钩子。",
    "link": "#/m/m11"
  },
  {
    "id": "tq5",
    "q": "你说零拷贝快 324 倍，为什么 CPU 全 Y 读只快 1.3 倍？",
    "intent": "测试你是否真正理解零拷贝与 uncached 内存特性。",
    "strategy": "用实测带宽（1.355 GB/s）和硬件消费者 vs CPU 消费端的差异一语道破。",
    "answer": "324×（0.010 ms vs shm_memcpy 3.119 ms）是“所有权传递”口径——下游是 RGA/NPU 硬件直接吃 dma_fd，CPU 几乎不碰像素；而如果下游是 CPU 要顺序读完整 1080P Y 平面，因为 MPP 输出是 system-uncached，CPU 顺序读本身就受限于 ~1.355 GB/s（~3.0 ms），所以相对 shm_memcpy (4.122 ms) 只快 1.27×–1.34×。这也是 M12 改用 RGA3 做 ROI 裁剪的直接原因。",
    "link": "#/topic/t2"
  },
  {
    "id": "tq6",
    "q": "换成 Jetson / TensorRT，你在 RK3588 上的经验还有用吗？",
    "intent": "[原理/推断] 考察底层工程能力是否可迁移到其他 SoC 平台（未在 Jetson 实测）。",
    "strategy": "把“平台无关方法论”与“API 名称映射”分开回答。",
    "answer": "[原理/推断，未在 Jetson 实测] 平台 API 会变（V4L2→Argus/GStreamer，RKNN→TensorRT，RGA→VIC/CUDA，MPP→NVDEC/NVENC），但底层方法论完全通用：零拷贝所有权契约、非 IO-coherent Cache 同步、有界队列防背压死锁、乱序重排窗口权衡、无锁观测以及“5× 重复 + 统计校正 + 硬件计数器归因”的性能审计思维。",
    "link": "#/ref/bg"
  },
  {
    "id": "tq7",
    "q": "如果让你现在现场白板手写 ReorderBuffer 或 BoundedQueue，你能写出来吗？",
    "intent": "检验你是不是只看过文档总结，真正写并发容器时会不会漏掉边界和死锁细节。",
    "strategy": "直接先讲数据结构和不变量，再写核心 15 行，最后主动补出 2 个容易漏掉的边界条件。",
    "answer": "可以。BoundedQueue 用 mutex + 2 个 condvar + std::list，核心是：① push 锁外建节点、splice 进队尾，满队把队头 splice 回局部变量解锁后析构防死锁；② wait 必带谓词（stopped_ || !empty），pop 锁外 move 赋值给 out。ReorderBuffer 用 std::map<uint64_t, T> + next_ + window_，核心是：① 连续则 pop 进 ready_；② 未满窗口则 return 等乱序帧；③ 超过 window_（或 closed_）则 skipped_ += resume - next_ 并推进 next_；④ 别忘检查 uint64_t::max() 溢出。",
    "link": "#/topic/t3"
  },
  {
    "id": "tq8",
    "q": "为什么不直接用 GStreamer / DeepStream 这类现成框架，而要自己手写 C++17 管线？",
    "intent": "考察技术选型的工程判断力——避免“为了造轮子而造轮子”。",
    "strategy": "先承认生产中现成框架的优势，再解释本项目的学习/控制边界目标。",
    "answer": "如果是追求快速交付商业产品，DeepStream（NVIDIA）或成熟的 GStreamer 生态确实更省开发成本。本项目定位是深入理解端侧 Linux 多媒体与异构推理底层（V4L2 vb2/EXPBUF、MPP 1088 对齐与 reset bug、RGA3、RKNN NC1HWC2、Cache 一致性与无锁并发），手写管线能做到零黑盒依赖、精确控制每块 DMA-BUF 生命周期与每微秒打点。",
    "link": "#/arch/decisions"
  },
  {
    "id": "tq9",
    "q": "这个项目的实际商业价值或落地场景是什么？距离真实量产还差什么？",
    "intent": "考察产品意识与是否认清 Demo / 工程原型 / 量产产品的差距。",
    "strategy": "先说典型场景，再主动列出 3–4 个量产缺口，显得客观成熟。",
    "answer": "典型场景是园区/仓储/工厂的边缘视觉盒子：本地低延迟检测告警 + 事后自然语言以文搜事件，隐私画面不出局域网。距离真正量产还差：① 规则引擎跨 ID 空间去抖与真实连续视频评测集；② 4 路以上真机摄像头热稳定与功耗计能效测试；③ MQTT 升级 QoS 1 + 本地断网持久化补传；④ OTA 升级、看门狗、安全启动与模型加密；⑤ Web 管理后台。",
    "link": "#/train/retro"
  },
  {
    "id": "tq10",
    "q": "如果把现在 4 路 1080P@15fps 扩到 8 路或 16 路，瓶颈会先炸在哪？",
    "intent": "考察端到端容量建模和瓶颈识别能力。",
    "strategy": "逐段算账：网络 → 解码/DMA 内存 → NPU 算力 → 后处理/OSD/编码 CPU → 存储。",
    "answer": "按单板 RK3588S 估账：① 网络（16 路 × 4.804 Mbps ≈ 76.9 Mbps）不是千兆网瓶颈；② DMA 内存池（16 路 × 24 块上限 × 3.98 MiB ≈ 1.53 GiB）开始吃紧，必须压小 buf_limit 与 in_flight；③ NPU 算力最先见顶：6-out 3 核离线极限 158.2 FPS，16 路 × 15 FPS = 240 FPS（超出 52%），必须降帧抽帧推理（如 5–10 FPS + 跟踪插值）或换量化更轻模型；④ 编码/OSD 与多线程调度也会抬升 P99，需关闭非必要全帧重编，仅输出告警切片或子码流。",
    "link": "#/ref/calc"
  },
  {
    "id": "tq11",
    "q": "做这个项目过程中，你遇到过最难的一次 bug 是什么？",
    "intent": "深挖个人真实排障过程（不是背八股，而是看你怎么缩小假设空间）。",
    "strategy": "选一个你能从头到尾讲清“现象→假设→对照实验→根因→验证”的真实案例。",
    "answer": "推荐从以下 2 个仓库有完整原始证据链的案例中选一个作为主讲：① H1 Cacheable GEM 脏缓存行（2×2 正交实验隔离定位，50/50 零故障）；② TSan 抓到 FlightRecorder 4×50k 回绕竞态 → 改 CAS 奇数抢占 + 6×atomic<uint64_t>。【待用户填写：如果面试官追问“你自己敲命令查日志看到了什么”，请补充 1–2 句你亲自核对过的细节】",
    "link": "#/train/star"
  }
];
  global.EV_DEDUP_DROP_IDS = new Set(["q100", "q101", "q102", "q107", "q108", "q109", "q110", "q92", "q93", "q94", "q96", "q97", "q98"]);
  global.EV_QUESTION_TOPICS = {
  "q1": "t1",
  "q2": "t1",
  "q3": "t1",
  "q4": "t1",
  "q5": "t1",
  "q7": "t1",
  "q8": "t1",
  "q9": "t1",
  "q10": "t1",
  "q11": "t1",
  "q12": "t1",
  "q13": "t1",
  "q14": "t1",
  "q15": "t1",
  "q16": "t1",
  "q19": "t1",
  "q20": "t1",
  "q64": "t1",
  "q65": "t1",
  "q17": "t2",
  "q21": "t2",
  "q27": "t2",
  "q29": "t2",
  "q37": "t2",
  "q40": "t2",
  "q54": "t2",
  "q78": "t2",
  "q83": "t2",
  "q84": "t2",
  "q85": "t2",
  "q114": "t2",
  "q117": "t2",
  "q123": "t2",
  "q36": "t3",
  "q38": "t3",
  "q41": "t3",
  "q51": "t3",
  "q81": "t3",
  "q22": "t4",
  "q23": "t4",
  "q24": "t4",
  "q25": "t4",
  "q31": "t4",
  "q32": "t4",
  "q33": "t4",
  "q34": "t4",
  "q35": "t4",
  "q39": "t4",
  "q69": "t4",
  "q70": "t4",
  "q71": "t4",
  "q72": "t4",
  "q73": "t4",
  "q74": "t4",
  "q75": "t4",
  "q77": "t4",
  "q79": "t4",
  "q80": "t4",
  "q86": "t4",
  "q87": "t4",
  "q88": "t4",
  "q89": "t4",
  "q90": "t4",
  "q91": "t4",
  "q99": "t4",
  "q111": "t4",
  "q112": "t4",
  "q26": "t5",
  "q42": "t5",
  "q61": "t5",
  "q62": "t5",
  "q118": "t5",
  "q52": "t6",
  "q53": "t6",
  "q95": "t6",
  "q103": "t6",
  "q105": "t6",
  "q121": "t6",
  "q125": "t6",
  "q28": "t7",
  "q43": "t7",
  "q45": "t7",
  "q46": "t7",
  "q47": "t7",
  "q55": "t7",
  "q63": "t7",
  "q82": "t7",
  "q50": "t8",
  "q60": "t8",
  "q76": "t8",
  "q104": "t8",
  "q106": "t8",
  "q113": "t8",
  "q115": "t8",
  "q116": "t8",
  "q119": "t8",
  "q120": "t8",
  "q124": "t8",
  "q130": "t8",
  "q44": "t9",
  "q56": "t9",
  "q57": "t9",
  "q59": "t9",
  "q122": "t9",
  "q126": "t9",
  "q127": "t9",
  "q128": "t9",
  "q6": "t10",
  "q18": "t10",
  "q48": "t10",
  "q58": "t10",
  "q66": "t10",
  "q67": "t10",
  "q68": "t10",
  "q129": "t10"
};
  global.EV_QUESTION_OVERRIDES = {
  "q36": {
    "tag": "三核 NPU / 3.917× 推断",
    "answer": "① 权重共享与保活：核 0 调 rknn_init() 加载唯一只读权重，核 1/2 调 rknn_dup_context() 派生独立上下文并各自独占 system-uncached-dma32 输入缓冲和 RgaRgbTarget（无锁并发），副实例 Impl 保存主实例 shared_ptr<const Impl> 确保主权重最后释放；② 3.917× 超线性 [事实]：单核 30.404 → 三核首轮 119.087 FPS（三轮 119.080–120.436，三核 167/167/166 帧，NPU ~52–54%，JPG 逐字节一致）；[推断 · 未锁频验证] 原始文档未锁频归因，并列两个假设：A. 异步池把 RGA/CPU 与 NPU 重叠流水化而单核基线串行；B. 负载拉高触发 DVFS 升频。验证方法：锁定 NPU/DDR/CPU 频重测 + 单核改流水线对照 + ev_probe 录频。"
  },
  "q41": {
    "answer": "① 调度模式取舍：[推断] 单帧多核（CORE_0_1_2）理论上可能降低超大模型的单帧推理延迟，但本项目未实测对比 CORE_0 vs CORE_0_1_2（需固定频率跑 ev_eval 验证）；多路实时流网关优先采用多实例独立绑核（NpuPool：CORE_0/1/2 + rknn_dup_context），避免跨核拆分同步开销；② window 调参权衡：设太小（如 1~2）时轻微抖动就会触发 newest - next_ >= window_ 导致无谓跳帧；设太大则会拉长尾延迟并囤积持帧的 InferenceResult 消耗上游 DMA 缓冲槽。经验上取 2×~4× Worker 数（3 核取 6~12）且严格小于上游可用缓冲配额。"
  },
  "q86": {
    "answer": "使用 31 张零重叠、含多尺度/密集目标的 COCO 真实图片（INT8 161 框、FP16 168 框）做端到端一致性 sanity check，count_mismatch=0、min_iou=0.999998、max_score_diff=0.0。【M11 权威补充】31 图仅能验证代码没算错，不能代表泛化精度；M11 已扩至 COCO val2017 500 图（与校准集 0 重叠）实测 6-out vs 9-out mAP@0.5:0.95=37.345%（Δ=0.0000 pp，150k 框 max_score_diff=0）。"
  },
  "q91": {
    "answer": "Simulator 分析 225 层显示误差主要来自 exNorm 与残差 Add，末层 entire_cos 跌至 0.56074。【M11 权威修正】早期 15 query 小样本结论（+6.67 pp）已推翻；扩至 COCO 1k 独立图文（10,000× Bootstrap 95% CI）后：fp16 R@1=46.5% [43.4, 49.6]，hyb_norm=37.0% [34.1, 40.0]，i8=36.3% [33.3, 39.3]——两者置信区间高度重叠。"
  },
  "q95": {
    "answer": "文件描述符整数仅在当前进程的内核 fd 表中有意义。只有通过 AF_UNIX 控制消息 SCM_RIGHTS（dmabuf_ipc.cpp 的 send_frame_fd / recv_frame_fd），内核才会在接收方进程分配新 fd 并使其指向同一内核 struct file 和底层 dma_buf 物理内存。【M11 权威口径】相对统一 shm_memcpy 基线（3.119 ms），HW 所有权传递加速 26.5×–324.1×（scm 0.118 / cold 0.062 / cached hit 0.010 ms）；但若 CPU 顺序全读 uncached 1080P Y 平面仅快 1.27×–1.34×。"
  },
  "q114": {
    "question": "为什么作废 M9 的旧 IPC 加速比？MPP 输出缓冲为 uncached 怎么三级实证？"
  },
  "q119": {
    "question": "为什么不能再说超时帧“93.1% 来自队列阻塞”？全量 ftrace 统计给出了什么修正？"
  },
  "q129": {
    "answer": "30 分钟长测（1,803 s / 108,807 帧 / 494 事件）中 child_fds 恒 24→24 零业务 FD 泄漏，parent_rss 由 91.5 MiB 涨至 103.4 MiB（+11.9 MiB）。[推断 · 未做剔除对照实验] 代码中 gateway_runner.cpp 对每帧延迟样本做无界 vector push_back，推测是微涨主因（估算约数 MiB）；验证方法：改为固定容量环形缓冲或 HDR Histogram 后重跑 30 分钟长测对比 RSS 斜率。"
  }
};
  global.EV_EXTRA_QUESTIONS = [
  {
    "id": "q131",
    "topicId": "t9",
    "category": "ai",
    "tag": "T9 ByteTrack 两阶段关联",
    "question": "ByteTrack 在 src/tracking/byte_tracker.cpp 中是如何分阶段关联高分框和低分框的？",
    "focus": "考察真实跟踪实现而非概念背诵。",
    "answer": "ByteTracker::update() 先按 track_high_thresh / track_low_thresh 拆分检测框并对所有轨迹做 Kalman predict；第 1 阶段用高分框关联 confirmed 轨迹；未命中的 confirmed 轨迹在第 2 阶段用低分框（1-low_match_thresh）捞回遮挡目标；第 3 阶段用剩余高分框关联 tentative 轨迹，最后对未匹配高分框创建新轨迹。",
    "ref": "src/tracking/byte_tracker.cpp:222-284"
  },
  {
    "id": "q132",
    "topicId": "t9",
    "category": "cpp",
    "tag": "T9 EventEngine 几何规则",
    "question": "EventEngine 支持哪三类规则？为什么用足点（foot_point）而不是框中心点？",
    "focus": "考察视觉业务几何建模细节。",
    "answer": "支持 Intrusion（入侵）、Loitering（徘徊 dwell_s）与 LineCrossing（双向/单向越线）。用边界框底边中点（足点）更接近目标真实地面接触位置，避免高大目标（如人/卡车）上半身探进透视区域导致误触发。",
    "ref": "src/gateway/event_engine.cpp:113-180"
  },
  {
    "id": "q133",
    "topicId": "t9",
    "category": "v4l2",
    "tag": "T9 MQTT 协议细节",
    "question": "手写 POSIX MQTT 3.1.1 客户端（mqtt_client.cpp）如何处理非阻塞 connect、keepalive 和断连？",
    "focus": "考察网络系统编程基本功。",
    "answer": "connect() 将 socket 设为非阻塞，遇到 EINPROGRESS 用 poll(POLLOUT) 等超时并查 SO_ERROR；service() 距上次写入超过 keepalive-100ms 时发 PINGREQ (0xC0 0x00) 等 PINGRESP (0xD0 0x00)；若检测到 QoS 0 下不应存在的入站字节或发送失败则 reset fd 重连，并依赖 MSG_NOSIGNAL / SIG_IGN(SIGPIPE) 防止崩溃。",
    "ref": "src/output/mqtt_client.cpp:169-249"
  },
  {
    "id": "q134",
    "topicId": "t9",
    "category": "cpp",
    "tag": "T9 YAML 配置与校验",
    "question": "configs/m12_gateway.yaml 里有哪些关键参数？gateway_config.cpp 如何防错配？",
    "focus": "考察产品化配置驱动意识。",
    "answer": "关键参数含 input（dec_imm/dec_buf）、detector（pool_workers/pin_a76/rt_priority）、tracker（high/low/match 阈值）、rules（polygon/line/dwell/debounce）、dispatch（lease_pool_size=16）、multimodal（llm_enabled: false）、mqtt 与 telemetry。load_gateway_config() 解析后对必填路径、几何点集与数值边界做显式校验，异常直接抛错退出，避免运行时静默错配。",
    "ref": "configs/m12_gateway.yaml & src/gateway/gateway_config.cpp:154"
  },
  {
    "id": "q135",
    "topicId": "t9",
    "category": "cpp",
    "tag": "T9 FrameLeasePool 异常回收",
    "question": "如果多模态子进程在处理事件时突然崩溃，主进程 FrameLeasePool 里的租约会永远泄漏吗？",
    "focus": "考察跨进程异常生命周期兜底。",
    "answer": "不会。正常情况靠 ack_loop 收到 LeaseReleaseAck 调用 release(lease_id) 在锁外析构帧；若 sendmsg 失败 sender_loop 立即 release；若子进程崩溃导致 socket EOF 或主进程停机，~FrameLeasePool() / release_all() 会把 active_ 全部搬移到锁外 vector 批量释放，保证 MPP 解码缓冲全部归还。",
    "ref": "src/gateway/frame_lease_pool.cpp:35-67 & event_dispatcher.cpp:164-179"
  },
  {
    "id": "q136",
    "topicId": "t9",
    "category": "ai",
    "tag": "T9 CLIP BPE 分词器",
    "question": "为什么不在 C++ 端直接调用 Python transformers 分词，而要手写 clip_bpe_tokenizer.cpp？",
    "focus": "考察端侧零 Python 运行时依赖取舍。",
    "answer": "常驻 C++ 边缘网关不希望嵌入 Python 解释器（启动慢、GIL、内存重、交叉编译复杂）。手写纯 C++17 ClipBpeTokenizer 加载标准 vocab.json 与 merges.txt，即可在子进程内完成 OpenAI CLIP 同口径子词编码并与 FP16 文本塔无缝衔接。",
    "ref": "src/gateway/clip_bpe_tokenizer.cpp:199-260"
  },
  {
    "id": "q137",
    "topicId": "t9",
    "category": "cpp",
    "tag": "T9 EventStore 存储与查询",
    "question": "M12 事件库是怎么做到既支持落盘回溯又支持自然语言语义检索的？",
    "focus": "考察存储与检索引擎配合设计。",
    "answer": "EventStore::append() 把 StoredEvent 序列化为 JSONL 追加落盘并同步 fflush，同时把 512 维 CLIP 图像 embedding 写入内存 VectorIndex；HttpQueryServer 收到自然语言查询后调 CLIP 文本塔编出 query 向量，经 VectorSearchPool（支持 ARMv8.2 DotProd INT8）做 top_k 检索并返回事件元数据。",
    "ref": "src/gateway/event_store.cpp:137-194"
  },
  {
    "id": "q138",
    "topicId": "t10",
    "category": "cpp",
    "tag": "T10 19 个单测分层策略",
    "question": "tests/ 里的 19 个测试文件怎么分层？没有硬件开发板怎么保证核心逻辑不回归？",
    "focus": "考察嵌入式可测试性设计。",
    "answer": "CMakeLists.txt 将纯 C++ 逻辑库与硬件 SDK 私有层解耦，使 common/queue/postprocess/neon_postprocess/mask_kernels/vector_index/reorder/npu_pool/h264/osd/tracker/gateway/mqtt/dmabuf_ipc/probe_ring/event_engine/frame_lease_pool/event_dispatcher/stream_tuning 可按模块独立单测；x86_64 CI（.github/workflows/ci.yml）在无硬件条件下自动跑 Release/ASan/TSan 核心集，硬件路径上板补齐 19/19 与实流/回放回归。",
    "ref": "CMakeLists.txt:273-361 & .github/workflows/ci.yml"
  },
  {
    "id": "q139",
    "topicId": "t10",
    "category": "debug",
    "tag": "T10 TSan 11/11 与 tsan_mali.supp",
    "question": "为什么 Release 和 ASan 都是 19/19，但 TSan 只跑 11/11 且需要 tsan_mali.supp？",
    "focus": "考察 Sanitizer 工程边界意识。",
    "answer": "闭源 libmali.so.1 / RKNN / MPP 运行时未做 TSan 插桩，直接全量插桩会报假阳性或退出线程泄漏；因此 TSan 聚焦 11 个并发与核心逻辑测试子集，并用 tsan_mali.supp 显式抑制闭源 libmali 退出线程泄漏（BENCHMARK_M11_M12.md §3.1），绝不全局关闭检测。",
    "ref": "docs/BENCHMARK_M11_M12.md §3.1"
  },
  {
    "id": "q140",
    "topicId": "t10",
    "category": "cpp",
    "tag": "T10 RPATH 运行时隔离",
    "question": "怎么在板端同时验证 librknnrt v2.3.2 和 librkllmrt v1.2.1，又不破坏系统原有 v1.5.0？",
    "focus": "考察 Linux 动态链接与环境可复现性。",
    "answer": "将新版运行时放在独立目录 /home/cat/edgeinfer-ws/runtimes/{rknn2,rkllm}，在 CMakeLists.txt 通过 EV_RKNN_ROOT / EV_RKLLM_ROOT 写入目标的 BUILD_RPATH 与 INSTALL_RPATH，不用 LD_LIBRARY_PATH 全局覆盖，也不写 /lib/；测前测后校验系统 /lib/librknnrt.so 的 SHA-256 完全一致。",
    "ref": "CMakeLists.txt:159-265"
  },
  {
    "id": "q141",
    "topicId": "t10",
    "category": "cpp",
    "tag": "T10 thread_scheduling 封装",
    "question": "src/common/thread_scheduling.cpp 如何优雅处理普通用户无权限开启 SCHED_FIFO？",
    "focus": "考察系统调用错误处理与可移植性。",
    "answer": "configure_current_thread() 先 pthread_setname_np 方便 perf/top 识别线程，再检查在线核数做 A76 affinity 绑核；申请 SCHED_FIFO 返回 EPERM 时打印警告并自动降级为 SCHED_OTHER（prio 0）返回 RealtimeResult::Other，保证普通用户仍可正常运行与测试。",
    "ref": "src/common/thread_scheduling.cpp:13-60"
  },
  {
    "id": "q142",
    "topicId": "t10",
    "category": "debug",
    "tag": "T10 8/16 路扩展瓶颈分析",
    "question": "基于实测账本，如果业务要求从 4 路扩到 16 路 1080P@15fps，单板 RK3588S 哪个资源先耗尽？",
    "focus": "考察系统容量规划能力。",
    "answer": "NPU 算力与 DMA 缓冲池最先受限：6-out 3 核离线极限 158.2 FPS < 16×15=240 FPS，必须抽帧推理（如 5–10 FPS + ByteTrack 预测）；DMA 池按 24 块/路上限估算 16×24×3.98 MiB ≈ 1.53 GiB，需压紧 buf_limit 并减少不必要的全帧重编码；千兆网口仅占 76.9 Mbps（16×4.804），不会先瓶颈。",
    "ref": "docs/BENCHMARK_M11_M12.md §1.5 & docs/BENCHMARK_TEMPLATE.md §M3"
  }
];
})(typeof window !== 'undefined' ? window : globalThis);
