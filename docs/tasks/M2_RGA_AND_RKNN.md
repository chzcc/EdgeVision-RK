# 任务书 M2：RGA 硬件预处理与 RKNN 单核 C++ 推理闭环（鲁班猫 4）

> **状态**：实机验收和 R1–R4 修正复测已完成，待架构复核（M0、M1 均已评审通过）  
> **预计耗时**：7–10 天  
> **执行主节点**：鲁班猫 4（RK3588S，`192.168.10.2` / `192.168.1.135`）  
> **测试数据来源**：鲁班猫 1N（IMX415）实拍 `1920x1080 NV12` 样帧（含人/键盘/显示器/水杯等常见 COCO 目标）

---

## 1. 任务目标

1. 补齐鲁班猫 4 的 RKNN C API 头文件（与板端 `/lib/librknnrt.so` 版本匹配），并导出 **YOLOv8n** 的 **FP16** 与 **INT8（带校准集）** 两个 RK3588 `.rknn` 模型。
2. 在 `src/preprocess/` 实现基于瑞芯微 **`librga`（im2d API）** 的 `RgaProcessor`，实现 `1920x1080 NV12 → 640x640 RGB888` 的硬件 **Letterbox**（保持纵横比 + 114 灰边填充），同时兼容虚拟地址与 DMABUF fd 输入。
3. 在 `src/inference/` 实现纯 C++17 的 **`RknnDetector`**（RAII 封装 `rknn_context`，支持指定 `core_mask` 为 M3 三核池做准备）与 **`YoloPostProcess`**（支持 INT8/FP16 输出解码、Letterbox 坐标还原、Class-aware NMS），并编写离线单元测试 `tests/test_postprocess.cpp`。
4. 构建演示与基准工具 `ev_infer_demo`，在鲁班猫 4 上实测并把真实数据填入 `docs/BENCHMARK_TEMPLATE.md`：
   * **OpenCV CPU vs RGA 硬件预处理**耗时与 CPU 占用对比；
   * **YOLOv8n FP16 vs INT8** 单核推理耗时、后处理耗时与检测效果对比。

---

## 2. 接口契约与设计要求

### 2.1 头文件与模型准备
* 在 `third_party/rknn/include/` 放入与鲁班猫 4 上 `/lib/librknnrt.so` 匹配的 `rknn_api.h`（通过 `rknn_query(RKNN_QUERY_SDK_VERSION)` 确认 runtime 版本一致，记录版本号到 `docs/ENV_REPORT.md`）。
* 在 `scripts/` 提供可复现的模型转换脚本（如 `scripts/export_yolov8_rknn.py`），生成：
  * `models/yolov8n_fp16.rknn`（建议 `.rknn` 大文件加入 `.gitignore`，在文档中写清转换命令与校验哈希）
  * `models/yolov8n_i8.rknn`（使用 ≥ 20 张真实场景/COCO 图片作为校准集进行 PTQ 量化）
  * **注意**：优先采用瑞芯微官方 `rknn_model_zoo` 推荐的 YOLOv8 导出结构（将 DFL / 3 个检测头输出分离，避免 NPU 上跑低效算子或量化严重掉点）。

### 2.2 `src/preprocess/rga_processor.hpp` & `.cpp`
* 定义 Letterbox 元数据，供后处理反算原图坐标：
  ```cpp
  namespace ev {
  struct LetterboxInfo {
      int src_width = 0;
      int src_height = 0;
      int dst_width = 640;
      int dst_height = 640;
      float scale = 1.0f;
      int pad_x = 0;
      int pad_y = 0;
  };
  }  // namespace ev
  ```
* 类 `ev::RgaProcessor`：
  * `bool letterbox_nv12_to_rgb(const FrameBuffer& src, std::uint8_t* dst_rgb, int dst_w, int dst_h, LetterboxInfo& info, std::uint8_t pad_value = 114);`
  * 要求：
    * 若 `src.dma_fd >= 0` 优先使用 `wrapbuffer_fd_t`（兼顾步长 `hor_stride`/`ver_stride`），否则使用 `wrapbuffer_virtualaddr_t`；
    * 先将目标缓冲填充 `pad_value`（或用 RGA `imfill`），再将 `NV12` 缩放+转 `RGB888` 贴入目标居中区域（注意对齐要求，若 RGA 对齐报错需妥善处理对齐尺寸并记录日志）；
    * 严禁在热路径中每帧 `malloc/free`。

### 2.3 `src/inference/detection.hpp` & `yolo_postprocess.hpp/.cpp`
* 定义检测结果：
  ```cpp
  namespace ev {
  struct Detection {
      float x1 = 0.0f;
      float y1 = 0.0f;
      float x2 = 0.0f;
      float y2 = 0.0f;
      float score = 0.0f;
      int class_id = -1;
  };
  }  // namespace ev
  ```
