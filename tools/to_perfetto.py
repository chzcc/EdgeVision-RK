#!/usr/bin/env python3
"""Convert EdgeInfer FlightRecorder JSONL dump to Perfetto / Chrome Trace Event JSON."""

import argparse
import json
import sys

TRACK_NAMES = {
    0: "SoC Hardware Counters",
    1: "Real-Time Perception Pipeline",
    2: "RKLLM Background Worker",
    3: "QoS Scheduler",
}


def convert(in_path: str, out_path: str) -> None:
    events = []
    with open(in_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                events.append(json.loads(line))
    if not events:
        raise RuntimeError(f"No events found in {in_path}")

    t0_ns = min(e["ts_ns"] for e in events)
    trace_events = []

    for pid, name in TRACK_NAMES.items():
        trace_events.append({
            "name": "process_name",
            "ph": "M",
            "pid": pid,
            "tid": 0,
            "args": {"name": name},
        })

    for e in events:
        ts_us = (e["ts_ns"] - t0_ns) / 1000.0
        ph = e["ph"]
        pid = int(e["track"])
        tid = int(e["tid"])
        name = e["name"]

        if ph == "X":
            trace_events.append({
                "name": name,
                "cat": TRACK_NAMES.get(pid, "other"),
                "ph": "X",
                "ts": round(ts_us, 3),
                "dur": int(e["dur_us"]),
                "pid": pid,
                "tid": tid,
                "args": {"val": int(e["val"])},
            })
        elif ph == "C":
            trace_events.append({
                "name": name,
                "ph": "C",
                "ts": round(ts_us, 3),
                "pid": pid,
                "args": {name: int(e["val"])},
            })
        elif ph == "i":
            trace_events.append({
                "name": name,
                "ph": "i",
                "s": "p",
                "ts": round(ts_us, 3),
                "pid": pid,
                "tid": tid,
                "args": {"val": int(e["val"])},
            })

    payload = {
        "displayTimeUnit": "ms",
        "traceEvents": trace_events,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(f"Converted {len(events)} raw events -> {len(trace_events)} Perfetto traceEvents ({out_path})")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    convert(args.input, args.output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
