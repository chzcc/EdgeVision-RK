#!/usr/bin/env python3
"""Aggregate YOLOv8n output-path parity across multiple real COCO images on board."""

import argparse
import json
import re
import subprocess
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--eval-dir", type=Path, required=True)
    parser.add_argument("--list", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--raw-fp16", action="store_true")
    args = parser.parse_args()

    names = [l.strip() for l in args.list.read_text().splitlines() if l.strip()]
    rows = []
    min_iou_all = 1.0
    max_score_diff_all = 0.0
    total_base = 0
    total_cand = 0
    mismatches = 0

    for name in names:
        img = args.eval_dir / name
        if not img.exists():
            continue
        cmd = [str(args.bin), "--mode", "det", "--model", str(args.model),
               "--image", str(img), "--warmup", "1", "--iters", "3"]
        if args.raw_fp16:
            cmd.append("--raw-fp16")
        proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
        for line in proc.stdout.splitlines():
            if line.startswith("PARITY zc_neon_vs_base "):
                m = re.search(
                    r"base_n=(\d+)\s+cand_n=(\d+)\s+min_iou=([0-9.]+)\s+max_score_diff=([0-9.]+)",
                    line,
                )
                if m:
                    bn, cn = int(m.group(1)), int(m.group(2))
                    mi, sd = float(m.group(3)), float(m.group(4))
                    total_base += bn
                    total_cand += cn
                    min_iou_all = min(min_iou_all, mi)
                    max_score_diff_all = max(max_score_diff_all, sd)
                    if bn != cn:
                        mismatches += 1
                    rows.append({
                        "image": name, "base_n": bn, "cand_n": cn,
                        "min_iou": mi, "max_score_diff": sd,
                    })

    summary = {
        "model": args.model.name,
        "images_checked": len(rows),
        "total_base_dets": total_base,
        "total_cand_dets": total_cand,
        "count_mismatches": mismatches,
        "global_min_iou": min_iou_all,
        "global_max_score_diff": max_score_diff_all,
        "per_image": rows,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps({k: v for k, v in summary.items() if k != "per_image"}, indent=2))


if __name__ == "__main__":
    main()
