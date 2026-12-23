# M11 R1–R3 复核 + Part B 审计 + M12 中途状态检查

- 审计对象：工作区未提交改动（基于 `5024480`），`docs/BENCHMARK_M11_M12.md` §1–§2，`docs/M11_RECHECK_AND_CLOSEOUT_NOTES.md`，`docs/M12_MULTIMODAL_GATEWAY_NOTES.md`，`../outputs/m11/`，`../outputs/m12/`
- 审计时间：2026-12-23 21:00
- **流程问题**：执行方没有在“R1–R3 完成”和“Part B 完成”两个审计节点停下，直接做到了 M12，且在 M12 中途因额度耗尽中断。本次审计把 M12 视为**未提交审计的半成品**。

## 1. R1–R3 复核：✅ 通过（1 处小修）

| 项 | 状态 | 核查 |
| :--- | :---: | :--- |
| R1 IPC 口径 | ✅ | 补了全 Y 平面读、cold miss 路径、memcpy 分段计时；用 smaps 的 `io` 标志、`bufinfo` 中的 `exp_name=system-uncached` 和源码三重证据证明 MPP 输出是 uncached；解释了与 M9 差异的原因（帧来源从后 8 帧改为前 8 帧，并去掉了解码器并发干扰）；明确声明 109.79x 作废。结论“硬件消费者 26–324x、CPU 全读消费者仅 1.27–1.34x”是这轮最有价值的修正 |
| R2 A1 溯源 | ✅ | ONNX 与校准图 sha256 一致，差异归因到 toolkit/runtime 版本 1.5.0 → 2.3.2；M6 原始清单不在本机，已如实写明 |
| R3 A5 归因 | ⚠️ 小修 | `.rkllm` 二进制扫描（`RKRK` 段偏移、0.5B/1.5B 前缀差与 FP16 词表差的吻合）是扎实的证据。**但**“`1.565 + 0.012 + 激活/其他 ~0.047 ≈ 1.624`”里的 0.047 是倒推出来的残差，不是测量值，应改为“残差 0.047 GB/tok（未归因，可能来自激活读写、其他 master）”，不能写成“定量闭合” |

R1 引出一个新的工程结论：解码输出是 `system-uncached`，CPU 顺序读只有约 1.35 GB/s。M12 中凡是 CPU 读帧的路径（缩略图 JPEG、CLIP 预处理）都应改用 RGA 先缩放裁剪，或者为这类路径申请 cachable 缓冲。

## 2. Part B 审计

| 项 | 状态 | 结论 |
| :--- | :---: | :--- |
| 构建门禁 | ✅ | Release 16/16、ASan 16/16、TSan 7/7 |
| B1 LLM 单核 | ✅ BLOCKED（合理） | 已确认 `rkllm-toolkit` 只发布 x86_64 wheel，Mac arm64 和板端都无法运行，runtime 也没有 NPU core_mask 参数。脚本和 `policy_d_*` 已就绪，但**都没有运行过**，不能算完成 |
| B2 OpenCL dma-buf | ⚠️ 有正确性缺陷 | 见 B2-1、B2-2 |
| B3 多线程检索 | ⚠️ 需交叉验证 | 见 B3-1 |
| B4 trace 对齐 | ⚠️ 结论夸大 | 见 B4-1 |
| B5 CI | ⚠️ PARTIAL | workflow 从未在 GitHub runner 上跑过（没有 push），`cross-aarch64` job 也没验证。在板上跑了等价命令 16/16，只能算本地等价验证 |

### B2-1（必须修）dma-buf 导入缓存以 fd 号为 key
`opencl_mask_gemm.cpp` 中 `DmabufKey{fd, bytes, flags}` 用 **fd 整数**做缓存 key。fd 关闭后号码会被内核复用，新缓冲如果拿到同一个 fd 号且大小相同，就会命中旧的 `cl_mem`：GPU 会读写已释放或无关的内存，这是静默的数据错误，也可能是 use-after-free。bench 中缓冲固定不变，所以没暴露；M12 或任何 buffer 轮转场景都会触发。
修复：key 改为 `fstat(fd)` 得到的 `(st_dev, st_ino)`（dma-buf 每个对象有唯一 inode），或者在缓冲释放路径上显式调用 `release_dmabuf(fd)` 使缓存失效。缓存要设容量上限，并补单测：关闭 fd A，分配同大小缓冲 B 并拿到同一 fd 号，验证不会命中 A 的 `cl_mem`。

### B2-2 冷导入成本没报告
表中 `opencl_dmabuf` 是导入缓存命中后的稳态值。需要单独报告首次 `clImportMemoryARM` 的成本，与 R1-3 同一个原则。

