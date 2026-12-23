#include "ipc/dmabuf_ipc.hpp"

#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

#include <cerrno>
#include <cstring>

namespace ev {

void UnixFd::reset(int new_fd) noexcept {
    if (fd_ >= 0) {
        int rc;
        do {
            rc = ::close(fd_);
        } while (rc < 0 && errno == EINTR);
    }
    fd_ = new_fd;
}

bool send_all(int sock_fd, const void* buf, std::size_t len) {
    const auto* ptr = static_cast<const std::uint8_t*>(buf);
    std::size_t sent = 0;
    while (sent < len) {
        const ssize_t n = ::send(sock_fd, ptr + sent, len - sent, MSG_NOSIGNAL);
        if (n < 0) {
            if (errno == EINTR) continue;
            return false;
        }
        if (n == 0) return false;
        sent += static_cast<std::size_t>(n);
    }
    return true;
}

bool recv_all(int sock_fd, void* buf, std::size_t len) {
    auto* ptr = static_cast<std::uint8_t*>(buf);
    std::size_t got = 0;
    while (got < len) {
        const ssize_t n = ::recv(sock_fd, ptr + got, len - got, 0);
        if (n < 0) {
            if (errno == EINTR) continue;
            return false;
        }
        if (n == 0) return false;
        got += static_cast<std::size_t>(n);
    }
    return true;
}

bool send_frame_fd(int sock_fd, const FrameIpcHeader& hdr, int dma_fd) {
    if (sock_fd < 0 || dma_fd < 0) return false;

    alignas(struct cmsghdr) char cmsg_buf[CMSG_SPACE(sizeof(int))];
    std::memset(cmsg_buf, 0, sizeof(cmsg_buf));

    struct iovec iov{};
    iov.iov_base = const_cast<FrameIpcHeader*>(&hdr);
    iov.iov_len = sizeof(hdr);

    struct msghdr msg{};
    msg.msg_iov = &iov;
    msg.msg_iovlen = 1;
    msg.msg_control = cmsg_buf;
    msg.msg_controllen = sizeof(cmsg_buf);

    struct cmsghdr* cmsg = CMSG_FIRSTHDR(&msg);
    cmsg->cmsg_level = SOL_SOCKET;
    cmsg->cmsg_type = SCM_RIGHTS;
    cmsg->cmsg_len = CMSG_LEN(sizeof(int));
    std::memcpy(CMSG_DATA(cmsg), &dma_fd, sizeof(int));

    ssize_t n;
    do {
        n = ::sendmsg(sock_fd, &msg, MSG_NOSIGNAL);
    } while (n < 0 && errno == EINTR);
    return n == static_cast<ssize_t>(sizeof(hdr));
}

bool recv_frame_fd(int sock_fd, FrameIpcHeader& hdr, UnixFd& out_fd) {
    out_fd.reset();
    if (sock_fd < 0) return false;

    alignas(struct cmsghdr) char cmsg_buf[CMSG_SPACE(sizeof(int))];
    std::memset(cmsg_buf, 0, sizeof(cmsg_buf));

    struct iovec iov{};
    iov.iov_base = &hdr;
    iov.iov_len = sizeof(hdr);

    struct msghdr msg{};
    msg.msg_iov = &iov;
    msg.msg_iovlen = 1;
    msg.msg_control = cmsg_buf;
    msg.msg_controllen = sizeof(cmsg_buf);

    int recv_flags = 0;
#ifdef MSG_CMSG_CLOEXEC
    recv_flags |= MSG_CMSG_CLOEXEC;
#endif
    ssize_t n;
    do {
        n = ::recvmsg(sock_fd, &msg, recv_flags);
    } while (n < 0 && errno == EINTR);

    int received_fd = -1;
    bool got_fd = false;
    for (struct cmsghdr* cmsg = CMSG_FIRSTHDR(&msg); cmsg != nullptr;
         cmsg = CMSG_NXTHDR(&msg, cmsg)) {
        if (cmsg->cmsg_level == SOL_SOCKET && cmsg->cmsg_type == SCM_RIGHTS &&
            cmsg->cmsg_len >= CMSG_LEN(sizeof(int))) {
            const std::size_t count =
                (cmsg->cmsg_len - CMSG_LEN(0)) / sizeof(int);
            for (std::size_t i = 0; i < count; ++i) {
                int candidate = -1;
                std::memcpy(&candidate, CMSG_DATA(cmsg) + i * sizeof(int), sizeof(int));
                if (!got_fd) {
                    received_fd = candidate;
                    got_fd = (received_fd >= 0);
                } else if (candidate >= 0) {
                    // Close any unexpected extra fd so we never leak descriptors.
                    ::close(candidate);
                }
            }
        }
    }

    if (n <= 0 || !got_fd || (msg.msg_flags & MSG_CTRUNC)) {
        if (received_fd >= 0) ::close(received_fd);
        return false;
    }

    // Complete partial payload reads on SOCK_STREAM if kernel split the 64-byte header.
    const std::size_t got = static_cast<std::size_t>(n);
    if (got < sizeof(hdr)) {
        auto* dst = reinterpret_cast<std::uint8_t*>(&hdr) + got;
        if (!recv_all(sock_fd, dst, sizeof(hdr) - got)) {
            ::close(received_fd);
            return false;
        }
    }

    if (hdr.magic != kFrameIpcMagic || hdr.version != kFrameIpcVersion) {
        ::close(received_fd);
        return false;
    }

    out_fd.reset(received_fd);
    return true;
}

std::shared_ptr<FrameBuffer> import_ipc_frame(const FrameIpcHeader& hdr, UnixFd fd, bool map_cpu) {
    if (!fd.valid() || hdr.size == 0) return nullptr;

    void* mapped = nullptr;
    const std::size_t map_len = static_cast<std::size_t>(hdr.size);
    if (map_cpu) {
        mapped = ::mmap(nullptr, map_len, PROT_READ, MAP_SHARED, fd.get(), 0);
        if (mapped == MAP_FAILED) {
            return nullptr;
        }
    }

    auto frame = std::make_shared<FrameBuffer>();
    frame->frame_id = hdr.frame_id;
    frame->channel_id = hdr.channel_id;
    frame->timestamp_us = hdr.timestamp_us;
    frame->width = hdr.width;
    frame->height = hdr.height;
    frame->hor_stride = hdr.hor_stride;
    frame->ver_stride = hdr.ver_stride;
    frame->format = static_cast<PixelFormat>(hdr.pixel_format);
    frame->dma_fd = fd.release();
    frame->virt_addr = mapped;
    frame->size = map_len;

    const int owned_fd = frame->dma_fd;
    frame->release_cb = [mapped, map_len, owned_fd]() noexcept {
        if (mapped != nullptr) {
            ::munmap(mapped, map_len);
        }
        if (owned_fd >= 0) {
            int rc;
            do {
                rc = ::close(owned_fd);
            } while (rc < 0 && errno == EINTR);
        }
    };
    return frame;
}

std::uint32_t compute_crc32(const std::uint8_t* data, std::size_t len) {
    std::uint32_t crc = 0xffffffffu;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= data[i];
        for (int b = 0; b < 8; ++b) {
            const std::uint32_t mask = -(crc & 1u);
            crc = (crc >> 1) ^ (0xedb88320u & mask);
        }
    }
    return ~crc;
}

