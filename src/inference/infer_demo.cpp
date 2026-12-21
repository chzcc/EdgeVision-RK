#include "common/dma_buf_sync.hpp"
#include "common/dma_heap.hpp"
#include "inference/coco_names.hpp"
#include "inference/npu_pool.hpp"
#include "inference/rknn_detector.hpp"
#include "preprocess/rga_processor.hpp"

#include <opencv2/core.hpp>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>

#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <charconv>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <cstring>
#include <ctime>
#include <fstream>
#include <future>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

namespace {

constexpr int model_size = 640;
using ev::coco_names;

struct Options {
    std::string model;
    std::string input;
    std::string save;
    std::string perf_detail;
    int width = 1920;
    int height = 1080;
    int loops = 1;
    int core_mask = 1;
    int pool = 0;
    bool bench_cpu = false;
    bool input_dmabuf = false;
    bool copy_rknn_input = false;
    bool raw_fp16_output = false;
};

void usage(std::ostream& stream) {
    stream << "ev_infer_demo --model <model.rknn> --input <frame.nv12> [--width 1920] [--height 1080]\n"
              "              [--loops 1] [--save <result.jpg>] [--bench-cpu-preprocess]\n"
              "              [--input-dmabuf] [--copy-rknn-input] [--core-mask <0|1|2|4>]\n"
              "              [--pool 1|3]  (benchmark with DMA-BUF NV12 and RKNN input)\n"
              "              [--perf-detail <path>] [--raw-fp16-output]\n";
}

Options parse_options(int argc, char** argv) {
    Options options;
    for (int i = 1; i < argc; ++i) {
        const std::string_view arg = argv[i];
        const auto value = [&]() -> std::string_view {
            if (++i == argc) {
                throw std::invalid_argument("Missing value for " + std::string(arg));
            }
            return argv[i];
        };
        const auto number = [&]() {
            const auto token = value();
            int n = 0;
            const auto end = token.data() + token.size();
            const auto parsed = std::from_chars(token.data(), end, n);
            if (parsed.ec != std::errc{} || parsed.ptr != end || n < 0) {
                throw std::invalid_argument("Invalid integer for " + std::string(arg));
            }
            return n;
        };
        if (arg == "--model") {
            options.model = value();
        } else if (arg == "--input") {
            options.input = value();
        } else if (arg == "--save") {
            options.save = value();
        } else if (arg == "--perf-detail") {
            const auto path = value();
            if (path.empty() || path.substr(0, 2) == "--") {
                throw std::invalid_argument("--perf-detail requires an output path");
            }
            options.perf_detail = path;
        } else if (arg == "--width") {
            options.width = number();
        } else if (arg == "--height") {
            options.height = number();
        } else if (arg == "--loops") {
            options.loops = number();
        } else if (arg == "--core-mask") {
            options.core_mask = number();
        } else if (arg == "--pool") {
            options.pool = number();
            if (options.pool != 1 && options.pool != 3) {
                throw std::invalid_argument("--pool requires 1 or 3");
            }
        } else if (arg == "--bench-cpu-preprocess") {
            options.bench_cpu = true;
        } else if (arg == "--input-dmabuf") {
            options.input_dmabuf = true;
        } else if (arg == "--copy-rknn-input") {
            options.copy_rknn_input = true;
        } else if (arg == "--raw-fp16-output") {
            options.raw_fp16_output = true;
        } else {
            throw std::invalid_argument("Unknown option " + std::string(arg));
        }
    }
    if (options.model.empty() || options.input.empty() || options.loops == 0 ||
        options.width <= 0 || options.width > 8192 || options.width % 16 ||
        options.height <= 0 || options.height > 8192 || options.height % 2) {
        throw std::invalid_argument("Provide a model, a packed NV12 frame with 16-aligned width and even height, and positive loops");
    }
    if (options.pool != 0) {
        if (options.copy_rknn_input || options.core_mask != 1 ||
            (options.pool == 3 && options.bench_cpu)) {
            throw std::invalid_argument("--pool uses shared DMA-BUF input and fixed cores; CPU preprocess comparison requires serial mode");
        }
        options.input_dmabuf = true;
    }
    if (options.pool == 3 && !options.perf_detail.empty()) {
        throw std::invalid_argument("--perf-detail requires a single RKNN context");
    }
    return options;
}

std::vector<std::uint8_t> read_frame(const Options& options) {
    const auto luma_bytes = static_cast<std::size_t>(options.width) * options.height;
    const auto bytes = luma_bytes + luma_bytes / 2;
    std::ifstream file(options.input, std::ios::binary | std::ios::ate);
    if (!file || file.tellg() != static_cast<std::streamoff>(bytes)) {
        throw std::runtime_error("Expected exactly " + std::to_string(bytes) + " bytes in " + options.input);
    }
    std::vector<std::uint8_t> data(bytes);
    if (!file.seekg(0).read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(bytes))) {
        throw std::runtime_error("Could not read " + options.input);
    }
    return data;
}

