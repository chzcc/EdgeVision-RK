#!/usr/bin/env python3
"""B4-1: Full-window miss25 distribution analysis combining FlightRecorder + ftrace (no 40k cap)."""
import argparse
import csv
import json
import math
import re
import statistics
from pathlib import Path

# Supports trace-cmd 2.9.1 compact format:
#   ev-npu-10667 [004] 11250.016445: sched_switch: ev-npu:10667 [49] D ==> swapper/6:0 [120]
# and verbose format:
#   prev_comm=... prev_pid=... prev_state=... ==> next_comm=... next_pid=...
RE_LINE = re.compile(
    r"^\s*\S+-\d+\s+\[(\d+)\]\s+(\d+)\.(\d+):\s+(sched_switch|sched_wakeup):\s*(.*)$"
)
RE_COMPACT_SW = re.compile(
    r":(\d+)\s+\[\d+\]\s+([RSDTZxKW+|]+)\s+==>\s+.*?:(\d+)\s+\[\d+\]"
)
RE_VERBOSE_SW = re.compile(
    r"prev_pid=(\d+).*?prev_state=(\S+)\s+==>\s+.*?next_pid=(\d+)"
)
RE_WAKE_PID = re.compile(r"(?:pid=(\d+)|:(\d+)\s+\[)")


def pct(vals, p):
    if not vals:
        return None
    s = sorted(vals)
    idx = min(len(s) - 1, int(math.floor(p * (len(s) - 1))))
    return round(s[idx], 3)


def summarize(vals):
    if not vals:
        return {"count": 0, "min": None, "p50": None, "p90": None, "max": None}
    return {
        "count": len(vals),
        "min": round(min(vals), 3),
        "p50": pct(vals, 0.50),
        "p90": pct(vals, 0.90),
        "max": round(max(vals), 3),
    }


