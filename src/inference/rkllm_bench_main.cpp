// RKLLM v1.2.1 benchmark binary for Roofline (DMC x NPU), quantization/size scaling,
// and M11 A5 hardware DMC load sampling during autoregressive decode.

#include "inference/rkllm_runner.hpp"

#include <fcntl.h>
#include <sys/epoll.h>
#include <sys/stat.h>
#include <sys/timerfd.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <thread>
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

double pct(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

std::string build_prompt(int target_tokens) {
    const std::string unit =
        "On an embedded RK3588 SoC running Linux, camera frames arrive as NV12 DMA-BUF handles "
        "from hardware video decode into RGA scaling and three-core INT8 NPU inference. ";
    const int reps = std::max(1, (target_tokens + 15) / 32);
    std::string p;
    p.reserve(static_cast<std::size_t>(reps) * unit.size() + 128);
    for (int i = 0; i < reps; ++i) p += unit;
    p += "Briefly explain the primary memory bandwidth bottleneck during autoregressive decoding.";
    return p;
}

struct DmcSummary {
    int samples = 0;
    int transitions = 0;
    double mean_load_pct = 0.0;
    double p95_load_pct = 0.0;
    double mean_freq_mhz = 0.0;
};

class DmcSampler {
public:
    explicit DmcSampler(int hz) : hz_(hz) {}
    ~DmcSampler() { stop(); }

    void start() {
        if (hz_ <= 0 || running_.exchange(true)) return;
        stop_flag_.store(false, std::memory_order_relaxed);
        thread_ = std::thread([this]() { run(); });
    }

    DmcSummary stop() {
        DmcSummary out{};
        if (!running_.exchange(false)) return out;
        stop_flag_.store(true, std::memory_order_relaxed);
        if (thread_.joinable()) thread_.join();

        if (!loads_.empty()) {
            out.samples = static_cast<int>(loads_.size());
            out.transitions = transitions_;
            double sl = 0.0, sf = 0.0;
            for (double v : loads_) sl += v;
            for (double v : freqs_mhz_) sf += v;
            out.mean_load_pct = sl / static_cast<double>(loads_.size());
            out.p95_load_pct = pct(loads_, 0.95);
            out.mean_freq_mhz = sf / static_cast<double>(freqs_mhz_.size());
        }
        loads_.clear();
        freqs_mhz_.clear();
        transitions_ = 0;
        return out;
    }

private:
    static bool parse_dmc(const char* buf, double& load_pct, double& freq_mhz) {
        char* end = nullptr;
        const unsigned long ld = std::strtoul(buf, &end, 10);
        if (end == buf || *end != '@') return false;
        const unsigned long hz = std::strtoul(end + 1, nullptr, 10);
        load_pct = static_cast<double>(ld);
        freq_mhz = static_cast<double>(hz) / 1e6;
        return true;
    }

    void run() {
        const int fd = ::open("/sys/class/devfreq/dmc/load", O_RDONLY | O_CLOEXEC);
        const int tfd = ::timerfd_create(CLOCK_MONOTONIC, TFD_NONBLOCK | TFD_CLOEXEC);
        const int epfd = ::epoll_create1(EPOLL_CLOEXEC);
        if (fd < 0 || tfd < 0 || epfd < 0) {
            if (fd >= 0) ::close(fd);
            if (tfd >= 0) ::close(tfd);
            if (epfd >= 0) ::close(epfd);
            return;
        }
        const long period_ns = 1000000000L / std::max(1, hz_);
        struct itimerspec its{};
        its.it_value.tv_nsec = period_ns;
        its.it_interval.tv_nsec = period_ns;
        ::timerfd_settime(tfd, 0, &its, nullptr);

        struct epoll_event ev{};
        ev.events = EPOLLIN;
        ev.data.fd = tfd;
        ::epoll_ctl(epfd, EPOLL_CTL_ADD, tfd, &ev);

        char buf[64];
        char prev[64] = {};
        struct epoll_event events[1];
        while (!stop_flag_.load(std::memory_order_relaxed)) {
            const int n = ::epoll_wait(epfd, events, 1, 20);
            if (n > 0) {
                std::uint64_t exp = 0;
                const ssize_t r = ::read(tfd, &exp, sizeof(exp));
                (void)r;
                const ssize_t got = ::pread(fd, buf, sizeof(buf) - 1, 0);
                if (got > 0) {
                    buf[got] = '\0';
                    double lp = 0.0, fm = 0.0;
                    if (parse_dmc(buf, lp, fm)) {
                        loads_.push_back(lp);
                        freqs_mhz_.push_back(fm);
                        if (prev[0] != '\0' && std::strcmp(buf, prev) != 0) {
                            ++transitions_;
                        }
                        std::memcpy(prev, buf, static_cast<std::size_t>(got) + 1);
                    }
                }
            }
        }
        ::close(epfd);
        ::close(tfd);
        ::close(fd);
    }

    int hz_ = 0;
    std::atomic<bool> running_{false};
    std::atomic<bool> stop_flag_{false};
    std::thread thread_;
    std::vector<double> loads_;
    std::vector<double> freqs_mhz_;
    int transitions_ = 0;
};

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
    int sample_dmc_hz = 0;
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
        else if (a == "--sample-dmc-hz" && i + 1 < argc) sample_dmc_hz = std::stoi(argv[++i]);
        else if (a == "--cpu-mask" && i + 1 < argc) {
            cpu_mask = static_cast<std::uint32_t>(std::stoul(argv[++i], nullptr, 0));
        } else if (a == "--domain" && i + 1 < argc) base_domain_id = std::stoi(argv[++i]);
        else if (a == "--tag" && i + 1 < argc) tag = argv[++i];
        else if (a == "--csv" && i + 1 < argc) csv_path = argv[++i];
    }

    if (model_path.empty()) {
        std::cerr << "Usage: ev_llm_bench --model <path> [--prompt-lens 64,256,512] "
                     "[--max-new-tokens 64] [--runs 3] [--warmup 1] [--sample-dmc-hz 100] [--tag name] [--csv path]\n";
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
                   "eff_bw_gbs,sdk_mem_mb,vm_hwm_mb,load_ms,"
                   "dmc_samples,dmc_transitions,dmc_freq_mhz,dmc_mean_load_pct,dmc_p95_load_pct,"
                   "dmc_peak_bw_gbs,dmc_meas_bw_gbs,dmc_bytes_per_tok,meas_to_est_ratio\n";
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
        std::vector<double> dmc_load_v, dmc_p95_v, dmc_freq_v, dmc_samp_v, dmc_trans_v;
        int last_prefill_tok = 0, last_gen_tok = 0;
        double last_sdk_mem = 0.0, last_hwm = 0.0;

        for (int r = 0; r < runs; ++r) {
            DmcSampler sampler(sample_dmc_hz);
            DmcSummary dmc{};
            ev::RkllmRunner::DecodeWindowHook dhook;
            if (sample_dmc_hz > 0) {
                dhook = [&](bool starting) {
                    if (starting) sampler.start();
                    else dmc = sampler.stop();
                };
            }
            ev::RkllmRunMetrics m;
            if (!runner.run_prompt(prompt, m, true, false, {}, dhook)) {
                sampler.stop();
                std::cerr << "Run failed for target=" << target << " iter=" << r << "\n";
                return 4;
            }
            if (sample_dmc_hz > 0 && dmc.samples == 0) {
                dmc = sampler.stop();
            }
            prefill_ms_v.push_back(m.prefill_ms);
            ttft_ms_v.push_back(m.ttft_ms);
            prefill_tps_v.push_back(m.prefill_tok_s);
            gen_ms_v.push_back(m.generate_ms);
            decode_tps_v.push_back(m.decode_tok_s);
            tpot_p50_v.push_back(m.tpot_p50_ms);
            tpot_p99_v.push_back(m.tpot_p99_ms);
            if (dmc.samples > 0) {
                dmc_samp_v.push_back(dmc.samples);
                dmc_trans_v.push_back(dmc.transitions);
                dmc_load_v.push_back(dmc.mean_load_pct);
                dmc_p95_v.push_back(dmc.p95_load_pct);
                dmc_freq_v.push_back(dmc.mean_freq_mhz);
            }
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

        const int dmc_samples = dmc_samp_v.empty() ? 0 : static_cast<int>(median(dmc_samp_v));
        const int dmc_trans = dmc_trans_v.empty() ? 0 : static_cast<int>(median(dmc_trans_v));
        const double dmc_freq_mhz = dmc_freq_v.empty() ? 0.0 : median(dmc_freq_v);
        const double dmc_load_pct = dmc_load_v.empty() ? 0.0 : median(dmc_load_v);
        const double dmc_p95_pct = dmc_p95_v.empty() ? 0.0 : median(dmc_p95_v);
        const double dmc_peak_bw_gbs = (dmc_freq_mhz / 1000.0) * 2.0 * 8.0;
        const double dmc_meas_bw_gbs = (dmc_load_pct / 100.0) * dmc_peak_bw_gbs;
        const double dmc_bytes_per_tok = (d_tps > 0.0) ? ((dmc_meas_bw_gbs * 1e9) / d_tps) : 0.0;
        const double meas_to_est = (model_bytes > 0) ? (dmc_bytes_per_tok / static_cast<double>(model_bytes)) : 0.0;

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
                  << " vm_hwm_mb=" << last_hwm;
        if (sample_dmc_hz > 0) {
            std::cout << " dmc_samples=" << dmc_samples
                      << " dmc_transitions=" << dmc_trans
                      << " dmc_freq_mhz=" << dmc_freq_mhz
                      << " dmc_mean_load_pct=" << dmc_load_pct
                      << " dmc_p95_load_pct=" << dmc_p95_pct
                      << " dmc_peak_bw_gbs=" << dmc_peak_bw_gbs
                      << " dmc_meas_bw_gbs=" << dmc_meas_bw_gbs
                      << " dmc_bytes_per_tok=" << dmc_bytes_per_tok
                      << " meas_to_est_ratio=" << meas_to_est;
        }
        std::cout << "\n";

        if (csv) {
            csv << std::fixed << std::setprecision(3)
                << tag << "," << model_bytes << "," << target << ","
                << last_prefill_tok << "," << p_ms << "," << ttft << "," << p_tps << ","
                << last_gen_tok << "," << g_ms << "," << d_tps << ","
                << tpot50 << "," << tpot99 << "," << eff_bw_gbs << ","
                << last_sdk_mem << "," << last_hwm << "," << runner.load_ms() << ","
                << dmc_samples << "," << dmc_trans << "," << dmc_freq_mhz << ","
                << dmc_load_pct << "," << dmc_p95_pct << "," << dmc_peak_bw_gbs << ","
                << dmc_meas_bw_gbs << "," << dmc_bytes_per_tok << "," << meas_to_est << "\n";
        }
    }
    return 0;
}
