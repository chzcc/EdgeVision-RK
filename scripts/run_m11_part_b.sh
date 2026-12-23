#!/usr/bin/env bash
set -euo pipefail

WS=/home/cat/edgeinfer-ws
REL="$WS/build_rel"
OUT="$WS/outputs/m11"
mkdir -p "$OUT"

DMC_DIR=/sys/class/devfreq/dmc
NPU_DIR=/sys/class/devfreq/fdab0000.npu
GPU_DIR=/sys/class/devfreq/fb000000.gpu

save_devfreq() {
  ORIG_DMC_GOV=$(cat "$DMC_DIR/governor")
  ORIG_DMC_MIN=$(cat "$DMC_DIR/min_freq")
  ORIG_DMC_MAX=$(cat "$DMC_DIR/max_freq")
  ORIG_DMC_POLL=$(cat "$DMC_DIR/polling_interval" 2>/dev/null || echo 50)
  ORIG_NPU_GOV=$(cat "$NPU_DIR/governor")
  ORIG_NPU_MIN=$(cat "$NPU_DIR/min_freq")
  ORIG_NPU_MAX=$(cat "$NPU_DIR/max_freq")
  ORIG_GPU_GOV=$(cat "$GPU_DIR/governor")
  ORIG_GPU_MIN=$(cat "$GPU_DIR/min_freq")
  ORIG_GPU_MAX=$(cat "$GPU_DIR/max_freq")
}

restore_devfreq() {
  echo "$ORIG_DMC_GOV" | sudo tee "$DMC_DIR/governor" >/dev/null || true
  echo "$ORIG_DMC_MIN" | sudo tee "$DMC_DIR/min_freq" >/dev/null || true
  echo "$ORIG_DMC_MAX" | sudo tee "$DMC_DIR/max_freq" >/dev/null || true
  echo "$ORIG_DMC_POLL" | sudo tee "$DMC_DIR/polling_interval" >/dev/null || true
  echo "$ORIG_NPU_GOV" | sudo tee "$NPU_DIR/governor" >/dev/null || true
  echo "$ORIG_NPU_MIN" | sudo tee "$NPU_DIR/min_freq" >/dev/null || true
  echo "$ORIG_NPU_MAX" | sudo tee "$NPU_DIR/max_freq" >/dev/null || true
  echo "$ORIG_GPU_GOV" | sudo tee "$GPU_DIR/governor" >/dev/null || true
  echo "$ORIG_GPU_MIN" | sudo tee "$GPU_DIR/min_freq" >/dev/null || true
  echo "$ORIG_GPU_MAX" | sudo tee "$GPU_DIR/max_freq" >/dev/null || true
  rm -f /dev/shm/ev_* 2>/dev/null || true
  sudo rm -f /dev/shm/ev_* 2>/dev/null || true
  {
    echo "RESTORE_TIMESTAMP=$(date -Is)"
    echo "dmc_gov=$(cat $DMC_DIR/governor) cur=$(cat $DMC_DIR/cur_freq) poll=$(cat $DMC_DIR/polling_interval)"
    echo "npu_gov=$(cat $NPU_DIR/governor) cur=$(cat $NPU_DIR/cur_freq)"
    echo "gpu_gov=$(cat $GPU_DIR/governor) cur=$(cat $GPU_DIR/cur_freq)"
    echo "shm_ev_count=$(ls /dev/shm/ev_* 2>/dev/null | wc -l)"
    echo "librknnrt_sha256=$(sha256sum /lib/librknnrt.so | awk '{print $1}')"
  } > "$OUT/devfreq-restore-partb.log"
}

lock_perf() {
  echo userspace | sudo tee "$DMC_DIR/governor" >/dev/null
  echo 1848000000 | sudo tee "$DMC_DIR/max_freq" >/dev/null
  echo 1848000000 | sudo tee "$DMC_DIR/min_freq" >/dev/null
  echo 1848000000 | sudo tee "$DMC_DIR/userspace/set_freq" >/dev/null
  echo userspace | sudo tee "$NPU_DIR/governor" >/dev/null
  echo 1000000000 | sudo tee "$NPU_DIR/max_freq" >/dev/null
  echo 1000000000 | sudo tee "$NPU_DIR/min_freq" >/dev/null
  echo 1000000000 | sudo tee "$NPU_DIR/userspace/set_freq" >/dev/null
  echo "LOCKED dmc=$(cat $DMC_DIR/cur_freq) npu=$(cat $NPU_DIR/cur_freq)"
}

