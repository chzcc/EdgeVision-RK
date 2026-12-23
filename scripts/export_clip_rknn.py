#!/usr/bin/env python3
"""M8 Part B: Convert CLIP-ViT-B/32 (clip_images.onnx & clip_text.onnx) to RK3588 RKNN.

Produces:
  - clip_images_fp16.rknn   (FP16 baseline)
  - clip_images_i8.rknn     (pure INT8 channel-quantized)
  - clip_images_hybrid.rknn (top sensitive ViT layers from accuracy_analysis pinned to FP16)
  - clip_text_fp16.rknn     (text encoder, [1, 20] token IDs)
And records full provenance + layer cosine sensitivity CSV in outputs/m8/.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

import cv2
import numpy as np


IMG_MEAN = [[0.48145466 * 255.0, 0.4578275 * 255.0, 0.40821073 * 255.0]]
IMG_STD = [[0.26862954 * 255.0, 0.26130258 * 255.0, 0.27577711 * 255.0]]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def prepare_calib_224(src_dir: Path, dst_dir: Path) -> Path:
    """Create 40 diverse 224x224 crops from the 20 coco_calib images (full + center crop)."""
    dst_dir.mkdir(parents=True, exist_ok=True)
    imgs = sorted(p for p in src_dir.glob("*.jpg"))
    paths = []
    for p in imgs:
        im = cv2.imread(str(p))
        if im is None:
            continue
        full = cv2.resize(im, (224, 224), interpolation=cv2.INTER_AREA)
        out1 = dst_dir / f"{p.stem}_full.jpg"
        cv2.imwrite(str(out1), full)
        paths.append(str(out1))

        h, w = im.shape[:2]
        side = min(h, w)
        y0, x0 = (h - side) // 2, (w - side) // 2
        crop = cv2.resize(im[y0:y0 + side, x0:x0 + side], (224, 224), interpolation=cv2.INTER_AREA)
        out2 = dst_dir / f"{p.stem}_crop.jpg"
        cv2.imwrite(str(out2), crop)
        paths.append(str(out2))

    list_path = dst_dir / "calib_224.txt"
    list_path.write_text("\n".join(paths) + "\n")
    return list_path


def parse_sensitive_layers(error_file: Path, top_k: int = 24):
    """Parse RKNN accuracy_analysis error_analysis.txt and return lowest-cosine layer outputs."""
    if not error_file.exists():
        return []
    rows = []
    for line in error_file.read_text(errors="replace").splitlines():
        m = re.match(r"^\s*(\S+)\s+([-0-9.eE]+)\s+([-0-9.eE]+)", line)
        if not m:
            continue
        name = m.group(1)
        if name.startswith("[") or name in ("layer_name", "---"):
            continue
        try:
            sim = float(m.group(2))
        except ValueError:
            continue
        if name.startswith("/"):
            rows.append((sim, name))
    rows.sort(key=lambda x: x[0])
    return rows[:top_k]


def build_clip_text(onnx_path: Path, out_path: Path) -> None:
    from rknn.api import RKNN

    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(target_platform="rk3588", optimization_level=3) == 0
        assert rknn.load_onnx(model=str(onnx_path), inputs=["input_ids"], input_size_list=[[1, 20]]) == 0
        assert rknn.build(do_quantization=False) == 0
        assert rknn.export_rknn(str(out_path)) == 0
    finally:
        rknn.release()


def build_clip_image_fp16(onnx_path: Path, out_path: Path) -> None:
    from rknn.api import RKNN

    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(target_platform="rk3588", mean_values=IMG_MEAN, std_values=IMG_STD,
                           optimization_level=3) == 0
        assert rknn.load_onnx(model=str(onnx_path), inputs=["pixel_values"], input_size_list=[[1, 3, 224, 224]]) == 0
        assert rknn.build(do_quantization=False) == 0
        assert rknn.export_rknn(str(out_path)) == 0
    finally:
        rknn.release()


def build_clip_image_i8_and_analyze(onnx_path: Path, out_path: Path, calib_txt: Path,
                                    sample_jpg: Path, analysis_dir: Path) -> list:
    from rknn.api import RKNN

    analysis_dir.mkdir(parents=True, exist_ok=True)
    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(target_platform="rk3588", mean_values=IMG_MEAN, std_values=IMG_STD,
                           quantized_dtype="asymmetric_quantized-8", quantized_algorithm="normal",
                           quantized_method="channel", optimization_level=3) == 0
        assert rknn.load_onnx(model=str(onnx_path), inputs=["pixel_values"], input_size_list=[[1, 3, 224, 224]]) == 0
        assert rknn.build(do_quantization=True, dataset=str(calib_txt)) == 0
        assert rknn.export_rknn(str(out_path)) == 0
        try:
            rknn.accuracy_analysis(inputs=[str(sample_jpg)], output_dir=str(analysis_dir))
        except Exception as e:
            print(f"[clip] accuracy_analysis skipped/failed: {e}")
    finally:
        rknn.release()
    return parse_sensitive_layers(analysis_dir / "error_analysis.txt", top_k=24)


def build_clip_image_hybrid(onnx_path: Path, out_path: Path, calib_txt: Path,
                            work_dir: Path, sensitive_layers: list) -> list:
    from rknn.api import RKNN

    work_dir.mkdir(parents=True, exist_ok=True)
    stem = onnx_path.stem
    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(target_platform="rk3588", mean_values=IMG_MEAN, std_values=IMG_STD,
                           quantized_dtype="asymmetric_quantized-8", quantized_algorithm="normal",
                           quantized_method="channel", optimization_level=3) == 0
        assert rknn.load_onnx(model=str(onnx_path), inputs=["pixel_values"], input_size_list=[[1, 3, 224, 224]]) == 0
        assert rknn.hybrid_quantization_step1(dataset=str(calib_txt), proposal=False) == 0
    finally:
        rknn.release()

    cwd_cfg = Path(f"{stem}.quantization.cfg")
    cwd_model = Path(f"{stem}.model")
    cwd_data = Path(f"{stem}.data")
    text = cwd_cfg.read_text()

    # Collect valid tensor names present in the cfg
    cfg_names = set()
    for line in text.splitlines():
        for m in re.findall(r"(/[^\s:'\"]+)", line):
            cfg_names.add(m)

    # Pin sensitive ViT layers (LayerNorm, GELU, Softmax, MatMul, patch Conv)
    pinned = []
    for sim, name in sensitive_layers:
        if name in cfg_names and name not in pinned and len(pinned) < 20:
            pinned.append(name)

    if len(pinned) < 6:
        # Deterministic fallback: pin all LayerNorm / Softmax / final projection / patch Conv tensors found
        for line in text.splitlines():
            if any(k in line for k in ("LayerNorm", "layer_norm", "Softmax", "softmax", "visual_projection", "patch_embedding", "gelu", "GELU")):
                for m in re.findall(r"(/[^\s:'\"]+_output_0)", line):
                    if m not in pinned:
                        pinned.append(m)
                        if len(pinned) >= 24:
                            break
            if len(pinned) >= 24:
                break

    print(f"[clip-hybrid] Pinning {len(pinned)} ViT layers to float16")
    out_lines = []
    inserted = False
    for line in text.splitlines():
        if line.strip().startswith("custom_quantize_layers:"):
            out_lines.append("custom_quantize_layers:")
            for layer in pinned:
                out_lines.append(f"    {layer}: float16")
            inserted = True
        else:
            out_lines.append(line)
    if not inserted:
        out_lines.append("custom_quantize_layers:")
        for layer in pinned:
            out_lines.append(f"    {layer}: float16")

    cfg_path = work_dir / f"{stem}.quantization.cfg"
    model_path = work_dir / f"{stem}.model"
    data_path = work_dir / f"{stem}.data"
    cfg_path.write_text("\n".join(out_lines) + "\n")
    cwd_model.replace(model_path)
    cwd_data.replace(data_path)
    cwd_cfg.unlink()

    rknn2 = RKNN(verbose=False)
    try:
        assert rknn2.config(target_platform="rk3588", mean_values=IMG_MEAN, std_values=IMG_STD,
                            quantized_dtype="asymmetric_quantized-8", quantized_algorithm="normal",
                            quantized_method="channel", optimization_level=3) == 0
        assert rknn2.hybrid_quantization_step2(
            model_input=str(model_path),
            data_input=str(data_path),
            model_quantization_cfg=str(cfg_path),
        ) == 0
        assert rknn2.export_rknn(str(out_path)) == 0
    finally:
        rknn2.release()
    return pinned


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--img-onnx", type=Path, required=True)
    parser.add_argument("--txt-onnx", type=Path, required=True)
    parser.add_argument("--calib-src", type=Path, required=True)
    parser.add_argument("--calib-dst", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--analysis-dir", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()

    calib_txt = prepare_calib_224(args.calib_src, args.calib_dst)
    first_img = Path(calib_txt.read_text().splitlines()[0])
    print(f"[clip] Prepared {len(calib_txt.read_text().splitlines())} 224x224 calibration images")

    out_txt = args.out_dir / "clip_text_fp16.rknn"
    out_fp16 = args.out_dir / "clip_images_fp16.rknn"
    out_i8 = args.out_dir / "clip_images_i8.rknn"
    out_hyb = args.out_dir / "clip_images_hybrid.rknn"

    if not out_txt.exists():
        print("[clip] Building clip_text_fp16.rknn ...")
        build_clip_text(args.txt_onnx, out_txt)
    if not out_fp16.exists():
        print("[clip] Building clip_images_fp16.rknn ...")
        build_clip_image_fp16(args.img_onnx, out_fp16)

    print("[clip] Building clip_images_i8.rknn + accuracy_analysis ...")
    sensitive = build_clip_image_i8_and_analyze(args.img_onnx, out_i8, calib_txt, first_img, args.analysis_dir)
    print("[clip] Top sensitive ViT layers:", sensitive[:10])

    print("[clip] Building clip_images_hybrid.rknn ...")
    pinned = []
    hybrid_err = None
    try:
        pinned = build_clip_image_hybrid(args.img_onnx, out_hyb, calib_txt, args.analysis_dir / "_hyb_work", sensitive)
    except Exception as e:
        hybrid_err = str(e)
        print(f"[clip] Hybrid build failed: {e}")

    manifest = {
        "toolkit_version": "2.3.2",
        "target_platform": "rk3588",
        "img_onnx_sha256": sha256(args.img_onnx),
        "txt_onnx_sha256": sha256(args.txt_onnx),
        "calib_count": len(calib_txt.read_text().splitlines()),
        "sensitive_layers_top24": [{"layer": n, "cosine": s} for s, n in sensitive],
        "hybrid_pinned_layers": pinned,
        "hybrid_error": hybrid_err,
        "outputs": {},
    }
    for p in (out_txt, out_fp16, out_i8, out_hyb):
        if p.exists():
            manifest["outputs"][p.name] = {"sha256": sha256(p), "bytes": p.stat().st_size}

    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
