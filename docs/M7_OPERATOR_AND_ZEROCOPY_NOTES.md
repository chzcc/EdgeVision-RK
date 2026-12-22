# M7 技术笔记：NC1HWC2 零拷贝输出、ARMv8.2 NEON 后处理与 Mali-G610 掩码计算

## 1. NC1HWC2 原生内存布局与字节寻址

NPU 输出张量以 `NC1HWC2` 格式直接写入硬件内存，未经过 `rknn_outputs_get` 的布局重排与类型转换。对于元素类型为 `T` 的张量，逻辑坐标 `(c, h, w)`（其中 `c1 = c / c2`、`c2_idx = c % c2`）的线性元素偏移与字节偏移为：

```text
elem_offset = (((c1 * H + h) * w_stride) + w) * c2 + c2_idx
byte_offset = elem_offset * sizeof(T)
```

- 必须使用硬件驱动返回的对齐步长 `w_stride` 与 `c2`，不能假设 `w_stride == W` 或通道无填充。
- RK3588 实测 YOLOv8n INT8 头部张量对齐形态：
  - `scores`（80 类）：填充至 `96` 通道，对应 `c1 = 6`（每块 `c2 = 16` 个元素，末块 16 个通道为 padding）。
  - `score_sum`（1 通道）：填充至 `32` 通道，对应 `c1 = 2`（含对齐填充）。

## 2. 为什么标量零拷贝反而变慢（16.717 ms vs 2.213 ms），NEON 如何压到 1.415 ms

在 [table_a_det.log](../../outputs/m7/table_a_det.log) 的 INT8 单核实测中：

| 方案 | `out_p50` (ms) | `post_p50` (ms) | `total_p50` (ms) |
| :--- | :---: | :---: | :---: |
| `outputs_get_default` | 3.131 | 2.213 | 24.773 |
| `zerocopy_nc1hwc2_scalar` | 0.185 | 16.717 | 37.188 |
| `zerocopy_nc1hwc2_neon` | 0.249 | 1.415 | 21.130 |

根因来自两件事的叠加：

1. **INT8 `ReduceSum` 预筛失效**：YOLOv8n 的 `score_sum` 将 80 个类别的量化分数求和。INT8 零点与量化噪声在 80 个低分通道上累加后越过阈值，导致 8400 个锚点中多达 `8036/8400`（`95.7%`）通过了 `score_sum` 预筛；而在同一模型结构的 FP16 版本下，只有 `51/8400`（`0.61%`）通过预筛。
2. **跨步离散读放大访存延迟**：`zerocopy_nc1hwc2_scalar` 对通过预筛的 8036 个像素逐类按 `NC1HWC2` 跨步读取 80 个标量字节。在绕过 `rknn_outputs_get`（`3.131 ms` 拷贝到紧凑 NCHW 缓存）的缓冲区上，大量离散读无法利用空间局部性与向量预取，把后处理拖慢到 `16.717 ms`。
3. **NEON 与后续 M8 方向**：`zerocopy_nc1hwc2_neon` 使用 `vld1q_s8` 一次加载单个 `(h, w)` 在某一 `c1` 块内的 16 个连续 `c2` 通道，配合 `vmaxvq_s8` 在寄存器内完成 16 通道最大值归约并快速跳过未达阈值的通道块，将 `post_p50` 压至 `1.415 ms`。这也指明了 M8 的优化点：在 ONNX 图层面把 `ReduceSum` 替换为 `ReduceMax`，从源头减少 INT8 预筛误放行。

## 3. DMA-BUF / RKNN 输出内存同步与 RAII 生命周期

