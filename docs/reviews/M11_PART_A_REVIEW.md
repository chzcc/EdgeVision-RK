# M11 Part A 审计（A1–A6 复测）

- 审计对象：工作区未提交改动（基于 `5024480`），`docs/BENCHMARK_M11_M12.md` §1，`../outputs/m11/*`
- 审计时间：2026-12-23
- **结论：有条件通过（CONDITIONAL PASS）**。数据真实、实验设计基本合格，A3 对 M10 结论的推翻尤其有价值；但 A1/A4/A5 各有一处表述或可追溯性问题，需在进入 Part B 前修正文档（R1–R3），不需要重跑板端长测。

## 1. 逐项结论

| 项 | 状态 | 审计核查 | 结论 |
| :--- | :---: | :--- | :--- |
| 构建门禁 | ✅ | `build_and_ctest.log`：Release `-Werror` 16/16、ASan 16/16、TSan 并发子集 7/7 | 符合 AGENTS.md |
| A1 6out mAP | ⚠️ | 两模型 `model_sha256` 不同（`56e77c73…` vs `003962c6…`），meta 中 `zero_copy_output` / `backend` 分别为 `false/auto` 与 `true/neon`，确为两条独立路径。我逐条比对 150,000 个检测：类别与顺序 0 差异，`max_score_diff=0`，`max_bbox_diff=1.83e-4 px` → mAP 到 1e-16 完全相同是合理的 | 结论成立；有措辞与追溯问题，见 R2 |
| A2 CLIP 1k | ✅ | 1000 查询 + bootstrap 10k；明确承认 M8 的 +6.67 pp 是噪声，`hybrid` 显著劣化 | 诚实且有价值 |
| A3 QoS n=5 | ✅ | 40 次运行按轮次交错（不是同模式连跑），能抵消温漂；`rt_dropped` 全为 0；温度 35–40 °C 无降频；devfreq 恢复和 shm 0 残留已核 | 结论成立：**M10 的 `policy_c_adaptive` 收益不显著（p=0.54），且显著降低 LLM 吞吐**。附带建议见 R4 |
| A4 IPC | ⚠️ | 代码核查发现口径问题，见 R1 | 数据有效，但需写清测量范围并解释与 M9 的差异 |
| A5 DMC 带宽 | ⚠️ | 采样窗口由 `DecodeWindowHook` 限定在首 token 到 FINISH 之间（仅 decode），实现正确 | 数值可信；归因段落有推测成分，见 R3 |
| A6 功耗 | ✅ SKIPPED | `power_sensor_probe.log` 证明板上没有 INA，fusb302 读数全为 0 | 正确跳过，未估算 |

## 2. 必须修正（进入 Part B 前）

### R1（A4）写清 IPC 测量范围，并解释与 M9 的差异
1. `touch_and_verify()` 在 `zerocopy_*` 与 `shm_memcpy` 三种模式下，消费端都**只读 2 个字节**（`y[0]` 和中心像素）。所以表中 `rtt` 衡量的是“帧所有权的传递成本”，而不是“消费端可用整帧数据的成本”。文档必须写明这一点。建议补一个可选变体 `--consumer-full-read`（消费端顺序读完整个 Y 平面），给出 CPU 消费者场景下的真实差距；下游是 RGA/NPU 硬件消费者时，现有口径成立。
2. 同一个 `zerocopy_scm_rights` 模式，M9 报 `rtt_p50=0.393 ms`，本次为 `0.062 ms`（6.3 倍差）；`tmpfs_jpeg` 平均 JPEG 从 `323.8 KB` 变为 `247.4 KB`。文档完全没有解释。需要说明 bench 代码变了什么（帧池固定 8 帧循环？CRC/页触达逻辑？帧来源？），并明确声明：**M9 的 `109.79x` 作废，以对 `shm_memcpy` 的 `49.5x`（逐帧传 fd）和 `363.8x`（缓存映射）为准**。
3. `zerocopy_cached_map` 的 8 个 cache miss 全部落在 warmup 里，正式统计中 `cache_misses=0`。请单独报告首次传 fd 并 mmap 的成本（miss 路径 p50），否则 0.008 ms 的数字容易被误读为常态成本。
4. `shm_memcpy` 拷 4 MB 耗时 3.077 ms，约 1.36 GB/s，远低于 A76 的 memcpy 带宽。请注明源缓冲（MPP 输出）是 cached 还是 uncached，以及 `DMA_BUF_SYNC_START` 的失效开销占多少（拆成 sync 和 memcpy 两段计时）。