DmaBufIpcServer::~DmaBufIpcServer() {
    listen_fd_.reset();
    if (!path_.empty()) {
        ::unlink(path_.c_str());
    }
}

bool DmaBufIpcServer::listen(const std::string& path, int backlog) {
    if (path.empty() || path.size() >= sizeof(sockaddr_un::sun_path)) return false;

    UnixFd fd(::socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0));
    if (!fd) return false;

    ::unlink(path.c_str());
    struct sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    std::memcpy(addr.sun_path, path.c_str(), path.size() + 1);

    if (::bind(fd.get(), reinterpret_cast<const struct sockaddr*>(&addr), sizeof(addr)) != 0) {
        return false;
    }
    if (::listen(fd.get(), backlog) != 0) {
        ::unlink(path.c_str());
        return false;
    }

    path_ = path;
    listen_fd_ = std::move(fd);
    return true;
}

UnixFd DmaBufIpcServer::accept_client() const {
    if (!listen_fd_) return {};
    int cfd;
    do {
#ifdef __linux__
        cfd = ::accept4(listen_fd_.get(), nullptr, nullptr, SOCK_CLOEXEC);
#else
        cfd = ::accept(listen_fd_.get(), nullptr, nullptr);
#endif
    } while (cfd < 0 && errno == EINTR);
    return UnixFd(cfd);
}

UnixFd connect_dmabuf_ipc(const std::string& path) {
    if (path.empty() || path.size() >= sizeof(sockaddr_un::sun_path)) return {};
    int sock_type = SOCK_STREAM;
#ifdef __linux__
    sock_type |= SOCK_CLOEXEC;
#endif
    UnixFd fd(::socket(AF_UNIX, sock_type, 0));
    if (!fd) return {};

    struct sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    std::memcpy(addr.sun_path, path.c_str(), path.size() + 1);

    int rc;
    do {
        rc = ::connect(fd.get(), reinterpret_cast<const struct sockaddr*>(&addr), sizeof(addr));
    } while (rc < 0 && errno == EINTR);
    if (rc != 0) return {};
    return fd;
}

}  // namespace ev
