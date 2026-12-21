#!/usr/bin/env python3
"""Score COCO bounding-box results and write the 80 per-category AP values."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval

from m6_eval_common import COCO_CATEGORY_IDS, write_json


def score(annotations: Path, results: Path, csv_path: Path, summary_path: Path) -> None:
    """Evaluate all image IDs, including images with zero detections."""
    truth = COCO(str(annotations))
    if tuple(sorted(truth.getCatIds())) != COCO_CATEGORY_IDS:
        raise ValueError("Expected the 80 COCO detection categories")
    detections = json.loads(results.read_text(encoding="utf-8"))
    if not isinstance(detections, list):
        raise ValueError("Expected a COCO results array")
    if detections:
        inferred = truth.loadRes(detections)
    else:
        inferred = COCO()
        inferred.dataset = {**truth.dataset, "annotations": []}
        inferred.createIndex()
    evaluator = COCOeval(truth, inferred, "bbox")
    evaluator.evaluate()
    evaluator.accumulate()
    evaluator.summarize()

    names = ("mAP@0.5:0.95", "mAP@0.5", "mAP@0.75", "APs", "APm", "APl")
    summary = dict(zip(names, evaluator.stats[:len(names)].tolist()))
    summary["image_count"] = len(evaluator.params.imgIds)
    summary["detection_count"] = len(detections)
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as target:
        writer = csv.writer(target)
        writer.writerow(("category_id", "category", "ap"))
        for index, category_id in enumerate(evaluator.params.catIds):
            values = evaluator.eval["precision"][:, :, index, 0, -1]
            valid = values[values > -1]
            ap = float(np.mean(valid)) if valid.size else ""
            writer.writerow((category_id, truth.cats[category_id]["name"], ap))
    write_json(summary_path, summary)
    print(json.dumps(summary, sort_keys=True))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--annotations", type=Path, required=True)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--summary", type=Path, required=True)
    args = parser.parse_args()
    score(args.annotations, args.results, args.csv, args.summary)


if __name__ == "__main__":
    main()