class DmaBuffer {
public:
    DmaBuffer() = default;
    DmaBuffer(const DmaBuffer&) = delete;
    DmaBuffer& operator=(const DmaBuffer&) = delete;
    ~DmaBuffer() {
        if (fd_ >= 0) {
            close(fd_);
        }
    }

    int load(const std::vector<std::uint8_t>& data) {
        constexpr std::array<const char*, 4> heaps{
            "/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-dma32",
            "/dev/dma_heap/system", "/dev/dma_heap/linux,cma",
        };
        for (const char* path : heaps) {
            fd_ = ev::allocate_dma_heap(path, data.size());
            if (fd_ >= 0) {
                std::cout << "Input DMA heap " << path << '\n';
                break;
            }
        }
        if (fd_ < 0) {
            throw std::runtime_error("No accessible DMA heap could allocate the NV12 frame");
        }
        void* mapped = mmap(nullptr, data.size(), PROT_READ | PROT_WRITE, MAP_SHARED, fd_, 0);
        if (mapped == MAP_FAILED) {
            throw std::runtime_error("Could not map DMA-BUF");
        }
        const bool started = ev::sync_dma_buf(fd_, DMA_BUF_SYNC_START | DMA_BUF_SYNC_WRITE);
        if (started) {
            std::memcpy(mapped, data.data(), data.size());
        }
        const bool finished = started && ev::sync_dma_buf(fd_, DMA_BUF_SYNC_END | DMA_BUF_SYNC_WRITE);
        munmap(mapped, data.size());
        if (!finished) {
            throw std::runtime_error("DMA-BUF CPU write synchronization failed");
        }
        return fd_;
    }

private:
    int fd_ = -1;
};

class CpuPreprocess {
public:
    CpuPreprocess(std::uint8_t* nv12, int width, int height)
        : y_(height, width, CV_8UC1, nv12),
          uv_(height / 2, width / 2, CV_8UC2, nv12 + static_cast<std::size_t>(width) * height),
          y_lut_(1, 256, CV_8UC1), uv_lut_(1, 256, CV_8UC1),
          letterbox_(ev::make_letterbox(width, height, model_size, model_size)) {
        // OpenCV's NV12 conversion is BT.601 limited range. The 1N capture is full range.
        for (int i = 0; i < 256; ++i) {
            y_lut_.ptr<std::uint8_t>()[i] = static_cast<std::uint8_t>(16 + std::lround(i * 219.0 / 255.0));
            uv_lut_.ptr<std::uint8_t>()[i] = static_cast<std::uint8_t>(128 + std::lround((i - 128) * 224.0 / 255.0));
        }
    }

    void run(cv::Mat& dst) {
        to_rgb();
        cv::Mat region = dst(cv::Rect(letterbox_.pad_x, letterbox_.pad_y,
                                      letterbox_.resized_width, letterbox_.resized_height));
        cv::resize(rgb_, region, region.size(), 0, 0, cv::INTER_LINEAR);
    }