echo temppwd | sudo -S -v >/dev/null 2>&1 || true
save_devfreq
trap restore_devfreq EXIT
lock_perf

echo "=== [R1] IPC Ownership (2-byte) + Cold Miss + shm Breakdown ==="
"$REL/ev_ipc_bench" --frames 100 --warmup 20 --cold-miss-frames 32 \
  | tee "$OUT/r1_ipc_ownership.log"

echo "=== [R1] IPC Consumer Full Y Read (1920x1080) ==="
"$REL/ev_ipc_bench" --frames 100 --warmup 20 --cold-miss-frames 32 --consumer-full-read \
  | tee "$OUT/r1_ipc_full_read.log"

echo "=== [R1] MPP Cacheability Probe ==="
{
  echo "--- src/codec/mpp_decoder.cpp lines 59-77 ---"
  sed -n '59,77p' "$WS/src_sync/src/codec/mpp_decoder.cpp"
  echo "--- /usr/include/rockchip/mpp_buffer.h flags ---"
  sed -n '145,160p' /usr/include/rockchip/mpp_buffer.h
  echo "--- IPC_MPP_VMA (from r1_ipc_ownership.log) ---"
  grep "^IPC_MPP_VMA" "$OUT/r1_ipc_ownership.log" || true
  echo "--- Live dmabuf bufinfo snapshot during ev_ipc_bench ---"
  "$REL/ev_ipc_bench" --frames 5 --warmup 1 --cold-miss-frames 2 >/tmp/ev_r1_probe.out &
  BPID=$!
  sleep 0.4
  sudo head -n 40 /sys/kernel/debug/dma_buf/bufinfo || true
  wait "$BPID" || true
  rm -f /tmp/ev_r1_probe.out
} > "$OUT/r1_mpp_cache_probe.log" 2>&1

echo "=== [B2] OpenCL DMA-BUF Zero-Copy Mask GEMM ==="
"$REL/ev_seg_bench" \
  --mode seg \
  --model "$WS/assets/models/yolov8n_seg_i8.rknn" \
  --warmup 5 --iters 30 \
  --csv "$OUT/b2_seg_dmabuf_i8.csv" \
  | tee "$OUT/b2_seg_dmabuf.log"
grep "^OPENCL_EXT\|^PROTO_DMABUF\|^SEG_E2E" "$OUT/b2_seg_dmabuf.log" > "$OUT/b2_opencl_ext.log" || true

echo "=== [B3] VectorIndex Multithreaded A76 Sweep (M=50k, 200k; T=1,2,4) ==="
"$REL/ev_clip_bench" \
  --mode index_bench \
  --sizes 50000,200000 \
  --threads 1,2,4 \
  --pin-a76 \
  --csv "$OUT/b3_vector_mt.csv" \
  | tee "$OUT/b3_vector_mt.log"

echo "=== [B4] Non-root graceful degradation test (ev_probe without sudo) ==="
"$REL/ev_probe" --interval-ms 20 --duration-ms 1000 --shm /ev_b4_nonroot \
  > "$OUT/b4_nonroot_fallback.log" 2>&1
echo "NONROOT_PROBE_RC=$?" >> "$OUT/b4_nonroot_fallback.log"
rm -f /dev/shm/ev_b4_nonroot 2>/dev/null || true

echo "=== [B4] Root trace-cmd (-C mono) + trace_marker capture ==="
sudo rm -f /tmp/ev_b4.dat /tmp/ev_b4_ftrace.txt /tmp/ev_b4_flight.jsonl
cat /sys/kernel/tracing/trace_clock 2>/dev/null || sudo cat /sys/kernel/tracing/trace_clock
sudo trace-cmd record -C mono \
  -e sched:sched_switch \
  -e sched:sched_wakeup \
  -o /tmp/ev_b4.dat \
  -- "$REL/ev_qos_bench" \
    --mode policy_b \
    --duration-s 15 \
    --llm-cpus 4 --llm-cpu-mask 0x0f \
    --trace-marker \
    --dump /tmp/ev_b4_flight.jsonl \
  > "$OUT/b4_qos_capture.log" 2>&1
sudo trace-cmd report -i /tmp/ev_b4.dat > /tmp/ev_b4_ftrace.txt 2>/dev/null
head -n 40 /tmp/ev_b4_ftrace.txt > "$OUT/b4_trace_cmd_head.log"
grep -m 15 "EV_SPAN\|tracing_mark_write" /tmp/ev_b4_ftrace.txt >> "$OUT/b4_trace_cmd_head.log" || true
wc -l /tmp/ev_b4_ftrace.txt /tmp/ev_b4_flight.jsonl >> "$OUT/b4_trace_cmd_head.log" || true

