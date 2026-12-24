#include "gateway/gateway_config.hpp"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace ev {
namespace {

std::string trim(const std::string& s) {
    std::size_t b = 0;
    while (b < s.size() && std::isspace(static_cast<unsigned char>(s[b]))) ++b;
    std::size_t e = s.size();
    while (e > b && std::isspace(static_cast<unsigned char>(s[e - 1]))) --e;
    return s.substr(b, e - b);
}

std::string strip_comment(const std::string& line) {
    bool in_single = false;
    bool in_double = false;
    for (std::size_t i = 0; i < line.size(); ++i) {
        const char c = line[i];
        if (c == '\'' && !in_double) in_single = !in_single;
        else if (c == '"' && !in_single) in_double = !in_double;
        else if (c == '#' && !in_single && !in_double) return line.substr(0, i);
    }
    return line;
}

std::string unquote(std::string s) {
    s = trim(s);
    if (s.size() >= 2 && ((s.front() == '"' && s.back() == '"') ||
                          (s.front() == '\'' && s.back() == '\''))) {
        return s.substr(1, s.size() - 2);
    }
    return s;
}

int leading_spaces(const std::string& line) {
    int n = 0;
    while (n < static_cast<int>(line.size()) && line[static_cast<std::size_t>(n)] == ' ') ++n;
    return n;
}

bool split_kv(const std::string& text, std::string& key, std::string& val) {
    const auto pos = text.find(':');
    if (pos == std::string::npos) return false;
    key = trim(text.substr(0, pos));
    val = trim(text.substr(pos + 1));
    return !key.empty();
}

bool parse_bool(const std::string& s) {
    const std::string v = unquote(s);
    if (v == "true" || v == "True" || v == "1" || v == "yes") return true;
    if (v == "false" || v == "False" || v == "0" || v == "no") return false;
    throw std::runtime_error("Invalid boolean value in gateway config: " + s);
}

int parse_int(const std::string& s) {
    return std::stoi(unquote(s));
}

std::uint64_t parse_u64(const std::string& s) {
    return std::stoull(unquote(s), nullptr, 0);
}

double parse_double(const std::string& s) {
    return std::stod(unquote(s));
}

float parse_float(const std::string& s) {
    return std::stof(unquote(s));
}

std::vector<int> parse_int_list(std::string s) {
    s = trim(s);
    if (s.size() >= 2 && s.front() == '[' && s.back() == ']') s = s.substr(1, s.size() - 2);
    std::vector<int> out;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, ',')) {
        item = trim(item);
        if (!item.empty()) out.push_back(parse_int(item));
    }
    return out;
}

Point2f parse_point(std::string s) {
    s = trim(s);
    if (s.size() >= 2 && s.front() == '[' && s.back() == ']') s = s.substr(1, s.size() - 2);
    const auto comma = s.find(',');
    if (comma == std::string::npos) throw std::runtime_error("Invalid point in gateway config: " + s);
    return {parse_float(s.substr(0, comma)), parse_float(s.substr(comma + 1))};
}

std::vector<Point2f> parse_polygon(std::string s) {
    s = trim(s);
    std::vector<Point2f> pts;
    std::size_t pos = 0;
    while (pos < s.size()) {
        const auto open = s.find('[', pos);
        if (open == std::string::npos) break;
        const auto close = s.find(']', open + 1);
        if (close == std::string::npos) throw std::runtime_error("Unclosed polygon point: " + s);
        const std::string inner = s.substr(open, close - open + 1);
        // Skip outer '[' if nested like [[x, y], ...].
        if (inner.find('[', 1) != std::string::npos) {
            pos = open + 1;
            continue;
        }
        pts.push_back(parse_point(inner));
        pos = close + 1;
    }
    return pts;
}

EventRuleType parse_rule_type(const std::string& s) {
    const std::string v = unquote(s);
    if (v == "intrusion") return EventRuleType::Intrusion;
    if (v == "loitering") return EventRuleType::Loitering;
    if (v == "line_crossing") return EventRuleType::LineCrossing;
    throw std::runtime_error("Unknown event rule type: " + v);
}

LineDirection parse_direction(const std::string& s) {
    const std::string v = unquote(s);
    if (v == "both") return LineDirection::Both;
    if (v == "positive") return LineDirection::Positive;
    if (v == "negative") return LineDirection::Negative;
    throw std::runtime_error("Unknown line direction: " + v);
}

