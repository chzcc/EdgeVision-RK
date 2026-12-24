#pragma once

#include "gateway/event_engine.hpp"
#include "tracking/byte_tracker.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace ev {

struct GatewayInputConfig {
    std::string source;
    bool is_file = false;
    int fps = 60;
    bool loop = false;
    std::uint64_t max_frames = 0;
    int hold_after_eof_s = 0;
    bool decoder_immediate_out = false;
    int decoder_buffer_limit = 24;
};

struct GatewayOutputConfig {
    std::string rtsp_url = "rtsp://127.0.0.1:8554/ev";
    int bitrate = 8'000'000;
    int width = 1920;
    int height = 1080;
};

struct GatewayDetectorConfig {
    std::string model;
    int pool_workers = 2;
    bool zero_copy_output = true;
    float conf_threshold = 0.25f;
    float nms_threshold = 0.45f;
    bool pin_a76 = true;
    int rt_priority = 50;
};

struct GatewayDispatchConfig {
    std::string socket_path = "/tmp/ev_gateway.sock";
    std::size_t lease_pool_size = 16;
};

struct GatewayMultimodalConfig {
    bool enabled = true;
    std::string clip_image_model;
    std::string clip_text_model;
    std::string clip_vocab;
    std::string clip_merges;
    std::string llm_model;
    bool llm_enabled = true;
    int llm_max_new_tokens = 48;
    int llm_max_context_len = 512;
    std::uint32_t llm_cpu_mask = 0x0f;  // A55 CPU 0..3
    int llm_cpus = 4;
    int llm_ewma_thresh_us = 20000;
    int llm_max_pace_ms = 20;
    std::vector<std::string> tags;
    std::string store_dir = "/tmp/ev_gateway_store";
    std::string http_bind = "127.0.0.1";
    std::uint16_t http_port = 8080;
    std::size_t vector_threads = 2;
};

struct GatewayMqttConfig {
    bool enabled = false;
    std::string host = "127.0.0.1";
    std::uint16_t port = 1883;
    std::string topic = "edgevision/gateway/alerts";
};

struct GatewayTelemetryConfig {
    std::string shm_name = "/ev_gateway_trace";
    bool enable_trace_marker = false;
    int probe_interval_ms = 20;
    std::string trace_dump_path;
};

struct GatewayConfig {
    GatewayInputConfig input;
    GatewayOutputConfig output;
    GatewayDetectorConfig detector;
    ByteTrackConfig tracker;
    std::vector<EventRule> rules;
    GatewayDispatchConfig dispatch;
    GatewayMultimodalConfig multimodal;
    GatewayMqttConfig mqtt;
    GatewayTelemetryConfig telemetry;
};

// Loads a clean subset of YAML (nested maps, comments, inline lists, rule/tag sequences).
// Throws std::runtime_error on missing file or malformed field.
GatewayConfig load_gateway_config(const std::string& path);

}  // namespace ev
