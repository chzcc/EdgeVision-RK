#include "inference/rknn_segmenter.hpp"

#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "kernels/neon_postprocess.hpp"

#include <rknn_api.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>

namespace ev {
namespace {

constexpr int kInputW = 640;
constexpr int kInputH = 640;
using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

bool ok(int rc, const char* op) {
    if (rc == RKNN_SUCC) return true;
    EV_LOG_ERROR(op, " failed: ", rc);
    return false;
}

struct LogicalShape {
    std::uint32_t w = 0;
    std::uint32_t h = 0;
    std::uint32_t c = 0;
};

LogicalShape shape_of(const rknn_tensor_attr& attr) {
    if (attr.n_dims == 4 && attr.dims[0] == 1) {
        if (attr.fmt == RKNN_TENSOR_NCHW) return {attr.dims[3], attr.dims[2], attr.dims[1]};
        if (attr.fmt == RKNN_TENSOR_NHWC) return {attr.dims[2], attr.dims[1], attr.dims[3]};
    }
    return {};
}

NativeTensorView to_native_view(const rknn_tensor_attr& native, const LogicalShape& shape,
                                const rknn_tensor_mem* mem) {
    NativeTensorView nv{};
    nv.data = mem->virt_addr;
    nv.bytes = mem->size;
    nv.valid_channels = static_cast<int>(shape.c);
    nv.type = native.type == RKNN_TENSOR_INT8 ? TensorType::Int8
              : (native.type == RKNN_TENSOR_FLOAT16 ? TensorType::Float16 : TensorType::Float32);
    nv.zero_point = native.zp;
    nv.scale = native.scale;
    if (native.fmt == RKNN_TENSOR_NC1HWC2 && native.n_dims == 5) {
        nv.layout = TensorLayout::Nc1hwc2;
        nv.c1 = static_cast<int>(native.dims[1]);
        nv.h = static_cast<int>(native.dims[2]);
        nv.w = static_cast<int>(native.dims[3]);
        nv.c2 = static_cast<int>(native.dims[4]);
        nv.w_stride = native.w_stride >= native.dims[3] ? static_cast<int>(native.w_stride) : nv.w;
    } else {
        nv.layout = native.fmt == RKNN_TENSOR_NHWC ? TensorLayout::Nhwc : TensorLayout::Nchw;
        nv.c1 = static_cast<int>(shape.c);
        nv.h = static_cast<int>(shape.h);
        nv.w = static_cast<int>(shape.w);
        nv.c2 = 1;
        nv.w_stride = nv.w;
    }
    return nv;
}

}  // namespace

struct RknnSegmenter::Impl {
    explicit Impl(const RknnSegmenterConfig& cfg)
        : decoder(cfg.conf_threshold, cfg.nms_threshold, cfg.max_det, cfg.postprocess_backend) {}

    ~Impl() {
        OpenClMaskGemm::instance().clear_dmabuf_cache();
        for (auto* mem : output_mems) {
            if (mem) rknn_destroy_mem(context, mem);
        }
        if (input_mem) rknn_destroy_mem(context, input_mem);
        if (input_frame.dma_fd >= 0) {
            munmap(input_frame.virt_addr, input_frame.size);
            close(input_frame.dma_fd);
        }
        if (context != 0) rknn_destroy(context);
    }

