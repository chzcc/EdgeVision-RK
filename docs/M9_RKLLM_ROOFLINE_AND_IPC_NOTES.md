# M9 技术笔记：RKLLM 端侧大模型 Roofline 带宽墙建模与跨进程 DMA-BUF 零拷贝 IPC

## 1. 跨进程 `AF_UNIX` `SCM_RIGHTS` `dma-buf` 零拷贝 IPC

在边缘端“检测推理 + VLM 描述/告警服务”多进程隔离架构中，传统通过 `/tmp` 写 JPEG 再跨进程读取的方案会触发 CPU 色彩空间转换、软件压缩、文件系统读写和二次解码。M9 在 [dmabuf_ipc.hpp](../src/ipc/dmabuf_ipc.hpp) 与 [dmabuf_ipc.cpp](../src/ipc/dmabuf_ipc.cpp) 中实现了基于 `AF_UNIX` 辅助控制消息 `SCM_RIGHTS` 的零拷贝帧传递。

### 1.1 内核 `file` 表描述符传递与 `MSG_CMSG_CLOEXEC`

- **跨进程共享本质**：`send_frame_fd()` 通过 `sendmsg()` 在 `iovec` 中携带固定 64 字节 POD 头 `FrameIpcHeader`（`static_assert(sizeof(FrameIpcHeader) == 64)`），并在 `cmsg`（`SOL_SOCKET` / `SCM_RIGHTS`）中附带硬件解码器（`MppDecoder`）输出的 `dma_fd`。内核在接收端进程 `fd` 表中分配一个新描述符，并将其指向**同一个内核 `struct file`（及底层 `dma_buf` 对象）**，全程不复制 1080P NV12 像素缓冲区（`copied_bytes=0`）。
- **`CLOEXEC` 与流式防泄漏边界**：
  - 服务端监听/接收（`DmaBufIpcServer::listen` / `accept_client`）及客户端连接（`connect_dmabuf_ipc`）均设置 `SOCK_CLOEXEC`；
  - `recv_frame_fd()` 使用 `MSG_CMSG_CLOEXEC` 接收描述符，防止后续 `fork`/`exec` 意外继承句柄；若单条控制消息夹带额外 fd 或出现 `MSG_CTRUNC` 截断，立即逐个 `::close()` 回收，杜绝 fd 泄漏；对 `SOCK_STREAM` 短读场景则通过 `recv_all()` 补齐剩余字节并校验 `kFrameIpcMagic` / `kFrameIpcVersion`。

### 1.2 `DMA_BUF_IOCTL_SYNC` 缓存一致性与 `shared_ptr<FrameBuffer>` 跨进程生命周期

- **CPU/设备 Cache 一致性**：`MppDecoder` 经硬件写回的 NV12 帧位于 DMA-BUF 物理页，ARM Cortex-A76 缓存可能仍存有旧映射数据。消费者在 `mmap(PROT_READ, MAP_SHARED)` 访问 `virt_addr` 前后，通过 [dma_buf_sync.hpp](../src/common/dma_buf_sync.hpp) 的 `sync_dma_buf()` 调用 `ioctl(fd, DMA_BUF_IOCTL_SYNC, ...)`：读取前传 `DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ` 令 CPU Cache 失效，读取后传 `DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ` 结束同步。
- **跨进程所有权与释放**：`import_ipc_frame()` 将接收到的 `UnixFd` 接管进 [FrameBuffer](../src/common/frame_buffer.hpp)（`dma_fd` 与 `virt_addr`），并在 `release_cb` 中绑定 `::munmap(mapped, map_len)` 与 `::close(owned_fd)`，封装为 `std::shared_ptr<FrameBuffer>`。底层 `dma_buf` 物理内存由内核 `struct file` 引用计数托管——只要生产者或消费者任一方仍持有有效句柄，物理页就不会提前释放；当某一方的 `shared_ptr<FrameBuffer>` 析构归零时，仅释放本进程虚拟地址映射与本地 fd 槽位。

### 1.3 `ev_ipc_bench` 实测对比与 CRC32 校验分离设计

数据源：[ipc_dmabuf_bench.log](../../outputs/m9/ipc_dmabuf_bench.log)、[dmabuf_ipc_bench_main.cpp](../src/ipc/dmabuf_ipc_bench_main.cpp)（100 帧真实 1080P `coco_real_1080p.h264` 解码 NV12，`width=1920, height=1080, hor_stride=1920, ver_stride=1088, dma_bytes=4177920` B，`warmup=20`）：