def load_solo_run_p50(a3_csv: Path) -> float:
    vals = []
    with a3_csv.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["mode"] == "solo_rt_2core":
                vals.append(float(row["run_p50_ms"]))
    if not vals:
        raise RuntimeError(f"No solo_rt_2core rows in {a3_csv}")
    return statistics.median(vals)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--flight", required=True)
    ap.add_argument("--ftrace", required=True)
    ap.add_argument("--a3-csv", required=True)
    ap.add_argument("--out-json", required=True)
    ap.add_argument("--thresh-ms", type=float, default=25.0)
    args = ap.parse_args()

    solo_p50 = load_solo_run_p50(Path(args.a3_csv))
    events = []
    with open(args.flight, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                events.append(json.loads(line))

    e2e_all = [e for e in events if e.get("name") == "E2E_Frame" and e.get("ph") == "X"]
    npu_by_frame = {}
    for e in events:
        if e.get("name") == "NPU_Run" and e.get("ph") == "X":
            fid = int(e["val"])
            npu_by_frame.setdefault(fid, []).append(e)

    thresh_us = int(args.thresh_ms * 1000.0)
    miss_frames = [e for e in e2e_all if int(e["dur_us"]) > thresh_us]
    worker_tids = {int(e["tid"]) for e in miss_frames}

    # Parse ALL sched_switch / sched_wakeup events touching any RT worker tid (no 40k cap).
    per_tid_events = {tid: [] for tid in worker_tids}
    total_ftrace_lines = 0
    total_sched_lines = 0
    matched_worker_lines = 0
    ftrace_min_ns = None
    ftrace_max_ns = None

    with open(args.ftrace, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            total_ftrace_lines += 1
            m = RE_LINE.match(line)
            if not m:
                continue
            total_sched_lines += 1
            sec = int(m.group(2))
            frac = m.group(3)
            ts_ns = sec * 1_000_000_000 + int(frac.ljust(9, "0")[:9])
            if ftrace_min_ns is None or ts_ns < ftrace_min_ns:
                ftrace_min_ns = ts_ns
            if ftrace_max_ns is None or ts_ns > ftrace_max_ns:
                ftrace_max_ns = ts_ns

            ev_type = m.group(4)
            rest = m.group(5)
            if ev_type == "sched_switch":
                sm = RE_COMPACT_SW.search(rest)
                if sm:
                    prev_pid, prev_state, next_pid = int(sm.group(1)), sm.group(2), int(sm.group(3))
                else:
                    vm = RE_VERBOSE_SW.search(rest)
                    if not vm:
                        continue
                    prev_pid, prev_state, next_pid = int(vm.group(1)), vm.group(2), int(vm.group(3))
                if prev_pid in per_tid_events:
                    per_tid_events[prev_pid].append((ts_ns, "out", prev_state))
                    matched_worker_lines += 1
                if next_pid in per_tid_events:
                    per_tid_events[next_pid].append((ts_ns, "in", "R"))
                    matched_worker_lines += 1
            elif ev_type == "sched_wakeup":
                wm = RE_WAKE_PID.search(rest)
                if wm:
                    wpid = int(wm.group(1) or wm.group(2))
                    if wpid in per_tid_events:
                        per_tid_events[wpid].append((ts_ns, "wake", "W"))
                        matched_worker_lines += 1

    for tid in per_tid_events:
        per_tid_events[tid].sort(key=lambda x: x[0])

    # Compute distributions across ALL miss25 frames
    e2e_ms_list = []
    npu_ms_list = []
    excess_npu_list = []
    d_state_list = []
    running_list = []
    runnable_list = []
    preempt_list = []
    covered_frames = 0

    frame_details = []
    for e in sorted(miss_frames, key=lambda x: int(x["ts_ns"])):
        fid = int(e["val"])
        tid = int(e["tid"])
        start_ns = int(e["ts_ns"])
        dur_us = int(e["dur_us"])
        end_ns = start_ns + dur_us * 1000
        e2e_ms = dur_us / 1000.0
        e2e_ms_list.append(e2e_ms)

        npu_runs = [nr for nr in npu_by_frame.get(fid, []) if int(nr["tid"]) == tid]
        if npu_runs:
            npu_ms = int(npu_runs[0]["dur_us"]) / 1000.0
            npu_ms_list.append(npu_ms)
            excess_npu_list.append(max(0.0, npu_ms - solo_p50))
        else:
            npu_ms = None

        if ftrace_min_ns is None or start_ns < ftrace_min_ns or end_ns > ftrace_max_ns:
            continue
        covered_frames += 1

        # Determine initial state at start_ns from last event before start_ns.
        evs = per_tid_events.get(tid, [])
        state = "RUNNING"
        for ts, kind, st in evs:
            if ts >= start_ns:
                break
            if kind == "in":
                state = "RUNNING"
            elif kind == "wake":
                state = "RUNNABLE"
            elif kind == "out":
                state = "D" if "D" in st else ("RUNNABLE" if "R" in st else "S")

        cur_t = start_ns
        t_run = 0
        t_runnable = 0
        t_d = 0
        preempts = 0
        for ts, kind, st in evs:
            if ts < start_ns:
                continue
            if ts > end_ns:
                break
            dt = ts - cur_t
            if dt > 0:
                if state == "RUNNING":
                    t_run += dt
                elif state == "RUNNABLE":
                    t_runnable += dt
                elif state == "D":
                    t_d += dt
            if kind == "in":
                state = "RUNNING"
            elif kind == "wake":
                if state != "RUNNING":
                    state = "RUNNABLE"
            elif kind == "out":
                if "D" in st:
                    state = "D"
                elif "R" in st:
                    state = "RUNNABLE"
                    preempts += 1
                else:
                    state = "S"
            cur_t = ts
        dt = end_ns - cur_t
        if dt > 0:
            if state == "RUNNING":
                t_run += dt
            elif state == "RUNNABLE":
                t_runnable += dt
            elif state == "D":
                t_d += dt

        d_ms = t_d / 1e6
        run_ms = t_run / 1e6
        rnb_ms = t_runnable / 1e6
        d_state_list.append(d_ms)
        running_list.append(run_ms)
        runnable_list.append(rnb_ms)
        preempt_list.append(preempts)
        frame_details.append({
            "frame_id": fid,
            "tid": tid,
            "e2e_ms": round(e2e_ms, 3),
            "npu_run_ms": round(npu_ms, 3) if npu_ms is not None else None,
            "excess_npu_ms": round(max(0.0, npu_ms - solo_p50), 3) if npu_ms is not None else None,
            "d_state_ms": round(d_ms, 3),
            "running_ms": round(run_ms, 3),
            "runnable_ms": round(rnb_ms, 3),
            "preemptions": preempts,
        })

    result = {
        "solo_rt_2core_run_p50_ms": round(solo_p50, 3),
        "total_e2e_frames": len(e2e_all),
        "miss25_frames": len(miss_frames),
        "miss25_covered_by_ftrace": covered_frames,
        "ftrace_total_lines": total_ftrace_lines,
        "ftrace_sched_events": total_sched_lines,
        "ftrace_worker_events_matched": matched_worker_lines,
        "note_perfetto_truncation": "Perfetto JSON merged 40,000 / 94,366 kernel events; this distribution parses 100% of ftrace lines.",
        "e2e_ms": summarize(e2e_ms_list),
        "npu_run_ms": summarize(npu_ms_list),
        "excess_npu_wait_ms": summarize(excess_npu_list),
        "d_state_ms": summarize(d_state_list),
        "running_ms": summarize(running_list),
        "runnable_ms": summarize(runnable_list),
        "preemptions": summarize(preempt_list),
        "frame_701": next((d for d in frame_details if d["frame_id"] == 701), None),
    }

    Path(args.out_json).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
