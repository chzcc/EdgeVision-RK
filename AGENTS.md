# EdgeVision-RK Engineering & Agent Contract

Read `docs/ARCHITECTURE.md` and the active milestone task file under `docs/tasks/` before writing code.

## 1. Hardware & Network Topology

| Node | SoC | Management IP (`wlan0`) | Direct Link (`eth0`) | Role |
| :--- | :--- | :--- | :--- | :--- |
| **LubanCat 1N** | RK3566 | `192.168.1.139` | `192.168.10.1/24` | IMX415 (`/dev/video0`, NV12 DMABUF) → MPP H.264 encode → `mediamtx` (`rtsp://192.168.10.1:8554/cam`) |
| **LubanCat 4** | RK3588S | `192.168.1.135` | `192.168.10.2/24` | RTSP pull → MPP decode (DMA-BUF NV12) → RGA3 → 3-core RKNN NPU → NV12 OSD → MPP encode → `mediamtx` (`rtsp://192.168.1.135:8554/ev`) |

- **Hardware Serialization**: Never run concurrent on-board tests from multiple sessions/worktrees. The two boards are shared physical hardware.

## 2. Non-Negotiable Architecture Redlines

1. **Zero-Copy & Hardware Acceleration**:
   - Main pipeline must use `librockchip_mpp` (hardware encode/decode) and `librga` + `rknn_set_io_mem` (DMA-BUF zero-copy). CPU software encode/decode (`libx264`) is strictly restricted to benchmark baseline comparisons.
   - **No full-frame NV12 → BGR conversion** for OSD drawing; draw boxes/labels directly on NV12 (via RGA or Y/UV planes respecting `hor_stride` / `ver_stride`).
   - Always honor hardware alignment (`hor_stride`, `ver_stride`) returned by MPP/RGA/RKNN instead of assuming `stride == width`.
2. **C++17 & RAII Discipline**:
   - All `fd`, `mmap`, `rknn_context`, and `MppCtx`/`MppBufferGroup` handles must be wrapped in RAII types with move-only or `std::shared_ptr<FrameBuffer>` (`release_cb`) lifetime management.
   - Clean shutdown on `SIGINT` / `SIGTERM`: stop bounded queues, wake waiting threads, `join()` workers, and verify 0 FD / 0 memory leaks.
3. **Build & Sanitizer Gates**:
   - Compiler warnings must be clean (`-Wall -Wextra -Werror` on target boards).
   - Host/board pure-C++ tests (`ctest --output-on-failure`) must pass under both `EV_ENABLE_ASAN=ON` and (for concurrency modules) `EV_ENABLE_TSAN=ON`.

## 3. Evidence & Handoff Rules (3-Role Workflow)

- **Role Boundary**:
  - **Antigravity Main (`Neon High`)**: Plans milestones, dispatches scoped work to Codex (`gpt-6.2-sol`, `high`), audits `git diff` + `../outputs/` logs, writes `docs/reviews/*.md`, and generates `docs/site/SYNC_BRIEF.md` after verification passes.
  - **Codex (`gpt-6.2-sol`, `high`)**: Executes scoped tasks in `src/`, `tests/`, `scripts/`, `CMakeLists.txt`, writes raw logs to `../outputs/<milestone>/`, and records verified numbers in `docs/BENCHMARK_TEMPLATE.md` and `docs/ENV_REPORT.md`. Must NOT edit `docs/ROADMAP.md`, `docs/tasks/*.md`, `docs/reviews/*.md`, or `docs/site/*`.
  - **Antigravity Site (`Hydrogen`)**: Owns `docs/site/index.html`, `docs/site/app.js`, and `docs/site/styles.css`, syncing content from `docs/site/SYNC_BRIEF.md` and verified evidence in `docs/BENCHMARK_TEMPLATE.md` / `../outputs/`.
- **No Unverified Claims**:
  - Every metric written to `docs/BENCHMARK_TEMPLATE.md` or reported in a final summary must map to a raw log file under `../outputs/` (relative link `../../outputs/...`).
  - Always report exact build flags, board ID (`1n` vs `4`), exit codes, and any skipped checks.