    const cv::Mat& to_rgb() {
        cv::LUT(y_, y_lut_, limited_y_);
        cv::LUT(uv_, uv_lut_, limited_uv_);
        cv::cvtColorTwoPlane(limited_y_, limited_uv_, rgb_, cv::COLOR_YUV2RGB_NV12);
        return rgb_;
    }

private:
    cv::Mat y_;
    cv::Mat uv_;
    cv::Mat y_lut_;
    cv::Mat uv_lut_;
    cv::Mat limited_y_;
    cv::Mat limited_uv_;
    cv::Mat rgb_;
    ev::LetterboxInfo letterbox_;
};

using Clock = std::chrono::steady_clock;
using Seconds = std::chrono::duration<double>;

class NpuLoadMonitor {
public:
    NpuLoadMonitor() : sampler_(&NpuLoadMonitor::sample, this) {}

    ~NpuLoadMonitor() { stop(); }

    void report() {
        stop();
        std::cout << "npu_load_samples=" << samples_;
        if (samples_) {
            for (std::size_t core = 0; core < total_.size(); ++core) {
                std::cout << " core" << core << "_load_pct=" << total_[core] / samples_;
            }
        } else {
            std::cout << " (no samples from /sys/kernel/debug/rknpu/load)";
        }
        std::cout << '\n';
    }

private:
    void stop() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            done_ = true;
        }
        changed_.notify_one();
        if (sampler_.joinable()) {
            sampler_.join();
        }
    }

    void sample() {
        std::unique_lock<std::mutex> lock(mutex_);
        while (!changed_.wait_for(lock, std::chrono::seconds(1), [this] { return done_; })) {
            std::ifstream file("/sys/kernel/debug/rknpu/load");
            std::string line;
            if (!std::getline(file, line)) {
                return;
            }
            std::array<int, 3> load{};
            for (std::size_t core = 0; core < load.size(); ++core) {
                const auto label = "Core" + std::to_string(core) + ':';
                const auto label_start = line.find(label);
                if (label_start == std::string::npos) {
                    return;
                }
                const auto start = line.find_first_not_of(" \t", label_start + label.size());
                if (start == std::string::npos) {
                    return;
                }
                const auto end = line.data() + line.size();
                const auto parsed = std::from_chars(line.data() + start, end, load[core]);
                if (parsed.ec != std::errc{} || parsed.ptr == end || *parsed.ptr != '%') {
                    return;
                }
            }
            for (std::size_t core = 0; core < load.size(); ++core) {
                total_[core] += load[core];
            }
            ++samples_;
        }
    }

    std::mutex mutex_;
    std::condition_variable changed_;
    bool done_ = false;
    std::array<double, 3> total_{};
    int samples_ = 0;
    std::thread sampler_;
};

struct Measurement {
    double wall_seconds;
    double cpu_seconds;

    double cpu_percent() const { return 100 * cpu_seconds / wall_seconds; }
};

template <typename Step>
Measurement measure(int loops, Step step) {
    const auto wall = Clock::now();
    const auto cpu = std::clock();
    for (int i = 0; i < loops; ++i) {
        step();
    }
    const auto cpu_end = std::clock();
    if (cpu == static_cast<std::clock_t>(-1) || cpu_end == static_cast<std::clock_t>(-1)) {
        throw std::runtime_error("Process CPU clock is unavailable");
    }
    return {Seconds(Clock::now() - wall).count(), static_cast<double>(cpu_end - cpu) / CLOCKS_PER_SEC};
}

void save_detection(const std::string& path, CpuPreprocess& cpu, const std::vector<ev::Detection>& detections) {
    cv::Mat annotated;
    cv::cvtColor(cpu.to_rgb(), annotated, cv::COLOR_RGB2BGR);
    for (const auto& det : detections) {
        const cv::Point first{static_cast<int>(std::floor(det.x1)), static_cast<int>(std::floor(det.y1))};
        const cv::Point last{std::min(annotated.cols - 1, static_cast<int>(std::ceil(det.x2)) - 1),
                             std::min(annotated.rows - 1, static_cast<int>(std::ceil(det.y2)) - 1)};
        cv::rectangle(annotated, first, last, cv::Scalar(0, 255, 0), 2);
        const std::string label = std::string(coco_names[det.class_id]) + cv::format(" %.2f", det.score);
        const cv::Point text{first.x, std::max(first.y - 4, 17)};
        cv::putText(annotated, label, text, cv::FONT_HERSHEY_SIMPLEX, 0.55, cv::Scalar(0, 0, 0), 3);
        cv::putText(annotated, label, text, cv::FONT_HERSHEY_SIMPLEX, 0.55, cv::Scalar(0, 255, 0), 1);
    }
    if (!cv::imwrite(path, annotated)) {
        throw std::runtime_error("Could not save " + path);
    }
    std::cout << "Saved " << path << '\n';
}

