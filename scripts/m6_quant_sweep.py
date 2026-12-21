#!/usr/bin/env python3
"""Build M6 RK3588 PTQ and hybrid models with Linux Toolkit2 1.5.0."""

import argparse
import csv
import json
import math
import os
import platform
import re
import sys
import tempfile
import time
import traceback
from contextlib import contextmanager
from dataclasses import dataclass
from importlib.metadata import version
from pathlib import Path

from export_yolov8_rknn import prepare_calibration, validate_onnx
from m6_eval_common import DEFAULT_CACHE, ROOT, file_sha256, write_json
from m6_make_calib_sets import PART_B_OUTPUT, SIZES

TOOLKIT_VERSION = "1.5.0+1fa95b5c"
MODEL_CONFIG = {
    "target_platform": "rk3588",
    "mean_values": [[0, 0, 0]],
    "std_values": [[255, 255, 255]],
    "quantized_dtype": "asymmetric_quantized-8",
    "quant_img_RGB2BGR": False,
}
FLOAT = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[+-]?(?:nan|inf)"
# Toolkit2 1.5.0 writes [operator] tensor, then entire and single cosines (optional | euc pairs in newer versions).
ERROR_ROW = re.compile(
    rf"^\s*\[([^\]]+)\]\s+(\S.*?)\s+({FLOAT})(?:\s*\|\s*({FLOAT}))?"
    rf"\s+({FLOAT})(?:\s*\|\s*({FLOAT}))?\s*$", re.IGNORECASE,
)
YOLO_BLOCK = re.compile(r"(?:^|[/_])model\.(\d+)(?:[/_]|$)")
HEAD_BRANCH = re.compile(r"/cv([23])\.(\d+)(?:/|$)")


@dataclass(frozen=True)
class Config:
    method: str
    algorithm: str
    size: int

    @property
    def name(self) -> str:
        return f"{self.method}_{self.algorithm}_{self.size}"

    def parameters(self) -> dict:
        return {**MODEL_CONFIG, "quantized_method": self.method, "quantized_algorithm": self.algorithm}


CHANNEL_CONFIGS = tuple(
    Config("channel", algorithm, size)
    for algorithm in ("normal", "kl_divergence", "mmse")
    for size in SIZES if algorithm != "mmse" or size <= 100
)
DEFAULT_LAYER = Config("layer", "normal", 100)
DEFAULT_SWEEP = (*CHANNEL_CONFIGS, DEFAULT_LAYER)
CONFIGS = {config.name: config for config in (
    *CHANNEL_CONFIGS, *(Config("layer", item.algorithm, item.size) for item in CHANNEL_CONFIGS)
)}
DEFAULT_ANALYSIS = "channel_normal_100"


def require_toolkit():
    installed = version("rknn-toolkit2")
    if installed != TOOLKIT_VERSION:
        raise RuntimeError(f"Expected rknn-toolkit2=={TOOLKIT_VERSION}, found {installed}")
    if sys.platform != "linux" or sys.version_info[:2] != (3, 10):
        raise RuntimeError("RKNN Toolkit2 1.5.0 requires Linux Python 3.10 for this workflow")
    from rknn.api import RKNN

    return RKNN


def check_env() -> None:
    import numpy
    import onnx
    import onnxruntime

    print(f"python={platform.python_version()} numpy={numpy.__version__} onnx={onnx.__version__} "
          f"onnxruntime={onnxruntime.__version__} rknn-toolkit2={version('rknn-toolkit2')}")


def check(status: int, operation: str) -> None:
    if status != 0:
        raise RuntimeError(f"RKNN {operation} failed with status {status}")


@contextmanager
def toolkit_session(rknn_class):
    rknn = rknn_class(verbose=True)
    try:
        yield rknn
    finally:
        rknn.release()


@contextmanager
def build_log(path: Path):
    """Capture Python and Toolkit native stdout/stderr in the same log."""
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"log={path}", flush=True)
    with path.open("w", encoding="utf-8") as log:
        streams = (sys.stdout, sys.stderr)
        saved = [os.dup(stream.fileno()) for stream in streams]
        try:
            for stream in streams:
                stream.flush()
                os.dup2(log.fileno(), stream.fileno())
            print(f"command={sys.argv!r}\ntoolkit_version={TOOLKIT_VERSION}", flush=True)
            yield
            print("PASS", flush=True)
        except BaseException:
            traceback.print_exc()
            raise
        finally:
            for stream, fd in zip(streams, saved):
                stream.flush()
                os.dup2(fd, stream.fileno())
                os.close(fd)


