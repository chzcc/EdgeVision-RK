#include "codec/mpp_decoder.hpp"

#include "common/logger.hpp"

#include <mpp_buffer.h>
#include <mpp_frame.h>
#include <mpp_packet.h>
#include <rk_mpi.h>

#include <limits>
#include <utility>

namespace ev {
namespace {

constexpr int default_buffer_limit = 24;

bool succeeded(MPP_RET status, const char* operation) {
    if (status == MPP_OK) return true;
    EV_LOG_ERROR(operation, " failed with MPP status ", static_cast<int>(status));
    return false;
}

struct Packet {
    MppPacket value = nullptr;
    ~Packet() { if (value) mpp_packet_deinit(&value); }
};

struct Frame {
    MppFrame value = nullptr;
    ~Frame() { if (value) mpp_frame_deinit(&value); }
};

struct BufferGroup {
    MppBufferGroup value = nullptr;
    ~BufferGroup() { if (value) mpp_buffer_group_put(value); }
};

}  // namespace

struct MppDecoder::Impl {
    struct FrameLease {
        // Releasing the last buffer reference may call back into the decoder.
        // Keep that decoder and the matching group alive until the frame is released.
        std::shared_ptr<Impl> decoder;
        std::shared_ptr<BufferGroup> group;
        Frame frame;
        FrameBuffer buffer;
    };

    ~Impl() {
        if (!context) return;
        // Flush the H.264 DPB while its decoder thread is still available.
        // On the board's MPP 1.5.0 build, destroy can otherwise notify a stopped thread.
        if (initialized) succeeded(api->reset(context), "reset H.264 decoder before teardown");
        mpp_destroy(context);
    }

    bool output_group(MppFrame information) {
        const auto bytes = mpp_frame_get_buf_size(information);
        auto new_group = std::make_shared<BufferGroup>();
        if (!bytes || !succeeded(mpp_buffer_group_get_internal(&new_group->value, MPP_BUFFER_TYPE_DRM),
                                  "create decoder DRM buffer group") ||
            !succeeded(mpp_buffer_group_limit_config(new_group->value, bytes, buf_limit),
                       "configure decoder DRM buffer group") ||
            !succeeded(api->control(context, MPP_DEC_SET_EXT_BUF_GROUP, new_group->value),
                       "bind decoder DRM buffer group")) {
            return false;
        }
        group = std::move(new_group);
        if (!succeeded(api->control(context, MPP_DEC_SET_INFO_CHANGE_READY, nullptr), "approve decoder info change")) {
            return false;
        }
        EV_LOG_INFO("MPP decoder NV12 visible=", mpp_frame_get_width(information), 'x', mpp_frame_get_height(information),
                    " stride=", mpp_frame_get_hor_stride(information), 'x', mpp_frame_get_ver_stride(information),
                    " buffer_bytes=", bytes, " max_buffers=", buf_limit,
                    " immediate_out=", immediate_out ? 1 : 0);
        return true;
    }