void report_detections(const Options& options, CpuPreprocess& cpu, const std::vector<ev::Detection>& detections) {
    std::cout << "detections=" << detections.size() << '\n';
    for (const auto& det : detections) {
        std::cout << coco_names[det.class_id] << " class_id=" << det.class_id << " score=" << det.score
                  << " xyxy=" << det.x1 << ',' << det.y1 << ',' << det.x2 << ',' << det.y2 << '\n';
    }
    if (!options.save.empty()) {
        save_detection(options.save, cpu, detections);
    }
}

struct Batch {
    int completed = 0;
    int failed = 0;
    std::array<int, 3> per_core{};
    double preprocess_ms = 0;
    double infer_ms = 0;
    double postprocess_ms = 0;
};

Batch run_batch(ev::NpuPool& pool, const ev::FrameBuffer& source, std::uint64_t first, int count,
                std::optional<std::vector<ev::Detection>>& reference) {
    const auto end = first + static_cast<std::uint64_t>(count);
    auto producer = std::async(std::launch::async, [&] {
        try {
            for (auto id = first; id < end; ++id) {
                auto frame = std::make_shared<ev::FrameBuffer>();
                frame->frame_id = id;
                frame->width = source.width;
                frame->height = source.height;
                frame->hor_stride = source.hor_stride;
                frame->ver_stride = source.ver_stride;
                frame->size = source.size;
                frame->dma_fd = source.dma_fd;
                if (!pool.submit(std::move(frame))) {
                    throw std::runtime_error("Pool stopped while submitting benchmark frames");
                }
            }
        } catch (...) {
            pool.stop();
            throw;
        }
    });
    Batch batch;
    ev::InferenceResult result;
    while (pool.pop(result)) {
        if (result.ok) {
            constexpr std::array<int, 3> masks{1, 2, 4};
            const auto core = std::find(masks.begin(), masks.end(), result.core_mask);
            if (core != masks.end()) {
                ++batch.per_core[core - masks.begin()];
            }
            batch.preprocess_ms += result.preprocess_ms;
            batch.infer_ms += result.timings.infer_ms;
            batch.postprocess_ms += result.timings.postprocess_ms;
            if (!reference) {
                reference.emplace(std::move(result.detections));
            } else if (!std::equal(reference->begin(), reference->end(),
                                   result.detections.begin(), result.detections.end(),
                                   [](const ev::Detection& first, const ev::Detection& next) {
                return first.class_id == next.class_id && first.score == next.score &&
                       first.x1 == next.x1 && first.y1 == next.y1 && first.x2 == next.x2 && first.y2 == next.y2;
            })) {
                pool.stop();
                throw std::runtime_error("Inconsistent detections for repeated frame ID " +
                                         std::to_string(result.frame_id));
            }
        } else {
            ++batch.failed;
        }
        ++batch.completed;
        if (result.frame_id == end - 1) {
            break;
        }
    }
    producer.get();
    if (batch.completed != count || batch.failed || pool.skipped_count()) {
        throw std::runtime_error("Pool batch incomplete: completed=" + std::to_string(batch.completed) +
                                 "/" + std::to_string(count) + " failed=" + std::to_string(batch.failed) +
                                 " skipped=" + std::to_string(pool.skipped_count()));
    }
    return batch;
}

