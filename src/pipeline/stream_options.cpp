#include "pipeline/stream_options.hpp"

#include <algorithm>
#include <charconv>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <utility>

namespace ev {
namespace {

std::uint64_t number(std::string_view value, std::string_view option, std::uint64_t minimum,
                     std::uint64_t maximum) {
    std::uint64_t result = 0;
    if (value.empty()) throw std::invalid_argument("Missing number for " + std::string(option));
    const auto end = value.data() + value.size();
    const auto parsed = std::from_chars(value.data(), end, result);
    if (parsed.ec != std::errc{} || parsed.ptr != end || result < minimum || result > maximum) {
        throw std::invalid_argument("Invalid number for " + std::string(option));
    }
    return result;
}

ChannelOptions parse_channel(std::string_view value) {
    const auto first = value.find(',');
    const auto second = first == value.npos ? value.npos : value.find(',', first + 1);
    if (second == value.npos || value.find(',', second + 1) != value.npos) {
        throw std::invalid_argument("--channel requires ID,SRC,OUT");
    }
    return {static_cast<int>(number(value.substr(0, first), "--channel ID", 0, std::numeric_limits<int>::max())),
            std::string(value.substr(first + 1, second - first - 1)), std::string(value.substr(second + 1))};
}

void parse_mqtt(std::string_view value, ev::MqttClientConfig& config) {
    const auto separator = value.rfind(':');
    if (separator == value.npos || separator == 0) throw std::invalid_argument("--mqtt requires HOST:PORT");
    auto host = value.substr(0, separator);
    if (host.front() == '[' && host.back() == ']') {
        if (host.size() < 3) throw std::invalid_argument("Empty --mqtt host");
        host = host.substr(1, host.size() - 2);
    } else if (host.find_first_of(":[]") != host.npos) {
        throw std::invalid_argument("Use brackets around an IPv6 MQTT address");
    }
    config.host = host;
    config.port = static_cast<std::uint16_t>(number(value.substr(separator + 1), "--mqtt port", 1, 65535));
}

}  // namespace

StreamOptions parse_stream_options(int argc, const char* const* argv) {
    StreamOptions options;
    ChannelOptions legacy{0, {}, {}};
    bool legacy_cli = false;
    constexpr auto max_int = std::numeric_limits<int>::max();
    for (int i = 1; i < argc; ++i) {
        const std::string_view arg(argv[i]);
        if (arg == "--pin-a76") {
            options.scheduling.pin_a76 = true;
            continue;
        }
        if (++i == argc) throw std::invalid_argument("Missing value for " + std::string(arg));
        const std::string_view value(argv[i]);
        if (arg == "--src") {
            legacy_cli = true;
            legacy.source = value;
        } else if (arg == "--out") {
            legacy_cli = true;
            legacy.output = value;
        } else if (arg == "--model") options.model = value;
        else if (arg == "--channel") options.channels.push_back(parse_channel(value));
        else if (arg == "--mqtt") parse_mqtt(value, options.mqtt.connection);
        else if (arg == "--mqtt-topic") options.mqtt.topic = value;
        else if (arg == "--alert-cooldown-ms") {
            options.mqtt.cooldown = std::chrono::milliseconds(number(value, arg, 0, max_int));
        } else if (arg == "--track-buffer") {
            options.tracking = true;
            options.tracker.track_buffer = static_cast<int>(number(value, arg, 0, max_int));
        } else if (arg == "--frames") options.frames = number(value, arg, 1, std::numeric_limits<std::uint64_t>::max());
        else if (arg == "--bitrate") options.bitrate = static_cast<int>(number(value, arg, 1, max_int / 2));
        else if (arg == "--rt-prio") options.scheduling.rt_priority = static_cast<int>(number(value, arg, 1, 99));
        else if (arg == "--pool") {
            options.workers = static_cast<int>(number(value, arg, 1, 3));
            if (options.workers == 2) throw std::invalid_argument("--pool accepts 1 or 3");
        } else throw std::invalid_argument("Unknown option " + std::string(arg));
    }
    if (options.model.empty()) throw std::invalid_argument("--model is required");
    options.multi = !options.channels.empty();
    options.tracking = options.tracking || options.multi || !options.mqtt.connection.host.empty();
    if (options.multi) {
        if (legacy_cli || options.channels.size() > 4 || options.workers != 3) {
            throw std::invalid_argument("Use 1-4 --channel options with the three-core pool");
        }
    } else {
        options.channels.push_back(std::move(legacy));
    }
    const auto rtsp_url = [](const std::string& url) { return url.size() > 7 && url.compare(0, 7, "rtsp://") == 0; };
    std::vector<int> ids;
    for (const auto& channel : options.channels) {
        if (!rtsp_url(channel.source) || !rtsp_url(channel.output)) {
            throw std::invalid_argument("Channel source and output must be RTSP URLs");
        }
        if (std::find(ids.begin(), ids.end(), channel.id) != ids.end()) {
            throw std::invalid_argument("Duplicate channel ID");
        }
        ids.push_back(channel.id);
    }
    return options;
}

}  // namespace ev
