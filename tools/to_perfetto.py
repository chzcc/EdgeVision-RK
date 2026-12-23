#!/usr/bin/env python3
"""Convert EdgeInfer FlightRecorder JSONL dump (plus optional ftrace sched events)
to Perfetto / Chrome Trace Event JSON loadable in ui.perfetto.dev."""

import argparse
import json
import re
import sys
from typing import Dict, List, Optional, Tuple

TRACK_NAMES = {
    0: "SoC Hardware Counters",
    1: "Real-Time Perception Pipeline",
    2: "RKLLM Background Worker",
    3: "QoS Scheduler",
    100: "Kernel sched_switch (per-CPU)",
}

# Example trace-cmd report lines (CLOCK_MONOTONIC):
#   Verbose format:
#     ev_qos_bench-12345 [004]  1234.567890: sched_switch: prev_comm=ev_qos_bench prev_pid=12345 prev_prio=49 prev_state=S ==> next_comm=swapper/4 next_pid=0 next_prio=120
#     ev_qos_bench-12345 [004]  1234.568123: sched_wakeup: comm=ev_qos_bench pid=12345 prio=49 target_cpu=004
#   trace-cmd 2.9.1 compact format:
#     ev-npu-10666 [006] 11248.514953: sched_switch: ev-npu:10666 [49] D ==> swapper/6:0 [120]
#     <idle>-0     [006] 11248.515035: sched_wakeup: ev-npu:10666 [49] success=1 CPU:006
#     ev-npu-10667 [005] 11238.368048: print: tracing_mark_write: EV_SPAN name=E2E_Frame start_ns=... dur_us=... pid=... tid=... val=...
LINE_RE = re.compile(
    r"^\s*(?P<comm>.+?)-(?P<pid>\d+)\s+\[(?P<cpu>\d+)\]\s+(?P<ts>\d+\.\d+):\s+(?P<event>\w+):\s+(?P<rest>.*)$"
)
SWITCH_VERBOSE_RE = re.compile(
    r"prev_comm=(?P<pcomm>.+?)\s+prev_pid=(?P<ppid>\d+)\s+prev_prio=(?P<pprio>-?\d+)\s+prev_state=(?P<pstate>\S+)\s+==>\s+"
    r"next_comm=(?P<ncomm>.+?)\s+next_pid=(?P<npid>\d+)\s+next_prio=(?P<nprio>-?\d+)"
)
SWITCH_COMPACT_RE = re.compile(
    r"^(?P<pcomm>.+?):(?P<ppid>\d+)\s+\[(?P<pprio>-?\d+)\]\s+(?P<pstate>\S+)\s+==>\s+"
    r"(?P<ncomm>.+?):(?P<npid>\d+)\s+\[(?P<nprio>-?\d+)\]"
)
WAKEUP_VERBOSE_RE = re.compile(
    r"comm=(?P<comm>.+?)\s+pid=(?P<pid>\d+)\s+prio=(?P<prio>-?\d+).*?target_cpu=(?P<cpu>\d+)"
)
WAKEUP_COMPACT_RE = re.compile(
    r"^(?P<comm>.+?):(?P<pid>\d+)\s+\[(?P<prio>-?\d+)\].*?CPU:(?P<cpu>\d+)"
)


def _match_comm(name: str, filters: Optional[List[str]]) -> bool:
    if not filters:
        return True
    return any(tok in name for tok in filters)


