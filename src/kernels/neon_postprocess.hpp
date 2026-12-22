#pragma once

#include "inference/tensor_view.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace ev {

// Scalar reference and ARMv8.2 NEON decoders operating directly on RKNN native
// NC1HWC2 (or NCHW/NHWC fallback) tensors without runtime repack/copy.
class NativeYoloPostProcess {
public:
    explicit NativeYoloPostProcess(float conf_threshold = 0.25f, float nms_threshold = 0.45f,
                                   std::size_t max_det = 0,
                                   PostprocessBackend backend = PostprocessBackend::Auto);

    void set_backend(PostprocessBackend backend) { backend_ = backend; }
    PostprocessBackend backend() const { return backend_; }
    bool using_neon() const;

    bool run(const std::array<NativeYoloHead, 3>& heads, const LetterboxInfo& lb,
             std::vector<Detection>& out, PostprocessCounts* counts = nullptr);

    bool run_seg(const std::array<NativeYoloHead, 3>& heads, const LetterboxInfo& lb,
                 std::vector<SegDetection>& out, PostprocessCounts* counts = nullptr);

private:
    struct Candidate {
        Detection box;
        int head_idx = 0;
        int h = 0;
        int w = 0;
    };

    float conf_threshold_;
    float nms_threshold_;
    std::size_t max_det_;
    PostprocessBackend backend_;
    std::vector<Candidate> candidates_;
};

// Utility to convert IEEE-754 binary16 bits to float32 (uses ARMv8.2 FP16
// hardware instruction when available).
float fp16_bits_to_f32(std::uint16_t bits);

// Pack an NCHW buffer into NC1HWC2 layout (primarily for unit tests and parity checks).
std::vector<std::uint8_t> pack_nchw_to_nc1hwc2(const void* src, int c, int h, int w,
                                                int c2, int w_stride, std::size_t elem_size);

}  // namespace ev
