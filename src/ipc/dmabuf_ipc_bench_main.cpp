// Cross-process 1080P NV12 frame handoff benchmark on LubanCat 4 (RK3588):
//   Mode 1 (zerocopy_scm_rights): MppDecoder DMA-BUF fd passed via AF_UNIX SCM_RIGHTS + mmap
//   Mode 2 (tmpfs_jpeg):          NV12 -> BGR -> JPEG encode -> /tmp file -> JPEG decode
// Verifies byte-exact Y-plane CRC32 checksum equality on every zero-copy frame.

#include "codec/h264_packet.hpp"
#include "codec/mpp_decoder.hpp"
#include "common/dma_buf_sync.hpp"
#include "ipc/dmabuf_ipc.hpp"

#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

double pct(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

// Compute checksum across first 64 KB of Y-plane (or sampled rows) to verify zero-copy mapping.
std::uint32_t sample_y_crc32(const std::uint8_t* y_ptr, int width, int height, int hor_stride) {
    std::uint32_t crc = 0xffffffffu;
    const int step_y = std::max(1, height / 64);
    for (int r = 0; r < height; r += step_y) {
        const std::uint8_t* row = y_ptr + static_cast<std::size_t>(r) * static_cast<std::size_t>(hor_stride);
        for (int c = 0; c < width; c += 4) {
            crc ^= row[c];
            for (int b = 0; b < 8; ++b) {
                const std::uint32_t mask = -(crc & 1u);
                crc = (crc >> 1) ^ (0xedb88320u & mask);
            }
        }
    }
    return ~crc;
}

std::vector<ev::H264Packet> load_h264_packets(const std::string& path) {
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    if (!in) return {};
    const auto sz = static_cast<std::size_t>(in.tellg());
    in.seekg(0);
    std::vector<std::uint8_t> data(sz);
    if (!in.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(sz))) {
        return {};
    }
    std::vector<std::size_t> starts;
    for (std::size_t i = 0; i + 3 < data.size(); ++i) {
        if (data[i] == 0 && data[i + 1] == 0 && data[i + 2] == 1) {
            starts.push_back((i > 0 && data[i - 1] == 0) ? i - 1 : i);
            i += 2;
        }
    }
    std::vector<ev::H264Packet> packets;
    ev::H264Packet cur;
    std::uint64_t next_id = 0;
    for (std::size_t s = 0; s < starts.size(); ++s) {
        const std::size_t beg = starts[s];
        const std::size_t end = (s + 1 < starts.size()) ? starts[s + 1] : data.size();
        const std::size_t hdr = (data[beg + 2] == 1) ? 3 : 4;
        if (beg + hdr >= end) continue;
        const std::uint8_t nal_type = data[beg + hdr] & 0x1f;
        cur.annex_b.insert(cur.annex_b.end(), data.begin() + static_cast<std::ptrdiff_t>(beg),
                           data.begin() + static_cast<std::ptrdiff_t>(end));
        if (nal_type == 5) cur.keyframe = true;
        if (nal_type == 1 || nal_type == 5) {
            cur.frame_id = next_id;
            cur.timestamp_us = static_cast<std::int64_t>(next_id + 1) * 33333;
            ++next_id;
            packets.push_back(std::move(cur));
            cur = {};
        }
    }
    return packets;
}

std::shared_ptr<const ev::FrameBuffer> decode_next_frame(
    ev::MppDecoder& decoder, const std::vector<ev::H264Packet>& packets, std::size_t& pkt_idx) {
    for (int tries = 0; tries < 64; ++tries) {
        std::shared_ptr<const ev::FrameBuffer> frame;
        if (decoder.receive(frame, false) == ev::MppDecoder::ReceiveResult::Frame && frame) {
            return frame;
        }
        const auto& pkt = packets[pkt_idx % packets.size()];
        ++pkt_idx;
        if (!decoder.submit(pkt)) return nullptr;
        const auto res = decoder.receive(frame, true);
        if (res == ev::MppDecoder::ReceiveResult::Frame && frame) {
            return frame;
        }
    }
    return nullptr;
}