def parse_ftrace(
    ftrace_path: str,
    win_start_ns: int,
    win_end_ns: int,
    t0_ns: int,
    comm_filter: Optional[str],
    max_events: int,
) -> Tuple[List[dict], int]:
    """Parse trace-cmd report text inside [win_start_ns, win_end_ns] aligned to t0_ns."""
    filters = [t.strip() for t in comm_filter.split(",") if t.strip()] if comm_filter else None
    out: List[dict] = []
    # Track currently running task per CPU: cpu -> (start_ns, comm, pid, prio)
    running: Dict[int, Tuple[int, str, int, int]] = {}
    parsed = 0
    with open(ftrace_path, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            m = LINE_RE.match(line)
            if not m:
                continue
            ts_ns = int(round(float(m.group("ts")) * 1e9))
            if ts_ns < win_start_ns - 50_000_000:
                continue
            if ts_ns > win_end_ns:
                break
            cpu = int(m.group("cpu"))
            ev = m.group("event")
            rest = m.group("rest").strip()
            parsed += 1
            if ev == "sched_switch":
                sm = SWITCH_VERBOSE_RE.search(rest) or SWITCH_COMPACT_RE.search(rest)
                if not sm:
                    continue
                pstate = sm.group("pstate")
                ncomm = sm.group("ncomm")
                npid = int(sm.group("npid"))
                nprio = int(sm.group("nprio"))
                prev_info = running.pop(cpu, None)
                if prev_info and ts_ns >= win_start_ns and len(out) < max_events:
                    s_ns, s_comm, s_pid, s_prio = prev_info
                    if s_pid != 0 and (_match_comm(s_comm, filters) or s_prio < 100):
                        start_clamped = max(s_ns, win_start_ns)
                        dur_us = (ts_ns - start_clamped) / 1000.0
                        if dur_us >= 1.0:
                            out.append({
                                "name": f"{s_comm}({s_pid})",
                                "cat": "sched_switch",
                                "ph": "X",
                                "ts": round((start_clamped - t0_ns) / 1000.0, 3),
                                "dur": round(dur_us, 3),
                                "pid": 100,
                                "tid": cpu,
                                "args": {"cpu": cpu, "tid": s_pid, "prio": s_prio, "state": pstate, "next": ncomm},
                            })
                if npid != 0:
                    running[cpu] = (ts_ns, ncomm, npid, nprio)
            elif ev == "sched_wakeup" and ts_ns >= win_start_ns and len(out) < max_events:
                wm = WAKEUP_VERBOSE_RE.search(rest) or WAKEUP_COMPACT_RE.search(rest)
                if not wm:
                    continue
                wcomm = wm.group("comm")
                wpid = int(wm.group("pid"))
                wprio = int(wm.group("prio"))
                if _match_comm(wcomm, filters) or wprio < 100:
                    out.append({
                        "name": f"wakeup:{wcomm}({wpid})",
                        "cat": "sched_wakeup",
                        "ph": "i",
                        "s": "t",
                        "ts": round((ts_ns - t0_ns) / 1000.0, 3),
                        "pid": 100,
                        "tid": cpu,
                        "args": {"cpu": cpu, "tid": wpid, "prio": wprio, "target_cpu": int(wm.group("cpu"))},
                    })
    return out, parsed


def convert(
    in_path: str,
    out_path: str,
    ftrace_path: Optional[str] = None,
    window_ms: float = 0.0,
    window_center_ns: int = 0,
    comm_filter: Optional[str] = "ev_",
    max_ftrace_events: int = 40000,
) -> None:
    events = []
    with open(in_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                events.append(json.loads(line))
    if not events:
        raise RuntimeError(f"No events found in {in_path}")

    lo_ns = min(e["ts_ns"] for e in events)
    hi_ns = max(e["ts_ns"] for e in events)
    if window_ms > 0.0:
        half_ns = int(window_ms * 0.5 * 1e6)
        center = window_center_ns if window_center_ns > 0 else (lo_ns + hi_ns) // 2
        lo_ns = max(lo_ns, center - half_ns)
        hi_ns = min(hi_ns, center + half_ns)
        events = [e for e in events if lo_ns <= e["ts_ns"] <= hi_ns]
        if not events:
            raise RuntimeError(f"No FlightRecorder events in window [{lo_ns}, {hi_ns}]")

    t0_ns = min(e["ts_ns"] for e in events)
    trace_events: List[dict] = []

    for pid, name in TRACK_NAMES.items():
        if pid == 100 and not ftrace_path:
            continue
        trace_events.append({
            "name": "process_name",
            "ph": "M",
            "pid": pid,
            "tid": 0,
            "args": {"name": name},
        })
    if ftrace_path:
        for cpu in range(8):
            trace_events.append({
                "name": "thread_name",
                "ph": "M",
                "pid": 100,
                "tid": cpu,
                "args": {"name": f"CPU{cpu}"},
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
                "args": {"val": int(e["val"]), "tid": tid},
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

    ftrace_added = 0
    ftrace_parsed = 0
    if ftrace_path:
        flt = None if comm_filter in ("", "all", None) else comm_filter
        ft_events, ftrace_parsed = parse_ftrace(ftrace_path, lo_ns, hi_ns, t0_ns, flt, max_ftrace_events)
        trace_events.extend(ft_events)
        ftrace_added = len(ft_events)

    payload = {
        "displayTimeUnit": "ms",
        "traceEvents": trace_events,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(
        f"Converted {len(events)} flight events + {ftrace_added}/{ftrace_parsed} ftrace events "
        f"-> {len(trace_events)} Perfetto traceEvents ({out_path})"
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--ftrace", default=None, help="Optional trace-cmd report file (-C mono)")
    parser.add_argument("--window-ms", type=float, default=0.0, help="Optional focused window length (ms)")
    parser.add_argument("--window-center-ns", type=int, default=0, help="Center timestamp (CLOCK_MONOTONIC ns)")
    parser.add_argument("--comm-filter", default="ev_,ev-npu", help="Comma-separated comm substrings ('all' for none)")
    parser.add_argument("--max-ftrace-events", type=int, default=40000)
    args = parser.parse_args()
    convert(
        args.input,
        args.output,
        ftrace_path=args.ftrace,
        window_ms=args.window_ms,
        window_center_ns=args.window_center_ns,
        comm_filter=args.comm_filter,
        max_ftrace_events=args.max_ftrace_events,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
