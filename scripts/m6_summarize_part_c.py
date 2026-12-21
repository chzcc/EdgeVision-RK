#!/usr/bin/env python3
"""Derive sweep sensitivity and FP16 output A/B evidence from Board 4 logs."""

import argparse
from collections import defaultdict
import csv
import json
import math
from pathlib import Path
import re

from m6_run_part_c import MODELS


CORE = ("input_ms", "run_ms", "output_ms", "infer_ms", "infer_ms_p50", "infer_ms_p99", "postprocess_ms")
POOL = ("pipeline_fps", "pipeline_cpu_pct")
NUMBERS = re.compile(r"(\w+)=(-?\d+(?:\.\d+)?)(?=\s|$)")
DETECTION = re.compile(r"^.+? class_id=(\d+) score=([\d.]+) xyxy=([-\d.,]+)$", re.MULTILINE)
FREQ_LINE = re.compile(r"during/evidence/(\S+)/(?:before|running|after) node=(\S+) governor=(\S+) "
                       r"cur_freq=(\d+) min_freq=(\d+) max_freq=(\d+)")


def read_run(path, keys, loops, pool=None):
    text = path.read_text(encoding="utf-8")
    metrics = {key: float(value) for key, value in NUMBERS.findall(text)}
    if metrics.get("exit") != 0 or metrics.get("loops") != loops or "RKNN SDK=1.5.0 " not in text:
        raise ValueError(f"Unverified run in {path}")
    if "source=dma-buf rknn_input=dma-buf" not in text or (pool is None and metrics.get("core_mask") != 1):
        raise ValueError(f"Unexpected input path or core selection in {path}")
    if pool and (metrics.get("pool") != pool or metrics.get("skipped") != 0 or
                 sum(metrics.get(f"core{i}_frames", 0) for i in range(pool)) != loops or
                 any(metrics.get(f"core{i}_frames", 0) <= 0 for i in range(pool))):
        raise ValueError(f"Incomplete pool run in {path}")
    if any(key not in metrics for key in keys):
        raise ValueError(f"Missing benchmark metric in {path}")
    return text, {key: metrics[key] for key in keys}


def clock_samples(text):
    result = defaultdict(lambda: defaultdict(list))
    for path, node, governor, clock, minimum, maximum in FREQ_LINE.findall(text):
        result[path][node].append((governor, int(clock), int(minimum), int(maximum)))
    return result


def clocks(samples, path):
    state = samples[f"{path.parent.name}/{path.name}"]
    if not state["fdab0000.npu"]:
        raise ValueError(f"Missing clock readings for {path}")
    result = {}
    for prefix, node in (("dmc", "dmc"), ("npu", "fdab0000.npu")):
        readings = state[node]
        frequencies = sorted({reading[1] for reading in readings})
        result[f"{prefix}_observed_hz"] = "/".join(map(str, frequencies))
        result[f"{prefix}_samples"] = len(readings)
        configurations = {(governor, minimum, maximum) for governor, _, minimum, maximum in readings}
        if len(configurations) > 1:
            raise ValueError(f"Clock settings changed during {path}")
        fixed = configurations == {("performance", frequencies[0], frequencies[0])} if len(frequencies) == 1 else False
        result[f"{prefix}_locked_hz"] = frequencies[0] if fixed else None
    return result


