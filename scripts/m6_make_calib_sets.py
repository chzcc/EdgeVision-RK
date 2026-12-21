#!/usr/bin/env python3
"""Generate nested COCO calibration lists disjoint from both M6 exclusions."""

import argparse
import json
import random
from pathlib import Path

from m6_eval_common import DEFAULT_CACHE, DEFAULT_OUTPUT, ROOT, file_sha256, image_list, write_json

PART_B_OUTPUT = ROOT.parent / "outputs/edgevision-m6-part-b"
EVAL_MANIFEST = DEFAULT_OUTPUT / "eval-set-manifest.json"
SIZES = (20, 100, 300)
SEED = 20261207


def hashed_images(listing: Path, expected_count: int) -> dict[int, str]:
    entries = image_list(listing)
    if len(entries) != expected_count:
        raise ValueError(f"{listing}: expected {expected_count} images, got {len(entries)}")
    return {image_id: file_sha256(path) for image_id, path in entries}


def generate(cache: Path, eval_manifest: Path, output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    with (output / "calib-overlap.log").open("w", encoding="utf-8", newline="\n") as log:
        def audit(message: str) -> None:
            print(message, file=log, flush=True)
            print(message, flush=True)

        try:
            audit(f"seed={SEED} cache={cache} eval_manifest={eval_manifest}")
            eval_list = cache / "m6_eval_500.txt"
            baseline_list = cache / "coco_subset_20.txt"
            eval_images = hashed_images(eval_list, 500)
            baseline_images = hashed_images(baseline_list, 20)
            frozen = json.loads(eval_manifest.read_text(encoding="utf-8"))
            frozen_images = {image["image_id"]: image["sha256"] for image in frozen["images"]}
            if (frozen["sample_size"] != 500 or len(frozen["images"]) != 500 or
                    len(set(frozen_images.values())) != 500 or frozen_images != eval_images):
                raise ValueError("Frozen evaluation list and manifest differ by image ID or JPEG SHA-256")
            eval_paths = {image_id: path.relative_to(cache).as_posix()
                          for image_id, path in image_list(eval_list)}
            if eval_paths != {image["image_id"]: image["path"] for image in frozen["images"]}:
                raise ValueError("Frozen evaluation list and manifest differ by image path")
            baseline_digest = file_sha256(baseline_list)
            if frozen["baseline_calibration_sha256"] != baseline_digest:
                raise ValueError("Legacy calibration list differs from the list recorded in the frozen manifest")
            audit("PASS frozen_eval_manifest_match image_ids=500 jpeg_sha256=500 paths=500")

            exclusions = {eval_list: eval_images, eval_manifest: frozen_images, baseline_list: baseline_images}
            excluded_ids = set().union(*(images.keys() for images in exclusions.values()))
            excluded_hashes = set().union(*(images.values() for images in exclusions.values()))
            candidates = sorted((cache / "val2017").glob("*.jpg"))
            if len(candidates) != 5000 or any(len(path.stem) != 12 or not path.stem.isascii() or
                                             not path.stem.isdecimal() for path in candidates):
                raise ValueError("Expected the 5,000 canonical COCO val2017 JPEG filenames")
            random.Random(SEED).shuffle(candidates)
            selected = []
            selected_hashes: set[str] = set()
            for path in candidates:
                image_id = int(path.stem)
                if image_id in excluded_ids:
                    continue
                digest = file_sha256(path)
                if digest in excluded_hashes or digest in selected_hashes:
                    continue
                selected.append({"image_id": image_id, "path": path.relative_to(cache).as_posix(),
                                 "sha256": digest})
                selected_hashes.add(digest)
                if len(selected) == max(SIZES):
                    break
            if len(selected) != max(SIZES):
                raise ValueError("Too few unique COCO images after applying all exclusions")

            for size in SIZES:
                entries = selected[:size]
                ids = {image["image_id"] for image in entries}
                digests = {image["sha256"] for image in entries}
                for source, images in exclusions.items():
                    id_overlap = ids.intersection(images)
                    sha_overlap = digests.intersection(images.values())
                    audit(f"calib_count={size} against={source.name} "
                          f"image_id_overlap={len(id_overlap)} sha256_overlap={len(sha_overlap)}")
                    if id_overlap or sha_overlap:
                        raise ValueError(f"Calibration overlap with {source}: IDs={id_overlap}, SHA-256={sha_overlap}")

            sets = {}
            for size in SIZES:
                listing = cache / f"m6_calib_{size}.txt"
                entries = selected[:size]
                temporary = listing.with_suffix(".txt.tmp")
                temporary.write_text("".join(f'{image["path"]}\n' for image in entries),
                                     encoding="utf-8", newline="\n")
                temporary.replace(listing)
                digest = file_sha256(listing)
                sets[str(size)] = {"list": listing.name, "list_sha256": digest, "images": entries}
                audit(f"wrote={listing} count={size} list_sha256={digest}")

            manifest_path = output / "calib-sets-manifest.json"
            write_json(manifest_path, {
                "dataset": "COCO val2017", "seed": SEED, "source_images": len(candidates), "nested": True,
                "exclusions": {source.name: {"entries": len(images), "sha256": file_sha256(source)}
                               for source, images in exclusions.items()},
                "sets": sets,
            })
            audit(f"PASS manifest={manifest_path}")
        except (KeyError, OSError, ValueError) as error:
            audit(f"FAIL {error}")
            raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--eval-manifest", type=Path, default=EVAL_MANIFEST)
    parser.add_argument("--output", type=Path, default=PART_B_OUTPUT)
    args = parser.parse_args()
    try:
        generate(args.cache.resolve(), args.eval_manifest.resolve(), args.output.resolve())
    except (KeyError, OSError, ValueError) as error:
        parser.exit(1, f"Calibration set generation failed: {error}\n")


if __name__ == "__main__":
    main()