def calibration(args, size: int, staging: Path) -> tuple[Path, list[dict], str]:
    """Verify the Stage B-1 list and source bytes, then use the M2 PNG staging path."""
    listing = args.cache / f"m6_calib_{size}.txt"
    manifest = json.loads((args.output / "calib-sets-manifest.json").read_text(encoding="utf-8"))
    record = manifest["sets"][str(size)]
    digest = file_sha256(listing)
    images = record["images"]
    if (record["list"] != listing.name or digest != record["list_sha256"] or len(images) != size or
            listing.read_text(encoding="utf-8").splitlines() != [image["path"] for image in images]):
        raise ValueError(f"{listing} differs from the verified calibration manifest")
    for image in images:
        expected = f'val2017/{image["image_id"]:012d}.jpg'
        if image["path"] != expected or file_sha256(args.cache / expected) != image["sha256"]:
            raise ValueError(f"{listing}: calibration image differs from manifest: {image['path']}")
    dataset, hashes = prepare_calibration(listing, staging)
    if hashes != [image["sha256"] for image in images]:
        raise ValueError(f"Calibration image bytes changed while staging {listing}")
    return dataset, images, digest


def load_model(rknn, onnx: Path, config: Config) -> None:
    check(rknn.config(**config.parameters()), "config")
    check(rknn.load_onnx(model=str(onnx)), "load_onnx")


def provenance(args, config: Config, calibration_digest: str) -> dict:
    return {
        "config": config.name,
        "parameters": config.parameters(),
        "toolkit_version": TOOLKIT_VERSION,
        "onnx_file": args.onnx.name,
        "onnx_sha256": file_sha256(args.onnx),
        "calibration_list": f"m6_calib_{config.size}.txt",
        "calibration_count": config.size,
        "calibration_list_sha256": calibration_digest,
    }


def publish_model(staging: Path, destination: Path, name: str, manifest: dict, cfg: Path | None = None) -> None:
    model = staging / f"{name}.rknn"
    size = model.stat().st_size
    if not size:
        raise ValueError(f"Toolkit exported an empty model: {model}")
    report = staging / f"{name}.manifest.json"
    digest = file_sha256(model)
    write_json(report, {**manifest, "name": name, "model_sha256": digest, "size_bytes": size})
    destination.mkdir(parents=True, exist_ok=True)
    for path in ([cfg] if cfg is not None else []) + [model, report]:
        path.replace(destination / path.name)
    print(f"build_sec={manifest['build_sec']:.3f} size_bytes={size} model_sha256={digest} "
          f"manifest={destination / report.name}", flush=True)


def sweep(args, rknn_class) -> None:
    configs = (CONFIGS[args.only],) if args.only else DEFAULT_SWEEP
    extra_names = {item.name for item in CONFIGS.values() if item.method == "layer" and item != DEFAULT_LAYER}
    extras = {name for name in extra_names if (args.models / name / f"{name}.rknn").is_file()}
    if len(extras | ({args.only} & extra_names)) > 1:
        raise ValueError(f"The sweep permits one extra layer comparison. Already built: {', '.join(sorted(extras))}")
    validate_onnx(args.onnx)
    args.models.mkdir(parents=True, exist_ok=True)
    for config in configs:
        name = config.name
        with build_log(args.output / "logs" / f"{name}.build.log"):
            with tempfile.TemporaryDirectory(prefix=f".{name}-", dir=args.models) as temp:
                staging = Path(temp)
                dataset, _, digest = calibration(args, config.size, staging)
                manifest = provenance(args, config, digest)
                print(f"build_config={manifest}", flush=True)
                with toolkit_session(rknn_class) as rknn:
                    load_model(rknn, args.onnx, config)
                    started = time.perf_counter()
                    check(rknn.build(do_quantization=True, dataset=str(dataset)), "PTQ build")
                    manifest["build_sec"] = time.perf_counter() - started
                    check(rknn.export_rknn(str(staging / f"{name}.rknn")), "export_rknn")
                publish_model(staging, args.models / name, name, {**manifest, "kind": "ptq"})
        print(f"built={args.models / name / (name + '.rknn')}", flush=True)


