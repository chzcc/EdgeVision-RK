#include "output/osd_drawer.hpp"

#include "inference/coco_names.hpp"

#ifdef __linux__
#include "common/dma_buf_sync.hpp"
#endif

#include <algorithm>
#include <array>
#include <atomic>
#include <charconv>
#include <cmath>
#include <cstring>
#include <string_view>

namespace ev {
namespace {

struct Rect { int left, top, right, bottom; };
struct Color { std::uint8_t y, u, v; };

constexpr Color green{170, 60, 45};
constexpr Color dark{32, 128, 128};
constexpr std::uint8_t white = 235;
constexpr int glyph_width = 5;
constexpr int glyph_height = 7;
constexpr char glyphs[] = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ%?-#";

using Glyph = std::array<std::uint8_t, glyph_height>;
constexpr Glyph font[] = {
    {14,17,19,21,25,17,14}, {4,12,4,4,4,4,14}, {14,17,1,2,4,8,31},
    {30,1,1,14,1,1,30}, {2,6,10,18,31,2,2}, {31,16,30,1,1,17,14},
    {6,8,16,30,17,17,14}, {31,1,2,4,8,8,8}, {14,17,17,14,17,17,14},
    {14,17,17,15,1,2,12}, {14,17,17,31,17,17,17}, {30,17,17,30,17,17,30},
    {14,17,16,16,16,17,14}, {30,17,17,17,17,17,30}, {31,16,16,30,16,16,31},
    {31,16,16,30,16,16,16}, {14,17,16,23,17,17,15}, {17,17,17,31,17,17,17},
    {14,4,4,4,4,4,14}, {7,2,2,2,2,18,12}, {17,18,20,24,20,18,17},
    {16,16,16,16,16,16,31}, {17,27,21,21,17,17,17}, {17,25,21,19,17,17,17},
    {14,17,17,17,17,17,14}, {30,17,17,30,16,16,16}, {14,17,17,17,21,18,13},
    {30,17,17,30,20,18,17}, {15,16,16,14,1,1,30}, {31,4,4,4,4,4,4},
    {17,17,17,17,17,17,14}, {17,17,17,17,17,10,4}, {17,17,17,21,21,21,10},
    {17,17,10,4,10,17,17}, {17,17,10,4,4,4,4}, {31,1,2,4,8,16,31},
    {25,26,2,4,8,11,19}, {14,17,1,2,4,0,4}, {0,0,0,31,0,0,0}, {10,10,31,10,31,10,10},
};
static_assert(sizeof(font) / sizeof(*font) == sizeof(glyphs) - 1);

class Canvas {
public:
    Canvas(std::uint8_t* pixels, std::size_t luma_size, int stride, int width, int height)
        : luma_(pixels), chroma_(pixels + luma_size), stride_(stride), width_(width), height_(height) {}

    void fill(Rect rect, Color color) {
        rect = clip(rect);
        for (int y = rect.top; y < rect.bottom; ++y) {
            std::memset(row(luma_, y) + rect.left, color.y, static_cast<std::size_t>(rect.right - rect.left));
        }
        for (int y = rect.top / 2; y < (rect.bottom + 1) / 2; ++y) {
            auto* uv = row(chroma_, y);
            for (int x = rect.left & ~1; x < rect.right; x += 2) {
                uv[x] = color.u;
                uv[x + 1] = color.v;
            }
        }
    }

    void box(Rect area) {
        constexpr int thickness = 4;
        const int top_end = std::min(area.top + thickness, area.bottom);
        const int bottom_start = std::max(top_end, area.bottom - thickness);
        fill({area.left, area.top, area.right, top_end}, green);
        fill({area.left, bottom_start, area.right, area.bottom}, green);
        if (top_end < bottom_start) {
            fill({area.left, top_end, std::min(area.left + thickness, area.right), bottom_start}, green);
            fill({std::max(area.left, area.right - thickness), top_end, area.right, bottom_start}, green);
        }
    }

    void label(int left, int box_top, std::string_view text) {
        constexpr int scale = 2;
        constexpr int step = (glyph_width + 1) * scale;
        constexpr int pad = 2;
        constexpr int label_height = glyph_height * scale + 2 * pad;
        const int label_width = static_cast<int>(text.size()) * step + 2 * pad;
        left = std::min(left, std::max(0, width_ - label_width));
        const int top = box_top >= label_height ? box_top - label_height : box_top + 4;
        fill({left, top, left + label_width, top + label_height}, dark);
        left += pad;
        for (char symbol : text) {
            if (symbol >= 'a' && symbol <= 'z') symbol = static_cast<char>(symbol - 'a' + 'A');
            if (const char* glyph = std::strchr(glyphs, symbol); glyph && symbol != '\0') {
                const auto& shape = font[glyph - glyphs];
                for (int y = 0; y < glyph_height; ++y) {
                    const int start = top + pad + y * scale;
                    for (int x = 0; x < glyph_width; ++x) {
                        if (shape[y] & (1u << (glyph_width - 1 - x))) {
                            const int offset = left + x * scale;
                            const auto pixel = clip({offset, start, offset + scale, start + scale});
                            for (int py = pixel.top; py < pixel.bottom; ++py) {
                                std::memset(row(luma_, py) + pixel.left, white,
                                            static_cast<std::size_t>(pixel.right - pixel.left));
                            }
                        }
                    }
                }
            }
            left += step;
        }
    }

private:
    Rect clip(Rect area) const {
        return {std::clamp(area.left, 0, width_), std::clamp(area.top, 0, height_),
                std::clamp(area.right, 0, width_), std::clamp(area.bottom, 0, height_)};
    }