### R2（A1）措辞与评测集追溯
1. 文档写的“各项 AP/AR 与 9-out 基线**逐比特一致**”不准确：检测框存在 ≤1.83e-4 px 的浮点差异，`score` 完全一致。应改为“检测框最大偏差 1.83e-4 px、分数差 0，COCOeval 指标在全部有效位上一致”。
2. 本次 9-out mAP 为 `37.345%`，M6 记录的 INT8 为 `37.498%`（差 −0.153 pp）。必须核对并写明：本次 `list_sha256=134e19f2…` 是否等于 M6 `eval-set-manifest` 中的列表哈希，`yolov8n_i8.rknn` 的 sha256 是否与 M6 相同，以及运行时（M6 为 `v1.5.0`，本次为 `v2.3.2`）。差异的原因要有证据，不能留空。
3. `post_p50 −43%` 同时混合了“6out 模型”“零拷贝输出”“NEON 后端”三个变量，请在表注中说明这是组合收益，而不是单个变量的效果。

### R3（A5）归因去掉推测，并显式修正 M9
1. 删除或标注为“未验证假设”：“部分高频访问权重/中间状态由片上 Cache/SRAM 承接”。1.6 GB/token 的流式访问不可能被 L3（3 MB）或 NPU SRAM 显著吸收。
2. 给出可验证的定量拆分：Qwen2.5-1.5B 的词表矩阵为 151936×1536 ≈ 233M 参数，FP16 存储时约 0.467 GB，INT8 约 0.233 GB；KV cache 读写量约为 28 层 × 2 × 256 × ~400 token × 2 B ≈ 11 MB/token。若能从 `.rkllm` 张量表（或 toolkit 导出日志）确认 embedding 的存储精度、lm_head 是否单独存放，就能把 0.42 GB/token 的差值落到实处。拿不到证据就写“推测”。
3. 写明方法局限：`dmc/load × 峰值带宽` 是基于 DFI 忙周期比的近似值，统计的是全部 master 的流量（含 CPU、解码器空闲流量），不是精确的字节计数。
4. 显式修正 M9：528 MHz 下“总线利用率 92.32%”应改为 DMC 实测 `72.5%`，1848 MHz 下 `67%` 应改为实测 `53.6%`；M9 中“`19.6–20.2 GB/s` 带宽硬墙”应改为“按文件大小估算的等效带宽，实测 DRAM 流量约 15.8 GB/s”。

## 3. 建议（不阻塞）

- **R4（A3）**：60 s 窗口内 `policy_b` 有 6 次 LLM 请求，而 `policy_c_*` 多为 5 次；每次 prefill 约 1 s，会独占 3 个 NPU 核，`miss25` 方差（±3.8–5.8 pp）很大一部分来自 prefill 次数和相位。B1 新增 `policy_d_*` 时建议：窗口延长到 120 s，或者把 `miss25` 按 prefill 与 decode 阶段分开统计。
- 一共做了 11 组 t 检验，没有做多重比较校正。关键结论的 p 值在 1e-4 到 1e-9 之间，Holm 校正后不变；`solo_rt` vs `solo_rt_2core` 的 `miss25`（p=0.078）本来就不显著，表述上没有问题，只需在文档注明“未校正，主要结论对 Holm 校正稳健”。
- `solo_rt_2core` 同时改了“核数”和“CPU 绑核 + FIFO”两个变量，它比 `solo_rt` 更好的结论只能归因于两者的组合，文档的表述已经正确。
- 本地 `../outputs/` 下没有 `edgevision-m6-part-a/`，`BENCHMARK_TEMPLATE.md` 中 M6 的证据链接在本机都是悬空的。请从板端或备份同步回来（R2-2 也需要它）。

## 4. 对已发布内容的连带影响（由 Antigravity Main 处理）

Part A 修正完成后，以下已发布结论需要更新：
- M10 “`policy_c_adaptive` 将 miss25 降低 4.7x，达到 18.993%”应改为：分区（`policy_b`）带来显著改善（89.5% → 29.5%），token 限流没有显著额外收益。涉及 `README.md`、`ROADMAP_SINGLE_BOARD.md`、`M10_*_NOTES.md`、`docs/site/*`。
- M9 的 `109.79x` 与 `92.32%`：见 R1-2 与 R3-4。
- M8 CLIP 的 `R@1 93.33%`：以 A2 的 1k 结果替换。
