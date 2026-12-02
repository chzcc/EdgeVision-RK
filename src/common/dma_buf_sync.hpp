#pragma once

#include <linux/dma-buf.h>
#include <sys/ioctl.h>

#include <cerrno>
#include <cstdint>

namespace ev {

inline bool sync_dma_buf(int fd, std::uint64_t flags) {
    dma_buf_sync request{flags};
    int status;
    do {
        status = ioctl(fd, DMA_BUF_IOCTL_SYNC, &request);
    } while (status < 0 && (errno == EINTR || errno == EAGAIN));
    return status == 0;
}

}  // namespace ev