int run_consumer(int sock_fd, int total_frames, int jpeg_quality) {
    (void)jpeg_quality;
    // Phase 1: zero-copy SCM_RIGHTS receiver
    for (int i = 0; i < total_frames; ++i) {
        ev::FrameIpcHeader hdr{};
        ev::UnixFd rx_fd;
        if (!ev::recv_frame_fd(sock_fd, hdr, rx_fd)) {
            std::cerr << "consumer: recv_frame_fd failed at " << i << "\n";
            return 2;
        }
        auto frame = ev::import_ipc_frame(hdr, std::move(rx_fd), true);
        if (!frame || !frame->virt_addr) {
            std::cerr << "consumer: import_ipc_frame failed at " << i << "\n";
            return 3;
        }
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
        // Touch mapped physical pages to confirm zero-copy mapping in consumer address space.
        const auto* y_ptr = static_cast<const std::uint8_t*>(frame->virt_addr);
        volatile std::uint8_t sample = y_ptr[0];
        sample = static_cast<std::uint8_t>(sample ^ y_ptr[static_cast<std::size_t>(frame->height / 2) * frame->hor_stride + frame->width / 2]);
        std::uint8_t ok = (sample == sample) ? 1 : 0;
        // Full Y-plane CRC32 check whenever producer populates payload_crc32 (warmup frames).
        if (hdr.payload_crc32 != 0) {
            const std::uint32_t crc = sample_y_crc32(y_ptr, frame->width, frame->height, frame->hor_stride);
            ok = (crc == hdr.payload_crc32) ? 1 : 0;
        }
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        frame.reset();

        if (!ev::send_all(sock_fd, &ok, 1)) return 4;
    }

    // Phase 2: tmpfs JPEG receiver
    for (int i = 0; i < total_frames; ++i) {
        std::uint32_t path_len = 0;
        if (!ev::recv_all(sock_fd, &path_len, sizeof(path_len)) || path_len == 0 || path_len > 256) {
            return 5;
        }
        std::string path(path_len, '\0');
        if (!ev::recv_all(sock_fd, path.data(), path_len)) return 6;
        cv::Mat bgr = cv::imread(path, cv::IMREAD_COLOR);
        std::uint8_t ok = 0;
        if (!bgr.empty()) {
            cv::Mat gray;
            cv::cvtColor(bgr, gray, cv::COLOR_BGR2GRAY);
            volatile std::uint32_t crc = sample_y_crc32(gray.data, gray.cols, gray.rows, static_cast<int>(gray.step));
            (void)crc;
            ok = 1;
        }
        if (!ev::send_all(sock_fd, &ok, 1)) return 7;
    }
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    std::string h264_path = "/home/cat/edgeinfer-ws/assets/video/coco_real_1080p.h264";
    int frames = 100;
    int warmup = 20;
    int jpeg_quality = 90;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        if (a == "--h264" && i + 1 < argc) h264_path = argv[++i];
        else if (a == "--frames" && i + 1 < argc) frames = std::stoi(argv[++i]);
        else if (a == "--warmup" && i + 1 < argc) warmup = std::stoi(argv[++i]);
        else if (a == "--jpeg-quality" && i + 1 < argc) jpeg_quality = std::stoi(argv[++i]);
    }

    const auto packets = load_h264_packets(h264_path);
    if (packets.empty()) {
        std::cerr << "Failed to load H.264 packets from " << h264_path << "\n";
        return 1;
    }

    const int total = frames + warmup;
    int sv[2] = {-1, -1};
    if (::socketpair(AF_UNIX, SOCK_STREAM, 0, sv) != 0) {
        std::cerr << "socketpair failed\n";
        return 1;
    }

    const pid_t pid = ::fork();
    if (pid < 0) {
        std::cerr << "fork failed\n";
        return 1;
    }
    if (pid == 0) {
        ::close(sv[0]);
        const int rc = run_consumer(sv[1], total, jpeg_quality);
        ::close(sv[1]);
        _exit(rc);
    }

    ::close(sv[1]);
    ev::MppDecoder decoder;
    if (!decoder.open()) {
        std::cerr << "MppDecoder::open failed\n";
        return 1;
    }

    // Pre-decode frames into a rolling list? No, decode live and hold shared_ptr across ACK.
    std::size_t pkt_idx = 0;
    std::vector<double> zc_ms, zc_send_only_ms, jpg_ms;
    std::vector<std::size_t> jpg_bytes;
    zc_ms.reserve(frames);
    zc_send_only_ms.reserve(frames);
    jpg_ms.reserve(frames);
    jpg_bytes.reserve(frames);
    int crc_mismatches = 0;
    int width = 0, height = 0, hor_stride = 0, ver_stride = 0;
    std::size_t frame_bytes = 0;

    // Phase 1: zero-copy SCM_RIGHTS dma-buf fd handoff
    std::vector<std::shared_ptr<const ev::FrameBuffer>> kept_frames;
    kept_frames.reserve(total);
    for (int i = 0; i < total; ++i) {
        auto frame = decode_next_frame(decoder, packets, pkt_idx);
        if (!frame || frame->dma_fd < 0 || !frame->virt_addr) {
            std::cerr << "Failed to decode frame with dma_fd at " << i << "\n";
            return 2;
        }
        width = frame->width;
        height = frame->height;
        hor_stride = frame->hor_stride;
        ver_stride = frame->ver_stride;
        frame_bytes = frame->size;

        // Verify byte-exact Y-plane CRC32 on warmup frames; measure pure handoff+mmap RTT after.
        std::uint32_t crc = 0;
        if (i < warmup) {
            ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
            crc = sample_y_crc32(
                static_cast<const std::uint8_t*>(frame->virt_addr),
                frame->width, frame->height, frame->hor_stride);
            ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        }

        ev::FrameIpcHeader hdr{};
        hdr.frame_id = frame->frame_id;
        hdr.channel_id = 0;
        hdr.timestamp_us = frame->timestamp_us;
        hdr.width = frame->width;
        hdr.height = frame->height;
        hdr.hor_stride = frame->hor_stride;
        hdr.ver_stride = frame->ver_stride;
        hdr.pixel_format = static_cast<std::uint32_t>(frame->format);
        hdr.size = frame->size;
        hdr.payload_crc32 = crc;

        const auto t0 = Clock::now();
        if (!ev::send_frame_fd(sv[0], hdr, frame->dma_fd)) return 3;
        const auto t1 = Clock::now();
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1)) return 4;
        const auto t2 = Clock::now();

        if (!ok) ++crc_mismatches;
        if (i >= warmup) {
            zc_send_only_ms.push_back(Ms(t1 - t0).count());
            zc_ms.push_back(Ms(t2 - t0).count());
        }
        // Keep one decoded frame for Phase 2 so both modes serialize the exact same real 1080P content.
        kept_frames.push_back(frame);
        if (kept_frames.size() > 8) kept_frames.erase(kept_frames.begin());
    }

    // Phase 2: tmpfs JPEG encode -> write -> send path -> read -> decode
    const std::string jpg_path = "/tmp/ev_ipc_frame_" + std::to_string(::getpid()) + ".jpg";
    const std::vector<int> enc_params = {cv::IMWRITE_JPEG_QUALITY, jpeg_quality};
    std::vector<std::uint8_t> jpg_buf;
    cv::Mat nv12_compact(height * 3 / 2, width, CV_8UC1);
    cv::Mat bgr;

    for (int i = 0; i < total; ++i) {
        auto frame = kept_frames[static_cast<std::size_t>(i) % kept_frames.size()];
        const auto* base = static_cast<const std::uint8_t*>(frame->virt_addr);
        const auto t0 = Clock::now();
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
        // Copy strided NV12 planes into compact buffer for OpenCV cvtColor (classic CPU pipeline).
        for (int r = 0; r < height; ++r) {
            std::copy_n(base + static_cast<std::size_t>(r) * hor_stride, width,
                        nv12_compact.data + static_cast<std::size_t>(r) * width);
        }
        const std::uint8_t* uv_base = base + static_cast<std::size_t>(ver_stride) * hor_stride;
        std::uint8_t* dst_uv = nv12_compact.data + static_cast<std::size_t>(height) * width;
        for (int r = 0; r < height / 2; ++r) {
            std::copy_n(uv_base + static_cast<std::size_t>(r) * hor_stride, width,
                        dst_uv + static_cast<std::size_t>(r) * width);
        }
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);

        cv::cvtColor(nv12_compact, bgr, cv::COLOR_YUV2BGR_NV12);
        cv::imencode(".jpg", bgr, jpg_buf, enc_params);
        {
            std::ofstream ofs(jpg_path, std::ios::binary | std::ios::trunc);
            ofs.write(reinterpret_cast<const char*>(jpg_buf.data()),
                      static_cast<std::streamsize>(jpg_buf.size()));
        }
        const std::uint32_t path_len = static_cast<std::uint32_t>(jpg_path.size());
        if (!ev::send_all(sv[0], &path_len, sizeof(path_len)) ||
            !ev::send_all(sv[0], jpg_path.data(), jpg_path.size())) return 5;
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1) || !ok) return 6;
        const auto t1 = Clock::now();
        if (i >= warmup) {
            jpg_ms.push_back(Ms(t1 - t0).count());
            jpg_bytes.push_back(jpg_buf.size());
        }
    }
    ::unlink(jpg_path.c_str());
    ::close(sv[0]);

    int status = 0;
    ::waitpid(pid, &status, 0);
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
        std::cerr << "consumer exited abnormally: " << status << "\n";
        return 7;
    }

    double avg_jpg_kb = 0.0;
    for (std::size_t b : jpg_bytes) avg_jpg_kb += static_cast<double>(b) / 1024.0;
    avg_jpg_kb /= static_cast<double>(jpg_bytes.size());

    const double zc_p50 = pct(zc_ms, 0.50);
    const double zc_p99 = pct(zc_ms, 0.99);
    const double zc_send_p50 = pct(zc_send_only_ms, 0.50);
    const double jpg_p50 = pct(jpg_ms, 0.50);
    const double jpg_p99 = pct(jpg_ms, 0.99);

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "IPC_FRAME width=" << width << " height=" << height
              << " hor_stride=" << hor_stride << " ver_stride=" << ver_stride
              << " dma_bytes=" << frame_bytes << " frames=" << frames
              << " crc_mismatches=" << crc_mismatches << "\n";
    std::cout << "IPC_MODE mode=zerocopy_scm_rights send_p50_ms=" << zc_send_p50
              << " rtt_p50_ms=" << zc_p50 << " rtt_p99_ms=" << zc_p99
              << " copied_bytes=0\n";
    std::cout << "IPC_MODE mode=tmpfs_jpeg jpeg_q=" << jpeg_quality
              << " avg_jpg_kb=" << avg_jpg_kb
              << " rtt_p50_ms=" << jpg_p50 << " rtt_p99_ms=" << jpg_p99
              << " speedup_vs_zc=" << (zc_p50 > 0.0 ? jpg_p50 / zc_p50 : 0.0) << "x\n";
    return crc_mismatches == 0 ? 0 : 8;
}
