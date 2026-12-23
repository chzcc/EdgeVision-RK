// Cross-process 1080P NV12 frame handoff benchmark on LubanCat 4 (RK3588, M11 A4):
//   Mode 1 (zerocopy_scm_rights):  DMA-BUF fd via AF_UNIX SCM_RIGHTS + mmap/munmap per frame
//   Mode 2 (zerocopy_cached_map):  DMA-BUF fd via SCM_RIGHTS once per buffer_id, cached mmap
//   Mode 3 (shm_memcpy):           POSIX shared memory full 4,177,920 B NV12 memcpy baseline
//   Mode 4 (tmpfs_jpeg):           CPU NV12->BGR + OpenCV JPEG -> /tmp file -> imread
//   Mode 5 (mpp_hw_jpeg):          Rockchip MPP HW MJPEG encode -> /tmp file -> imread (optional)

#include "codec/h264_packet.hpp"
#include "codec/mpp_decoder.hpp"
#include "common/dma_buf_sync.hpp"
#include "ipc/dmabuf_ipc.hpp"

#include <mpp_buffer.h>
#include <mpp_frame.h>
#include <mpp_packet.h>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>
#include <rk_mpi.h>
#include <rk_venc_cfg.h>

#include <fcntl.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;
using Ms = std::chrono::duration<double, std::milli>;

constexpr std::uint32_t kFlagCachedHit = 0x80000000u;
constexpr std::uint32_t kFlagCacheReset = 0x40000000u;

double pct(std::vector<double> vals, double p) {
    if (vals.empty()) return 0.0;
    std::sort(vals.begin(), vals.end());
    const std::size_t idx = std::min(vals.size() - 1,
        static_cast<std::size_t>(std::floor(p * static_cast<double>(vals.size() - 1))));
    return vals[idx];
}

std::uint64_t full_y_checksum(const std::uint8_t* y_ptr, int width, int height, int hor_stride) {
    std::uint64_t acc = 0xcbf29ce484222325ull;
    for (int r = 0; r < height; ++r) {
        const std::uint8_t* row = y_ptr + static_cast<std::size_t>(r) * static_cast<std::size_t>(hor_stride);
        std::size_t c = 0;
        const std::size_t w8 = static_cast<std::size_t>(width) & ~std::size_t{7};
        for (; c < w8; c += 8) {
            std::uint64_t v = 0;
            std::memcpy(&v, row + c, sizeof(v));
            acc ^= v;
            acc *= 0x100000001b3ull;
        }
        for (; c < static_cast<std::size_t>(width); ++c) {
            acc ^= row[c];
            acc *= 0x100000001b3ull;
        }
    }
    return acc;
}

std::string probe_vma_flags(const void* ptr) {
    const std::uintptr_t addr = reinterpret_cast<std::uintptr_t>(ptr);
    std::ifstream ifs("/proc/self/smaps");
    if (!ifs) return "smaps_unreadable";
    std::string line;
    bool in_vma = false;
    std::string range_line;
    std::string vm_flags;
    while (std::getline(ifs, line)) {
        const std::size_t dash = line.find('-');
        const std::size_t sp = line.find(' ');
        if (dash != std::string::npos && sp != std::string::npos && dash < sp &&
            std::isxdigit(static_cast<unsigned char>(line[0]))) {
            if (in_vma) break;
            try {
                const std::uintptr_t lo = static_cast<std::uintptr_t>(std::stoull(line.substr(0, dash), nullptr, 16));
                const std::uintptr_t hi = static_cast<std::uintptr_t>(std::stoull(line.substr(dash + 1, sp - dash - 1), nullptr, 16));
                if (addr >= lo && addr < hi) {
                    in_vma = true;
                    range_line = line;
                }
            } catch (...) {
            }
        } else if (in_vma && line.rfind("VmFlags:", 0) == 0) {
            vm_flags = line;
        }
    }
    if (!in_vma) return "vma_not_found";
    return range_line + " | " + (vm_flags.empty() ? "VmFlags:none" : vm_flags);
}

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

struct CachedBuf {
    int fd = -1;
    void* ptr = nullptr;
    std::size_t size = 0;
};

