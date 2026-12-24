#!/usr/bin/env python3
"""Prepare >=500 disjoint real COCO distractor images + M12 event thumbs + tokenized 24 queries."""
import argparse
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare_clip_queries import ClipBpeTokenizer


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--events", type=Path, required=True)
    ap.add_argument("--thumbs-dir", type=Path, required=True)
    ap.add_argument("--gt-json", type=Path, required=True)
    ap.add_argument("--queries-json", type=Path, required=True)
    ap.add_argument("--coco-dir", type=Path, required=True)
    ap.add_argument("--vocab", type=Path, required=True)
    ap.add_argument("--merges", type=Path, required=True)
    ap.add_argument("--distractor-count", type=int, default=500)
    ap.add_argument("--seed", type=int, default=20261224)
    ap.add_argument("--out-gallery", type=Path, required=True)
    ap.add_argument("--out-queries", type=Path, required=True)
    args = ap.parse_args()

    gt_doc = json.loads(args.gt_json.read_text(encoding="utf-8"))
    used_coco = {e["coco_image"] for e in gt_doc.get("events", []) if "coco_image" in e}

    events = [json.loads(l) for l in args.events.read_text(encoding="utf-8").splitlines() if l.strip()]
    gallery_lines = []
    for ev in events:
        eid = ev["event_id"]
        cls = ev.get("class_name", "unknown")
        tp = Path(ev.get("thumb_path", ""))
        if not tp.is_file():
            tp = args.thumbs_dir / f"event_{eid}.jpg"
        if not tp.is_file():
            tp = args.thumbs_dir / f"event_{eid:04d}.jpg"
        if tp.is_file():
            gallery_lines.append(f"event_{eid}|{cls}|1|{tp}")
        else:
            print(f"WARN: missing thumb for event_id={eid}", file=sys.stderr)

    gt_thumbs_added = len(gallery_lines)

    all_coco = sorted(p for p in args.coco_dir.glob("*.jpg") if p.name not in used_coco)
    rng = random.Random(args.seed)
    rng.shuffle(all_coco)
    picked = all_coco[: args.distractor_count]
    for p in picked:
        gallery_lines.append(f"distractor_{p.stem}|distractor|0|{p}")

    args.out_gallery.parent.mkdir(parents=True, exist_ok=True)
    args.out_gallery.write_text("\n".join(gallery_lines) + "\n", encoding="utf-8")

    tok = ClipBpeTokenizer(args.vocab, args.merges)
    queries = json.loads(args.queries_json.read_text(encoding="utf-8"))
    q_lines = []
    for q in queries:
        text = q["query"]
        tcls = q["target_class"]
        ids = tok.encode(text, seq_len=20)
        q_lines.append(f"{tcls}|{text}|{','.join(str(x) for x in ids)}")
    args.out_queries.parent.mkdir(parents=True, exist_ok=True)
    args.out_queries.write_text("\n".join(q_lines) + "\n", encoding="utf-8")

    print(
        f"Prepared gallery={len(gallery_lines)} (gt_events={gt_thumbs_added}, "
        f"distractors={len(picked)}, excluded_coco={len(used_coco)}) -> {args.out_gallery}"
    )
    print(f"Prepared queries={len(q_lines)} -> {args.out_queries}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
