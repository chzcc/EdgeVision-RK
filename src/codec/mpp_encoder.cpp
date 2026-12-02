#include "codec/mpp_encoder.hpp"

#include "common/logger.hpp"

#include <mpp_buffer.h>
#include <mpp_frame.h>
#include <mpp_packet.h>
#include <rk_mpi.h>
#include <rk_venc_cfg.h>

#include <limits>
#include <utility>

namespace ev {
namespace {

bool succeeded(MPP_RET status, const char* operation) {
    if (status == MPP_OK) {
        return true;
    }
    EV_LOG_ERROR(operation, " failed with MPP status ", static_cast<int>(status));
    return false;
}

struct Buffer {
    MppBuffer value = nullptr;
    ~Buffer() { if (value) mpp_buffer_put(value); }
};

struct Frame {
    MppFrame value = nullptr;
    ~Frame() { if (value) mpp_frame_deinit(&value); }
};

struct Packet {
    MppPacket value = nullptr;
    ~Packet() { if (value) mpp_packet_deinit(&value); }
};

}  // namespace

struct MppEncoder::Impl {
    explicit Impl(const MppEncoderConfig& settings) : config(settings) {}

    ~Impl() {
        if (context) mpp_destroy(context);
        if (copy.value) {
            mpp_buffer_put(copy.value);
            copy.value = nullptr;
        }
        if (group) mpp_buffer_group_put(group);
        if (enc_config) mpp_enc_cfg_deinit(enc_config);
    }