void apply_rule_kv(EventRule& rule, const std::string& key, const std::string& val) {
    if (key == "id") rule.id = unquote(val);
    else if (key == "type") rule.type = parse_rule_type(val);
    else if (key == "classes") rule.classes = parse_int_list(val);
    else if (key == "polygon") rule.polygon = parse_polygon(val);
    else if (key == "dwell_s") rule.dwell_s = parse_double(val);
    else if (key == "line_a") rule.line_a = parse_point(val);
    else if (key == "line_b") rule.line_b = parse_point(val);
    else if (key == "direction") rule.direction = parse_direction(val);
    else if (key == "debounce_s") rule.debounce_s = parse_double(val);
}

}  // namespace

GatewayConfig load_gateway_config(const std::string& path) {
    std::ifstream in(path);
    if (!in) throw std::runtime_error("Cannot open gateway config: " + path);

    GatewayConfig cfg;
    std::string section;
    std::string sub_list;  // e.g. "tags" under multimodal
    std::string raw_line;
    EventRule current_rule;
    bool has_current_rule = false;

    auto flush_rule = [&] {
        if (has_current_rule) {
            if (current_rule.id.empty()) {
                current_rule.id = "rule_" + std::to_string(cfg.rules.size() + 1);
            }
            cfg.rules.push_back(std::move(current_rule));
            current_rule = {};
            has_current_rule = false;
        }
    };

    while (std::getline(in, raw_line)) {
        const std::string clean = strip_comment(raw_line);
        const std::string trimmed = trim(clean);
        if (trimmed.empty()) continue;
        const int indent = leading_spaces(clean);

        if (indent == 0) {
            flush_rule();
            sub_list.clear();
            std::string key, val;
            if (!split_kv(trimmed, key, val)) {
                throw std::runtime_error("Invalid top-level YAML line: " + raw_line);
            }
            section = key;
            continue;
        }

        if (section == "rules") {
            if (trimmed.rfind("- ", 0) == 0) {
                flush_rule();
                has_current_rule = true;
                std::string rest = trim(trimmed.substr(2));
                std::string key, val;
                if (split_kv(rest, key, val)) apply_rule_kv(current_rule, key, val);
                continue;
            }
            if (has_current_rule) {
                std::string key, val;
                if (split_kv(trimmed, key, val)) apply_rule_kv(current_rule, key, val);
            }
            continue;
        }

        if (section == "multimodal" && sub_list == "tags" && trimmed.rfind("- ", 0) == 0) {
            cfg.multimodal.tags.push_back(unquote(trimmed.substr(2)));
            continue;
        }

        std::string key, val;
        if (!split_kv(trimmed, key, val)) continue;
        if (section == "multimodal" && key == "tags" && val.empty()) {
            sub_list = "tags";
            continue;
        }
        sub_list.clear();

        if (section == "input") {
            if (key == "source") cfg.input.source = unquote(val);
            else if (key == "is_file") cfg.input.is_file = parse_bool(val);
            else if (key == "fps") cfg.input.fps = parse_int(val);
            else if (key == "loop") cfg.input.loop = parse_bool(val);
            else if (key == "max_frames") cfg.input.max_frames = parse_u64(val);
            else if (key == "hold_after_eof_s") cfg.input.hold_after_eof_s = parse_int(val);
            else if (key == "decoder_immediate_out") cfg.input.decoder_immediate_out = parse_bool(val);
            else if (key == "decoder_buffer_limit") cfg.input.decoder_buffer_limit = parse_int(val);
        } else if (section == "output") {
            if (key == "rtsp_url") cfg.output.rtsp_url = unquote(val);
            else if (key == "bitrate") cfg.output.bitrate = parse_int(val);
            else if (key == "width") cfg.output.width = parse_int(val);
            else if (key == "height") cfg.output.height = parse_int(val);
        } else if (section == "detector") {
            if (key == "model") cfg.detector.model = unquote(val);
            else if (key == "pool_workers") cfg.detector.pool_workers = parse_int(val);
            else if (key == "zero_copy_output") cfg.detector.zero_copy_output = parse_bool(val);
            else if (key == "conf_threshold") cfg.detector.conf_threshold = parse_float(val);
            else if (key == "nms_threshold") cfg.detector.nms_threshold = parse_float(val);
            else if (key == "pin_a76") cfg.detector.pin_a76 = parse_bool(val);
            else if (key == "rt_priority") cfg.detector.rt_priority = parse_int(val);
        } else if (section == "tracker") {
            if (key == "track_high_thresh") cfg.tracker.track_high_thresh = parse_float(val);
            else if (key == "track_low_thresh") cfg.tracker.track_low_thresh = parse_float(val);
            else if (key == "new_track_thresh") cfg.tracker.new_track_thresh = parse_float(val);
            else if (key == "match_thresh") cfg.tracker.match_thresh = parse_float(val);
            else if (key == "low_match_thresh") cfg.tracker.low_match_thresh = parse_float(val);
            else if (key == "track_buffer") cfg.tracker.track_buffer = parse_int(val);
            else if (key == "min_hits") cfg.tracker.min_hits = parse_int(val);
        } else if (section == "dispatch") {
            if (key == "socket_path") cfg.dispatch.socket_path = unquote(val);
            else if (key == "lease_pool_size") cfg.dispatch.lease_pool_size = static_cast<std::size_t>(parse_u64(val));
        } else if (section == "multimodal") {
            if (key == "enabled") cfg.multimodal.enabled = parse_bool(val);
            else if (key == "clip_image_model") cfg.multimodal.clip_image_model = unquote(val);
            else if (key == "clip_text_model") cfg.multimodal.clip_text_model = unquote(val);
            else if (key == "clip_vocab") cfg.multimodal.clip_vocab = unquote(val);
            else if (key == "clip_merges") cfg.multimodal.clip_merges = unquote(val);
            else if (key == "llm_model") cfg.multimodal.llm_model = unquote(val);
            else if (key == "llm_enabled") cfg.multimodal.llm_enabled = parse_bool(val);
            else if (key == "llm_max_new_tokens") cfg.multimodal.llm_max_new_tokens = parse_int(val);
            else if (key == "llm_max_context_len") cfg.multimodal.llm_max_context_len = parse_int(val);
            else if (key == "llm_cpu_mask") cfg.multimodal.llm_cpu_mask = static_cast<std::uint32_t>(parse_u64(val));
            else if (key == "llm_cpus") cfg.multimodal.llm_cpus = parse_int(val);
            else if (key == "llm_ewma_thresh_us") cfg.multimodal.llm_ewma_thresh_us = parse_int(val);
            else if (key == "llm_max_pace_ms") cfg.multimodal.llm_max_pace_ms = parse_int(val);
            else if (key == "store_dir") cfg.multimodal.store_dir = unquote(val);
            else if (key == "http_bind") cfg.multimodal.http_bind = unquote(val);
            else if (key == "http_port") cfg.multimodal.http_port = static_cast<std::uint16_t>(parse_u64(val));
            else if (key == "vector_threads") cfg.multimodal.vector_threads = static_cast<std::size_t>(parse_u64(val));
        } else if (section == "mqtt") {
            if (key == "enabled") cfg.mqtt.enabled = parse_bool(val);
            else if (key == "host") cfg.mqtt.host = unquote(val);
            else if (key == "port") cfg.mqtt.port = static_cast<std::uint16_t>(parse_u64(val));
            else if (key == "topic") cfg.mqtt.topic = unquote(val);
        } else if (section == "telemetry") {
            if (key == "shm_name") cfg.telemetry.shm_name = unquote(val);
            else if (key == "enable_trace_marker") cfg.telemetry.enable_trace_marker = parse_bool(val);
            else if (key == "probe_interval_ms") cfg.telemetry.probe_interval_ms = parse_int(val);
            else if (key == "trace_dump_path") cfg.telemetry.trace_dump_path = unquote(val);
        }
    }
    flush_rule();

    if (cfg.input.source.empty()) {
        throw std::runtime_error("gateway config missing input.source");
    }
    if (cfg.detector.model.empty()) {
        throw std::runtime_error("gateway config missing detector.model");
    }
    if (!cfg.input.is_file && cfg.input.source.rfind("rtsp://", 0) != 0) {
        cfg.input.is_file = true;
    }
    return cfg;
}

}  // namespace ev
