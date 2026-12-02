#include "capture/v4l2_camera.hpp"

#include "common/logger.hpp"

#include <linux/videodev2.h>
#include <sys/eventfd.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <fcntl.h>
#include <poll.h>
#include <unistd.h>

#include <cerrno>
#include <chrono>
#include <limits>
#include <system_error>
#include <utility>
#include <vector>

namespace ev {
namespace {

int xioctl(int fd, unsigned long request, void* arg) {
    // 系统调用被信号打断时重试，其他错误交给调用者判断。
    int result;
    do {
        result = ::ioctl(fd, request, arg);
    } while (result == -1 && errno == EINTR);
    return result;
}

void log_errno(LogLevel level, const char* operation, int error) noexcept {
    try {
        log(level, __FILE__, __LINE__, operation, ": ", std::error_code(error, std::generic_category()).message());
    } catch (...) {
        // 日志分配失败时，资源清理和帧释放仍要继续，不能向析构函数传播异常。
    }
}

// 每个对象管理一块缓冲区的 CPU 映射和可选的 DMA-BUF 文件描述符。
struct MappedBuffer {
    MappedBuffer() = default;
    MappedBuffer(const MappedBuffer&) = delete;
    MappedBuffer& operator=(const MappedBuffer&) = delete;

    ~MappedBuffer() {
        if (dma_fd >= 0) {
            ::close(dma_fd);
        }
        if (address != MAP_FAILED) {
            ::munmap(address, length);
        }
    }

    void* address = MAP_FAILED;
    std::size_t length = 0;
    int dma_fd = -1;
};

struct BufferRequest {
    explicit BufferRequest(v4l2_buf_type type, unsigned int index = 0) {
        buffer.type = type;
        buffer.memory = V4L2_MEMORY_MMAP;
        buffer.index = index;
        if (type == V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE) {
            // 1N 使用多平面 API。这里的连续 NV12 数据放在同一个内存平面中。
            buffer.length = 1;
            buffer.m.planes = &plane;
        }
    }

    BufferRequest(const BufferRequest&) = delete;
    BufferRequest& operator=(const BufferRequest&) = delete;

    v4l2_buffer buffer{};
    v4l2_plane plane{};
};

bool valid_dimension(std::uint32_t value) {
    return value != 0 && value <= static_cast<std::uint32_t>(std::numeric_limits<int>::max()) && value % 2 == 0;
}

}  // namespace

struct V4l2Camera::BufferPool {
    ~BufferPool() {
        stop_locked();
        // 先让 MappedBuffer 析构，关闭导出的 fd 并解除映射，再关闭设备 fd。
        buffers.clear();
        if (wake_fd >= 0) {
            ::close(wake_fd);
        }
        if (fd >= 0) {
            ::close(fd);
        }
    }

    bool set_format(v4l2_buf_type capture_type, const V4l2CameraConfig& config) {
        v4l2_format format{};
        format.type = capture_type;
        const bool multiplanar = capture_type == V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE;
        if (multiplanar) {
            auto& pix = format.fmt.pix_mp;
            pix.width = config.width;
            pix.height = config.height;
            pix.pixelformat = V4L2_PIX_FMT_NV12;
            pix.field = V4L2_FIELD_NONE;
        } else {
            auto& pix = format.fmt.pix;
            pix.width = config.width;
            pix.height = config.height;
            pix.pixelformat = V4L2_PIX_FMT_NV12;
            pix.field = V4L2_FIELD_NONE;
        }
        if (xioctl(fd, VIDIOC_S_FMT, &format) == -1) {
            log_errno(LogLevel::Warn, "VIDIOC_S_FMT", errno);
            return false;
        }

        // S_FMT 会把实际格式写回 format，后续以回读的宽、高、行步长和缓冲区大小为准。
        const auto& m = format.fmt.pix_mp;
        const auto& s = format.fmt.pix;
        const auto actual_width = multiplanar ? m.width : s.width;
        const auto actual_height = multiplanar ? m.height : s.height;
        const auto actual_stride = multiplanar ? m.plane_fmt[0].bytesperline : s.bytesperline;
        const auto sizeimage = multiplanar ? m.plane_fmt[0].sizeimage : s.sizeimage;
        const auto pixel_format = multiplanar ? m.pixelformat : s.pixelformat;
        const auto nv12_bytes = static_cast<std::uint64_t>(actual_stride) * actual_height * 3 / 2;
        if (pixel_format != V4L2_PIX_FMT_NV12 || (multiplanar && m.num_planes != 1) ||
            !valid_dimension(actual_width) || !valid_dimension(actual_height) ||
            !valid_dimension(actual_stride) || actual_stride < actual_width || sizeimage < nv12_bytes) {
            EV_LOG_WARN("Driver did not negotiate a usable contiguous NV12 layout, capture type=", capture_type);
            return false;
        }

        type = capture_type;
        width = static_cast<int>(actual_width);
        height = static_cast<int>(actual_height);
        stride = static_cast<int>(actual_stride);
        image_size = sizeimage;
        // 连续 NV12 先存 height 行 Y，再存 height / 2 行交错 UV，两部分行步长相同。
        payload_size = static_cast<std::size_t>(nv12_bytes);
        EV_LOG_INFO("Negotiated NV12 ", width, 'x', height, " bytesperline=", stride, " sizeimage=", image_size,
                    " API=", multiplanar ? "mplane" : "single-plane");
        return true;
    }

