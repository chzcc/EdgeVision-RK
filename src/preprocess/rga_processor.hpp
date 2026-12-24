#pragma once

#include "common/frame_buffer.hpp"
#include "preprocess/letterbox.hpp"

#include <cstdint>

namespace ev {

// Borrowed RGB storage. Keep the descriptor and buffer alive and unchanged while
// this target is in use. Invalidate padding after an external write.
class RgaRgbTarget {
public:
    explicit RgaRgbTarget(const FrameBuffer& frame) : frame_(frame) {}
    RgaRgbTarget(const RgaRgbTarget&) = delete;
    RgaRgbTarget& operator=(const RgaRgbTarget&) = delete;
    void invalidate_padding() { padding_valid_ = false; }
    std::size_t padding_fills() const { return padding_fills_; }

private:
    friend class RgaProcessor;
    const FrameBuffer& frame_;
    LetterboxInfo last_geometry_;
    std::uint8_t last_pad_ = 0;
    bool padding_valid_ = false;
    std::size_t padding_fills_ = 0;
};

class RgaProcessor {
public:
    // Synchronous device-to-device copy into an independently owned NV12 surface.
    bool copy_nv12(const FrameBuffer& src, const FrameBuffer& dst);

    // The caller supplies dst_w * dst_h * 3 bytes of contiguous RGB storage.
    // FrameBuffer's strides must describe the actual, contiguous Y and UV planes.
    bool letterbox_nv12_to_rgb(const FrameBuffer& src, std::uint8_t* dst_rgb,
                               int dst_w, int dst_h, LetterboxInfo& info,
                               std::uint8_t pad_value = 114);
    bool letterbox_nv12_to_rgb(const FrameBuffer& src, RgaRgbTarget& target,
                               LetterboxInfo& info, std::uint8_t pad_value = 114);
    // RGB888 strides are in pixels. RGA3 resizes only the visible rectangle.
    bool letterbox_rgb_to_rgb(const FrameBuffer& src, RgaRgbTarget& target,
                              LetterboxInfo& info, std::uint8_t pad_value = 114);
    // Hardware crop+resize directly from NV12 DMA-BUF to packed RGB888 (e.g. 224x224 for CLIP/thumbnail),
    // avoiding uncached CPU reads of the full 1080P NV12 buffer. dst_w must be a multiple of 16.
    bool crop_resize_nv12_to_rgb(const FrameBuffer& src, int crop_x, int crop_y, int crop_w, int crop_h,
                                 std::uint8_t* dst_rgb, int dst_w, int dst_h);

private:
    bool letterbox_to_rgb(const FrameBuffer& src, RgaRgbTarget& target, LetterboxInfo& info,
                          PixelFormat source_format, std::uint8_t pad_value);
};

}  // namespace ev
