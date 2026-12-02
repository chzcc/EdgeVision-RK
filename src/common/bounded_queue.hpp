#pragma once

#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <list>
#include <mutex>
#include <stdexcept>
#include <utility>

namespace ev {

// 队列满时，DropOldest 腾出最旧元素的位置，Block 等待消费者腾出位置。
enum class OverflowPolicy { DropOldest, Block };

template <typename T>
class BoundedQueue {
public:
    explicit BoundedQueue(std::size_t capacity, OverflowPolicy policy = OverflowPolicy::DropOldest)
        : capacity_(capacity), policy_(policy) {
        if (capacity_ == 0) {
            throw std::invalid_argument("BoundedQueue capacity must be positive");
        }
    }

    bool push(T item) {
        // 先在锁外创建节点，入队时转移节点即可，无需在锁内分配内存。
        std::list<T> pending;
        pending.push_back(std::move(item));
        {
            std::unique_lock<std::mutex> lock(mutex_);
            if (policy_ == OverflowPolicy::Block) {
                // 等待时让出锁，醒来后持锁重查。队列停止也要唤醒正在等空位的生产者。
                not_full_.wait(lock, [this] { return stopped_ || items_.size() < capacity_; });
            }
            if (stopped_) {
                return false;
            }
            // 新元素从队尾进。满队时把队头移到 pending，解锁后再析构旧帧并执行释放回调。
            items_.splice(items_.end(), pending);
            if (items_.size() > capacity_) {
                pending.splice(pending.end(), items_, items_.begin());
                ++dropped_;
            }
        }
        not_empty_.notify_one();
        return true;
    }

    bool pop(T& out) {
        std::list<T> popped;
        {
            std::unique_lock<std::mutex> lock(mutex_);
            // 即使虚假唤醒，或者别的消费者先取走了帧，也会重查条件并继续等待。
            not_empty_.wait(lock, [this] { return stopped_ || !items_.empty(); });
            // 谓词已成立且队列为空，此时才是「已经停止并排空」。
            if (items_.empty()) {
                return false;
            }
            popped.splice(popped.end(), items_, items_.begin());
        }
        not_full_.notify_one();
        // 在锁外赋值，因为覆盖 out 时可能释放调用者上一帧的所有权。
        out = std::move(popped.front());
        return true;
    }

    // 停止接收新元素，消费者仍可取完已有元素。两种等待都要唤醒所有线程。
    void stop() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            stopped_ = true;
        }
        not_empty_.notify_all();
        not_full_.notify_all();
    }

    std::size_t size() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return items_.size();
    }

    std::uint64_t dropped_count() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return dropped_;
    }

private:
    const std::size_t capacity_;
    const OverflowPolicy policy_;
    // 同一把锁保护队列内容、丢弃计数和停止标志，也是两个等待谓词使用的锁。
    mutable std::mutex mutex_;
    std::condition_variable not_empty_;
    std::condition_variable not_full_;
    std::list<T> items_;
    std::uint64_t dropped_ = 0;
    bool stopped_ = false;
};

}  // namespace ev
