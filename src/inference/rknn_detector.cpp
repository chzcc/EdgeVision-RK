// 对接 RK3588 的 RKNN Runtime，管理模型和输入输出缓冲，并将张量交给 YOLO 后处理。
#include "inference/rknn_detector.hpp"

#include "common/dma_heap.hpp"
#include "common/logger.hpp"
#include "inference/yolo_postprocess.hpp"
#include "kernels/neon_postprocess.hpp"

#include <rknn_api.h>

#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <utility>

namespace ev {
namespace {

constexpr int input_width = 640;
constexpr int input_height = 640;
constexpr std::uint32_t input_bytes = input_width * input_height * 3;
using Clock = std::chrono::steady_clock;
using Milliseconds = std::chrono::duration<double, std::milli>;

// 检查 RKNN 调用是否成功，失败时记录操作名称和错误码。
bool succeeded(int status, const char* operation) {
    if (status == RKNN_SUCC) {
        return true;
    }
    EV_LOG_ERROR(operation, " failed: ", status);
    return false;
}

// 判断掩码是否明确选中了一个 NPU 核。
bool is_single_core(int mask) {
    return mask == RKNN_NPU_CORE_0 || mask == RKNN_NPU_CORE_1 || mask == RKNN_NPU_CORE_2;
}

struct TensorShape {
    std::uint32_t width;
    std::uint32_t height;
    std::uint32_t channels;
};

// 将单样本四维张量的 NCHW 或 NHWC 维度统一为宽、高、通道数。
TensorShape shape_of(const rknn_tensor_attr& attr) {
    if (attr.n_dims == 4 && attr.dims[0] == 1) {
        if (attr.fmt == RKNN_TENSOR_NCHW) {
            return {attr.dims[3], attr.dims[2], attr.dims[1]};
        }
        if (attr.fmt == RKNN_TENSOR_NHWC) {
            return {attr.dims[2], attr.dims[1], attr.dims[3]};
        }
    }
    return {};
}

// 记录输入或输出张量的尺寸、布局、类型和量化参数。
void log_tensor(const char* direction, const rknn_tensor_attr& attr, TensorShape shape) {
    EV_LOG_INFO(direction, '[', attr.index, "] ", attr.name, ' ', shape.width, 'x', shape.height,
                'x', shape.channels, ' ', get_format_string(attr.fmt), ' ', get_type_string(attr.type),
                " qnt=", static_cast<int>(attr.qnt_type), " zp=", attr.zp, " scale=", attr.scale);
}

}  // namespace

struct RknnDetector::Impl {
    // 用检测器配置中的置信度和 NMS 阈值初始化解码器。
    explicit Impl(const RknnDetectorConfig& config)
        : decoder(config.conf_threshold, config.nms_threshold, config.max_det),
          native_decoder(config.conf_threshold, config.nms_threshold, config.max_det,
                         config.postprocess_backend) {}

    // 先解除 Runtime 导入，再释放应用持有的映射和 DMA-BUF fd。
    ~Impl() {
        for (auto* mem : output_mems) {
            if (mem) {
                rknn_destroy_mem(context, mem);
            }
        }
        if (input_mem) {
            rknn_destroy_mem(context, input_mem);
        }
        if (input_frame.dma_fd >= 0) {
            munmap(input_frame.virt_addr, input_frame.size);
            close(input_frame.dma_fd);
        }
        if (context != 0) {
            rknn_destroy(context);
        }
    }

    struct OutputBuffer {
        std::vector<std::int8_t> integer;
        std::vector<std::uint16_t> half;
        std::vector<float> floating;
    };

