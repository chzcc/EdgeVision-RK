#pragma once

#include "common/frame_buffer.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>

namespace ev {

constexpr std::uint32_t kFrameIpcMagic = 0x45564442u;  // "EVDB"
constexpr std::uint32_t kFrameIpcVersion = 1u;

// Fixed-size POD metadata transmitted alongside a DMA-BUF / memfd file descriptor via SCM_RIGHTS.
struct FrameIpcHeader {
    std::uint32_t magic = kFrameIpcMagic;
    std::uint32_t version = kFrameIpcVersion;
    std::uint64_t frame_id = 0;
    std::int32_t channel_id = 0;
    std::uint32_t pixel_format = 0;  // Cast from PixelFormat
    std::int64_t timestamp_us = 0;
    std::int32_t width = 0;
    std::int32_t height = 0;
    std::int32_t hor_stride = 0;
    std::int32_t ver_stride = 0;
    std::uint64_t size = 0;
    std::uint32_t payload_crc32 = 0;
    float alert_score = 0.0f;
};

static_assert(sizeof(FrameIpcHeader) == 64, "FrameIpcHeader layout must stay compact and 64-byte aligned");

// Move-only RAII wrapper for POSIX file descriptors.
class UnixFd {
public:
    UnixFd() = default;
    explicit UnixFd(int fd) noexcept : fd_(fd) {}
    ~UnixFd() { reset(); }

    UnixFd(const UnixFd&) = delete;
    UnixFd& operator=(const UnixFd&) = delete;

    UnixFd(UnixFd&& other) noexcept : fd_(other.release()) {}
    UnixFd& operator=(UnixFd&& other) noexcept {
        if (this != &other) {
            reset(other.release());
        }
        return *this;
    }

    int get() const noexcept { return fd_; }
    bool valid() const noexcept { return fd_ >= 0; }
    explicit operator bool() const noexcept { return valid(); }

    int release() noexcept {
        const int old = fd_;
        fd_ = -1;
        return old;
    }

    void reset(int new_fd = -1) noexcept;

private:
    int fd_ = -1;
};

// Sends FrameIpcHeader + one file descriptor over a connected AF_UNIX stream/seqpacket socket.
// Does NOT take ownership of dma_fd.
bool send_frame_fd(int sock_fd, const FrameIpcHeader& hdr, int dma_fd);

// Receives FrameIpcHeader + one file descriptor via SCM_RIGHTS (MSG_CMSG_CLOEXEC).
// Returns false on EOF, error, or invalid header/missing fd.
bool recv_frame_fd(int sock_fd, FrameIpcHeader& hdr, UnixFd& out_fd);

// Convenience helpers for exact small control messages (e.g. 1-byte ACK or path string).
bool send_all(int sock_fd, const void* buf, std::size_t len);
bool recv_all(int sock_fd, void* buf, std::size_t len);

// Wraps a received fd into a shared_ptr<FrameBuffer> whose release_cb unmaps and closes the fd.
// If map_cpu is true, maps [0, hdr.size) with PROT_READ | MAP_SHARED.
std::shared_ptr<FrameBuffer> import_ipc_frame(const FrameIpcHeader& hdr, UnixFd fd, bool map_cpu);

// Lightweight FNV-1a / CRC32 checksum helper over a byte slice for integrity verification.
std::uint32_t compute_crc32(const std::uint8_t* data, std::size_t len);

// RAII AF_UNIX SOCK_STREAM server (unlinks socket path on destruction).
class DmaBufIpcServer {
public:
    DmaBufIpcServer() = default;
    ~DmaBufIpcServer();

    DmaBufIpcServer(const DmaBufIpcServer&) = delete;
    DmaBufIpcServer& operator=(const DmaBufIpcServer&) = delete;

    bool listen(const std::string& path, int backlog = 4);
    UnixFd accept_client() const;
    int fd() const noexcept { return listen_fd_.get(); }
    const std::string& path() const noexcept { return path_; }

private:
    UnixFd listen_fd_;
    std::string path_;
};

// RAII helper to connect to a DmaBufIpcServer.
UnixFd connect_dmabuf_ipc(const std::string& path);

}  // namespace ev
