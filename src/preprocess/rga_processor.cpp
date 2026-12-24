#include "preprocess/rga_processor.hpp"

#include "common/dma_buf_sync.hpp"
#include "common/logger.hpp"

#include <im2d.h>

#include <atomic>
#include <cstring>
#include <limits>

namespace ev {

bool RgaProcessor::copy_nv12(const FrameBuffer& src, const FrameBuffer& dst) {
    if (src.format != PixelFormat::NV12 || dst.format != PixelFormat::NV12 ||
        src.dma_fd < 0 || dst.dma_fd < 0 || src.dma_fd == dst.dma_fd ||
        src.width <= 0 || src.height <= 0 || src.hor_stride < src.width || src.ver_stride < src.height ||
        (src.width | src.height | src.hor_stride | src.ver_stride) % 2 != 0 ||
        src.width != dst.width || src.height != dst.height ||
        src.hor_stride != dst.hor_stride || src.ver_stride != dst.ver_stride) {
        EV_LOG_ERROR("RGA NV12 copy requires separate DMA-BUFs with matching geometry");
        return false;
    }
    const auto stride = static_cast<std::size_t>(src.hor_stride);
    const auto rows = static_cast<std::size_t>(src.ver_stride);
    if (src.size / rows < stride || dst.size / rows < stride) return false;
    const auto y_bytes = stride * rows;
    if (src.size - y_bytes < y_bytes / 2 || dst.size - y_bytes < y_bytes / 2) return false;
    const auto input = wrapbuffer_fd_t(src.dma_fd, src.width, src.height,
                                       src.hor_stride, src.ver_stride, RK_FORMAT_YCbCr_420_SP);
    const auto output = wrapbuffer_fd_t(dst.dma_fd, dst.width, dst.height,
                                        dst.hor_stride, dst.ver_stride, RK_FORMAT_YCbCr_420_SP);
    const im_rect visible{0, 0, src.width, src.height};
    im_opt_t options{};
    options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;
    const auto status = improcess(input, output, {}, visible, visible, {}, -1, nullptr, &options, IM_SYNC);
    if (status != IM_STATUS_SUCCESS) {
        EV_LOG_ERROR("RGA NV12 copy failed: ", imStrError(status));
        return false;
    }
    return true;
}

bool RgaProcessor::letterbox_nv12_to_rgb(const FrameBuffer& src, std::uint8_t* dst_rgb,
                                        int dst_w, int dst_h, LetterboxInfo& info,
                                        std::uint8_t pad_value) {
    FrameBuffer destination;
    destination.width = destination.hor_stride = dst_w;
    destination.height = destination.ver_stride = dst_h;
    destination.format = PixelFormat::RGB888;
    destination.virt_addr = dst_rgb;
    if (dst_w > 0 && dst_h > 0 &&
        std::numeric_limits<std::size_t>::max() / 3 / dst_h >= static_cast<std::size_t>(dst_w)) {
        destination.size = static_cast<std::size_t>(dst_w) * dst_h * 3;
    }
    RgaRgbTarget target(destination);
    return letterbox_nv12_to_rgb(src, target, info, pad_value);
}

bool RgaProcessor::letterbox_nv12_to_rgb(const FrameBuffer& src, RgaRgbTarget& target,
                                        LetterboxInfo& info, std::uint8_t pad_value) {
    return letterbox_to_rgb(src, target, info, PixelFormat::NV12, pad_value);
}

bool RgaProcessor::letterbox_rgb_to_rgb(const FrameBuffer& src, RgaRgbTarget& target,
                                       LetterboxInfo& info, std::uint8_t pad_value) {
    return letterbox_to_rgb(src, target, info, PixelFormat::RGB888, pad_value);
}

bool RgaProcessor::letterbox_to_rgb(const FrameBuffer& src, RgaRgbTarget& target, LetterboxInfo& info,
                                    PixelFormat source_format, std::uint8_t pad_value) {
    info = {};
    const auto& dst = target.frame_;
    const bool nv12 = source_format == PixelFormat::NV12;
    if ((dst.dma_fd < 0 && !dst.virt_addr) || (src.dma_fd < 0 && !src.virt_addr) ||
        dst.format != PixelFormat::RGB888 || src.format != source_format ||
        (src.dma_fd >= 0 && src.dma_fd == dst.dma_fd) ||
        (src.virt_addr && src.virt_addr == dst.virt_addr) ||
        src.width <= 0 || src.height <= 0 || dst.width <= 0 || dst.height <= 0) {
        EV_LOG_ERROR("Invalid RGA letterbox buffer or dimensions");
        return false;
    }

    const int wstride = src.hor_stride;
    const int hstride = src.ver_stride;
    if (wstride < src.width || hstride < src.height || wstride % 16 ||
        dst.hor_stride < dst.width || dst.ver_stride < dst.height || dst.hor_stride % 16 ||
        (nv12 && (src.width % 2 || src.height % 2 || hstride % 2))) {
        EV_LOG_ERROR("Invalid RGA geometry: input visible=", src.width, 'x', src.height,
                     ", storage=", wstride, 'x', hstride, ", RGB888=", dst.width, 'x', dst.height,
                     " stride=", dst.hor_stride, 'x', dst.ver_stride,
                     ". NV12 width, height and storage height must be even; row alignment is 16 pixels.");
        return false;
    }
    if (src.size / (nv12 ? 1 : 3) / hstride < static_cast<std::size_t>(wstride) ||
        dst.size / 3 / dst.ver_stride < static_cast<std::size_t>(dst.hor_stride)) {
        EV_LOG_ERROR("RGA letterbox buffer bounds are invalid");
        return false;
    }
    const auto y_bytes = static_cast<std::size_t>(wstride) * hstride;
    if (nv12 && src.size - y_bytes < y_bytes / 2) {
        EV_LOG_ERROR("NV12 UV plane exceeds buffer size");
        return false;
    }

    const auto lb = nv12 ? make_letterbox(src.width, src.height, dst.width, dst.height)
                         : make_rgb_letterbox(src.width, src.height, dst.width, dst.height);
    const auto input_format = nv12 ? RK_FORMAT_YCbCr_420_SP : RK_FORMAT_RGB_888;
    auto input = src.dma_fd >= 0
        ? wrapbuffer_fd_t(src.dma_fd, src.width, src.height, wstride, hstride, input_format)
        : wrapbuffer_virtualaddr_t(src.virt_addr, src.width, src.height, wstride, hstride, input_format);
    auto output = dst.dma_fd >= 0
        ? wrapbuffer_fd_t(dst.dma_fd, dst.width, dst.height, dst.hor_stride, dst.ver_stride, RK_FORMAT_RGB_888)
        : wrapbuffer_virtualaddr_t(dst.virt_addr, dst.width, dst.height, dst.hor_stride, dst.ver_stride,
                                  RK_FORMAT_RGB_888);
    if (nv12) {
        output.color_space_mode = IM_YUV_TO_RGB_BT601_FULL;
    }
    const im_rect input_rect{0, 0, src.width, src.height};
    const im_rect output_rect{lb.pad_x, lb.pad_y, lb.resized_width, lb.resized_height};
    const IM_STATUS checked = imcheck(input, output, input_rect, output_rect);
    if (checked != IM_STATUS_NOERROR && checked != IM_STATUS_SUCCESS) {
        EV_LOG_ERROR("RGA rejected input rect ", src.width, 'x', src.height, " stride ",
                     wstride, 'x', hstride, " or RGB888 rect ",
                     lb.pad_x, ',', lb.pad_y, ',', lb.resized_width, 'x', lb.resized_height,
                     ": ", imStrError(checked));
        return false;
    }

    const auto& last = target.last_geometry_;
    const bool same_padding = target.padding_valid_ && target.last_pad_ == pad_value &&
        last.pad_x == lb.pad_x && last.pad_y == lb.pad_y &&
        last.resized_width == lb.resized_width && last.resized_height == lb.resized_height;
    target.padding_valid_ = false;
    if (!same_padding && (lb.resized_width != dst.width || lb.resized_height != dst.height)) {
        if (!dst.virt_addr) {
            auto fill_target = output;
            fill_target.color_space_mode = IM_COLOR_SPACE_DEFAULT;
            const auto gray = static_cast<std::uint32_t>(pad_value) * 0x01010100u | 0xffu;
            const IM_STATUS filled = imfill(fill_target, {0, 0, dst.width, dst.height}, gray);
            if (filled != IM_STATUS_SUCCESS) {
                EV_LOG_ERROR("RGA padding fill failed: ", imStrError(filled));
                return false;
            }
        } else {
            if (dst.dma_fd >= 0 && !sync_dma_buf(dst.dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_WRITE)) {
                EV_LOG_ERROR("Could not start DMA-BUF CPU padding initialization");
                return false;
            }
            auto* pixels = static_cast<std::uint8_t*>(dst.virt_addr);
            const auto row_bytes = static_cast<std::size_t>(dst.hor_stride) * 3;
            const auto left = static_cast<std::size_t>(lb.pad_x) * 3;
            const auto right = static_cast<std::size_t>(lb.pad_x + lb.resized_width) * 3;
            const int bottom = lb.pad_y + lb.resized_height;
            std::memset(pixels, pad_value, row_bytes * lb.pad_y);
            if (left != 0 || right != row_bytes) {
                for (int y = lb.pad_y; y < bottom; ++y) {
                    auto* row = pixels + row_bytes * y;
                    std::memset(row, pad_value, left);
                    std::memset(row + right, pad_value, row_bytes - right);
                }
            }
            std::memset(pixels + row_bytes * bottom, pad_value, row_bytes * (dst.ver_stride - bottom));
            if (dst.dma_fd >= 0) {
                // Order writes to the uncached mapping before submitting the RGA job.
                std::atomic_thread_fence(std::memory_order_seq_cst);
                if (!sync_dma_buf(dst.dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_WRITE)) {
                    EV_LOG_ERROR("Could not finish DMA-BUF CPU padding initialization");
                    return false;
                }
            }
        }
        ++target.padding_fills_;
    }
    im_opt_t options{};
    if (!nv12 || dst.dma_fd >= 0) {
        // RKNN can allocate pages above 4 GiB. Use only the RGA3 schedulers
        // for DMA-BUF output to avoid the RGA2 address limit and scaling differences.
        options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;
    }
    const IM_STATUS status = improcess(input, output, {}, input_rect, output_rect, {},
                                       -1, nullptr, &options, IM_SYNC);
    if (status != IM_STATUS_SUCCESS) {
        EV_LOG_ERROR("RGA letterbox failed for ", src.width, 'x', src.height, ": ", imStrError(status));
        return false;
    }
    target.padding_valid_ = true;
    target.last_geometry_ = lb;
    target.last_pad_ = pad_value;
    info = lb;
    return true;
}

bool RgaProcessor::crop_resize_nv12_to_rgb(const FrameBuffer& src, int crop_x, int crop_y, int crop_w, int crop_h,
                                           std::uint8_t* dst_rgb, int dst_w, int dst_h) {
    if (src.format != PixelFormat::NV12 || src.dma_fd < 0 || !dst_rgb ||
        src.width <= 0 || src.height <= 0 || src.hor_stride < src.width || src.ver_stride < src.height ||
        (src.hor_stride % 16) != 0 || (src.ver_stride % 2) != 0 ||
        dst_w <= 0 || dst_h <= 0 || (dst_w % 16) != 0 || (dst_h % 2) != 0) {
        return false;
    }
    int x0 = crop_x & ~1;
    int y0 = crop_y & ~1;
    x0 = (x0 < 0) ? 0 : x0;
    y0 = (y0 < 0) ? 0 : y0;
    if (x0 >= src.width - 16) x0 = (src.width - 16) & ~1;
    if (y0 >= src.height - 16) y0 = (src.height - 16) & ~1;
    int cw = (crop_w + 1) & ~1;
    int ch = (crop_h + 1) & ~1;
    if (cw < 16) cw = 16;
    if (ch < 16) ch = 16;
    if (x0 + cw > src.width) cw = (src.width - x0) & ~1;
    if (y0 + ch > src.height) ch = (src.height - y0) & ~1;
    if (cw < 2 || ch < 2) return false;

    const auto input = wrapbuffer_fd_t(src.dma_fd, src.width, src.height,
                                       src.hor_stride, src.ver_stride, RK_FORMAT_YCbCr_420_SP);
    const auto output = wrapbuffer_virtualaddr_t(dst_rgb, dst_w, dst_h, dst_w, dst_h, RK_FORMAT_RGB_888);
    const im_rect src_rect{x0, y0, cw, ch};
    const im_rect dst_rect{0, 0, dst_w, dst_h};
    const IM_STATUS checked = imcheck(input, output, src_rect, dst_rect);
    if (checked != IM_STATUS_NOERROR && checked != IM_STATUS_SUCCESS) {
        return false;
    }
    im_opt_t options{};
    options.core = IM_SCHEDULER_RGA3_CORE0 | IM_SCHEDULER_RGA3_CORE1;
    const IM_STATUS status = improcess(input, output, {}, src_rect, dst_rect, {},
                                       -1, nullptr, &options, IM_SYNC);
    return status == IM_STATUS_SUCCESS;
}

}  // namespace ev
