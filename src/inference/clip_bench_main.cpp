// M8 benchmark CLI:
//   --mode index_bench : ScalarFp32 vs NeonFp32 vs NeonFp16 vs NeonDotProdI8 (vdotq_s32)
//                        across M = 1000, 10000, 50000 512-dim embeddings.
//   --mode vit_ab      : CLIP-ViT-B/32 FP16 vs Pure INT8 vs Hybrid FP16/INT8 latency,
//                        embedding cosine similarity, and text-to-image Recall@1 / Recall@5.

#include "inference/rknn_clip.hpp"
#include "kernels/vector_index.hpp"

#include <opencv2/core.hpp>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>
#include <rknn_api.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <random>
#include <sstream>
#include <string>
#include <unordered_set>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Us = std::chrono::duration<double, std::micro>;
using Ms = std::chrono::duration<double, std::milli>;

double pct(std::vector<double> v, double p) {
    if (v.empty()) return 0.0;
    std::sort(v.begin(), v.end());
    const std::size_t idx = std::min(v.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(v.size() - 1))));
    return v[idx];
}

double cosine_sim(const std::vector<float>& a, const std::vector<float>& b) {
    double d = 0.0, na = 0.0, nb = 0.0;
    for (std::size_t i = 0; i < a.size(); ++i) {
        d += static_cast<double>(a[i]) * b[i];
        na += static_cast<double>(a[i]) * a[i];
        nb += static_cast<double>(b[i]) * b[i];
    }
    const double den = std::sqrt(na * nb);
    return den > 0.0 ? d / den : 0.0;
}

cv::Mat preprocess_clip_224(const std::string& path) {
    cv::Mat img = cv::imread(path, cv::IMREAD_COLOR);
    if (img.empty()) return {};
    cv::cvtColor(img, img, cv::COLOR_BGR2RGB);
    const int side = std::min(img.cols, img.rows);
    const int x0 = (img.cols - side) / 2;
    const int y0 = (img.rows - side) / 2;
    cv::Mat crop = img(cv::Rect(x0, y0, side, side));
    cv::Mat resized;
    cv::resize(crop, resized, cv::Size(224, 224), 0, 0, cv::INTER_AREA);
    if (!resized.isContinuous()) resized = resized.clone();
    return resized;
}

std::vector<std::size_t> parse_csv_sizes(const std::string& s) {
    std::vector<std::size_t> out;
    std::stringstream ss(s);
    std::string tok;
    while (std::getline(ss, tok, ',')) {
        if (!tok.empty()) out.push_back(static_cast<std::size_t>(std::stoull(tok)));
    }
    return out;
}

