#pragma once

#include <stddef.h>
#include <rkllm.h>

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace ev {

struct RkllmConfig {
    std::string model_path;
    std::int32_t max_context_len = 1024;
    std::int32_t max_new_tokens = 64;
    std::int32_t top_k = 1;
    float top_p = 0.9f;
    float temperature = 1.0f;
    float repeat_penalty = 1.1f;
    std::int32_t base_domain_id = 0;
    std::int8_t enabled_cpus_num = 4;
    std::uint32_t enabled_cpus_mask = (CPU4 | CPU5 | CPU6 | CPU7);
    bool skip_special_token = true;
};

struct RkllmStepEvent {
    std::uint64_t start_ns = 0;
    std::uint32_t dur_us = 0;
    std::uint32_t pace_sleep_us = 0;
    bool is_prefill = false;
};

struct RkllmRunMetrics {
    double load_ms = 0.0;
    double wall_total_ms = 0.0;
    double ttft_ms = 0.0;
    double prefill_ms = 0.0;
    int prefill_tokens = 0;
    double prefill_tok_s = 0.0;
    double generate_ms = 0.0;
    int generate_tokens = 0;
    double decode_tok_s = 0.0;
    double tpot_p50_ms = 0.0;
    double tpot_p99_ms = 0.0;
    double sdk_mem_usage_mb = 0.0;
    double vm_hwm_mb = 0.0;
    double pace_total_ms = 0.0;
    std::string output_preview;
    std::vector<RkllmStepEvent> step_events;
};

// Move-only RAII wrapper around RKLLM runtime handle (librkllmrt.so v1.2.1).
class RkllmRunner {
public:
    // Optional callback invoked when the first token arrives (transition from prefill to decode)
    // and when generation finishes, enabling hardware DMC sampling strictly over decode.
    using DecodeWindowHook = std::function<void(bool starting)>;
    // Optional callback invoked after each generated token; returns microseconds to sleep for QoS pacing.
    using TokenPacingHook = std::function<std::uint32_t(int token_idx, std::uint32_t step_us)>;

    RkllmRunner() = default;
    ~RkllmRunner();

    RkllmRunner(const RkllmRunner&) = delete;
    RkllmRunner& operator=(const RkllmRunner&) = delete;
    RkllmRunner(RkllmRunner&& other) noexcept;
    RkllmRunner& operator=(RkllmRunner&& other) noexcept;

    bool init(const RkllmConfig& cfg);
    void destroy() noexcept;
    bool is_ready() const noexcept { return handle_ != nullptr; }
    double load_ms() const noexcept { return load_ms_; }

    // Runs one prompt synchronously and clears KV cache afterward when clear_kv is true.
    bool run_prompt(const std::string& prompt, RkllmRunMetrics& out_metrics,
                    bool clear_kv = true, bool record_steps = false,
                    const TokenPacingHook& pacing_hook = {},
                    const DecodeWindowHook& decode_hook = {});

    bool abort() noexcept;
    bool clear_kv_cache() noexcept;

    static double read_vm_hwm_mb();

private:
    LLMHandle handle_ = nullptr;
    double load_ms_ = 0.0;
    RkllmConfig cfg_{};
};

}  // namespace ev