def snapshot_scores(path: Path) -> dict[tuple[str, str], tuple[float, float]]:
    rows = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        match = ERROR_ROW.fullmatch(line)
        if not match:
            continue
        operator, layer, entire, _, single, _ = match.groups()
        if operator in {"Input", "Constant", "exDataConvert"}:
            continue
        scores = float(single), float(entire)
        if all(math.isfinite(score) for score in scores):
            rows[operator, layer] = scores
    if not rows:
        raise ValueError(f"No simulator cosine rows found in {path}")
    return rows


def model_locations(onnx_path: Path) -> dict[str, str]:
    import onnx

    locations = {}
    for node in onnx.load(onnx_path).graph.node:
        location = yolov8_location(node.name)
        if location != "unknown":
            locations.update({name: location for name in (node.name, *node.output)})
    return locations


def yolov8_location(name: str) -> str:
    block = YOLO_BLOCK.search(name)
    if not block:
        return "unknown"
    index = int(block[1])
    if index < 10:
        return "backbone"
    if index < 22:
        return "neck"
    branch = HEAD_BRANCH.search(name)
    if branch:
        kind = "box" if branch[1] == "2" else "class"
        return f"head/{kind}/{branch[2]}"
    return "head"


def rank_layers(snapshots: list[Path], locations: dict[str, str]) -> list[dict]:
    observations: dict[tuple[str, str], list[tuple[float, float]]] = {}
    for path in snapshots:
        for key, scores in snapshot_scores(path).items():
            observations.setdefault(key, []).append(scores)
    rows = []
    for (operator, layer), samples in observations.items():
        single, entire = zip(*samples)
        rows.append({
            "layer_name": layer, "operator": operator,
            "location": locations.get(layer, yolov8_location(layer)),
            "single_cosine": math.fsum(single) / len(samples),
            "entire_cosine": math.fsum(entire) / len(samples), "samples": len(samples),
        })
    rows.sort(key=lambda row: (row["single_cosine"], row["layer_name"], row["operator"]))
    return [{"rank": index, **row} for index, row in enumerate(rows, 1)]


