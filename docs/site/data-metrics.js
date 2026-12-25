// EdgeVision-RK v3 Single Source of Truth: Metrics, Counts, Redlines, Resume, Role, Hand-Calcs,
// Source Guide, End-to-End Call Chains, Glossary (44 terms), Retro & Next Steps.
// ALL deprecated M8-M10 claims are strictly quarantined inside EV_REDLINES below.
(function (global) {
  'use strict';

  const EV_COUNTS = {
    milestones: 13,
    libs: 19,
    staticLibs: 18,
    exes: 31,
    tests: 19,
    ctestRel: '19/19',
    ctestAsan: '19/19',
    ctestTsan: '11/11'
  };

  // mode: 'offline' | 'replay' | 'live'
  // sources: explicit description of input source(s)
  const EV_METRICS = {
    // Dual-board M0-M6
    m2_rga_ms: {
      id: 'm2_rga_ms',
      label: 'RGA 硬件预处理耗时',
      value: '1.990',
      unit: 'ms',
      condition: '1920x1080 NV12 -> 640x640 RGB888，DMA-BUF 直写，CPU 8.584%（对比 OpenCV 11.886 ms / 99.941%）',
      mode: 'offline',
      sources: '离线单图/缓冲循环',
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
      condition: '按通道连续 NEON 向量化（从 9.488 ms 压降至 2.100 ms），单核 INT8 达 30.261 FPS',
      mode: 'offline',
      sources: '离线图片/张量集',
      board: 'single',
      repeats: '1 轮基准',
      source: 'docs/BENCHMARK_TEMPLATE.md §M2',
      milestone: 'M2',
      topic: 't5'
    },
    m3_3core_fps: {
      id: 'm3_3core_fps',
      label: '3 核 NPU 异步池吞吐',
      value: '120.245',
      unit: 'FPS',
      condition: 'rknn_dup_context 共享权重 + uncached-dma32 独立输入；单核 30.404 → 首轮 119.087 FPS（3.917×，三核 167/167/166 帧，NPU ~52–54%，JPG 逐字节一致）。[推断] >3× 未做锁频归因，详见 T3。',
      mode: 'offline',
      sources: '离线图片循环（500 帧）',
      board: 'single',
      repeats: '多轮 (119.080–120.436)',
      source: 'docs/BENCHMARK_TEMPLATE.md §M3 Part A & docs/M3_DEBUG_LESSONS.md',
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
      sources: '1N 真机 IMX415 实拍',
      board: 'single',
      repeats: '900 帧 (60.238 s)',
      source: 'docs/BENCHMARK_TEMPLATE.md §M3 Part B',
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
      sources: '1 路真机 IMX415 (RTSP/TCP)',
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
      condition: '75,623 帧，3,997 条 MQTT 100% 校验',
      mode: 'live',
      sources: '1 路真机 IMX415 + 3 路回放模拟流',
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
      sources: '1 路真机 IMX415 + 3 路回放模拟流',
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
      condition: '2,592,094 帧，丢帧 0.0006%，SoC 38.8°C 无降频',
      mode: 'live',
      sources: '1 路真机 IMX415 + 3 路回放模拟流',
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
      sources: '1 路真机 IMX415 + 3 路回放模拟流',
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
      sources: '1 路真机 IMX415 + 3 路回放模拟流',
      board: 'dual',
      repeats: '12 h 连续',
      source: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C',
      milestone: 'M5',
      topic: 't9'
    },
    m6_int8_map: {
      id: 'm6_int8_map',
      label: 'M6 基线 INT8 mAP@0.5:0.95',
      value: '37.498',
      unit: '%',
      condition: 'COCO val2017 500 图（v1.5.0），较 FP16 38.061% 仅掉 0.5625 pp，单核提速 9.20×（28.984 ms）',
      mode: 'offline',
      sources: 'COCO val2017 冻结 500 图（离线）',
      board: 'single',
      repeats: '500 图冻结集',
      source: 'docs/BENCHMARK_TEMPLATE.md §M6 & docs/QUANTIZATION_NOTES.md',
      milestone: 'M6',
      topic: 't4'
    },

    // Single-board M7-M12 (M11-verified & corrected)
    m7_3core_fps: {
      id: 'm7_3core_fps',
      label: 'M7 零拷贝 + NEON 3 核',
      value: '152.482',
      unit: 'FPS',
      condition: '隔离 librknnrt v2.3.2，原生 NC1HWC2 + rknn_mem_sync + NEON 连续块（另 1080P 回放 135.354 FPS）',
      mode: 'offline',
      sources: '离线张量/图片集',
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
      sources: '离线单核 INT8 基准',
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
      sources: '离线压力图片集',
      board: 'single',
      repeats: '离线压力集',
      source: 'docs/BENCHMARK_M7_M10.md §2',
      milestone: 'M8',
      topic: 't4'
    },
    m8_vec_50k: {
      id: 'm8_vec_50k',
      label: 'DotProd 50k 向量检索',
      value: '1,697.46',
      unit: 'µs',
      condition: '512 维对称 INT8（24.60 MiB vs FP32 97.66 MiB），单核 A76 vdotq_s32（Recall@10=98%，15.20 GB/s）',
      mode: 'offline',
      sources: '离线随机 50k×512D 向量库',
      board: 'single',
      repeats: '50k×512D 复测',
      source: 'docs/BENCHMARK_M11_M12.md §2.4',
      milestone: 'M8',
      topic: 't5'
    },
    m10_probe_cpu: {
      id: 'm10_probe_cpu',
      label: 'ev_probe 分频单核开销',
      value: '0.7332',
      unit: '%',
      condition: 'timerfd+epoll 零堆分配，NPU/DMC 50 Hz、/proc/stat (220.1 µs) 降为 5 Hz（优化前 1.4224%）',
      mode: 'replay',
      sources: '独立采样进程（板端实时 sysfs）',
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
      sources: 'COCO val2017 500 图（0 重叠）',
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
      sources: 'COCO val2017 500 图（离线）',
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
      sources: 'COCO val2017 1,000 对独立图文',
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
      mode: 'replay',
      sources: '共部署压测回放（YOLO + RKLLM）',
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
      sources: '1080P DMA-BUF 合成帧池（8 帧）',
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
      sources: '1080P MPP 输出缓冲（离线读）',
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
      sources: 'Qwen2.5-1.5B W8A8 纯 decode 窗口',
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
      sources: '离线随机 proto/coeffs 张量',
      board: 'single',
      repeats: '30 iters',
      source: 'docs/BENCHMARK_M11_M12.md §2.3',
      milestone: 'M11',
      topic: 't2'
    },
    m11_b3_vector_200k: {
      id: 'm11_b3_vector_200k',
      label: '4×A76 200k 向量扫描',
      value: '4,327.11',
      unit: 'µs',
      condition: 'DMC=1848 MHz 100 Hz 实测：i8dot 24.31 GB/s (82.20%)、fp32 24.99 GB/s (84.93% 峰值区间)，证实 DRAM 非 LLM 瓶颈',
      mode: 'offline',
      sources: '离线随机 200k×512D 向量库',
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
      condition: '全量 94,402 行 ftrace 覆盖 25/25 帧（Perfetto JSON 仅合 40k/94k）；RUNNABLE 仅 0.319/0.393 ms',
      mode: 'replay',
      sources: '共部署压测回放（kernel ftrace）',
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
      mode: 'replay',
      sources: 'COCO 静态图合成视频 (-bf 0)',
      board: 'single',
      repeats: '5,280 帧合成视频',
      source: 'docs/BENCHMARK_M11_M12.md §3.2',
      milestone: 'M12',
      topic: 't9'
    },
    m12_infer_e2e: {
      id: 'm12_infer_e2e',
      label: 'M12 子指标 infer_e2e',
      value: '20.155 / 24.117',
      unit: 'ms (p50/p99)',
      condition: 'infer_miss25=0.568%（对比 llm=true 时 6.573%），仅作分段指标与 EWMA 反馈',
      mode: 'replay',
      sources: 'COCO 静态图合成视频 (-bf 0)',
      board: 'single',
      repeats: '5,280 帧合成视频',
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
      mode: 'replay',
      sources: 'COCO 静态图合成视频 (-bf 0)',
      board: 'single',
      repeats: '24 事件',
      source: 'docs/BENCHMARK_M11_M12.md §3.3',
      milestone: 'M12',
      topic: 't9'
    },
    m12_rga_crop: {
      id: 'm12_rga_crop',
      label: 'M12 RGA3 ROI 裁剪命中率',
      value: '95.95',
      unit: '% (474/494)',
      condition: '验收 23/24 (1.868 ms)，长测 474/494 (2.164 ms)，规避 uncached NV12 整帧 CPU 读',
      mode: 'replay',
      sources: 'COCO 静态图合成视频 (-bf 0)',
      board: 'single',
      repeats: '30m 回放长测',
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
      sources: '24 合成事件 + 500 互斥 COCO 图',
      board: 'single',
      repeats: '24 queries',
      source: 'docs/BENCHMARK_M11_M12.md §3.3',
      milestone: 'M12',
      topic: 't9'
    },
    m12_soak_30m: {
      id: 'm12_soak_30m',
      label: 'M12 30m 长测吞吐',
      value: '60.004',
      unit: 'FPS',
      condition: 'ondemand 调频，1,803 s / 108,807 帧 / 494 事件零丢零错，child_fds 24→24，SOAK_SIGINT_EXIT=0',
      mode: 'replay',
      sources: 'COCO 静态图合成视频 (-bf 0) 循环',
      board: 'single',
      repeats: '30 min 连续',
      source: 'docs/BENCHMARK_M11_M12.md §3.5',
      milestone: 'M12',
      topic: 't10'
    },
    m12_ctest: {
      id: 'm12_ctest',
      label: '自动化三态门禁',
      value: '19/19 · 11/11',
      unit: 'CTest',
      condition: 'Release (-Werror) 19/19 (4.18 s)、ASan/LSan 19/19 (102.04 s)、TSan 11/11 (20.00 s, tsan_mali.supp)',
      mode: 'offline',
      sources: '板端 unit/integration tests/',
      board: 'single',
      repeats: '板端全量',
      source: 'docs/BENCHMARK_M11_M12.md §3.1',
      milestone: 'M12',
      topic: 't10'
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
      source: 'docs/BENCHMARK_TEMPLATE.md §M3 Part B'
    }
  ];

  // Each bullet has: short (<=60 chars, 1-2 numbers for resume), text (detailed), route, metricKey, numberQa[]
  const EV_RESUME_BULLETS = [
    {
      title: '双板零拷贝视觉网关（RK3566 + RK3588S）',
      short: '搭建双板零拷贝视觉网关，1真3回放 12 小时稳跑 60.0003 FPS 零崩溃，RSS 恒定。',
      text: '构建 V4L2 MPLANE DMA-BUF 采集 → MPP 硬编/硬解（4.804 Mbps）→ RGA3 预处理（1.990 ms）→ 3 核 RKNN INT8 异步推理与 ReorderBuffer 保序 → 原地 NV12 OSD → RTSP/MQTT 全链路；1 路真机 + 3 路回放模拟流连续 12 小时（2,592,094 帧、60.0003 FPS）零崩溃，RSS 第 5–12h 恒定 126,948 KiB，89,955 条 MQTT 100% 校验。',
      route: '#/topic/t1',
      metricKey: 'soak_12h_fps',
      numberQa: [
        { num: '4.804 Mbps', ans: '1N 实测 MPP H.264 码率（CBR 目标 5 Mbps、GOP=15、bf=0），对比 x264 降 CPU 89.7%，较 1080P@15 NV12 裸流 373.25 Mbps 压缩约 77.7×。', ref: 'docs/BENCHMARK_TEMPLATE.md §M3 Part B' },
        { num: '60.0003 FPS', ans: '4 路 × 15 FPS 满载 12 小时（43,200 s）累计 2,592,094 帧，但明确是 1 路真机 IMX415 + 3 路回放模拟流，不是 4 路真摄像头。', ref: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C' },
        { num: '126,948 KiB', ans: '第 5–12 小时每小时 RSS 中位数恒定，FD 恒 179；注意 DMA-BUF 映射通常为 VM_PFNMAP/VM_IO，不计入 RSS。', ref: 'docs/BENCHMARK_TEMPLATE.md §M5 Part C' }
      ]
    },
    {
      title: 'NPU 算子级零拷贝与 ARMv8.2 优化',
      short: '完成 NC1HWC2 零拷贝与 6 输出图手术，3 核 YOLOv8n 达 158.227 FPS，mAP 零损。',
      text: '绕过 rknn_outputs_get() 拷贝，以 NC1HWC2 + rknn_mem_sync + 6 输出 ONNX 图手术 + NEON 归约将 3 核 YOLOv8n INT8 推至 158.227 FPS（COCO 500 mAP=37.345%，Δ=0.0000 pp）；OpenCL DMA-BUF（(st_dev, st_ino) LRU）将 30 目标分割掩码压至 1.361 ms（冷导入 0.238 ms）；4×A76 vdotq_s32 扫 20 万向量仅 4.327 ms（24.3–25.1 GB/s）。',
      route: '#/topic/t4',
      metricKey: 'm8_6out_fps',
      numberQa: [
        { num: '158.227 FPS', ans: '离线压力集 3 核纯 NPU 6-out 吞吐（CPU 60.3%）；区别于带解码/OSD/推流的 M12 60 FPS 网关指标。', ref: 'docs/BENCHMARK_M7_M10.md §2' },
        { num: '37.345% (Δ=0.0000 pp)', ans: 'COCO val2017 500 图（与校准集 0 重叠）6-out vs 9-out 有效位全等；与 M6 37.498% 差 −0.1532 pp 来自 toolkit 1.5.0→2.3.2。', ref: 'docs/BENCHMARK_M11_M12.md §1.2' },
        { num: '1.361 ms', ans: '锁 GPU 1000 MHz 下 N=30 全掩码 OpenCL DMA-BUF 稳态耗时；冷导入 clImportMemoryARM p50/p99 为 0.2383/0.3077 ms。', ref: 'docs/BENCHMARK_M11_M12.md §2.3' }
      ]
    },
    {
      title: '跨进程共享、无锁观测与科学复测',
      short: '实现 SCM_RIGHTS 共享与无锁观测器，以 5× 重复与 Holm 校正推翻 3 项初版结论。',
      text: '实现 AF_UNIX SCM_RIGHTS DMA-BUF 跨进程共享（相对 shm_memcpy 硬件所有权快 26.5×–324.1×，实证 uncached 全 Y 读仅 1.27×–1.34×）与无锁 POSIX Shm FlightRecorder（CAS+seqlock，TSan 0 race）；经 5× 重复 + Holm 校正、100 Hz DMC 交叉（LLM 15.84 vs CPU 24.99 GB/s）与全量 94,402 行 ftrace 主动推翻并校正初版 3 项过度结论。',
      route: '#/m/m11',
      metricKey: 'm11_qos_policy_b',
      numberQa: [
        { num: '26.5×–324.1×', ans: '统一 shm_memcpy (3.119 ms) 基线下的 HW 所有权传递（scm 0.118 / cold 0.062 / hit 0.010 ms）；CPU 全 Y 读仅 1.27×–1.34×。', ref: 'docs/BENCHMARK_M11_M12.md §1.5' },
        { num: '15.84 vs 24.99 GB/s', ans: '同频 1848 MHz 下 100 Hz dmc/load 实测：LLM decode 只用到 53.6% DMC，而 4×A76 扫库用到 84.5%，定位瓶颈在 NPU 侧访存通路。', ref: 'docs/BENCHMARK_M11_M12.md §1.6, §2.4' },
        { num: '94,402 行 ftrace', ans: '因 Perfetto JSON 截断了 40k/94k 条内核事件，补写 Python 全量解析覆盖 25/25 miss25 帧，给出超额等待 9.261/14.009 ms。', ref: 'docs/BENCHMARK_M11_M12.md §2.5' }
      ]
    },
    {
      title: '单板事件驱动多模态网关与质量门禁',
      short: '集成多模态事件网关，合成视频回放 30 分钟零 FD 泄漏，CTest 19/19 与 TSan 11/11。',
      text: '整合 ByteTrack + 规则引擎 + FrameLeasePool 立即 ACK + RGA3 ROI 裁剪（95.95%）+ CLIP + 可选 LLM，单命令 YAML 稳跑 60.02 FPS（合成视频回放主指标 pipe_e2e 41.47/45.98 ms）；10 条 LLM 审计后默认关闭提速 40.4×（98.75 ms）；完成 524 项 COCO 干扰检索与 30 分钟（108,807 帧、494 事件）长测零业务 FD 泄漏，Release/ASan 19/19、TSan 11/11。',
      route: '#/topic/t9',
      metricKey: 'm12_soak_30m',
      numberQa: [
        { num: '41.47 / 45.98 ms', ans: '主指标 pipe_e2e（含 decode 16.69 + npu 18.18 + enc_pub 4.46 ms），测于 COCO 静态图合成视频 (-bf 0) 回放，非真机摄像头。', ref: 'docs/BENCHMARK_M11_M12.md §3.2' },
        { num: '95.95% (474/494)', ans: '30m 长测中 RGA3 硬件裁剪 NV12 ROI 命中率（avg 2.164 ms），余 20 次边界框走 CPU 兜底。', ref: 'docs/BENCHMARK_M11_M12.md §3.5' },
        { num: '19/19 · 11/11', ans: 'Release(-Werror) 与 ASan+LSan 均 19/19；TSan 跑 11/11 并发核心子集，并用 tsan_mali.supp 屏蔽闭源 libmali.so.1 退出线程泄漏。', ref: 'docs/BENCHMARK_M11_M12.md §3.1' }
      ]
    }
  ];

  // P0-4 Honest role statement
  const EV_ROLE_STATEMENT =
    '我负责需求拆解、整体架构与内存/生命周期契约定义（如 FrameBuffer/FrameLeasePool、进程隔离与零拷贝边界）、实验设计与统计口径制定（如 H1 2×2 正交矩阵、M11 5× 重复 + Holm 校正推翻初版结论、M12 9 段延迟分解），以及逐模块审阅和最终验收；大部分 C++ 代码实现与板端跑测执行由 AI 编码代理（Codex）完成。面试时我会如实说明这一协作方式，并主动邀请面试官任选模块让我现场画图或走读源码。【待用户填写：你亲手调试过最深的 1–2 个瞬间、你亲自改过的代码片段、以及你在项目中做过的关键取舍决策】';

  const EV_HAND_CALCS = [
    {
      id: 'calc1',
      title: '1080P NV12 单帧可见像素 vs 1088 对齐字节数',
      prompt: '已知分辨率 1920×1080、NV12 格式（4:2:0，每像素 1.5 B）、RK3588 MPP 垂直 16 像素宏块对齐。请手算：① 可见帧字节数；② 对齐后像素最低字节数；③ 若误用可见高度 1080 计算 UV 起点会少算多少字节？',
      formula: 'Visible = W × H × 1.5；Aligned = W × ceil(H/16)×16 × 1.5；UV 偏移差 = W × (ver_stride − H)',
      steps: [
        '可见 Y = 1920 × 1080 = 2,073,600 B；可见 UV = 2,073,600 / 2 = 1,036,800 B；合计 = 3,110,400 B（≈ 2.97 MiB）。',
        '对齐 ver_stride = ceil(1080 / 16) × 16 = 68 × 16 = 1088；对齐最低像素字节 = 1920 × 1088 × 1.5 = 3,133,440 B。文档实测 MPP 实际缓冲为 4,177,920 B（= 1920 × 1088 × 2）；[待核验] ×2 倍系数的具体原因文档未说明（可能与 MPP buffer group 分配策略或附加元信息预留有关）。',
        'UV 起点差 = 1920 × (1088 − 1080) = 1920 × 8 = 15,360 B（少算 8 行亮度数据，直接导致画面下半部错色绿紫）。'
      ],
      answer: '可见 3,110,400 B；1088 对齐最低 3,133,440 B（文档记录 MPP 实际缓冲 4,177,920 B，×2 原因待核验）；UV 错偏 15,360 B。',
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
        'M3 实测单路 MPP H.264 码率 = 4.804 Mbps（docs/BENCHMARK_TEMPLATE.md §M3 Part B），4 路合计 ≈ 19.2 Mbps。',
        '压缩比 = 373.248 / 4.804 ≈ 77.7×。'
      ],
      answer: '单路理论裸流 373.25 Mbps（4 路 1,493 Mbps 超千兆）；实测 H.264 为 4.804 Mbps，压缩约 77.7×。',
      compare: '对照实测：docs/BENCHMARK_TEMPLATE.md §M3 Part B（MPP 4.804 Mbps，CPU 14.804% vs x264 144.219%）。'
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
      prompt: '估算 4 号机单路（解码池 12 块 + OSD 池 2 块）与 4 路并发（解码池 24 块/路）下，1920×1088 DMA-BUF 的缓冲池占用，并与 M5 12h 实测 RSS（126.9 MiB）对比为何 RSS 远小于 DMA-BUF 池上限？',
      formula: 'Pool_MB = Channels × Buffers × Buffer_Bytes / 1024^2',
      steps: [
        '单块 MPP 1080P 对齐缓冲实测 4,177,920 B ≈ 3.98 MiB（最低像素 3,133,440 B ≈ 2.99 MiB）。',
        'M12 单路（buf_limit=12 + 2 OSD）：14 × 3.98 ≈ 55.8 MiB 内核 DMA 上限。',
        'M5 四路（24 块/路上限）：4 × 24 × 3.98 ≈ 382 MiB 内核 DMA 上限（稳态按参考帧与在途深度按需分配）。',
        '[原理] dma-buf 的用户态 mmap 通常是 VM_PFNMAP / VM_IO 特殊映射，Linux 不会把它计入进程 VmRSS 的匿名页或文件页；要统计真实 DMA 物理占用，应查 /sys/kernel/debug/dma_buf/bufinfo 或 dmabuf heap 统计（原理说明，非本项目独立实测）。'
      ],
      answer: '单路 ~55.8 MiB、4 路 ~382 MiB 内核 DMA 缓冲上限；VmRSS 126.9 MiB 主要反映用户态匿名/文件映射页。',
      compare: '对照实测：M5 12h 平台期 VmRSS 恒定 126,948 KiB（124.0 MiB），FD 恒 179。'
    }
  ];

  // P0-5: Every symbol & line range verified directly against EdgeVision-RK/src/** and CMakeLists.txt
  const EV_SOURCE_GUIDE = [
    { path: 'src/capture/v4l2_camera.cpp', sym: 'V4l2Camera::grab() (L354) / HeldFrame (L427)', ask: '怎么用 aliasing shared_ptr + weak_ptr 保证帧归还 QBUF 时缓冲池仍存活且析构有序？' },
    { path: 'src/common/bounded_queue.hpp', sym: 'BoundedQueue::push() (L26) / pop() (L50)', ask: '为什么用 std::list::splice？如何在锁外析构被挤出的旧帧防止死锁？' },
    { path: 'src/common/thread_scheduling.cpp', sym: 'configure_current_thread() (L13)', ask: 'pthread_setaffinity_np 绑大核与 SCHED_FIFO 降级到 SCHED_OTHER 如何封装？' },
    { path: 'src/codec/mpp_encoder.cpp', sym: 'MppEncoder::open() (L68) / encode() (L151)', ask: '1N 如何零拷贝导入 V4L2 dma_fd 送入 MPP 硬编（CPU 降 89.7%）？' },
    { path: 'src/codec/mpp_decoder.cpp', sym: '~Impl() (L51) / output_group() (L59)', ask: '为什么先 api->reset() 再 mpp_destroy()？为什么缓冲没有设置 CACHABLE 标志？' },
    { path: 'src/preprocess/rga_processor.cpp', sym: 'letterbox_nv12_to_rgb() (L44) / crop_resize_nv12_to_rgb() (L194)', ask: 'RGA3 如何直吃 DMA-BUF 规避 CPU 转换与 uncached 整帧读？imcheck 失败怎么处理？' },
    { path: 'src/inference/rknn_detector.cpp', sym: 'RknnDetector::init() (L128) / init_from() (L148) / infer() (L427)', ask: '如何绑定输入 DMA-BUF、通过 rknn_mem_sync 绕开 outputs_get() 拷贝？' },
    { path: 'src/inference/npu_pool.cpp', sym: 'NpuPool::start() (L26) / submit() (L51) / pop() (L55) / stop() (L66) / process() (L80)', ask: '3 个 worker 如何通过 rknn_dup_context 共享权重并有序停机排空？' },
    { path: 'src/inference/reorder_buffer.cpp', sym: 'ReorderBuffer::advance() (L71)', ask: '多核乱序完成时怎么用 std::map + 滑动窗口保序且防止丢帧死等？' },
    { path: 'src/kernels/neon_postprocess.cpp', sym: 'native_index() (L57) / compute_i8_cutoff() (L73)', ask: 'NC1HWC2 索引怎么算？为什么标量跨步读反而比拷贝更慢？' },
    { path: 'src/kernels/opencl_mask_gemm.cpp', sym: 'fstat_dmabuf_id() (L294) / LruDmabufCache (L323)', ask: '为什么不能用裸 fd 当缓存 key？冷导入与稳态差多少？' },
    { path: 'src/kernels/vector_index.cpp', sym: 'dot_neon_i8() (L225) / VectorSearchPool (L460)', ask: 'vdotq_s32 四路展开如何逼近 4×A76 的 25 GB/s LPDDR4X 峰值？' },
    { path: 'src/ipc/dmabuf_ipc.cpp', sym: 'send_frame_fd() (L53) / recv_frame_fd() (L82)', ask: 'AF_UNIX SCM_RIGHTS + MSG_CMSG_CLOEXEC + DMA_BUF_IOCTL_SYNC 怎样保证跨进程零拷贝安全？' },
    { path: 'src/probe/flight_recorder.cpp', sym: 'FlightRecorder::record() (L183)', ask: 'CAS 抢占奇数写态 + 6×atomic<uint64_t> 如何解决 TSan 抓到的回绕 data race？' },
    { path: 'src/gateway/gateway_config.cpp', sym: 'load_gateway_config() (L154)', ask: 'YAML 配置如何加载与校验，避免运行时静默错配？' },
    { path: 'src/gateway/frame_lease_pool.cpp', sym: 'try_acquire() (L15) / release() (L35) / release_all() (L52)', ask: '为什么限制容量 16 且在 mutex 外 drop shared_ptr？' },
    { path: 'src/gateway/event_engine.cpp', sym: 'EventEngine::update() (L113) / line_count() (L182)', ask: '入侵/徘徊/越线三种规则如何判定？为什么会出现 ID 切换误报？' },
    { path: 'src/gateway/event_dispatcher.cpp', sym: 'submit() (L82) / sender_loop() (L117) / ack_loop() (L173)', ask: '异步发送线程与 ACK 回收线程如何解耦，异常断连时租约怎么释放？' },
    { path: 'src/gateway/multimodal_worker.cpp', sym: 'run_multimodal_worker() (L165)', ask: '子进程为何先 RGA 裁剪 ROI 再立即发送 LeaseReleaseAck 才跑 CLIP？' },
    { path: 'src/gateway/event_store.cpp', sym: 'EventStore::init() (L137) / append() (L145) / search_by_embedding() (L172)', ask: '事件 JSONL 落盘与向量索引 top_k 查询如何协同？' },
    { path: 'src/tracking/byte_tracker.cpp', sym: 'ByteTracker::update() (L222)', ask: '高/低分框两阶段关联与卡尔曼预测如何避免遮挡断轨？' },
    { path: 'src/output/mqtt_client.cpp', sym: 'connect() (L169) / publish() (L203) / service() (L215)', ask: '非阻塞 connect + keepalive PINGREQ/PINGRESP + QoS 0 取舍如何实现？' },
    { path: 'src/output/osd_drawer.cpp', sym: 'OsdDrawer::draw() (L202)', ask: '如何在 NV12 原地绘制检测框与文字且不破坏参考帧？' },
    { path: 'src/gateway/gateway_runner.cpp', sym: 'run_gateway_from_config() (L230) / dump_open_fds() (L78)', ask: '9 段延迟怎么打点？sigtimedwait 优雅退出与 FD 快照怎么核对？' },
    { path: 'CMakeLists.txt', sym: 'EV_ENABLE_ASAN/TSAN (L25-L38) / RPATH (L159-L265) / add_test (L273-L361)', ask: '19 库/31 目标如何分层？如何隔离 RKNN/RKLLM 运行时不碰系统库？' }
  ];

  // Stage 4.1: 4 verified end-to-end call chains
  const EV_CALL_CHAINS = [
    {
      id: 'cc1',
      title: '主视觉流水线（M12 单命令网关 1 帧完整生命周期）',
      desc: '从 H.264 packet 送入解码器，一路追到 RTSP 推流与 MQTT/事件出口。',
      steps: [
        { loc: 'src/gateway/gateway_runner.cpp:run_gateway_from_config():230-260', data: 'YAML → GatewayConfig', own: '栈对象 cfg；sigprocmask 阻塞 SIGINT/SIGTERM', risk: '未屏蔽 SIGPIPE 会因 RTSP/MQTT 断连直接杀进程' },
        { loc: 'src/codec/mpp_decoder.cpp:output_group():59-78', data: 'H.264 Annex-B → 1920×1088 NV12 DMA-BUF', own: 'MPP DRM BufferGroup (buf_limit=12)', risk: '析构顺序错或未调 api->reset() 在 MPP 1.5.0 会崩溃' },
        { loc: 'src/inference/npu_pool.cpp:submit():51 / process():80-90', data: 'shared_ptr<const FrameBuffer>', own: 'BoundedQueue 锁外转移，worker 线程持有', risk: 'queue 满队若在 mutex 内析构旧帧会死锁' },
        { loc: 'src/preprocess/rga_processor.cpp:crop_resize_nv12_to_rgb():194-230', data: 'NV12 dma_fd → RGB888', own: '零拷贝直吃 fd（imcheck 校验）', risk: 'stride 未 16px 对齐或奇数 ROI 触发 RGA 报错' },
        { loc: 'src/inference/rknn_detector.cpp:infer():427-443', data: 'RGB → 6-out NC1HWC2 INT8 张量', own: '每核独立 uncached-dma32 输入，共享只读权重', risk: 'Cacheable GEM 未 flush 导致 H1 脏缓存行' },
        { loc: 'src/inference/reorder_buffer.cpp:advance():71-91', data: '乱序 InferenceResult → 有序 frame_id', own: 'std::map<uint64_t, Result> 暂存', risk: 'window 太小误跳过，太大撑爆上游 DRM 槽位' },
        { loc: 'src/tracking/byte_tracker.cpp:update():222-284', data: 'Detection[] → TrackedObject[]', own: '内部 Kalman 状态维护 track_id', risk: '遮挡或低分阈值过严引发 ID 切换' },
        { loc: 'src/output/osd_drawer.cpp:draw():202-208', data: 'NV12 (RGA3 copy_nv12 副本) + 检测框', own: '保护解码参考面不被涂改', risk: '直接写 MPP 参考帧会污染后续 P 帧解码' },
        { loc: 'src/codec/mpp_encoder.cpp:encode():151-175', data: 'NV12 dma_fd → H.264 Annex-B', own: 'MPP_BUFFER_TYPE_EXT_DMA 零拷贝导入', risk: 'hor_stride/ver_stride 不匹配会直接报错' }
      ]
    },
    {
      id: 'cc2',
      title: 'M12 事件异步多模态链路（规则触发 → 零拷贝 IPC → 检索入库）',
      desc: '主进程绝不被 VLM/CLIP 阻塞，子进程裁剪完 ROI 立刻归还 DMA-BUF 租约。',
      steps: [
        { loc: 'src/gateway/event_engine.cpp:update():113-180', data: 'TrackedObject[] → GatewayEvent[]', own: '值语义事件列表，维护 (track_id, rule_idx)', risk: '仅按 track_id 去抖，ID 切换会触发重复入侵误报' },
        { loc: 'src/gateway/frame_lease_pool.cpp:try_acquire():15-33', data: 'shared_ptr<const FrameBuffer> → lease_id', own: '池容量 16，锁内仅插 map', risk: '池满直接丢事件（exhausted_drops_++）不拖慢主路' },
        { loc: 'src/gateway/event_dispatcher.cpp:submit():82-115 / sender_loop():117-170', data: 'FrameIpcHeader + dma_fd + EventIpcPayload', own: '主队列局部 ref 立即 reset，靠 lease_pool 保活', risk: 'send 失败必须立刻 release(lease_id) 防泄漏' },
        { loc: 'src/ipc/dmabuf_ipc.cpp:send_frame_fd():53-80 / recv_frame_fd():82-100', data: 'AF_UNIX SCM_RIGHTS 控制消息', own: '内核为子进程分配新 fd 指向同一 dma_buf', risk: '忘记 MSG_CMSG_CLOEXEC 或传裸整数 fd 会失效' },
        { loc: 'src/gateway/multimodal_worker.cpp:run_multimodal_worker():334-385', data: 'dma_fd → RGA3 ROI 224×224 RGB → LeaseReleaseAck', own: '裁剪完成立即 dma_fd.reset() 并回 ACK', risk: '如果等 CLIP/LLM 算完再回 ACK 会占死主路解码池' },
        { loc: 'src/gateway/event_dispatcher.cpp:ack_loop():173-185', data: 'LeaseReleaseAck → release(lease_id)', own: '锁外 dropped.reset() 归还 MPP 缓冲', risk: '子进程崩死需靠 EOF/stop 调 release_all()' },
        { loc: 'src/gateway/event_store.cpp:append():145-158 / search_by_embedding():172-194', data: 'StoredEvent + 512D embedding', own: 'JSONL 追加落盘 + VectorIndex 索引', risk: '锁内做全库扫描高并发时查询阻塞入库' }
      ]
    },
    {
      id: 'cc3',
      title: 'SIGINT 优雅退出至零泄漏链路',
      desc: '验证长测退出时线程、队列、DRM 缓冲组、共享内存与 FD 严格按逆序回收。',
      steps: [
        { loc: 'src/gateway/gateway_runner.cpp:run_gateway_from_config():233-243', data: 'sigset_t (SIGINT/SIGTERM)', own: 'pthread_sigmask 阻塞信号由专门循环 sigtimedwait', risk: '在异步信号处理函数里调 mutex/malloc 会死锁' },
        { loc: 'src/inference/npu_pool.cpp:stop():66-78', data: 'accepting_=false', own: 'input_.stop() 唤醒 → worker join → processors_={} → output_.close()', risk: '先销毁 context 再 join worker 会 use-after-free' },
        { loc: 'src/gateway/frame_lease_pool.cpp:release_all():52-67', data: 'active_ 全部搬至 dropped', own: '解锁后 dropped.clear() 批量释帧', risk: '子进程残留 lease 未还时必须靠 release_all() 兜底' },
        { loc: 'src/codec/mpp_decoder.cpp:~Impl():51-57', data: 'MppCtx + BufferGroup', own: '先 api->reset(context) 再 mpp_destroy()', risk: 'MPP 1.5.0 跳过 reset 会触发停止线程通知崩溃' },
        { loc: 'src/gateway/gateway_runner.cpp:dump_open_fds():78-100 / L741-826', data: 'recorder.close(true) + munmap + FD 快照', own: 'unlink POSIX shm /ev_gateway_trace', risk: '残留 /dev/shm/ev_* 会影响下次启动或误判泄漏' }
      ]
    },
    {
      id: 'cc4',
      title: 'FlightRecorder 无锁写入 → Perfetto 全栈可视化链路',
      desc: '热路径零堆分配、零锁记录纳秒级时间轴，离线导出 chrome/perfetto trace。',
      steps: [
        { loc: 'src/probe/flight_recorder.cpp:record():183-209', data: 'TraceEvent (48B → 6×uint64_t)', own: 'write_idx fetch_add → CAS 抢奇数 write_seq → release 写偶数 commit_seq', risk: '回绕时若无 CAS 独占，TSan 会抓到双写 data race' },
        { loc: 'src/probe/soc_probe.cpp (timerfd + epoll)', data: 'NPU/DMC 50 Hz, /proc/stat 5 Hz', own: 'slow_div=10 分频降 CPU 至 0.7332%', risk: '全节点 50 Hz 时 /proc/stat (220.1 µs) 占 91% 开销' },
        { loc: 'src/probe/flight_recorder.cpp:dump_jsonl():320', data: 'POSIX shm → JSONL', own: '读端校验前后 seq 一致防撕裂', risk: '高频写入下容量 8192 过小会导致环形覆盖' },
        { loc: 'tools/to_perfetto.py:LINE_RE / SWITCH_COMPACT_RE (L27-L44)', data: 'JSONL + ftrace → Perfetto JSON', own: '合并用户态 span 与内核 sched_switch', risk: '注意 M11 B4 发现 JSON 导出曾截断至 40k/94k 条事件，精密统计须直接解析全量 ftrace' }
      ]
    }
  ];

  // Stage 4.2: 44-term Glossary
  const EV_GLOSSARY = [
    { term: 'NC1HWC2', def: 'RKNN NPU 原生 5D 分块通道排布（如 C2=16/32），减少硬件访存跨步。', topic: 't4', pitfall: '按 NCHW 下标直读或标量跨步解包会严重拖慢 CPU。' },
    { term: 'DPB', def: 'Decoded Picture Buffer，H.264 解码参考帧缓冲池。', topic: 't7', pitfall: '直接原地修改 DPB 参考帧会污染后续 P 帧导致花屏拖影。' },
    { term: 'CMA', def: 'Contiguous Memory Allocator，内核连续物理内存分配器，供 VPU/ISP/NPU 使用。', topic: 't1', pitfall: 'CMA 池大小有限，队列过深锁死在途帧会触发分配失败。' },
    { term: 'IOMMU', def: '输入输出内存管理单元，把非连续物理页映射成硬件可见的连续虚拟地址。', topic: 't2', pitfall: '有 IOMMU 时 RGA/NPU 可直吃散页，但仍需关注 Cache 一致性。' },
    { term: 'vb2', def: 'Linux V4L2 videobuf2 框架，管理摄像头缓冲申请、出队、入队与 DMA 导出。', topic: 't1', pitfall: '停流或关闭前必须确保所有导出的帧都已 QBUF 归还。' },
    { term: 'EXPBUF', def: 'VIDIOC_EXPBUF ioctl，把 V4L2 内核缓冲导出为可跨硬件/跨进程传递的 dma_fd。', topic: 't1', pitfall: '每个 buffer index 只需导出一次，并在池析构时统一 close。' },
    { term: 'MPLANE', def: 'V4L2 多平面视频接口（rkisp 常用），支持分离或打包存放 Y/UV 平面。', topic: 't1', pitfall: 'NV12 在 rkisp 下可能表现为 num_planes=1 且带非零 data_offset。' },
    { term: 'uncached / cacheable', def: 'DMA-BUF 是否启用 CPU Cache 映射；uncached 免 flush 但 CPU 读极慢。', topic: 't2', pitfall: 'M11 实测 uncached NV12 CPU 顺序读仅 1.355 GB/s。' },
    { term: 'IO-coherent', def: '硬件总线级 Cache 一致性（DMA 读写自动嗅探 CPU Cache）。', topic: 't2', pitfall: 'RK3588 NPU 非 IO-coherent，Cacheable 缓冲不 sync 就会读到脏行。' },
    { term: 'DMA_BUF_IOCTL_SYNC', def: 'Linux 对 dma-buf 进行 CPU 读写前后 Cache 同步（START/END + READ/WRITE）的标准 ioctl。', topic: 't2', pitfall: '不配对调用 START/END 可能导致写回丢失或读到旧数据。' },
    { term: 'rknn_dup_context', def: 'RKNN API，从主上下文派生共享只读权重但独立运行状态的新推理上下文。', topic: 't3', pitfall: '副实例必须用 shared_ptr 保活主实例权重，防析构顺序崩溃。' },
    { term: 'DFL', def: 'Distribution Focal Loss，YOLOv8 用 16 槽离散分布期望来回归检测框边界。', topic: 't4', pitfall: 'softmax 指数运算前需减最大值保证数值稳定。' },
    { term: 'NMS', def: 'Non-Maximum Suppression，按 IoU 抑制同一目标的重复检测框。', topic: 't4', pitfall: '跨类别 NMS 会误删重叠的不同类目标（如骑车的人和自行车）。' },
    { term: 'PTQ', def: 'Post-Training Quantization，无需重训、仅用少量校准集计算缩放因子和零点的量化方式。', topic: 't4', pitfall: '校准集必须与评测集严格零重叠（M6/M11 校验 sha256/image_id=0）。' },
    { term: 'per-channel', def: '对卷积权重每个输出通道独立计算量化 scale/zp，比 per-tensor 精度更稳。', topic: 't4', pitfall: '激活张量通常仍是 per-tensor，异常值仍会被拉宽量程。' },
    { term: 'Holm-Bonferroni', def: '多重假设检验的逐步校正法，控制多策略对比时的假阳性率。', topic: 't8', pitfall: '单次对比看到改善不能直接宣称显著，M11 正是借此推翻 policy_c。' },
    { term: 'Bootstrap CI', def: '有放回重采样估算指标置信区间（M11 CLIP 1k 做了 10,000 次）。', topic: 't8', pitfall: '置信区间大幅重叠时不能声称两个模型谁显著更好。' },
    { term: 'EWMA', def: '指数加权移动平均，用于平滑实时推理延迟作为调度反馈。', topic: 't8', pitfall: '响应有滞后，不能替代硬核隔离防止不可抢占 NPU 碰撞。' },
    { term: 'miss25', def: '单帧处理延迟超过 25 ms 预算的帧占比。', topic: 't8', pitfall: '必须明确算的是 infer_e2e 还是整条 pipe_e2e，不可混口径。' },
    { term: 'pipe_e2e', def: 'M12 主延迟指标：H.264 packet 送入解码器 → 推流发送完成的壁钟耗时。', topic: 't9', pitfall: '受 -bf 0 帧周期（60 FPS≈16.67 ms）下限约束。' },
    { term: 'infer_e2e', def: '预处理 + NPU 推理 + 后处理子指标，仅用于分段诊断与 EWMA 反馈。', topic: 't8', pitfall: '不能拿 infer_e2e 替代整链路 pipe_e2e。' },
    { term: 'SCM_RIGHTS', def: 'AF_UNIX 控制消息机制，让内核在接收进程创建指向同一内核 file 的新 fd。', topic: 't6', pitfall: '裸 fd 整数直接写进共享内存或管道对另一进程毫无意义。' },
    { term: 'seqlock', def: '顺序锁：写者递增奇数写态、完结写偶数；读者前后对比一致才采用数据。', topic: 't6', pitfall: '多写者场景必须先用 CAS 独占槽位，否则出现 data race。' },
    { term: 'false sharing', def: '伪共享：不同线程频繁修改同一 64B 缓存行里的独立变量导致乒乓失效。', topic: 't6', pitfall: 'FlightRecorder 槽位和计数用 alignas(64) 隔离。' },
    { term: 'SCHED_FIFO', def: 'Linux 实时先进先出调度策略，高优先级线程可抢占普通 SCHED_OTHER 线程。', topic: 't7', pitfall: '需要 CAP_SYS_NICE/root，否则 EPERM；无界忙等会饿死系统。' },
    { term: 'Roofline', def: '用算术强度区分算力受限与访存受限的性能分析模型。', topic: 't8', pitfall: '算带宽必须用硬件 DMC 计数器，拿模型文件大小除时间易误判。' },
    { term: 'VM_PFNMAP / VM_IO', def: '内核特殊映射标志，映射的设备/DMA 页不计入普通进程 VmRSS 匿名/文件页。', topic: 't1', pitfall: '因此排查端侧内存只看 VmRSS 会严重低估 DMA 占用。' },
    { term: 'hor_stride / ver_stride', def: '硬件要求的每行/每列对齐跨步（RK3588 MPP 常见 16px 对齐，1080→1088）。', topic: 't7', pitfall: '拿可见高 1080 算 UV 起点会少算 15,360 B 导致下半屏偏色。' },
    { term: 'RGA3', def: '瑞芯微 2D 硬件图形加速引擎，支持 NV12↔RGB、缩放、裁剪与拷贝。', topic: 't2', pitfall: 'ROI 坐标/宽高需满足偶数及最小 16px 约束，失败应打错误码日志。' },
    { term: 'MPP', def: 'Rockchip Media Process Platform，硬件 H.264/H.265 编解码库。', topic: 't7', pitfall: '板端 MPP 1.5.0 销毁前必须先 api->reset(context)。' },
    { term: 'ByteTrack', def: '利用高分框与低分框两阶段匈牙利/代价矩阵关联的多目标跟踪器。', topic: 't9', pitfall: '遮挡恢复仍依赖 track_buffer 和 Kalman 预测，短时断轨会换 ID。' },
    { term: 'Kalman Filter', def: '根据历史状态与观测噪声估计目标下一帧位置和速度的线性滤波器。', topic: 't9', pitfall: '剧烈镜头抖动或帧率骤降时预测框会漂移。' },
    { term: 'BPE Tokenizer', def: 'Byte-Pair Encoding 子词分词器，将文本查询转为 CLIP 文本塔输入 token id。', topic: 't9', pitfall: '必须与训练时 vocab.json/merges.txt 一致，否则语义完全错位。' },
    { term: 'FrameLeasePool', def: 'M12 定容（16）DMA-BUF 租约池，主进程先借出保活，子进程裁剪完立即回 ACK 释放。', topic: 't9', pitfall: '不设上限或延迟归还会把主路 MPP 解码池耗尽卡死。' },
    { term: 'EventEngine', def: '根据轨迹足点与几何关系判定入侵/徘徊/越线的规则引擎。', topic: 't9', pitfall: '按 (track_id, rule) 去抖无法抑制检测框抖动导致的 ID 切换误报。' },
    { term: 'ASan / LSan', def: 'AddressSanitizer / LeakSanitizer，运行时检测越界、UAF、栈溢出与内存泄漏。', topic: 't10', pitfall: '和 TSan 不能在同一构建目录同时开启（CMakeLists 显式拦截）。' },
    { term: 'TSan', def: 'ThreadSanitizer，检测多线程数据竞争与锁序问题。', topic: 't10', pitfall: '闭源 libmali.so.1 未插桩，退出线程泄漏需配 tsan_mali.supp。' },
    { term: 'RPATH', def: 'ELF 可执行文件内嵌的动态库搜索路径，用于隔离加载指定版本的 .so。', topic: 't10', pitfall: '本项目借此加载 v2.3.2 librknnrt 和 v1.2.1 librkllmrt，不动系统库。' },
    { term: 'devfreq', def: 'Linux 设备动态调频框架，控制 RK3588 NPU/DMC/GPU 工作频率与调频策略。', topic: 't8', pitfall: '压测锁频后必须测前保存、测后逐字节恢复，避免污染后续实验。' },
    { term: 'DMC', def: 'Dynamic Memory Controller，提供 LPDDR4X 实际带宽利用率计数器（dmc/load）。', topic: 't8', pitfall: '采样频率太低（如 5 Hz）会漏掉短窗峰值，M11 用 100 Hz。' },
    { term: 'ftrace', def: 'Linux 内核级追踪设施（sched_switch/sched_wakeup），用于还原线程等待真相。', topic: 't8', pitfall: 'Perfetto JSON 转换可能截断大日志，定量统计需扫原始全量文件。' },
    { term: 'setsid', def: '创建新会话脱离控制终端，确保 12h 长测在 SSH 断开后继续独立运行。', topic: 't10', pitfall: '必须配合明确的 SIGINT 退出钩子与 PID 记录方便回收。' },
    { term: 'MSG_NOSIGNAL', def: 'send/sendmsg 标志，对端断开时不向进程发送 SIGPIPE 而是返回 EPIPE。', topic: 't9', pitfall: '网络客户端（MQTT/RTSP）若不加且未忽略 SIGPIPE 会直接崩溃。' },
    { term: 'Aliasing shared_ptr', def: 'std::shared_ptr 别名构造：共享控制块所有权，但解引用指向成员子对象。', topic: 't1', pitfall: 'HeldFrame 内 pool 必须声明在 frame 前，保证先 QBUF 再释 pool。' }
  ];

  // Stage 4.5: Retro & Next Steps
  const EV_RETRO_DATA = {
    pending: [
      {
        title: 'B1 · 1-core .rkllm 隔离共部署（当前 BLOCKED）',
        whyNotDone: '当前仅具备板端 aarch64 环境，缺少 x86_64 RKLLM-Toolkit 编译机重导出 1-core 权重。',
        howToDo: '在 x86_64 主机用 release-v1.2.1 重导出单核模型（npu_core_num=1），绑定 Core 2 与主路 Core 0/1 彻底物理隔离。',
        expectedGain: '理论上消除 3-core .rkllm 与主路 Core 0/1 不可抢占队列碰撞，压低共部署 miss25%。',
        risk: '单核 LLM decode 吞吐会下降，需重测 tok/s 与预填充延迟权衡。'
      },
      {
        title: 'A6 · RKNN Toolkit 版本差异拆解（当前 SKIPPED）',
        whyNotDone: 'M6 测得 INT8 37.498%（v1.5.0）vs M11 37.345%（v2.3.2），因时间与板端资源未逐层导出比对。',
        howToDo: '使用同一份 20 张校准集和 500 张评测集分别在 v1.5.0 与 v2.3.2 做逐层 cosine 对比。',
        expectedGain: '明确 −0.1532 pp 差异来自量化算法调整还是算子融合变化。',
        risk: '需额外保留旧版环境，工程收益低于核心链路优化。'
      },
      {
        title: 'M12 规则引擎跨 ID 空间去抖',
        whyNotDone: '当前 EventEngine 仅按 (track_id, rule_idx) 去抖，验收视频 4 次入侵误报源于 ID 切换和目标靠近边界框抖动。',
        howToDo: '在规则层增加同类别 IoU/中心点距离冷却窗与最短连续驻留帧数（如 N=3）。',
        expectedGain: '显著抑制边界闪烁和短暂遮挡引发的重复入侵告警。',
        risk: '过高驻留阈值会略增告警首帧触发延迟。'
      },
      {
        title: 'M12 延迟统计无界 vector 改定长环形缓冲',
        whyNotDone: '[推断] 30m 长测 108,807 帧中 parent_rss 由 91.5 涨至 103.4 MiB（+11.9 MiB），怀疑与逐帧 push_back 的延迟 vector 有关，但未做对照剔除实验。',
        howToDo: '改为固定容量环形缓冲或 P2/HDR Histogram 流式分位估算后重跑 30 分钟长测。',
        expectedGain: '实现真正的 O(1) 常数内存遥测，消除长时跑测线性微涨。',
        risk: 'HDR Histogram 对极端尾延迟有轻微桶量化误差（通常 <1%）。'
      },
      {
        title: '3.917× 超线性加速锁频对照实验',
        whyNotDone: 'M3 仅记录了未锁频吞吐（30.404 → 119.087 FPS），未拆分流水线重叠与 DVFS 升频贡献。',
        howToDo: '锁定 NPU/DDR/CPU 频率后分别测串行单核、流水线单核和 3 核异步池，并用 ev_probe 记录频点曲线。',
        expectedGain: '把当前 [推断] 变成可量化归因的实测结论。',
        risk: '锁高频需关注短时温控，测后必须恢复 devfreq。'
      },
      {
        title: '真实 4 路摄像头 + 功耗计热稳定压测',
        whyNotDone: '手头只有 1 颗 IMX415 模组（M4/M5 为 1 真 + 3 回放），且缺少外接功率计记录整板瓦数/能效比（FPS/W）。',
        howToDo: '接入 4 路真机 RTSP/IPC 源 + INA226/USB 功率计连续跑 24 小时记录结温、频点与功耗。',
        expectedGain: '补齐量产级热设计和每路瓦数预算证据。',
        risk: '需要额外硬件投入。'
      },
      {
        title: 'CLIP 替换为原生端侧 VLM 或更高精度检索模型',
        whyNotDone: '10 条 0.5B LLM 抽样无新增有效信息且有幻觉（已默认关闭），524 项干扰检索 Top-1 仅 8.33%。',
        howToDo: '引入更强的轻量图文模型或做难负样本微调，并保持异步进程与租约隔离不变。',
        expectedGain: '提升开放词表检索召回与事件描述可用性。',
        risk: '增大模型占用与多模态端到端耗时。'
      }
    ],
    redesigns: [
      {
        title: '从第一天就统一测量口径与重复次数',
        detail: 'M8–M10 曾出现单次 60 s 实验（policy_c）、混帧来源基线（IPC）和 15 query 小样本（CLIP），导致 M11 花大量精力返工推翻。重做的话会在脚手架里固化：至少 n=5 重复、统一基线、区分 offline/replay/live、自动做 Bootstrap/Holm。'
      },
      {
        title: '评测视频与规则引擎早引入真机连续场景',
        detail: 'M12 基于 COCO 静态图合成视频，只能做回归验证，无法真实反映运动模糊、光照变化和连续遮挡下的 ByteTrack 断轨率。'
      },
      {
        title: '内置 HDR Histogram 与结构化指标 JSON 输出',
        detail: '既避免长测延迟 vector 线性增长，也让所有基准脚本输出统一 schema，直接驱动回归对比和文档核验，杜绝手抄笔误（如 4.88 vs 4.804）。'
      }
    ]
  };

  global.EV_COUNTS = EV_COUNTS;
  global.EV_METRICS = EV_METRICS;
  global.EV_REDLINES = EV_REDLINES;
  global.EV_RESUME_BULLETS = EV_RESUME_BULLETS;
  global.EV_ROLE_STATEMENT = EV_ROLE_STATEMENT;
  global.EV_HAND_CALCS = EV_HAND_CALCS;
  global.EV_SOURCE_GUIDE = EV_SOURCE_GUIDE;
  global.EV_CALL_CHAINS = EV_CALL_CHAINS;
  global.EV_GLOSSARY = EV_GLOSSARY;
  global.EV_RETRO_DATA = EV_RETRO_DATA;
})(typeof window !== 'undefined' ? window : globalThis);
