#include "codec/h264_packet.hpp"

#include <array>
#include <cstdlib>
#include <iostream>

int main() {
    const std::array<std::uint8_t, 19> headers_and_idr{
        0, 0, 0, 1, 0x67, 0xff, 0, 0, 1, 0x68, 0xff, 0, 0, 0, 1, 0x65, 0, 0, 1,
    };
    const auto key = ev::h264_nal_types(headers_and_idr.data(), headers_and_idr.size());
    if (!key.idr || !key.sps || !key.pps) {
        std::cerr << "Annex-B parser missed an IDR, SPS or PPS\n";
        return EXIT_FAILURE;
    }
    const std::array<std::uint8_t, 9> predicted{0, 0, 1, 0x61, 0, 0, 3, 1, 0x65};
    const auto delta = ev::h264_nal_types(predicted.data(), predicted.size());
    const auto empty = ev::h264_nal_types(nullptr, 0);
    if (delta.idr || delta.sps || delta.pps || empty.idr || empty.sps || empty.pps) {
        std::cerr << "Annex-B parser misidentified a predicted or empty access unit\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
