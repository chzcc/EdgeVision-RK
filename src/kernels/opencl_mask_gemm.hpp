#pragma once

#include "kernels/mask_gemm.hpp"

#include <cstddef>
#include <string>

namespace ev {

// Singleton wrapper around Mali-G610 OpenCL FP16/FP32 tiled mask synthesis kernel.
// Uses unified-memory CL_MEM_ALLOC_HOST_PTR + clEnqueueMapBuffer to avoid
// redundant copies on RK3588. Safe to call when OpenCL is unavailable (returns false).
class OpenClMaskGemm {
public:
    static OpenClMaskGemm& instance();

    bool available() const;
    const std::string& device_name() const;
    bool supports_fp16() const;

    bool run_full(const float* coeffs, std::size_t n_obj,
                  const float* proto, int proto_c, int proto_h, int proto_w,
                  float* out_masks, MaskTimings* timings);

private:
    OpenClMaskGemm();
    ~OpenClMaskGemm();
    OpenClMaskGemm(const OpenClMaskGemm&) = delete;
    OpenClMaskGemm& operator=(const OpenClMaskGemm&) = delete;

    struct Impl;
    Impl* impl_;
};

}  // namespace ev
