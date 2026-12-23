#include "common/dma_buf_sync.hpp"
#include "common/dma_heap.hpp"
#include "inference/coco_categories.hpp"
#include "inference/rknn_detector.hpp"
#include "preprocess/rga_processor.hpp"

#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>
#include <sys/mman.h>

#include <algorithm>
#include <array>
#include <charconv>
#include <cstdio>
#include <csignal>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <numeric>
#include <set>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace {

namespace fs = std::filesystem;
volatile std::sig_atomic_t interrupted = 0;

void stop(int) {
    interrupted = 1;
}

struct Options {
    ev::RknnDetectorConfig detector{"", 1, 0.001f, 0.7f, true, 300};
    fs::path list;
    fs::path out;
};

const char* backend_name(ev::PostprocessBackend b) {
    switch (b) {
        case ev::PostprocessBackend::Scalar: return "scalar";
        case ev::PostprocessBackend::Neon: return "neon";
        case ev::PostprocessBackend::Auto: return "auto";
    }
    return "auto";
}

ev::PostprocessBackend parse_backend(const std::string& v) {
    if (v == "auto") return ev::PostprocessBackend::Auto;
    if (v == "scalar") return ev::PostprocessBackend::Scalar;
    if (v == "neon") return ev::PostprocessBackend::Neon;
    throw std::invalid_argument("Invalid --backend (expected auto|scalar|neon): " + v);
}

template <typename Integer>
Integer parse_integer(std::string_view value) {
    Integer parsed{};
    const auto end = value.data() + value.size();
    const auto result = std::from_chars(value.data(), end, parsed);
    if (result.ec != std::errc{} || result.ptr != end) {
        throw std::invalid_argument("Invalid integer: " + std::string(value));
    }
    return parsed;
}

float parse_threshold(const std::string& value) {
    std::size_t consumed = 0;
    const float parsed = std::stof(value, &consumed);
    if (consumed != value.size() || !(parsed >= 0 && parsed <= 1)) {
        throw std::invalid_argument("Invalid threshold: " + value);
    }
    return parsed;
}

Options parse_options(int argc, char** argv) {
    Options options;
    for (int i = 1; i < argc; ++i) {
        const std::string_view flag(argv[i]);
        if (flag == "--zero-copy-output") {
            options.detector.zero_copy_output = true;
            continue;
        }
        if (i + 1 >= argc) {
            throw std::invalid_argument("Missing value for " + std::string(flag));
        }
        const std::string value(argv[++i]);
        if (flag == "--model") {
            options.detector.model_path = value;
        } else if (flag == "--list") {
            options.list = value;
        } else if (flag == "--out") {
            options.out = value;
        } else if (flag == "--conf") {
            options.detector.conf_threshold = parse_threshold(value);
        } else if (flag == "--nms") {
            options.detector.nms_threshold = parse_threshold(value);
        } else if (flag == "--max-det") {
            options.detector.max_det = parse_integer<std::size_t>(value);
        } else if (flag == "--backend") {
            options.detector.postprocess_backend = parse_backend(value);
        } else if (flag == "--core") {
            const auto core = parse_integer<unsigned>(value);
            if (core > 2) {
                throw std::invalid_argument("--core requires 0, 1 or 2");
            }
            options.detector.core_mask = 1 << core;
        } else {
            throw std::invalid_argument("Unknown argument: " + std::string(flag));
        }
    }
    if (options.detector.model_path.empty() || options.list.empty() || options.out.empty()) {
        throw std::invalid_argument("--model, --list and --out are required");
    }
    return options;
}

struct Image {
    std::uint64_t id;
    fs::path path;
};

std::vector<Image> read_list(const fs::path& list) {
    std::ifstream input(list);
    if (!input) {
        throw std::runtime_error("Could not open image list " + list.string());
    }
    std::vector<Image> images;
    std::set<std::uint64_t> seen;
    for (std::string line; std::getline(input, line);) {
        const auto first = line.find_first_not_of(" \t\r");
        if (first == std::string::npos) {
            continue;
        }
        const auto path = list.parent_path() / line.substr(first, line.find_last_not_of(" \t\r") - first + 1);
        const auto id = parse_integer<std::uint64_t>(path.stem().string());
        if (!seen.insert(id).second) {
            throw std::runtime_error("Duplicate COCO image ID " + std::to_string(id));
        }
        images.push_back({id, path});
    }
    if (input.bad() || images.empty()) {
        throw std::runtime_error("Could not read a nonempty image list " + list.string());
    }
    return images;
}

