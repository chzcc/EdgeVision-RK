#include "inference/rknn_clip.hpp"

#include "common/logger.hpp"

#include <rknn_api.h>

#include <chrono>
#include <cmath>
#include <cstring>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;
constexpr int kClipImgSize = 224;

bool ok(int rc, const char* op) {
    if (rc == RKNN_SUCC) return true;
    EV_LOG_ERROR(op, " failed: ", rc);
    return false;
}

void l2_normalize(std::vector<float>& v) {
    double sq = 0.0;
    for (float x : v) sq += static_cast<double>(x) * x;
    if (sq > 0.0) {
        const float inv = static_cast<float>(1.0 / std::sqrt(sq));
        for (float& x : v) x *= inv;
    }
}

}  // namespace

struct RknnClipImage::Impl {
    rknn_context ctx = 0;
    std::size_t dim = 0;
    ~Impl() {
        if (ctx != 0) rknn_destroy(ctx);
    }
};

RknnClipImage::RknnClipImage(std::string model_path, int core_mask)
    : model_path_(std::move(model_path)), core_mask_(core_mask) {}
RknnClipImage::~RknnClipImage() = default;

bool RknnClipImage::init() {
    if (impl_) return true;
    auto st = std::make_unique<Impl>();
    if (!ok(rknn_init(&st->ctx, model_path_.data(), 0, 0, nullptr), "rknn_init(clip_img)")) {
        return false;
    }
    if (!ok(rknn_set_core_mask(st->ctx, static_cast<rknn_core_mask>(core_mask_)), "rknn_set_core_mask(clip_img)")) {
        return false;
    }
    rknn_tensor_attr in_attr{};
    in_attr.index = 0;
    if (!ok(rknn_query(st->ctx, RKNN_QUERY_INPUT_ATTR, &in_attr, sizeof(in_attr)), "RKNN_QUERY_INPUT_ATTR(clip_img)")) {
        return false;
    }
    rknn_tensor_attr out_attr{};
    out_attr.index = 0;
    if (!ok(rknn_query(st->ctx, RKNN_QUERY_OUTPUT_ATTR, &out_attr, sizeof(out_attr)), "RKNN_QUERY_OUTPUT_ATTR(clip_img)")) {
        return false;
    }
    st->dim = out_attr.n_elems;
    EV_LOG_INFO("CLIP image loaded: ", model_path_, " in_type=", get_type_string(in_attr.type),
                " out_dim=", st->dim, " out_type=", get_type_string(out_attr.type));
    impl_ = std::move(st);
    return true;
}

std::size_t RknnClipImage::embedding_dim() const { return impl_ ? impl_->dim : 0; }

bool RknnClipImage::encode(const std::uint8_t* rgb_224x224, std::vector<float>& embedding,
                           double* run_ms, double* total_ms) {
    if (!impl_ || !rgb_224x224) return false;
    const auto t0 = Clock::now();
    rknn_input in{};
    in.index = 0;
    in.buf = const_cast<std::uint8_t*>(rgb_224x224);
    in.size = static_cast<std::uint32_t>(kClipImgSize * kClipImgSize * 3);
    in.type = RKNN_TENSOR_UINT8;
    in.fmt = RKNN_TENSOR_NHWC;
    if (!ok(rknn_inputs_set(impl_->ctx, 1, &in), "rknn_inputs_set(clip_img)")) return false;

    const auto t1 = Clock::now();
    if (!ok(rknn_run(impl_->ctx, nullptr), "rknn_run(clip_img)")) return false;
    const auto t2 = Clock::now();

    rknn_output out{};
    out.index = 0;
    out.want_float = 1;
    if (!ok(rknn_outputs_get(impl_->ctx, 1, &out, nullptr), "rknn_outputs_get(clip_img)")) return false;
    embedding.resize(impl_->dim);
    std::memcpy(embedding.data(), out.buf, impl_->dim * sizeof(float));
    rknn_outputs_release(impl_->ctx, 1, &out);
    l2_normalize(embedding);
    const auto t3 = Clock::now();
    if (run_ms) *run_ms = Ms(t2 - t1).count();
    if (total_ms) *total_ms = Ms(t3 - t0).count();
    return true;
}

struct RknnClipText::Impl {
    rknn_context ctx = 0;
    rknn_tensor_type input_type = RKNN_TENSOR_INT32;
    std::size_t dim = 0;
    ~Impl() {
        if (ctx != 0) rknn_destroy(ctx);
    }
};