    bool prepare(const V4l2CameraConfig& config) {
        // 演示程序用 --device 覆盖默认路径。非阻塞模式让 DQBUF 在无帧时能立即返回。
        fd = ::open(config.device.c_str(), O_RDWR | O_NONBLOCK | O_CLOEXEC);
        if (fd == -1) {
            log_errno(LogLevel::Error, config.device.c_str(), errno);
            return false;
        }

        v4l2_capability cap{};
        if (xioctl(fd, VIDIOC_QUERYCAP, &cap) == -1) {
            log_errno(LogLevel::Error, "VIDIOC_QUERYCAP", errno);
            return false;
        }
        const auto caps = (cap.capabilities & V4L2_CAP_DEVICE_CAPS) ? cap.device_caps : cap.capabilities;
        if (!(caps & V4L2_CAP_STREAMING)) {
            EV_LOG_ERROR("Device does not support V4L2 streaming I/O");
            return false;
        }
        const bool format_set =
            ((caps & V4L2_CAP_VIDEO_CAPTURE_MPLANE) && set_format(V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, config)) ||
            ((caps & V4L2_CAP_VIDEO_CAPTURE) && set_format(V4L2_BUF_TYPE_VIDEO_CAPTURE, config));
        if (!format_set) {
            EV_LOG_ERROR("Could not configure contiguous NV12 capture on ", config.device);
            return false;
        }

        if (config.fps > 0) {
            v4l2_streamparm parameters{};
            parameters.type = type;
            auto& interval = parameters.parm.capture.timeperframe;
            interval.numerator = 1;
            interval.denominator = static_cast<unsigned>(config.fps);
            if (xioctl(fd, VIDIOC_S_PARM, &parameters) == -1) {
                EV_LOG_INFO("V4L2 frame interval is fixed by the capture pipeline");
            } else if (interval.numerator && interval.denominator) {
                EV_LOG_INFO("V4L2 frame interval ", interval.numerator, '/', interval.denominator, " s");
            }
        }

        // eventfd 供 stop() 通知采集线程，即使摄像头一直没有新帧也能唤醒 poll()。
        wake_fd = ::eventfd(0, EFD_CLOEXEC | EFD_NONBLOCK);
        if (wake_fd == -1) {
            log_errno(LogLevel::Error, "eventfd", errno);
            return false;
        }

        // REQBUFS 申请由驱动分配的 MMAP 缓冲区，驱动将实际数量写回 request.count。
        v4l2_requestbuffers request{};
        request.type = type;
        request.memory = V4L2_MEMORY_MMAP;
        request.count = config.buffer_count;
        if (xioctl(fd, VIDIOC_REQBUFS, &request) == -1) {
            log_errno(LogLevel::Error, "VIDIOC_REQBUFS", errno);
            return false;
        }
        if (request.count == 0) {
            EV_LOG_ERROR("Driver returned no MMAP buffers");
            return false;
        }
        buffers = std::vector<MappedBuffer>(request.count);
        unsigned int exported_count = 0;
        for (unsigned int i = 0; i < request.count; ++i) {
            if (!map_buffer(i, config.export_dmabuf)) {
                return false;
            }
            if (buffers[i].dma_fd >= 0) {
                ++exported_count;
            }
        }
        // 首次 QBUF 把空缓冲区交给驱动。之后 STREAMON，驱动才开始往里填图。
        for (unsigned int i = 0; i < request.count; ++i) {
            if (!enqueue(i)) {
                return false;
            }
        }
        EV_LOG_INFO("MMAP buffers=", request.count, " DMA-BUF exports=", exported_count);
        return true;
    }