| 传输方案 | `send_p50` (ms) | `rtt_p50` (ms) | `rtt_p99` (ms) | `copied_bytes` | `crc_mismatches` | 说明 |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `zerocopy_scm_rights` | **0.025** | **0.393** | **0.813** | 0 | 0 | 64B header + `SCM_RIGHTS` fd + `mmap` + `DMA_BUF_IOCTL_SYNC` |
| `tmpfs_jpeg` (`Q=90`) | — | 43.133 | 57.867 | 整帧 (`avg_jpg_kb=323.800`) | — | NV12→BGR→JPEG 编码→`/tmp` 读写→解码→灰度转换 |

- **RTT 加速比**：零拷贝方案将跨进程往返 `rtt_p50` 从 `43.133 ms` 压低至 `0.393 ms`（提速 **`109.790x`**），`rtt_p99` 从 `57.867 ms` 降至 `0.813 ms`。
- **为何将逐比特 CRC32 分离到 `warmup` 帧**：`sample_y_crc32()` 采用无查表、每字节 8 次位移掩码的朴素逐比特 CRC32 算法；在 1080P 像素采样上两端各自计算会引入毫秒级 CPU 开销。如果放在正式计时区间，CPU 计算耗时将彻底淹没仅 `0.393 ms` 的真实 IPC 传递与 `mmap` 延迟。因此 [dmabuf_ipc_bench_main.cpp](../src/ipc/dmabuf_ipc_bench_main.cpp) 在前 `warmup=20` 帧开启全校验确认 `crc_mismatches=0`，在正式 `100` 帧（`hdr.payload_crc32=0`）中仅执行 `DMA_BUF_IOCTL_SYNC` 与首字节/中心像素页触达，测出真实零拷贝通道开销。
- **Sanitizer 门禁**：单元测试 [test_dmabuf_ipc.cpp](../tests/test_dmabuf_ipc.cpp) 覆盖 `fork` 跨进程零拷贝共享、1000 轮收发 `/proc/self/fd` 计数核对以及 `AF_UNIX` 服务端/客户端路径，在 Release（`-Wall -Wextra -Werror`）、ASan+LSan 与 TSan 下均通过，0 FD 泄漏、0 内存泄漏、0 data race。

---

## 2. `librkllmrt` 隔离部署与 `W8A8` vs `W8A8_G128` 分组量化权衡

M9 通过 `EV_RKLLM_ROOT` 与 `RPATH` 将 `librkllmrt.so v1.2.1` 隔离安装于 `/home/cat/edgeinfer-ws/runtimes/rkllm`，系统 `/lib/librknnrt.so v1.5.0` 保持只读不变（SHA-256 前后核对一致，见 [devfreq-restore.log](../../outputs/m9/devfreq-restore.log)）。在 `DMC=1848 MHz, NPU=1000 MHz`（3 核 NPU、4 个 Cortex-A76 大核 `CPU [4, 5, 6, 7]`）下实测 [llm_models_matrix.csv](../../outputs/m9/llm_models_matrix.csv)：