int run_index_bench(const std::string& csv_out, const std::vector<std::size_t>& sizes,
                    const std::vector<std::size_t>& thread_counts, bool pin_a76) {
    constexpr std::size_t kDim = 512;
    constexpr std::size_t kK = 5;
    constexpr int kQueries = 50;
    const std::array<std::pair<const char*, ev::SearchBackend>, 4> backends{{
        {"scalar_fp32", ev::SearchBackend::ScalarFp32},
        {"neon_fp32", ev::SearchBackend::NeonFp32},
        {"neon_fp16", ev::SearchBackend::NeonFp16},
        {"neon_dotprod_i8", ev::SearchBackend::NeonDotProdI8},
    }};
    const std::vector<int> a76_cpus{4, 5, 6, 7};

    std::cout << "INDEX_CAPS native_fp16=" << ev::has_native_fp16()
              << " native_dotprod=" << ev::has_native_dotprod()
              << " pin_a76=" << (pin_a76 ? 1 : 0) << "\n";

    std::ofstream csv;
    if (!csv_out.empty()) {
        csv.open(csv_out);
        csv << "num_vecs,dim,threads,backend,mem_mb,p50_us,p99_us,eff_bw_gbs,top1_parity,top5_recall\n";
    }

    std::mt19937 rng(20261222);
    std::normal_distribution<float> dist(0.0f, 1.0f);

    for (std::size_t n : sizes) {
        ev::VectorIndex idx(kDim);
        idx.reserve(n);
        std::vector<float> tmp(kDim);
        for (std::size_t i = 0; i < n; ++i) {
            for (std::size_t d = 0; d < kDim; ++d) tmp[d] = dist(rng);
            idx.add(i, tmp.data());
        }

        std::vector<std::vector<float>> queries(kQueries, std::vector<float>(kDim));
        for (int q = 0; q < kQueries; ++q) {
            for (std::size_t d = 0; d < kDim; ++d) queries[q][d] = dist(rng);
        }

        std::vector<std::vector<ev::SearchHit>> ref_hits(kQueries);
        const bool run_scalar_ref = (n <= 50000);
        if (run_scalar_ref) {
            for (int q = 0; q < kQueries; ++q) {
                idx.top_k(queries[q].data(), kK, ev::SearchBackend::ScalarFp32, ref_hits[q]);
            }
        }

        for (std::size_t th : thread_counts) {
            std::vector<int> pins;
            if (pin_a76) {
                for (std::size_t i = 0; i < std::min(th, a76_cpus.size()); ++i) {
                    pins.push_back(a76_cpus[i]);
                }
            }
            ev::VectorSearchPool pool(th, pins);
            pool.prepare(kDim, kK);
            std::vector<ev::SearchHit> hits;
            hits.reserve(kK);

            for (const auto& [name, bk] : backends) {
                // Skip slow single-thread scalar_fp32 at M=200k to keep sweep bounded.
                if (bk == ev::SearchBackend::ScalarFp32 && n > 50000 && th == 1) continue;
                for (int w = 0; w < 5; ++w) {
                    pool.top_k(idx, queries[w % kQueries].data(), kK, bk, hits);
                }
                std::vector<double> times_us;
                times_us.reserve(kQueries);
                int top1_ok = 0;
                int top5_hit = 0;
                for (int q = 0; q < kQueries; ++q) {
                    const auto t0 = Clock::now();
                    pool.top_k(idx, queries[q].data(), kK, bk, hits);
                    times_us.push_back(Us(Clock::now() - t0).count());
                    if (!run_scalar_ref && bk == ev::SearchBackend::NeonFp32 && th == thread_counts.front()) {
                        ref_hits[q] = hits;
                    }
                    if (!hits.empty() && !ref_hits[q].empty() && hits[0].id == ref_hits[q][0].id) {
                        ++top1_ok;
                    }
                    std::unordered_set<std::size_t> ref_set;
                    for (const auto& h : ref_hits[q]) ref_set.insert(h.id);
                    for (const auto& h : hits) {
                        if (ref_set.count(h.id)) ++top5_hit;
                    }
                }
                const double p50 = pct(times_us, 0.50);
                const double p99 = pct(times_us, 0.99);
                const double mem_bytes = static_cast<double>(idx.memory_bytes(bk));
                const double mem_mb = mem_bytes / (1024.0 * 1024.0);
                const double bw_gbs = p50 > 0.0 ? (mem_bytes / (p50 * 1e-6)) / 1e9 : 0.0;
                const double top1_pct = 100.0 * top1_ok / kQueries;
                const double top5_pct = 100.0 * top5_hit / (kQueries * kK);
                std::cout << std::fixed << std::setprecision(2)
                          << "INDEX n=" << n << " dim=" << kDim
                          << " threads=" << th
                          << " backend=" << name
                          << " mem_mb=" << mem_mb
                          << " p50_us=" << p50 << " p99_us=" << p99
                          << " eff_bw_gbs=" << bw_gbs
                          << " top1=" << top1_pct << "%"
                          << " top5=" << top5_pct << "%\n";
                if (csv.is_open()) {
                    csv << n << "," << kDim << "," << th << "," << name << "," << mem_mb << ","
                        << p50 << "," << p99 << "," << bw_gbs << "," << top1_pct << "," << top5_pct << "\n";
                }
            }
        }
    }
    return 0;
}

struct QueryEntry {
    std::string label;
    std::string gt_image;
    std::array<std::int32_t, ev::kClipSeqLen> tokens{};
};

std::vector<QueryEntry> load_queries(const std::string& path) {
    // Format per line: gt_image|text_label|t0,t1,...,t19
    std::vector<QueryEntry> out;
    std::ifstream in(path);
    std::string line;
    while (std::getline(in, line)) {
        if (line.empty()) continue;
        std::stringstream ss(line);
        std::string gt, label, toks;
        if (!std::getline(ss, gt, '|') || !std::getline(ss, label, '|') || !std::getline(ss, toks)) {
            continue;
        }
        QueryEntry q;
        q.gt_image = gt;
        q.label = label;
        q.tokens.fill(49407);
        std::stringstream ts(toks);
        std::string item;
        int idx = 0;
        while (std::getline(ts, item, ',') && idx < ev::kClipSeqLen) {
            q.tokens[idx++] = static_cast<std::int32_t>(std::stoi(item));
        }
        out.push_back(std::move(q));
    }
    return out;
}

