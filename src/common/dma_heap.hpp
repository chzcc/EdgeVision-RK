#pragma once

#include <fcntl.h>
#include <linux/dma-heap.h>
#include <sys/ioctl.h>
#include <unistd.h>

#include <cstddef>

namespace ev {

// The caller owns the returned DMA-BUF fd.
inline int allocate_dma_heap(const char* path, std::size_t bytes) {
    const int heap = open(path, O_RDONLY | O_CLOEXEC);
    if (heap < 0) {
        return -1;
    }
    dma_heap_allocation_data allocation{};
    allocation.len = bytes;
    allocation.fd_flags = O_RDWR | O_CLOEXEC;
    const int status = ioctl(heap, DMA_HEAP_IOCTL_ALLOC, &allocation);
    close(heap);
    return status == 0 ? static_cast<int>(allocation.fd) : -1;
}

}  // namespace ev
