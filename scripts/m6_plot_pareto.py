"""Plot the measured Stage B-3 accuracy and latency results."""

import argparse
import csv
from decimal import Decimal
import json
import math
from operator import itemgetter
from pathlib import Path


LATENCY = "core0_infer_p50_ms"
ACCURACY = "mAP@0.5:0.95"
AXES = itemgetter(LATENCY, ACCURACY)
STYLES = {
    "baseline": ("#374151", "s", "M2 baseline"),
    "ptq": ("#176b87", "o", "INT8 PTQ"),
    "hybrid": ("#a34612", "D", "FP16/INT8 hybrid"),
}


def load_points(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    points = []
    for number, row in enumerate(rows, start=1):
        latency, accuracy = map(float, AXES(row))
        if row["kind"] not in STYLES or not math.isfinite(latency) or latency <= 0 or not 0 <= accuracy <= 1:
            raise ValueError(f"Invalid plot point for {row['name']}")
        points.append({"number": number, "name": row["name"], "kind": row["kind"],
                       LATENCY: latency, ACCURACY: accuracy})
    by_name = {point["name"]: point for point in points}
    if len(points) != 16 or len(by_name) != 16 or not {"m2_i8", "m2_fp16"} <= by_name.keys():
        raise ValueError("Expected 16 unique points including both M2 baselines")
    return points, by_name["m2_i8"], by_name["m2_fp16"]


def dominates(first, second):
    first_x, first_y = AXES(first)
    second_x, second_y = AXES(second)
    return first_x <= second_x and first_y >= second_y and (first_x, first_y) != (second_x, second_y)


def analyze(points, int8, fp16):
    budget = float(Decimal("1.3") * Decimal(str(int8[LATENCY])))
    gap = fp16[ACCURACY] - int8[ACCURACY]
    if gap <= 0:
        raise ValueError("Expected the frozen M2 FP16 score to exceed INT8")
    for point in points:
        point["on_frontier"] = not any(dominates(other, point) for other in points)
        point["within_budget"] = point[LATENCY] <= budget
        point["gap_recovered_pct"] = 100 * (point[ACCURACY] - int8[ACCURACY]) / gap
    candidates = [p for p in points if p["kind"] != "baseline" and p["within_budget"]]
    best_new = min(candidates, key=lambda p: (-p[ACCURACY], p[LATENCY], p["name"]), default=None)
    best = best_new if best_new and best_new[ACCURACY] > int8[ACCURACY] else None
    return {
        "recommended": best["name"] if best else None,
        "deployment_model": best["name"] if best else int8["name"],
        "baseline_gap_pp": 100 * gap,
        "latency_budget_ms": budget,
        "m2_int8_p50_ms": int8[LATENCY],
        "recommendation": best,
        "best_new_within_budget": best_new,
        "deployment_gap_recovered_pct": best["gap_recovered_pct"] if best else 0.0,
        "target_50_pct_achieved": bool(best and best["gap_recovered_pct"] >= 50),
    }


def label_points(ax, points):
    """Place numbered labels in screen space and keep the model names in the key."""
    import numpy as np
    from matplotlib.transforms import Bbox

    renderer = ax.figure.canvas.get_renderer()
    px_per_pt = ax.figure.dpi / 72
    extent = ax.get_window_extent(renderer)
    anchors = [ax.transData.transform((p[LATENCY], 100 * p[ACCURACY])) for p in points]
    occupied = [Bbox.from_bounds(x - 5, y - 5, 10, 10) for x, y in anchors]
    directions = np.radians([45, 135, 315, 225, 90, 270, 0, 180])
    for point, anchor in zip(points, anchors):
        for radius in range(14, 161, 6):
            candidates = [(radius * np.cos(angle), radius * np.sin(angle)) for angle in directions]
            for dx, dy in candidates:
                x, y = anchor + px_per_pt * np.array([dx, dy])
                # Reserve more than the rendered width of a two-digit label.
                box = Bbox.from_bounds(x - 9 * px_per_pt, y - 7 * px_per_pt, 18 * px_per_pt, 14 * px_per_pt)
                if not (extent.contains(*box.min) and extent.contains(*box.max)):
                    continue
                if any(box.overlaps(other) for other in occupied):
                    continue
                break
            else:
                continue
            break
        else:
            raise ValueError(f"Could not place label for {point['name']}")
        occupied.append(box)
        ax.annotate(str(point["number"]), (point[LATENCY], 100 * point[ACCURACY]),
                    xytext=(dx, dy), textcoords="offset points", ha="center", va="center",
                    fontsize=8, fontweight="bold", color=STYLES[point["kind"]][0],
                    arrowprops={"arrowstyle": "-", "color": "#64748b", "lw": 0.6},
                    bbox={"fc": "white", "ec": "none", "pad": 0.4}, zorder=5)


def draw_data(ax, points, frontier, result):
    ax.grid(color="#e2e8f0", linewidth=0.7)
    ax.set_axisbelow(True)
    ax.margins(x=0.12, y=0.19)
    ax.plot([x for x, _ in frontier], [100 * y for _, y in frontier], color="#13836e",
            lw=1.7, label="Pareto frontier", zorder=2)
    budget = result["latency_budget_ms"]
    ax.axvline(budget, color="#8554a1", lw=1.3, linestyle="--", label=f"1.3× M2 INT8 ({budget:.4f} ms)")
    for kind, (color, marker, label) in STYLES.items():
        group = [p for p in points if p["kind"] == kind]
        ax.scatter([p[LATENCY] for p in group], [100 * p[ACCURACY] for p in group],
                   c=color, marker=marker, s=43, edgecolor="white", linewidth=0.6, label=label, zorder=3)
    deployment = next((p for p in points if p["name"] == result["deployment_model"]), None)
    if deployment:
        ax.scatter(deployment[LATENCY], 100 * deployment[ACCURACY], s=135, facecolors="none",
                   edgecolors="#13836e", linewidth=1.4, zorder=4)


def plot(points, result, path):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, (ax, key) = plt.subplots(1, 2, figsize=(13, 7.4), dpi=135,
                                  gridspec_kw={"width_ratios": [2.15, 1]})
    fig.subplots_adjust(left=0.08, right=0.98, bottom=0.13, top=0.87, wspace=0.12)
    fig.suptitle("YOLOv8n quantization on RK3588S", x=0.08, ha="left", fontweight="bold", fontsize=20)
    fig.text(0.08, 0.913, "COCO val2017 · 500 images   |   CORE_0 · DMA-BUF · 300 timed iterations",
             color="#475569", fontsize=10)
    ax.set_xlabel("Single-core inference P50 (ms)")
    ax.set_ylabel("COCO mAP@0.5:0.95 (%)")
    frontier = sorted({AXES(p) for p in points if p["on_frontier"]})
    draw_data(ax, points, frontier, result)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.12), ncol=3, frameon=False, fontsize=8)
    key.set_axis_off()
    key.text(0, 0.99, "Configuration", weight="bold", va="top", transform=key.transAxes)
    key.text(0.81, 0.99, "P50 (ms)", ha="right", weight="bold", va="top", fontsize=9, transform=key.transAxes)
    key.text(1, 0.99, "AP (%)", ha="right", weight="bold", va="top", transform=key.transAxes)
    for index, point in enumerate(points):
        y = 0.931 - index * 0.055
        color = STYLES[point["kind"]][0]
        style = {"fontweight": "bold"} if point["name"] == result["deployment_model"] else {}
        key.text(0, y, f"{point['number']:>2}", color=color, fontsize=8.3, transform=key.transAxes, **style)
        key.text(0.10, y, point["name"], fontsize=8.3, transform=key.transAxes, **style)
        key.text(0.81, y, f"{point[LATENCY]:.3f}", fontsize=8.3, ha="right", transform=key.transAxes, **style)
        key.text(1, y, f"{100 * point[ACCURACY]:.3f}", fontsize=8.3, ha="right", transform=key.transAxes, **style)
    fp16 = next(point for point in points if point["name"] == "m2_fp16")
    cluster = [point for point in points if point is not fp16]
    inset = None
    if fp16[LATENCY] > 2 * max(point[LATENCY] for point in cluster):
        inset = ax.inset_axes([0.33, 0.105, 0.62, 0.50])
        draw_data(inset, cluster, frontier, result)
        left = min(point[LATENCY] for point in cluster)
        right = max(result["latency_budget_ms"], *(point[LATENCY] for point in cluster))
        pad = max(0.2, (right - left) * 0.17)
        inset.set_xlim(left - pad, right + pad)
        low, high = min(p[ACCURACY] for p in cluster), max(p[ACCURACY] for p in cluster)
        pad = max(0.035, (high - low) * 19)
        inset.set_ylim(100 * low - pad, 100 * high + pad)
        inset.set_title("Quantized configurations", loc="left", fontsize=8, pad=6)
        inset.tick_params(labelsize=7)
    fig.canvas.draw()
    label_points(ax, points if inset is None else [fp16])
    if inset is not None:
        label_points(inset, cluster)
    fig.savefig(path, dpi=300, bbox_inches="tight", facecolor="white")
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("summary", type=Path, help="Stage B-3 summary-all-configs.csv")
    args = parser.parse_args()
    points, int8, fp16 = load_points(args.summary)
    result = analyze(points, int8, fp16)
    out = args.summary.parent
    plot(points, result, out / "pareto.png")
    with (out / "pareto.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=tuple(points[0]))
        writer.writeheader()
        writer.writerows(sorted(points, key=lambda point: (point[LATENCY], -point[ACCURACY])))
    (out / "recommendation.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
