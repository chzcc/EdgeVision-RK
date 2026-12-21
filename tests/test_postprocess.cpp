#include "inference/coco_categories.hpp"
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
    SyntheticHeads<float> fp32(ev::TensorType::Float32, ev::TensorLayout::Nhwc, -15.0f, 0.0f);
    fp32.put(0, 30, 30, 3, 4, 15.0f, 0.625f);
    for (auto& head : model.heads) {
        head.score_sum = {};
    }
    for (auto& head : fp32.heads) {
        head.score_sum = {};
    }
    ev::YoloPostProcess decoder;
    std::vector<ev::Detection> out;
    expect(decoder.run(model.heads, lb, out) && out.size() == 1, "Float16 NHWC decode failed");
    expect(out[0].class_id == 3 && near(out[0].score, 0.625f) && near(out[0].x1, 76.0f * 1100 / 367) &&
           near(out[0].x2, 140.0f * 1100 / 367) && near(out[0].y1, 636) && near(out[0].y2, 828),
           "Float16 value or per-axis rounded coordinate is incorrect");
    std::vector<ev::Detection> reference;
    expect(decoder.run(fp32.heads, lb, reference) && reference.size() == out.size(),
           "Float32 reference decode differs in count");
    const auto& a = out.front();
    const auto& b = reference.front();
    expect(a.class_id == b.class_id && a.score == b.score && a.x1 == b.x1 && a.y1 == b.y1 &&
               a.x2 == b.x2 && a.y2 == b.y2,
           "Equivalent Float16 and Float32 heads decoded differently");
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

void test_eval_low_confidence_quantized() {
    const auto geometry = ev::make_rgb_letterbox(641, 427, 640, 640);
    expect(geometry.resized_width == 640 && geometry.resized_height == 426 &&
           geometry.pad_x == 0 && geometry.pad_y == 107, "Incorrect odd RGB letterbox geometry");
    for (auto layout : {ev::TensorLayout::Nchw, ev::TensorLayout::Nhwc}) {
        SyntheticHeads<std::int8_t> model(ev::TensorType::Int8, layout, -15, -128, -100, 0.0005f);
        model.put(0, 30, 30, 11, 4, 15, -98);  // Exactly 0.001.
        model.put(0, 50, 30, 3, 4, 15, -99);
        model.sums[0][30 * 80 + 30] = -101;
        ev::YoloPostProcess decoder(0.001f, 0.7f, 300);
        std::vector<ev::Detection> out;
        expect(decoder.run(model.heads, geometry, out) && out.size() == 1,
               "Zero score-sum cutoff dropped an inclusive INT8 candidate");
        model.heads[0].score_sum.scale = 0.001f;
        expect(decoder.run(model.heads, geometry, out) && out.size() == 1,
               "Negative score-sum cutoff dropped an inclusive INT8 candidate");
        const auto& box = out.front();
        expect(ev::coco_category_id(box.class_id) == 13 && std::abs(box.score - 0.001f) < 1e-7f,
               "INT8 threshold or COCO mapping is incorrect");
        expect(near(box.x1, 212.0f * 641 / 640) && near(box.x2, 276.0f * 641 / 640) &&
               near(box.y1, 105.0f * 427 / 426) && near(box.y2, 169.0f * 427 / 426),
               "Inverse letterbox did not use original odd dimensions and rounded axis ratios");
    }
}

void test_rgb_letterbox_rga_offset() {
    const auto landscape = ev::make_rgb_letterbox(640, 637, 640, 640);
    const auto portrait = ev::make_rgb_letterbox(638, 640, 640, 640);
    expect(landscape.resized_height == 637 && landscape.pad_y == 0 &&
           portrait.resized_width == 638 && portrait.pad_x == 0,
           "RGA RGB letterbox must put a one-pixel leading pad on the trailing edge");
    expect(ev::make_letterbox(640, 637, 640, 640).pad_y == 1 &&
           ev::make_rgb_letterbox(640, 635, 640, 640).pad_y == 2,
           "RGB offset adjustment changed other letterbox geometry");
    SyntheticHeads<float> model(ev::TensorType::Float32, ev::TensorLayout::Nchw, -15.0f, 0.0f);
    model.put(0, 30, 30, 0, 4, 15.0f, 0.001f);
    ev::YoloPostProcess decoder(0.001f, 0.7f, 300);
    std::vector<ev::Detection> out;
    expect(decoder.run(model.heads, landscape, out) && out.size() == 1 &&
           near(out.front().x1, 212) && near(out.front().y1, 212),
           "RGB inverse letterbox must use the submitted RGA origin");
}

void test_eval_dense_candidates_and_max_det() {
    SyntheticHeads<float> model(ev::TensorType::Float32, ev::TensorLayout::Nchw, -15.0f, 0.0f);
    for (int head = 0; head < 3; ++head) {
        const int grid = 80 >> head;
        for (int y = 0; y < grid; ++y) {
            for (int x = 0; x < grid; ++x) {
                model.put(head, x, y, 0, 1, 15.0f, 0.001f);
            }
        }
    }
    model.put(0, 50, 50, 79, 1, 15.0f, 0.8f);
    const auto geometry = ev::make_letterbox(640, 640, 640, 640);
    ev::YoloPostProcess decoder(0.001f, 0.7f, 300);
    ev::PostprocessCounts counts;
    std::vector<ev::Detection> out;
    expect(decoder.run(model.heads, geometry, out, &counts) && out.size() == 300,
           "Dense grid must be capped at 300 detections");
    expect(counts.after_confidence == 8400 && counts.before_nms == 8400 && counts.after_nms == 300,
           "Unexpected low-confidence candidate or capped result counts");
    expect(ev::coco_category_id(out.front().class_id) == 90 && near(out[1].x1, 0) && near(out[2].x1, 4),
           "Score order, stable tie order or global truncation is incorrect");
    expect(ev::coco_category_id(0) == 1 && ev::coco_category_id(26) == 31 &&
           ev::coco_category_id(-1) == 0 && ev::coco_category_id(80) == 0, "Invalid COCO category mapping");
}

}  // namespace

int main() {
    try {
        test_float_decode_geometry_and_nms();
        test_float16_nhwc_and_rounded_resize();
        test_int8_threshold_and_empty_result();
        test_eval_low_confidence_quantized();
        test_rgb_letterbox_rga_offset();
        test_eval_dense_candidates_and_max_det();
    } catch (const std::exception& error) {
        std::cerr << "test_postprocess: " << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
