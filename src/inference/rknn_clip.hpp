#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace ev {

constexpr int kClipSeqLen = 20;

class RknnClipImage {
public:
    explicit RknnClipImage(std::string model_path, int core_mask = 0);
    ~RknnClipImage();
    RknnClipImage(const RknnClipImage&) = delete;
    RknnClipImage& operator=(const RknnClipImage&) = delete;

    bool init();
    // rgb_224x224: contiguous 224*224*3 uint8 RGB buffer.
    bool encode(const std::uint8_t* rgb_224x224, std::vector<float>& embedding,
                double* run_ms = nullptr, double* total_ms = nullptr);
    std::size_t embedding_dim() const;

private:
    struct Impl;
    std::string model_path_;
    int core_mask_;
    std::unique_ptr<Impl> impl_;
};

class RknnClipText {
public:
    explicit RknnClipText(std::string model_path, int core_mask = 0);
    ~RknnClipText();
    RknnClipText(const RknnClipText&) = delete;
    RknnClipText& operator=(const RknnClipText&) = delete;

    bool init();
    bool encode_tokens(const std::array<std::int32_t, kClipSeqLen>& tokens,
                       std::vector<float>& embedding,
                       double* run_ms = nullptr, double* total_ms = nullptr);
    std::size_t embedding_dim() const;

private:
    struct Impl;
    std::string model_path_;
    int core_mask_;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
