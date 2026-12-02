#include "stream/rtsp_publisher.hpp"

#include "common/logger.hpp"

extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/error.h>
#include <libavutil/mathematics.h>
#include <libavutil/mem.h>
}

#include <algorithm>
#include <chrono>
#include <cstring>
#include <limits>
#include <utility>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
constexpr auto network_timeout = std::chrono::seconds(2);
constexpr auto retry_delay = std::chrono::milliseconds(500);
constexpr int max_payload = std::numeric_limits<int>::max() - AV_INPUT_BUFFER_PADDING_SIZE;

void log_error(const char* operation, int status) {
    char message[AV_ERROR_MAX_STRING_SIZE]{};
    av_strerror(status, message, sizeof(message));
    EV_LOG_WARN(operation, " failed: ", message);
}

}  // namespace

struct RtspPublisher::Impl {
    Impl(RtspPublisherConfig settings, const std::vector<std::uint8_t>& parameters)
        : config(std::move(settings)), headers(parameters) {}

    ~Impl() { disconnect(Clock::now() + std::chrono::milliseconds(200)); }

    static int interrupt(void* opaque) {
        return Clock::now() >= static_cast<Impl*>(opaque)->deadline;
    }

    void disconnect(Clock::time_point until) {
        if (!context) {
            return;
        }
        if (connected) {
            deadline = until;
            av_write_trailer(context);
        }
        avformat_free_context(context);
        context = nullptr;
        connected = false;
    }

    bool connect(std::int64_t timestamp_us) {
        const int allocated = avformat_alloc_output_context2(&context, nullptr, "rtsp", config.url.c_str());
        if (allocated < 0 || !context) {
            log_error("avformat_alloc_output_context2", allocated < 0 ? allocated : AVERROR(ENOMEM));
            return false;
        }
        context->interrupt_callback = {interrupt, this};
        context->flags |= AVFMT_FLAG_FLUSH_PACKETS;
        context->max_delay = 0;
        auto* stream = avformat_new_stream(context, nullptr);
        if (!stream) {
            EV_LOG_WARN("Could not allocate the RTSP video stream");
            return false;
        }
        stream->time_base = {1, 90'000};
        stream->avg_frame_rate = {config.fps, 1};
        auto* parameters = stream->codecpar;
        parameters->codec_type = AVMEDIA_TYPE_VIDEO;
        parameters->codec_id = AV_CODEC_ID_H264;
        parameters->width = config.width;
        parameters->height = config.height;
        parameters->bit_rate = config.bitrate;
        parameters->extradata = static_cast<std::uint8_t*>(
            av_mallocz(headers.size() + AV_INPUT_BUFFER_PADDING_SIZE));
        if (!parameters->extradata) {
            EV_LOG_WARN("Could not allocate RTSP SPS/PPS extradata");
            return false;
        }
        std::memcpy(parameters->extradata, headers.data(), headers.size());
        parameters->extradata_size = static_cast<int>(headers.size());

        AVDictionary* options = nullptr;
        const int option_status = av_dict_set(&options, "rtsp_transport", "tcp", 0);
        deadline = Clock::now() + network_timeout;
        const int status = option_status < 0 ? option_status : avformat_write_header(context, &options);
        av_dict_free(&options);
        if (status < 0) {
            log_error("RTSP ANNOUNCE/SETUP/RECORD", status);
            return false;
        }
        epoch_us = timestamp_us;
        last_pts = -1;
        connected = true;
        EV_LOG_INFO("RTSP publisher connected over TCP");
        return true;
    }

    RtspPublisherConfig config;
    std::vector<std::uint8_t> headers;
    std::vector<std::uint8_t> padded;
    AVFormatContext* context = nullptr;
    bool connected = false;
    std::int64_t epoch_us = 0;
    std::int64_t last_pts = -1;
    Clock::time_point deadline{};
    Clock::time_point next_connect{};
};

RtspPublisher::RtspPublisher() = default;
RtspPublisher::~RtspPublisher() = default;

bool RtspPublisher::open(const RtspPublisherConfig& config, const std::vector<std::uint8_t>& headers) {
    if (impl_ || config.url.compare(0, 7, "rtsp://") != 0 || config.url.size() <= 7 ||
        config.width <= 0 || config.height <= 0 || config.fps <= 0 || config.bitrate <= 0 ||
        headers.size() > static_cast<std::size_t>(max_payload)) {
        EV_LOG_ERROR("Invalid RTSP publisher configuration");
        return false;
    }
    const auto types = h264_nal_types(headers.data(), headers.size());
    if (!types.sps || !types.pps) {
        EV_LOG_ERROR("RTSP H.264 publisher requires SPS and PPS");
        return false;
    }
    impl_ = std::make_unique<Impl>(config, headers);
    return true;
}

bool RtspPublisher::publish(const H264Packet& packet) {
    if (!impl_ || packet.annex_b.empty() || packet.timestamp_us < 0 ||
        packet.annex_b.size() > static_cast<std::size_t>(max_payload)) {
        return false;
    }
    auto& state = *impl_;
    if (!state.connected) {
        if (!packet.keyframe || Clock::now() < state.next_connect) {
            return false;
        }
        if (!state.connect(packet.timestamp_us)) {
            state.disconnect(Clock::now());
            state.next_connect = Clock::now() + retry_delay;
            return false;
        }
    }

    const auto size = packet.annex_b.size();
    state.padded.resize(size + AV_INPUT_BUFFER_PADDING_SIZE);
    std::memcpy(state.padded.data(), packet.annex_b.data(), size);
    std::memset(state.padded.data() + size, 0, AV_INPUT_BUFFER_PADDING_SIZE);
    const auto time_base = state.context->streams[0]->time_base;
    constexpr AVRational microseconds{1, 1'000'000};
    const auto relative_us = std::max<std::int64_t>(0, packet.timestamp_us - state.epoch_us);
    const auto pts = std::max(state.last_pts + 1, av_rescale_q(relative_us, microseconds, time_base));
    AVPacket wrapped{};
    wrapped.data = state.padded.data();
    wrapped.size = static_cast<int>(size);
    wrapped.stream_index = 0;
    wrapped.flags = packet.keyframe ? AV_PKT_FLAG_KEY : 0;
    wrapped.pts = wrapped.dts = pts;
    wrapped.duration = av_rescale_q(1, {1, state.config.fps}, time_base);
    wrapped.pos = -1;
    state.deadline = Clock::now() + network_timeout;
    const int status = av_write_frame(state.context, &wrapped);
    if (status < 0) {
        log_error("RTSP write", status);
        state.disconnect(Clock::now());
        state.next_connect = Clock::now() + retry_delay;
        return false;
    }
    state.last_pts = pts;
    return true;
}

}  // namespace ev