def sweep(board, samples, scenario):
    rows = []
    for core in sorted((board / "sweep").glob("*.core0.log")):
        axis, freq, model = core.name.removesuffix(".core0.log").split("-", 2)
        if scenario == "B" and axis == "dmc":
            continue
        freq = int(freq)
        pool = core.with_name(core.name.replace(".core0.", ".pool3."))
        _, core_metrics = read_run(core, CORE, 300)
        _, pool_metrics = read_run(pool, POOL, 500, pool=3)
        core_clock, pool_clock = clocks(samples, core), clocks(samples, pool)
        if any(clock[f"{axis}_locked_hz"] != freq for clock in (core_clock, pool_clock)):
            raise ValueError(f"Requested {axis} frequency did not hold in {core} or {pool}")
        for prefix in ("npu", "dmc"):
            if core_clock[f"{prefix}_locked_hz"] != pool_clock[f"{prefix}_locked_hz"]:
                raise ValueError(f"Core/pool {prefix} setting differs for {core}")
        row = {"axis": axis, "requested_hz": freq, "model": model, **core_metrics, **pool_metrics,
               **{f"core_{key}": value for key, value in core_clock.items()},
               **{f"pool_{key}": value for key, value in pool_clock.items()},
               "core_log": str(core), "pool_log": str(pool)}
        rows.append(row)
    if scenario == "A":
        dmc_rows = [row for row in rows if row["axis"] == "dmc"]
        dmc_max = max(row["requested_hz"] for row in dmc_rows)
        rows.extend({**row, "axis": "npu", "requested_hz": row["core_npu_locked_hz"]}
                    for row in dmc_rows if row["requested_hz"] == dmc_max)
    rows.sort(key=lambda row: (row["axis"], row["model"], row["requested_hz"]))
    changes = []
    for axis in ("dmc", "npu") if scenario == "A" else ("npu",):
        fixed_axis = "npu" if axis == "dmc" else "dmc"
        for model in MODELS:
            points = [row for row in rows if (row["axis"], row["model"]) == (axis, model)]
            fixed_clocks = {row[f"core_{fixed_axis}_locked_hz"] for row in points}
            if (len({row["requested_hz"] for row in points}) < 3 or len(fixed_clocks) != 1 or
                    (scenario == "A" and None in fixed_clocks)):
                raise ValueError(f"Incomplete or uncontrolled {axis} sweep for {model}")
            low, high = points[0], points[-1]
            change = {key + "_change_pct": 100 * (high[key] / low[key] - 1) if low[key] else None
                      for key in (*CORE, *POOL)}
            changes.append({"axis": axis, "model": model, "low_hz": low["requested_hz"],
                            "high_hz": high["requested_hz"], **change,
                            "pipeline_cpu_change_pp": high["pipeline_cpu_pct"] - low["pipeline_cpu_pct"],
                            "low_core_log": low["core_log"], "high_core_log": high["core_log"],
                            "low_pool_log": low["pool_log"], "high_pool_log": high["pool_log"]})
    return rows, changes


def detections(text):
    rows = [{"class_id": int(cls), "score": float(score), "xyxy": list(map(float, xyxy.split(",")))}
            for cls, score, xyxy in DETECTION.findall(text)]
    count = re.search(r"^detections=(\d+)$", text, re.MULTILINE)
    if not count or int(count[1]) != len(rows):
        raise ValueError("Detection count does not match parsed boxes")
    return rows


def iou(a, b):
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    overlap = max(0, min(ax2, bx2) - max(ax1, bx1)) * max(0, min(ay2, by2) - max(ay1, by1))
    union = (ax2 - ax1) * (ay2 - ay1) + (bx2 - bx1) * (by2 - by1) - overlap
    return overlap / union if union else 0.0


def match_detections(reference, raw):
    # Pair within class by highest IoU, with one use per raw detection.
    unmatched = set(range(len(raw)))
    pairs = []
    for expected in reference:
        candidates = [(iou(expected["xyxy"], raw[i]["xyxy"]), i) for i in sorted(unmatched)
                      if raw[i]["class_id"] == expected["class_id"]]
        if candidates:
            overlap, index = max(candidates)
            unmatched.remove(index)
            actual = raw[index]
            pairs.append({"default": expected, "raw": actual, "iou": overlap,
                          "absolute_score_delta": abs(expected["score"] - actual["score"])})
    equivalent = len(pairs) == len(reference) == len(raw) and all(
        row["iou"] >= 0.999 and math.isclose(row["absolute_score_delta"], 0, abs_tol=0.001) for row in pairs
    )
    return equivalent, pairs


