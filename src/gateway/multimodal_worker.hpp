#pragma once

#include "gateway/gateway_config.hpp"
#include "ipc/dmabuf_ipc.hpp"

#include <atomic>
#include <cstdint>

namespace ev {

// Anonymous shared-memory telemetry & pacing block shared between parent RT process
// and forked multimodal child process.
struct SharedGatewayTelemetry {
    std::atomic<bool> stop{false};
    std::atomic<std::uint64_t> rt_ewma_us{0};
    std::atomic<std::uint32_t> mm_ready{0};  // 0=starting, 1=ready, 2=failed
    std::atomic<std::uint64_t> mm_events_processed{0};
    std::atomic<std::uint64_t> mm_events_errors{0};
    std::atomic<std::uint64_t> mm_vlm_total_us{0};
    std::atomic<std::uint64_t> mm_clip_total_us{0};
    std::atomic<std::uint64_t> mm_llm_total_us{0};
    std::atomic<std::uint64_t> mm_last_e2e_us{0};
    std::atomic<std::uint64_t> crop_rga_ok{0};
    std::atomic<std::uint64_t> crop_cpu_fallback{0};
    std::atomic<std::uint64_t> crop_total_us{0};
    std::atomic<std::uint64_t> mm_mqtt_sent{0};
    std::atomic<std::uint64_t> mm_mqtt_drops{0};
    std::atomic<std::uint16_t> mm_http_port{0};
    std::atomic<int> mm_rc{0};
};

// Entry point for the forked multimodal child process (pins to A55 CPU 0..3,
// uses NPU Core2 for CLIP/RKLLM, ROI-only NV12 crop -> immediate lease ACK).
int run_multimodal_worker(const GatewayConfig& cfg, UnixFd ipc_sock,
                          SharedGatewayTelemetry* telemetry);

}  // namespace ev
