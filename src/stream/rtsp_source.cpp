#include "stream/rtsp_source.hpp"

#include "common/logger.hpp"

extern "C" {
#include <libavformat/avformat.h>
#include <libavutil/error.h>
}

#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <mutex>
#include <utility>

namespace ev {
namespace {

using Clock = std::chrono::steady_clock;
constexpr auto io_timeout = std::chrono::seconds(2);
constexpr auto retry_delay = std::chrono::milliseconds(500);

struct Packet {
    AVPacket value{};
    ~Packet() { av_packet_unref(&value); }
};

struct ParameterSets {
    std::vector<std::uint8_t> sps;
    std::vector<std::uint8_t> pps;
};

bool starts_with_code(const std::uint8_t* bytes, std::size_t size) {
    return size >= 3 && bytes[0] == 0 && bytes[1] == 0 &&
           (bytes[2] == 1 || (size >= 4 && bytes[2] == 0 && bytes[3] == 1));
}

void append_nal(std::vector<std::uint8_t>& output, const std::uint8_t* bytes, std::size_t size) {
    output.insert(output.end(), {0, 0, 0, 1});
    output.insert(output.end(), bytes, bytes + size);
}

struct AccessUnitTypes {
    bool idr = false;
    bool slice = false;
    bool sps = false;
    bool pps = false;
};

AccessUnitTypes inspect(const std::uint8_t* bytes, std::size_t size, ParameterSets& sets) {
    AccessUnitTypes types;
    ParameterSets current;
    for (std::size_t i = 0; i + 3 < size;) {
        if (bytes[i] != 0 || bytes[i + 1] != 0 || bytes[i + 2] != 1) {
            ++i;
            continue;
        }
        const auto start = i + 3;
        i = start + 1;
        const auto type = bytes[start] & 0x1f;
        types.idr |= type == 5;
        types.slice |= type >= 1 && type <= 5;
        if (type == 7 || type == 8) {
            while (i + 3 <= size && !starts_with_code(bytes + i, size - i)) ++i;
            if (i + 3 > size) i = size;
            append_nal(type == 7 ? current.sps : current.pps, bytes + start, i - start);
        }
    }
    types.sps = !current.sps.empty();
    types.pps = !current.pps.empty();
    if (types.sps) sets.sps.swap(current.sps);
    if (types.pps) sets.pps.swap(current.pps);
    return types;
}

unsigned load_parameters(const AVCodecParameters& codec, ParameterSets& sets) {
    const auto* bytes = codec.extradata;
    const auto size = codec.extradata_size;
    if (!bytes || size <= 0) return 0;
    if (starts_with_code(bytes, size)) {
        inspect(bytes, size, sets);
        return 0;
    }
    // The AVCDecoderConfigurationRecord holds length-prefixed SPS and PPS.
    if (size < 7 || bytes[0] != 1) return 0;
    int cursor = 5;
    ParameterSets parsed;
    for (auto* target : {&parsed.sps, &parsed.pps}) {
        if (cursor >= size) return 0;
        const int count = target == &parsed.sps ? bytes[cursor++] & 31 : bytes[cursor++];
        for (int i = 0; i < count; ++i) {
            if (size - cursor < 2) return 0;
            const int length = (bytes[cursor] << 8) | bytes[cursor + 1];
            cursor += 2;
            if (length <= 0 || length > size - cursor) return 0;
            append_nal(*target, bytes + cursor, length);
            cursor += length;
        }
    }
    sets = std::move(parsed);
    return (bytes[4] & 3) + 1;
}

bool to_annex_b(const AVPacket& packet, unsigned length_size, std::vector<std::uint8_t>& output) {
    output.clear();
    if (!packet.data || packet.size <= 0) return false;
    const auto size = static_cast<std::size_t>(packet.size);
    if (starts_with_code(packet.data, size)) {
        output.assign(packet.data, packet.data + size);
        return true;
    }
    if (!length_size) return false;
    for (std::size_t cursor = 0; cursor < size;) {
        if (size - cursor < length_size) return false;
        std::uint32_t length = 0;
        for (unsigned byte = 0; byte < length_size; ++byte) length = (length << 8) | packet.data[cursor++];
        if (length == 0 || length > size - cursor) return false;
        append_nal(output, packet.data + cursor, length);
        cursor += length;
    }
    return true;
}

}  // namespace

struct RtspSource::Impl {
    explicit Impl(std::string value) : url(std::move(value)) {}
    ~Impl() { disconnect(); }

    static int interrupt(void* opaque) {
        const auto& state = *static_cast<Impl*>(opaque);
        return state.stopped || Clock::now() >= state.deadline;
    }

    void disconnect() {
        if (context) {
            deadline = Clock::now() + std::chrono::milliseconds(200);
            avformat_close_input(&context);
        }
        waiting_for_idr = true;
        parameters = {};
    }

