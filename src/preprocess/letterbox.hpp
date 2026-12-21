#pragma once

#include <algorithm>
#include <cmath>

namespace ev {

struct LetterboxInfo {
    int src_width = 0;
    int src_height = 0;
    int dst_width = 640;
    int dst_height = 640;
    float scale = 1.0f;
    int pad_x = 0;
    int pad_y = 0;
    // Integer resize dimensions preserve the actual X/Y ratios after rounding.
    // Zero means the caller supplied only the nominal scale.
    int resized_width = 0;
    int resized_height = 0;
};

inline LetterboxInfo make_letterbox(int src_w, int src_h, int dst_w, int dst_h) {
    LetterboxInfo info;
    if (src_w <= 0 || src_h <= 0 || dst_w <= 0 || dst_h <= 0) {
        return info;
    }
    const double scale = std::min(static_cast<double>(dst_w) / src_w,
                                  static_cast<double>(dst_h) / src_h);
    info.src_width = src_w;
    info.src_height = src_h;
    info.dst_width = dst_w;
    info.dst_height = dst_h;
    info.scale = static_cast<float>(scale);
    info.resized_width = std::clamp(static_cast<int>(std::lround(src_w * scale)), 1, dst_w);
    info.resized_height = std::clamp(static_cast<int>(std::lround(src_h * scale)), 1, dst_h);
    info.pad_x = (dst_w - info.resized_width) / 2;
    info.pad_y = (dst_h - info.resized_height) / 2;
    return info;
}

inline LetterboxInfo make_rgb_letterbox(int src_w, int src_h, int dst_w, int dst_h) {
    auto info = make_letterbox(src_w, src_h, dst_w, dst_h);
    // RGA permits zero or offsets of at least two pixels. Put a one-pixel
    // leading pad on the trailing edge and use the actual origin for decoding.
    if (info.pad_x == 1) {
        info.pad_x = 0;
    }
    if (info.pad_y == 1) {
        info.pad_y = 0;
    }
    return info;
}

}  // namespace ev
