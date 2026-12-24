#include "gateway/multimodal_worker.hpp"

#include "common/dma_buf_sync.hpp"
#include "common/logger.hpp"
#include "gateway/clip_bpe_tokenizer.hpp"
#include "gateway/event_dispatcher.hpp"
#include "gateway/event_engine.hpp"
#include "gateway/event_store.hpp"
#include "inference/coco_names.hpp"
#include "inference/rkllm_runner.hpp"
#include "inference/rknn_clip.hpp"
#include "output/mqtt_reporter.hpp"
#include "preprocess/rga_processor.hpp"
#include "probe/flight_recorder.hpp"

#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <pthread.h>
#include <sched.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <locale>
#include <memory>
#include <mutex>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

namespace ev {
namespace {

constexpr int kNpuCore2Mask = 4;  // RKNN_NPU_CORE_2

std::uint32_t current_tid() noexcept {
    return static_cast<std::uint32_t>(::syscall(SYS_gettid));
}

void pin_a55_cpus(std::uint32_t mask) {
    cpu_set_t set;
    CPU_ZERO(&set);
    for (int cpu = 0; cpu < 8; ++cpu) {
        if (mask & (1u << cpu)) CPU_SET(cpu, &set);
    }
    ::pthread_setaffinity_np(::pthread_self(), sizeof(set), &set);
    ::pthread_setname_np(::pthread_self(), "ev-mm-worker");
}

std::uint8_t clamp_u8(int v) noexcept {
    return static_cast<std::uint8_t>(std::max(0, std::min(255, v)));
}

// ROI-only NV12 -> RGB888 (224x224) + optional thumbnail BGR crop.
// Honors hor_stride / ver_stride and NEVER converts the full 1080P frame.
bool crop_nv12_roi_to_rgb224(const std::uint8_t* base, const FrameIpcHeader& hdr,
                             float bx1, float by1, float bx2, float by2,
                             std::array<std::uint8_t, 224 * 224 * 3>& out_rgb224,
                             cv::Mat* out_thumb_bgr) {
    if (!base || hdr.width <= 0 || hdr.height <= 0 || hdr.hor_stride <= 0 || hdr.ver_stride <= 0) {
        return false;
    }
    const std::size_t y_plane_bytes = static_cast<std::size_t>(hdr.hor_stride) * hdr.ver_stride;
    if (hdr.size < y_plane_bytes + y_plane_bytes / 2) return false;

    const float bw = std::max(8.0f, bx2 - bx1);
    const float bh = std::max(8.0f, by2 - by1);
    const float pad_x = bw * 0.12f;
    const float pad_y = bh * 0.12f;
    const int x0 = std::max(0, static_cast<int>(std::floor(bx1 - pad_x)) & ~1);
    const int y0 = std::max(0, static_cast<int>(std::floor(by1 - pad_y)) & ~1);
    const int x1 = std::min(hdr.width, (static_cast<int>(std::ceil(bx2 + pad_x)) + 1) & ~1);
    const int y1 = std::min(hdr.height, (static_cast<int>(std::ceil(by2 + pad_y)) + 1) & ~1);
    const int cw = std::max(2, x1 - x0);
    const int ch = std::max(2, y1 - y0);

    const std::uint8_t* y_plane = base;
    const std::uint8_t* uv_plane = base + y_plane_bytes;

    // Sample ROI directly to 224x224 RGB888 (BT.601 limited/full approx)
    for (int dy = 0; dy < 224; ++dy) {
        const int sy = std::min(hdr.height - 1, y0 + (dy * ch) / 224);
        const std::uint8_t* y_row = y_plane + static_cast<std::size_t>(sy) * hdr.hor_stride;
        const std::uint8_t* uv_row = uv_plane + static_cast<std::size_t>(sy / 2) * hdr.hor_stride;
        std::uint8_t* dst = out_rgb224.data() + static_cast<std::size_t>(dy) * 224 * 3;
        for (int dx = 0; dx < 224; ++dx) {
            const int sx = std::min(hdr.width - 1, x0 + (dx * cw) / 224);
            const int y_val = static_cast<int>(y_row[sx]);
            const int uv_off = (sx / 2) * 2;
            const int u = static_cast<int>(uv_row[uv_off]) - 128;
            const int v = static_cast<int>(uv_row[uv_off + 1]) - 128;
            dst[dx * 3 + 0] = clamp_u8(y_val + ((359 * v) >> 8));
            dst[dx * 3 + 1] = clamp_u8(y_val - ((88 * u + 183 * v) >> 8));
            dst[dx * 3 + 2] = clamp_u8(y_val + ((454 * u) >> 8));
        }
    }

    if (out_thumb_bgr) {
        cv::Mat rgb(224, 224, CV_8UC3, out_rgb224.data());
        cv::cvtColor(rgb, *out_thumb_bgr, cv::COLOR_RGB2BGR);
    }
    return true;
}

float l2_dot(const std::vector<float>& a, const std::vector<float>& b) {
    if (a.empty() || a.size() != b.size()) return 0.0f;
    float dot = 0.0f;
    float na = 0.0f;
    float nb = 0.0f;
    for (std::size_t i = 0; i < a.size(); ++i) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    const float denom = std::sqrt(na) * std::sqrt(nb);
    return denom > 1e-8f ? dot / denom : 0.0f;
}

std::string class_label(int class_id) {
    if (class_id >= 0 && static_cast<std::size_t>(class_id) < coco_names.size()) {
        return std::string(coco_names[static_cast<std::size_t>(class_id)]);
    }
    return "object";
}

std::string build_alert_prompt(const StoredEvent& ev, const std::string& second_tag) {
    std::ostringstream oss;
    oss << "你是边缘安防网关告警助手。请用一句简短中文（不超过40字）概括以下检测事件，直接输出句子：\n"
        << "规则=" << ev.rule_type << "(" << ev.rule_id << ")"
        << "，目标类别=" << ev.class_name
        << "，跟踪ID=" << ev.track_id
        << "，视觉标签=" << ev.top_tag;
    if (!second_tag.empty()) oss << "/" << second_tag;
    if (ev.rule_type == "line_crossing") oss << "，累计越线=" << ev.crossing_count;
    if (ev.rule_type == "loitering") oss << "，停留秒数=" << static_cast<int>(std::round(ev.dwell_s));
    return oss.str();
}

std::string sanitize_single_line(std::string s) {
    for (char& c : s) {
        if (c == '\n' || c == '\r' || c == '\t') c = ' ';
    }
    while (!s.empty() && s.back() == ' ') s.pop_back();
    std::size_t b = 0;
    while (b < s.size() && s[b] == ' ') ++b;
    return s.substr(b);
}

std::string fallback_description(const StoredEvent& ev) {
    std::ostringstream oss;
    oss << "规则[" << ev.rule_id << "]触发" << ev.rule_type << "告警：目标" << ev.class_name
        << "(ID=" << ev.track_id << ")，标签[" << ev.top_tag << "]。";
    return oss.str();
}

}  // namespace

int run_multimodal_worker(const GatewayConfig& cfg, UnixFd ipc_sock,
                          SharedGatewayTelemetry* telemetry) {
    pin_a55_cpus(cfg.multimodal.llm_cpu_mask);

    FlightRecorder recorder;
    if (!cfg.telemetry.shm_name.empty()) {
        recorder.attach(cfg.telemetry.shm_name);
        if (cfg.telemetry.enable_trace_marker) {
            recorder.enable_trace_marker();
        }
    }

    EventStore store(cfg.multimodal.store_dir, 512, cfg.multimodal.vector_threads);
    if (!store.init()) {
        EV_LOG_ERROR("multimodal_worker: failed to init store dir=", cfg.multimodal.store_dir);
        telemetry->mm_rc.store(1, std::memory_order_release);
        telemetry->mm_ready.store(2, std::memory_order_release);
        return 1;
    }

    ClipBpeTokenizer tokenizer;
    if (!tokenizer.load(cfg.multimodal.clip_vocab, cfg.multimodal.clip_merges)) {
        EV_LOG_ERROR("multimodal_worker: failed to load CLIP tokenizer");
        telemetry->mm_rc.store(2, std::memory_order_release);
        telemetry->mm_ready.store(2, std::memory_order_release);
        return 2;
    }

    RknnClipImage clip_img(cfg.multimodal.clip_image_model, kNpuCore2Mask);
    if (!clip_img.init()) {
        EV_LOG_ERROR("multimodal_worker: failed to init CLIP image model");
        telemetry->mm_rc.store(3, std::memory_order_release);
        telemetry->mm_ready.store(2, std::memory_order_release);
        return 3;
    }

    RknnClipText clip_txt(cfg.multimodal.clip_text_model, kNpuCore2Mask);
    if (!clip_txt.init()) {
        EV_LOG_ERROR("multimodal_worker: failed to init CLIP text model");
        telemetry->mm_rc.store(4, std::memory_order_release);
        telemetry->mm_ready.store(2, std::memory_order_release);
        return 4;
    }

    std::mutex text_mutex;
    std::vector<std::string> tags = cfg.multimodal.tags;
    if (tags.empty()) {
        tags = {
            "a person walking",
            "a person carrying a backpack",
            "a car on the road",
            "a truck driving",
            "a bus on the street",
            "a bicycle or motorcycle",
            "a dog or animal",
        };
    }
    std::vector<std::vector<float>> tag_embs;
    tag_embs.reserve(tags.size());
    for (const auto& t : tags) {
        std::vector<float> emb;
        const auto toks = tokenizer.encode(t);
        if (!clip_txt.encode_tokens(toks, emb)) {
            EV_LOG_WARN("multimodal_worker: failed to encode tag=", t);
            emb.assign(512, 0.0f);
        }
        tag_embs.push_back(std::move(emb));
    }

    RkllmRunner llm;
    bool llm_ok = false;
    if (cfg.multimodal.llm_enabled && !cfg.multimodal.llm_model.empty()) {
        RkllmConfig lcfg;
        lcfg.model_path = cfg.multimodal.llm_model;
        lcfg.max_context_len = cfg.multimodal.llm_max_context_len;
        lcfg.max_new_tokens = cfg.multimodal.llm_max_new_tokens;
        lcfg.enabled_cpus_num = static_cast<std::int8_t>(cfg.multimodal.llm_cpus);
        lcfg.enabled_cpus_mask = cfg.multimodal.llm_cpu_mask;
        lcfg.base_domain_id = 0;
        llm_ok = llm.init(lcfg);
        if (!llm_ok) {
            EV_LOG_WARN("multimodal_worker: RKLLM init failed, falling back to template alerts");
        } else {
            EV_LOG_INFO("multimodal_worker: RKLLM ready load_ms=", llm.load_ms());
        }
    } else if (!cfg.multimodal.llm_enabled) {
        EV_LOG_INFO("multimodal_worker: LLM disabled by config (template + CLIP tag mode)");
    }

    std::optional<MqttReporter> mqtt;
    if (cfg.mqtt.enabled && !cfg.mqtt.host.empty()) {
        MqttReporterConfig mcfg;
        mcfg.connection.host = cfg.mqtt.host;
        mcfg.connection.port = cfg.mqtt.port;
        mcfg.connection.client_id = "edgevision-mm-" + std::to_string(::getpid());
        mcfg.topic = cfg.mqtt.topic;
        mqtt.emplace(std::move(mcfg));
    }

    auto search_fn = [&](const std::string& query, std::size_t k) -> std::string {
        const auto toks = tokenizer.encode(query);
        std::vector<float> qemb;
        double enc_ms = 0.0;
        {
            std::lock_guard<std::mutex> lock(text_mutex);
            if (!clip_txt.encode_tokens(toks, qemb, nullptr, &enc_ms)) {
                return "{\"error\":\"clip text encode failed\"}";
            }
        }
        double search_us = 0.0;
        const auto hits = store.search_by_embedding(qemb.data(), k, &search_us);
        std::ostringstream oss;
        oss.imbue(std::locale::classic());
        oss << "{\"query\":" << json_escape_str(query)
            << ",\"clip_text_ms\":" << enc_ms
            << ",\"search_us\":" << search_us
            << ",\"results\":[";
        for (std::size_t i = 0; i < hits.size(); ++i) {
            if (i > 0) oss << ',';
            oss << "{\"score\":" << hits[i].score
                << ",\"event\":" << stored_event_to_json(hits[i].event) << '}';
        }
        oss << "]}";
        return oss.str();
    };

    HttpQueryServer http(cfg.multimodal.http_bind, cfg.multimodal.http_port, store, search_fn);
    if (!http.start()) {
        EV_LOG_ERROR("multimodal_worker: HTTP server failed on ", cfg.multimodal.http_bind,
                     ":", cfg.multimodal.http_port);
        telemetry->mm_rc.store(5, std::memory_order_release);
        telemetry->mm_ready.store(2, std::memory_order_release);
        return 5;
    }

    telemetry->mm_http_port.store(http.port(), std::memory_order_release);
    telemetry->mm_ready.store(1, std::memory_order_release);
    EV_LOG_INFO("multimodal_worker: ready pid=", ::getpid(),
                " http=", cfg.multimodal.http_bind, ":", http.port(),
                " tags=", tags.size(), " llm_ok=", llm_ok);

    const std::uint32_t pid = static_cast<std::uint32_t>(::getpid());
    const std::uint32_t tid = current_tid();
    std::array<std::uint8_t, 224 * 224 * 3> rgb224{};
    RgaProcessor rga;

    while (!telemetry->stop.load(std::memory_order_acquire)) {
        FrameIpcHeader hdr{};
        UnixFd dma_fd;
        if (!recv_frame_fd(ipc_sock.get(), hdr, dma_fd)) {
            break;
        }
        EventIpcPayload payload{};
        if (!recv_all(ipc_sock.get(), &payload, sizeof(payload)) ||
            payload.magic != kEventPayloadMagic) {
            telemetry->mm_events_errors.fetch_add(1, std::memory_order_relaxed);
            break;
        }

        const std::uint64_t t_start_ns = FlightRecorder::monotonic_ns();
        const auto t_start = std::chrono::steady_clock::now();

        bool crop_ok = false;
        bool used_rga = false;
        cv::Mat thumb_bgr;
        const auto t_crop0 = std::chrono::steady_clock::now();

        // Preferred path: RGA3 hardware crop+resize directly from NV12 DMA-BUF fd into 224x224 RGB888,
        // avoiding mmap and uncached CPU reads of the 1080P NV12 buffer.
        if (dma_fd.valid() && hdr.width > 0 && hdr.height > 0 && hdr.hor_stride > 0 && hdr.ver_stride > 0) {
            const float bw = std::max(8.0f, payload.x2 - payload.x1);
            const float bh = std::max(8.0f, payload.y2 - payload.y1);
            const float pad_x = bw * 0.12f;
            const float pad_y = bh * 0.12f;
            const int x0 = std::max(0, static_cast<int>(std::floor(payload.x1 - pad_x)) & ~1);
            const int y0 = std::max(0, static_cast<int>(std::floor(payload.y1 - pad_y)) & ~1);
            const int x1 = std::min(static_cast<int>(hdr.width), (static_cast<int>(std::ceil(payload.x2 + pad_x)) + 1) & ~1);
            const int y1 = std::min(static_cast<int>(hdr.height), (static_cast<int>(std::ceil(payload.y2 + pad_y)) + 1) & ~1);
            FrameBuffer fb{};
            fb.dma_fd = dma_fd.get();
            fb.width = static_cast<int>(hdr.width);
            fb.height = static_cast<int>(hdr.height);
            fb.hor_stride = static_cast<int>(hdr.hor_stride);
            fb.ver_stride = static_cast<int>(hdr.ver_stride);
            fb.size = static_cast<std::size_t>(hdr.size);
            fb.format = PixelFormat::NV12;
            if (rga.crop_resize_nv12_to_rgb(fb, x0, y0, std::max(16, x1 - x0), std::max(16, y1 - y0),
                                            rgb224.data(), 224, 224)) {
                cv::Mat rgb(224, 224, CV_8UC3, rgb224.data());
                cv::cvtColor(rgb, thumb_bgr, cv::COLOR_RGB2BGR);
                crop_ok = true;
                used_rga = true;
            }
        }
        if (!crop_ok) {
            void* mapped = ::mmap(nullptr, static_cast<std::size_t>(hdr.size), PROT_READ, MAP_SHARED,
                                  dma_fd.get(), 0);
            if (mapped != MAP_FAILED) {
                sync_dma_buf(dma_fd.get(), DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
                crop_ok = crop_nv12_roi_to_rgb224(static_cast<const std::uint8_t*>(mapped), hdr,
                                                  payload.x1, payload.y1, payload.x2, payload.y2,
                                                  rgb224, &thumb_bgr);
                sync_dma_buf(dma_fd.get(), DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
                ::munmap(mapped, static_cast<std::size_t>(hdr.size));
            }
        }
        const auto crop_us = static_cast<std::uint64_t>(
            std::chrono::duration_cast<std::chrono::microseconds>(
                std::chrono::steady_clock::now() - t_crop0).count());
        if (crop_ok) {
            telemetry->crop_total_us.fetch_add(crop_us, std::memory_order_relaxed);
            if (used_rga) telemetry->crop_rga_ok.fetch_add(1, std::memory_order_relaxed);
            else telemetry->crop_cpu_fallback.fetch_add(1, std::memory_order_relaxed);
        }
        dma_fd.reset();

        // Release parent DMA-BUF lease immediately after ROI crop (never hold decoder buffers during VLM).
        LeaseReleaseAck ack{};
        ack.magic = kLeaseAckMagic;
        ack.status = crop_ok ? 0u : 1u;
        ack.lease_id = payload.lease_id;
        ack.event_id = payload.event_id;
        send_all(ipc_sock.get(), &ack, sizeof(ack));

        if (!crop_ok) {
            telemetry->mm_events_errors.fetch_add(1, std::memory_order_relaxed);
            continue;
        }

        StoredEvent sev;
        sev.event_id = payload.event_id;
        sev.rule_id = payload.rule_id;
        sev.rule_type = event_rule_type_name(static_cast<EventRuleType>(payload.rule_type));
        sev.track_id = payload.track_id;
        sev.class_id = payload.class_id;
        sev.class_name = class_label(payload.class_id);
        sev.score = payload.score;
        sev.x1 = payload.x1;
        sev.y1 = payload.y1;
        sev.x2 = payload.x2;
        sev.y2 = payload.y2;
        sev.frame_id = payload.frame_id;
        sev.timestamp_us = payload.timestamp_us;
        sev.crossing_count = payload.crossing_count;
        sev.dwell_s = payload.dwell_s;
        sev.thumb_path = store.thumbs_dir() + "/event_" + std::to_string(sev.event_id) + ".jpg";
        if (!thumb_bgr.empty()) {
            cv::imwrite(sev.thumb_path, thumb_bgr, {cv::IMWRITE_JPEG_QUALITY, 85});
        }

        std::vector<float> img_emb;
        double clip_ms = 0.0;
        if (!clip_img.encode(rgb224.data(), img_emb, nullptr, &clip_ms)) {
            telemetry->mm_events_errors.fetch_add(1, std::memory_order_relaxed);
            continue;
        }

        // Zero-shot tag matching (top-2 tags)
        std::size_t best1 = 0, best2 = 0;
        float s1 = -2.0f, s2 = -2.0f;
        for (std::size_t i = 0; i < tag_embs.size(); ++i) {
            const float sc = l2_dot(img_emb, tag_embs[i]);
            if (sc > s1) {
                s2 = s1;
                best2 = best1;
                s1 = sc;
                best1 = i;
            } else if (sc > s2) {
                s2 = sc;
                best2 = i;
            }
        }
        sev.top_tag = tags[best1];
        const std::string second_tag = tags.size() > 1 ? tags[best2] : std::string{};

        double llm_ms = 0.0;
        if (llm_ok && !telemetry->stop.load(std::memory_order_acquire)) {
            const int thresh_us = cfg.multimodal.llm_ewma_thresh_us;
            const int max_pace_ms = cfg.multimodal.llm_max_pace_ms;
            auto pace_hook = [telemetry, thresh_us, max_pace_ms](int, std::uint32_t) -> std::uint32_t {
                if (telemetry->stop.load(std::memory_order_relaxed)) return 0u;
                const std::uint64_t ewma = telemetry->rt_ewma_us.load(std::memory_order_relaxed);
                if (ewma <= static_cast<std::uint64_t>(thresh_us)) return 0u;
                const std::uint64_t excess = ewma - static_cast<std::uint64_t>(thresh_us);
                const std::uint64_t cap = static_cast<std::uint64_t>(max_pace_ms) * 1000ull;
                return static_cast<std::uint32_t>(std::min(cap, excess * std::uint64_t{3}));
            };
            RkllmRunMetrics lm;
            const auto prompt = build_alert_prompt(sev, second_tag);
            if (llm.run_prompt(prompt, lm, true, false, pace_hook)) {
                llm_ms = lm.wall_total_ms;
                sev.description = sanitize_single_line(lm.output_preview);
            }
        }
        if (sev.description.empty()) {
            sev.description = fallback_description(sev);
        }

        const auto t_end = std::chrono::steady_clock::now();
        const std::uint64_t e2e_us = static_cast<std::uint64_t>(
            std::chrono::duration_cast<std::chrono::microseconds>(t_end - t_start).count());
        sev.clip_ms = clip_ms;
        sev.llm_ms = llm_ms;
        sev.e2e_ms = static_cast<double>(e2e_us) / 1000.0;

        if (recorder.is_open()) {
            recorder.record_span(t_start_ns, static_cast<std::uint32_t>(e2e_us),
                                 TraceTrack::Rkllm, pid, tid, "VLM_Infer",
                                 static_cast<std::int64_t>(sev.event_id));
        }

        store.append(sev, img_emb.data());
        if (mqtt) {
            mqtt->publish_raw(stored_event_to_json(sev));
            const auto mst = mqtt->stats();
            telemetry->mm_mqtt_sent.store(mst.sent, std::memory_order_relaxed);
            telemetry->mm_mqtt_drops.store(mst.drops, std::memory_order_relaxed);
        }

        telemetry->mm_events_processed.fetch_add(1, std::memory_order_relaxed);
        telemetry->mm_vlm_total_us.fetch_add(e2e_us, std::memory_order_relaxed);
        telemetry->mm_clip_total_us.fetch_add(static_cast<std::uint64_t>(clip_ms * 1000.0),
                                              std::memory_order_relaxed);
        telemetry->mm_llm_total_us.fetch_add(static_cast<std::uint64_t>(llm_ms * 1000.0),
                                             std::memory_order_relaxed);
        telemetry->mm_last_e2e_us.store(e2e_us, std::memory_order_relaxed);
    }

    http.stop();
    if (mqtt) {
        mqtt->stop();
        const auto mst = mqtt->stats();
        telemetry->mm_mqtt_sent.store(mst.sent, std::memory_order_relaxed);
        telemetry->mm_mqtt_drops.store(mst.drops, std::memory_order_relaxed);
    }
    llm.destroy();
    recorder.close(false);
    telemetry->mm_rc.store(0, std::memory_order_release);
    EV_LOG_INFO("multimodal_worker: clean exit processed=",
                telemetry->mm_events_processed.load(std::memory_order_relaxed),
                " crop_rga_ok=", telemetry->crop_rga_ok.load(std::memory_order_relaxed),
                " crop_cpu_fallback=", telemetry->crop_cpu_fallback.load(std::memory_order_relaxed));
    return 0;
}

}  // namespace ev