    void failed(const char* action, int status) {
        if (!stopped) {
            char message[AV_ERROR_MAX_STRING_SIZE]{};
            av_strerror(status, message, sizeof(message));
            EV_LOG_WARN(action, ": ", message, "; retrying RTSP/TCP");
        }
        disconnect();
    }

    bool connect() {
        context = avformat_alloc_context();
        if (!context) return false;
        context->interrupt_callback = {interrupt, this};
        context->flags |= AVFMT_FLAG_NOBUFFER;
        context->max_delay = 0;
        context->probesize = 32 * 1024;
        AVDictionary* options = nullptr;
        int status = av_dict_set(&options, "rtsp_transport", "tcp", 0);
        if (status >= 0) status = av_dict_set(&options, "reorder_queue_size", "0", 0);
        if (status >= 0) status = av_dict_set(&options, "allowed_media_types", "video", 0);
        deadline = Clock::now() + io_timeout;
        if (status >= 0) status = avformat_open_input(&context, url.c_str(), nullptr, &options);
        av_dict_free(&options);
        if (status < 0) {
            if (context) {
                avformat_free_context(context);
                context = nullptr;
            }
            failed("RTSP DESCRIBE/SETUP/PLAY", status);
            return false;
        }

        for (unsigned index = 0; index < context->nb_streams; ++index) {
            const auto* stream = context->streams[index];
            if (stream->codecpar->codec_id != AV_CODEC_ID_H264) continue;
            stream_index = static_cast<int>(index);
            length_size = load_parameters(*stream->codecpar, parameters);
            const auto rate = av_q2d(stream->avg_frame_rate);
            frame_rate = std::isfinite(rate) && rate >= 1 && rate <= 120 ? static_cast<int>(std::lround(rate)) : 15;
            ++session;
            EV_LOG_INFO("RTSP source connected over TCP, session=", session, " fps=", frame_rate);
            return true;
        }
        failed("RTSP SDP has no H.264 video stream", AVERROR_STREAM_NOT_FOUND);
        return false;
    }

    std::string url;
    std::atomic<bool> stopped{false};
    std::mutex mutex;
    std::condition_variable stop_changed;
    Clock::time_point deadline{};
    AVFormatContext* context = nullptr;
    ParameterSets parameters;
    unsigned length_size = 0;
    int stream_index = -1;
    int frame_rate = 15;
    bool waiting_for_idr = true;
    std::uint64_t session = 0;
    std::uint64_t dropped = 0;
};

RtspSource::RtspSource(std::string url) : impl_(std::make_unique<Impl>(std::move(url))) {}
RtspSource::~RtspSource() = default;

bool RtspSource::read(H264Packet& output) {
    auto& source = *impl_;
    while (!source.stopped) {
        if (!source.context && !source.connect()) {
            std::unique_lock<std::mutex> lock(source.mutex);
            source.stop_changed.wait_for(lock, retry_delay, [&] { return source.stopped.load(); });
            continue;
        }

        Packet packet;
        source.deadline = Clock::now() + io_timeout;
        const int status = av_read_frame(source.context, &packet.value);
        const auto received = Clock::now();
        if (source.stopped) return false;
        if (status < 0) {
            source.failed("RTSP read", status);
            continue;
        }
        if (packet.value.stream_index != source.stream_index) continue;
        if ((packet.value.flags & AV_PKT_FLAG_CORRUPT) ||
            !to_annex_b(packet.value, source.length_size, output.annex_b)) {
            ++source.dropped;
            continue;
        }
        const auto types = inspect(output.annex_b.data(), output.annex_b.size(), source.parameters);
        if (!types.slice) continue;
        if (types.idr) {
            if (source.parameters.sps.empty() || source.parameters.pps.empty()) {
                ++source.dropped;
                continue;
            }
            if (!types.sps || !types.pps) {
                std::vector<std::uint8_t> with_parameters;
                with_parameters.reserve(source.parameters.sps.size() + source.parameters.pps.size() +
                                        output.annex_b.size());
                with_parameters.insert(with_parameters.end(), source.parameters.sps.begin(), source.parameters.sps.end());
                with_parameters.insert(with_parameters.end(), source.parameters.pps.begin(), source.parameters.pps.end());
                with_parameters.insert(with_parameters.end(), output.annex_b.begin(), output.annex_b.end());
                output.annex_b.swap(with_parameters);
            }
            source.waiting_for_idr = false;
        }
        if (source.waiting_for_idr) {
            ++source.dropped;
            continue;
        }
        output.timestamp_us = std::chrono::duration_cast<std::chrono::microseconds>(received.time_since_epoch()).count();
        output.keyframe = types.idr;
        return true;
    }
    return false;
}

void RtspSource::stop() {
    auto& source = *impl_;
    {
        std::lock_guard<std::mutex> lock(source.mutex);
        source.stopped = true;
    }
    source.stop_changed.notify_one();
}

std::uint64_t RtspSource::generation() const { return impl_->session; }
std::uint64_t RtspSource::discarded() const { return impl_->dropped; }
int RtspSource::fps() const { return impl_->frame_rate; }

}  // namespace ev