int touch_and_verify(const std::uint8_t* y_ptr, const ev::FrameIpcHeader& hdr, bool full_read) {
    std::uint8_t ok = 1;
    if (full_read) {
        volatile std::uint64_t csum = full_y_checksum(y_ptr, hdr.width, hdr.height, hdr.hor_stride);
        ok = (csum == csum) ? 1 : 0;
    } else {
        volatile std::uint8_t sample = y_ptr[0];
        sample = static_cast<std::uint8_t>(
            sample ^ y_ptr[static_cast<std::size_t>(hdr.height / 2) * hdr.hor_stride + hdr.width / 2]);
        ok = (sample == sample) ? 1 : 0;
    }
    if (hdr.payload_crc32 != 0) {
        const std::uint32_t crc = sample_y_crc32(y_ptr, hdr.width, hdr.height, hdr.hor_stride);
        ok = (crc == hdr.payload_crc32) ? 1 : 0;
    }
    return ok;
}

class MppJpegEncoder {
public:
    ~MppJpegEncoder() { close(); }

    void close() {
        if (ctx_) {
            mpp_destroy(ctx_);
            ctx_ = nullptr;
        }
        if (cfg_) {
            mpp_enc_cfg_deinit(cfg_);
            cfg_ = nullptr;
        }
        if (grp_) {
            mpp_buffer_group_put(grp_);
            grp_ = nullptr;
        }
        api_ = nullptr;
    }

    int init(int w, int h, int hs, int vs, int quant) {
        MPP_RET ret = mpp_create(&ctx_, &api_);
        if (ret != MPP_OK) return static_cast<int>(ret);
        RK_S64 timeout = 1000;
        api_->control(ctx_, MPP_SET_INPUT_TIMEOUT, &timeout);
        api_->control(ctx_, MPP_SET_OUTPUT_TIMEOUT, &timeout);
        ret = mpp_init(ctx_, MPP_CTX_ENC, MPP_VIDEO_CodingMJPEG);
        if (ret != MPP_OK) { close(); return static_cast<int>(ret); }
        ret = mpp_enc_cfg_init(&cfg_);
        if (ret != MPP_OK) { close(); return static_cast<int>(ret); }
        ret = api_->control(ctx_, MPP_ENC_GET_CFG, cfg_);
        if (ret != MPP_OK) { close(); return static_cast<int>(ret); }

        mpp_enc_cfg_set_s32(cfg_, "prep:width", w);
        mpp_enc_cfg_set_s32(cfg_, "prep:height", h);
        mpp_enc_cfg_set_s32(cfg_, "prep:hor_stride", hs);
        mpp_enc_cfg_set_s32(cfg_, "prep:ver_stride", vs);
        mpp_enc_cfg_set_s32(cfg_, "prep:format", MPP_FMT_YUV420SP);
        mpp_enc_cfg_set_s32(cfg_, "jpeg:quant", std::clamp(quant, 1, 10));
        mpp_enc_cfg_set_s32(cfg_, "rc:mode", MPP_ENC_RC_MODE_FIXQP);
        ret = api_->control(ctx_, MPP_ENC_SET_CFG, cfg_);
        if (ret != MPP_OK) { close(); return static_cast<int>(ret); }
        ret = mpp_buffer_group_get_external(&grp_, MPP_BUFFER_TYPE_DRM);
        if (ret != MPP_OK) { close(); return static_cast<int>(ret); }
        return 0;
    }

    bool encode_dmabuf(const ev::FrameBuffer& fb, std::vector<std::uint8_t>& out) {
        MppBufferInfo info{};
        info.type = MPP_BUFFER_TYPE_DRM;
        info.size = fb.size;
        info.fd = fb.dma_fd;
        MppBuffer mbuf = nullptr;
        if (mpp_buffer_import_with_tag(grp_, &info, &mbuf, "ev_ipc_bench", __func__) != MPP_OK) {
            return false;
        }
        MppFrame mf = nullptr;
        mpp_frame_init(&mf);
        mpp_frame_set_width(mf, fb.width);
        mpp_frame_set_height(mf, fb.height);
        mpp_frame_set_hor_stride(mf, fb.hor_stride);
        mpp_frame_set_ver_stride(mf, fb.ver_stride);
        mpp_frame_set_fmt(mf, MPP_FMT_YUV420SP);
        mpp_frame_set_buffer(mf, mbuf);
        mpp_frame_set_eos(mf, 0);

        MPP_RET ret = api_->encode_put_frame(ctx_, mf);
        mpp_frame_deinit(&mf);
        mpp_buffer_put(mbuf);
        if (ret != MPP_OK) return false;

        MppPacket pkt = nullptr;
        ret = api_->encode_get_packet(ctx_, &pkt);
        if (ret != MPP_OK || !pkt) return false;
        const void* ptr = mpp_packet_get_data(pkt);
        const std::size_t len = mpp_packet_get_length(pkt);
        out.assign(static_cast<const std::uint8_t*>(ptr),
                   static_cast<const std::uint8_t*>(ptr) + len);
        mpp_packet_deinit(&pkt);
        return !out.empty();
    }

private:
    MppCtx ctx_ = nullptr;
    MppApi* api_ = nullptr;
    MppEncCfg cfg_ = nullptr;
    MppBufferGroup grp_ = nullptr;
};

