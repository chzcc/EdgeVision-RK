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

private:
    std::size_t dim_ = 512;
    std::vector<std::size_t> ids_;
    std::vector<float> fp32_data_;
    std::vector<std::uint16_t> fp16_data_;
    std::vector<std::int8_t> i8_data_;
    std::vector<float> i8_scales_;
};

}  // namespace ev
