#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

enum class SearchBackend {
    ScalarFp32,
    NeonFp32,
    NeonFp16,
    NeonDotProdI8,
};

struct SearchHit {
    std::size_t id = 0;
    float score = 0.0f;
};

// Runtime/compile-time capability queries for ARMv8.2 SIMD kernels.
bool has_native_fp16() noexcept;
bool has_native_dotprod() noexcept;

// In-memory brute-force L2-normalized vector index supporting FP32, FP16, and
// symmetric per-vector INT8 backends with ARMv8.2 NEON/DotProd acceleration.
class VectorIndex {
public:
    explicit VectorIndex(std::size_t dim = 512);

    void reserve(std::size_t count);

    // L2-normalizes vec and stores FP32, FP16, and symmetric INT8 representations.
    // Returns false if vec is null or contains non-finite values.
    bool add(std::size_t id, const float* vec);

    std::size_t size() const noexcept;
    std::size_t dim() const noexcept;
    std::size_t memory_bytes(SearchBackend backend) const noexcept;

    // L2-normalizes query once, runs dot-product search under the requested
    // backend, and returns up to k hits sorted by descending score (tie-break
    // by smaller id).
    bool top_k(const float* query, std::size_t k, SearchBackend backend,
               std::vector<SearchHit>& out) const;

    // Scans a contiguous shard [begin, end) using a pre-normalized query buffer.
    // Writes up to k sorted hits into shard_out without allocating when pre-reserved.
    void scan_shard(const float* q_fp32, const std::uint16_t* q_fp16,
                    const std::int8_t* q_i8, float q_scale,
                    std::size_t begin, std::size_t end, std::size_t k,
                    SearchBackend backend, std::vector<SearchHit>& shard_out) const;

private:
    friend class VectorSearchPool;

    std::size_t dim_ = 512;
    std::vector<std::size_t> ids_;
    std::vector<float> fp32_data_;
    std::vector<std::uint16_t> fp16_data_;
    std::vector<std::int8_t> i8_data_;
    std::vector<float> i8_scales_;
};

// Persistent multithreaded sharded search pool with pre-allocated scratch buffers
// (zero heap allocation on steady-state hot path). Caller owns one shard; num_threads-1
// helper threads own the remaining shards and are cleanly joined on destruction.
class VectorSearchPool {
public:
    explicit VectorSearchPool(std::size_t num_threads = 1,
                              std::vector<int> pin_cpus = {});
    ~VectorSearchPool();

    VectorSearchPool(const VectorSearchPool&) = delete;
    VectorSearchPool& operator=(const VectorSearchPool&) = delete;

    std::size_t num_threads() const noexcept;

    // Pre-allocates query and per-shard buffers for zero-allocation hot-path top_k().
    void prepare(std::size_t dim, std::size_t max_k);

    bool top_k(const VectorIndex& index, const float* query, std::size_t k,
               SearchBackend backend, std::vector<SearchHit>& out);

private:
    struct Impl;
    Impl* impl_ = nullptr;
};

}  // namespace ev
