#pragma once

#include <cstddef>
#include <cstdint>
#include <functional>

namespace ev {

// 记录像素在内存中的排列方式，供读取方解释图像数据。
enum class PixelFormat { NV12, RGB888, BGR888 };

// 采集端填写帧信息和缓冲区位置，使用者按这些信息读取像素。
struct FrameBuffer {
    std::uint64_t frame_id = 0;     // 帧编号。
    int channel_id = 0;             // 输入来源，0 是本地相机，1..N 是 RTSP 输入。
    std::int64_t timestamp_us = 0;  // steady_clock 时间戳，单位为微秒。

    int width = 0;       // 可见像素宽度。
    int height = 0;      // 可见像素高度。
    int hor_stride = 0;  // 行步长。以 NV12 的 Y 数据为例，它是相邻两行起点的字节间距。
    int ver_stride = 0;  // 对齐后的存储行数，可能大于可见高度。
    PixelFormat format = PixelFormat::NV12;

    int dma_fd = -1;            // DMA-BUF 描述符，供支持导入的设备引用缓冲区，-1 表示未设置。
    void* virt_addr = nullptr;  // CPU 访问像素用的映射地址，未映射时为空。
    std::size_t size = 0;       // 缓冲区的字节数。

    // 采集端设置的归还动作，例如用 V4L2 的 QBUF 归还缓冲区。
    // 调用时无需传参，回调应自行处理错误并保证不抛异常。
    std::function<void()> release_cb;

    FrameBuffer() = default;  // 采用上述成员初始值。

    // 拷贝会复制归还动作，两个对象各自析构时可能归还同一个缓冲区。
    FrameBuffer(const FrameBuffer&) = delete;
    FrameBuffer& operator=(const FrameBuffer&) = delete;

    // 帧对象析构时，调用已设置的归还动作。
    ~FrameBuffer() {
        if (release_cb) {
            release_cb();
        }
    }
};

}  // namespace ev