void run_pool(const Options& options, const ev::FrameBuffer& frame, CpuPreprocess& cpu) {
    ev::NpuPool pool(6, 32);
    ev::RknnDetectorConfig config{options.model};
    config.raw_fp16_output = options.raw_fp16_output;
    if (!pool.start(config, frame)) {
        throw std::runtime_error("Could not initialize three-core NPU pool");
    }
    constexpr int warmup = 15;
    std::optional<std::vector<ev::Detection>> reference;
    run_batch(pool, frame, 0, warmup, reference);
    NpuLoadMonitor load;
    Batch batch;
    const auto time = measure(1, [&] { batch = run_batch(pool, frame, warmup, options.loops, reference); });
    pool.stop();

    std::cout << std::fixed << std::setprecision(3)
              << "pool=3 loops=" << options.loops << " warmup=" << warmup
              << " source=dma-buf rknn_input=dma-buf\n"
              << "core0_frames=" << batch.per_core[0] << " core1_frames=" << batch.per_core[1]
              << " core2_frames=" << batch.per_core[2] << " skipped=" << pool.skipped_count() << '\n'
              << "rga_ms=" << batch.preprocess_ms / batch.completed
              << " infer_ms=" << batch.infer_ms / batch.completed
              << " postprocess_ms=" << batch.postprocess_ms / batch.completed
              << " pipeline_fps=" << batch.completed / time.wall_seconds
              << " pipeline_cpu_pct=" << time.cpu_percent() << '\n';
    load.report();
    report_detections(options, cpu, *reference);
}