| 模型 | `model_bytes` | `prefill_tokens` | `prefill_tok_s` | `ttft_ms` | `decode_tok_s` | `tpot_p50_ms` | `eff_bw_gbs` | `vm_hwm_mb` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen2.5-0.5b-w8a8` | 793,565,332 | 125 / 371 / 699 | 458.038 / 409.732 / 369.182 | 286.713 / 919.408 / 1910.182 | 21.424 / 20.529 / 20.065 | 47.451 / 49.332 / 49.641 | 17.002 / 16.291 / 15.923 | 1156.406 |
| `qwen2.5-0.5b-w8a8_g128` | 865,829,116 | 125 / 371 / 699 | 222.107 / 209.885 / 202.494 | 579.611 / 1782.904 / 3472.016 | 15.946 / 15.570 / 14.889 | 63.694 / 65.028 / 67.090 | 13.806 / 13.481 / 12.891 | 1228.367 |
| `qwen2.5-1.5b-w8a8` | 2,044,785,228 | 125 / 371 / 699 | 202.495 / 193.767 / 187.038 | 637.351 / 1933.926 / 3762.489 | 9.877 / 9.590 / 9.350 | 101.057 / 105.045 / 107.181 | 20.196 / 19.610 / 19.119 | 2539.426 |

**`W8A8` vs `W8A8_G128` 实测权衡**：
- **体积增幅**：每 128 个元素增加一组量化尺度/零点元数据，使 `0.5B` 模型文件体积增大 **`+9.11%`**（`793,565,332 -> 865,829,116` B），`vm_hwm_mb` 上升 `71.96 MiB`。
- **Prefill 吞吐几乎腰斩（`-45.15%..-51.51%`）**：`G128` 分组尺度打破了连续大块 INT8 矩阵乘累加流水，引入细粒度反量化/重定标操作，导致算力敏感的 Prefill 阶段吞吐从 `458.038 / 409.732 / 369.182 tok/s` 跌至 `222.107 / 209.885 / 202.494 tok/s`。
- **Decode 吞吐下降 `-24.16%..-25.80%`**：不仅静态读取体积多出 `9.11%`，分组重定标控制开销也拉低了实际有效带宽（`eff_bw_gbs` 从 `15.92–17.00 GB/s` 降至 `12.89–13.81 GB/s`），最终 Decode 吞吐从 `20.07–21.42 tok/s` 降至 `14.89–15.95 tok/s`。端侧小模型部署除非精度明显劣化，应优先选择 `W8A8`。

---

## 3. LPDDR4X Roofline 算术强度模型与 `DMC × NPU` 扫频归因

### 3.1 自回归 Decode 的访存瓶颈公式

在 batch=1 自回归 Decode 阶段，每生成 1 个 token 都必须将整套静态权重从 LPDDR4X 读入计算单元，每字节权重仅对应约 `2` 次乘加操作（算术强度 $I_{\text{decode}} \approx 2\text{ FLOPs/B}$），远低于 NPU 峰值算力与带宽之比（Roofline 拐点）。因此生成吞吐直接受限于有效内存带宽 $\text{BW}_{\text{eff}}$ 与单次搬运权重字节数之比：

$$\text{decode\_tok\_s} \approx \frac{\text{BW}_{\text{eff}}}{\text{model\_bytes}}$$

[llm_models_matrix.csv](../../outputs/m9/llm_models_matrix.csv) 与 [llm_roofline_sweep.csv](../../outputs/m9/llm_roofline_sweep.csv) 均证实了这一反比规律：
- `1.5B W8A8`（`2,044,785,228` B）相对 `0.5B W8A8`（`793,565,332` B）权重体积倍数为 **`2.58x`**（`2.577x`）。
- 在 `DMC=528 MHz, NPU=1000 MHz` 极度带宽受限工况下，`0.5B` 与 `1.5B` 的 `decode_tok_s` 之比为 **`2.42x`**（`9.232 / 3.814`）；在 `DMC=1848 MHz` 下为 **`2.17x–2.19x`**（`21.162 / 9.735` 与 `21.162 / 9.670`，`0.5B` 因算子更小、NPU 下发与 CPU 同步固定开销占比略高，有效带宽为 `16.794 GB/s`，略低于 `1.5B` 的 `19.774–19.905 GB/s`）。

### 3.2 `DMC × NPU` 受控交叉扫频结果

数据源：[llm_roofline_sweep.csv](../../outputs/m9/llm_roofline_sweep.csv)、[llm_roofline_sweep.log](../../outputs/m9/llm_roofline_sweep.log)（`prefill_tokens=371`, `gen_tokens=63`；按 64-bit LPDDR4X 理论峰值 `freq × 2 × 8 B`：`528 MHz -> 8.45 GB/s`, `1560 MHz -> 24.96 GB/s`, `1848 MHz -> 29.57 GB/s`）：

| 扫频配置 | `DMC` (MHz) | `NPU` (MHz) | `prefill_tok_s` | `decode_tok_s` | `eff_bw_gbs` | 理论峰值 (GB/s) | 带宽利用率 | 状态归因 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `1.5B W8A8` | 528 | 1000 | 88.160 | 3.814 | 7.799 | 8.45 | **92.32%** | 极度带宽受限，总线打满 |
| `1.5B W8A8` | 1560 | 1000 | 180.842 | 8.617 | 17.620 | 24.96 | 70.59% | 带宽随 DMC 近线性扩展 |
| `1.5B W8A8` (DMC 组) | 1848 | 1000 | 198.648 | 9.670 | 19.774 | 29.57 | 66.88% | 逼近系统带宽硬墙 |
| `1.5B W8A8` | 1848 | 300 | 133.489 | 5.825 | 11.910 | 29.57 | 40.28% | **算力受限**（NPU 降频回落） |
| `1.5B W8A8` | 1848 | 700 | 195.061 | 9.587 | 19.604 | 29.57 | 66.30% | 已触及带宽饱和 |
| `1.5B W8A8` (NPU 组) | 1848 | 1000 | 194.070 | 9.735 | 19.905 | 29.57 | 67.32% | NPU 提频无增益（带宽墙） |
| `0.5B W8A8` | 528 | 1000 | 211.120 | 9.232 | 7.326 | 8.45 | **86.72%** | 带宽受限 |
| `0.5B W8A8` | 1848 | 1000 | 445.580 | 21.162 | 16.794 | 29.57 | 56.80% | 带宽+小矩阵调度混合 |

关键归因结论：
1. **`NPU 700 → 1000 MHz` 触及 `~19.9–20.2 GB/s` 硬墙**：在 `DMC=1848 MHz` 下，将 `1.5B W8A8` 的 NPU 从 `700 MHz` 提升至 `1000 MHz`，`decode_tok_s` 仅增长 **`+1.54%`**（`9.587 -> 9.735 tok/s`），`prefill_tok_s` 完全持平（`195.061 -> 194.070 tok/s`，`-0.51%`）。实测有效带宽锁定在 `19.60–19.91 GB/s`（在 `prefill=125` 时为 `20.20 GB/s`，即理论峰值 `29.57 GB/s` 的 **67%–68%**），余下约 32% 损耗来自 LPDDR4X 刷新/页切换、多主设备总线仲裁与 RKLLM 运行时调度间隙。这也意味着生产部署中将 NPU 降至 `700 MHz` 即可获得几乎相同的 LLM 吞吐并显著降低功耗。
2. **`NPU 300 MHz` 退回算力受限区间**：将 NPU 降至 `300 MHz` 后，`1.5B` 仅能消耗 `11.910 GB/s`（理论峰值 `40.28%`），`decode_tok_s` 跌至 `5.825 tok/s`、`prefill_tok_s` 跌至 `133.489 tok/s`（`300 -> 1000 MHz` 带来 `+67.12%` Decode 提升和 `+45.38%` Prefill 提升），说明此时 NPU 矩阵算力重新成为瓶颈。
3. **`DMC 528 → 1848 MHz` 主导双阶段加速**：`1.5B` 从 `528 MHz` 升至 `1848 MHz`，`decode_tok_s` 从 `3.814` 提升 `2.54x` 至 `9.670 tok/s`（`prefill_tok_s` 提升 `2.25x`）；`0.5B` 从 `9.232` 提升 `2.29x` 至 `21.162 tok/s`（`prefill_tok_s` 提升 `2.11x`）。在 64-bit LPDDR4X 的低频端（`528 MHz`, `8.45 GB/s`），`1.5B` 带宽利用率高达 `92.32%`。

---

## 4. 面试高频问答（8 问，基于 M9 实测数据）

1. **为什么跨进程传递 `dma-buf fd` 需要通过 `AF_UNIX` `SCM_RIGHTS`，而不是直接把 `fd` 整数写进管道或共享内存？**  
   文件描述符整数仅在当前进程的内核 `fd` 表中有意义。只有通过 `AF_UNIX` 控制消息 `SCM_RIGHTS`（[dmabuf_ipc.cpp](../src/ipc/dmabuf_ipc.cpp) 的 `send_frame_fd` / `recv_frame_fd`），内核才会在接收方进程分配新 `fd` 并使其指向同一个内核 `struct file` 和底层 `dma_buf` 物理内存，从而实现 `copied_bytes=0`、`rtt_p50=0.393 ms` 的跨进程零拷贝共享。
2. **消费端通过 `SCM_RIGHTS` 收到 `dma-buf fd` 并 `mmap` 后，为什么还要调用 `DMA_BUF_IOCTL_SYNC`？**  
   `MppDecoder` 等硬件 IP 直接通过 DMA 写物理内存，绕过了 ARM CPU Cache。消费端若不先执行 `DMA_BUF_IOCTL_SYNC`（`DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ`，见 [dma_buf_sync.hpp](../src/common/dma_buf_sync.hpp)）令对应缓存行失效，CPU 可能读到残留的陈旧缓存数据；同时读取结束后调用 `DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ` 闭合同步区间。
3. **如果生产端发送完 `dma-buf fd` 后立刻销毁自己的 `FrameBuffer`，消费端会踩到野指针吗？**  
   不会。内核通过 `struct file` 引用计数管理底层 `dma_buf` 内存生命周期：只要消费端在 `recv_frame_fd()` 收到新 `fd` 后由 `import_ipc_frame()` 接管进 `std::shared_ptr<FrameBuffer>`，即便生产端本地 `close` 了自己的 `fd`，物理页仍由消费端的 `struct file` 引用保持存活，直到消费端 `shared_ptr` 析构触发 `release_cb` 执行 `munmap` 与 `close(owned_fd)` 才真正归还内存。
4. **`ev_ipc_bench` 实测 `109.790x` RTT 加速是怎么测出来的？为什么把 `CRC32` 校验放在 `warmup` 帧？**  
   在 100 帧真实 1080P NV12（`4,177,920` B）测试中，`zerocopy_scm_rights` 实测 `send_p50=0.025 ms`、`rtt_p50=0.393 ms`、`rtt_p99=0.813 ms`，而走 `NV12→BGR→JPEG(Q=90)→tmpfs→解码` 的 `tmpfs_jpeg` 方案（平均 JPEG `323.800 KB`）`rtt_p50=43.133 ms`、`rtt_p99=57.867 ms`，加速比达 `109.790x`。[dmabuf_ipc_bench_main.cpp](../src/ipc/dmabuf_ipc_bench_main.cpp) 将无查表逐比特 `sample_y_crc32` 放在前 20 帧 `warmup` 验证零拷贝数据正确性（`crc_mismatches=0`），正式 100 帧仅做 `DMA_BUF_IOCTL_SYNC` 与页面触达，避免 CPU 逐比特算 CRC 的毫秒级开销掩盖 `0.393 ms` 的真实 IPC 延迟。
5. **同一 `Qwen2.5-0.5B` 模型，为什么分组量化 `W8A8_G128` 体积只大 `9.11%`，推理却慢这么多？**  
   `W8A8_G128` 将权重从 `793.57 MB` 增至 `865.83 MB`（`+9.11%`），但在 `DMC=1848 MHz, NPU=1000 MHz` 下 `decode_tok_s` 下降了 `-24.16%..-25.80%`、`prefill_tok_s` 下降了 `-45.15%..-51.51%`（[llm_models_matrix.csv](../../outputs/m9/llm_models_matrix.csv)）。原因是每 128 个权重的分组尺度引入额外元数据结构及细粒度反量化/重定标计算，破坏了硬件连续大块 INT8 MAC 流水线，使 Prefill 算力大幅折损并拉低 Decode 有效带宽（`17.00 -> 13.81 GB/s`）。
6. **怎么证明 RK3588 上 `Qwen2.5-1.5B W8A8` 的 Decode 阶段卡在 LPDDR4X 带宽墙而不是 NPU 算力？**  
   两项直接实验证据（[llm_roofline_sweep.csv](../../outputs/m9/llm_roofline_sweep.csv)）：① 固定 `DMC=1848 MHz`，将 NPU 从 `700 MHz` 升到 `1000 MHz`，`decode_tok_s` 仅从 `9.587` 升到 `9.735 tok/s`（`+1.54%`），`prefill_tok_s` 持平（`195.061 -> 194.070 tok/s`），有效带宽卡在 `19.60–19.91 GB/s`（`29.57 GB/s` 理论峰值的 `66.3%–67.3%`）；② 固定 `NPU=1000 MHz`，将 DMC 从 `528 MHz` 升到 `1848 MHz`，`decode_tok_s` 直接从 `3.814` 跃升 `2.54x` 至 `9.670 tok/s`。
7. **0.5B 与 1.5B 模型对比如何进一步验证 Roofline 带宽模型？**  
   根据 `decode_tok_s ≈ BW_eff / model_bytes`，`1.5B W8A8`（`2.04 GB`）与 `0.5B W8A8`（`0.79 GB`）的模型字节数之比为 `2.58x`。在 `DMC=528 MHz` 极度带宽受限工况下，`0.5B` 实测 `9.232 tok/s`、`1.5B` 实测 `3.814 tok/s`，速度比为 `2.42x`（两者带宽利用率分别为 `86.72%` 与 `92.32%`），与重量反比高度吻合；在 `DMC=1848 MHz` 下速度比也维持在 `2.17x–2.19x`。
8. **既然 `NPU 700 → 1000 MHz` 对 1.5B LLM 几乎没提速，那为什么不能把 NPU 一直降到 `300 MHz` 省电？**  
   因为 `300 MHz` 会跌回算力受限区间。实测显示 `DMC=1848 MHz` 下将 NPU 降至 `300 MHz` 时，`1.5B` 的 `decode_tok_s` 从 `9.735` 骤降至 `5.825 tok/s`（有效带宽利用率从 `67.32%` 跌至 `40.28%`），`prefill_tok_s` 也从 `194.070` 跌至 `133.489 tok/s`（`300 -> 1000 MHz` 提速 `+45.38%`）。实测拐点表明：`700 MHz` 才是兼顾饱和带宽与能效的合理工作点。