    rknn_context context = 0;
    rknn_tensor_mem* input_mem = nullptr;
    FrameBuffer input_frame;
    std::vector<rknn_tensor_mem*> output_mems;
    rknn_tensor_mem* proto_mem = nullptr;
    std::array<NativeYoloHead, 3> heads{};
    NativeTensorView proto{};
    NativeYoloPostProcess decoder;
    std::vector<float> proto_f32;
    std::vector<float> coeffs_buf;
    std::vector<ProtoBoxRoi> rois_buf;
};

RknnSegmenter::RknnSegmenter(RknnSegmenterConfig config) : config_(std::move(config)) {}
RknnSegmenter::~RknnSegmenter() = default;

bool RknnSegmenter::init() {
    if (impl_) return true;
    auto state = std::make_unique<Impl>(config_);
    if (!ok(rknn_init(&state->context, config_.model_path.data(), 0, 0, nullptr), "rknn_init(seg)")) {
        return false;
    }
    const auto ctx = state->context;
    if (!ok(rknn_set_core_mask(ctx, static_cast<rknn_core_mask>(config_.core_mask)), "rknn_set_core_mask(seg)")) {
        return false;
    }
    rknn_input_output_num io{};
    if (!ok(rknn_query(ctx, RKNN_QUERY_IN_OUT_NUM, &io, sizeof(io)), "RKNN_QUERY_IN_OUT_NUM(seg)")) {
        return false;
    }
    if (io.n_input != 1 || io.n_output != 13) {
        EV_LOG_ERROR("Expected Rockchip YOLOv8-seg with 1 input and 13 outputs, got ", io.n_input, "/", io.n_output);
        return false;
    }

    rknn_tensor_attr in_attr{};
    if (!ok(rknn_query(ctx, RKNN_QUERY_INPUT_ATTR, &in_attr, sizeof(in_attr)), "RKNN_QUERY_INPUT_ATTR(seg)")) {
        return false;
    }
    const auto in_shape = shape_of(in_attr);
    if (in_shape.w != kInputW || in_shape.h != kInputH || in_shape.c != 3) {
        EV_LOG_ERROR("Expected 640x640x3 input for YOLOv8-seg");
        return false;
    }

    const auto stride = in_attr.w_stride == 0 ? static_cast<std::uint32_t>(kInputW) : in_attr.w_stride;
    const auto bytes = std::max(in_attr.size_with_stride, stride * kInputH * 3u);
    constexpr std::array<const char*, 2> heaps{
        "/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached",
    };
    for (const char* heap : heaps) {
        const int fd = allocate_dma_heap(heap, bytes);
        if (fd < 0) continue;
        void* addr = mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
        if (addr == MAP_FAILED) {
            close(fd);
            continue;
        }
        state->input_frame.dma_fd = fd;
        state->input_frame.virt_addr = addr;
        state->input_frame.size = bytes;
        break;
    }
    if (state->input_frame.dma_fd < 0) {
        EV_LOG_ERROR("Could not allocate uncached DMA-BUF for YOLOv8-seg input");
        return false;
    }
    state->input_mem = rknn_create_mem_from_fd(ctx, state->input_frame.dma_fd, state->input_frame.virt_addr, bytes, 0);
    if (!state->input_mem) {
        EV_LOG_ERROR("rknn_create_mem_from_fd failed for YOLOv8-seg input");
        return false;
    }
    in_attr.type = RKNN_TENSOR_UINT8;
    in_attr.fmt = RKNN_TENSOR_NHWC;
    in_attr.pass_through = 0;
    in_attr.h_stride = kInputH;
    if (!ok(rknn_set_io_mem(ctx, state->input_mem, &in_attr), "rknn_set_io_mem(seg input)")) {
        return false;
    }
    state->input_frame.width = kInputW;
    state->input_frame.height = kInputH;
    state->input_frame.hor_stride = static_cast<int>(stride);
    state->input_frame.ver_stride = kInputH;
    state->input_frame.format = PixelFormat::RGB888;

    state->output_mems.resize(io.n_output, nullptr);
    for (std::uint32_t i = 0; i < io.n_output; ++i) {
        rknn_tensor_attr logical{};
        logical.index = i;
        if (!ok(rknn_query(ctx, RKNN_QUERY_OUTPUT_ATTR, &logical, sizeof(logical)), "RKNN_QUERY_OUTPUT_ATTR(seg)")) {
            return false;
        }
        rknn_tensor_attr native{};
        native.index = i;
        if (!ok(rknn_query(ctx, RKNN_QUERY_NATIVE_OUTPUT_ATTR, &native, sizeof(native)), "RKNN_QUERY_NATIVE_OUTPUT_ATTR(seg)")) {
            return false;
        }
        const auto s = shape_of(logical);
        const std::uint32_t alloc = native.size_with_stride > 0 ? native.size_with_stride : native.size;
        rknn_tensor_mem* mem = rknn_create_mem(ctx, alloc);
        if (!mem || !mem->virt_addr) {
            EV_LOG_ERROR("rknn_create_mem failed for seg output ", i);
            return false;
        }
        state->output_mems[i] = mem;
        if (!ok(rknn_set_io_mem(ctx, mem, &native), "rknn_set_io_mem(seg output)")) {
            return false;
        }
        const NativeTensorView nv = to_native_view(native, s, mem);
        if (s.w == 160 && s.h == 160 && s.c == 32) {
            state->proto = nv;
            state->proto_mem = mem;
        } else if (s.w == s.h && (s.w == 80 || s.w == 40 || s.w == 20)) {
            auto& head = state->heads[s.w == 80 ? 0 : s.w == 40 ? 1 : 2];
            if (s.c == 64) head.boxes = nv;
            else if (s.c == 80) head.scores = nv;
            else if (s.c == 1) head.score_sum = nv;
            else if (s.c == 32) head.mask_coeff = nv;
            else {
                EV_LOG_ERROR("Unexpected YOLOv8-seg head channels: ", s.c);
                return false;
            }
        } else {
            EV_LOG_ERROR("Unexpected YOLOv8-seg output shape at ", i, ": ", s.c, "x", s.h, "x", s.w);
            return false;
        }
    }
    if (!state->proto.data) {
        EV_LOG_ERROR("Missing proto tensor in YOLOv8-seg");
        return false;
    }
    for (const auto& h : state->heads) {
        if (!h.boxes.data || !h.scores.data || !h.score_sum.data || !h.mask_coeff.data) {
            EV_LOG_ERROR("Incomplete YOLOv8-seg split heads");
            return false;
        }
    }
    state->proto_f32.resize(static_cast<std::size_t>(state->proto.valid_channels) * state->proto.h * state->proto.w);
    impl_ = std::move(state);
    return true;
}

const FrameBuffer* RknnSegmenter::dma_input() const {
    return impl_ && impl_->input_mem ? &impl_->input_frame : nullptr;
}

int RknnSegmenter::proto_c() const { return impl_ ? impl_->proto.valid_channels : 0; }
int RknnSegmenter::proto_h() const { return impl_ ? impl_->proto.h : 0; }
int RknnSegmenter::proto_w() const { return impl_ ? impl_->proto.w : 0; }
const std::vector<float>& RknnSegmenter::last_proto_f32() const { return impl_->proto_f32; }

bool RknnSegmenter::unpack_proto_now() {
    if (!impl_) return false;
    const auto& pr = impl_->proto;
    return unpack_proto_to_f32(pr.data, pr.valid_channels, pr.h, pr.w, pr.c2, pr.w_stride,
                               pr.layout == TensorLayout::Nc1hwc2,
                               pr.type == TensorType::Int8,
                               pr.type == TensorType::Float16,
                               pr.zero_point, pr.scale, impl_->proto_f32.data());
}

ProtoDmabufDesc RknnSegmenter::proto_dmabuf_desc() const {
    ProtoDmabufDesc d{};
    if (!impl_ || !impl_->proto_mem) return d;
    d.fd = impl_->proto_mem->fd;
    d.bytes = impl_->proto_mem->size;
    d.c = impl_->proto.valid_channels;
    d.h = impl_->proto.h;
    d.w = impl_->proto.w;
    d.c2 = impl_->proto.c2;
    d.w_stride = impl_->proto.w_stride;
    d.is_nc1hwc2 = (impl_->proto.layout == TensorLayout::Nc1hwc2);
    d.is_int8 = (impl_->proto.type == TensorType::Int8);
    d.is_fp16 = (impl_->proto.type == TensorType::Float16);
    d.zp = impl_->proto.zero_point;
    d.scale = impl_->proto.scale;
    return d;
}

bool RknnSegmenter::infer_dma_input(const LetterboxInfo& lb,
                                    std::vector<SegDetection>& detections,
                                    std::vector<float>& masks_out,
                                    SegTimings* timings,
                                    bool skip_masks) {
    detections.clear();
    masks_out.clear();
    if (timings) *timings = {};
    if (!impl_) return false;
    auto& st = *impl_;

    const auto t0 = Clock::now();
    if (!ok(rknn_run(st.context, nullptr), "rknn_run(seg)")) return false;
    const auto t1 = Clock::now();

#if defined(RKNN_FLAG_DISABLE_FLUSH_OUTPUT_MEM_CACHE)
    for (auto* mem : st.output_mems) {
        if (!ok(rknn_mem_sync(st.context, mem, RKNN_MEMORY_SYNC_FROM_DEVICE), "rknn_mem_sync(seg)")) {
            return false;
        }
    }
#endif
    const auto t2 = Clock::now();
    if (timings) {
        timings->run_ms = Ms(t1 - t0).count();
        timings->output_sync_ms = Ms(t2 - t1).count();
        rknn_perf_run perf{};
        if (rknn_query(st.context, RKNN_QUERY_PERF_RUN, &perf, sizeof(perf)) == RKNN_SUCC && perf.run_duration > 0) {
            timings->sdk_run_available = true;
            timings->sdk_run_ms = perf.run_duration / 1000.0;
        }
    }

    if (!st.decoder.run_seg(st.heads, lb, detections, timings ? &timings->postprocess : nullptr)) {
        return false;
    }
    const auto t3 = Clock::now();
    if (timings) timings->postprocess_ms = Ms(t3 - t2).count();

    if (skip_masks || detections.empty()) {
        // Still keep proto_f32 updated when called from standalone mask microbenchmarks?
        // No, keep infer_dma_input fast in production; callers can invoke unpack_proto_now().
        return true;
    }

    const auto& pr = st.proto;
    if (!unpack_proto_to_f32(pr.data, pr.valid_channels, pr.h, pr.w, pr.c2, pr.w_stride,
                             pr.layout == TensorLayout::Nc1hwc2,
                             pr.type == TensorType::Int8,
                             pr.type == TensorType::Float16,
                             pr.zero_point, pr.scale, st.proto_f32.data())) {
        return false;
    }
    const auto t4 = Clock::now();
    if (timings) timings->proto_unpack_ms = Ms(t4 - t3).count();

    const std::size_t n = detections.size();
    const std::size_t hw = static_cast<std::size_t>(pr.h) * pr.w;
    st.coeffs_buf.resize(n * 32);
    masks_out.resize(n * hw);
    for (std::size_t i = 0; i < n; ++i) {
        std::copy(detections[i].mask_coeff.begin(), detections[i].mask_coeff.end(),
                  st.coeffs_buf.data() + i * 32);
    }

    MaskTimings mt{};
    bool mask_ok = false;
    if (config_.roi_crop_masks && config_.mask_backend != MaskBackend::OpenCL) {
        st.rois_buf.resize(n);
        const float sx = static_cast<float>(pr.w) / static_cast<float>(lb.dst_width);
        const float sy = static_cast<float>(pr.h) / static_cast<float>(lb.dst_height);
        const float img_sx = lb.resized_width > 0 ? static_cast<float>(lb.resized_width) / lb.src_width : lb.scale;
        const float img_sy = lb.resized_height > 0 ? static_cast<float>(lb.resized_height) / lb.src_height : lb.scale;
        for (std::size_t i = 0; i < n; ++i) {
            const auto& b = detections[i].box;
            st.rois_buf[i].x1 = static_cast<int>(std::floor((b.x1 * img_sx + lb.pad_x) * sx));
            st.rois_buf[i].y1 = static_cast<int>(std::floor((b.y1 * img_sy + lb.pad_y) * sy));
            st.rois_buf[i].x2 = static_cast<int>(std::ceil((b.x2 * img_sx + lb.pad_x) * sx));
            st.rois_buf[i].y2 = static_cast<int>(std::ceil((b.y2 * img_sy + lb.pad_y) * sy));
        }
        mask_ok = synthesize_masks_roi(st.coeffs_buf.data(), st.rois_buf.data(), n,
                                       st.proto_f32.data(), pr.valid_channels, pr.h, pr.w,
                                       masks_out.data(), config_.mask_backend, &mt);
    } else {
        mask_ok = synthesize_masks_full(st.coeffs_buf.data(), n,
                                        st.proto_f32.data(), pr.valid_channels, pr.h, pr.w,
                                        masks_out.data(), config_.mask_backend, &mt);
    }
    if (timings) {
        timings->mask_total_ms = mt.total_ms;
        timings->mask_compute_ms = mt.compute_ms;
        timings->mask_dispatch_ms = mt.dispatch_or_map_ms;
        timings->mask_device_timed = mt.device_timed;
    }
    return mask_ok;
}

}  // namespace ev
