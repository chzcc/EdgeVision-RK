#!/usr/bin/env python3
"""Prepare frozen COCO val2017 1k image-caption retrieval benchmark for CLIP-ViT (M11 A2)."""

import argparse
import hashlib
import json
import random
import re
from pathlib import Path

from prepare_clip_queries import ClipBpeTokenizer

SEQ_LEN = 20

SEED = 20261223
SAMPLE_SIZE = 1000


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--coco-dir", type=Path, required=True)
    parser.add_argument("--calib-dir", type=Path, required=True)
    parser.add_argument("--tok-dir", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--size", type=int, default=SAMPLE_SIZE)
    args = parser.parse_args()

    cap_path = args.coco_dir / "annotations" / "captions_val2017.json"
    data = json.loads(cap_path.read_text(encoding="utf-8"))
    images_by_id = {im["id"]: im["file_name"] for im in data["images"]}

    # First caption per image (sorted by annotation id for determinism)
    first_cap = {}
    for ann in sorted(data["annotations"], key=lambda a: a["id"]):
        iid = ann["image_id"]
        if iid not in first_cap:
            text = re.sub(r"[\r\n|]+", " ", ann["caption"]).strip()
            if text:
                first_cap[iid] = text

    calib_names = {p.name for p in args.calib_dir.glob("*.jpg")}
    eligible = sorted(
        iid for iid, fname in images_by_id.items()
        if fname not in calib_names and iid in first_cap and (args.coco_dir / "val2017" / fname).is_file()
    )
    if len(eligible) < args.size:
        raise RuntimeError(f"Only {len(eligible)} eligible images found, need {args.size}")

    chosen = sorted(random.Random(args.seed).sample(eligible, args.size))
    tok = ClipBpeTokenizer(args.tok_dir / "vocab.json", args.tok_dir / "merges.txt")

    args.out_dir.mkdir(parents=True, exist_ok=True)
    img_list = args.out_dir / "coco1k_images.txt"
    qry_list = args.out_dir / "coco1k_queries.txt"
    manifest_entries = []
    img_lines = []
    qry_lines = []

    for iid in chosen:
        fname = images_by_id[iid]
        caption = first_cap[iid]
        fpath = args.coco_dir / "val2017" / fname
        digest = sha256_file(fpath)
        ids = tok.encode(caption)
        if len(ids) != SEQ_LEN:
            raise RuntimeError(f"Unexpected token length {len(ids)}")
        img_lines.append(fname)
        qry_lines.append(f"{fname}|{caption}|{','.join(str(x) for x in ids)}")
        manifest_entries.append({
            "image_id": iid,
            "file_name": fname,
            "sha256": digest,
            "caption": caption,
        })

    img_list.write_text("\n".join(img_lines) + "\n", encoding="utf-8")
    qry_list.write_text("\n".join(qry_lines) + "\n", encoding="utf-8")

    manifest = {
        "dataset": "COCO val2017 captions",
        "seed": args.seed,
        "sample_size": len(chosen),
        "captions_sha256": sha256_file(cap_path),
        "calib_excluded_count": len(calib_names),
        "images_list_sha256": sha256_file(img_list),
        "queries_list_sha256": sha256_file(qry_list),
        "images": manifest_entries,
    }
    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Prepared {len(chosen)} COCO 1k pairs -> {img_list}, {qry_list}, {args.manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
