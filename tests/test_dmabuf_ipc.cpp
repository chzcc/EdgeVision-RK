#include "ipc/dmabuf_ipc.hpp"

#include <dirent.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>

#define EV_CHECK(cond)                                                              \
    do {                                                                            \
        if (!(cond)) {                                                              \
            std::cerr << "CHECK FAILED: " #cond " at line " << __LINE__ << "\n";    \
            std::exit(1);                                                           \
        }                                                                           \
    } while (0)

namespace {

int count_open_fds() {
    DIR* dir = ::opendir("/proc/self/fd");
    if (!dir) return -1;
    int count = 0;
    while (::readdir(dir) != nullptr) {
        ++count;
    }
    ::closedir(dir);
    return count;
}

int create_shared_backing_fd(std::size_t bytes) {
    char tmpl[] = "/tmp/ev_dmabuf_ipc_test_XXXXXX";
    const int fd = ::mkstemp(tmpl);
    if (fd < 0) return -1;
    ::unlink(tmpl);
    if (::ftruncate(fd, static_cast<off_t>(bytes)) != 0) {
        ::close(fd);
        return -1;
    }
    return fd;
}

void test_fork_zero_copy_sharing() {
    constexpr std::size_t kBufSize = 4096;
    ev::UnixFd backing(create_shared_backing_fd(kBufSize));
    EV_CHECK(backing.valid());

    auto* prod_map = static_cast<std::uint8_t*>(
        ::mmap(nullptr, kBufSize, PROT_READ | PROT_WRITE, MAP_SHARED, backing.get(), 0));
    EV_CHECK(prod_map != MAP_FAILED);
    std::memset(prod_map, 0x3a, kBufSize);
    prod_map[0] = 0x55;
    prod_map[1024] = 0xaa;
    const std::uint32_t expected_crc = ev::compute_crc32(prod_map, kBufSize);

    int sv[2] = {-1, -1};
    EV_CHECK(::socketpair(AF_UNIX, SOCK_STREAM, 0, sv) == 0);

    const pid_t pid = ::fork();
    EV_CHECK(pid >= 0);
    if (pid == 0) {
        ::close(sv[0]);
        ::munmap(prod_map, kBufSize);
        backing.reset();

        ev::FrameIpcHeader hdr{};
        ev::UnixFd rx_fd;
        if (!ev::recv_frame_fd(sv[1], hdr, rx_fd)) _exit(10);
        if (hdr.frame_id != 42 || hdr.width != 1920 || hdr.height != 1080 ||
            hdr.hor_stride != 1920 || hdr.ver_stride != 1088 ||
            hdr.size != kBufSize || hdr.payload_crc32 != expected_crc) {
            _exit(11);
        }

        auto frame = ev::import_ipc_frame(hdr, std::move(rx_fd), true);
        if (!frame || !frame->virt_addr) _exit(12);
        const auto* ptr = static_cast<const std::uint8_t*>(frame->virt_addr);
        if (ev::compute_crc32(ptr, kBufSize) != expected_crc) _exit(13);

        std::uint8_t ack = 1;
        if (!ev::send_all(sv[1], &ack, 1)) _exit(14);
        std::uint8_t go = 0;
        if (!ev::recv_all(sv[1], &go, 1)) _exit(15);
        if (ptr[77] != 0xef || ptr[2048] != 0x7c) _exit(16);

        frame.reset();
        ::close(sv[1]);
        _exit(0);
    }

    ::close(sv[1]);
    ev::FrameIpcHeader hdr{};
    hdr.frame_id = 42;
    hdr.channel_id = 1;
    hdr.timestamp_us = 1234567;
    hdr.width = 1920;
    hdr.height = 1080;
    hdr.hor_stride = 1920;
    hdr.ver_stride = 1088;
    hdr.pixel_format = static_cast<std::uint32_t>(ev::PixelFormat::NV12);
    hdr.size = kBufSize;
    hdr.payload_crc32 = expected_crc;
    hdr.alert_score = 0.91f;

    EV_CHECK(ev::send_frame_fd(sv[0], hdr, backing.get()));
    std::uint8_t ack = 0;
    EV_CHECK(ev::recv_all(sv[0], &ack, 1) && ack == 1);

    prod_map[77] = 0xef;
    prod_map[2048] = 0x7c;
    const std::uint8_t go = 2;
    EV_CHECK(ev::send_all(sv[0], &go, 1));

    int status = 0;
    EV_CHECK(::waitpid(pid, &status, 0) == pid);
    EV_CHECK(WIFEXITED(status) && WEXITSTATUS(status) == 0);

    ::munmap(prod_map, kBufSize);
    ::close(sv[0]);
}

void test_fd_leak_loop() {
    constexpr int kIters = 1000;
    constexpr std::size_t kBufSize = 4096;
    ev::UnixFd backing(create_shared_backing_fd(kBufSize));
    EV_CHECK(backing.valid());

    int sv[2] = {-1, -1};
    EV_CHECK(::socketpair(AF_UNIX, SOCK_STREAM, 0, sv) == 0);

    const int fds_before = count_open_fds();
    for (int i = 0; i < kIters; ++i) {
        ev::FrameIpcHeader tx{};
        tx.frame_id = static_cast<std::uint64_t>(i);
        tx.width = 640;
        tx.height = 640;
        tx.hor_stride = 640;
        tx.ver_stride = 640;
        tx.size = kBufSize;
        EV_CHECK(ev::send_frame_fd(sv[0], tx, backing.get()));

        ev::FrameIpcHeader rx{};
        ev::UnixFd rx_fd;
        EV_CHECK(ev::recv_frame_fd(sv[1], rx, rx_fd));
        EV_CHECK(rx.frame_id == static_cast<std::uint64_t>(i));
        EV_CHECK(rx_fd.get() != backing.get());
        auto frame = ev::import_ipc_frame(rx, std::move(rx_fd), false);
        EV_CHECK(frame != nullptr);
    }
    const int fds_after = count_open_fds();
    if (fds_before >= 0 && fds_after >= 0) {
        EV_CHECK(fds_before == fds_after);
    }

    ::close(sv[0]);
    ::close(sv[1]);
}

void test_server_client_path() {
    const std::string sock_path =
        "/tmp/ev_dmabuf_ipc_srv_" + std::to_string(::getpid()) + ".sock";
    ev::DmaBufIpcServer server;
    EV_CHECK(server.listen(sock_path));

    ev::UnixFd client = ev::connect_dmabuf_ipc(sock_path);
    EV_CHECK(client.valid());
    ev::UnixFd peer = server.accept_client();
    EV_CHECK(peer.valid());

    ev::UnixFd backing(create_shared_backing_fd(4096));
    EV_CHECK(backing.valid());

    ev::FrameIpcHeader tx{};
    tx.frame_id = 99;
    tx.size = 4096;
    EV_CHECK(ev::send_frame_fd(client.get(), tx, backing.get()));

    ev::FrameIpcHeader rx{};
    ev::UnixFd rx_fd;
    EV_CHECK(ev::recv_frame_fd(peer.get(), rx, rx_fd));
    EV_CHECK(rx.frame_id == 99 && rx_fd.valid());
}

}  // namespace

int main() {
    test_fork_zero_copy_sharing();
    test_fd_leak_loop();
    test_server_client_path();
    std::cout << "test_dmabuf_ipc: PASS (fork zero-copy + 1000-iter 0 FD leak + AF_UNIX server/client)\n";
    return 0;
}
