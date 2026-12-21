#!/usr/bin/env python3
"""Evaluate the Rockchip split-head YOLOv8n ONNX model on the CPU."""

import argparse
import math
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
import onnxruntime as ort

from m6_eval_common import COCO_CATEGORY_IDS, file_sha256, image_list, write_json

SIZE = 640
STRIDES = (8, 16, 32)
BINS = np.arange(16, dtype=np.float32)


def preprocess(path: Path) -> tuple[np.ndarray, tuple[int, int, int, int, int, int]]:
    """Mirror the RGB visible rectangle, resize geometry and padding in RgaProcessor."""
    bgr = cv2.imread(str(path), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
    if bgr is None:
        raise ValueError(f"Could not decode {path}")
    height, width = bgr.shape[:2]
    scale = min(SIZE / width, SIZE / height)
    resized_w = min(SIZE, max(1, math.floor(width * scale + 0.5)))
    resized_h = min(SIZE, max(1, math.floor(height * scale + 0.5)))
    left, top = (SIZE - resized_w) // 2, (SIZE - resized_h) // 2
    # The RGB RGA path submits offsets of zero or at least two pixels.
    if left == 1:
        left = 0
    if top == 1:
        top = 0
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    resized = cv2.resize(rgb, (resized_w, resized_h), interpolation=cv2.INTER_LINEAR)
    canvas = np.full((SIZE, SIZE, 3), 114, dtype=np.uint8)
    canvas[top:top + resized_h, left:left + resized_w] = resized
    tensor = np.ascontiguousarray(canvas.transpose(2, 0, 1)[None], dtype=np.float32)
    tensor /= np.float32(255)
    return tensor, (width, height, resized_w, resized_h, left, top)


def nms(boxes: np.ndarray, classes: np.ndarray, scores: np.ndarray, threshold: float, limit: int) -> np.ndarray:
    """Apply stable score order and class-aware suppression on clipped xyxy boxes."""
    order = np.argsort(-scores, kind="stable")
    areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    kept = []
    while order.size:
        first, rest = order[0], order[1:]
        kept.append(first)
        if limit and len(kept) == limit:
            break
        same = classes[rest] == classes[first]
        peers = rest[same]
        first_box = boxes[first]
        overlap = np.minimum(first_box[2:], boxes[peers, 2:]) - np.maximum(first_box[:2], boxes[peers, :2])
        intersection = np.maximum(overlap, np.float32(0)).prod(axis=1)
        iou = intersection / (areas[first] + areas[peers] - intersection)
        same[same] = iou > threshold
        order = rest[~same]
    return np.array(kept, dtype=np.intp)


def postprocess(
    outputs: list[np.ndarray],
    geometry: tuple[int, int, int, int, int, int],
    conf: float,
    nms_threshold: float,
    max_det: int,
) -> list[tuple[int, np.ndarray, float]]:
    """Decode top-1 scores and DFL, undo letterbox, then run class-aware NMS."""
    width, height, resized_w, resized_h, left, top = geometry
    heads = {}
    for output in outputs:
        if output.ndim != 4 or output.shape[0] != 1 or output.shape[2] != output.shape[3]:
            raise ValueError(f"Unsupported ONNX output shape {output.shape}")
        key = (output.shape[2], output.shape[1])
        if key in heads:
            raise ValueError(f"Duplicate ONNX head {key}")
        heads[key] = output[0].reshape(output.shape[1], -1)

    all_boxes, all_classes, all_scores = [], [], []
    for stride in STRIDES:
        grid = SIZE // stride
        boxes = heads.pop((grid, 64))
        scores = heads.pop((grid, 80))
        sums = heads.pop((grid, 1), None)
        classes = np.argmax(np.where(np.isfinite(scores), scores, -np.inf), axis=0)
        best = scores[classes, np.arange(classes.size)]
        valid = np.isfinite(best) & (best >= np.float32(conf))
        if sums is not None and conf > 0:
            valid &= ~(sums[0] < np.float32(conf))
        cells = np.flatnonzero(valid)
        logits = boxes[:, cells].T.reshape(-1, 4, 16)
        finite = np.isfinite(logits).all(axis=(1, 2))
        if not finite.all():
            cells = cells[finite]
            logits = logits[finite]
        weights = np.exp(logits - logits.max(axis=2, keepdims=True))
        distance = (weights * BINS).sum(axis=2) / weights.sum(axis=2)
        x = (cells % grid).astype(np.float32) + np.float32(0.5)
        y = (cells // grid).astype(np.float32) + np.float32(0.5)
        decoded = (np.column_stack((x, y, x, y)) + distance * np.array([-1, -1, 1, 1], np.float32)) * stride
        decoded -= np.array([left, top, left, top], np.float32)
        decoded /= np.array([resized_w / width, resized_h / height] * 2, np.float32)
        np.clip(decoded, 0, np.array([width, height] * 2, np.float32), out=decoded)
        area_ok = (decoded[:, 0] < decoded[:, 2]) & (decoded[:, 1] < decoded[:, 3])
        all_boxes.append(decoded[area_ok])
        all_classes.append(classes[cells][area_ok])
        all_scores.append(best[cells][area_ok])
    if heads:
        raise ValueError(f"Unexpected ONNX heads {list(heads)}")
    boxes = np.concatenate(all_boxes)
    classes = np.concatenate(all_classes)
    scores = np.concatenate(all_scores)
    indices = nms(boxes, classes, scores, np.float32(nms_threshold), max_det)
    boxes[:, 2:] -= boxes[:, :2]
    return [(COCO_CATEGORY_IDS[classes[i]], boxes[i], float(scores[i])) for i in indices]


def summarize(values: list[float]) -> dict[str, float]:
    """Return stage timing statistics in milliseconds."""
    return {
        "min": min(values),
        "mean": float(np.mean(values)),
        "p50": float(np.percentile(values, 50)),
        "p99": float(np.percentile(values, 99)),
        "max": max(values),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--list", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--conf", type=float, default=0.001)
    parser.add_argument("--nms", type=float, default=0.7)
    parser.add_argument("--max-det", type=int, default=300)
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()
    if not (0 <= args.conf <= 1 and 0 <= args.nms <= 1 and args.max_det >= 0 and args.threads > 0):
        parser.error("Expected thresholds in [0, 1], max-det >= 0 and threads > 0")

    entries = image_list(args.list)
    session_options = ort.SessionOptions()
    session_options.intra_op_num_threads = args.threads
    cv2.setNumThreads(1)
    session = ort.InferenceSession(str(args.model), sess_options=session_options, providers=["CPUExecutionProvider"])
    inputs = session.get_inputs()
    if len(inputs) != 1 or inputs[0].shape != [1, 3, SIZE, SIZE] or inputs[0].type != "tensor(float)":
        raise ValueError("Expected one FP32 NCHW 1x3x640x640 ONNX input")
    model_hash = file_sha256(args.model)
    print(f"model_sha256={model_hash} outputs={[out.shape for out in session.get_outputs()]}", flush=True)

    results, timing = [], []
    for idx, (image_id, path) in enumerate(entries, 1):
        tensor, geometry = preprocess(path)
        start = perf_counter()
        outputs = session.run(None, {inputs[0].name: tensor})
        inferred = perf_counter()
        detections = postprocess(outputs, geometry, args.conf, args.nms, args.max_det)
        timing.append({
            "image_id": image_id, "width": geometry[0], "height": geometry[1],
            "resized_width": geometry[2], "resized_height": geometry[3], "pad_x": geometry[4], "pad_y": geometry[5],
            "infer_ms": (inferred - start) * 1000, "postprocess_ms": (perf_counter() - inferred) * 1000,
        })
        results.extend({
            "image_id": image_id, "category_id": category, "bbox": bbox.tolist(), "score": score,
        } for category, bbox, score in detections)
        if idx == 1 or idx % 50 == 0 or idx == len(entries):
            print(f"images={idx}/{len(entries)} detections={len(results)}", flush=True)

    summary = {name: summarize([item[name] for item in timing]) for name in ("infer_ms", "postprocess_ms")}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.out, results)
    write_json(args.out.with_suffix(".meta.json"), {
        "model_sha256": model_hash, "list_sha256": file_sha256(args.list),
        "conf": args.conf, "nms": args.nms, "max_det": args.max_det, "threads": args.threads,
        "images": timing, "summary": summary,
    })
    print(summary)


if __name__ == "__main__":
    main()