std::string sha256(const fs::path& path) {
    // Redirect the quoted path to stdin so sha256sum emits its fixed stdin format.
    std::string command = "sha256sum < '";
    for (char ch : path.native()) {
        if (ch == '\'') {
            command += "'\\''";
        } else {
            command += ch;
        }
    }
    command += '\'';
    std::unique_ptr<FILE, decltype(&pclose)> pipe(popen(command.c_str(), "r"), pclose);
    std::array<char, 80> line{};
    if (!pipe || !std::fgets(line.data(), line.size(), pipe.get()) || pclose(pipe.release()) != 0 ||
        line[64] != ' ' || std::string_view(line.data(), 64).find_first_not_of("0123456789abcdef") !=
                              std::string_view::npos) {
        throw std::runtime_error("Could not hash " + path.string());
    }
    return std::string(line.data(), 64);
}

class RgbInput {
public:
    ~RgbInput() {
        if (frame_.virt_addr) {
            munmap(frame_.virt_addr, frame_.size);
        }
        if (frame_.dma_fd >= 0) {
            close(frame_.dma_fd);
        }
    }

    const ev::FrameBuffer& load(const fs::path& path) {
        const auto bgr = cv::imread(path.string(), cv::IMREAD_COLOR | cv::IMREAD_IGNORE_ORIENTATION);
        if (bgr.empty()) {
            throw std::runtime_error("Could not decode " + path.string());
        }
        frame_.width = bgr.cols;
        frame_.height = frame_.ver_stride = bgr.rows;
        frame_.hor_stride = (bgr.cols + 15) & ~15;
        frame_.format = ev::PixelFormat::RGB888;
        const auto row_bytes = static_cast<std::size_t>(frame_.hor_stride) * 3;
        frame_.size = row_bytes * frame_.ver_stride;
        for (const char* heap : {"/dev/dma_heap/system-uncached-dma32", "/dev/dma_heap/system-dma32",
                                 "/dev/dma_heap/system", "/dev/dma_heap/linux,cma"}) {
            frame_.dma_fd = ev::allocate_dma_heap(heap, frame_.size);
            if (frame_.dma_fd >= 0) {
                break;
            }
        }
        if (frame_.dma_fd < 0) {
            throw std::runtime_error("No accessible DMA heap for RGB888 input");
        }
        const auto mapped = mmap(nullptr, frame_.size, PROT_READ | PROT_WRITE, MAP_SHARED, frame_.dma_fd, 0);
        if (mapped == MAP_FAILED) {
            throw std::runtime_error("Could not map RGB888 DMA-BUF");
        }
        frame_.virt_addr = mapped;
        if (!ev::sync_dma_buf(frame_.dma_fd, DMA_BUF_SYNC_START | DMA_BUF_SYNC_WRITE)) {
            throw std::runtime_error("Could not start RGB888 CPU write");
        }
        try {
            cv::Mat rgb(frame_.height, frame_.width, CV_8UC3, mapped, row_bytes);
            cv::cvtColor(bgr, rgb, cv::COLOR_BGR2RGB);
        } catch (...) {
            ev::sync_dma_buf(frame_.dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_WRITE);
            throw;
        }
        if (!ev::sync_dma_buf(frame_.dma_fd, DMA_BUF_SYNC_END | DMA_BUF_SYNC_WRITE)) {
            throw std::runtime_error("Could not finish RGB888 CPU write");
        }
        return frame_;
    }

private:
    ev::FrameBuffer frame_;
};

struct ImageTiming {
    std::uint64_t id;
    ev::LetterboxInfo geometry;
    double infer;
    double postprocess;
};

void write_summary(std::ostream& output, std::vector<double> times) {
    std::sort(times.begin(), times.end());
    const auto percentile = [&](double q) {
        const double position = q * (times.size() - 1);
        const auto before = static_cast<std::size_t>(position);
        return times[before] + (position - before) * (times[std::min(before + 1, times.size() - 1)] - times[before]);
    };
    output << "{\"min\":" << times.front() << ",\"mean\":"
           << std::accumulate(times.begin(), times.end(), 0.0) / times.size()
           << ",\"p50\":" << percentile(0.50) << ",\"p99\":" << percentile(0.99)
           << ",\"max\":" << times.back() << '}';
}

template <typename Write>
void write_file(const fs::path& path, Write write) {
    const auto temporary = fs::path(path).concat(".tmp");
    try {
        std::ofstream file;
        file.exceptions(std::ios::failbit | std::ios::badbit);
        file.open(temporary);
        file << std::setprecision(10);
        write(file);
        file.close();
        fs::rename(temporary, path);
    } catch (...) {
        std::error_code ignored;
        fs::remove(temporary, ignored);
        throw;
    }
}