### B3-1 25 GB/s 需要 DMC 交叉验证
4×A76 测到 23.9–25.3 GB/s（理论峰值的 85%）。这个数字有两层影响：① 它高于常见的 RK3588 CPU 带宽经验值，需要独立证据；② 它同时说明**系统 DRAM 并不是 LLM decode 的瓶颈**：LLM decode 实测 DRAM 流量只有 15.8 GB/s（A5），CPU 却能拉到 25 GB/s。M9 的“LPDDR4X 带宽墙”叙事要重新表述为“NPU 侧访存通路（AXI 端口、runtime 调度）把 decode 有效带宽限制在约 16 GB/s”。
要求：B3 的 4 线程配置复跑一次，同时以 100 Hz 采样 `dmc/load`（复用 A5 的 sampler），用 DMC 实测带宽核对 25 GB/s；然后在文档中把这条与 A5 的对比写成一段结论。

### B4-1 “93.1% 是 NPU 队列阻塞”的说法不成立
`D` 态 31.9 ms 包含了**正常的 NPU 推理等待**：线程在 `rknpu` ioctl 中睡眠等待作业完成，本来就处于 D 态。`solo_rt_2core` 中 `run_p50` 约 16.2 ms，所以第 701 帧的 31.9 ms 应拆成“约 16 ms 正常推理 + 约 16 ms 超出部分（与 LLM 的 NPU 争用或排队）”。结论“瓶颈不在 CPU 抢占”仍然成立（RUNNABLE 只有 0.28 ms），但“93.1% 来自队列阻塞”要改。
另外只有 n=1 个案例，而且合并时只取了 40,000/94,366 条内核事件。要求：对窗口内**所有** miss 帧统计 `NPU_Run − solo 基线 p50`（超额等待）与 `RUNNABLE` 时间的分布（p50/p90），用分布而不是单帧下结论；内核事件截断要在文档中注明。

## 3. M12 中途状态（未审计，供续做参考）

| 项 | 观察 | 问题 |
| :--- | :--- | :--- |
| C1 主链路 | 6out 模型（每个 context 6 个 native_out）、Core0/1、RTSP 1080p60 由 ffprobe 确认 | — |
| 延迟指标 | `pipe_miss25_pct=99.943%`，`pipe_e2e_p50=41.9 ms`；另行新增了 `infer_miss25=6.57%` | ⚠️ **口径被临时改了**：`infer_e2e = preprocess + infer`，不含 NpuPool 排队、跟踪、OSD、编码，和 M10/M11 `ev_qos_bench` 的 e2e 定义不一致，不能与 `policy_b` 的 29.5% 对比。必须给出全链路分段（解码器输出延迟 / 入池排队 / RGA / NPU / 后处理 / 跟踪+事件 / OSD / 编码）的 p50/p99，说明 41.9 ms 花在哪里。如果主要是 MPP 解码的 reorder 深度，就应改用低延迟解码配置（如 `MPP_DEC_SET_IMMEDIATE_OUT`），而不是换一个指标 |
| C3/C4 事件与多模态 | 24/24 个事件下发，0 丢弃，ack 24；`Event_Dispatch p50=38 µs` | 视觉-语言模型（VLM）不可用，退回 CLIP 打标 + Qwen2.5-0.5B（`c4_vlm_probe.log` 已记录原因），可接受。**但**样例描述基本是在复述 prompt 中的字段（“规则：intrusion… 目标类别：person… 视觉标签…”），LLM 每条耗时约 3.9 s，却没有带来信息增量。需要抽样 10 条做人工评估，或者干脆承认“模板描述 + CLIP 标签”就够用，把 LLM 降为可选 |
| C5 检索 | Top-1 66.7%，Top-5 91.7%（24 条 query） | ⚠️ 库里只有 24 个事件，Top-5 的随机基线约 21%，这个数字区分度很低。至少应在库中混入 ≥500 个干扰事件后再测 |
| C7 精度 | 召回 79.2%，误报 20.8%（入侵类误报 4 个） | 评测视频由 COCO 静态图合成，文档需注明“合成视频”。入侵类误报需要做归因 |
| C7 稳定性 | 进程内 `gateway_fds before=3 after=7`；30 min 长测没有输出 | ❌ FD 多了 4 个，notes 推测是单例，但没有证实。长测还没跑。用 `ls -l /proc/<pid>/fd` 在退出前快照，逐个定位 |
| 门禁 | Release 19/19、ASan 19/19、TSan 10/10 | ✅ |
| 文档 | `BENCHMARK_M11_M12.md` §3 仍为“待执行”，数据只写在 notes 里 | 续做时补齐 |

## 4. 放行结论

- **R1–R3**：通过（R3 残差措辞小修）。
- **Part B**：**不放行**。B2-1 是会带进 M12 的正确性缺陷，必须先修；B3-1、B4-1 需要补数据或修正表述；B1 保持 BLOCKED，等有 x86_64 环境再做。
- **M12**：继续做，但先修 B2-1，并把全链路延迟分段做清楚，再做长测。
