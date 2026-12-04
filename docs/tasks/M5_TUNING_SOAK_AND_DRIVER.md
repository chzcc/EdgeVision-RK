# 任务书 M5：系统级调优、12 小时稳定性压测与 IMX415 驱动闭环

> **状态**：**Part A ✅ 已通过（见 `docs/reviews/M5_PART_A_REVIEW.md`）** · **Part B ✅ 已通过（见 `docs/reviews/M5_PART_B_REVIEW.md`）** · **Part C ✅ 已通过（2026-12-03→04 整 12 小时 2,592,094 帧 60.0003 FPS + 89,955 条 MQTT 100% 校验零漏，见 `docs/reviews/M5_PART_C_REVIEW.md`）**  
> **预计周期**：1 周（分 Part A / Part B / Part C 三个独立可验收子阶段）  
> **核心目标**：以可审计的受控实验关闭 M3/M4 遗留的性能观察点（解码/编码尾延迟、NPU `devfreq` 频率归因），通过 12 小时连续拷机证明工业级稳定性，并打通从用户态 `V4l2Camera` 到内核 `imx415.c` + DTS + Media Controller 的全栈理解。

---

## 1. 子阶段拆解与目标

### Part A：系统剖析 + A76 绑核 / `SCHED_FIFO` / NPU 调频受控对照 + 12h 拷机脚本就绪（本轮先执行）
1. **运行时调度与亲和性能力（`src/` 最小增量）**：
   - 为 `edge_vision` 增加可选 CLI 参数（100% 兼容 M3/M4 既有参数，默认关闭不改变既有行为）：
     - `--pin-a76`：在 RK3588S（8 核：CPU0–3 为 Cortex-A55 小核，CPU4–7 为 Cortex-A76 大核）上通过 `pthread_setaffinity_np` 将计算/推理/输出热路径线程（NPU worker 线程与通道输出线程）绑定到 A76 大核（`CPU4–7`），将采集/拉流与异步 MQTT 线程绑定到 A55 小核（`CPU0–3`）；在核数不足（如 4 核 1N）时安全降级跳过并记日志。
     - `--rt-prio <1..99>`：可选为热路径线程设置 `SCHED_FIFO` 实时调度优先级；若无权限（`EPERM`）则打印 `WARN` 优雅回退至 `SCHED_OTHER`，严禁崩溃或退出失败。
   - 新增/扩展单测验证参数解析、亲和性掩码构造逻辑与降级路径，确保双板 Release / ASan/LSan / Full TSan 全部 **0 警告、100% 通过**。
   - 评估 MPP 解码低延迟配置（如 `MPP_DEC_SET_IMMEDIATE_OUT` 或既有配置核查），若有明确收益且不破坏稳定性，先小范围受控验证再决定是否合入主路径。
2. **`perf` 与 `top -H` 真实热点剖析（鲁班猫 4，4 路 60 FPS 负载）**：
   - 在鲁班猫 4 运行 4 路 `edge_vision`（1N 推 `cam` + `sim1..sim3`）期间，采集 `perf record -g` / `perf report --stdio`（或若板端无 `perf` 则先确认安装/可用性，并配合 `top -H -b` + `/proc/<pid>/task/*/stat` 线程级 CPU 剖析），定位函数级与线程级 CPU 热点，记录到 `outputs/edgevision-m5-part-a/4/`。
3. **四组受控 A/B/C/D 调优矩阵 + 单路 NPU `devfreq` 证伪/证真实验**：
   - 在相同 1N 4 路输入、相近热基线下，串行运行 4 组 **≥ 180 s** 受控对照（测完恢复默认 governor，不留永久系统修改）：
     - **A（Baseline）**：默认 `SCHED_OTHER`、无绑核、默认 NPU `devfreq` governor。
     - **B（A76 绑核）**：`--pin-a76`（热路径绑 CPU4–7，I/O/MQTT 绑 CPU0–3）。
     - **C（A76 + `SCHED_FIFO`）**：`--pin-a76 --rt-prio 20`（通过 `sudo -n` / `CAP_SYS_NICE` 启用并核验 `/proc/<pid>/task/*/sched` 确已生效）。
     - **D（A76 + `SCHED_FIFO` + NPU 锁频 `performance`）**：在 C 基础上将 `/sys/class/devfreq/*rknpu*/governor` 临时设为 `performance`（测完立刻恢复原 governor）。
   - **关闭 M4 `[?]` 观察点**：额外跑一组 **1 路（15 FPS）** 下默认 NPU governor vs `performance` governor 的 60 s 对照，记录 `/sys/class/devfreq/*rknpu*/cur_freq` 与 NPU 单帧 P50/P99，定量验证 M4 中 NPU P50 从 `26 ms` 降至 `18 ms` 是否由 `devfreq` 动态调频引起！
   - 全程按秒记录：SoC 各 `thermal_zone` 温度、CPU 大小核频率、NPU 频率与三核负载、分通道吞吐与板内 P50/P99/Max 延迟、丢帧统计。
4. **12 小时跨夜拷机守护脚本就绪（`scripts/m5_12h_soak_*.sh` 或 Python 控制器）**：
   - 支持双板**脱离 SSH 持久运行**（`nohup`/`setsid` + 独立日志落盘 + 自动在达到目标时长如 `43200 s` 时优雅发送 `SIGTERM` 并保存状态码与收尾审计），避免 PC 休眠或 Wi-Fi 瞬断导致 12 小时压测中断。
   - 在 Part A 中用短时长（如 60 s）干跑验证该守护脚本的脱离启动、逐秒资源/温度/频率采样、状态查询和自动收尾。

