#!/usr/bin/env python3
"""Summarize the RKNN Runtime layer table and its estimated traffic."""

import argparse
from collections import defaultdict
import csv
import json
import math
from pathlib import Path
import re


SHAPE = re.compile(r"\(\s*\d+(?:\s*,\s*\d+)*\s*\)")
SHAPE_GROUP = re.compile(rf"{SHAPE.pattern}(?:\s*,\s*{SHAPE.pattern})*|\\")
WORKLOAD = re.compile(r"\S+(?:\s+-+\s+Up:\S+)?")
TOKEN = re.compile(r"\S+")
DTYPE_BYTES = {"BOOL": 1, "INT8": 1, "UINT8": 1, "INT16": 2, "UINT16": 2,
               "FP16": 2, "FLOAT16": 2, "FP32": 4, "FLOAT32": 4, "INT32": 4, "UINT32": 4}
ASSUMPTIONS = {
    "timing": "RKNN_FLAG_COLLECT_PERF_MASK changes runtime. Compare layer shares within each trace; "
              "use profiling-off runs for absolute application latency.",
    "bytes": "Logical footprint sums each listed input (including constants and weights) and output once, "
             "using the row dtype for each tensor. Mixed precision, bias width, padding, reuse and repeated "
             "DDR transactions can differ. SDK RW(KB) is retained separately and converted with 1024 bytes/KB.",
    "arithmetic_intensity": "For convolution rows with a listed 4-D weight and one output, count two "
                            "operations per multiply-accumulate: 2 * product(output shape) * product(weight[1:]). "
                            "Divide by logical bytes. Fused activations and post-ops are excluded.",
    "attribution": "Heuristic using SDK DDR and NPU cycle estimates. DDR/NPU >= 1.25 is memory-leaning; "
                   "NPU/DDR >= 1.25 is compute-leaning. Similar estimates are mixed. Both counters must "
                   "be present with at least one positive. Compare with profiling-off clock sweeps.",
}


def shapes(field):
    return [tuple(map(int, match[1:-1].split(","))) for match in SHAPE.findall(field)]


def as_number(field):
    try:
        value = float(field)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def columns(header):
    labels = re.finditer(
        r"\b(?:ID|OpType|DataType|Target|InputShape|OutputShape|DDR\s*Cycles|NPU\s*Cycles|"
        r"(?:Total|Max)\s*Cycles|Cycles\(DDR/NPU/Total\)|Time\(us\)|MacUsage\(%\)|"
        r"WorkLoad\([^)]*\)(?:-+ImproveTherical)?|Task\s*(?:Number|Size)|Regcmd\s*Size|"
        r"Lut\s*Number|RW\(KB\)|FullName)",
        header, re.IGNORECASE,
    )
    return [re.sub(r"\s+", "", match[0].lower()) for match in labels]