RknnClipText::RknnClipText(std::string model_path, int core_mask)
    : model_path_(std::move(model_path)), core_mask_(core_mask) {}
RknnClipText::~RknnClipText() = default;

bool RknnClipText::init() {
    if (impl_) return true;
    auto st = std::make_unique<Impl>();
    if (!ok(rknn_init(&st->ctx, model_path_.data(), 0, 0, nullptr), "rknn_init(clip_txt)")) {
        return false;
    }
    if (!ok(rknn_set_core_mask(st->ctx, static_cast<rknn_core_mask>(core_mask_)), "rknn_set_core_mask(clip_txt)")) {
        return false;
    }
    rknn_tensor_attr in_attr{};
    in_attr.index = 0;
    if (!ok(rknn_query(st->ctx, RKNN_QUERY_INPUT_ATTR, &in_attr, sizeof(in_attr)), "RKNN_QUERY_INPUT_ATTR(clip_txt)")) {
        return false;
    }
    st->input_type = in_attr.type;
    rknn_tensor_attr out_attr{};
    out_attr.index = 0;
    if (!ok(rknn_query(st->ctx, RKNN_QUERY_OUTPUT_ATTR, &out_attr, sizeof(out_attr)), "RKNN_QUERY_OUTPUT_ATTR(clip_txt)")) {
        return false;
    }
    st->dim = out_attr.n_elems;
    EV_LOG_INFO("CLIP text loaded: ", model_path_, " in_type=", get_type_string(in_attr.type),
                " out_dim=", st->dim, " out_type=", get_type_string(out_attr.type));
    impl_ = std::move(st);
    return true;
}

std::size_t RknnClipText::embedding_dim() const { return impl_ ? impl_->dim : 0; }

bool RknnClipText::encode_tokens(const std::array<std::int32_t, kClipSeqLen>& tokens,
                                 std::vector<float>& embedding,
                                 double* run_ms, double* total_ms) {
    if (!impl_) return false;
    const auto t0 = Clock::now();
    std::array<float, kClipSeqLen> buf_f32{};
    std::array<std::int32_t, kClipSeqLen> buf_i32{};
    std::array<std::int64_t, kClipSeqLen> buf_i64{};
    rknn_input in{};
    in.index = 0;
    in.pass_through = 0;
    if (impl_->input_type == RKNN_TENSOR_FLOAT32 || impl_->input_type == RKNN_TENSOR_FLOAT16) {
        for (int i = 0; i < kClipSeqLen; ++i) buf_f32[i] = static_cast<float>(tokens[i]);
        in.buf = buf_f32.data();
        in.size = static_cast<std::uint32_t>(buf_f32.size() * sizeof(float));
        in.type = RKNN_TENSOR_FLOAT32;
    } else if (impl_->input_type == RKNN_TENSOR_INT64) {
        for (int i = 0; i < kClipSeqLen; ++i) buf_i64[i] = static_cast<std::int64_t>(tokens[i]);
        in.buf = buf_i64.data();
        in.size = static_cast<std::uint32_t>(buf_i64.size() * sizeof(std::int64_t));
        in.type = RKNN_TENSOR_INT64;
    } else {
        buf_i32 = tokens;
        in.buf = buf_i32.data();
        in.size = static_cast<std::uint32_t>(buf_i32.size() * sizeof(std::int32_t));
        in.type = RKNN_TENSOR_INT32;
    }
    if (!ok(rknn_inputs_set(impl_->ctx, 1, &in), "rknn_inputs_set(clip_txt)")) return false;

    const auto t1 = Clock::now();
    if (!ok(rknn_run(impl_->ctx, nullptr), "rknn_run(clip_txt)")) return false;
    const auto t2 = Clock::now();

    rknn_output out{};
    out.index = 0;
    out.want_float = 1;
    if (!ok(rknn_outputs_get(impl_->ctx, 1, &out, nullptr), "rknn_outputs_get(clip_txt)")) return false;
    embedding.resize(impl_->dim);
    std::memcpy(embedding.data(), out.buf, impl_->dim * sizeof(float));
    rknn_outputs_release(impl_->ctx, 1, &out);
    l2_normalize(embedding);
    const auto t3 = Clock::now();
    if (run_ms) *run_ms = Ms(t2 - t1).count();
    if (total_ms) *total_ms = Ms(t3 - t0).count();
    return true;
}

}  // namespace ev
