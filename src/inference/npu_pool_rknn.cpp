#include "inference/npu_pool.hpp"

#include "preprocess/rga_processor.hpp"

#include <rknn_api.h>

#include <chrono>
#include <optional>
#include <utility>

namespace ev {
namespace {

struct RknnWorker {
    explicit RknnWorker(const RknnDetectorConfig& config) : detector(config) {}

    bool infer(const FrameBuffer& frame, InferenceResult& result) {
        using Clock = std::chrono::steady_clock;
        const auto begin = Clock::now();
        LetterboxInfo letterbox;
        if (!rga.letterbox_nv12_to_rgb(frame, *target, letterbox)) {
            return false;
        }
        result.preprocess_ms = std::chrono::duration<double, std::milli>(Clock::now() - begin).count();
        return detector.infer_dma_input(letterbox, result.detections, &result.timings);
    }

    RknnDetector detector;
    RgaProcessor rga;
    std::optional<RgaRgbTarget> target;
};

}  // namespace

bool NpuPool::start(const RknnDetectorConfig& config, const FrameBuffer& initial_frame) {
    constexpr std::array<int, 3> masks{RKNN_NPU_CORE_0, RKNN_NPU_CORE_1, RKNN_NPU_CORE_2};
    auto worker_config = config;
    worker_config.dma_input = true;
    worker_config.core_mask = masks.front();

    std::array<std::shared_ptr<RknnWorker>, masks.size()> workers;
    for (std::size_t index = 0; index < worker_count_; ++index) {
        auto worker = std::make_shared<RknnWorker>(worker_config);
        const bool initialized = index == 0 ? worker->detector.init()
            : worker->detector.init_from(workers.front()->detector, masks[index]);
        if (!initialized) {
            return false;
        }
        worker->target.emplace(*worker->detector.dma_input());
        workers[index] = std::move(worker);
    }

    Processors processors;
    for (std::size_t index = 0; index < worker_count_; ++index) {
        auto worker = std::move(workers[index]);
        // Prime each buffer serially. On librga 1.9.2, concurrent first writes
        // to freshly allocated RKNN DMA-BUFs produced inconsistent RGB pixels.
        LetterboxInfo letterbox;
        if (!worker->rga.letterbox_nv12_to_rgb(initial_frame, *worker->target, letterbox)) {
            return false;
        }
        const int mask = masks[index];
        processors[index] = [worker = std::move(worker), mask](const FrameBuffer& frame, InferenceResult& result) {
            result.core_mask = mask;
            return worker->infer(frame, result);
        };
    }
    return start(std::move(processors));
}

}  // namespace ev
