#pragma once

#include "common/frame_buffer.hpp"

#include <memory>
#include <mutex>
#include <string>

namespace ev {

struct V4l2CameraConfig {
    std::string device = "/dev/video0";
    // 这是请求的分辨率，帧里记录驱动协商后的实际值。
    int width = 1920;
    int height = 1080;
    int buffer_count = 4;
    int channel_id = 0;
    bool export_dmabuf = true;
    int fps = 0;  // Zero leaves the driver's frame interval as-is.
};

class V4l2Camera {
public:
    explicit V4l2Camera(V4l2CameraConfig config = {});
    ~V4l2Camera();

    V4l2Camera(const V4l2Camera&) = delete;
    V4l2Camera& operator=(const V4l2Camera&) = delete;

    bool open();   // 协商格式，映射缓冲区，并将空缓冲区交给驱动。
    bool start();  // 通知驱动开始填充已入队的缓冲区。

    // 等待并取得一帧。超时、等待被打断、坏帧被丢弃或流停止时都可能返回空指针。
    std::shared_ptr<FrameBuffer> grab(int timeout_ms = 1000);
    bool is_streaming() const;

    // 唤醒 grab() 并停止采集。尚在使用的帧继续保有映射和文件描述符。
    // 重新打开同一设备前，应先释放上一轮留下的帧。
    void stop();

private:
    struct BufferPool;

    const V4l2CameraConfig config_;
    mutable std::mutex mutex_;
    std::shared_ptr<BufferPool> pool_;
};

}  // namespace ev