# Copy flight jsonl & extract a focused 4-second ftrace window around the worst missed frame
python3 - <<'PY'
import json, subprocess, pathlib
out = pathlib.Path("/home/cat/edgeinfer-ws/outputs/m11")
flight_path = pathlib.Path("/tmp/ev_b4_flight.jsonl")
ftrace_path = pathlib.Path("/tmp/ev_b4_ftrace.txt")

events = [json.loads(line) for line in flight_path.read_text().splitlines() if line.strip()]
e2e = [e for e in events if e["name"] == "E2E_Frame"]
missed = sorted([e for e in e2e if e["dur_us"] > 25000], key=lambda e: e["dur_us"], reverse=True)
print(f"flight_events={len(events)} e2e_frames={len(e2e)} missed_gt25ms={len(missed)}")

target = missed[0] if missed else (sorted(e2e, key=lambda e: e["dur_us"], reverse=True)[0] if e2e else None)
if target:
    center_ns = int(target["ts_ns"])
    lo_ns = center_ns - 2_000_000_000
    hi_ns = center_ns + 2_000_000_000
    # Find matching NPU_Run span with same frame_id (val)
    npu_runs = [e for e in events if e["name"] == "NPU_Run" and e["val"] == target["val"]]
    # Find overlapping LLM spans
    llm_ov = [e for e in events if e["name"] in ("LLM_Prefill", "LLM_Decode_Step")
              and e["ts_ns"] <= target["ts_ns"] + target["dur_us"] * 1000
              and e["ts_ns"] + e["dur_us"] * 1000 >= target["ts_ns"]]
    # Save filtered flight jsonl (4s window) for archive
    sub_flight = out / "b4_flight_window.jsonl"
    with sub_flight.open("w", encoding="utf-8") as fw:
        for e in events:
            if lo_ns <= e["ts_ns"] <= hi_ns:
                fw.write(json.dumps(e) + "\n")
    # Save matching ftrace window (exact 4s around target) to keep merge & analysis fast
    import re
    line_re = re.compile(r"^\s*.+?-\d+\s+\[\d+\]\s+(\d+\.\d+):")
    sub_ft = out / "b4_ftrace_window.txt"
    ft_kept = 0
    with ftrace_path.open("r", encoding="utf-8", errors="replace") as fr, sub_ft.open("w", encoding="utf-8") as fw:
        for line in fr:
            m = line_re.match(line)
            if not m:
                continue
            ts_ns = int(round(float(m.group(1)) * 1e9))
            if ts_ns < lo_ns:
                continue
            if ts_ns > hi_ns:
                break
            fw.write(line)
            ft_kept += 1
    case = {
        "frame_id": target["val"],
        "e2e_start_ns": target["ts_ns"],
        "e2e_dur_us": target["dur_us"],
        "e2e_dur_ms": round(target["dur_us"] / 1000.0, 3),
        "worker_tid": target["tid"],
        "npu_runs": npu_runs,
        "overlapping_llm_count": len(llm_ov),
        "overlapping_llm_sample": llm_ov[:6],
        "ftrace_window_lines": ft_kept,
    }
    (out / "b4_miss_frame_case_study.json").write_text(json.dumps(case, indent=2) + "\n", encoding="utf-8")
    print(f"CASE_STUDY frame_id={case['frame_id']} e2e_ms={case['e2e_dur_ms']} tid={case['worker_tid']} npu_runs={len(npu_runs)} llm_ov={len(llm_ov)} ft_kept={ft_kept}")
PY

if [ -f "$OUT/b4_flight_window.jsonl" ] && [ -f "$OUT/b4_ftrace_window.txt" ]; then
  python3 "$WS/src_sync/tools/to_perfetto.py" \
    --input "$OUT/b4_flight_window.jsonl" \
    --ftrace "$OUT/b4_ftrace_window.txt" \
    --comm-filter "ev_" \
    --output "$OUT/b4_kernel_aligned_trace.json" \
    | tee "$OUT/b4_merge.log"
fi

sudo rm -f /tmp/ev_b4.dat /tmp/ev_b4_ftrace.txt /tmp/ev_b4_flight.jsonl
echo "PART_B_SUITE_DONE=0"