def want_float(board, samples):
    result = {}
    for model in ("m2_fp16", "hybrid_head_outputs"):
        default_path = board / "want-float" / f"{model}.default.log"
        raw_path = default_path.with_name(f"{model}.raw.log")
        default, before = read_run(default_path, CORE, 300)
        raw, after = read_run(raw_path, CORE, 300)
        default_clock, raw_clock = clocks(samples, default_path), clocks(samples, raw_path)
        for axis in ("dmc", "npu"):
            if default_clock[f"{axis}_locked_hz"] != raw_clock[f"{axis}_locked_hz"]:
                raise ValueError(f"A/B clock setting differs for {model}")
        before_detections, after_detections = detections(default), detections(raw)
        equivalent, pairs = match_detections(before_detections, after_detections)
        before_total = before["output_ms"] + before["postprocess_ms"]
        after_total = after["output_ms"] + after["postprocess_ms"]
        result[model] = {
            "default_log": str(default_path), "raw_log": str(raw_path), "default": before, "raw": after,
            "default_clocks": default_clock, "raw_clocks": raw_clock,
            "default_detection_count": len(before_detections), "raw_detection_count": len(after_detections),
            "equivalent": equivalent, "pairs": pairs,
            "raw_output_copy_layout_ms": after["output_ms"],
            "marginal_sdk_float_output_ms": before["output_ms"] - after["output_ms"],
            "marginal_sdk_float_output_pct": 100 * (1 - after["output_ms"] / before["output_ms"]),
            "default_output_plus_postprocess_ms": before_total, "raw_output_plus_postprocess_ms": after_total,
            "output_plus_postprocess_saved_ms": before_total - after_total,
        }
    return result


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def plot_scaling(path, rows):
    import matplotlib
    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    axes = sorted({row["axis"] for row in rows})
    fig, plots = plt.subplots(2, len(axes), figsize=(12, 7), squeeze=False, sharey="row")
    for column, axis in enumerate(axes):
        fixed_axis = "npu" if axis == "dmc" else "dmc"
        fixed = next(row[f"core_{fixed_axis}_locked_hz"] for row in rows if row["axis"] == axis)
        fixed_clock = f"{fixed / 1e6:g} MHz" if fixed else "default governor"
        for index, (metric, label) in enumerate((("run_ms", "CORE_0 run mean (ms)"),
                                                  ("pipeline_fps", "POOL3 throughput (FPS)"))):
            panel = plots[index][column]
            for model in MODELS:
                points = [row for row in rows if (row["axis"], row["model"]) == (axis, model)]
                panel.plot([row["requested_hz"] / 1e6 for row in points], [row[metric] for row in points],
                           marker="o", label=model)
            panel.set(title=f"{axis.upper()} sweep · {fixed_axis.upper()} at {fixed_clock}",
                      xlabel=f"{axis.upper()} (MHz from devfreq)", ylabel=label,
                      xticks=sorted({row["requested_hz"] / 1e6 for row in rows if row["axis"] == axis}))
            panel.grid(alpha=0.25)
    handles, labels = plots[0][0].get_legend_handles_labels()
    fig.legend(handles, labels, ncols=len(labels), loc="upper center", bbox_to_anchor=(0.5, 0.925))
    fig.suptitle("LubanCat 4 · YOLOv8n clock scaling", y=0.985)
    fig.text(0.5, 0.025, "RKNN 1.5.0, profiling off, same NV12 frame and DMA-BUF input. "
             "One run per point. CORE_0: 300 loops. POOL3: 500 frames.\n"
             "Clock values are verified by sysfs sampling. Both sweeps share the max-clock point when DMC is locked.",
             ha="center", fontsize=9)
    fig.tight_layout(rect=(0.01, 0.08, 0.99, 0.87))
    fig.savefig(path, dpi=180)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("board_output", type=Path)
    parser.add_argument("--plot", type=Path)
    args = parser.parse_args()
    board = args.board_output
    restore = (board / "devfreq-restore.log").read_text(encoding="utf-8")
    scenario = re.findall(r"^scenario=([AB])$", restore, re.MULTILINE)
    if len(scenario) != 1 or "restored=yes " not in restore:
        raise ValueError("Missing sweep scenario or successful devfreq restoration")
    samples = clock_samples(restore)
    rows, changes = sweep(board, samples, scenario[0])
    write_csv(board / "frequency-sweep.csv", rows)
    write_csv(board / "sensitivity.csv", changes)
    ab = want_float(board, samples)
    document = {"score_abs_tolerance": 0.001, "minimum_iou": 0.999,
                "precision": "Demo logs print three decimal places.",
                "decomposition": "Raw output time includes copy/layout/synchronization and SDK overhead. "
                                 "The difference measures the net cost of requesting FP32, including any path "
                                 "differences. The conversion loop was not timed in isolation.", "models": ab}
    (board / "want-float-ab.json").write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    if args.plot:
        plot_scaling(args.plot, rows)
    print(f"scenario={scenario[0]} sweep_rows={len(rows)} sensitivity_rows={len(changes)}")
    for model, result in ab.items():
        print(f"{model} equivalent={result['equivalent']} detections={result['default_detection_count']}/"
              f"{result['raw_detection_count']}")
    return 0 if all(result["equivalent"] for result in ab.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
