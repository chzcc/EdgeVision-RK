#!/usr/bin/env python3
"""Freeze the M6 COCO val2017 sample and verify calibration disjointness."""

import argparse
import json
import random
from pathlib import Path

from m6_eval_common import DEFAULT_CACHE, DEFAULT_OUTPUT, file_sha256, image_list, write_json

SEED = 20261207
SAMPLE_SIZE = 500


def freeze(cache: Path, output: Path, extra_calibration: list[Path]) -> None:
    """Create the sample and annotations only after all overlap checks pass."""
    cache = cache.resolve()
    output.mkdir(parents=True, exist_ok=True)
    audit = output / "eval-set-overlap.log"
    audit.write_text(f"seed={SEED}\n", encoding="utf-8")
    with audit.open("a", encoding="utf-8") as log:
        try:
            annotations = cache / "annotations/instances_val2017.json"
            coco = json.loads(annotations.read_text(encoding="utf-8"))
            images = {entry["id"]: entry for entry in coco["images"]}
            if len(images) != 5000 or len(coco["images"]) != 5000:
                raise ValueError("Expected exactly 5,000 unique COCO val2017 IDs")
            expected = {image["file_name"] for image in images.values()}
            if len(expected) != 5000 or {p.name for p in (cache / "val2017").glob("*.jpg")} != expected:
                raise ValueError("The val2017 JPEG filenames do not match the full annotations")

            baseline = cache / "coco_subset_20.txt"
            baseline_images = image_list(baseline)
            if len(baseline_images) != 20:
                raise ValueError(f"Expected 20 calibration images in {baseline}")
            eligible = sorted(images.keys() - {image_id for image_id, _ in baseline_images})
            selected_ids = sorted(random.Random(SEED).sample(eligible, SAMPLE_SIZE))
            selected_set = set(selected_ids)
            selected = [
                {
                    "image_id": image_id,
                    "path": f'val2017/{images[image_id]["file_name"]}',
                    "width": images[image_id]["width"],
                    "height": images[image_id]["height"],
                }
                for image_id in selected_ids
            ]
            for entry in selected:
                entry["sha256"] = file_sha256(cache / entry["path"])
            eval_hashes = {entry["sha256"] for entry in selected}
            if len(eval_hashes) != SAMPLE_SIZE:
                raise ValueError("The frozen sample contains duplicate JPEG bytes")

            for calibration in [baseline, *extra_calibration]:
                entries = image_list(calibration) if calibration != baseline else baseline_images
                id_overlap = sorted(selected_set & {image_id for image_id, _ in entries})
                sha_overlap = sorted(eval_hashes & {file_sha256(path) for _, path in entries})
                print(
                    f"{calibration} list_sha256={file_sha256(calibration)} entries={len(entries)} "
                    f"image_id_overlap={len(id_overlap)} sha256_overlap={len(sha_overlap)}",
                    file=log,
                )
                if id_overlap or sha_overlap:
                    raise ValueError(f"Calibration overlap: image_id={id_overlap}, sha256={sha_overlap}")

            manifest = {
                "dataset": "COCO val2017",
                "seed": SEED,
                "source_images": len(images),
                "sample_size": SAMPLE_SIZE,
                "annotations_sha256": file_sha256(annotations),
                "baseline_calibration_sha256": file_sha256(baseline),
                "images": selected,
            }
            manifest_path = output / "eval-set-manifest.json"
            if manifest_path.exists() and json.loads(manifest_path.read_text(encoding="utf-8")) != manifest:
                raise ValueError(f"Current sample differs from frozen manifest {manifest_path}")
            subset = {
                **coco,
                "images": [images[image_id] for image_id in selected_ids],
                "annotations": [
                    entry for entry in coco["annotations"] if entry["image_id"] in selected_set
                ],
            }
            write_json(cache / "instances_val2017_subset500.json", subset)
            listing = cache / "m6_eval_500.txt"
            temporary = listing.with_suffix(".txt.tmp")
            with temporary.open("w", encoding="utf-8", newline="\n") as f:
                f.write("".join(f'{entry["path"]}\n' for entry in selected))
            temporary.replace(listing)
            write_json(manifest_path, manifest)
            print(f"PASS source_images={len(images)} eval_images={len(selected)}", file=log)
        except (OSError, ValueError, KeyError) as error:
            print(f"FAIL {error}", file=log)
            raise
    print(audit.read_text(encoding="utf-8"), end="")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--calibration-list", type=Path, action="append", default=[])
    args = parser.parse_args()
    freeze(args.cache, args.output, args.calibration_list)


if __name__ == "__main__":
    main()
