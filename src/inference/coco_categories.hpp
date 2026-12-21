#pragma once

#include <array>
#include <cstddef>

namespace ev {

// Model classes follow COCO's 80 detection classes in category-ID order.
inline constexpr std::array<int, 80> coco_category_ids{
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    22, 23, 24, 25, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
    46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65,
    67, 70, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 84, 85, 86, 87, 88, 89, 90,
};

inline constexpr int coco_category_id(int class_id) {
    return class_id >= 0 && static_cast<std::size_t>(class_id) < coco_category_ids.size()
        ? coco_category_ids[static_cast<std::size_t>(class_id)] : 0;
}

}  // namespace ev