### Part B：IMX415 Camera 驱动与设备树深度闭环（Part A 通过后执行）
- 在鲁班猫 1N 上导出真实设备树（`/proc/device-tree` 反编译或板端 `.dtb`）、`media-ctl -p`、`v4l2-ctl --all --list-formats-ext`、`dmesg | grep -iE 'imx415|rkcif|rkisp|csi'`、`/sys/bus/i2c/devices/...`、`rkaiq_3A_server` 启动参数与内核模块信息，保存至 `outputs/edgevision-m5-part-b/1n/`。
- 结合 Rockchip Linux 6.1 `drivers/media/i2c/imx415.c` 源码与板端实测拓扑，撰写 **`docs/IMX415_DRIVER_NOTES.md`**，完整串讲：
  1. 硬件物理链路（MIPI CSI-2 4-lane / I2C 控制总线 / MCLK / Reset & Powerdown GPIO）与设备树 `endpoint` / `remote-endpoint` 绑定；
  2. `imx415.c` 驱动生命周期（`probe`、上电时序 `runtime_pm`、I2C 寄存器表与模式切换、`s_stream`、`V4L2_CID_EXPOSURE`/`ANALOGUE_GAIN`/`VBLANK` 控制回调）；
  3. Rockchip 媒体拓扑（`imx415` subdev → `csi2_dphy` → `rkcif` → `rkisp` → `/dev/video0`）与 `rkaiq_3A_server` 的 3A 闭环作用；
  4. 用户态 `EdgeVision-RK` 的 `V4l2Camera`（`VIDIOC_S_FMT` `NV12M`、`VIDIOC_REQBUFS`、`VIDIOC_EXPBUF` 导出 DMA-BUF fd、`QBUF`/`DQBUF` 零拷贝轮转）如何与内核 V4L2/VB2 框架逐层对应；
  5. 高频嵌入式驱动面试追问与排障命令清单。

### Part C：≥ 12 小时跨夜稳定性拷机压测与项目结项（Part A/B 通过后由用户确认启动跨夜运行）
- 采用 Part A 实测最优配置，在鲁班猫 1N + 鲁班猫 4 上连续运行 **≥ 12 小时（≥ 43,200 s）** 4 路全链路压测（`cam` + `sim1..sim3` → 4 号机 4 路并发 + ByteTrack + NV12 OSD + MPP + `mosquitto`）。
- 监控并汇总：12 小时全程 RSS 趋势（初始 vs 稳定期 vs 结束）、打开 FD 趋势、最高 SoC 温度及是否触发热降频、CPU/NPU 频率轨迹、逐小时 FPS 抖动与 P50/P99 延迟、总帧数与丢帧率、MQTT 告警总条数与断连次数、优雅退出 `exit=0`。
- 填完 `docs/BENCHMARK_TEMPLATE.md` §5（稳定性压测记录）全部字段，并沉淀 `docs/M5_DEBUG_LESSONS.md` 与最终网站交接简报 `docs/site/SYNC_BRIEF.md`。

---

## 2. 架构与安全红线

1. **硬件序列化与系统还原**：所有板端操作严格串行；临时修改的任何内核参数（CPU/NPU `devfreq` governor、`wlan0 power_save` 等）在实验结束与异常退出 `trap` 中**必须恢复原始值**并留存恢复日志。
2. **禁止破坏既有接口与测试**：不破坏 M3 单路与 M4 四路默认 CLI；新增调优开关默认关闭；两板 Release / ASan/LSan / Full TSan 全部 0 警告 100% 通过。
3. **诚实归因原则**：每项加速或降延迟结论必须来自同负载、同脚本、可复现的受控对照日志；若某项调优收益微弱或为负（例如某场景下 `SCHED_FIFO` 反而增加抢占抖动），须如实记录而非凑数据。

---

## 3. Part A 验收标准（Definition of Done，本轮执行）

1. **代码与双板门禁**：完成 `--pin-a76` / `--rt-prio` 与对应单测，鲁班猫 4 与鲁班猫 1N 的 Release / ASan/LSan / Full TSan 全部 **0 警告且 100% 通过**（日志存 `outputs/edgevision-m5-part-a/`）。
2. **热点剖析**：产出鲁班猫 4 4 路 60 FPS 负载下的 `perf`（或明确记录板端 `perf` 现状并补齐线程级剖析）与 `top -H` 热点报告。
3. **受控 A/B/C/D 对照 + 单路 NPU `devfreq` 验证**：
   - 完成 A（Baseline）/ B（A76）/ C（A76+`SCHED_FIFO`）/ D（+NPU `performance`）四组 ≥ 180 s 受控实验，给出清晰的对比表（FPS、分通道 P50/P99/Max 延迟、NPU P50/P99、温度、CPU/NPU 频率）。
   - 完成 1 路 15 FPS 下 NPU `ondemand` vs `performance` 对照，明确回答 M4 中 NPU P50 `26 ms → 18 ms` 的根因。
4. **12h 脱离守护脚本干跑通过**：产出可脱离 SSH 持久运行的 12h 拷机脚本并在双板完成 60 s 干跑验收（含温度/频率/RSS/FD 采样与自动优雅收尾）。
5. **文档与现场卫生**：实测数据与相对链接写入 `docs/BENCHMARK_TEMPLATE.md`（新增 `### 4.5 M5 Part A 系统级调优与受控对照`）与 `docs/ENV_REPORT.md`；确认双板 `devfreq`/Wi-Fi 恢复原状、0 残留进程、0 临时密钥泄露。