    bool map_buffer(unsigned int index, bool export_dmabuf) {
        // 先通过 QUERYBUF 拿到这块缓冲区的映射长度和偏移。
        BufferRequest request(type, index);
        if (xioctl(fd, VIDIOC_QUERYBUF, &request.buffer) == -1) {
            log_errno(LogLevel::Error, "VIDIOC_QUERYBUF", errno);
            return false;
        }
        const bool multiplanar = type == V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE;
        auto& mapped = buffers[index];
        mapped.length = multiplanar ? request.plane.length : request.buffer.length;
        const auto offset = multiplanar ? request.plane.m.mem_offset : request.buffer.m.offset;
        if (mapped.length < image_size || (multiplanar && request.buffer.length != 1)) {
            EV_LOG_ERROR("Driver returned an invalid NV12 MMAP buffer at index ", index);
            return false;
        }
        // mmap 把驱动分配的内存映射到进程，CPU 可以从该地址读取原缓冲区。
        mapped.address = ::mmap(nullptr, mapped.length, PROT_READ | PROT_WRITE, MAP_SHARED, fd, offset);
        if (mapped.address == MAP_FAILED) {
            log_errno(LogLevel::Error, "mmap", errno);
            return false;
        }

        // EXPBUF 导出同一块内存供支持 DMA-BUF 的模块使用。失败时仍可以通过映射地址读帧。
        if (export_dmabuf) {
            v4l2_exportbuffer export_request{};
            export_request.type = type;
            export_request.index = index;
            export_request.flags = O_CLOEXEC | O_RDWR;
            if (xioctl(fd, VIDIOC_EXPBUF, &export_request) == -1) {
                log_errno(LogLevel::Warn, "VIDIOC_EXPBUF, using MMAP", errno);
            } else {
                mapped.dma_fd = export_request.fd;
            }
        }
        return true;
    }

    bool enqueue(unsigned int index) noexcept {
        BufferRequest request(type, index);
        if (xioctl(fd, VIDIOC_QBUF, &request.buffer) == -1) {
            log_errno(LogLevel::Error, "VIDIOC_QBUF", errno);
            return false;
        }
        return true;
    }

    void return_buffer_locked(unsigned int index) noexcept {
        // 流仍运行时才归还给驱动复用。判断和 QBUF 都和 STREAMOFF 受同一把锁保护。
        if (streaming && !enqueue(index)) {
            stop_locked();
        }
    }

    // 持有缓冲池锁时调用。析构时已没有其他使用者，可以直接调用。
    void stop_locked() noexcept {
        if (!streaming) {
            return;
        }
        streaming = false;
        stopped = true;
        int result;
        do {
            result = ::eventfd_write(wake_fd, 1);
        } while (result == -1 && errno == EINTR);
        if (xioctl(fd, VIDIOC_STREAMOFF, &type) == -1) {
            log_errno(LogLevel::Warn, "VIDIOC_STREAMOFF", errno);
        }
    }

    std::mutex mutex;  // 保护流状态以及运行中的 DQBUF、QBUF 和 STREAMOFF。
    int fd = -1;
    int wake_fd = -1;
    v4l2_buf_type type = V4L2_BUF_TYPE_VIDEO_CAPTURE;
    int width = 0;
    int height = 0;
    int stride = 0;
    std::size_t image_size = 0;
    std::size_t payload_size = 0;
    std::vector<MappedBuffer> buffers;
    bool streaming = false;
    bool stopped = false;
    bool warned_offset = false;
    std::uint64_t next_frame = 0;
};

V4l2Camera::V4l2Camera(V4l2CameraConfig config) : config_(std::move(config)) {}

V4l2Camera::~V4l2Camera() { stop(); }

bool V4l2Camera::open() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (pool_) {
        return true;
    }
    if (config_.width <= 0 || config_.height <= 0 || config_.buffer_count <= 0) {
        EV_LOG_ERROR("Width, height and buffer_count must be positive");
        return false;
    }
    // 先准备完整的缓冲池，成功后再发布。中途失败时由局部 shared_ptr 清理已取得的资源。
    auto pool = std::make_shared<BufferPool>();
    if (!pool->prepare(config_)) {
        return false;
    }
    pool_ = std::move(pool);
    return true;
}

bool V4l2Camera::start() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!pool_) {
        return false;
    }
    std::lock_guard<std::mutex> pool_lock(pool_->mutex);
    if (pool_->streaming) {
        return true;
    }
    if (pool_->stopped) {
        return false;
    }
    if (xioctl(pool_->fd, VIDIOC_STREAMON, &pool_->type) == -1) {
        log_errno(LogLevel::Error, "VIDIOC_STREAMON", errno);
        return false;
    }
    pool_->streaming = true;
    return true;
}