int run_vit_ab(const std::string& eval_dir, const std::string& img_list,
               const std::string& text_model, const std::string& queries_file,
               const std::vector<std::pair<std::string, std::string>>& variants,
               const std::string& ranks_dir) {
    std::vector<std::string> names;
    {
        std::ifstream in(img_list);
        std::string line;
        while (std::getline(in, line)) {
            if (!line.empty()) names.push_back(line);
        }
    }
    std::vector<cv::Mat> imgs;
    std::vector<std::string> valid_names;
    for (const auto& n : names) {
        cv::Mat m = preprocess_clip_224(eval_dir + "/" + n);
        if (!m.empty()) {
            imgs.push_back(std::move(m));
            valid_names.push_back(n);
        }
    }
    if (imgs.empty()) {
        std::cerr << "No valid images loaded\n";
        return 1;
    }

    const auto queries = load_queries(queries_file);
    std::vector<std::vector<float>> text_embs;
    if (!text_model.empty() && !queries.empty()) {
        ev::RknnClipText txt(text_model, RKNN_NPU_CORE_0);
        if (!txt.init()) return 1;
        std::vector<double> t_run;
        for (const auto& q : queries) {
            std::vector<float> emb;
            double r_ms = 0.0;
            if (!txt.encode_tokens(q.tokens, emb, &r_ms, nullptr)) return 1;
            t_run.push_back(r_ms);
            text_embs.push_back(std::move(emb));
        }
        std::cout << std::fixed << std::setprecision(3)
                  << "CLIP_TEXT queries=" << queries.size()
                  << " run_p50_ms=" << pct(t_run, 0.50)
                  << " run_p99_ms=" << pct(t_run, 0.99) << "\n";
    }

    std::vector<std::vector<float>> ref_img_embs;
    for (const auto& [label, model_path] : variants) {
        ev::RknnClipImage enc(model_path, RKNN_NPU_CORE_0);
        if (!enc.init()) return 1;
        // Warmup
        std::vector<float> warm_emb;
        for (int w = 0; w < 5; ++w) {
            if (!enc.encode(imgs[0].data, warm_emb, nullptr, nullptr)) return 1;
        }
        std::vector<double> run_ms, tot_ms;
        std::vector<std::vector<float>> img_embs;
        img_embs.reserve(imgs.size());
        for (const auto& im : imgs) {
            std::vector<float> emb;
            double r = 0.0, t = 0.0;
            if (!enc.encode(im.data, emb, &r, &t)) return 1;
            run_ms.push_back(r);
            tot_ms.push_back(t);
            img_embs.push_back(std::move(emb));
        }
        if (ref_img_embs.empty()) {
            ref_img_embs = img_embs;
        }
        double min_cos = 1.0, sum_cos = 0.0;
        for (std::size_t i = 0; i < img_embs.size(); ++i) {
            const double c = cosine_sim(ref_img_embs[i], img_embs[i]);
            min_cos = std::min(min_cos, c);
            sum_cos += c;
        }
        const double mean_cos = sum_cos / static_cast<double>(img_embs.size());

        // Evaluate text-to-image retrieval via VectorIndex (NeonFp32 and NeonDotProdI8) up to R@10.
        int r1_fp32 = 0, r5_fp32 = 0, r10_fp32 = 0;
        int r1_i8 = 0, r5_i8 = 0, r10_i8 = 0;
        if (!text_embs.empty()) {
            std::ofstream rank_csv;
            if (!ranks_dir.empty()) {
                std::filesystem::create_directories(ranks_dir);
                rank_csv.open(ranks_dir + "/ranks_" + label + ".csv");
                if (rank_csv) rank_csv << "query_idx,gt_image,rank_fp32,rank_i8dot\n";
            }
            ev::VectorIndex vidx(enc.embedding_dim());
            vidx.reserve(img_embs.size());
            for (std::size_t i = 0; i < img_embs.size(); ++i) {
                vidx.add(i, img_embs[i].data());
            }
            const std::size_t search_k = img_embs.size();
            for (std::size_t qi = 0; qi < queries.size(); ++qi) {
                std::vector<ev::SearchHit> h32, h8;
                vidx.top_k(text_embs[qi].data(), search_k, ev::SearchBackend::NeonFp32, h32);
                vidx.top_k(text_embs[qi].data(), search_k, ev::SearchBackend::NeonDotProdI8, h8);
                auto find_rank = [&](const std::vector<ev::SearchHit>& hs) -> int {
                    for (std::size_t k = 0; k < hs.size(); ++k) {
                        if (valid_names[hs[k].id] == queries[qi].gt_image) {
                            return static_cast<int>(k + 1);
                        }
                    }
                    return -1;
                };
                const int rk32 = find_rank(h32);
                const int rk8 = find_rank(h8);
                if (rk32 > 0 && rk32 <= 1) ++r1_fp32;
                if (rk32 > 0 && rk32 <= 5) ++r5_fp32;
                if (rk32 > 0 && rk32 <= 10) ++r10_fp32;
                if (rk8 > 0 && rk8 <= 1) ++r1_i8;
                if (rk8 > 0 && rk8 <= 5) ++r5_i8;
                if (rk8 > 0 && rk8 <= 10) ++r10_i8;
                if (rank_csv) {
                    rank_csv << qi << "," << queries[qi].gt_image << "," << rk32 << "," << rk8 << "\n";
                }
            }
        }
        const double qn = std::max<std::size_t>(1, queries.size());
        std::cout << std::fixed << std::setprecision(4)
                  << "VIT variant=" << label
                  << " imgs=" << imgs.size()
                  << " queries=" << queries.size()
                  << " run_p50_ms=" << pct(run_ms, 0.50)
                  << " run_p99_ms=" << pct(run_ms, 0.99)
                  << " tot_p50_ms=" << pct(tot_ms, 0.50)
                  << " cos_mean=" << mean_cos
                  << " cos_min=" << min_cos
                  << " R@1_fp32=" << (100.0 * r1_fp32 / qn) << "%"
                  << " R@5_fp32=" << (100.0 * r5_fp32 / qn) << "%"
                  << " R@10_fp32=" << (100.0 * r10_fp32 / qn) << "%"
                  << " R@1_i8dot=" << (100.0 * r1_i8 / qn) << "%"
                  << " R@5_i8dot=" << (100.0 * r5_i8 / qn) << "%"
                  << " R@10_i8dot=" << (100.0 * r10_i8 / qn) << "%\n";
    }
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    try {
        cv::setNumThreads(0);
        std::string mode = "index_bench", csv, eval_dir, img_list, text_model, queries_file, ranks_dir;
        std::string sizes_arg = "1000,10000,50000";
        std::string threads_arg = "1";
        bool pin_a76 = false;
        std::vector<std::pair<std::string, std::string>> variants;
        for (int i = 1; i < argc; ++i) {
            std::string k = argv[i];
            auto next = [&]() -> std::string {
                if (i + 1 >= argc) throw std::runtime_error("Missing value for " + k);
                return argv[++i];
            };
            if (k == "--mode") mode = next();
            else if (k == "--csv") csv = next();
            else if (k == "--sizes") sizes_arg = next();
            else if (k == "--threads") threads_arg = next();
            else if (k == "--pin-a76") pin_a76 = true;
            else if (k == "--eval-dir") eval_dir = next();
            else if (k == "--list") img_list = next();
            else if (k == "--text-model") text_model = next();
            else if (k == "--queries") queries_file = next();
            else if (k == "--ranks-out") ranks_dir = next();
            else if (k == "--variant") {
                const std::string spec = next();
                const auto pos = spec.find(':');
                if (pos == std::string::npos) throw std::runtime_error("Expected label:path for --variant");
                variants.emplace_back(spec.substr(0, pos), spec.substr(pos + 1));
            }
        }
        if (mode == "index_bench") {
            return run_index_bench(csv, parse_csv_sizes(sizes_arg), parse_csv_sizes(threads_arg), pin_a76);
        }
        if (mode == "vit_ab") return run_vit_ab(eval_dir, img_list, text_model, queries_file, variants, ranks_dir);
        std::cerr << "Unknown mode: " << mode << "\n";
        return 1;
    } catch (const std::exception& e) {
        std::cerr << "Error: " << e.what() << "\n";
        return 1;
    }
}