def parse_layer(line, layout):
    # The Runtime pads columns to minimum widths. Wide shape lists shift every subsequent column.
    row, remainder = {}, line.lstrip()
    for label in layout[:-1]:
        pattern = TOKEN
        if label in ("inputshape", "outputshape"):
            pattern = SHAPE_GROUP
        elif label.startswith("workload"):
            pattern = WORKLOAD
        result = pattern.match(remainder)
        if not result:
            raise ValueError(f"Malformed {label} in layer row: {line}")
        row[label] = result[0]
        remainder = remainder[result.end():].lstrip()
    row["fullname"] = remainder.rstrip()
    dtype = row["datatype"].upper()
    inputs, outputs = shapes(row["inputshape"]), shapes(row["outputshape"])
    size = DTYPE_BYTES.get(dtype)
    input_bytes = sum(map(math.prod, inputs)) * size if inputs and size else None
    output_bytes = sum(map(math.prod, outputs)) * size if outputs and size else None
    logical_bytes = input_bytes + output_bytes if input_bytes is not None and output_bytes is not None else None
    operator = row["optype"]
    weight = None
    if "conv" in operator.lower() and len(inputs) >= 2 and len(inputs[1]) == 4:
        weight = inputs[1]
    operations = 2 * math.prod(outputs[0]) * math.prod(weight[1:]) if weight and len(outputs) == 1 else None
    ddr, npu = row.get("ddrcycles", ""), row.get("npucycles", "")
    if "cycles(ddr/npu/total)" in row:
        cycle_values = row["cycles(ddr/npu/total)"].split("/")
        if len(cycle_values) == 3:
            ddr, npu = cycle_values[:2]
    ddr, npu = as_number(ddr), as_number(npu)
    attribution = "unknown"
    if ddr is not None and npu is not None and max(ddr, npu) > 0:
        if ddr >= 1.25 * npu:
            attribution = "memory-leaning"
        elif npu >= 1.25 * ddr:
            attribution = "compute-leaning"
        else:
            attribution = "mixed"
    rw = as_number(row.get("rw(kb)", ""))
    time = as_number(row["time(us)"])
    if time is None or not row["fullname"] or not row["id"].isdigit():
        raise ValueError(f"Malformed layer row: {line}")
    return {
        "layer_id": int(row["id"]), "operator": operator, "tensor": row["fullname"], "dtype": dtype,
        "target": row["target"], "execution_us": time, "input_shapes": inputs, "output_shapes": outputs,
        "input_bytes_including_weights": input_bytes, "output_bytes": output_bytes,
        "conv_weight_bytes": math.prod(weight) * size if weight and size else None,
        "tensor_io_and_weight_bytes": logical_bytes, "sdk_rw_bytes_est": round(rw * 1024) if rw is not None else None,
        "ddr_cycles": ddr, "npu_cycles": npu, "conv_ops_est": operations,
        "ops_per_logical_byte": operations / logical_bytes if operations and logical_bytes else None,
        "attribution": attribution,
    }


def summarize(path):
    layout, layers = None, []
    for line in path.read_text(encoding="utf-8").splitlines():
        if "OpType" in line and "InputShape" in line and "Time(us)" in line and "FullName" in line:
            layout = columns(line)
            continue
        if layout and re.match(r"\s*\d+\s+", line):
            layers.append(parse_layer(line, layout))
        if layers and "Total Operator Elapsed" in line:
            break
    npu = sorted((layer for layer in layers if layer["target"] == "NPU"),
                 key=lambda layer: (-layer["execution_us"], layer["layer_id"]))
    total = sum(layer["execution_us"] for layer in npu)
    if len(npu) < 15 or total <= 0:
        raise ValueError(f"Expected at least 15 timed NPU rows in {path}")
    attribution = defaultdict(float)
    for layer in npu:
        layer["share_npu_pct"] = 100 * layer["execution_us"] / total
        attribution[layer["attribution"]] += layer["share_npu_pct"]
    return {"raw_report": str(path), "npu_layers": len(npu), "npu_total_us_profiled": total,
            "attribution_share_pct": dict(attribution), "top15": npu[:15], "all_npu_layers": npu}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", nargs="+", type=Path)
    parser.add_argument("--output-prefix", type=Path, required=True)
    args = parser.parse_args()
    models = {path.stem: summarize(path) for path in args.report}
    if len(models) != len(args.report):
        parser.error("report basenames must be distinct model names")
    rows = [{"model": name, "rank": rank, **layer} for name, result in models.items()
            for rank, layer in enumerate(result["top15"], 1)]
    with args.output_prefix.with_suffix(".csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    args.output_prefix.with_suffix(".json").write_text(
        json.dumps({"assumptions": ASSUMPTIONS, "models": models}, indent=2) + "\n", encoding="utf-8")
    for name, model in models.items():
        print(f"{name}: NPU rows={model['npu_layers']}, Top-15 rows={len(model['top15'])}")


if __name__ == "__main__":
    main()
