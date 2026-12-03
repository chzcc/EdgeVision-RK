#include "output/osd_drawer.hpp"

#include <algorithm>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <vector>

int main() {
    constexpr int width = 1920;
    constexpr int height = 1080;
    constexpr int stride = 2048;
    constexpr int rows = 1088;
    constexpr std::size_t y_bytes = stride * rows;
    constexpr std::size_t bytes = y_bytes + y_bytes / 2;
    constexpr std::uint8_t guard = 82;
    std::vector<std::uint8_t> pixels(bytes + 32, guard);
    ev::FrameBuffer frame;
    frame.width = width;
    frame.height = height;
    frame.hor_stride = stride;
    frame.ver_stride = rows;
    frame.virt_addr = pixels.data() + 16;
    frame.size = bytes;
    auto* const base = pixels.data() + 16;
    const ev::OsdDrawer osd;
    const std::vector<ev::Detection> boxes{
        {3, 21, 160, 90, 0.75f, 0},
        {1911.5f, 1071.5f, 4000, 2000, 0.91f, 2},
        {-10, -25, 12, 12, 0.9f, 16},
        {std::numeric_limits<float>::quiet_NaN(), 2, 30, 30, 0.5f, 7},
    };
    if (!osd.draw(frame, boxes) || base[21 * stride + 3] == guard ||
        base[70 * stride + 50] != guard || base[(height - 1) * stride + width - 1] == guard ||
        base[y_bytes + 10 * stride + 2] == guard || base[y_bytes + 10 * stride + 3] == guard ||
        base[y_bytes + (height / 2 - 1) * stride + width - 1] == guard) {
        std::cerr << "OSD did not render a hollow box or used an invalid UV origin\n";
        return EXIT_FAILURE;
    }
    const auto unchanged = [](const std::uint8_t* begin, const std::uint8_t* end) {
        return std::all_of(begin, end, [](auto value) { return value == guard; });
    };
    if (!unchanged(pixels.data(), base) || !unchanged(base + bytes, pixels.data() + pixels.size()) ||
        !unchanged(base + height * stride, base + y_bytes) ||
        !unchanged(base + y_bytes + (height / 2) * stride, base + bytes)) {
        std::cerr << "OSD wrote into aligned padding or outside the buffer\n";
        return EXIT_FAILURE;
    }
    for (int y = 0; y < height; ++y) {
        if (!unchanged(base + y * stride + width, base + (y + 1) * stride) ||
            (y < height / 2 && !unchanged(base + y_bytes + y * stride + width,
                                          base + y_bytes + (y + 1) * stride))) {
            std::cerr << "OSD wrote into horizontal padding\n";
            return EXIT_FAILURE;
        }
    }
    const auto drawn = pixels;
    frame.size = bytes - 1;
    if (osd.draw(frame, boxes) || drawn != pixels) {
        std::cerr << "OSD accepted a truncated NV12 plane or wrote into it\n";
        return EXIT_FAILURE;
    }
    constexpr std::size_t tracked_y = width * rows;
    constexpr std::size_t tracked_bytes = tracked_y + tracked_y / 2;
    std::fill(pixels.begin(), pixels.end(), guard);
    frame.hor_stride = width;
    frame.size = tracked_bytes;
    const std::vector<ev::TrackedObject> tracks{
        {7, 0, 0.75f, 100, 100, 200, 180, 2, 2},
        {12, 2, 0.81f, 1900, 1070, 2500, 2000, 2, 2},
    };
    const auto at = [&](int x, int y) { return base[y * width + x]; };
    if (!osd.draw(frame, tracks, 3) ||
        // '#' crossbar and two vertical strokes, then the top stroke of '7'.
        at(102, 88) != 235 || at(104, 84) != 235 || at(108, 84) != 235 ||
        at(102, 84) != 32 || at(114, 84) != 235 ||
        // 'C', 'H' and '3' in the channel badge.
        at(8, 6) != 235 || at(18, 6) != 235 || at(26, 12) != 235 || at(30, 6) != 235 ||
        base[tracked_y + 2 * width + 4] != 128 || at(1919, 1079) == guard ||
        !unchanged(base + width * height, base + tracked_y) ||
        !unchanged(base + tracked_y + width * (height / 2), base + tracked_bytes) ||
        !unchanged(base + tracked_bytes, pixels.data() + pixels.size())) {
        std::cerr << "Tracked OSD did not draw the ID and channel glyphs or wrote outside visible NV12\n";
        return EXIT_FAILURE;
    }
    if (!osd.draw(frame, {}, 3)) {
        std::cerr << "OSD rejected a channel badge without tracks\n";
        return EXIT_FAILURE;
    }
    std::cout << "Legacy and tracked NV12 OSD glyphs, clipping and stride padding passed\n";
    return EXIT_SUCCESS;
}