    MppCtx context = nullptr;
    MppApi* api = nullptr;
    std::shared_ptr<BufferGroup> group;
    RK_S64 output_timeout = 0;
    int buf_limit = default_buffer_limit;
    bool immediate_out = false;
    bool initialized = false;
};

MppDecoder::MppDecoder() = default;
MppDecoder::~MppDecoder() = default;

bool MppDecoder::open() {
    return open(MppDecoderOptions{});
}

bool MppDecoder::open(const MppDecoderOptions& options) {
    auto decoder = std::make_shared<Impl>();
    decoder->buf_limit = options.buffer_limit > 0 ? options.buffer_limit : default_buffer_limit;
    decoder->immediate_out = options.immediate_out;
    if (!succeeded(mpp_create(&decoder->context, &decoder->api), "create MPP decoder")) return false;
    const auto context = decoder->context;
    auto* api = decoder->api;
    RK_U32 split = 0;
    RK_S64 input_timeout_ms = 15;
    if (!succeeded(api->control(context, MPP_DEC_SET_PARSER_SPLIT_MODE, &split), "set H.264 access-unit input") ||
        !succeeded(api->control(context, MPP_SET_INPUT_TIMEOUT, &input_timeout_ms), "set decoder input timeout") ||
        !succeeded(api->control(context, MPP_SET_OUTPUT_TIMEOUT, &decoder->output_timeout), "set decoder output timeout")) {
        return false;
    }
    if (options.immediate_out) {
        RK_U32 imm = 1;
        if (!succeeded(api->control(context, MPP_DEC_SET_IMMEDIATE_OUT, &imm),
                       "enable MPP_DEC_SET_IMMEDIATE_OUT")) {
            EV_LOG_WARN("MPP_DEC_SET_IMMEDIATE_OUT failed, continuing with default reorder mode");
            decoder->immediate_out = false;
        }
    }
    if (!succeeded(mpp_init(context, MPP_CTX_DEC, MPP_VIDEO_CodingAVC), "initialize H.264 decoder")) {
        return false;
    }
    decoder->initialized = true;
    impl_ = std::move(decoder);
    return true;
}

bool MppDecoder::submit(const H264Packet& input) {
    if (!impl_ || input.annex_b.empty()) return false;
    Packet packet;
    // For CPU-backed packets decode_put_packet copies the bitstream before
    // returning. Only the decoded pixel buffers are shared downstream.
    if (!succeeded(mpp_packet_init(&packet.value, const_cast<std::uint8_t*>(input.annex_b.data()),
                                   input.annex_b.size()), "initialize MPP access unit")) return false;
    mpp_packet_set_pts(packet.value, input.timestamp_us);
    return succeeded(impl_->api->decode_put_packet(impl_->context, packet.value), "submit H.264 access unit");
}

MppDecoder::ReceiveResult MppDecoder::receive(std::shared_ptr<const FrameBuffer>& output, bool wait) {
    output.reset();
    if (!impl_) return ReceiveResult::Error;
    auto& decoder = *impl_;
    RK_S64 timeout_ms = wait ? 12 : 0;
    if (decoder.output_timeout != timeout_ms) {
        if (!succeeded(decoder.api->control(decoder.context, MPP_SET_OUTPUT_TIMEOUT, &timeout_ms),
                       "update decoder output timeout")) return ReceiveResult::Error;
        decoder.output_timeout = timeout_ms;
    }
    for (;;) {
        Frame frame;
        const auto status = decoder.api->decode_get_frame(decoder.context, &frame.value);
        if (status == MPP_ERR_TIMEOUT || (status == MPP_OK && !frame.value)) return ReceiveResult::Empty;
        if (!succeeded(status, "retrieve decoded frame")) return ReceiveResult::Error;
        if (mpp_frame_get_info_change(frame.value)) {
            if (!decoder.output_group(frame.value)) return ReceiveResult::Error;
            continue;
        }
        if (mpp_frame_get_errinfo(frame.value) || mpp_frame_get_discard(frame.value)) return ReceiveResult::Discarded;
        const auto buffer = mpp_frame_get_buffer(frame.value);
        if (!buffer || !decoder.group) return ReceiveResult::Discarded;
        if (mpp_frame_get_fmt(frame.value) != MPP_FMT_YUV420SP ||
            mpp_frame_get_offset_x(frame.value) != 0 || mpp_frame_get_offset_y(frame.value) != 0) {
            EV_LOG_ERROR("MPP returned an unsupported output layout, fmt=", mpp_frame_get_fmt(frame.value),
                         " offset=", mpp_frame_get_offset_x(frame.value), ',', mpp_frame_get_offset_y(frame.value));
            return ReceiveResult::Error;
        }
        const auto width = mpp_frame_get_width(frame.value);
        const auto height = mpp_frame_get_height(frame.value);
        const auto stride = mpp_frame_get_hor_stride(frame.value);
        const auto rows = mpp_frame_get_ver_stride(frame.value);
        if (!width || !height || stride < width || rows < height || ((width | height | stride | rows) & 1u) ||
            stride > std::numeric_limits<int>::max() || rows > std::numeric_limits<int>::max()) {
            EV_LOG_ERROR("MPP returned invalid NV12 dimensions");
            return ReceiveResult::Error;
        }
        auto lease = std::make_shared<Impl::FrameLease>();
        lease->decoder = impl_;
        lease->group = decoder.group;
        lease->frame.value = std::exchange(frame.value, nullptr);
        auto& view = lease->buffer;
        view.channel_id = 1;
        view.width = static_cast<int>(width);
        view.height = static_cast<int>(height);
        view.hor_stride = static_cast<int>(stride);
        view.ver_stride = static_cast<int>(rows);
        view.timestamp_us = mpp_frame_get_pts(lease->frame.value);
        view.dma_fd = mpp_buffer_get_fd(buffer);
        view.virt_addr = mpp_buffer_get_ptr(buffer);
        view.size = mpp_buffer_get_size(buffer);
        if (view.dma_fd < 0 || view.timestamp_us <= 0 || view.size / rows < stride) {
            EV_LOG_ERROR("MPP returned an invalid DMA-BUF handle, PTS or size");
            return ReceiveResult::Error;
        }
        const auto luma_bytes = static_cast<std::size_t>(stride) * rows;
        if (view.size - luma_bytes < luma_bytes / 2) return ReceiveResult::Error;
        view.frame_id = next_frame_id_++;
        // Keep both the MppFrame's buffer reference and the matching pool alive.
        output = std::shared_ptr<const FrameBuffer>(lease, &view);
        return ReceiveResult::Frame;
    }
}

}  // namespace ev
