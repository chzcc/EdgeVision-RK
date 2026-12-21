"""File formats shared by the M6 host-side tools."""

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CACHE = ROOT / "models/.cache"
DEFAULT_OUTPUT = ROOT.parent / "outputs/edgevision-m6-part-a"
COCO_CATEGORY_IDS = (
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    22, 23, 24, 25, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
    46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65,
    67, 70, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 84, 85, 86, 87, 88, 89, 90,
)


def file_sha256(path: Path) -> str:
    """Hash file bytes with bounded memory on Python 3.10 and newer."""
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def image_list(path: Path) -> list[tuple[int, Path]]:
    """Read one COCO JPEG path per line, relative to the list directory."""
    entries = []
    seen_ids = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        image = path.parent / line.strip()
        if not image.stem.isascii() or not image.stem.isdecimal() or not image.is_file():
            raise ValueError(f"{path}: expected a COCO image path, got {line!r}")
        image_id = int(image.stem)
        if image_id in seen_ids:
            raise ValueError(f"{path}: duplicate COCO image ID {image_id}")
        seen_ids.add(image_id)
        entries.append((image_id, image))
    if not entries:
        raise ValueError(f"{path}: image list is empty")
    return entries


def write_json(path: Path, value: object) -> None:
    """Write one JSON document and publish it after serialization succeeds."""
    temporary = path.with_name(path.name + ".tmp")
    with temporary.open("w", encoding="utf-8", newline="\n") as output:
        json.dump(value, output, allow_nan=False, separators=(",", ":"))
        output.write("\n")
    temporary.replace(path)
