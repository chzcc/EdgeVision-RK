// RKLLM v1.2.1 benchmark binary for Roofline (DMC x NPU) and quantization/size scaling.

#include "inference/rkllm_runner.hpp"

#include <sys/stat.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::uint64_t get_file_size(const std::string& path) {
    struct stat st{};
    if (::stat(path.c_str(), &st) != 0) return 0;
    return static_cast<std::uint64_t>(st.st_size);
}

std::vector<int> parse_int_list(const std::string& s) {
    std::vector<int> out;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, ',')) {
        if (!item.empty()) out.push_back(std::stoi(item));
    }
    return out;
}

double median(std::vector<double> vals) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t n = vals.size();
    return (n % 2 == 1) ? vals[n / 2] : 0.5 * (vals[n / 2 - 1] + vals[n / 2]);
}

// Build a deterministic technical prompt targeting approximately target_tokens.
std::string build_prompt(int target_tokens) {
    const std::string unit =
        "On an embedded RK3588 SoC running Linux, camera frames arrive as NV12 DMA-BUF handles "
        "from hardware video decode into RGA scaling and three-core INT8 NPU inference. ";
    // Each unit is ~32 tokens.
    const int reps = std::max(1, (target_tokens + 15) / 32);
    std::string p;
    p.reserve(static_cast<std::size_t>(reps) * unit.size() + 128);
    for (int i = 0; i < reps; ++i) p += unit;
    p += "Briefly explain the primary memory bandwidth bottleneck during autoregressive decoding.";
    return p;
}

}  // namespace

