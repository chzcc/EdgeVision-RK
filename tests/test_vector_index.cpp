#include "kernels/vector_index.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iostream>
#include <limits>
#include <random>
#include <stdexcept>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

namespace {

void expect(bool cond, const std::string& msg) {
    if (!cond) {
        throw std::runtime_error(msg);
    }
}

void normalize_vec(std::vector<float>& v) {
    double norm_sq = 0.0;
    for (float x : v) {
        norm_sq += static_cast<double>(x) * static_cast<double>(x);
    }
    if (norm_sq > 0.0) {
        const double inv = 1.0 / std::sqrt(norm_sq);
        for (float& x : v) {
            x = static_cast<float>(static_cast<double>(x) * inv);
        }
    }
}

struct ClusteredDataset {
    std::vector<std::vector<float>> vectors;
    std::vector<std::vector<float>> queries;
    std::vector<std::size_t> planted_top1;
};

ClusteredDataset build_clustered_dataset(std::size_t count, std::size_t dim,
                                         std::size_t num_queries, std::uint32_t seed) {
    std::mt19937 rng(seed);
    std::normal_distribution<float> norm_dist(0.0f, 1.0f);
    std::normal_distribution<float> cluster_noise(0.0f, 0.22f);
    std::normal_distribution<float> query_noise(0.0f, 0.08f);

    const std::size_t num_clusters = std::max<std::size_t>(8, count / 16);
    std::vector<std::vector<float>> centroids(num_clusters, std::vector<float>(dim));
    for (auto& c : centroids) {
        for (float& x : c) {
            x = norm_dist(rng);
        }
        normalize_vec(c);
    }

    ClusteredDataset ds;
    ds.vectors.resize(count, std::vector<float>(dim));
    for (std::size_t i = 0; i < count; ++i) {
        const auto& c = centroids[i % num_clusters];
        for (std::size_t d = 0; d < dim; ++d) {
            ds.vectors[i][d] = c[d] + cluster_noise(rng);
        }
        normalize_vec(ds.vectors[i]);
    }

    ds.queries.resize(num_queries, std::vector<float>(dim));
    ds.planted_top1.resize(num_queries);
    for (std::size_t q = 0; q < num_queries; ++q) {
        const std::size_t target = (q * (count / num_queries) + (q * 7)) % count;
        ds.planted_top1[q] = target;
        for (std::size_t d = 0; d < dim; ++d) {
            ds.queries[q][d] = ds.vectors[target][d] + query_noise(rng);
        }
        // Intentionally leave some queries unnormalized to test query L2-normalization.
        if (q % 3 == 0) {
            const float scale = 3.5f + static_cast<float>(q % 5);
            for (float& x : ds.queries[q]) {
                x *= scale;
            }
        }
    }
    return ds;
}

void test_constructor_and_validation() {
    bool threw_zero = false;
    try {
        ev::VectorIndex bad(0);
        (void)bad;
    } catch (const std::invalid_argument&) {
        threw_zero = true;
    }
    expect(threw_zero, "VectorIndex(0) should throw std::invalid_argument");

    bool threw_unaligned = false;
    try {
        ev::VectorIndex bad(500);
        (void)bad;
    } catch (const std::invalid_argument&) {
        threw_unaligned = true;
    }
    expect(threw_unaligned, "VectorIndex(500) should throw std::invalid_argument");

    ev::VectorIndex idx(64);
    expect(idx.dim() == 64, "dim() mismatch");
    expect(idx.size() == 0, "initial size() should be 0");
    expect(!idx.add(1, nullptr), "add(nullptr) should return false");

    std::vector<float> bad_vec(64, 1.0f);
    bad_vec[17] = std::numeric_limits<float>::quiet_NaN();
    expect(!idx.add(2, bad_vec.data()), "add(NaN) should return false");

    bad_vec[17] = std::numeric_limits<float>::infinity();
    expect(!idx.add(3, bad_vec.data()), "add(Inf) should return false");
    expect(idx.size() == 0, "failed adds must not modify index size");

    std::vector<ev::SearchHit> hits;
    expect(!idx.top_k(nullptr, 5, ev::SearchBackend::ScalarFp32, hits), "top_k(nullptr) should fail");
    expect(!idx.top_k(bad_vec.data(), 5, ev::SearchBackend::NeonDotProdI8, hits),
           "top_k(Inf) should fail");

    std::vector<float> valid(64, 0.25f);
    expect(idx.top_k(valid.data(), 5, ev::SearchBackend::NeonFp16, hits),
           "top_k on empty index should succeed");
    expect(hits.empty(), "top_k on empty index should return empty hits");
}

void test_edge_cases_and_tie_break() {
    constexpr std::size_t kDim = 64;
    ev::VectorIndex idx(kDim);

    std::vector<float> zero_vec(kDim, 0.0f);
    std::vector<float> unit_x(kDim, 0.0f);
    unit_x[0] = 5.0f;  // unnormalized; should normalize to [1, 0, ...]

    expect(idx.add(10, zero_vec.data()), "add(zero_vec) failed");
    expect(idx.add(20, unit_x.data()), "add(unit_x) failed");
    expect(idx.add(5, unit_x.data()), "add(duplicate unit_x) failed");
    expect(idx.size() == 3, "expected 3 vectors");

    const std::array<ev::SearchBackend, 4> backends{
        ev::SearchBackend::ScalarFp32,
        ev::SearchBackend::NeonFp32,
        ev::SearchBackend::NeonFp16,
        ev::SearchBackend::NeonDotProdI8,
    };

    for (const auto backend : backends) {
        std::vector<ev::SearchHit> hits;
        // k > size()
        expect(idx.top_k(unit_x.data(), 10, backend, hits), "top_k(k > size) failed");
        expect(hits.size() == 3, "k > size should clamp to size()");
        expect(hits[0].id == 5 && hits[1].id == 20 && hits[2].id == 10,
               "tie-break should prefer smaller id (5 before 20) and zero-norm last (10)");
        expect(std::abs(hits[0].score - 1.0f) < 0.02f, "self-similarity should be ~1.0");
        expect(std::abs(hits[2].score) < 1e-6f, "zero-norm vector dot product should be 0.0");

        // Zero query vector
        expect(idx.top_k(zero_vec.data(), 2, backend, hits), "top_k(zero_query) failed");
        expect(hits.size() == 2, "zero query should still return k hits");
        expect(hits[0].id == 5 && hits[1].id == 10,
               "zero query tie-break should sort by smallest id");
        expect(hits[0].score == 0.0f && hits[1].score == 0.0f,
               "zero query scores must be 0.0");

        // k == 0
        expect(idx.top_k(unit_x.data(), 0, backend, hits), "top_k(k=0) failed");
        expect(hits.empty(), "k=0 should return empty hits");
    }
}

void test_retrieval_parity_and_memory(std::size_t count, std::size_t dim, std::uint32_t seed) {
    constexpr std::size_t kQueries = 64;
    constexpr std::size_t kTopK = 5;

    const auto ds = build_clustered_dataset(count, dim, kQueries, seed);
    ev::VectorIndex idx(dim);
    idx.reserve(count);
    for (std::size_t i = 0; i < count; ++i) {
        const std::size_t id = 1000 + i;
        expect(idx.add(id, ds.vectors[i].data()), "add failed");
    }
    expect(idx.size() == count, "unexpected index size");

    const std::size_t bytes_fp32 = idx.memory_bytes(ev::SearchBackend::NeonFp32);
    const std::size_t bytes_fp16 = idx.memory_bytes(ev::SearchBackend::NeonFp16);
    const std::size_t bytes_i8 = idx.memory_bytes(ev::SearchBackend::NeonDotProdI8);
    expect(bytes_i8 < bytes_fp16 && bytes_fp16 < bytes_fp32,
           "memory footprint ordering violated");
    const double i8_reduction = static_cast<double>(bytes_fp32) / static_cast<double>(bytes_i8);
    expect(i8_reduction > 3.9 && i8_reduction <= 4.0,
           "expected ~4x memory reduction for INT8, got " + std::to_string(i8_reduction));

    const std::array<ev::SearchBackend, 3> test_backends{
        ev::SearchBackend::NeonFp32,
        ev::SearchBackend::NeonFp16,
        ev::SearchBackend::NeonDotProdI8,
    };
    const std::array<const char*, 3> backend_names{
        "NeonFp32",
        "NeonFp16",
        "NeonDotProdI8",
    };

    for (std::size_t b = 0; b < test_backends.size(); ++b) {
        std::size_t top1_matches = 0;
        std::size_t top5_overlap_sum = 0;
        float max_score_err = 0.0f;

        for (std::size_t q = 0; q < kQueries; ++q) {
            std::vector<ev::SearchHit> ref;
            std::vector<ev::SearchHit> got;
            expect(idx.top_k(ds.queries[q].data(), kTopK, ev::SearchBackend::ScalarFp32, ref),
                   "ScalarFp32 top_k failed");
            expect(idx.top_k(ds.queries[q].data(), kTopK, test_backends[b], got),
                   std::string(backend_names[b]) + " top_k failed");
            expect(ref.size() == kTopK && got.size() == kTopK, "unexpected top_k size");
            expect(ref[0].id == 1000 + ds.planted_top1[q],
                   "ScalarFp32 missed planted nearest neighbor");

            if (got[0].id == ref[0].id) {
                ++top1_matches;
            }
            std::unordered_set<std::size_t> ref_ids;
            for (const auto& h : ref) {
                ref_ids.insert(h.id);
            }
            for (const auto& h : got) {
                if (ref_ids.count(h.id) != 0) {
                    ++top5_overlap_sum;
                }
            }
            max_score_err = std::max(max_score_err, std::abs(got[0].score - ref[0].score));
        }

        const double top1_acc = static_cast<double>(top1_matches) / static_cast<double>(kQueries);
        const double top5_overlap =
            static_cast<double>(top5_overlap_sum) / static_cast<double>(kQueries * kTopK);

        std::cout << "[M=" << count << " D=" << dim << " " << backend_names[b] << "] "
                  << "top1=" << (top1_acc * 100.0) << "% "
                  << "top5_overlap=" << (top5_overlap * 100.0) << "% "
                  << "max_top1_score_err=" << max_score_err << '\n';

        expect(top1_matches == kQueries,
               std::string(backend_names[b]) + " Top-1 match < 100% for M=" + std::to_string(count));
        expect(top5_overlap >= 0.98,
               std::string(backend_names[b]) + " Top-5 overlap < 98% for M=" + std::to_string(count));
    }
}

void test_concurrent_queries() {
    constexpr std::size_t kDim = 512;
    constexpr std::size_t kCount = 256;
    const auto ds = build_clustered_dataset(kCount, kDim, 16, 0x12345678u);

    ev::VectorIndex idx(kDim);
    idx.reserve(kCount);
    for (std::size_t i = 0; i < kCount; ++i) {
        expect(idx.add(i, ds.vectors[i].data()), "add failed");
    }

    std::vector<ev::SearchHit> expected;
    expect(idx.top_k(ds.queries[0].data(), 5, ev::SearchBackend::ScalarFp32, expected),
           "baseline top_k failed");

    constexpr int kThreads = 4;
    std::vector<std::thread> threads;
    threads.reserve(kThreads);
    for (int t = 0; t < kThreads; ++t) {
        threads.emplace_back([&, t]() {
            const auto backend = static_cast<ev::SearchBackend>(t % 4);
            for (int iter = 0; iter < 10; ++iter) {
                std::vector<ev::SearchHit> out;
                expect(idx.top_k(ds.queries[0].data(), 5, backend, out), "threaded top_k failed");
                expect(out.size() == 5 && out[0].id == expected[0].id,
                       "threaded top_k mismatch");
            }
        });
    }
    for (auto& th : threads) {
        th.join();
    }
}

void test_multithreaded_pools_and_tsan() {
    constexpr std::size_t kDim = 512;
    constexpr std::size_t kCount = 1024;
    const auto ds = build_clustered_dataset(kCount, kDim, 16, 0x77665544u);

    ev::VectorIndex idx(kDim);
    idx.reserve(kCount);
    for (std::size_t i = 0; i < kCount; ++i) {
        expect(idx.add(2000 + i, ds.vectors[i].data()), "add failed");
    }

    const std::array<ev::SearchBackend, 4> backends{
        ev::SearchBackend::ScalarFp32,
        ev::SearchBackend::NeonFp32,
        ev::SearchBackend::NeonFp16,
        ev::SearchBackend::NeonDotProdI8,
    };

    for (std::size_t nth : {std::size_t{1}, std::size_t{2}, std::size_t{4}}) {
        ev::VectorSearchPool pool(nth);
        pool.prepare(kDim, 10);
        std::vector<ev::SearchHit> out;
        out.reserve(10);
        const std::size_t cap0 = out.capacity();
        for (auto bk : backends) {
            for (std::size_t q = 0; q < 8; ++q) {
                std::vector<ev::SearchHit> ref;
                expect(idx.top_k(ds.queries[q].data(), 10, bk, ref), "ref top_k failed");
                expect(pool.top_k(idx, ds.queries[q].data(), 10, bk, out), "mt top_k failed");
                expect(out.size() == ref.size(), "mt size mismatch");
                expect(out.capacity() == cap0, "hot-path output capacity unexpectedly grew");
                for (std::size_t i = 0; i < ref.size(); ++i) {
                    expect(out[i].id == ref[i].id && std::abs(out[i].score - ref[i].score) < 1e-6f,
                           "mt top_k mismatch vs single-thread");
                }
            }
        }
    }

    // Concurrent independent VectorSearchPools querying the same const VectorIndex under TSan.
    std::vector<std::thread> callers;
    for (int c = 0; c < 4; ++c) {
        callers.emplace_back([&, c]() {
            ev::VectorSearchPool pool(2);
            pool.prepare(kDim, 5);
            std::vector<ev::SearchHit> out;
            out.reserve(5);
            for (int iter = 0; iter < 12; ++iter) {
                const auto bk = backends[(c + iter) % 4];
                const auto& q = ds.queries[(c + iter) % ds.queries.size()];
                expect(pool.top_k(idx, q.data(), 5, bk, out), "concurrent mt top_k failed");
                expect(out.size() == 5, "concurrent mt result size mismatch");
            }
        });
    }
    for (auto& th : callers) th.join();
}

}  // namespace

int main() {
    try {
        std::cout << "has_native_fp16=" << (ev::has_native_fp16() ? "true" : "false")
                  << " has_native_dotprod=" << (ev::has_native_dotprod() ? "true" : "false")
                  << '\n';
        test_constructor_and_validation();
        test_edge_cases_and_tie_break();
        test_retrieval_parity_and_memory(256, 512, 0x20260001u);
        test_retrieval_parity_and_memory(2048, 512, 0x20260002u);
        test_concurrent_queries();
        test_multithreaded_pools_and_tsan();
        std::cout << "test_vector_index: ALL PASSED\n";
        return 0;
    } catch (const std::exception& ex) {
        std::cerr << "test_vector_index FAILED: " << ex.what() << '\n';
        return 1;
    }
}
