#!/usr/bin/env python3
"""Convert Rockchip split-head YOLOv8n / YOLOv8n-seg ONNX to RK3588 RKNN (FP16 + INT8)."""

import argparse
import hashlib
import json
import tempfile
from pathlib import Path
from typing import List


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def build_one(onnx_path: Path, output_path: Path, quant: bool, dataset_txt: Path = None,
              quant_algo: str = "normal", quant_type: str = "asymmetric_quantized-8") -> None:
    from rknn.api import RKNN

    rknn = RKNN(verbose=False)
    try:
        rc = rknn.config(
            mean_values=[[0, 0, 0]],
            std_values=[[255, 255, 255]],
            target_platform="rk3588",
            quantized_dtype=quant_type,
            quantized_algorithm=quant_algo,
            quantized_method="channel",
            optimization_level=3,
        )
        if rc != 0:
            raise RuntimeError(f"rknn.config failed: {rc}")
        rc = rknn.load_onnx(model=str(onnx_path))
        if rc != 0:
            raise RuntimeError(f"rknn.load_onnx failed: {rc}")
        if quant:
            rc = rknn.build(do_quantization=True, dataset=str(dataset_txt))
        else:
            rc = rknn.build(do_quantization=False)
        if rc != 0:
            raise RuntimeError(f"rknn.build failed: {rc}")
        output_path.parent.mkdir(parents=True, exist_ok=True)
        rc = rknn.export_rknn(str(output_path))
        if rc != 0:
            raise RuntimeError(f"rknn.export_rknn failed: {rc}")
    finally:
        rknn.release()


def prepare_calibration_images(out_dir: Path, count: int) -> List[Path]:
    """Generate deterministic diverse synthetic 640x640 RGB images if real COCO calibration
    images are not supplied (for quick smoke/bringup)."""
    import cv2
    import numpy as np

    out_dir.mkdir(parents=True, exist_ok=True)
    paths: List[Path] = []
    rng = np.random.default_rng(20261222)
    for i in range(count):
        bg = rng.integers(30, 220, size=(1, 1, 3), dtype=np.uint8)
        img = np.broadcast_to(bg, (640, 640, 3)).copy()
        for _ in range(rng.integers(3, 10)):
            c = tuple(int(v) for v in rng.integers(0, 256, size=3))
            x1, y1 = int(rng.integers(0, 500)), int(rng.integers(0, 500))
            w, h = int(rng.integers(40, 240)), int(rng.integers(40, 240))
            if rng.random() > 0.4:
                cv2.rectangle(img, (x1, y1), (min(639, x1 + w), min(639, y1 + h)), c, -1)
            else:
                cv2.circle(img, (x1 + w // 2, y1 + h // 2), min(w, h) // 2, c, -1)
        p = out_dir / f"calib_{i:03d}.jpg"
        cv2.imwrite(str(p), img)
        paths.append(p)
    return paths


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--onnx", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--name", type=str, required=True)
    parser.add_argument("--calib-list", type=Path, default=None)
    parser.add_argument("--synthetic-calib", type=int, default=0)
    parser.add_argument("--fp16-only", action="store_true")
    parser.add_argument("--i8-only", action="store_true")
    parser.add_argument("--manifest", type=Path, default=None)
    args = parser.parse_args()

    from importlib.metadata import version

    toolkit_ver = version("rknn-toolkit2")
    results = {
        "name": args.name,
        "toolkit_version": toolkit_ver,
        "target_platform": "rk3588",
        "onnx_sha256": sha256(args.onnx),
        "outputs": {},
    }

    with tempfile.TemporaryDirectory() as td:
        dataset_txt = None
        if not args.fp16_only:
            if args.calib_list is not None:
                base = args.calib_list.parent
                imgs = [str((base / line.strip()).resolve()) for line in args.calib_list.read_text().splitlines() if line.strip()]
                dataset_txt = Path(td) / "dataset.txt"
                dataset_txt.write_text("\n".join(imgs) + "\n")
                results["calibration_count"] = len(imgs)
                results["calibration_source"] = str(args.calib_list)
            elif args.synthetic_calib > 0:
                imgs = prepare_calibration_images(Path(td) / "synth", args.synthetic_calib)
                dataset_txt = Path(td) / "dataset.txt"
                dataset_txt.write_text("\n".join(str(p) for p in imgs) + "\n")
                results["calibration_count"] = len(imgs)
                results["calibration_source"] = "synthetic_deterministic"
            else:
                raise ValueError("Provide --calib-list or --synthetic-calib for INT8 export")

        if not args.i8_only:
            out_fp16 = args.out_dir / f"{args.name}_fp16.rknn"
            print(f"[export] Building {out_fp16} ...")
            build_one(args.onnx, out_fp16, quant=False)
            results["outputs"][out_fp16.name] = {"sha256": sha256(out_fp16), "bytes": out_fp16.stat().st_size}

        if not args.fp16_only:
            out_i8 = args.out_dir / f"{args.name}_i8.rknn"
            print(f"[export] Building {out_i8} ...")
            build_one(args.onnx, out_i8, quant=True, dataset_txt=dataset_txt)
            results["outputs"][out_i8.name] = {"sha256": sha256(out_i8), "bytes": out_i8.stat().st_size}

    print(json.dumps(results, indent=2))
    if args.manifest:
        args.manifest.parent.mkdir(parents=True, exist_ok=True)
        args.manifest.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