    std::shared_ptr<const Impl> weight_owner;
    rknn_context context = 0;
    rknn_tensor_mem* input_mem = nullptr;
    FrameBuffer input_frame;
    bool perf_unavailable_logged = false;
    bool zero_copy_output = false;
    YoloPostProcess decoder;
    NativeYoloPostProcess native_decoder;
    std::array<YoloHead, 3> heads{};
    std::array<NativeYoloHead, 3> native_heads{};
    std::vector<OutputBuffer> buffers;
    std::vector<rknn_output> outputs;
    std::vector<rknn_tensor_mem*> output_mems;
};

// 保存模型路径、选核和推理阈值等初始化配置。
RknnDetector::RknnDetector(RknnDetectorConfig config) : config_(std::move(config)) {}
// 释放本实例对推理状态的持有。
RknnDetector::~RknnDetector() = default;
// 将另一个检测器的配置和推理状态转移到新实例。
RknnDetector::RknnDetector(RknnDetector&&) noexcept = default;
// 释放当前持有的状态，再接管另一个检测器的配置和状态。
RknnDetector& RknnDetector::operator=(RknnDetector&&) noexcept = default;

// 校验配置、加载 RKNN 模型，并完成上下文的输入输出配置。
bool RknnDetector::init() {
    if (impl_) {
        return true;
    }
    if (config_.model_path.empty() ||
        !(config_.conf_threshold >= 0 && config_.conf_threshold <= 1 &&
          config_.nms_threshold >= 0 && config_.nms_threshold <= 1) ||
        (config_.core_mask != RKNN_NPU_CORE_AUTO && !is_single_core(config_.core_mask))) {
        EV_LOG_ERROR("Invalid model path, confidence/NMS thresholds or single-core RKNN mask");
        return false;
    }
    auto state = std::make_shared<Impl>(config_);
    const std::uint32_t flags = config_.collect_perf_detail ? RKNN_FLAG_COLLECT_PERF_MASK : 0;
    if (!succeeded(rknn_init(&state->context, config_.model_path.data(), 0, flags, nullptr), "rknn_init")) {
        return false;
    }
    return configure(std::move(state), config_);
}

// 从主检测器复制上下文以共享权重，并将新实例绑定到指定 NPU 核。
bool RknnDetector::init_from(const RknnDetector& primary, int core_mask) {
    if (impl_ || !primary.impl_ || !is_single_core(core_mask)) {
        EV_LOG_ERROR("RKNN duplication requires an initialized primary, a fresh detector and a single-core mask");
        return false;
    }
    if (config_.collect_perf_detail || primary.config_.collect_perf_detail) {
        EV_LOG_ERROR("RKNN performance detail requires an independently initialized context");
        return false;
    }
    auto config = primary.config_;
    config.core_mask = core_mask;
    auto state = std::make_shared<Impl>(config);
    // 复制上下文时保留主实例的生命周期，供复制出的上下文共享权重。
    state->weight_owner = primary.impl_;
    auto source = primary.impl_->context;
    if (!succeeded(rknn_dup_context(&source, &state->context), "rknn_dup_context") ||
        !configure(std::move(state), config)) {
        return false;
    }
    config_ = std::move(config);
    return true;
}

bool RknnDetector::query_perf_detail(std::string& out) const {
    out.clear();
    if (!impl_ || !config_.collect_perf_detail) {
        return false;
    }
    rknn_perf_detail detail{};
    if (!succeeded(rknn_query(impl_->context, RKNN_QUERY_PERF_DETAIL, &detail, sizeof(detail)),
                   "RKNN_QUERY_PERF_DETAIL") || !detail.perf_data || detail.data_len == 0) {
        return false;
    }
    const auto length = detail.data_len - (detail.perf_data[detail.data_len - 1] == '\0');
    out.assign(detail.perf_data, length);
    return !out.empty();
}

// 设置运行核，校验模型张量，并按配置绑定输入及预分配输出缓冲。
bool RknnDetector::configure(std::shared_ptr<Impl> state, const RknnDetectorConfig& config) {
    const auto ctx = state->context;
    rknn_sdk_version sdk{};
    if (!succeeded(rknn_query(ctx, RKNN_QUERY_SDK_VERSION, &sdk, sizeof(sdk)), "RKNN_QUERY_SDK_VERSION")) {
        return false;
    }
    EV_LOG_INFO("RKNN SDK=", sdk.api_version, " NPU driver=", sdk.drv_version,
                " core_mask=", config.core_mask);
    if (!succeeded(rknn_set_core_mask(ctx, static_cast<rknn_core_mask>(config.core_mask)),
                   "rknn_set_core_mask")) {
        return false;
    }

    rknn_input_output_num io{};
    if (!succeeded(rknn_query(ctx, RKNN_QUERY_IN_OUT_NUM, &io, sizeof(io)), "RKNN_QUERY_IN_OUT_NUM")) {
        return false;
    }
    if (io.n_input != 1 || (io.n_output != 6 && io.n_output != 9)) {
        EV_LOG_ERROR("Expected Rockchip YOLOv8n split heads with one input and six or nine outputs");
        return false;
    }
    rknn_tensor_attr attr{};
    if (!succeeded(rknn_query(ctx, RKNN_QUERY_INPUT_ATTR, &attr, sizeof(attr)), "RKNN_QUERY_INPUT_ATTR")) {
        return false;
    }
    const auto input_shape = shape_of(attr);
    log_tensor("input", attr, input_shape);
    if (input_shape.width != input_width || input_shape.height != input_height || input_shape.channels != 3) {
        EV_LOG_ERROR("Expected a 640x640 RGB input");
        return false;
    }
    if (config.dma_input) {
        // 保留 SDK 的输入行步长。RGA 直接写入此 DMA-BUF，RKNN 只绑定一次。
        const auto stride = attr.w_stride == 0 ? static_cast<std::uint32_t>(input_width) : attr.w_stride;
        if (stride < input_width || stride > 8192 || stride % 16) {
            EV_LOG_ERROR("RKNN input width stride cannot be used with RGB888 RGA: ", stride);
            return false;
        }
        const auto bytes = std::max(attr.size_with_stride, stride * input_height * 3u);
        auto& frame = state->input_frame;
        constexpr std::array<const char*, 2> heaps{
            "/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-uncached",
        };
        for (const char* heap : heaps) {
            const int fd = allocate_dma_heap(heap, bytes);
            if (fd < 0) {
                continue;
            }
            void* mapping = mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            if (mapping == MAP_FAILED) {
                close(fd);
                continue;
            }
            frame.dma_fd = fd;
            frame.virt_addr = mapping;
            frame.size = bytes;
            EV_LOG_INFO("RKNN input heap ", heap);
            break;
        }
        if (frame.dma_fd < 0) {
            EV_LOG_ERROR("Could not allocate and map an uncached RKNN input DMA-BUF");
            return false;
        }
        state->input_mem = rknn_create_mem_from_fd(ctx, frame.dma_fd, frame.virt_addr, bytes, 0);
        if (!state->input_mem || state->input_mem->offset != 0 || state->input_mem->size < bytes) {
            EV_LOG_ERROR("rknn_create_mem_from_fd could not import the full input DMA-BUF at offset zero");
            return false;
        }
        attr.type = RKNN_TENSOR_UINT8;
        attr.fmt = RKNN_TENSOR_NHWC;
        attr.pass_through = 0;
        attr.h_stride = input_height;
        if (!succeeded(rknn_set_io_mem(ctx, state->input_mem, &attr), "rknn_set_io_mem(input)")) {
            return false;
        }
        frame.width = input_width;
        frame.height = input_height;
        frame.hor_stride = static_cast<int>(stride);
        frame.ver_stride = input_height;
        frame.format = PixelFormat::RGB888;
        EV_LOG_INFO("RKNN input: bound DMA-BUF fd=", frame.dma_fd, " size=", frame.size,
                    " RGB888 UINT8 NHWC stride=", frame.hor_stride);
    } else {
        EV_LOG_INFO("RKNN input: rknn_inputs_set RGB888 UINT8 NHWC");
    }

    state->zero_copy_output = config.zero_copy_output;
    if (config.zero_copy_output) {
        state->output_mems.resize(io.n_output, nullptr);
        for (std::uint32_t index = 0; index < io.n_output; ++index) {
            rknn_tensor_attr logical{};
            logical.index = index;
            if (!succeeded(rknn_query(ctx, RKNN_QUERY_OUTPUT_ATTR, &logical, sizeof(logical)),
                           "RKNN_QUERY_OUTPUT_ATTR")) {
                return false;
            }
            const auto shape = shape_of(logical);
            if (shape.width != shape.height || (shape.width != 80 && shape.width != 40 && shape.width != 20) ||
                (shape.channels != 64 && shape.channels != 80 && shape.channels != 1)) {
                EV_LOG_ERROR("Unexpected YOLOv8n output shape at index ", index);
                return false;
            }

            rknn_tensor_attr native{};
            native.index = index;
            if (!succeeded(rknn_query(ctx, RKNN_QUERY_NATIVE_OUTPUT_ATTR, &native, sizeof(native)),
                           "RKNN_QUERY_NATIVE_OUTPUT_ATTR")) {
                return false;
            }
            const bool int8 = native.type == RKNN_TENSOR_INT8 &&
                              native.qnt_type == RKNN_TENSOR_QNT_AFFINE_ASYMMETRIC;
            if ((!int8 && native.type != RKNN_TENSOR_FLOAT16 && native.type != RKNN_TENSOR_FLOAT32) ||
                (int8 && (!std::isfinite(native.scale) || native.scale <= 0 ||
                          native.zp < -128 || native.zp > 127))) {
                EV_LOG_ERROR("Unsupported native output type/quant at index ", index);
                return false;
            }
            const std::uint32_t alloc_bytes = native.size_with_stride > 0 ? native.size_with_stride : native.size;
            rknn_tensor_mem* mem = rknn_create_mem(ctx, alloc_bytes);
            if (!mem || !mem->virt_addr) {
                EV_LOG_ERROR("rknn_create_mem failed for output ", index, " bytes=", alloc_bytes);
                return false;
            }
            state->output_mems[index] = mem;
            if (!succeeded(rknn_set_io_mem(ctx, mem, &native), "rknn_set_io_mem(output)")) {
                return false;
            }

            NativeTensorView nv{};
            nv.data = mem->virt_addr;
            nv.bytes = mem->size;
            nv.valid_channels = static_cast<int>(shape.channels);
            nv.type = int8 ? TensorType::Int8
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
                nv.c1 = static_cast<int>(shape.channels);
                nv.h = static_cast<int>(shape.height);
                nv.w = static_cast<int>(shape.width);
                nv.c2 = 1;
                nv.w_stride = nv.w;
            }
            EV_LOG_INFO("native_out[", index, "] ", native.name, " ", get_format_string(native.fmt),
                        " ", get_type_string(native.type), " c1=", nv.c1, " h=", nv.h, " w=", nv.w,
                        " c2=", nv.c2, " w_stride=", nv.w_stride, " bytes=", nv.bytes,
                        " zp=", nv.zero_point, " scale=", nv.scale);

            auto& head = state->native_heads[shape.width == 80 ? 0 : shape.width == 40 ? 1 : 2];
            auto& view = shape.channels == 64 ? head.boxes : shape.channels == 80 ? head.scores : head.score_sum;
            if (view.data) {
                EV_LOG_ERROR("Duplicate YOLOv8n native head tensor at index ", index);
                return false;
            }
            view = nv;
        }
        for (const auto& head : state->native_heads) {
            if (!head.boxes.data || !head.scores.data || (io.n_output == 9 && !head.score_sum.data)) {
                EV_LOG_ERROR("Incomplete YOLOv8n native output heads");
                return false;
            }
        }
    } else {
        state->buffers.resize(io.n_output);
        state->outputs.resize(io.n_output);
        for (std::uint32_t index = 0; index < io.n_output; ++index) {
            attr = {};
            attr.index = index;
            if (!succeeded(rknn_query(ctx, RKNN_QUERY_OUTPUT_ATTR, &attr, sizeof(attr)), "RKNN_QUERY_OUTPUT_ATTR")) {
                return false;
            }
            const auto shape = shape_of(attr);
            log_tensor("output", attr, shape);
            if (shape.width != shape.height || (shape.width != 80 && shape.width != 40 && shape.width != 20) ||
                (shape.channels != 64 && shape.channels != 80 && shape.channels != 1) ||
                attr.n_elems != shape.width * shape.height * shape.channels) {
                EV_LOG_ERROR("Unexpected YOLOv8n output shape at index ", index);
                return false;
            }
            // 按网格大小和通道数识别三个检测头及各自的输出，避免依赖张量索引顺序。
            auto& head = state->heads[shape.width == 80 ? 0 : shape.width == 40 ? 1 : 2];
            auto& view = shape.channels == 64 ? head.boxes : shape.channels == 80 ? head.scores : head.score_sum;
            if (view.data) {
                EV_LOG_ERROR("Duplicate YOLOv8n head tensor at index ", index);
                return false;
            }

            const bool int8 = attr.type == RKNN_TENSOR_INT8 && attr.qnt_type == RKNN_TENSOR_QNT_AFFINE_ASYMMETRIC;
            if ((!int8 && attr.type != RKNN_TENSOR_FLOAT16 && attr.type != RKNN_TENSOR_FLOAT32) ||
                (int8 && (!std::isfinite(attr.scale) || attr.scale <= 0 || attr.zp < -128 || attr.zp > 127))) {
                EV_LOG_ERROR("Unsupported RKNN output type or quantization at index ", index);
                return false;
            }
            auto& buffer = state->buffers[index];
            auto& output = state->outputs[index];
            output.index = index;
            output.is_prealloc = 1;
            const bool raw_half = config.raw_fp16_output && attr.type == RKNN_TENSOR_FLOAT16;
            auto type = TensorType::Float32;
            output.want_float = !int8 && !raw_half;
            if (int8) {
                type = TensorType::Int8;
                buffer.integer.resize(attr.n_elems);
                output.buf = buffer.integer.data();
                output.size = attr.n_elems;
            } else if (raw_half) {
                type = TensorType::Float16;
                buffer.half.resize(attr.n_elems);
                output.buf = buffer.half.data();
                output.size = attr.n_elems * sizeof(std::uint16_t);
            } else {
                buffer.floating.resize(attr.n_elems);
                output.buf = buffer.floating.data();
                output.size = attr.n_elems * sizeof(float);
            }
            view = {output.buf, output.size, static_cast<int>(shape.width), static_cast<int>(shape.height),
                    static_cast<int>(shape.channels), type,
                    attr.fmt == RKNN_TENSOR_NHWC ? TensorLayout::Nhwc : TensorLayout::Nchw, attr.zp, attr.scale};
        }
        for (const auto& head : state->heads) {
            if (!head.boxes.data || !head.scores.data || (io.n_output == 9 && !head.score_sum.data)) {
                EV_LOG_ERROR("Incomplete YOLOv8n output heads");
                return false;
            }
        }
    }

