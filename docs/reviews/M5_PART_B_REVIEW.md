# M5 Part B 独立验收报告（IMX415 Camera 驱动与设备树闭环笔记）

> **验收结论**：✅ **通过（PASS）** — 鲁班猫 1N 实机硬件/DTS/媒体拓扑/3A 证据完备，[IMX415_DRIVER_NOTES.md](../IMX415_DRIVER_NOTES.md) 全六节完整且 **51/51** 证据链接解析通过  
> **验收日期**：2026-12-03  
> **验收角色**：Antigravity Main Session（Tech Lead / 独立审核官）  
> **执行主体**：Codex CLI (`gpt-6.2-sol`, `high` reasoning，`exit=0`)

---

## 1. 变更范围与现场卫生核验

- **边界合规**：仅新增 `docs/IMX415_DRIVER_NOTES.md`（150 行 / 28 KB）并在 `outputs/edgevision-m5-part-b/` 落盘 1N 实机只读证据，未修改任何代码、脚本或受保护文档。
- **只读与现场卫生**：[cleanup.log](../../../outputs/edgevision-m5-part-b/1n/cleanup.log) 与 [post-disconnect.log](../../../outputs/edgevision-m5-part-b/1n/post-disconnect.log) 确认 `authorized_keys_unchanged=yes`、`residual_capture_process_count=0`（仅系统常驻 `rkaiq_3A_server` 运行）。
- **文档与链接审计**：**51/51** 相对链接全部本地解析通过，0 凭据/本机绝对路径泄露，严格使用 `[SPEC]`(5) / `[BUG]`(3) / `[NOTE]`(17) / `[?]`(6) 标注已实测事实与未核对内核确切 commit 的边界。

---

## 2. 实机取证纠正的关键认知亮点

1. **真实物理拓扑**：鲁班猫 1N（`6.1.99-rk356x #9`，`imx415` 为内核 `builtin`）实际使用 **2-lane MIPI CSI-2**，数据经 `csi2_dphy` **直连 `rkisp` → `mainpath`**，`rkcif` MIPI 通路处于禁用状态（[device-tree-properties.log](../../../outputs/edgevision-m5-part-b/1n/device-tree-properties.log) · [media-media0.log](../../../outputs/edgevision-m5-part-b/1n/media-media0.log)）。
2. **多平面 API 下的单平面 NV12**：`/dev/video0` 通过 `V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE` 暴露 **`NV12` 单连续内存平面**（`1920×1080`，`stride=1920`，`sizeimage=3,110,400`），与 `src/capture/v4l2_camera.cpp` 实现完全吻合（[video0.log](../../../outputs/edgevision-m5-part-b/1n/video0.log)）。
3. **3A 闭环实证**：AIQ 启动日志确认加载了 `imx415_CMK-OT1522-FG3_CS-P1150-IRC-8M-FAU.json`，驱动通过 `/dev/v4l-subdev3` 暴露曝光、模拟增益、消隐、链路频率与像素率控件供 `rkaiq_3A_server` 闭环调节（[aiq-iq-journal.log](../../../outputs/edgevision-m5-part-b/1n/aiq-iq-journal.log)）。
4. **全栈闭环**：笔记完整打通了 1N 设备树 → `imx415.c` 驱动生命周期 → Media Controller / ISP / 3A → 用户态 `V4l2Camera` / VB2 / `VIDIOC_EXPBUF` DMA-BUF 零拷贝，并沉淀 10 道高频嵌入式驱动面试追问与现场排障速查命令。