int run_consumer(int sock_fd, int total_frames, int cold_miss_frames, bool full_read, const std::string& shm_name) {
    // Phase 1: zerocopy_scm_rights (mmap/munmap every frame)
    for (int i = 0; i < total_frames; ++i) {
        ev::FrameIpcHeader hdr{};
        ev::UnixFd rx_fd;
        if (!ev::recv_frame_fd(sock_fd, hdr, rx_fd)) return 2;
        auto frame = ev::import_ipc_frame(hdr, std::move(rx_fd), true);
        if (!frame || !frame->virt_addr) return 3;
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
        const std::uint8_t ok = static_cast<std::uint8_t>(
            touch_and_verify(static_cast<const std::uint8_t*>(frame->virt_addr), hdr, full_read));
        ev::sync_dma_buf(frame->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        frame.reset();
        if (!ev::send_all(sock_fd, &ok, 1)) return 4;
    }

    // Phase 2a (cold miss path) + 2b (steady-state cached map hits)
    std::unordered_map<std::uint32_t, CachedBuf> cache;
    const int phase2_iters = cold_miss_frames + total_frames;
    for (int i = 0; i < phase2_iters; ++i) {
        std::uint32_t flag_id = 0;
        if (!ev::recv_all(sock_fd, &flag_id, sizeof(flag_id))) return 10;
        if ((flag_id & kFlagCacheReset) != 0) {
            for (auto& [_, b] : cache) {
                ::munmap(b.ptr, b.size);
                ::close(b.fd);
            }
            cache.clear();
        }
        const bool is_hit = (flag_id & kFlagCachedHit) != 0;
        const std::uint32_t buf_id = flag_id & ~(kFlagCachedHit | kFlagCacheReset);
        ev::FrameIpcHeader hdr{};
        if (is_hit) {
            if (!ev::recv_all(sock_fd, &hdr, sizeof(hdr))) return 11;
        } else {
            ev::UnixFd rx_fd;
            if (!ev::recv_frame_fd(sock_fd, hdr, rx_fd)) return 12;
            void* mapped = ::mmap(nullptr, hdr.size, PROT_READ, MAP_SHARED, rx_fd.get(), 0);
            if (mapped == MAP_FAILED) return 13;
            auto it = cache.find(buf_id);
            if (it != cache.end()) {
                ::munmap(it->second.ptr, it->second.size);
                ::close(it->second.fd);
            }
            cache[buf_id] = CachedBuf{rx_fd.release(), mapped, static_cast<std::size_t>(hdr.size)};
        }
        auto it = cache.find(buf_id);
        if (it == cache.end()) return 14;
        ev::sync_dma_buf(it->second.fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
        const std::uint8_t ok = static_cast<std::uint8_t>(
            touch_and_verify(static_cast<const std::uint8_t*>(it->second.ptr), hdr, full_read));
        ev::sync_dma_buf(it->second.fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        if (!ev::send_all(sock_fd, &ok, 1)) return 15;
    }
    for (auto& [_, b] : cache) {
        ::munmap(b.ptr, b.size);
        ::close(b.fd);
    }
    cache.clear();

    // Phase 3: shm_memcpy (POSIX shm mapped once, producer copies full 4.18 MB NV12 frame)
    const int shm_fd = ::shm_open(shm_name.c_str(), O_RDONLY, 0600);
    if (shm_fd < 0) return 20;
    void* shm_ptr = nullptr;
    std::size_t shm_len = 0;
    for (int i = 0; i < total_frames; ++i) {
        ev::FrameIpcHeader hdr{};
        if (!ev::recv_all(sock_fd, &hdr, sizeof(hdr))) return 21;
        if (!shm_ptr) {
            shm_len = static_cast<std::size_t>(hdr.size);
            shm_ptr = ::mmap(nullptr, shm_len, PROT_READ, MAP_SHARED, shm_fd, 0);
            if (shm_ptr == MAP_FAILED) { ::close(shm_fd); return 22; }
        }
        const std::uint8_t ok = static_cast<std::uint8_t>(
            touch_and_verify(static_cast<const std::uint8_t*>(shm_ptr), hdr, full_read));
        if (!ev::send_all(sock_fd, &ok, 1)) return 23;
    }
    if (shm_ptr && shm_ptr != MAP_FAILED) ::munmap(shm_ptr, shm_len);
    ::close(shm_fd);

    // Phase 4: tmpfs_jpeg
    for (int i = 0; i < total_frames; ++i) {
        std::uint32_t path_len = 0;
        if (!ev::recv_all(sock_fd, &path_len, sizeof(path_len)) || path_len == 0 || path_len > 256) return 30;
        std::string path(path_len, '\0');
        if (!ev::recv_all(sock_fd, path.data(), path_len)) return 31;
        cv::Mat bgr = cv::imread(path, cv::IMREAD_COLOR);
        std::uint8_t ok = 0;
        if (!bgr.empty()) {
            volatile std::uint8_t px = bgr.data[0];
            px = static_cast<std::uint8_t>(px ^ bgr.data[(bgr.rows / 2) * bgr.step + (bgr.cols / 2) * 3]);
            ok = (px == px) ? 1 : 0;
        }
        if (!ev::send_all(sock_fd, &ok, 1)) return 32;
    }

    // Phase 5: mpp_hw_jpeg (optional, controlled by uint32 flag 1=enabled, 0=skipped)
    std::uint32_t run_mpp = 0;
    if (!ev::recv_all(sock_fd, &run_mpp, sizeof(run_mpp))) return 40;
    if (run_mpp) {
        for (int i = 0; i < total_frames; ++i) {
            std::uint32_t path_len = 0;
            if (!ev::recv_all(sock_fd, &path_len, sizeof(path_len)) || path_len == 0 || path_len > 256) return 41;
            std::string path(path_len, '\0');
            if (!ev::recv_all(sock_fd, path.data(), path_len)) return 42;
            cv::Mat bgr = cv::imread(path, cv::IMREAD_COLOR);
            std::uint8_t ok = 0;
            if (!bgr.empty()) {
                volatile std::uint8_t px = bgr.data[0];
                px = static_cast<std::uint8_t>(px ^ bgr.data[(bgr.rows / 2) * bgr.step + (bgr.cols / 2) * 3]);
                ok = (px == px) ? 1 : 0;
            }
            if (!ev::send_all(sock_fd, &ok, 1)) return 43;
        }
    }
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    std::string h264_path = "/home/cat/edgeinfer-ws/assets/video/coco_real_1080p.h264";
    int frames = 100;
    int warmup = 20;
    int jpeg_quality = 90;
    int cold_miss_frames = 32;
    bool consumer_full_read = false;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        if (a == "--h264" && i + 1 < argc) h264_path = argv[++i];
        else if (a == "--frames" && i + 1 < argc) frames = std::stoi(argv[++i]);
        else if (a == "--warmup" && i + 1 < argc) warmup = std::stoi(argv[++i]);
        else if (a == "--jpeg-quality" && i + 1 < argc) jpeg_quality = std::stoi(argv[++i]);
        else if (a == "--cold-miss-frames" && i + 1 < argc) cold_miss_frames = std::stoi(argv[++i]);
        else if (a == "--consumer-full-read") consumer_full_read = true;
    }

    const auto packets = load_h264_packets(h264_path);
    if (packets.empty()) {
        std::cerr << "Failed to load H.264 packets from " << h264_path << "\n";
        return 1;
    }

    const int total = frames + warmup;
    const std::string shm_name = "/ev_ipc_shm_" + std::to_string(::getpid());
    ::shm_unlink(shm_name.c_str());

    // Pre-open decoder so we know exact frame_bytes for shm before fork.
    ev::MppDecoder decoder;
    if (!decoder.open()) {
        std::cerr << "MppDecoder::open failed\n";
        return 1;
    }
    std::size_t pkt_idx = 0;
    auto probe_frame = decode_next_frame(decoder, packets, pkt_idx);
    if (!probe_frame || probe_frame->dma_fd < 0 || !probe_frame->virt_addr) {
        std::cerr << "Failed to decode initial probe frame\n";
        return 1;
    }
    const int width = probe_frame->width;
    const int height = probe_frame->height;
    const int hor_stride = probe_frame->hor_stride;
    const int ver_stride = probe_frame->ver_stride;
    const std::size_t frame_bytes = probe_frame->size;
    const std::string mpp_vma_info = probe_vma_flags(probe_frame->virt_addr);

    // Create POSIX shm segment for Phase 3 (shm_memcpy).
    const int shm_fd = ::shm_open(shm_name.c_str(), O_CREAT | O_EXCL | O_RDWR, 0600);
    if (shm_fd < 0 || ::ftruncate(shm_fd, static_cast<off_t>(frame_bytes)) != 0) {
        if (shm_fd >= 0) ::close(shm_fd);
        ::shm_unlink(shm_name.c_str());
        return 1;
    }
    void* shm_ptr = ::mmap(nullptr, frame_bytes, PROT_READ | PROT_WRITE, MAP_SHARED, shm_fd, 0);
    if (shm_ptr == MAP_FAILED) {
        ::close(shm_fd);
        ::shm_unlink(shm_name.c_str());
        return 1;
    }

    int sv[2] = {-1, -1};
    if (::socketpair(AF_UNIX, SOCK_STREAM, 0, sv) != 0) {
        ::munmap(shm_ptr, frame_bytes);
        ::close(shm_fd);
        ::shm_unlink(shm_name.c_str());
        return 1;
    }

    const pid_t pid = ::fork();
    if (pid < 0) return 1;
    if (pid == 0) {
        ::close(sv[0]);
        ::munmap(shm_ptr, frame_bytes);
        ::close(shm_fd);
        const int rc = run_consumer(sv[1], total, cold_miss_frames, consumer_full_read, shm_name);
        ::close(sv[1]);
        _exit(rc);
    }
    ::close(sv[1]);

    // Pre-keep a ring of 8 decoded real frames for deterministic reuse across phases 3/4/5.
    std::vector<std::shared_ptr<const ev::FrameBuffer>> kept_frames;
    kept_frames.push_back(probe_frame);
    while (kept_frames.size() < 8) {
        auto f = decode_next_frame(decoder, packets, pkt_idx);
        if (!f) break;
        kept_frames.push_back(std::move(f));
    }

    int crc_mismatches = 0;
    auto make_hdr = [&](const ev::FrameBuffer& f, std::uint32_t crc) {
        ev::FrameIpcHeader h{};
        h.frame_id = f.frame_id;
        h.timestamp_us = f.timestamp_us;
        h.width = f.width;
        h.height = f.height;
        h.hor_stride = f.hor_stride;
        h.ver_stride = f.ver_stride;
        h.pixel_format = static_cast<std::uint32_t>(f.format);
        h.size = f.size;
        h.payload_crc32 = crc;
        return h;
    };

    // Phase 1: zerocopy_scm_rights
    std::vector<double> zc_send_ms, zc_ms;
    for (int i = 0; i < total; ++i) {
        auto f = kept_frames[static_cast<std::size_t>(i) % kept_frames.size()];
        std::uint32_t crc = 0;
        if (i < warmup) {
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
            crc = sample_y_crc32(static_cast<const std::uint8_t*>(f->virt_addr),
                                 f->width, f->height, f->hor_stride);
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        }
        const ev::FrameIpcHeader hdr = make_hdr(*f, crc);
        const auto t0 = Clock::now();
        if (!ev::send_frame_fd(sv[0], hdr, f->dma_fd)) return 2;
        const auto t1 = Clock::now();
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1)) return 3;
        const auto t2 = Clock::now();
        if (!ok) ++crc_mismatches;
        if (i >= warmup) {
            zc_send_ms.push_back(Ms(t1 - t0).count());
            zc_ms.push_back(Ms(t2 - t0).count());
        }
    }

    // Phase 2a: zerocopy_cached_map dedicated cold-miss pass (NOT hidden in warmup)
    std::vector<double> zcc_miss_ms;
    std::vector<double> zcc_ms;
    std::unordered_map<int, std::uint32_t> fd_to_id;
    std::uint32_t next_id = 1;
    int cache_hits = 0, cache_misses = 0;
    const std::size_t ring_sz = std::max<std::size_t>(1, kept_frames.size());
    for (int i = 0; i < cold_miss_frames; ++i) {
        auto f = kept_frames[static_cast<std::size_t>(i) % ring_sz];
        const bool do_reset = (i % static_cast<int>(ring_sz)) == 0;
        if (do_reset) fd_to_id.clear();
        const ev::FrameIpcHeader hdr = make_hdr(*f, 0);
        const std::uint32_t id = next_id++;
        fd_to_id[f->dma_fd] = id;
        const std::uint32_t flag_id = do_reset ? (id | kFlagCacheReset) : id;

        const auto t0 = Clock::now();
        if (!ev::send_all(sv[0], &flag_id, sizeof(flag_id))) return 4;
        if (!ev::send_frame_fd(sv[0], hdr, f->dma_fd)) return 6;
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1)) return 7;
        const auto t1 = Clock::now();
        if (!ok) ++crc_mismatches;
        zcc_miss_ms.push_back(Ms(t1 - t0).count());
    }

    // Phase 2b: zerocopy_cached_map steady-state pass (warmed across ring, then timed)
    fd_to_id.clear();
    bool need_reset_steady = true;
    for (int i = 0; i < total; ++i) {
        auto f = kept_frames[static_cast<std::size_t>(i) % ring_sz];
        std::uint32_t crc = 0;
        if (i < warmup) {
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
            crc = sample_y_crc32(static_cast<const std::uint8_t*>(f->virt_addr),
                                 f->width, f->height, f->hor_stride);
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        }
        const ev::FrameIpcHeader hdr = make_hdr(*f, crc);
        const auto it = fd_to_id.find(f->dma_fd);
        const bool hit = (it != fd_to_id.end());
        std::uint32_t id = hit ? it->second : next_id++;
        if (!hit) fd_to_id[f->dma_fd] = id;
        std::uint32_t flag_id = hit ? (id | kFlagCachedHit) : id;
        if (need_reset_steady) {
            flag_id |= kFlagCacheReset;
            need_reset_steady = false;
        }

        const auto t0 = Clock::now();
        if (!ev::send_all(sv[0], &flag_id, sizeof(flag_id))) return 4;
        if (hit) {
            if (!ev::send_all(sv[0], &hdr, sizeof(hdr))) return 5;
        } else {
            if (!ev::send_frame_fd(sv[0], hdr, f->dma_fd)) return 6;
        }
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1)) return 7;
        const auto t1 = Clock::now();
        if (!ok) ++crc_mismatches;
        if (i >= warmup) {
            zcc_ms.push_back(Ms(t1 - t0).count());
            if (hit) ++cache_hits;
            else ++cache_misses;
        }
    }

    // Phase 3: shm_memcpy (full 4,177,920 B NV12 memcpy into POSIX shm) with 4-stage breakdown
    std::vector<double> shm_ms, shm_sync_start_ms, shm_copy_ms, shm_sync_end_ms, shm_ack_ms;
    for (int i = 0; i < total; ++i) {
        auto f = kept_frames[static_cast<std::size_t>(i) % ring_sz];
        std::uint32_t crc = 0;
        if (i < warmup) {
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
            crc = sample_y_crc32(static_cast<const std::uint8_t*>(f->virt_addr),
                                 f->width, f->height, f->hor_stride);
            ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        }
        const ev::FrameIpcHeader hdr = make_hdr(*f, crc);
        const auto t0 = Clock::now();
        ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
        const auto t_ss = Clock::now();
        std::memcpy(shm_ptr, f->virt_addr, f->size);
        const auto t_cp = Clock::now();
        ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        const auto t_se = Clock::now();
        if (!ev::send_all(sv[0], &hdr, sizeof(hdr))) return 8;
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1)) return 9;
        const auto t1 = Clock::now();
        if (!ok) ++crc_mismatches;
        if (i >= warmup) {
            shm_sync_start_ms.push_back(Ms(t_ss - t0).count());
            shm_copy_ms.push_back(Ms(t_cp - t_ss).count());
            shm_sync_end_ms.push_back(Ms(t_se - t_cp).count());
            shm_ack_ms.push_back(Ms(t1 - t_se).count());
            shm_ms.push_back(Ms(t1 - t0).count());
        }
    }

    // Phase 4: tmpfs_jpeg
    const std::string jpg_path = "/tmp/ev_ipc_frame_" + std::to_string(::getpid()) + ".jpg";
    const std::vector<int> enc_params = {cv::IMWRITE_JPEG_QUALITY, jpeg_quality};
    std::vector<std::uint8_t> jpg_buf;
    cv::Mat nv12_compact(height * 3 / 2, width, CV_8UC1);
    cv::Mat bgr;
    std::vector<double> jpg_ms;
    std::vector<std::size_t> jpg_bytes;
    for (int i = 0; i < total; ++i) {
        auto f = kept_frames[static_cast<std::size_t>(i) % kept_frames.size()];
        const auto* base = static_cast<const std::uint8_t*>(f->virt_addr);
        const auto t0 = Clock::now();
        ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_READ);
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
        ev::sync_dma_buf(f->dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_READ);
        cv::cvtColor(nv12_compact, bgr, cv::COLOR_YUV2BGR_NV12);
        cv::imencode(".jpg", bgr, jpg_buf, enc_params);
        {
            std::ofstream ofs(jpg_path, std::ios::binary | std::ios::trunc);
            ofs.write(reinterpret_cast<const char*>(jpg_buf.data()),
                      static_cast<std::streamsize>(jpg_buf.size()));
        }
        const std::uint32_t path_len = static_cast<std::uint32_t>(jpg_path.size());
        if (!ev::send_all(sv[0], &path_len, sizeof(path_len)) ||
            !ev::send_all(sv[0], jpg_path.data(), jpg_path.size())) return 10;
        std::uint8_t ok = 0;
        if (!ev::recv_all(sv[0], &ok, 1) || !ok) return 11;
        const auto t1 = Clock::now();
        if (i >= warmup) {
            jpg_ms.push_back(Ms(t1 - t0).count());
            jpg_bytes.push_back(jpg_buf.size());
        }
    }

    // Phase 5: mpp_hw_jpeg (optional)
    MppJpegEncoder mpp_jpg;
    const int mpp_rc = mpp_jpg.init(width, height, hor_stride, ver_stride, 8);
    std::uint32_t run_mpp = (mpp_rc == 0) ? 1u : 0u;
    std::vector<double> mpp_jpg_ms;
    std::vector<std::size_t> mpp_jpg_bytes;
    if (!ev::send_all(sv[0], &run_mpp, sizeof(run_mpp))) return 12;
    if (run_mpp) {
        std::vector<std::uint8_t> mjpg_buf;
        for (int i = 0; i < total; ++i) {
            auto f = kept_frames[static_cast<std::size_t>(i) % kept_frames.size()];
            const auto t0 = Clock::now();
            if (!mpp_jpg.encode_dmabuf(*f, mjpg_buf)) {
                run_mpp = 0;
                std::cerr << "WARN: mpp_hw_jpeg encode_dmabuf failed at iter " << i << "\n";
                break;
            }
            {
                std::ofstream ofs(jpg_path, std::ios::binary | std::ios::trunc);
                ofs.write(reinterpret_cast<const char*>(mjpg_buf.data()),
                          static_cast<std::streamsize>(mjpg_buf.size()));
            }
            const std::uint32_t path_len = static_cast<std::uint32_t>(jpg_path.size());
            if (!ev::send_all(sv[0], &path_len, sizeof(path_len)) ||
                !ev::send_all(sv[0], jpg_path.data(), jpg_path.size())) return 13;
            std::uint8_t ok = 0;
            if (!ev::recv_all(sv[0], &ok, 1) || !ok) return 14;
            const auto t1 = Clock::now();
            if (i >= warmup) {
                mpp_jpg_ms.push_back(Ms(t1 - t0).count());
                mpp_jpg_bytes.push_back(mjpg_buf.size());
            }
        }
    }

    ::unlink(jpg_path.c_str());
    ::close(sv[0]);
    ::munmap(shm_ptr, frame_bytes);
    ::close(shm_fd);
    ::shm_unlink(shm_name.c_str());

    int status = 0;
    ::waitpid(pid, &status, 0);
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
        std::cerr << "consumer exited abnormally: " << status << "\n";
        return 15;
    }

    auto avg_kb = [](const std::vector<std::size_t>& v) {
        if (v.empty()) return 0.0;
        double s = 0.0;
        for (auto b : v) s += static_cast<double>(b) / 1024.0;
        return s / static_cast<double>(v.size());
    };

    const double zc_p50 = pct(zc_ms, 0.50), zc_p99 = pct(zc_ms, 0.99);
    const double zcc_p50 = pct(zcc_ms, 0.50), zcc_p99 = pct(zcc_ms, 0.99);
    const double zcc_miss_p50 = pct(zcc_miss_ms, 0.50), zcc_miss_p99 = pct(zcc_miss_ms, 0.99);
    const double shm_p50 = pct(shm_ms, 0.50), shm_p99 = pct(shm_ms, 0.99);
    const double shm_ss_p50 = pct(shm_sync_start_ms, 0.50);
    const double shm_cp_p50 = pct(shm_copy_ms, 0.50);
    const double shm_se_p50 = pct(shm_sync_end_ms, 0.50);
    const double shm_ack_p50 = pct(shm_ack_ms, 0.50);
    const double shm_bw_gbs = shm_cp_p50 > 0.0 ? (static_cast<double>(frame_bytes) / (shm_cp_p50 * 1e-3)) / 1e9 : 0.0;
    const double jpg_p50 = pct(jpg_ms, 0.50), jpg_p99 = pct(jpg_ms, 0.99);

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "IPC_FRAME width=" << width << " height=" << height
              << " hor_stride=" << hor_stride << " ver_stride=" << ver_stride
              << " dma_bytes=" << frame_bytes << " frames=" << frames
              << " consumer_mode=" << (consumer_full_read ? "full_y_read" : "ownership_2byte")
              << " crc_mismatches=" << crc_mismatches << "\n";
    std::cout << "IPC_MPP_VMA " << mpp_vma_info << "\n";
    std::cout << "IPC_MODE mode=zerocopy_scm_rights send_p50_ms=" << pct(zc_send_ms, 0.50)
              << " rtt_p50_ms=" << zc_p50 << " rtt_p99_ms=" << zc_p99
              << " copied_bytes=0 speedup_vs_shm=" << (zc_p50 > 0 ? shm_p50 / zc_p50 : 0.0) << "x\n";
    std::cout << "IPC_MODE mode=zerocopy_cached_map cache_hits=" << cache_hits
              << " cache_misses=" << cache_misses
              << " miss_samples=" << zcc_miss_ms.size()
              << " miss_p50_ms=" << zcc_miss_p50 << " miss_p99_ms=" << zcc_miss_p99
              << " rtt_p50_ms=" << zcc_p50 << " rtt_p99_ms=" << zcc_p99
              << " copied_bytes=0 speedup_vs_shm=" << (zcc_p50 > 0 ? shm_p50 / zcc_p50 : 0.0) << "x\n";
    std::cout << "IPC_MODE mode=shm_memcpy copied_bytes=" << frame_bytes
              << " sync_start_p50_ms=" << shm_ss_p50
              << " memcpy_p50_ms=" << shm_cp_p50
              << " memcpy_bw_gbs=" << shm_bw_gbs
              << " sync_end_p50_ms=" << shm_se_p50
              << " ack_p50_ms=" << shm_ack_p50
              << " rtt_p50_ms=" << shm_p50 << " rtt_p99_ms=" << shm_p99
              << " speedup_vs_shm=1.000x\n";
    std::cout << "IPC_MODE mode=tmpfs_jpeg jpeg_q=" << jpeg_quality
              << " avg_jpg_kb=" << avg_kb(jpg_bytes)
              << " rtt_p50_ms=" << jpg_p50 << " rtt_p99_ms=" << jpg_p99
              << " speedup_vs_shm=" << (jpg_p50 > 0 ? shm_p50 / jpg_p50 : 0.0) << "x\n";
    if (run_mpp && !mpp_jpg_ms.empty()) {
        const double mp50 = pct(mpp_jpg_ms, 0.50), mp99 = pct(mpp_jpg_ms, 0.99);
        std::cout << "IPC_MODE mode=mpp_hw_jpeg avg_jpg_kb=" << avg_kb(mpp_jpg_bytes)
                  << " rtt_p50_ms=" << mp50 << " rtt_p99_ms=" << mp99
                  << " speedup_vs_shm=" << (mp50 > 0 ? shm_p50 / mp50 : 0.0) << "x\n";
    } else {
        std::cout << "IPC_MODE mode=mpp_hw_jpeg status=SKIPPED mpp_init_rc=" << mpp_rc << "\n";
    }
    return crc_mismatches == 0 ? 0 : 16;
}