    impl_ = std::move(state);
    return true;
}

// 使用调用方提供的 RGB888 字节执行一次推理，返回检测框和可选耗时。
bool RknnDetector::infer(const std::uint8_t* rgb_input, std::size_t input_size, const LetterboxInfo& lb,
                        std::vector<Detection>& out, InferTimings* timings) {
    return infer_frame(rgb_input, input_size, false, lb, out, timings);
}

// 返回已绑定的 DMA-BUF 描述供 RGA 写入，描述仍由检测器持有。
const FrameBuffer* RknnDetector::dma_input() const {
    return impl_ && impl_->input_mem ? &impl_->input_frame : nullptr;
}

// 用 RGA 已写入的共享 DMA-BUF 执行一次推理。
bool RknnDetector::infer_dma_input(const LetterboxInfo& lb, std::vector<Detection>& out, InferTimings* timings) {
    return infer_frame(nullptr, 0, true, lb, out, timings);
}

// 执行两种输入路径共用的推理流程，取回张量、分段计时并完成后处理。
bool RknnDetector::infer_frame(const std::uint8_t* rgb_input, std::size_t input_size, bool dma,
                              const LetterboxInfo& lb, std::vector<Detection>& out, InferTimings* timings) {
    out.clear();
    if (timings) {
        *timings = {};
    }
    if (!impl_ || dma != static_cast<bool>(impl_->input_mem) || (!dma && (!rgb_input || input_size != input_bytes)) ||
        lb.dst_width != input_width || lb.dst_height != input_height) {
        EV_LOG_ERROR("RKNN requires an initialized detector and 640x640 RGB888 input");
        return false;
    }
    auto& state = *impl_;
    const auto count = static_cast<std::uint32_t>(state.outputs.size());
    const auto begin = Clock::now();
    // 共享缓冲已绑定，只有普通指针输入需要逐帧提交。
    if (!dma) {
        rknn_input input{};
        input.buf = const_cast<std::uint8_t*>(rgb_input);
        input.size = input_bytes;
        input.type = RKNN_TENSOR_UINT8;
        input.fmt = RKNN_TENSOR_NHWC;
        if (!succeeded(rknn_inputs_set(state.context, 1, &input), "rknn_inputs_set")) {
            return false;
        }
    }
    const auto submitted = Clock::now();
    if (!succeeded(rknn_run(state.context, nullptr), "rknn_run")) {
        return false;
    }
    const auto ran = Clock::now();
    if (state.zero_copy_output) {
#if defined(RKNN_FLAG_DISABLE_FLUSH_OUTPUT_MEM_CACHE)
        for (auto* mem : state.output_mems) {
            if (!succeeded(rknn_mem_sync(state.context, mem, RKNN_MEMORY_SYNC_FROM_DEVICE),
                           "rknn_mem_sync(from_device)")) {
                return false;
            }
        }
#endif
        const auto outputs_ready = Clock::now();
        if (timings) {
            timings->input_ms = dma ? 0.0 : Milliseconds(submitted - begin).count();
            timings->run_ms = Milliseconds(ran - submitted).count();
            timings->output_ms = Milliseconds(outputs_ready - ran).count();
            timings->infer_ms = timings->input_ms + timings->run_ms + timings->output_ms;
            rknn_perf_run perf{};
            const int status = rknn_query(state.context, RKNN_QUERY_PERF_RUN, &perf, sizeof(perf));
            if (status == RKNN_SUCC && perf.run_duration > 0) {
                timings->sdk_run_available = true;
                timings->sdk_run_ms = perf.run_duration / 1000.0;
            } else if (!state.perf_unavailable_logged) {
                EV_LOG_WARN("RKNN_QUERY_PERF_RUN unavailable: status=", status, " duration_us=", perf.run_duration);
                state.perf_unavailable_logged = true;
            }
        }
        const auto post_begin = Clock::now();
        if (!state.native_decoder.run(state.native_heads, lb, out, timings ? &timings->postprocess : nullptr)) {
            EV_LOG_ERROR("Failed to decode native NC1HWC2 YOLOv8n heads");
            return false;
        }
        if (timings) {
            timings->postprocess_ms = Milliseconds(Clock::now() - post_begin).count();
        }
        return true;
    }

    if (!succeeded(rknn_outputs_get(state.context, count, state.outputs.data(), nullptr), "rknn_outputs_get")) {
        return false;
    }
    const auto outputs_ready = Clock::now();
    // 后处理借用本次输出，离开作用域时调用 Runtime 的释放接口。
    struct OutputLease {
        rknn_context context;
        std::uint32_t count;
        rknn_output* outputs;
        // 推理函数结束时归还本次取回的输出张量。
        ~OutputLease() { rknn_outputs_release(context, count, outputs); }
    } lease{state.context, count, state.outputs.data()};
    if (timings) {
        timings->input_ms = dma ? 0.0 : Milliseconds(submitted - begin).count();
        timings->run_ms = Milliseconds(ran - submitted).count();
        timings->output_ms = Milliseconds(outputs_ready - ran).count();
        timings->infer_ms = timings->input_ms + timings->run_ms + timings->output_ms;
        // SDK 报告的运行时长单独记录，可与应用侧墙钟时间对照。
        rknn_perf_run perf{};
        const int status = rknn_query(state.context, RKNN_QUERY_PERF_RUN, &perf, sizeof(perf));
        if (status == RKNN_SUCC && perf.run_duration > 0) {
            timings->sdk_run_available = true;
            timings->sdk_run_ms = perf.run_duration / 1000.0;
        } else if (!state.perf_unavailable_logged) {
            EV_LOG_WARN("RKNN_QUERY_PERF_RUN unavailable: status=", status, " duration_us=", perf.run_duration);
            state.perf_unavailable_logged = true;
        }
    }
    const auto post_begin = Clock::now();
    // DFL 解码、NMS 和原图坐标还原由独立的 CPU 后处理模块完成。
    if (!state.decoder.run(state.heads, lb, out, timings ? &timings->postprocess : nullptr)) {
        EV_LOG_ERROR("Failed to decode YOLOv8n heads or invalid letterbox coordinates");
        return false;
    }
    if (timings) {
        timings->postprocess_ms = Milliseconds(Clock::now() - post_begin).count();
    }
    return true;
}

}  // namespace ev