* 实现纯 C++17 `yolo_postprocess`：
  * 支持 INT8（利用 `zp` 和 `scale` 反量化，先做整数阈值过滤再反量化，避免对 8400 个无效框全部做浮点运算）与 FP16/FP32 输出；
  * 实现 Class-aware NMS（可配置 `conf_threshold`、`nms_threshold`）；
  * 根据 `LetterboxInfo` 将坐标还原并 clamp 到 `[0, src_width] x [0, src_height]`。
* 单元测试 `tests/test_postprocess.cpp`：不依赖 NPU 硬件，构造合成张量/框验证：
  1. Letterbox 坐标正反变换精度；
  2. NMS 抑制重叠框、保留不同类别重叠框；
  3. 边界 clamp 与空结果处理。

### 2.4 `src/inference/rknn_detector.hpp` & `.cpp`
* 配置结构体 `ev::RknnDetectorConfig`：
  * `std::string model_path;`
  * `int core_mask = 0;`（映射为 `RKNN_NPU_CORE_AUTO / 0 / 1 / 2`，为 M3 3核池预留）
  * `float conf_threshold = 0.25f;`
  * `float nms_threshold = 0.45f;`
* 类 `ev::RknnDetector`（禁用拷贝，RAII 管理 `rknn_context` 及可选零拷贝内存 `rknn_tensor_mem*`）：
  * `bool init()`：加载模型、`rknn_init`、设置 `rknn_set_core_mask`、查询 SDK 版本与输入输出张量属性（尺寸、类型、`zp`/`scale`、是否 NHWC RGB888 UINT8 输入）。
  * `bool infer(const std::uint8_t* rgb_input, std::size_t input_size, const LetterboxInfo& lb, std::vector<Detection>& out, InferTimings* timings = nullptr)`：执行单次推理 + 后处理，并输出分段耗时（`infer_ms`、`postprocess_ms`）。

### 2.5 CMake 与演示/基准工具 (`src/inference/infer_demo.cpp`)
* `CMakeLists.txt`：
  * 新增选项 `option(EV_BUILD_RK3588 "Build RK3588 RGA + RKNN modules" OFF)`（在鲁班猫 4 上设为 `ON`，保证鲁班猫 1N 和主机仍可无痛编译通用与采集模块）。
  * 新增静态库 `ev_preprocess`（链接 `librga`）、`ev_inference`（链接 `librknnrt`），以及可执行程序 `ev_infer_demo`。
  * 新增 `test_postprocess` 到 CTest（纯 C++，两块板都能跑）。
* `ev_infer_demo` 支持：
  * `--model <path.rknn> --input <1080p.nv12> --width 1920 --height 1080 --loops 200 --save <out.jpg> --bench-cpu-preprocess`
  * 输出：RGA 预处理平均耗时（以及 `--bench-cpu-preprocess` 开启时的 OpenCV CPU 对照耗时）、RKNN 单核推理平均耗时、后处理平均耗时、检测到的目标列表，并将画好框的 JPG 保存验证。

---

## 3. 验收标准（Definition of Done）

1. **构建与单测**：
   * 鲁班猫 4 开启 `EV_BUILD_RK3588=ON`、`EV_BUILD_TESTS=ON` 编译 **0 警告**，`ctest`（`common`、`queue`、`postprocess`）3/3 全通过（ASan 下单测 0 报错）。
   * 鲁班猫 1N（`EV_BUILD_RK3588=OFF`）编译不受破坏。
2. **实机端到端检测验图**：
   * 使用鲁班猫 1N IMX415 实拍的含常见目标 `1920x1080 NV12` 帧，在鲁班猫 4 上分别跑通 `yolov8n_fp16.rknn` 与 `yolov8n_i8.rknn`，生成的带框 JPG 类别与框位置准确，无偏移或畸变。
3. **量化 Benchmark 入库**：
   * 在 `docs/BENCHMARK_TEMPLATE.md` 中真实填写：
     * 第 2 节：OpenCV CPU vs RGA 硬件预处理耗时与 CPU 占用对比（200~500 帧平均）；
     * 第 3 节：FP16 单核 vs INT8 单核的推理耗时、后处理耗时、吞吐与效果对比。
4. **学习沉淀**：请 Codex 在交付时简短解释两点：① 为什么 RKNN INT8 后处理要先做整数阈值比较再反量化；② RGA 硬件处理中 `hor_stride`/`ver_stride` 16 字节对齐为什么容易导致花屏及代码里是怎么规避的。

## 4. 模型转换与板端复验命令

验收使用 Linux x86_64、Python 3.10、`libgomp1` 和与板端 Runtime 1.5.0 匹配的 Toolkit2 `1.5.0+1fa95b5c`。下列命令使用 Rockchip 官方分头 ONNX 和 Model Zoo 固定版本的 20 张 COCO 校准图。转换脚本对校准图做与推理一致的尺寸和灰边预处理，检查图像内容去重及 ONNX 张量形状，并将实际输入、校准图和两份模型的 SHA-256 写入 `models/yolov8n_manifest.json`。