- **Cache 一致性契约**：NPU 通过 DMA 写回结果后，CPU 读零拷贝缓冲区前必须调用 `rknn_mem_sync(ctx, mem, RKNN_MEMORY_SYNC_FROM_DEVICE)` 使对应区域的 CPU Cache 失效，避免读到旧缓存行。实测 INT8 seg 同步开销 `sync_p50 = 0.416 ms`，FP16 seg 为 `1.051 ms`（[table_b_seg.log](../../outputs/m7/table_b_seg.log)）。
- **RAII 封装**：输出张量内存通过 `rknn_create_mem` 分配并通过 `rknn_set_io_mem` 绑定至上下文；销毁顺序严格约束为先释放或解绑依赖该缓冲区的上下文/视图，再调用 `rknn_destroy_mem`。在 ASan/LSan（`detect_leaks=1`）下跑完 `det` 30 轮与 `seg` 20 轮（含 OpenCL 资源释放）均确认 0 内存泄漏（[asan_det.log](../../outputs/m7/asan_det.log)、[asan_seg.log](../../outputs/m7/asan_seg.log)）。

## 4. ARMv8.2 NEON 4×8 Tiled GEMM 与掩码二值化

YOLOv8n-seg 掩码合成在原型图（`32 × H_p × W_p`）与 `N` 个检测框掩码系数（`N × 32`）之间执行矩阵乘并做 Sigmoid + 阈值二值化：

- **4×8 分块加载与累加**：按空间维度 8 像素、目标维度 4 通道分块展开，提高 NEON 寄存器复用率，减少 `proto` 权重重复读取。
- **快速多项式 Sigmoid**：在向量寄存器内用分段有理/多项式逼近替代标量 `expf`，直接输出概率或与 `0.5`（logit `0.0`）对比，精度与标量参考一致（`cos=1.0000`, `iou=1.0000`，[table_b_seg.log](../../outputs/m7/table_b_seg.log)）。
- **硬件 FP16 转 FP32**：ARMv8.2-A 上使用 `vcvt_f32_f16` 直接将半精度输入转为单精度向量，消除标量解包开销。全图模式下 `N=30` 时 NEON 将耗时从标量 `57.7904 ms` 降至 `6.8327 ms`（`8.46x`）；裁剪至检测框 ROI 后进一步降至 `3.5588 ms`。

## 5. Mali-G610 `half4` OpenCL 与 UMA 拷贝拐点

基于 [table_b_seg.log](../../outputs/m7/table_b_seg.log)（INT8 基准）：

| 目标数 `N` | `neon full` (ms) | `opencl compute` (ms) | `opencl dispatch` (ms) | `opencl total` (ms) |
| :---: | :---: | :---: | :---: | :---: |
| 1 | 0.4567 | 0.1479 | 1.3118 | 1.4583 |
| 5 | 1.3046 | 0.6482 | 1.2564 | 1.8955 |
| 15 | 4.0441 | 2.1296 | 2.2374 | 4.3434 |
| 30 | 6.8327 | 4.3973 | 3.3004 | 7.7233 |

- **纯设备算力**：Mali-G610（`half4` 向量化，FP16 实测 `cos=1.0000`, `iou=0.9994–0.9996`）从 `N=1` 起纯 kernel 时间即低于 NEON full；在 `N=5` 时为 `0.648 ms` vs `1.305 ms`，在 `N=30` 时为 `4.397 ms` vs `6.833 ms`（相对标量 `57.790 ms` 加速 `13.1x`）。
- **UMA 调度拐点**：由于当前 OpenCL 通路仍经由 host `map/memcpy` 搬运输出掩码，随着 `N` 增大 `dispatch_p50` 从 `1.312 ms` 增至 `3.300 ms`，抵消了 GPU kernel 的算力优势，使 `opencl total`（`7.723 ms`）略慢于 `neon full`（`6.833 ms`）和 `neon roi`（`3.559 ms`）。
- **零拷贝演进路径**：通过 `cl_arm_import_memory_dma_buf` 直接将 NPU 的 `rknn_tensor_mem` DMA-BUF 或 RGA/OSD 目标缓冲导入 OpenCL `cl_mem`，即可消除 `3.300 ms` 的 `dispatch` 搬运开销，让端到端耗时接近纯设备时间。

## 6. 面试高频问答（基于 M7 实测数据）

