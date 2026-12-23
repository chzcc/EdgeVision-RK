#include "inference/rkllm_runner.hpp"

#include <time.h>
#include <unistd.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iostream>
#include <sstream>
#include <thread>

namespace ev {

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

std::uint64_t monotonic_ns() noexcept {
    struct timespec ts{};
    ::clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<std::uint64_t>(ts.tv_sec) * 1000000000ull +
           static_cast<std::uint64_t>(ts.tv_nsec);
}

double percentile(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

struct CallbackState {
    Clock::time_point run_start{};
    Clock::time_point last_tok_tp{};
    std::uint64_t last_tok_ns = 0;
    bool got_first_token = false;
    bool had_error = false;
    bool record_steps = false;
    int token_count = 0;
    double first_token_ms = 0.0;
    double pace_total_ms = 0.0;
    std::vector<double> tpot_ms;
    std::vector<RkllmStepEvent> step_events;
    std::string preview;
    RKLLMPerfStat perf{};
    bool got_perf = false;
    const RkllmRunner::TokenPacingHook* pacing_hook = nullptr;
    const RkllmRunner::DecodeWindowHook* decode_hook = nullptr;
};

int rkllm_result_cb(RKLLMResult* result, void* userdata, LLMCallState state) {
    auto* st = static_cast<CallbackState*>(userdata);
    if (!st) return 0;

    if (state == RKLLM_RUN_ERROR) {
        st->had_error = true;
        return 0;
    }

    if (state == RKLLM_RUN_NORMAL) {
        const auto now = Clock::now();
        const std::uint64_t now_ns = monotonic_ns();
        std::uint32_t step_us = 0;
        if (!st->got_first_token) {
            st->got_first_token = true;
            st->first_token_ms = Ms(now - st->run_start).count();
            if (st->decode_hook && *st->decode_hook) {
                (*st->decode_hook)(true);
            }
            step_us = static_cast<std::uint32_t>(std::max(0.0, st->first_token_ms * 1000.0));
            if (st->record_steps) {
                st->step_events.push_back(
                    RkllmStepEvent{st->last_tok_ns, step_us, 0, true});
            }
        } else {
            const double dt_ms = Ms(now - st->last_tok_tp).count();
            st->tpot_ms.push_back(dt_ms);
            step_us = static_cast<std::uint32_t>(std::max(0.0, dt_ms * 1000.0));
            std::uint32_t sleep_us = 0;
            if (st->pacing_hook && *st->pacing_hook) {
                sleep_us = (*st->pacing_hook)(st->token_count, step_us);
                if (sleep_us > 0) {
                    const auto s0 = Clock::now();
                    std::this_thread::sleep_for(std::chrono::microseconds(sleep_us));
                    st->pace_total_ms += Ms(Clock::now() - s0).count();
                }
            }
            if (st->record_steps) {
                st->step_events.push_back(
                    RkllmStepEvent{st->last_tok_ns, step_us, sleep_us, false});
            }
        }
        st->last_tok_tp = Clock::now();
        st->last_tok_ns = monotonic_ns();
        ++st->token_count;

        if (result && result->text && st->preview.size() < 160) {
            const std::size_t rem = 160 - st->preview.size();
            st->preview.append(result->text, std::min(rem, std::string::traits_type::length(result->text)));
        }
        (void)now_ns;
    } else if (state == RKLLM_RUN_FINISH && result) {
        if (st->got_first_token && st->decode_hook && *st->decode_hook) {
            (*st->decode_hook)(false);
        }
        st->perf = result->perf;
        st->got_perf = true;
    }
    return 0;
}

}  // namespace

RkllmRunner::~RkllmRunner() {
    destroy();
}

RkllmRunner::RkllmRunner(RkllmRunner&& other) noexcept
    : handle_(other.handle_), load_ms_(other.load_ms_), cfg_(std::move(other.cfg_)) {
    other.handle_ = nullptr;
    other.load_ms_ = 0.0;
}

RkllmRunner& RkllmRunner::operator=(RkllmRunner&& other) noexcept {
    if (this != &other) {
        destroy();
        handle_ = other.handle_;
        load_ms_ = other.load_ms_;
        cfg_ = std::move(other.cfg_);
        other.handle_ = nullptr;
        other.load_ms_ = 0.0;
    }
    return *this;
}

bool RkllmRunner::init(const RkllmConfig& cfg) {
    destroy();
    cfg_ = cfg;

    RKLLMParam p = rkllm_createDefaultParam();
    p.model_path = cfg_.model_path.c_str();
    p.max_context_len = cfg_.max_context_len;
    p.max_new_tokens = cfg_.max_new_tokens;
    p.top_k = cfg_.top_k;
    p.top_p = cfg_.top_p;
    p.temperature = cfg_.temperature;
    p.repeat_penalty = cfg_.repeat_penalty;
    p.skip_special_token = cfg_.skip_special_token;
    p.is_async = false;
    p.extend_param.base_domain_id = cfg_.base_domain_id;
    p.extend_param.embed_flash = 0;
    p.extend_param.enabled_cpus_num = cfg_.enabled_cpus_num;
    p.extend_param.enabled_cpus_mask = cfg_.enabled_cpus_mask;

    const auto t0 = Clock::now();
    const int rc = rkllm_init(&handle_, &p, rkllm_result_cb);
    load_ms_ = Ms(Clock::now() - t0).count();
    if (rc != 0 || handle_ == nullptr) {
        handle_ = nullptr;
        return false;
    }
    return true;
}

void RkllmRunner::destroy() noexcept {
    if (handle_ != nullptr) {
        rkllm_destroy(handle_);
        handle_ = nullptr;
    }
}

bool RkllmRunner::abort() noexcept {
    if (!handle_) return false;
    return rkllm_abort(handle_) == 0;
}

bool RkllmRunner::clear_kv_cache() noexcept {
    if (!handle_) return false;
    return rkllm_clear_kv_cache(handle_, 0, nullptr, nullptr) == 0;
}

bool RkllmRunner::run_prompt(const std::string& prompt, RkllmRunMetrics& out_metrics,
                             bool clear_kv, bool record_steps,
                             const TokenPacingHook& pacing_hook,
                             const DecodeWindowHook& decode_hook) {
    if (!handle_) return false;

    CallbackState st{};
    st.run_start = Clock::now();
    st.last_tok_tp = st.run_start;
    st.last_tok_ns = monotonic_ns();
    st.record_steps = record_steps;
    st.pacing_hook = pacing_hook ? &pacing_hook : nullptr;
    st.decode_hook = decode_hook ? &decode_hook : nullptr;

    RKLLMInput in{};
    in.role = "user";
    in.enable_thinking = false;
    in.input_type = RKLLM_INPUT_PROMPT;
    in.prompt_input = prompt.c_str();

    RKLLMInferParam inf{};
    inf.mode = RKLLM_INFER_GENERATE;
    inf.lora_params = nullptr;
    inf.prompt_cache_params = nullptr;
    inf.keep_history = 0;

    const int rc = rkllm_run(handle_, &in, &inf, &st);
    const double wall_ms = Ms(Clock::now() - st.run_start).count();

    out_metrics = {};
    out_metrics.load_ms = load_ms_;
    out_metrics.wall_total_ms = wall_ms;
    out_metrics.ttft_ms = st.first_token_ms;
    out_metrics.pace_total_ms = st.pace_total_ms;
    out_metrics.output_preview = std::move(st.preview);
    out_metrics.step_events = std::move(st.step_events);
    out_metrics.vm_hwm_mb = read_vm_hwm_mb();

    if (st.got_perf) {
        out_metrics.prefill_ms = static_cast<double>(st.perf.prefill_time_ms);
        out_metrics.prefill_tokens = st.perf.prefill_tokens;
        out_metrics.generate_ms = static_cast<double>(st.perf.generate_time_ms);
        out_metrics.generate_tokens = st.perf.generate_tokens;
        out_metrics.sdk_mem_usage_mb = static_cast<double>(st.perf.memory_usage_mb);
    } else {
        out_metrics.generate_tokens = st.token_count;
    }

    if (out_metrics.prefill_ms > 0.0 && out_metrics.prefill_tokens > 0) {
        out_metrics.prefill_tok_s =
            static_cast<double>(out_metrics.prefill_tokens) * 1000.0 / out_metrics.prefill_ms;
    }
    if (out_metrics.generate_ms > 0.0 && out_metrics.generate_tokens > 0) {
        out_metrics.decode_tok_s =
            static_cast<double>(out_metrics.generate_tokens) * 1000.0 / out_metrics.generate_ms;
    }
    if (!st.tpot_ms.empty()) {
        out_metrics.tpot_p50_ms = percentile(st.tpot_ms, 0.50);
        out_metrics.tpot_p99_ms = percentile(st.tpot_ms, 0.99);
    }

    if (clear_kv) {
        rkllm_clear_kv_cache(handle_, 0, nullptr, nullptr);
    }
    return rc == 0 && !st.had_error;
}

double RkllmRunner::read_vm_hwm_mb() {
    std::ifstream ifs("/proc/self/status");
    std::string line;
    while (std::getline(ifs, line)) {
        if (line.rfind("VmHWM:", 0) == 0) {
            std::istringstream iss(line.substr(6));
            double kb = 0.0;
            iss >> kb;
            return kb / 1024.0;
        }
    }
    return 0.0;
}

}  // namespace ev
