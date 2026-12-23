#!/usr/bin/env python3
"""Score M12 acceptance outputs: event recall/FPR, VLM latency, and Top-5 text retrieval."""

import argparse
import json
import math
from pathlib import Path


def pct(vals, p):
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, int(math.floor(p * (len(s) - 1))))
    return s[idx]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--gt", type=Path, required=True)
    parser.add_argument("--events", type=Path, required=True)
    parser.add_argument("--search", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    gt = json.loads(args.gt.read_text(encoding="utf-8"))
    gt_events = gt["events"]

    detected = []
    if args.events.is_file():
        for line in args.events.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line:
                detected.append(json.loads(line))

    # Match each detected event to the closest unmatched GT event of the same rule_type
    # within the GT frame window (+- 45 frames grace for tracker confirmation/debounce).
    matched_gt = set()
    matched_det = set()
    per_rule = {rt: {"gt": 0, "tp": 0, "fp": 0} for rt in ("intrusion", "loitering", "line_crossing")}
    for g in gt_events:
        per_rule[g["rule_type"]]["gt"] += 1

    for di, d in enumerate(detected):
        rt = d.get("rule_type", "")
        df = int(d.get("frame_id", -1))
        best_gi = None
        for gi, g in enumerate(gt_events):
            if gi in matched_gt or g["rule_type"] != rt:
                continue
            if g["start_frame"] - 15 <= df <= g["end_frame"] + 60:
                best_gi = gi
                break
        if best_gi is not None:
            matched_gt.add(best_gi)
            matched_det.add(di)
            per_rule[rt]["tp"] += 1
        elif rt in per_rule:
            per_rule[rt]["fp"] += 1

    tp = len(matched_gt)
    fp = len(detected) - len(matched_det)
    total_gt = len(gt_events)
    recall = tp / total_gt if total_gt else 0.0
    fpr = fp / len(detected) if detected else 0.0

    e2e_ms = [float(d.get("e2e_ms", 0.0)) for d in detected]
    clip_ms = [float(d.get("clip_ms", 0.0)) for d in detected]
    llm_ms = [float(d.get("llm_ms", 0.0)) for d in detected]

    # Score text search Top-1 / Top-5 (match by target_class OR target_gt_id window)
    search_items = json.loads(args.search.read_text(encoding="utf-8")) if args.search.is_file() else []
    top1 = 0
    top5 = 0
    search_us_list = []
    clip_txt_ms_list = []
    for item in search_items:
        target_cls = item["target_class"]
        resp = item.get("response", {})
        results = resp.get("results", [])
        if "search_us" in resp:
            search_us_list.append(float(resp["search_us"]))
        if "clip_text_ms" in resp:
            clip_txt_ms_list.append(float(resp["clip_text_ms"]))
        classes_in_top5 = [r.get("event", {}).get("class_name", "") for r in results[:5]]
        if classes_in_top5 and classes_in_top5[0] == target_cls:
            top1 += 1
        if target_cls in classes_in_top5:
            top5 += 1

    q_total = len(search_items)
    summary = {
        "gt_total": total_gt,
        "detected_total": len(detected),
        "tp": tp,
        "fp": fp,
        "fn": total_gt - tp,
        "recall": round(recall, 4),
        "recall_pct": round(recall * 100.0, 2),
        "false_positive_rate_pct": round(fpr * 100.0, 2),
        "per_rule": per_rule,
        "vlm_e2e_p50_ms": round(pct(e2e_ms, 0.50), 2),
        "vlm_e2e_p99_ms": round(pct(e2e_ms, 0.99), 2),
        "clip_img_p50_ms": round(pct(clip_ms, 0.50), 2),
        "llm_p50_ms": round(pct(llm_ms, 0.50), 2),
        "queries_total": q_total,
        "search_top1_hits": top1,
        "search_top1_pct": round(100.0 * top1 / q_total, 2) if q_total else 0.0,
        "search_top5_hits": top5,
        "search_top5_pct": round(100.0 * top5 / q_total, 2) if q_total else 0.0,
        "search_vec_p50_us": round(pct(search_us_list, 0.50), 2),
        "clip_text_p50_ms": round(pct(clip_txt_ms_list, 0.50), 2),
    }

    args.out.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