1. **为什么零拷贝去掉了 `rknn_outputs_get`，标量解析反而让单核 INT8 从 24.77 ms 退化到 37.19 ms？**  
   `outputs_get` 花 `3.131 ms` 把数据整理成紧凑 NCHW，但随后只需 `2.213 ms` 遍历。零拷贝在 INT8 下因为 `score_sum` 预筛误放行了 `8036/8400`（`95.7%`）个格子，标量代码对非缓存友好的 `NC1HWC2` 做 80 通道跨步离散读，导致 `post_p50` 飙升到 `16.717 ms`。改用 NEON `vld1q_s8` 按 `c2=16` 连续块读取并用 `vmaxvq_s8` 过滤后，`post_p50` 降到 `1.415 ms`，整帧达到 `45.467 FPS`。
2. **为什么同一个模型在 FP16 下几乎没有遇到 `score_sum` 预筛失效？**  
   实测 `table_a_det.log` 显示，同一张图在 INT8 下 `after_sum=8036`，而在 FP16 下仅 `after_sum=51`（`0.61%`），最终 `after_conf` 分别是 `40` 和 `42`。FP16 动态范围大，没有 INT8 80 通道量化零点累积溢出的问题。
3. **3 核 NPU 池下零拷贝 + NEON 带来了多少真实收益？**  
   在 `table_a_pool.log`（INT8 `workers=3`）中，吞吐从 `132.506 FPS` 提升到 `152.482 FPS`（+15.1%），`frame_p99` 从 `27.208 ms` 降到 `24.349 ms`，更重要的是整机 CPU 占用从 `99.954%` 降到 `66.939%`（节省 33 个百分点），把 CPU 算力留给解码和后处理。
4. **在 1080P H.264 视频硬解 + RGA3 + NPU 全链路下，M7 实测指标是多少？**  
   `table_c_replay.log` 300 帧真实视频回放中，3 核 NPU 池配合零拷贝 NEON 达到 `135.354 FPS`（对比基线 `119.879 FPS`），`e2e_p50=21.600 ms`，`e2e_p99=26.621 ms`，CPU 占用由 `99.274%` 降至 `72.244%`。
5. **调用 `rknn_mem_sync(..., RKNN_MEMORY_SYNC_FROM_DEVICE)` 是必需的吗？开销多大？**  
   是必需的。NPU DMA 写入内存后不会自动令所有 CPU Cache 行失效，不调用 `sync` 会读到脏缓存。实测该同步耗时极低，`table_b_seg.log` 中 INT8 seg 为 `0.416 ms`，FP16 seg 为 `1.051 ms`。
6. **Mali-G610 OpenCL 用 `half4` 做掩码加速时精度损失有多少？**  
   与 CPU FP32 标量参考对比，在 `N=1..30` 区间内（INT8 与 FP16 两组模型），余弦相似度稳定为 `cos=1.0000`，二值化掩码 `iou=0.9991–0.9996`，满足检测分割需求。
7. **既然 GPU 在 `N=30` 时比 CPU 快，为什么当前生产默认还是 NEON ROI？**  
   `N=30` 时 GPU 纯 kernel 只要 `4.397 ms`（NEON full `6.833 ms`），但当前 OpenCL 路径的 `map/memcpy` 调度耗时达 `3.300 ms`，总耗时 `7.723 ms` 反而高于 `neon full` 和 `neon roi`（`3.559 ms`）。在接入 `cl_arm_import_memory_dma_buf` 消除拷贝前，ROI NEON 是端到端最优选择。
8. **31 张真实 COCO 图像的 Parity 校验如何避免“只在单张图上蒙对”？**  
   使用 31 张含多尺度/密集目标的 COCO 真实图片（INT8 共 161 个框、FP16 共 168 个框）跑端到端对比，结果数量偏差 `count_mismatches=0`，全局最小 IoU 均达到 `0.999998`，最大置信度差值 `0.0`，证明布局公式与量化反算完全等价。