std::shared_ptr<FrameBuffer> V4l2Camera::grab(int timeout_ms) {
    std::shared_ptr<BufferPool> pool;
    {
        // 先取得缓冲池的强引用。即使另一个线程调用 stop()，等待中的 fd 也不会被关闭。
        std::lock_guard<std::mutex> lock(mutex_);
        pool = pool_;
    }
    if (!pool) {
        return {};
    }
    {
        std::lock_guard<std::mutex> lock(pool->mutex);
        if (!pool->streaming) {
            return {};
        }
    }

    // 锁外同时等两种事件，设备有帧可读或 stop() 写入了唤醒通知。
    pollfd fds[] = {{pool->fd, POLLIN, 0}, {pool->wake_fd, POLLIN, 0}};
    const int ready = ::poll(fds, 2, timeout_ms);
    const int poll_error = errno;
    if (ready == 0 || (ready == -1 && poll_error == EINTR) || fds[1].revents != 0) {
        return {};
    }

    // 等待期间流可能已停止，所以在锁内重查，再向驱动取帧。
    std::lock_guard<std::mutex> lock(pool->mutex);
    if (!pool->streaming) {
        return {};
    }
    if (ready == -1 || (fds[0].revents & (POLLERR | POLLHUP | POLLNVAL))) {
        pool->stop_locked();
        if (ready == -1) {
            log_errno(LogLevel::Error, "V4L2 poll", poll_error);
        } else {
            EV_LOG_ERROR("V4L2 poll reported revents=", fds[0].revents);
        }
        return {};
    }
    if (!(fds[0].revents & POLLIN)) {
        return {};
    }

    // DQBUF 取回已填充的缓冲区编号和数据长度。应用持有期间，驱动不会复用该缓冲区。
    BufferRequest request(pool->type);
    if (xioctl(pool->fd, VIDIOC_DQBUF, &request.buffer) == -1) {
        const int error = errno;
        if (error != EAGAIN) {
            pool->stop_locked();
            log_errno(LogLevel::Error, "VIDIOC_DQBUF", error);
        }
        return {};
    }
    const auto index = request.buffer.index;
    if (index >= pool->buffers.size()) {
        pool->stop_locked();
        EV_LOG_ERROR("Driver returned out-of-range buffer index ", index);
        return {};
    }

    const auto& mapped = pool->buffers[index];
    const bool multiplanar = pool->type == V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE;
    const auto bytes_used = multiplanar ? request.plane.bytesused : request.buffer.bytesused;
    const auto offset = multiplanar ? request.plane.data_offset : 0;
    if ((request.buffer.flags & V4L2_BUF_FLAG_ERROR) || bytes_used > mapped.length ||
        offset > bytes_used || bytes_used - offset < pool->payload_size) {
        pool->return_buffer_locked(index);
        EV_LOG_WARN("Discarded damaged or short NV12 frame at index ", index);
        return {};
    }

    // 对外提供 FrameBuffer 指针，实际由共享指针管理整个 HeldFrame。
    // 成员按声明的逆序析构，因此 frame 先执行释放回调，此时 pool 仍存活。
    struct HeldFrame {
        std::shared_ptr<BufferPool> pool;
        FrameBuffer frame;
    };
    try {
        auto held = std::make_shared<HeldFrame>();
        held->pool = pool;
        auto& frame = held->frame;
        frame.frame_id = pool->next_frame++;
        frame.channel_id = config_.channel_id;
        frame.timestamp_us = std::chrono::duration_cast<std::chrono::microseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        frame.width = pool->width;
        frame.height = pool->height;
        frame.hor_stride = pool->stride;
        frame.ver_stride = pool->height;
        frame.dma_fd = offset == 0 ? mapped.dma_fd : -1;
        // 帧记录原缓冲区的地址与有效范围，入队时无需复制像素。
        frame.virt_addr = static_cast<unsigned char*>(mapped.address) + offset;
        frame.size = bytes_used - offset;
        if (offset != 0 && mapped.dma_fd >= 0 && !pool->warned_offset) {
            EV_LOG_WARN("NV12 has a nonzero data offset, exposing only its MMAP address");
            pool->warned_offset = true;
        }
        // 析构时先尝试将弱引用提升为强引用。池仍存活才检查流状态并归还缓冲区。
        frame.release_cb = [weak_pool = std::weak_ptr<BufferPool>(pool), index]() noexcept {
            if (const auto owner = weak_pool.lock()) {
                std::lock_guard<std::mutex> lock(owner->mutex);
                owner->return_buffer_locked(index);
            }
        };
        // 别名构造共享 held 的所有权，但调用者解引用时看到的是其中的 frame。
        return std::shared_ptr<FrameBuffer>(held, &frame);
    } catch (...) {
        // 帧对象构造失败时，这个缓冲区已经出队，必须主动归还给驱动。
        pool->return_buffer_locked(index);
        throw;
    }
}

bool V4l2Camera::is_streaming() const {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!pool_) {
        return false;
    }
    std::lock_guard<std::mutex> pool_lock(pool_->mutex);
    return pool_->streaming;
}

void V4l2Camera::stop() {
    std::lock_guard<std::mutex> lock(mutex_);
    // 相机先交出自己的引用并关流，尚在读取的帧仍各自保有缓冲池引用。
    const auto pool = std::move(pool_);
    if (pool) {
        std::lock_guard<std::mutex> pool_lock(pool->mutex);
        pool->stop_locked();
    }
}

}  // namespace ev