    std::uint8_t* row(std::uint8_t* plane, int y) const {
        return plane + static_cast<std::size_t>(y) * stride_;
    }

    std::uint8_t* luma_;
    std::uint8_t* chroma_;
    int stride_;
    int width_;
    int height_;
};

char* write_prefix(char* cursor, char*, const Detection&) { return cursor; }

char* write_prefix(char* cursor, char* end, const TrackedObject& track) {
    *cursor++ = '#';
    cursor = std::to_chars(cursor, end, track.track_id).ptr;
    *cursor++ = ' ';
    return cursor;
}

template <class Object>
bool draw_objects(const FrameBuffer& frame, const std::vector<Object>& detections, int channel_id) {
    if (frame.format != PixelFormat::NV12 || !frame.virt_addr || frame.width <= 0 || frame.height <= 0 ||
        frame.hor_stride < frame.width || frame.ver_stride < frame.height ||
        (frame.width | frame.height | frame.hor_stride | frame.ver_stride) % 2 != 0 ||
        frame.size / static_cast<std::size_t>(frame.ver_stride) < static_cast<std::size_t>(frame.hor_stride)) {
        return false;
    }
    const auto luma_size = static_cast<std::size_t>(frame.hor_stride) * frame.ver_stride;
    if (frame.size - luma_size < luma_size / 2) return false;
    if (detections.empty() && channel_id < 0) return true;

#ifdef __linux__
    if (frame.dma_fd >= 0 && !sync_dma_buf(frame.dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_RW)) return false;
#else
    if (frame.dma_fd >= 0) return false;
#endif
    Canvas canvas(static_cast<std::uint8_t*>(frame.virt_addr), luma_size,
                  frame.hor_stride, frame.width, frame.height);
    for (const auto& detection : detections) {
        if (!std::isfinite(detection.x1) || !std::isfinite(detection.y1) ||
            !std::isfinite(detection.x2) || !std::isfinite(detection.y2) || !std::isfinite(detection.score)) {
            continue;
        }
        const auto coordinate = [](double value, int max) {
            return static_cast<int>(std::clamp(value, 0.0, static_cast<double>(max)));
        };
        const Rect box{coordinate(std::floor(detection.x1), frame.width),
                       coordinate(std::floor(detection.y1), frame.height),
                       coordinate(std::ceil(detection.x2), frame.width),
                       coordinate(std::ceil(detection.y2), frame.height)};
        if (box.left >= box.right || box.top >= box.bottom) continue;
        canvas.box(box);
        const auto id = static_cast<std::size_t>(detection.class_id);
        const auto confidence = std::lround(std::clamp(detection.score, 0.0f, 1.0f) * 100.0f);
        const std::string_view name = id < coco_names.size() ? coco_names[id] : "class";
        std::array<char, 56> label{};
        auto* const end = label.data() + label.size();
        auto* cursor = write_prefix(label.data(), end, detection);
        cursor += name.copy(cursor, 27);
        *cursor++ = ' ';
        cursor = std::to_chars(cursor, end - 1, confidence).ptr;
        *cursor++ = '%';
        canvas.label(box.left, box.top, {label.data(), static_cast<std::size_t>(cursor - label.data())});
    }
    if (channel_id >= 0) {
        std::array<char, 16> badge{'C', 'H'};
        const auto digits = std::to_chars(badge.data() + 2, badge.data() + badge.size(), channel_id);
        canvas.label(4, 0, {badge.data(), static_cast<std::size_t>(digits.ptr - badge.data())});
    }
#ifdef __linux__
    if (frame.dma_fd >= 0) {
#if !defined(__SANITIZE_THREAD__)
        // Preserve device ordering in production. TSan does not model DMA
        // and GCC diagnoses atomic_thread_fence in instrumented builds.
        std::atomic_thread_fence(std::memory_order_seq_cst);
#endif
        return sync_dma_buf(frame.dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_RW);
    }
#endif
    return true;
}

}  // namespace

bool OsdDrawer::draw(const FrameBuffer& frame, const std::vector<Detection>& detections) const {
    return draw_objects(frame, detections, -1);
}

bool OsdDrawer::draw(const FrameBuffer& frame, const std::vector<TrackedObject>& tracks, int channel_id) const {
    return draw_objects(frame, tracks, channel_id);
}

}  // namespace ev