    MppEncoderConfig config;
    std::size_t input_bytes = 0;
    MppCtx context = nullptr;
    MppApi* api = nullptr;
    MppEncCfg enc_config = nullptr;
    MppBufferGroup group = nullptr;
    Buffer copy;
    std::vector<std::uint8_t> parameters;
};

MppEncoder::MppEncoder() = default;
MppEncoder::~MppEncoder() = default;

bool MppEncoder::open(const MppEncoderConfig& config) {
    if (impl_ || config.width <= 0 || config.height <= 0 ||
        config.hor_stride < config.width || config.ver_stride < config.height ||
        (config.width | config.height | config.hor_stride | config.ver_stride) % 2 != 0 ||
        config.fps <= 0 || config.bitrate <= 0 ||
        config.bitrate > std::numeric_limits<int>::max() / 2) {
        EV_LOG_ERROR("Invalid NV12 encoder configuration");
        return false;
    }
    const auto stride = static_cast<std::size_t>(config.hor_stride);
    const auto rows = static_cast<std::size_t>(config.ver_stride);
    if (stride > std::numeric_limits<std::size_t>::max() / 3 / rows) {
        EV_LOG_ERROR("NV12 encoder buffer size overflows");
        return false;
    }
    auto state = std::make_unique<Impl>(config);
    state->input_bytes = stride * rows * 3 / 2;

    if (!succeeded(mpp_create(&state->context, &state->api), "mpp_create")) {
        return false;
    }
    auto* const api = state->api;
    const auto context = state->context;
    RK_S64 timeout_ms = 1000;
    if (!succeeded(api->control(context, MPP_SET_INPUT_TIMEOUT, &timeout_ms), "MPP_SET_INPUT_TIMEOUT") ||
        !succeeded(api->control(context, MPP_SET_OUTPUT_TIMEOUT, &timeout_ms), "MPP_SET_OUTPUT_TIMEOUT") ||
        !succeeded(mpp_init(context, MPP_CTX_ENC, MPP_VIDEO_CodingAVC), "mpp_init H.264 encoder") ||
        !succeeded(mpp_enc_cfg_init(&state->enc_config), "mpp_enc_cfg_init") ||
        !succeeded(api->control(context, MPP_ENC_GET_CFG, state->enc_config), "MPP_ENC_GET_CFG")) {
        return false;
    }

    const std::pair<const char*, int> values[] = {
        {"prep:width", config.width}, {"prep:height", config.height},
        {"prep:hor_stride", config.hor_stride}, {"prep:ver_stride", config.ver_stride},
        {"prep:format", MPP_FMT_YUV420SP}, {"prep:range", MPP_FRAME_RANGE_JPEG},
        {"rc:mode", MPP_ENC_RC_MODE_CBR},
        {"rc:bps_target", config.bitrate},
        {"rc:bps_min", config.bitrate - config.bitrate / 16},
        {"rc:bps_max", config.bitrate + config.bitrate / 16},
        {"rc:fps_in_flex", 0}, {"rc:fps_in_num", config.fps}, {"rc:fps_in_denorm", 1},
        {"rc:fps_out_flex", 0}, {"rc:fps_out_num", config.fps}, {"rc:fps_out_denorm", 1},
        {"rc:gop", config.fps}, {"h264:profile", 66},
        {"h264:cabac_en", 0}, {"h264:trans8x8", 0},
    };
    for (const auto& [name, value] : values) {
        if (!succeeded(mpp_enc_cfg_set_s32(state->enc_config, name, value), name)) {
            return false;
        }
    }
    MppEncHeaderMode header_mode = MPP_ENC_HEADER_MODE_EACH_IDR;
    if (!succeeded(api->control(context, MPP_ENC_SET_CFG, state->enc_config), "MPP_ENC_SET_CFG") ||
        !succeeded(api->control(context, MPP_ENC_SET_HEADER_MODE, &header_mode), "MPP_ENC_SET_HEADER_MODE") ||
        !succeeded(mpp_buffer_group_get_internal(&state->group, MPP_BUFFER_TYPE_DRM), "mpp_buffer_group_get_internal")) {
        return false;
    }
    Buffer buffer;
    Packet header;
    if (!succeeded(mpp_buffer_get(state->group, &buffer.value, 4096), "mpp_buffer_get headers") ||
        !succeeded(mpp_packet_init_with_buffer(&header.value, buffer.value), "mpp_packet_init_with_buffer")) {
        return false;
    }
    mpp_packet_set_length(header.value, 0);
    if (!succeeded(api->control(context, MPP_ENC_GET_HDR_SYNC, header.value), "MPP_ENC_GET_HDR_SYNC")) {
        return false;
    }
    const auto* data = static_cast<const std::uint8_t*>(mpp_packet_get_pos(header.value));
    const auto size = mpp_packet_get_length(header.value);
    const auto types = h264_nal_types(data, size);
    if (!types.sps || !types.pps) {
        EV_LOG_ERROR("MPP did not return H.264 SPS/PPS");
        return false;
    }
    state->parameters.assign(data, data + size);
    impl_ = std::move(state);
    return true;
}

const std::vector<std::uint8_t>& MppEncoder::headers() const {
    static const std::vector<std::uint8_t> empty;
    return impl_ ? impl_->parameters : empty;
}

bool MppEncoder::encode(const FrameBuffer& input, H264Packet& output) {
    output.annex_b.clear();
    if (!impl_ || !impl_->context) {
        return false;
    }
    const auto& config = impl_->config;
    if (input.format != PixelFormat::NV12 || input.width != config.width || input.height != config.height ||
        input.hor_stride != config.hor_stride || input.ver_stride != config.ver_stride ||
        input.size < impl_->input_bytes || (input.dma_fd < 0 && !input.virt_addr)) {
        EV_LOG_ERROR("NV12 frame does not match the encoder geometry or storage");
        return false;
    }

    Buffer imported;
    MppBuffer pixels = nullptr;
    if (input.dma_fd >= 0) {
        MppBufferInfo info{};
        info.type = MPP_BUFFER_TYPE_EXT_DMA;
        info.fd = input.dma_fd;
        info.size = input.size;
        if (!succeeded(mpp_buffer_import(&imported.value, &info), "mpp_buffer_import NV12")) {
            return false;
        }
        pixels = imported.value;
    } else {
        auto& copy = impl_->copy.value;
        if ((!copy && !succeeded(mpp_buffer_get(impl_->group, &copy, impl_->input_bytes), "mpp_buffer_get NV12")) ||
            !succeeded(mpp_buffer_write(copy, 0, input.virt_addr, impl_->input_bytes), "mpp_buffer_write NV12")) {
            return false;
        }
        pixels = copy;
    }

    Frame frame;
    if (!succeeded(mpp_frame_init(&frame.value), "mpp_frame_init")) {
        return false;
    }
    mpp_frame_set_width(frame.value, config.width);
    mpp_frame_set_height(frame.value, config.height);
    mpp_frame_set_hor_stride(frame.value, config.hor_stride);
    mpp_frame_set_ver_stride(frame.value, config.ver_stride);
    mpp_frame_set_fmt(frame.value, MPP_FMT_YUV420SP);
    mpp_frame_set_color_range(frame.value, MPP_FRAME_RANGE_JPEG);
    mpp_frame_set_pts(frame.value, input.timestamp_us);
    mpp_frame_set_buffer(frame.value, pixels);

    Packet packet;
    const auto ctx = impl_->context;
    auto* const api = impl_->api;
    if (!succeeded(api->encode_put_frame(ctx, frame.value), "encode_put_frame") ||
        !succeeded(api->encode_get_packet(ctx, &packet.value), "encode_get_packet") || !packet.value) {
        // Finish ownership of the submitted frame before the camera can reclaim its DMA-BUF.
        if (!succeeded(api->reset(ctx), "MPP encoder reset")) {
            mpp_destroy(ctx);
            impl_->context = nullptr;
        }
        return false;
    }
    const auto* data = static_cast<const std::uint8_t*>(mpp_packet_get_pos(packet.value));
    const auto size = mpp_packet_get_length(packet.value);
    if (!data || size == 0) {
        EV_LOG_ERROR("MPP returned an empty H.264 access unit");
        return false;
    }
    const auto types = h264_nal_types(data, size);
    if (types.idr && (!types.sps || !types.pps)) {
        output.annex_b.assign(impl_->parameters.begin(), impl_->parameters.end());
    }
    output.annex_b.insert(output.annex_b.end(), data, data + size);
    output.timestamp_us = input.timestamp_us;
    output.frame_id = input.frame_id;
    output.keyframe = types.idr;
    return true;
}

}  // namespace ev
