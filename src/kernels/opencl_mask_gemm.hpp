#pragma once

#include "kernels/mask_gemm.hpp"

#include <cstddef>
#include <cstdint>
#include <list>
#include <string>
#include <unordered_map>
#include <utility>

namespace ev {

// Unique kernel object identity obtained via fstat(fd).
// Unlike raw fd integers, (dev, ino) cannot collide after close()+open()/alloc() reuse.
struct DmabufFileId {
    std::uint64_t dev = 0;
    std::uint64_t ino = 0;
    bool operator==(const DmabufFileId& o) const noexcept {
        return dev == o.dev && ino == o.ino;
    }
};

bool fstat_dmabuf_id(int fd, DmabufFileId& out) noexcept;

struct DmabufCacheKey {
    DmabufFileId file_id;
    std::size_t bytes = 0;
    std::uint64_t flags = 0;
    bool operator==(const DmabufCacheKey& o) const noexcept {
        return file_id == o.file_id && bytes == o.bytes && flags == o.flags;
    }
};

struct DmabufCacheKeyHash {
    std::size_t operator()(const DmabufCacheKey& k) const noexcept {
        std::size_t h = std::hash<std::uint64_t>{}(k.file_id.dev);
        h ^= std::hash<std::uint64_t>{}(k.file_id.ino) + 0x9e3779b9u + (h << 6) + (h >> 2);
        h ^= std::hash<std::size_t>{}(k.bytes) + 0x9e3779b9u + (h << 6) + (h >> 2);
        h ^= std::hash<std::uint64_t>{}(k.flags) + 0x9e3779b9u + (h << 6) + (h >> 2);
        return h;
    }
};

struct DmabufCacheStats {
    std::uint64_t hits = 0;
    std::uint64_t misses = 0;
    std::uint64_t evictions = 0;
    std::size_t entries = 0;
    std::size_t capacity = 64;
};

// Bounded O(1) LRU cache keyed by (st_dev, st_ino, bytes, flags).
template <typename Value>
class LruDmabufCache {
public:
    explicit LruDmabufCache(std::size_t capacity = 64)
        : capacity_(capacity > 0 ? capacity : 1) {}

    Value* find(const DmabufCacheKey& key) {
        auto it = map_.find(key);
        if (it == map_.end()) {
            ++misses_;
            return nullptr;
        }
        order_.splice(order_.begin(), order_, it->second);
        ++hits_;
        return &it->second->second;
    }

    Value& put(const DmabufCacheKey& key, Value val) {
        auto it = map_.find(key);
        if (it != map_.end()) {
            it->second->second = std::move(val);
            order_.splice(order_.begin(), order_, it->second);
            return it->second->second;
        }
        while (order_.size() >= capacity_) {
            const auto& back = order_.back();
            map_.erase(back.first);
            order_.pop_back();
            ++evictions_;
        }
        order_.emplace_front(key, std::move(val));
        map_.emplace(key, order_.begin());
        return order_.front().second;
    }

    std::size_t erase_file_id(const DmabufFileId& file_id) {
        std::size_t removed = 0;
        for (auto it = order_.begin(); it != order_.end();) {
            if (it->first.file_id == file_id) {
                map_.erase(it->first);
                it = order_.erase(it);
                ++removed;
            } else {
                ++it;
            }
        }
        return removed;
    }

    void set_capacity(std::size_t capacity) {
        capacity_ = capacity > 0 ? capacity : 1;
        while (order_.size() > capacity_) {
            const auto& back = order_.back();
            map_.erase(back.first);
            order_.pop_back();
            ++evictions_;
        }
    }

    void clear() {
        map_.clear();
        order_.clear();
    }

    DmabufCacheStats stats() const noexcept {
        return {hits_, misses_, evictions_, order_.size(), capacity_};
    }

    void reset_stats() noexcept {
        hits_ = 0;
        misses_ = 0;
        evictions_ = 0;
    }

private:
    using List = std::list<std::pair<DmabufCacheKey, Value>>;
    std::size_t capacity_;
    List order_;
    std::unordered_map<DmabufCacheKey, typename List::iterator, DmabufCacheKeyHash> map_;
    std::uint64_t hits_ = 0;
    std::uint64_t misses_ = 0;
    std::uint64_t evictions_ = 0;
};

// Raw NPU proto tensor descriptor for zero-copy OpenCL cl_arm_import_memory_dma_buf.
struct ProtoDmabufDesc {
    int fd = -1;
    std::size_t bytes = 0;
    int c = 32;
    int h = 160;
    int w = 160;
    int c2 = 16;
    int w_stride = 160;
    bool is_nc1hwc2 = true;
    bool is_int8 = true;
    bool is_fp16 = false;
    std::int32_t zp = 0;
    float scale = 1.0f;
};

// Singleton wrapper around Mali-G610 OpenCL FP16/FP32 tiled mask synthesis kernel.
// Supports both legacy unified-memory CL_MEM_ALLOC_HOST_PTR map/memcpy and zero-copy
// cl_arm_import_memory_dma_buf import directly from RKNN NPU proto DMA-BUF into an
// output mask DMA-BUF. Safe to call when OpenCL is unavailable (returns false).
class OpenClMaskGemm {
public:
    static OpenClMaskGemm& instance();

    bool available() const;
    const std::string& device_name() const;
    const std::string& extensions() const;
    bool supports_fp16() const;
    bool supports_dmabuf_import() const;

    bool run_full(const float* coeffs, std::size_t n_obj,
                  const float* proto, int proto_c, int proto_h, int proto_w,
                  float* out_masks, MaskTimings* timings);

    // Zero-copy DMA-BUF path: reads NPU native proto directly from proto.fd
    // (NC1HWC2/NCHW, INT8/FP16/FP32) and writes output masks directly into out_dmabuf_fd.
    // Eliminates CPU proto unpack and host map/memcpy for both proto and out_masks.
    bool run_full_dmabuf(const float* coeffs, std::size_t n_obj,
                         const ProtoDmabufDesc& proto,
                         int out_dmabuf_fd, std::size_t out_bytes,
                         MaskTimings* timings);

    // Explicitly invalidates cached cl_mem handles belonging to the given DMA-BUF fd's
    // (st_dev, st_ino). Call before closing or recycling a buffer handle.
    void release_dmabuf(int fd);

    // Releases all cached imported cl_mem handles (call before closing underlying DMA-BUF FDs).
    void clear_dmabuf_cache();

    void set_dmabuf_cache_capacity(std::size_t capacity);
    DmabufCacheStats dmabuf_cache_stats() const;
    void reset_dmabuf_cache_stats();

private:
    OpenClMaskGemm();
    ~OpenClMaskGemm();
    OpenClMaskGemm(const OpenClMaskGemm&) = delete;
    OpenClMaskGemm& operator=(const OpenClMaskGemm&) = delete;

    struct Impl;
    Impl* impl_;
};

}  // namespace ev