void run(const Options& options) {
    auto nv12 = read_frame(options);
    ev::FrameBuffer frame;
    frame.width = frame.hor_stride = options.width;
    frame.height = frame.ver_stride = options.height;
    frame.size = nv12.size();
    frame.virt_addr = nv12.data();
    DmaBuffer dma;
    if (options.input_dmabuf) {
        frame.dma_fd = dma.load(nv12);
    }

    cv::setNumThreads(1);
    CpuPreprocess cpu(nv12.data(), options.width, options.height);
    if (options.pool == 3) {
        run_pool(options, frame, cpu);
        return;
    }
    ev::RgaProcessor rga;
    ev::RknnDetectorConfig config{options.model, options.core_mask};
    config.dma_input = !options.copy_rknn_input;
    config.collect_perf_detail = !options.perf_detail.empty();
    config.raw_fp16_output = options.raw_fp16_output;
    ev::RknnDetector detector(config);
    if (!detector.init()) {
        throw std::runtime_error("Could not initialize RKNN detector");
    }
    std::vector<std::uint8_t> rgb;
    ev::FrameBuffer copy_target;
    const auto* destination = detector.dma_input();
    if (options.copy_rknn_input) {
        rgb.resize(model_size * model_size * 3);
        copy_target.width = copy_target.hor_stride = model_size;
        copy_target.height = copy_target.ver_stride = model_size;
        copy_target.format = ev::PixelFormat::RGB888;
        copy_target.size = rgb.size();
        copy_target.virt_addr = rgb.data();
        destination = &copy_target;
    }
    if (!destination) {
        throw std::runtime_error("RKNN input DMA-BUF is unavailable");
    }
    ev::RgaRgbTarget target(*destination);
    ev::LetterboxInfo letterbox;
    std::vector<ev::Detection> detections;
    ev::InferTimings stage;
    const auto preprocess = [&] {
        if (!rga.letterbox_nv12_to_rgb(frame, target, letterbox)) {
            throw std::runtime_error("RGA preprocess failed");
        }
    };
    const auto pipeline = [&] {
        preprocess();
        const bool ok = options.copy_rknn_input
            ? detector.infer(rgb.data(), rgb.size(), letterbox, detections, &stage)
            : detector.infer_dma_input(letterbox, detections, &stage);
        if (!ok) {
            throw std::runtime_error("RKNN inference failed");
        }
    };
    constexpr int warmup = 5;
    for (int i = 0; i < warmup; ++i) {
        pipeline();
    }

    const auto rga_time = measure(options.loops, preprocess);
    std::cout << std::fixed << std::setprecision(3)
              << (options.pool == 1 ? "pool=1 " : "")
              << "loops=" << options.loops << " warmup=" << warmup << " core_mask=" << options.core_mask
              << " source=" << (options.input_dmabuf ? "dma-buf" : "virtual-address")
              << " rknn_input=" << (options.copy_rknn_input ? "copy" : "dma-buf") << '\n'
              << "rga_ms=" << 1000 * rga_time.wall_seconds / options.loops
              << " rga_cpu_pct=" << rga_time.cpu_percent() << '\n';
    if (options.bench_cpu) {
        cv::Mat cpu_rgb(model_size, model_size, CV_8UC3, cv::Scalar::all(114));
        const auto cpu_preprocess = [&] { cpu.run(cpu_rgb); };
        for (int i = 0; i < warmup; ++i) {
            cpu_preprocess();
        }
        const auto cpu_time = measure(options.loops, cpu_preprocess);
        std::cout << "opencv_ms=" << 1000 * cpu_time.wall_seconds / options.loops
                  << " opencv_cpu_pct=" << cpu_time.cpu_percent() << '\n';
    }

    ev::InferTimings total;
    std::vector<double> infer_samples;
    infer_samples.reserve(options.loops);
    int sdk_samples = 0;
    std::optional<NpuLoadMonitor> load;
    if (options.pool == 1) {
        load.emplace();
    }
    const auto pipeline_time = measure(options.loops, [&] {
        pipeline();
        infer_samples.push_back(stage.infer_ms);
        total.infer_ms += stage.infer_ms;
        total.input_ms += stage.input_ms;
        total.run_ms += stage.run_ms;
        total.output_ms += stage.output_ms;
        total.sdk_run_ms += stage.sdk_run_ms;
        sdk_samples += stage.sdk_run_available;
        total.postprocess_ms += stage.postprocess_ms;
    });
    if (config.collect_perf_detail) {
        std::string detail;
        if (!detector.query_perf_detail(detail)) {
            throw std::runtime_error("Could not query RKNN performance detail");
        }
        std::ofstream report(options.perf_detail, std::ios::binary);
        report << detail;
        report.close();
        if (!report) {
            throw std::runtime_error("Could not write RKNN performance detail to " + options.perf_detail);
        }
    }
    std::cout << "infer_ms=" << total.infer_ms / options.loops
              << " postprocess_ms=" << total.postprocess_ms / options.loops
              << " pipeline_fps=" << options.loops / pipeline_time.wall_seconds
              << " pipeline_cpu_pct=" << pipeline_time.cpu_percent() << '\n';
    if (load) {
        load->report();
    }
    std::cout << "input_ms=" << total.input_ms / options.loops
              << " run_ms=" << total.run_ms / options.loops
              << " output_ms=" << total.output_ms / options.loops
              << " sdk_run_samples=" << sdk_samples << '/' << options.loops;
    if (sdk_samples > 0) {
        std::cout << " sdk_run_ms=" << total.sdk_run_ms / sdk_samples;
    }
    std::cout << "\npadding_fills=" << target.padding_fills() << '\n';
    std::cout << "post_cells=" << stage.postprocess.cells
              << " after_score_sum=" << stage.postprocess.after_score_sum
              << " after_confidence=" << stage.postprocess.after_confidence
              << " before_nms=" << stage.postprocess.before_nms
              << " after_nms=" << stage.postprocess.after_nms << '\n';
    report_detections(options, cpu, detections);
    std::sort(infer_samples.begin(), infer_samples.end());
    // Nearest rank over measured loops only. The warmup is outside this sample set.
    const auto percentile = [&](std::uint64_t percent) {
        const auto rank = (percent * infer_samples.size() + 99) / 100;
        return infer_samples[rank - 1];
    };
    std::cout << "infer_ms_p50=" << percentile(50) << " infer_ms_p99=" << percentile(99) << '\n';
}

}  // namespace

int main(int argc, char** argv) {
    if (argc == 2 && std::string_view(argv[1]) == "--help") {
        usage(std::cout);
        return 0;
    }
    try {
        run(parse_options(argc, argv));
    } catch (const std::exception& error) {
        std::cerr << "ev_infer_demo: " << error.what() << '\n';
        usage(std::cerr);
        return 1;
    }
    return 0;
}
