// EdgeVision-RK v2 Single Source of Truth: Metrics, Counts, Redlines, Resume, Role, Hand-Calcs, Source Guide
// ALL deprecated M8-M10 claims are strictly quarantined inside EV_REDLINES below.
(function (global) {
  'use strict';

  const EV_COUNTS = {
    milestones: 13,
    libs: 19,
    staticLibs: 18,
    exes: 31,
    ctestRel: '19/19',
    ctestAsan: '19/19',
    ctestTsan: '11/11'
  };

  const EV_METRICS = {
    // Dual-board M0-M6
    m2_rga_ms: {
      id: 'm2_rga_ms',
      label: 'RGA 硬件预处理耗时',
      value: '1.990',
      unit: 'ms',
      condition: '1920x1080 NV12 -> 640x640 RGB888，DMA-BUF 直写，CPU 8.584%（对比 OpenCV 11.886 ms / 99.941%）',
      mode: 'offline',
      board: 'single',
      repeats: '1 轮基准',
      source: 'docs/BENCHMARK_TEMPLATE.md §M2 & docs/M2_DEBUG_LESSONS.md',
      milestone: 'M2',
      topic: 't2'
    },
    m2_neon_post: {
      id: 'm2_neon_post',
      label: 'M2 INT8 后处理耗时',
      value: '2.100',
      unit: 'ms',
      condition: '按通道连续 NEON 向量化（从 9.49 ms 压降至 2.100 ms），单核 INT8 达 30.261 FPS',
      mode: 'offline',
      board: 'single',
      repeats: '1 轮基准',
      source: 'docs/BENCHMARK_TEMPLATE.md L63',
      milestone: 'M2',
      topic: 't5'
    },
    m3_3core_fps: {
      id: 'm3_3core_fps',
      label: '3 核 NPU 异步池吞吐',
      value: '120.245',
      unit: 'FPS',
      condition: 'rknn_dup_context 共享权重 + uncached-dma32 独立输入；加速比 3.917×（首轮 119.087 FPS），0 跳帧',
      mode: 'offline',
      board: 'single',
      repeats: '多轮 (119.080–120.436)',
      source: 'docs/BENCHMARK_TEMPLATE.md L81 & docs/M3_DEBUG_LESSONS.md L135',
      milestone: 'M3',
      topic: 't3'
    },
    m3_mpp_bitrate: {
      id: 'm3_mpp_bitrate',
      label: '1N MPP 硬编实际码率',
      value: '4.804',
      unit: 'Mbps',
      condition: 'IMX415 1080P@15fps 目标 5 Mbps CBR、GOP=15、bf=0，CPU 14.804%（较 x264 144.219% 降 89.7%）',
      mode: 'live',
      board: 'single',
      repeats: '900 帧 (60.238 s)',
      source: 'docs/BENCHMARK_TEMPLATE.md L128-L133',
      milestone: 'M3',
      topic: 't7'
    },
    m3_soak_31m: {
      id: 'm3_soak_31m',
      label: 'M3 双板端到端 31.5m 吞吐',
      value: '14.978',
      unit: 'FPS',
      condition: '28,313 帧全画框，整板 CPU 6.867%，三核 NPU ~9.7%，板内 P50/P99 113.5/182.5 ms',
      mode: 'live',
      board: 'dual',
      repeats: '31.5 min 连续',
      source: 'docs/BENCHMARK_TEMPLATE.md §M3 Part C',
      milestone: 'M3',
      topic: 't7'
    },
    m4_soak_21m: {
      id: 'm4_soak_21m',
      label: 'M4 四路并发 21m 吞吐',
      value: '59.9547',
      unit: 'FPS',
      condition: '1 真 + 3 录（75,623 帧），3,997 条 MQTT 100% 校验',
      mode: 'live',
      board: 'dual',
      repeats: '21 min 连续',
      source: 'docs/BENCHMARK_TEMPLATE.md §M4',
      milestone: 'M4',
      topic: 't7'
    },
    m5_p99_config_c: {
      id: 'm5_p99_config_c',
      label: 'M5 Config C 延迟 P99',
      value: '161.5',
      unit: 'ms',
      condition: '--pin-a76 --rt-prio 20（对比 Config A 170.5 ms），perf 定位 h264_nal_types 35.37%',
      mode: 'live',
      board: 'dual',
      repeats: 'A/B/C/D 矩阵',
      source: 'docs/BENCHMARK_TEMPLATE.md §M5 Part A',
      milestone: 'M5',
      topic: 't5'
    },
    soak_12h_fps: {
      id: 'soak_12h_fps',
      label: '双板 12 小时稳态吞吐',
      value: '60.0003',
      unit: 'FPS',
      condition: '1 路真机 IMX415 + 3 路回放模拟流（2,592,094 帧），丢帧 0.0006%，SoC 38.8°C 无降频',
      mode: 'live',
      board: 'dual',
      repeats: '12 h (43,200 s)',
      source: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C',
      milestone: 'M5',
      topic: 't6'
    },
    soak_12h_rss: {
      id: 'soak_12h_rss',
      label: '双板 12h 平台期 RSS',
      value: '126,948',
      unit: 'KiB',
      condition: '第 5–12 小时每小时中位数恒定，FD 恒 179（0 增长）',
      mode: 'live',
      board: 'dual',
      repeats: '12 h 连续',
      source: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C',
      milestone: 'M5',
      topic: 't6'
    },
    soak_12h_mqtt: {
      id: 'soak_12h_mqtt',
      label: '双板 12h MQTT 校验',
      value: '89,955 / 89,955',
      unit: '条',
      condition: 'POSIX MQTT 3.1.1 告警 JSON 100% 送达校验零遗漏',
      mode: 'live',
      board: 'dual',
      repeats: '12 h 连续',
      source: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C',
      milestone: 'M5',
      topic: 't7'
    },
    m6_int8_map: {
      id: 'm6_int8_map',
      label: 'M6 基线 INT8 mAP@0.5:0.95',
      value: '37.498',
      unit: '%',
      condition: 'COCO val2017 500 图（v1.5.0），较 FP16 38.061% 仅掉 0.5625 pp，单核提速 9.20×（28.984 ms）',
      mode: 'offline',
      board: 'single',
      repeats: '500 图冻结集',
      source: 'docs/BENCHMARK_TEMPLATE.md L399 & docs/QUANTIZATION_NOTES.md',
      milestone: 'M6',
      topic: 't4'
    },

    // Single-board M7-M12 (M11-verified & corrected)
    m7_3core_fps: {
      id: 'm7_3core_fps',
      label: 'M7 零拷贝 + NEON 3 核',
      value: '152.482',
      unit: 'FPS',
      condition: '隔离 librknnrt v2.3.2，原生 NC1HWC2 + rknn_mem_sync + NEON 连续块，1080P 回放 135.354 FPS',
      mode: 'offline',
      board: 'single',
      repeats: '多轮基准',
      source: 'docs/BENCHMARK_M7_M10.md §1',
      milestone: 'M7',
      topic: 't2'
    },
    m7_out_sync: {
      id: 'm7_out_sync',
      label: 'M7 输出侧零拷贝耗时',
      value: '0.249',
      unit: 'ms',
      condition: 'rknn_mem_sync(FROM_DEVICE) 替代 rknn_outputs_get() 拷贝重排（3.131 ms）',
      mode: 'offline',
      board: 'single',
      repeats: '单核 INT8',
      source: 'docs/BENCHMARK_M7_M10.md §1',
      milestone: 'M7',
      topic: 't2'
    },
    m8_6out_fps: {
      id: 'm8_6out_fps',
      label: '6-out 纯 NPU 3 核吞吐',
      value: '158.227',
      unit: 'FPS',
      condition: '裁剪 3 个 score_sum 分支 + 5×vld1q_s8 NEON 归约，CPU 60.300%（对比 ReduceMax 回退 96.310 FPS）',
      mode: 'offline',
      board: 'single',
      repeats: '离线压力集',
      source: 'docs/BENCHMARK_M7_M10.md §2',
      milestone: 'M8',
      topic: 't4'
    },
    m8_vec_50k: {
      id: 'm8_vec_50k',
      label: 'M8 DotProd 50k 检索',
      value: '1.793',
      unit: 'ms',
      condition: '512 维对称 INT8（24.60 MiB vs FP32 97.66 MiB），单核 A76 vdotq_s32',
      mode: 'offline',
      board: 'single',
      repeats: '50 query',
      source: 'docs/M8_GRAPH_SURGERY_AND_VIT_NOTES.md §3',
      milestone: 'M8',
      topic: 't5'
    },
    m10_probe_cpu: {
      id: 'm10_probe_cpu',
      label: 'ev_probe 分频单核开销',
      value: '0.7332',
      unit: '%',
      condition: 'timerfd+epoll 零堆分配，NPU/DMC 50 Hz、/proc/stat (220.1 µs) 降为 5 Hz（优化前 1.4224%）',
      mode: 'live',
      board: 'single',
      repeats: '独立采集',
      source: 'docs/BENCHMARK_M7_M10.md §4',
      milestone: 'M10',
      topic: 't8'
    },
    m11_coco500_map: {
      id: 'm11_coco500_map',
      label: 'COCO 500 6-out mAP@0.5:0.95',
      value: '37.345',
      unit: '%',
      condition: '与 9-out 有效位全等（Δ=0.0000 pp，150k 框 max_score_diff=0）；与 M6 差 −0.1532 pp 源于 toolkit 1.5.0→2.3.2',
      mode: 'offline',
      board: 'single',
      repeats: '500 图 (0 重叠)',
      source: 'docs/BENCHMARK_M11_M12.md §1.2',
      milestone: 'M11',
      topic: 't4'
    },
    m11_post_combo: {
      id: 'm11_post_combo',
      label: '6-out 组合 post_p50 降幅',
      value: '-43.0',
      unit: '%',
      condition: '32.80 → 18.70 ms（conf=0.001, max_det=300），为 6-out + 零拷贝 + NEON 三者组合收益',
      mode: 'offline',
      board: 'single',
      repeats: '500 图高压评测',
      source: 'docs/BENCHMARK_M11_M12.md §1.2',
      milestone: 'M11',
      topic: 't4'
    },
    m11_clip_1k_hybnorm: {
      id: 'm11_clip_1k_hybnorm',
      label: 'CLIP 1k hyb_norm R@1',
      value: '37.0',
      unit: '%',
      condition: 'COCO 1k 独立图文 10,000× Bootstrap CI [34.1, 40.0]；对比 i8 36.3% [33.3, 39.3] CI 重叠，fp16 46.5%',
      mode: 'offline',
      board: 'single',
      repeats: '1,000 对图文',
      source: 'docs/BENCHMARK_M11_M12.md §1.3',
      milestone: 'M11',
      topic: 't4'
    },
    m11_qos_policy_b: {
      id: 'm11_qos_policy_b',
      label: '核分区 policy_b miss25%',
      value: '29.49',
      unit: '%',
      condition: '从 policy_a 89.52±1.85% 降至 29.49±5.59%（p_holm=3.5e-5 显著）；policy_c_adaptive 31.43%（p_holm=1.0 不显著）',
      mode: 'offline',
      board: 'single',
      repeats: 'n=5 交错重复',
      source: 'docs/BENCHMARK_M11_M12.md §1.4',
      milestone: 'M11',
      topic: 't8'
    },
    m11_ipc_hw: {
      id: 'm11_ipc_hw',
      label: 'IPC 硬件所有权传递加速',
      value: '26.5×–324.1×',
      unit: '',
      condition: '相对 shm_memcpy (3.119 ms)：cached hit 0.010 ms (324.1×)、cold miss 0.062 ms、scm_rights 0.118 ms (26.5×)',
      mode: 'offline',
      board: 'single',
      repeats: '100 帧 (8 帧池)',
      source: 'docs/BENCHMARK_M11_M12.md §1.5',
      milestone: 'M11',
      topic: 't6'
    },
    m11_ipc_cpu_y: {
      id: 'm11_ipc_cpu_y',
      label: 'IPC CPU 全 Y 读加速',
      value: '1.27×–1.34×',
      unit: '',
      condition: '3.085–3.239 vs shm_memcpy 4.122 ms（MPP 输出为 system-uncached，CPU 顺序读仅 1.355 GB/s）',
      mode: 'offline',
      board: 'single',
      repeats: '100 帧',
      source: 'docs/BENCHMARK_M11_M12.md §1.5',
      milestone: 'M11',
      topic: 't2'
    },
    m11_llm_dmc: {
      id: 'm11_llm_dmc',
      label: 'LLM Decode 实测 DMC 流量',
      value: '15.840',
      unit: 'GB/s',
      condition: '1848 MHz 下 100 Hz dmc/load=53.57%（1.624 GB/tok）；528 MHz=72.53%；0.047 GB/tok 为未归因残差',
      mode: 'offline',
      board: 'single',
      repeats: '纯 decode 窗口',
      source: 'docs/BENCHMARK_M11_M12.md §1.6',
      milestone: 'M11',
      topic: 't8'
    },
    m11_b2_opencl: {
      id: 'm11_b2_opencl',
      label: 'OpenCL DMA-BUF 掩码 (N=30)',
      value: '1.361',
      unit: 'ms',
      condition: '锁 GPU 1000 MHz，(st_dev, st_ino) LRU(64)，2.70× vs neon_roi，cos/iou=1.000；冷导入 p50/p99=0.2383/0.3077 ms',
      mode: 'offline',
      board: 'single',
      repeats: '30 iters',
      source: 'docs/BENCHMARK_M11_M12.md §2.3',
      milestone: 'M11',
      topic: 't2'
    },
    m11_b3_vector_200k: {
      id: 'm11_b3_vector_200k',
      label: '4×A76 200k 向量扫描',
      value: '4.327',
      unit: 'ms',
      condition: 'DMC=1848 MHz 100 Hz 实测：i8dot 24.31 GB/s (82.2%)、fp32 24.99 GB/s (84.5%)，证实 DRAM 非 LLM 瓶颈',
      mode: 'offline',
      board: 'single',
      repeats: '400 queries',
      source: 'docs/BENCHMARK_M11_M12.md §2.4',
      milestone: 'M11',
      topic: 't5'
    },
    m11_b4_ftrace: {
      id: 'm11_b4_ftrace',
      label: '超额 NPU 等待 (miss25)',
      value: '9.261 / 14.009',
      unit: 'ms (p50/p90)',
      condition: '全量 94,402 行 ftrace 覆盖 25/25 帧（Perfetto 截断 40k/94k）；RUNNABLE 仅 0.319/0.393 ms',
      mode: 'offline',
      board: 'single',
      repeats: '25 miss25 帧',
      source: 'docs/BENCHMARK_M11_M12.md §2.5',
      milestone: 'M11',
      topic: 't8'
    },
    m12_pipe_e2e: {
      id: 'm12_pipe_e2e',
      label: 'M12 主指标 pipe_e2e',
      value: '41.474 / 45.984',
      unit: 'ms (p50/p99)',
      condition: 'dec_imm=1, buf=12, llm=false, 60.023 FPS；decode 16.69 (-bf 0 单帧) + npu 18.18 + enc_pub 4.46 ms',
      mode: 'live',
      board: 'single',
      repeats: '5,280 帧合成视频',
      source: 'docs/BENCHMARK_M11_M12.md §3.2',
      milestone: 'M12',
      topic: 't8'
    },
    m12_infer_e2e: {
      id: 'm12_infer_e2e',
      label: 'M12 子指标 infer_e2e',
      value: '20.155 / 24.117',
      unit: 'ms (p50/p99)',
      condition: 'infer_miss25=0.568%（对比 llm=true 时 6.573%），仅作分段指标与 EWMA 反馈',
      mode: 'live',
      board: 'single',
      repeats: '5,280 帧',
      source: 'docs/BENCHMARK_M11_M12.md §3.2',
      milestone: 'M12',
      topic: 't8'
    },
    m12_vlm_optional: {
      id: 'm12_vlm_optional',
      label: 'M12 事件处理 (CLIP+模板)',
      value: '98.75',
      unit: 'ms p50',
      condition: 'llm_enabled=false（对比 LLM 3,988.82 ms 快 40.4×）；10 条 LLM 抽样无新增信息且有幻觉',
      mode: 'live',
      board: 'single',
      repeats: '24 事件',
      source: 'docs/BENCHMARK_M11_M12.md §3.3',
      milestone: 'M12',
      topic: 't8'
    },
    m12_rga_crop: {
      id: 'm12_rga_crop',
      label: 'M12 RGA3 ROI 裁剪命中率',
      value: '95.95',
      unit: '% (474/494)',
      condition: '验收 23/24 (1.868 ms)，长测 474/494 (2.164 ms)，规避 uncached NV12 整帧 CPU 读',
      mode: 'live',
      board: 'single',
      repeats: '30m 长测',
      source: 'docs/BENCHMARK_M11_M12.md §3.2, §3.5',
      milestone: 'M12',
      topic: 't2'
    },
    m12_distractor_524: {
      id: 'm12_distractor_524',
      label: '524 项干扰检索 Top-5',
      value: '50.00',
      unit: '% (12/24)',
      condition: '24 事件 + 500 互斥 COCO 干扰图；Top-1=8.33%，fp32 Top-5=54.17%，search_p50=327.24 µs',
      mode: 'offline',
      board: 'single',
      repeats: '24 queries',
      source: 'docs/BENCHMARK_M11_M12.md §3.3',
      milestone: 'M12',
      topic: 't5'
    },
    m12_soak_30m: {
      id: 'm12_soak_30m',
      label: 'M12 30m 长测吞吐',
      value: '60.004',
      unit: 'FPS',
      condition: 'ondemand 调频，1,803 s / 108,807 帧 / 494 事件零丢零错，child_fds 24→24，SOAK_SIGINT_EXIT=0',
      mode: 'live',
      board: 'single',
      repeats: '30 min 连续',
      source: 'docs/BENCHMARK_M11_M12.md §3.5',
      milestone: 'M12',
      topic: 't6'
    },
    m12_ctest: {
      id: 'm12_ctest',
      label: '自动化三态门禁',
      value: '19/19 · 11/11',
      unit: 'CTest',
      condition: 'Release (-Werror) 19/19 (4.18 s)、ASan/LSan 19/19 (102.04 s)、TSan 11/11 (20.00 s, tsan_mali.supp)',
      mode: 'offline',
      board: 'single',
      repeats: '板端全量',
      source: 'docs/BENCHMARK_M11_M12.md §3.1',
      milestone: 'M12',
      topic: 't6'
    }
  };

  // ONLY place in the entire website allowed to contain deprecated M8-M10 numbers!
  const EV_REDLINES = [
    {
      topic: 'DMA-BUF 跨进程 IPC 加速比',
      oldClaim: '零拷贝传帧快 109.79x（vs tmpfs_jpeg）',
      correctClaim: '统一 shm_memcpy 基线：HW 所有权传递 26.5×–324.1×（稳态 0.010 / 冷 miss 0.062 / scm 0.118 ms）；CPU 全 Y 读 1.27×–1.34×',
      reason: 'M9 混合了不同帧来源（前 8 vs 后 8 帧导致 JPEG 体积差）与实时解码干扰；且未区分硬件消费者与 CPU 全帧读。',
      howToSayInInterview: '先说明取决于下游消费端是谁：交给 RGA/NPU 只转所有权快 26.5–324×；若 CPU 要顺序读完 uncached 的 1080P Y 平面只快 1.3×。',
      source: 'docs/BENCHMARK_M11_M12.md §1.5 (R1)'
    },
    {
      topic: 'QoS Token 级自适应限流',
      oldClaim: 'policy_c_adaptive 把 miss25% 降到 18.993%（改善 4.7x）',
      correctClaim: '5× 交错重复 + Holm 校正：真正显著的是核分区 policy_b（89.52% → 29.49%，p_holm=3.5e-5）；policy_c_adaptive（31.43%）无显著差异（p_holm=1.0），反降 LLM 吞吐 0.30 tok/s',
      reason: 'M10 为单次 60 s 实验，受 prefill 次数（policy_b 6 次 vs policy_c 5 次）与相位噪声影响。',
      howToSayInInterview: '主动讲“我后来用 5 次重复加 Holm 校正推翻了自己单次跑出的 4.7x，发现起作用的其实是 NPU 核分区而不是 token 间隔”。',
      source: 'docs/BENCHMARK_M11_M12.md §1.4 (A3)'
    },
    {
      topic: 'RKLLM Decode 带宽分析',
      oldClaim: '528 MHz 占用 92.32%（或 86.72%），1848 MHz 撞上 19.60–20.20 GB/s LPDDR4X 带宽墙',
      correctClaim: '100 Hz dmc/load 实测：528 MHz 为 72.53%，1848 MHz 为 53.57%（15.840 GB/s）；同频 4×A76 扫库达 24.31–25.11 GB/s（82–85%），瓶颈在 NPU 侧访存通路而非 DRAM；0.047 GB/tok 为未归因残差',
      reason: '旧估算拿整文件大小（含未逐 token 全量流式读取的 480 MB FP16 词表前缀）除以时间，高估了 DRAM 流量。',
      howToSayInInterview: '强调“硬件 DMC 计数器 + 同频 4×A76 对照组”如何推翻了文件大小估算带来的假结论。',
      source: 'docs/BENCHMARK_M11_M12.md §1.6, §2.4 (A5/R3/B3-1)'
    },
    {
      topic: 'CLIP-ViT 混合量化收益',
      oldClaim: 'hyb_norm 让 R@1 从 86.67% 恢复至 93.33%（+6.67 pp）',
      correctClaim: 'COCO 1k（1,000 对图文，10k Bootstrap）：fp16=46.5%、hyb_norm=37.0% [34.1, 40.0]、i8=36.3% [33.3, 39.3]，仅差 +0.6~0.7 pp 且 95% CI 重叠；散点 hybrid 显著劣化（32.5%）',
      reason: '15 条 query 时 1 条波动就是 ±6.67 pp，属小样本噪声。',
      howToSayInInterview: '讲清楚为什么小样本只适合做冒烟排查，量化取舍必须扩到 1k 图文并算置信区间。',
      source: 'docs/BENCHMARK_M11_M12.md §1.3 (A2)'
    },
    {
      topic: 'miss25 超时帧内核归因',
      oldClaim: '超时帧 93.1% 来自内核队列阻塞',
      correctClaim: '全量解析 94,402 行 ftrace（覆盖全部 25/25 帧，注明 Perfetto JSON 仅合 40k/94k）：超额 NPU 等待 p50/p90=9.261/14.009 ms，RUNNABLE 仅 0.319/0.393 ms',
      reason: 'D 态总时间（frame_701 为 31.911 ms）同时包含了 ~16.64 ms 正常 NPU 推理执行，不能等同于纯队列阻塞。',
      howToSayInInterview: '主动区分“正常推理 D 态”与“扣除基线后的超额 NPU 等待”，并指出 Perfetto 导出存在截断。',
      source: 'docs/BENCHMARK_M11_M12.md §2.5 (B4-1)'
    },
    {
      topic: '6-out 模型精度验证',
      oldClaim: '31 图 parity min_iou=0.999998 证明 6-out 无精度损失',
      correctClaim: '31 图仅作一致性 sanity check；精度由 COCO 500（mAP@0.5:0.95=37.345%，Δ=0.0000 pp，150k 框 max_score_diff=0）证明；与 M6 37.498% 差 −0.1532 pp 来自 toolkit 1.5.0→2.3.2',
      reason: '小图集 parity 只能证代码没算错，不能代表泛化 mAP。',
      howToSayInInterview: '先给 COCO 500 零误差，再主动解释与 M6 的跨版本差异来源。',
      source: 'docs/BENCHMARK_M11_M12.md §1.2 (A1/R2)'
    },
    {
      topic: '1N MPP 硬编码率',
      oldClaim: '4.88 Mbps（旧拓扑图笔误）',
      correctClaim: '实测 MPP 硬编 4.804 Mbps（对比 x264 5.031 Mbps；理论 NV12 裸流 373.25 Mbps）',
      reason: '全 docs/*.md 无 4.88 Mbps 出处，原表格为 4.804 Mbps。',
      howToSayInInterview: '引用精确值 4.804 Mbps 并可当场手算压缩比 ≈77.7×。',
      source: 'docs/BENCHMARK_TEMPLATE.md L131'
    }
  ];

  const EV_RESUME_BULLETS = [
    {
      title: '双板零拷贝视觉网关（RK3566 + RK3588S）',
      text: '构建 V4L2 MPLANE DMA-BUF 采集 → MPP 硬编/硬解（4.804 Mbps）→ RGA3 预处理（1.990 ms）→ 3 核 RKNN INT8 异步推理与 ReorderBuffer 保序 → 原地 NV12 OSD → RTSP/MQTT 全链路；1 路真机 + 3 路模拟流连续 12 小时（2,592,094 帧、60.0003 FPS）零崩溃，RSS 第 5–12h 恒定 126,948 KiB，89,955 条 MQTT 100% 校验。',
      route: '#/topic/t1',
      metricKey: 'soak_12h_fps'
    },
    {
      title: 'NPU 算子级零拷贝与 ARMv8.2 优化',
      text: '绕过 rknn_outputs_get() 拷贝，以 NC1HWC2 + rknn_mem_sync + 6 输出 ONNX 图手术 + NEON 归约将 3 核 YOLOv8n INT8 推至 158.227 FPS（COCO 500 mAP=37.345%，Δ=0.0000 pp）；OpenCL DMA-BUF（(st_dev, st_ino) LRU）将 30 目标分割掩码压至 1.361 ms（冷导入 0.238 ms）；4×A76 vdotq_s32 扫 20 万向量仅 4.327 ms（24.3–25.1 GB/s）。',
      route: '#/topic/t4',
      metricKey: 'm8_6out_fps'
    },
    {
      title: '跨进程共享、无锁观测与科学复测',
      text: '实现 AF_UNIX SCM_RIGHTS DMA-BUF 跨进程共享（相对 shm_memcpy 硬件所有权快 26.5×–324.1×，实证 uncached 全 Y 读仅 1.27×–1.34×）与无锁 POSIX Shm FlightRecorder（CAS+seqlock，TSan 0 race）；经 5× 重复 + Holm 校正、100 Hz DMC 交叉（LLM 15.84 vs CPU 24.99 GB/s）与全量 94,402 行 ftrace 主动推翻并校正初版 3 项过度结论。',
      route: '#/m/m11',
      metricKey: 'm11_qos_policy_b'
    },
    {
      title: '单板事件驱动多模态网关与长测',
      text: '整合 ByteTrack + 规则引擎 + FrameLeasePool 立即 ACK + RGA3 ROI 裁剪（95.95%）+ CLIP + 可选 LLM，单命令 YAML 稳跑 60.02 FPS（主指标 pipe_e2e 41.47/45.98 ms）；10 条 LLM 审计后默认关闭提速 40.4×（98.75 ms）；完成 524 项 COCO 干扰检索与 30 分钟（108,807 帧、494 事件）长测零业务 FD 泄漏，Release/ASan 19/19、TSan 11/11。',
      route: '#/m/m12',
      metricKey: 'm12_soak_30m'
    }
  ];

  const EV_ROLE_STATEMENT =
    '架构设计、实验设计与审查由我主导，重复性样板代码与板端脚本执行借助 AI 编码代理加速：我负责拆解模块边界与内存生命周期（例如 FrameBuffer/FrameLeasePool、线程与进程隔离、RGA/NPU 零拷贝契约）、设计对照实验与统计口径（例如 H1 2×2 缓存正交排查、M11 5× 重复 + Holm 校正推翻自己初版结论、M12 9 段延迟分解与 524 项干扰检索），并对关键源码做逐行审阅、Sanitizer 门禁核验和板端实测复核。【待用户填写：你个人亲手调试/印象最深的 1–2 个排障瞬间，例如接 IMX415 改 DTS 或抓 perf】';

  const EV_HAND_CALCS = [
    {
      id: 'calc1',
      title: '1080P NV12 单帧可见像素 vs 1088 对齐字节数',
      prompt: '已知分辨率 1920×1080、NV12 格式（4:2:0，每像素 1.5 B）、RK3588 MPP 垂直 16 像素宏块对齐。请手算：① 可见帧字节数；② 对齐后 DMA-BUF 字节数；③ 若误用可见高度 1080 计算 UV 起点会少算多少字节？',
      formula: 'Visible = W × H × 1.5；Aligned = W × ceil(H/16)×16 × 1.5；UV 偏移差 = W × (ver_stride − H)',
      steps: [
        '可见 Y = 1920 × 1080 = 2,073,600 B；可见 UV = 2,073,600 / 2 = 1,036,800 B；合计 = 3,110,400 B（≈ 2.97 MiB）。',
        '对齐 ver_stride = ceil(1080 / 16) × 16 = 68 × 16 = 1088；对齐总字节 = 1920 × 1088 × 1.5 = 3,133,440 B（MPP 分配含额外头部/对齐实测 4,177,920 B = 1920×1088×2）。',
        'UV 起点差 = 1920 × (1088 − 1080) = 1920 × 8 = 15,360 B（少算 8 行亮度数据，直接导致画面下半部错色绿紫）。'
      ],
      answer: '可见 3,110,400 B；1088 对齐 3,133,440 B（MPP 实际缓冲 4,177,920 B）；UV 错偏 15,360 B。',
      compare: '对照实测：docs/BENCHMARK_M11_M12.md §1.5 记录 hor_stride=1920, ver_stride=1088, dma_bytes=4,177,920 B。'
    },
    {
      id: 'calc2',
      title: '1080P@15fps NV12 裸流 vs H.264 硬编网络带宽',
      prompt: '若把 1N 采集的 1920×1080@15fps NV12 裸流直接通过千兆网口发往 4 号机，理论带宽是多少 Mbps？相比 M3 MPP H.264 硬编实测码率压缩了多少倍？若扩到 4 路呢？',
      formula: 'Bitrate(Mbps) = (W × H × 1.5 × 8 × FPS) / 10^6',
      steps: [
        '单路裸流 = 1920 × 1080 × 1.5 × 8 × 15 = 373,248,000 bps ≈ 373.25 Mbps（理论计算值）。',
        '4 路裸流 = 4 × 373.25 ≈ 1,493 Mbps，直接击穿千兆网口（~940 Mbps 有效载荷）。',
        'M3 实测单路 MPP H.264 码率 = 4.804 Mbps（docs/BENCHMARK_TEMPLATE.md L131），4 路合计 ≈ 19.2 Mbps。',
        '压缩比 = 373.248 / 4.804 ≈ 77.7×。'
      ],
      answer: '单路理论裸流 373.25 Mbps（4 路 1,493 Mbps 超千兆）；实测 H.264 为 4.804 Mbps，压缩约 77.7×。',
      compare: '对照实测：docs/BENCHMARK_TEMPLATE.md L131（MPP 4.804 Mbps，CPU 14.804% vs x264 144.219%）。'
    },
    {
      id: 'calc3',
      title: 'Qwen2.5-1.5B W8A8 每 Token 理论访存与 DMC 对照',
      prompt: '已知模型文件总大小 2,044,785,228 B，RK3588 NPU 主体权重段起始偏移 479,654,948 B；Qwen2.5-1.5B 有 28 层、2 KV heads、head_dim=128（FP16），平均上下文 402。请估算每 decode token 的理论权重+KV 读取量，并与 M11 实测对比。',
      formula: 'Bytes/tok ≈ NPU_Weight + (Layers × 2 × KV_Heads × Head_Dim × 2 B × Avg_Ctx)',
      steps: [
        'NPU 主体权重 = 2,044,785,228 − 479,654,948 = 1,565,130,280 B ≈ 1.565 GB（前缀 479.65 MB 近似 FP16 词表 151,936×1,536×2 = 466.75 MB，decode 不全量流式读取）。',
        '每 ctx_token 的 KV = 28 × 2 × 2 × 128 × 2 = 28,672 B；上下文 402 时 ≈ 11,526,144 B ≈ 0.012 GB/tok。',
        '理论下限 ≈ 1.565 + 0.012 = 1.577 GB/tok。',
        'M11 100 Hz DMC 实测（1848 MHz）：15.840 GB/s ÷ 9.756 tok/s ≈ 1.624 GB/tok；差值 0.047 GB/tok 为未归因残差。'
      ],
      answer: '理论 1.577 GB/tok，实测 1.624 GB/tok（0.047 GB/tok 未归因残差）。',
      compare: '对照实测：同频 4×A76 扫库达 24.99 GB/s（84.5% DMC），因此 15.84 GB/s（53.6%）证明瓶颈在 NPU 侧访存通路。'
    },
    {
      id: 'calc4',
      title: '4 路 1080P 分析网关 DMA 缓冲池内存预算',
      prompt: '估算 4 号机单路（解码池 12 块 + OSD 池 2 块）与 4 路并发（解码池 24 块/路）下，1920×1088 DMA-BUF 的裸像素池占用，并与 M5 12h 实测 RSS（126.9 MiB）对比为何 RSS 远小于 DMA-BUF？',
      formula: 'Pool_MB = Channels × Buffers × Buffer_Bytes / 1024^2',
      steps: [
        '单块 MPP 1080P 对齐缓冲 ≈ 4,177,920 B ≈ 3.98 MiB（裸像素 3.00 MiB）。',
        'M12 单路（buf_limit=12 + 2 OSD）：14 × 3.98 ≈ 55.8 MiB DMA 物理内存。',
        'M5 四路（24 块/路）：4 × 24 × 3.98 ≈ 382 MiB DMA 物理内存（不含模型权重与用户态缓冲）。',
        '因为 V4L2/DRM DMA-BUF 属于内核 dma_heap/CMA 共享物理页，若未长期 mmap 进用户态页表，不计入进程 VmRSS（VmRSS 主要计代码段、堆、线程栈与 RKNN/MPP 映射）。'
      ],
      answer: '单路 ~55.8 MiB、4 路 ~382 MiB 内核 DMA 缓冲；VmRSS 126.9 MiB 仅反映进程映射部分。',
      compare: '对照实测：M5 12h 平台期 VmRSS 恒定 126,948 KiB（124.0 MiB），FD 恒 179。'
    }
  ];

  const EV_SOURCE_GUIDE = [
    { path: 'src/capture/v4l2_camera.cpp', sym: 'V4l2Camera::grab() / HeldFrame', ask: '怎么用 aliasing shared_ptr + weak_ptr 保证帧归还 QBUF 时缓冲池仍存活且析构有序？' },
    { path: 'src/common/bounded_queue.hpp', sym: 'BoundedQueue::push()', ask: '为什么用 std::list::splice？如何在锁外析构被挤出的旧帧防止死锁？' },
    { path: 'src/codec/mpp_encoder.cpp', sym: 'MppEncoder::encode()', ask: '1N 如何零拷贝导入 V4L2 dma_fd 送入 MPP 硬编（CPU 降 89.7%）？' },
    { path: 'src/codec/mpp_decoder.cpp', sym: 'MppDecoder::output_group() / ~Impl()', ask: '为什么先 api->reset() 再 mpp_destroy()？为什么缓冲没有设置 CACHABLE 标志？' },
    { path: 'src/preprocess/rga_processor.cpp', sym: 'crop_resize_nv12_to_rgb() / letterbox_nv12_to_rgb()', ask: 'RGA3 如何直吃 DMA-BUF 规避 CPU 转换与 uncached 整帧读？' },
    { path: 'src/inference/rknn_detector.cpp', sym: 'RknnDetector::init() / infer()', ask: '如何绑定输入 DMA-BUF、通过 rknn_mem_sync 绕开 outputs_get() 拷贝？' },
    { path: 'src/inference/npu_pool.cpp', sym: 'NpuPool::worker_loop()', ask: '3 个 worker 如何通过 rknn_dup_context 共享权重并独立绑定 Core0/1/2？' },
    { path: 'src/inference/reorder_buffer.cpp', sym: 'ReorderBuffer::advance()', ask: '多核乱序完成时怎么用 std::map + 滑动窗口保序且防止丢帧死等？' },
    { path: 'src/kernels/neon_postprocess.cpp', sym: 'native_index() / compute_i8_cutoff()', ask: 'NC1HWC2 索引怎么算？为什么标量跨步读反而比拷贝更慢？' },
    { path: 'src/kernels/opencl_mask_gemm.cpp', sym: 'fstat_dmabuf_id() / LruDmabufCache', ask: '为什么不能用裸 fd 当缓存 key？冷导入与稳态差多少？' },
    { path: 'src/kernels/vector_index.cpp', sym: 'dot_neon_i8() / VectorSearchPool', ask: 'vdotq_s32 四路展开如何逼近 4×A76 的 25 GB/s LPDDR4X 峰值？' },
    { path: 'src/ipc/dmabuf_ipc.cpp', sym: 'send_frame_fd() / recv_frame_fd()', ask: 'AF_UNIX SCM_RIGHTS + MSG_CMSG_CLOEXEC + DMA_BUF_IOCTL_SYNC 怎样保证跨进程零拷贝安全？' },
    { path: 'src/probe/flight_recorder.cpp', sym: 'FlightRecorder::record()', ask: 'CAS 抢占奇数写态 + 6×atomic<uint64_t> 如何解决 TSan 抓到的回绕 data race？' },
    { path: 'src/gateway/gateway_runner.cpp', sym: 'run_gateway() / dump_open_fds()', ask: '9 段延迟怎么打点？sigtimedwait 优雅退出与 FD 快照怎么核对？' }
  ];

  global.EV_COUNTS = EV_COUNTS;
  global.EV_METRICS = EV_METRICS;
  global.EV_REDLINES = EV_REDLINES;
  global.EV_RESUME_BULLETS = EV_RESUME_BULLETS;
  global.EV_ROLE_STATEMENT = EV_ROLE_STATEMENT;
  global.EV_HAND_CALCS = EV_HAND_CALCS;
  global.EV_SOURCE_GUIDE = EV_SOURCE_GUIDE;
})(typeof window !== 'undefined' ? window : globalThis);
