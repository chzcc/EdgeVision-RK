#!/usr/bin/env python3
"""Convert Rockchip's split-head YOLOv8n to FP16 and INT8 RK3588 models."""

# 校验分头 ONNX，准备 INT8 校准图，并导出模型及 SHA-256 清单。
import argparse
import hashlib
import json
import tempfile
from importlib.metadata import version
from pathlib import Path

INPUT_SIZE = 640
MIN_CALIBRATION_IMAGES = 20


# 分块读取文件，返回用于内容去重和产物校验的 SHA-256 哈希。
def sha256(path: Path) -> str:
    """Return the SHA-256 of a file."""
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


# 检查 ONNX 的输入尺寸和分头输出形状是否符合板端解码器的要求。
def validate_onnx(path: Path) -> None:
    """Check the static model interface consumed by the C++ decoder."""
    import onnx

    model = onnx.load(path)

    # 将 ONNX 张量的静态维度提取为整数元组，便于比较。
    def shape(tensor: onnx.ValueInfoProto) -> tuple[int, ...]:
        return tuple(dim.dim_value for dim in tensor.type.tensor_type.shape.dim)

    # 每个尺度包含 64 个框回归通道、80 个类别分数通道和可选的分数和。
    expected = [(1, channels, grid, grid) for grid in (80, 40, 20) for channels in (64, 80, 1)]
    boxes_and_scores = [tensor for tensor in expected if tensor[1] != 1]
    actual = sorted(shape(tensor) for tensor in model.graph.output)
    if [shape(tensor) for tensor in model.graph.input] != [(1, 3, INPUT_SIZE, INPUT_SIZE)] or actual not in (
        sorted(expected), sorted(boxes_and_scores)
    ):
        raise ValueError("Expected Rockchip YOLOv8n ONNX with a 640×640 input and 6 or 9 split-head outputs")


# 检查校准图并完成 Letterbox 预处理，返回 Toolkit 校准清单和原图哈希。
def prepare_calibration(list_path: Path, staging: Path) -> tuple[Path, list[str]]:
    """Letterbox unique source images and return a Toolkit dataset list and input hashes."""
    import cv2
    import numpy as np

    image_hashes: list[str] = []
    entries: list[str] = []
    for line in list_path.read_text(encoding="utf-8-sig").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        image_path = (list_path.parent / line.strip()).resolve(strict=True)
        # 按文件内容去重，同一张图换文件名也只应参与一次校准。
        digest = sha256(image_path)
        if digest in image_hashes:
            raise ValueError(f"Duplicate calibration image content: {image_path}")
        image = cv2.imdecode(np.fromfile(image_path, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError(f"Cannot decode calibration image: {image_path}")
        # 保持长宽比，居中放入 640×640 画布，沿用板端的 114 灰边。
        height, width = image.shape[:2]
        scale = INPUT_SIZE / max(width, height)
        resized_width = max(1, int(width * scale + 0.5))
        resized_height = max(1, int(height * scale + 0.5))
        left = (INPUT_SIZE - resized_width) // 2
        top = (INPUT_SIZE - resized_height) // 2
        resized = cv2.resize(image, (resized_width, resized_height), interpolation=cv2.INTER_LINEAR)
        canvas = np.full((INPUT_SIZE, INPUT_SIZE, 3), 114, dtype=np.uint8)
        canvas[top:top + resized_height, left:left + resized_width] = resized
        prepared = staging / f"{len(entries):04d}.png"
        if not cv2.imwrite(str(prepared), canvas):
            raise OSError(f"Cannot write calibration image: {prepared}")
        entries.append(str(prepared))
        image_hashes.append(digest)

    if len(entries) < MIN_CALIBRATION_IMAGES:
        raise ValueError(f"At least {MIN_CALIBRATION_IMAGES} calibration images are required, got {len(entries)}")
    dataset = staging / "calibration.txt"
    dataset.write_text("\n".join(entries) + "\n", encoding="utf-8")
    return dataset, image_hashes


# 使用 Toolkit 为 RK3588 构建单份模型，有校准集时执行 INT8 量化，否则导出 FP16。
def convert(onnx_path: Path, output: Path, dataset: Path | None) -> None:
    """Build one model with the Toolkit and release its resources."""
    from rknn.api import RKNN

    # 将 Toolkit 的非零返回码转成带操作名称的异常。
    def check(status: int, operation: str) -> None:
        if status != 0:
            raise RuntimeError(f"RKNN {operation} failed with status {status}")

    rknn = RKNN(verbose=False)
    try:
        # 将 /255 归一化写入模型配置，板端可直接提交 RGB888 字节。
        check(rknn.config(mean_values=[[0, 0, 0]], std_values=[[255, 255, 255]],
                          target_platform="rk3588"), "config")
        check(rknn.load_onnx(model=str(onnx_path)), "load_onnx")
        if dataset is None:
            check(rknn.build(do_quantization=False), "FP16 build")
        else:
            check(rknn.build(do_quantization=True, dataset=str(dataset)), "INT8 PTQ build")
        check(rknn.export_rknn(str(output)), f"export {output.name}")
    finally:
        rknn.release()


# 解析参数并核对 Toolkit 版本，组织两份模型的导出与校验清单生成。
def main() -> None:
    """Validate inputs, export both variants, and record model provenance."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--onnx", type=Path, required=True)
    parser.add_argument("--calibration-list", type=Path, required=True,
                        help="One image path per line, resolved relative to the list")
    parser.add_argument("--out-dir", type=Path, default=Path("models"))
    parser.add_argument("--toolkit-version", default="1.5.0+1fa95b5c")
    args = parser.parse_args()

    try:
        toolkit_version = version("rknn-toolkit2")
        if toolkit_version != args.toolkit_version:
            raise ValueError(f"Found RKNN Toolkit2 {toolkit_version}, expected {args.toolkit_version}")
        validate_onnx(args.onnx)
        args.out_dir.mkdir(parents=True, exist_ok=True)
        names = ("yolov8n_fp16.rknn", "yolov8n_i8.rknn")
        # 两份模型先在临时目录生成，计算哈希后再替换正式产物。
        with tempfile.TemporaryDirectory(prefix="ev-m2-", dir=args.out_dir.resolve()) as temp_dir:
            staging = Path(temp_dir)
            dataset, image_hashes = prepare_calibration(args.calibration_list, staging)
            convert(args.onnx.resolve(), staging / names[0], None)
            convert(args.onnx.resolve(), staging / names[1], dataset)
            manifest = {
                "target_platform": "rk3588",
                "toolkit_version": toolkit_version,
                "onnx_sha256": sha256(args.onnx),
                "calibration_count": len(image_hashes),
                "calibration_sha256": image_hashes,
                "model_sha256": {name: sha256(staging / name) for name in names},
            }
            report = "yolov8n_manifest.json"
            (staging / report).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
            for name in (*names, report):
                (staging / name).replace(args.out_dir / name)
    except (OSError, RuntimeError, ValueError) as exc:
        parser.exit(1, f"Model export failed: {exc}\n")


if __name__ == "__main__":
    main()