int evaluate(const Options& options) {
    const auto images = read_list(options.list);
    const auto model_hash = sha256(options.detector.model_path);
    const auto list_hash = sha256(options.list);
    std::cout << "model_sha256=" << model_hash << " list_sha256=" << list_hash << std::endl;
    ev::RknnDetector detector(options.detector);
    if (!detector.init() || !detector.dma_input()) {
        throw std::runtime_error("Could not initialize RKNN DMA-BUF input");
    }
    ev::RgaProcessor rga;
    ev::RgaRgbTarget target(*detector.dma_input());
    std::vector<ev::Detection> detections;
    std::vector<std::pair<std::uint64_t, ev::Detection>> results;
    std::vector<ImageTiming> times;
    // Zero disables OpenCV's parallel backend, including its thread arena.
    cv::setNumThreads(0);
    for (const auto& image : images) {
        if (interrupted) {
            return 130;
        }
        RgbInput source;
        const auto& frame = source.load(image.path);
        ev::LetterboxInfo geometry;
        ev::InferTimings timing;
        if (!rga.letterbox_rgb_to_rgb(frame, target, geometry) ||
            !detector.infer_dma_input(geometry, detections, &timing)) {
            throw std::runtime_error("Evaluation failed for " + image.path.string());
        }
        times.push_back({image.id, geometry, timing.infer_ms, timing.postprocess_ms});
        for (const auto& detection : detections) {
            results.emplace_back(image.id, detection);
        }
        if (times.size() == 1 || times.size() % 50 == 0 || times.size() == images.size()) {
            std::cout << "images=" << times.size() << '/' << images.size() << " detections=" << results.size()
                      << " last_image_id=" << image.id << " visible=" << frame.width << 'x' << frame.height
                      << " hor_stride=" << frame.hor_stride << " resized=" << geometry.resized_width
                      << 'x' << geometry.resized_height << std::endl;
        }
    }
    if (interrupted) {
        return 130;
    }
    if (options.out.has_parent_path()) {
        fs::create_directories(options.out.parent_path());
    }
    write_file(options.out, [&](std::ostream& out) {
        out << '[';
        const char* separator = "";
        for (const auto& [id, box] : results) {
            out << separator << "{\"image_id\":" << id << ",\"category_id\":" << ev::coco_category_id(box.class_id)
                << ",\"bbox\":[" << box.x1 << ',' << box.y1 << ',' << box.x2 - box.x1 << ',' << box.y2 - box.y1
                << "],\"score\":" << box.score << '}';
            separator = ",\n";
        }
        out << "]\n";
    });
    std::ostringstream summary;
    std::vector<double> infer;
    std::vector<double> postprocess;
    for (const auto& time : times) {
        infer.push_back(time.infer);
        postprocess.push_back(time.postprocess);
    }
    summary << "{\"infer_ms\":";
    write_summary(summary, std::move(infer));
    summary << ",\"postprocess_ms\":";
    write_summary(summary, std::move(postprocess));
    summary << '}';
    auto metadata = options.out;
    write_file(metadata.replace_extension(".meta.json"), [&](std::ostream& out) {
        out << "{\"model_sha256\":\"" << model_hash << "\",\"list_sha256\":\"" << list_hash
            << "\",\"conf\":" << options.detector.conf_threshold << ",\"nms\":" << options.detector.nms_threshold
            << ",\"max_det\":" << options.detector.max_det << ",\"core_mask\":" << options.detector.core_mask
            << ",\"zero_copy_output\":" << (options.detector.zero_copy_output ? "true" : "false")
            << ",\"backend\":\"" << backend_name(options.detector.postprocess_backend) << "\""
            << ",\"images\":[";
        const char* separator = "";
        for (const auto& time : times) {
            const auto& geometry = time.geometry;
            out << separator << "{\"image_id\":" << time.id << ",\"width\":" << geometry.src_width
                << ",\"height\":" << geometry.src_height << ",\"resized_width\":" << geometry.resized_width
                << ",\"resized_height\":" << geometry.resized_height << ",\"pad_x\":" << geometry.pad_x
                << ",\"pad_y\":" << geometry.pad_y << ",\"infer_ms\":" << time.infer
                << ",\"postprocess_ms\":" << time.postprocess << '}';
            separator = ",\n";
        }
        out << "],\"summary\":" << summary.str() << "}\n";
    });
    std::cout << summary.str() << '\n';
    return 0;
}

void usage(std::ostream& out) {
    out << "ev_eval --model <rknn> --list <txt> --out <json> --conf 0.001 --nms 0.7 --max-det 300 [--core 0|1|2] [--zero-copy-output] [--backend auto|scalar|neon]\n";
}

}  // namespace

int main(int argc, char** argv) {
    if (argc == 2 && std::string_view(argv[1]) == "--help") {
        usage(std::cout);
        return 0;
    }
    std::signal(SIGINT, stop);
    std::signal(SIGTERM, stop);
    try {
        return evaluate(parse_options(argc, argv));
    } catch (const std::invalid_argument& error) {
        std::cerr << "ev_eval: " << error.what() << '\n';
        usage(std::cerr);
        return 2;
    } catch (const std::exception& error) {
        std::cerr << "ev_eval: " << error.what() << '\n';
        return 1;
    }
}