```bash
mkdir -p models/.cache/subset
wheel=rknn_toolkit2-1.5.0+1fa95b5c-cp310-cp310-linux_x86_64.whl
curl -fL -o "models/.cache/$wheel" "https://raw.githubusercontent.com/airockchip/rknn-toolkit2/v1.5.0/packages/$wheel"
printf '%s  %s\n' 1865573e6c5f3b794121f9ba9f3d0fe8865911ce75a00c14fc89932d022ce4ab "models/.cache/$wheel" | sha256sum -c -
python -m pip install --no-deps "models/.cache/$wheel" fast-histogram==0.11 flatbuffers==2.0 \
  numpy==1.23.4 onnx==1.13.1 onnxoptimizer==0.3.8 onnxruntime==1.14.1 \
  opencv-python-headless==4.5.5.64 protobuf==3.20.3 psutil==5.9.0 ruamel.yaml==0.17.21 \
  scipy==1.9.3 tqdm==4.64.1
python -m pip install requests==2.28.1 packaging==26.3 coloredlogs==15.0.1 \
  sympy==1.14.0 typing-extensions==4.16.0 ruamel.yaml.clib==0.2.15
zoo=https://raw.githubusercontent.com/airockchip/rknn_model_zoo/837db8e992815ff8647eadb709f07067f4bc3a71
curl -fL -o models/yolov8n.onnx https://ftrg.zbox.filez.com/v2/delivery/data/95f00b0fc900458ba134f8b180b3f7a1/examples/yolov8/yolov8n.onnx
printf '%s  %s\n' 0c8716701f471067932b797eeb67c8e5db47c693c2557c881d7679ec12e21bc5 models/yolov8n.onnx | sha256sum -c -
curl -fL -o models/.cache/coco_subset_20.txt "$zoo/datasets/COCO/coco_subset_20.txt"
while IFS= read -r image || [ -n "$image" ]; do
  image=${image##*/}
  curl -fL -o "models/.cache/subset/$image" "$zoo/datasets/COCO/subset/$image" || exit 1
done < models/.cache/coco_subset_20.txt
OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 python scripts/export_yolov8_rknn.py --toolkit-version 1.5.0+1fa95b5c \
  --onnx models/yolov8n.onnx --calibration-list models/.cache/coco_subset_20.txt
sha256sum models/yolov8n_fp16.rknn models/yolov8n_i8.rknn
```

以下是鲁班猫 4 验收使用的模型产物摘要。同配置复跑已成功，两份二进制的摘要均有变化，每次以该次生成的 manifest 校验产物。INT8 转换器报告权重离群值，这一场景的检测差异记录在基准表第 3 节。

| 模型 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `yolov8n_fp16.rknn` | 8,028,498 | `657da048570c3304db7d19c059dcf5538677694d7565642045fc3b4b169656e6` |
| `yolov8n_i8.rknn` | 3,782,484 | `7500556ac2328af49feebe8e167929389e1841e63cda9a7ba0721804bc3a07d8` |

在 RK3588S 构建时需要板端的 `librga`、`librknnrt` 及 OpenCV `core`、`imgproc`、`imgcodecs` 开发文件。两板各使用以下配置运行全套单测。鲁班猫 4 设 `rk3588=ON`，1N 设 `rk3588=OFF`。

```bash
cmake -S . -B build-asan -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_FLAGS=-Werror \
  -DEV_BUILD_RK3588="$rk3588" -DEV_BUILD_TESTS=ON -DEV_ENABLE_ASAN=ON
cmake --build build-asan --parallel
(cd build-asan && ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 ctest --output-on-failure)
```

使用 1N 实拍且含 COCO 目标的 `m2_sample.nv12`，在鲁班猫 4 的 Release 构建测量。`--core-mask 1` 是 SDK 的 `CORE_0` 位掩码，`2` 和 `4` 分别指 `CORE_1` 和 `CORE_2`。演示默认将 RKNN 分配的 DMA-BUF 绑定为输入并交给 RGA 直接写入。`--input-dmabuf` 也让 NV12 源使用 fd。`--copy-rknn-input` 用于对照测量 Runtime 的逐帧输入提交开销。

```bash
cmake -S . -B build-release -DCMAKE_BUILD_TYPE=Release -DEV_BUILD_RK3588=ON
cmake --build build-release --parallel
mkdir -p results
for precision in fp16 i8; do
  ./build-release/ev_infer_demo --model "models/yolov8n_$precision.rknn" \
    --input m2_sample.nv12 --width 1920 --height 1080 --loops 500 --core-mask 1 \
    --input-dmabuf --save "results/$precision.jpg" --bench-cpu-preprocess
done
./build-release/ev_infer_demo --model models/yolov8n_fp16.rknn \
  --input m2_sample.nv12 --width 1920 --height 1080 --loops 500 --core-mask 1 \
  --input-dmabuf --copy-rknn-input
```

2026-12-02 的双板构建、ASan 和 SDK 查询见[环境报告](../ENV_REPORT.md)。500 次循环的性能和检测效果见[基准记录](../BENCHMARK_TEMPLATE.md)。
