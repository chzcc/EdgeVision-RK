#include "inference/yolo_postprocess.hpp"

#include <array>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace {

void expect(bool condition, const char* message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

bool near(float actual, float expected) {
    return std::abs(actual - expected) < 0.01f;
}

template <typename T>
struct SyntheticHeads {
    SyntheticHeads(ev::TensorType type, ev::TensorLayout layout, T low_box, T low_score,
                   int score_zp = 0, float score_scale = 1.0f) {
        for (std::size_t i = 0; i < heads.size(); ++i) {
            const int grid = 80 >> i;
            const auto cells = static_cast<std::size_t>(grid) * grid;
            boxes[i].resize(cells * 64, low_box);
            scores[i].resize(cells * 80, low_score);
            sums[i].resize(cells, low_score);
            heads[i] = {
                {boxes[i].data(), boxes[i].size() * sizeof(T), grid, grid, 64, type, layout},
                {scores[i].data(), scores[i].size() * sizeof(T), grid, grid, 80, type, layout, score_zp, score_scale},
                {sums[i].data(), sums[i].size() * sizeof(T), grid, grid, 1, type, layout, score_zp, score_scale},
            };
        }
    }

    void put(int head, int x, int y, int class_id, int distance, T high_box, T score) {
        const auto& view = heads[head].boxes;
        const auto cell = static_cast<std::size_t>(y) * view.width + x;
        const auto cells = static_cast<std::size_t>(view.width) * view.height;
        const bool nhwc = view.layout == ev::TensorLayout::Nhwc;
        for (int side = 0; side < 4; ++side) {
            const int channel = side * 16 + distance;
            boxes[head][nhwc ? cell * 64 + channel : channel * cells + cell] = high_box;
        }
        scores[head][nhwc ? cell * 80 + class_id : class_id * cells + cell] = score;
        sums[head][cell] = score;
    }

    std::array<std::vector<T>, 3> boxes;
    std::array<std::vector<T>, 3> scores;
    std::array<std::vector<T>, 3> sums;
    std::array<ev::YoloHead, 3> heads{};
};

void test_float_decode_geometry_and_nms() {
    const auto lb = ev::make_letterbox(1920, 1080, 640, 640);
    expect(lb.resized_width == 640 && lb.resized_height == 360 && lb.pad_x == 0 && lb.pad_y == 140,
           "Incorrect 1080p letterbox geometry");
    SyntheticHeads<float> model(ev::TensorType::Float32, ev::TensorLayout::Nchw, -15.0f, 0.0f);
    model.put(0, 30, 30, 0, 4, 15.0f, 0.95f);
    model.put(0, 31, 30, 0, 4, 15.0f, 0.80f);
    model.put(0, 30, 31, 67, 4, 15.0f, 0.85f);
    model.put(1, 0, 9, 2, 3, 15.0f, 0.50f);
    model.put(2, 19, 15, 1, 2, 15.0f, 0.40f);
    model.put(0, 0, 0, 1, 2, 15.0f, 0.65f);  // Entire box lies in the top pad.
    ev::YoloPostProcess decoder;
    std::vector<ev::Detection> out;
    expect(decoder.run(model.heads, lb, out), "Float32 decode failed");
    expect(out.size() == 4 && out[0].class_id == 0 && out[1].class_id == 67 && out[2].class_id == 2 &&
           out[3].class_id == 1, "Class-aware NMS, multi-head order or padding rejection failed");
    expect(near(out[0].x1, 636.0f) && near(out[0].y1, 216.0f) &&
           near(out[0].x2, 828.0f) && near(out[0].y2, 408.0f), "Inverse letterbox is offset");
    expect(near(out[2].x1, 0) && near(out[2].y1, 0) && near(out[2].x2, 168) && near(out[2].y2, 180) &&
           near(out[3].x2, 1920) && near(out[3].y2, 1080), "Box clamp is incorrect");

    model.heads[2].boxes.bytes = 0;
    expect(!decoder.run(model.heads, lb, out) && out.empty(), "Truncated tensor must fail with an empty result");
}

void test_float16_nhwc_and_rounded_resize() {
    const auto lb = ev::make_letterbox(1100, 1920, 640, 640);
    expect(lb.resized_width == 367 && lb.pad_x == 136 && lb.pad_y == 0, "Rounded portrait geometry is incorrect");
    SyntheticHeads<std::uint16_t> model(ev::TensorType::Float16, ev::TensorLayout::Nhwc, 0xcb80, 0);
    model.put(0, 30, 30, 3, 4, 0x4b80, 0x3900);  // -15, +15 and confidence 0.625.
    for (auto& head : model.heads) {
        head.score_sum = {};
    }
    ev::YoloPostProcess decoder;
    std::vector<ev::Detection> out;
    expect(decoder.run(model.heads, lb, out) && out.size() == 1, "Float16 NHWC decode failed");
    expect(out[0].class_id == 3 && near(out[0].score, 0.625f) && near(out[0].x1, 76.0f * 1100 / 367) &&
           near(out[0].x2, 140.0f * 1100 / 367) && near(out[0].y1, 636) && near(out[0].y2, 828),
           "Float16 value or per-axis rounded coordinate is incorrect");
}

void test_int8_threshold_and_empty_result() {
    const auto lb = ev::make_letterbox(1920, 1080, 640, 640);
    SyntheticHeads<std::int8_t> model(ev::TensorType::Int8, ev::TensorLayout::Nchw, -15, -40, -40, 0.05f);
    model.put(0, 30, 30, 2, 4, 15, -35);  // Exactly 0.25.
    model.put(0, 50, 30, 3, 4, 15, -36);  // Below 0.25.
    model.sums[0][30 * 80 + 30] = -36;    // Independent sum quantization can round the other way.
    model.scores[0][5 * 80 * 80 + 30 * 80 + 30] = -35;  // Tie keeps class 2.
    ev::YoloPostProcess decoder;
    std::vector<ev::Detection> out;
    ev::PostprocessCounts counts;
    expect(decoder.run(model.heads, lb, out, &counts) && out.size() == 1, "INT8 inclusive threshold failed");
    expect(counts.cells == 8400 && counts.after_score_sum == 2 && counts.after_confidence == 1 &&
               counts.before_nms == 1 && counts.after_nms == 1,
           "INT8 filter counters differ from the decoded cells");
    expect(out[0].class_id == 2 && near(out[0].score, 0.25f) && near(out[0].x1, 636) && near(out[0].y1, 216),
           "INT8 dequantization or DFL decode failed");
    model.scores[0][2 * 80 * 80 + 30 * 80 + 30] = -36;
    model.scores[0][5 * 80 * 80 + 30 * 80 + 30] = -36;
    expect(decoder.run(model.heads, lb, out) && out.empty(), "Expected empty result after suppressing all scores");

    for (auto& head : model.heads) {
        head.scores.scale = 0.001f;
        head.score_sum = {};
    }
    model.scores[0][0] = 127;
    expect(decoder.run(model.heads, lb, out) && out.empty(), "Saturated cutoff admitted an impossible INT8 score");
}

}  // namespace

int main() {
    try {
        test_float_decode_geometry_and_nms();
        test_float16_nhwc_and_rounded_resize();
        test_int8_threshold_and_empty_result();
    } catch (const std::exception& error) {
        std::cerr << "test_postprocess: " << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