int main(int argc, char** argv) {
    std::string model_path;
    std::string prompt_lens_str = "64,256,512";
    std::string tag = "default";
    std::string csv_path;
    int max_new_tokens = 64;
    int max_context_len = 1024;
    int runs = 3;
    int warmup = 1;
    int cpus = 4;
    std::uint32_t cpu_mask = 0xf0;
    std::int32_t base_domain_id = 0;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        if (a == "--model" && i + 1 < argc) model_path = argv[++i];
        else if (a == "--prompt-lens" && i + 1 < argc) prompt_lens_str = argv[++i];
        else if (a == "--max-new-tokens" && i + 1 < argc) max_new_tokens = std::stoi(argv[++i]);
        else if (a == "--max-context-len" && i + 1 < argc) max_context_len = std::stoi(argv[++i]);
        else if (a == "--runs" && i + 1 < argc) runs = std::stoi(argv[++i]);
        else if (a == "--warmup" && i + 1 < argc) warmup = std::stoi(argv[++i]);
        else if (a == "--cpus" && i + 1 < argc) cpus = std::stoi(argv[++i]);
        else if (a == "--cpu-mask" && i + 1 < argc) {
            cpu_mask = static_cast<std::uint32_t>(std::stoul(argv[++i], nullptr, 0));
        } else if (a == "--domain" && i + 1 < argc) base_domain_id = std::stoi(argv[++i]);
        else if (a == "--tag" && i + 1 < argc) tag = argv[++i];
        else if (a == "--csv" && i + 1 < argc) csv_path = argv[++i];
    }

    if (model_path.empty()) {
        std::cerr << "Usage: ev_llm_bench --model <path> [--prompt-lens 64,256,512] "
                     "[--max-new-tokens 64] [--runs 3] [--warmup 1] [--tag name] [--csv path]\n";
        return 1;
    }

    const std::uint64_t model_bytes = get_file_size(model_path);
    ev::RkllmConfig cfg;
    cfg.model_path = model_path;
    cfg.max_context_len = max_context_len;
    cfg.max_new_tokens = max_new_tokens;
    cfg.enabled_cpus_num = static_cast<std::int8_t>(cpus);
    cfg.enabled_cpus_mask = cpu_mask;
    cfg.base_domain_id = base_domain_id;

    ev::RkllmRunner runner;
    if (!runner.init(cfg)) {
        std::cerr << "Failed to initialize RKLLM model: " << model_path << "\n";
        return 2;
    }

    std::cout << std::fixed << std::setprecision(2);
    std::cout << "RKLLM_LOAD tag=" << tag << " model_bytes=" << model_bytes
              << " load_ms=" << runner.load_ms()
              << " vm_hwm_mb=" << ev::RkllmRunner::read_vm_hwm_mb() << "\n";

    std::ofstream csv;
    if (!csv_path.empty()) {
        const bool exists = (get_file_size(csv_path) > 0);
        csv.open(csv_path, std::ios::app);
        if (!exists && csv) {
            csv << "tag,model_bytes,target_prompt_tokens,prefill_tokens,prefill_ms,ttft_ms,"
                   "prefill_tok_s,gen_tokens,generate_ms,decode_tok_s,tpot_p50_ms,tpot_p99_ms,"
                   "eff_bw_gbs,sdk_mem_mb,vm_hwm_mb,load_ms\n";
        }
    }

    const auto prompt_lens = parse_int_list(prompt_lens_str);
    for (int target : prompt_lens) {
        const std::string prompt = build_prompt(target);
        for (int w = 0; w < warmup; ++w) {
            ev::RkllmRunMetrics wm;
            if (!runner.run_prompt(prompt, wm, true, false)) {
                std::cerr << "Warmup failed for target=" << target << "\n";
                return 3;
            }
        }

        std::vector<double> prefill_ms_v, ttft_ms_v, prefill_tps_v;
        std::vector<double> gen_ms_v, decode_tps_v, tpot_p50_v, tpot_p99_v;
        int last_prefill_tok = 0, last_gen_tok = 0;
        double last_sdk_mem = 0.0, last_hwm = 0.0;

        for (int r = 0; r < runs; ++r) {
            ev::RkllmRunMetrics m;
            if (!runner.run_prompt(prompt, m, true, false)) {
                std::cerr << "Run failed for target=" << target << " iter=" << r << "\n";
                return 4;
            }
            prefill_ms_v.push_back(m.prefill_ms);
            ttft_ms_v.push_back(m.ttft_ms);
            prefill_tps_v.push_back(m.prefill_tok_s);
            gen_ms_v.push_back(m.generate_ms);
            decode_tps_v.push_back(m.decode_tok_s);
            tpot_p50_v.push_back(m.tpot_p50_ms);
            tpot_p99_v.push_back(m.tpot_p99_ms);
            last_prefill_tok = m.prefill_tokens;
            last_gen_tok = m.generate_tokens;
            last_sdk_mem = m.sdk_mem_usage_mb;
            last_hwm = m.vm_hwm_mb;
        }

        const double p_ms = median(prefill_ms_v);
        const double ttft = median(ttft_ms_v);
        const double p_tps = median(prefill_tps_v);
        const double g_ms = median(gen_ms_v);
        const double d_tps = median(decode_tps_v);
        const double tpot50 = median(tpot_p50_v);
        const double tpot99 = median(tpot_p99_v);
        const double eff_bw_gbs = (static_cast<double>(model_bytes) / 1e9) * d_tps;

        std::cout << "RKLLM_BENCH tag=" << tag
                  << " model_bytes=" << model_bytes
                  << " target_tok=" << target
                  << " prefill_tokens=" << last_prefill_tok
                  << " prefill_ms=" << p_ms
                  << " ttft_ms=" << ttft
                  << " prefill_tok_s=" << p_tps
                  << " gen_tokens=" << last_gen_tok
                  << " generate_ms=" << g_ms
                  << " decode_tok_s=" << d_tps
                  << " tpot_p50_ms=" << tpot50
                  << " tpot_p99_ms=" << tpot99
                  << " eff_bw_gbs=" << eff_bw_gbs
                  << " sdk_mem_mb=" << last_sdk_mem
                  << " vm_hwm_mb=" << last_hwm << "\n";

        if (csv) {
            csv << std::fixed << std::setprecision(3)
                << tag << "," << model_bytes << "," << target << ","
                << last_prefill_tok << "," << p_ms << "," << ttft << "," << p_tps << ","
                << last_gen_tok << "," << g_ms << "," << d_tps << ","
                << tpot50 << "," << tpot99 << "," << eff_bw_gbs << ","
                << last_sdk_mem << "," << last_hwm << "," << runner.load_ms() << "\n";
        }
    }
    return 0;
}