def accuracy_analysis(args, rknn_class) -> None:
    config = CONFIGS[args.config]
    name = config.name
    validate_onnx(args.onnx)
    destination = args.output / "accuracy_analysis" / name
    destination.mkdir(parents=True, exist_ok=True)
    raw = Path(tempfile.mkdtemp(prefix="run-", dir=destination))
    with build_log(args.output / "logs" / f"{name}.accuracy-analysis.log"):
        with tempfile.TemporaryDirectory(prefix="m6-calibration-") as temp:
            staging = Path(temp)
            dataset, images, digest = calibration(args, config.size, staging)
            probe_digest = digest
            probe_dataset = dataset
            if config.size != 20:
                probe_staging = staging / "probes"
                probe_staging.mkdir()
                probe_dataset, images, probe_digest = calibration(args, 20, probe_staging)
            pngs = probe_dataset.read_text(encoding="utf-8").splitlines()
            probes = list(zip(images[:args.images], pngs[:args.images], strict=True))
            snapshots = []
            with toolkit_session(rknn_class) as rknn:
                load_model(rknn, args.onnx, config)
                check(rknn.build(do_quantization=True, dataset=str(dataset)), "PTQ build for analysis")
                # Toolkit expects one path per model input. YOLOv8n has one input.
                for image, png in probes:
                    snapshot = raw / f'{image["image_id"]:012d}' / "snapshot"
                    snapshot.parent.mkdir()
                    print(f"probe={image['path']} snapshot={snapshot}", flush=True)
                    check(rknn.accuracy_analysis(inputs=[png], output_dir=str(snapshot), target=None),
                          "accuracy_analysis")
                    snapshots.append(snapshot / "error_analysis.txt")

        rows = rank_layers(snapshots, model_locations(args.onnx))
        report = {
            **provenance(args, config, digest),
            "reference": "FP32 simulator", "ranking": "mean single-layer simulator cosine ascending",
            "probe_list": "m6_calib_20.txt", "probe_list_sha256": probe_digest,
            "probe_images": [image for image, _ in probes],
            "raw_reports": [path.relative_to(destination).as_posix() for path in snapshots],
            "layers": rows,
        }
        with (destination / "top-10-sensitive-layers.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows[:10])
        write_json(destination / "layer-sensitivity.json", report)
    print(f"summary={destination / 'layer-sensitivity.json'}", flush=True)


def load_hybrid_cfg(path: Path):
    from ruamel.yaml import YAML

    yaml = YAML()
    with path.open(encoding="utf-8") as stream:
        cfg = yaml.load(stream)
    parameters = cfg["quantize_parameters"]
    valid = sorted(name for name, entry in parameters.items() if entry.get("dtype") in {"int8", "uint8"})
    if "custom_quantize_layers" not in cfg or not valid:
        raise ValueError(f"No usable hybrid quantization entries in {path}")
    return yaml, cfg, valid


def hybrid_step1(args, rknn_class) -> None:
    config = CONFIGS[args.config]
    validate_onnx(args.onnx)
    args.models.mkdir(parents=True, exist_ok=True)
    destination = args.models / "hybrid_base"
    with build_log(args.output / "logs/hybrid_base.build.log"):
        with tempfile.TemporaryDirectory(prefix=".hybrid-base-", dir=args.models) as temp:
            staging = Path(temp)
            dataset, _, digest = calibration(args, config.size, staging)
            manifest = provenance(args, config, digest)
            cwd = Path.cwd()
            os.chdir(staging)  # Toolkit writes step1 artifacts to the current directory.
            try:
                with toolkit_session(rknn_class) as rknn:
                    load_model(rknn, args.onnx, config)
                    started = time.perf_counter()
                    check(rknn.hybrid_quantization_step1(dataset=str(dataset), proposal=False),
                          "hybrid_quantization_step1")
                    manifest["build_sec"] = time.perf_counter() - started
            finally:
                os.chdir(cwd)

            stem = args.onnx.stem
            cfg_name = f"{stem}.quantization.cfg"
            files = (f"{stem}.model", f"{stem}.data", cfg_name)
            manifest["step1_files"] = {filename: file_sha256(staging / filename) for filename in files}
            _, _, names = load_hybrid_cfg(staging / cfg_name)
            write_json(staging / "quantizable-layers.json", {
                "quantizable_layers": names, "custom_quantize_layers_example": {names[0]: "float16"},
            })
            write_json(staging / "hybrid_base.manifest.json", manifest)
            destination.mkdir(parents=True, exist_ok=True)
            for filename in (*files, "quantizable-layers.json", "hybrid_base.manifest.json"):
                (staging / filename).replace(destination / filename)
            print(f"build_sec={manifest['build_sec']:.3f} quantizable_layers={len(names)} "
                  f"manifest={destination / 'hybrid_base.manifest.json'}", flush=True)
    print(f"quantizable_layers={destination / 'quantizable-layers.json'}", flush=True)


def tier_layers(args, base: dict, valid: set[str]) -> dict[str, list[str]]:
    if args.spec:
        tiers = json.loads(args.spec.read_text(encoding="utf-8"))
        if not isinstance(tiers, dict) or not tiers:
            raise ValueError("Tier spec must be a nonempty JSON object mapping tier names to layer lists")
    else:
        summary = args.output / "accuracy_analysis" / base["config"] / "layer-sensitivity.json"
        report = json.loads(summary.read_text(encoding="utf-8"))
        for field in ("config", "onnx_sha256", "calibration_list_sha256", "toolkit_version"):
            if report[field] != base[field]:
                raise ValueError(f"Accuracy analysis does not match the hybrid base ({field}): {summary}")
        ranking = list(dict.fromkeys(row["layer_name"] for row in report["layers"] if row["layer_name"] in valid))
        if max(args.top_k) > len(ranking):
            raise ValueError(f"Requested top {max(args.top_k)} but only {len(ranking)} ranked tensors match "
                             "exact quantization keys. Use --spec with names from quantizable-layers.json.")
        tiers = {f"hybrid_top{k}": ranking[:k] for k in args.top_k}

    for name, layers in tiers.items():
        if (not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", name) or name in CONFIGS or name == "hybrid_base"):
            raise ValueError(f"Invalid or reserved hybrid tier name: {name}")
        if not isinstance(layers, list) or not layers or any(not isinstance(layer, str) for layer in layers):
            raise ValueError(f"{name}: expected a nonempty list of exact quantization keys")
        if len(set(layers)) != len(layers):
            raise ValueError(f"{name}: duplicate layer names")
        if unknown := set(layers) - valid:
            raise ValueError(f"{name}: unknown or non-INT8 quantization keys: {sorted(unknown)}")
    return tiers


def hybrid_step2(args, rknn_class) -> None:
    base_dir = args.models / "hybrid_base"
    base = json.loads((base_dir / "hybrid_base.manifest.json").read_text(encoding="utf-8"))
    if base["toolkit_version"] != TOOLKIT_VERSION:
        raise ValueError("Hybrid base was built with a different Toolkit version")
    stem = Path(base["onnx_file"]).stem
    model = base_dir / f"{stem}.model"
    data = base_dir / f"{stem}.data"
    base_cfg = base_dir / f"{stem}.quantization.cfg"
    for path in (model, data, base_cfg):
        if file_sha256(path) != base["step1_files"][path.name]:
            raise ValueError(f"Hybrid step1 artifact differs from its manifest: {path}")
    yaml, cfg, valid = load_hybrid_cfg(base_cfg)
    for name, layers in tier_layers(args, base, set(valid)).items():
        with build_log(args.output / "logs" / f"{name}.build.log"):
            with tempfile.TemporaryDirectory(prefix=f".{name}-", dir=args.models) as temp:
                staging = Path(temp)
                tier_cfg = staging / f"{name}.quantization.cfg"
                cfg["custom_quantize_layers"] = dict.fromkeys(layers, "float16")
                with tier_cfg.open("w", encoding="utf-8", newline="\n") as stream:
                    yaml.dump(cfg, stream)
                with toolkit_session(rknn_class) as rknn:
                    started = time.perf_counter()
                    check(rknn.hybrid_quantization_step2(model_input=str(model), data_input=str(data),
                                                         model_quantization_cfg=str(tier_cfg)),
                          "hybrid_quantization_step2")
                    build_sec = time.perf_counter() - started
                    check(rknn.export_rknn(str(staging / f"{name}.rknn")), "export_rknn")
                publish_model(staging, args.models / name, name, {
                    **base, "kind": "hybrid", "build_sec": build_sec, "float16_layers": layers,
                    "quantization_cfg_sha256": file_sha256(tier_cfg),
                }, cfg=tier_cfg)
        print(f"built={args.models / name / (name + '.rknn')}", flush=True)


def positive_int(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("K must be positive")
    return number


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--output", type=Path, default=PART_B_OUTPUT,
                        help="Evidence directory containing the Stage B-1 calib-sets-manifest.json")
    parser.add_argument("--onnx", type=Path, default=ROOT / "models/yolov8n.onnx")
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("check-env", help="Import Toolkit2 and check the locked Linux environment")

    sweep_parser = subcommands.add_parser("sweep", help="Build the nine default non-hybrid PTQ configs")
    sweep_parser.add_argument("--only", choices=CONFIGS, help="Build one config, including one extra layer comparison")
    sweep_parser.set_defaults(run=sweep)

    analysis_parser = subcommands.add_parser("accuracy-analysis", help="Rank simulator layer sensitivity")
    analysis_parser.add_argument("--config", choices=CONFIGS, default=DEFAULT_ANALYSIS)
    analysis_parser.add_argument("--images", type=int, choices=(1, 2, 3), default=1,
                                 help="Number of single-input probes from m6_calib_20.txt")
    analysis_parser.set_defaults(run=accuracy_analysis)

    step1_parser = subcommands.add_parser("hybrid-step1", help="Generate the base CFG, model and data")
    step1_parser.add_argument("--config", choices=CONFIGS, default=DEFAULT_ANALYSIS)
    step1_parser.set_defaults(run=hybrid_step1)

    step2_parser = subcommands.add_parser("hybrid-step2", help="Export hybrid FP16 tiers from the base CFG")
    tiers = step2_parser.add_mutually_exclusive_group(required=True)
    tiers.add_argument("--spec", type=Path, help="JSON object mapping tier names to exact CFG tensor names")
    tiers.add_argument("--top-k", type=positive_int, nargs="+", metavar="K",
                       help="One or more ranked tier sizes, e.g. --top-k 2 5 10")
    step2_parser.set_defaults(run=hybrid_step2)

    args = parser.parse_args()
    args.cache = args.cache.resolve()
    args.output = args.output.resolve()
    args.onnx = args.onnx.resolve()
    args.models = args.cache / "m6_part_b"
    try:
        rknn_class = require_toolkit()
        if args.command == "check-env":
            check_env()
        else:
            args.run(args, rknn_class)
    except (ImportError, KeyError, OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f"M6 Toolkit2 {args.command} failed: {error}\n")


if __name__ == "__main__":
    main()
