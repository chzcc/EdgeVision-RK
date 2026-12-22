#!/usr/bin/env bash
set -euo pipefail

# Controlled M7 benchmark runner on LubanCat 4 (RK3588S).
# Locks DMC (1848 MHz), NPU (1000 MHz), and GPU (1000 MHz) for clean A/B attribution,
# and ALWAYS restores original devfreq governors/min/max on exit or error.

WS="${EV_WS:-/home/cat/edgeinfer-ws}"
BIN="${WS}/build_rel"
OUT="${WS}/outputs/m7"
MODELS="${WS}/assets/models"
VIDEO="${WS}/assets/video/coco_real_1080p.h264"
IMG="${1:-}"

mkdir -p "${OUT}"

NODES=("dmc" "fdab0000.npu" "fb000000.gpu")
declare -A ORIG_GOV ORIG_MIN ORIG_MAX

save_clocks() {
  for n in "${NODES[@]}"; do
    ORIG_GOV["$n"]="$(cat "/sys/class/devfreq/${n}/governor")"
    ORIG_MIN["$n"]="$(cat "/sys/class/devfreq/${n}/min_freq")"
    ORIG_MAX["$n"]="$(cat "/sys/class/devfreq/${n}/max_freq")"
  done
  {
    echo "=== SAVED $(date -Iseconds) ==="
    for n in "${NODES[@]}"; do
      echo "$n gov=${ORIG_GOV[$n]} min=${ORIG_MIN[$n]} max=${ORIG_MAX[$n]} cur=$(cat /sys/class/devfreq/${n}/cur_freq)"
    done
  } | tee "${OUT}/devfreq-saved.log"
}

restore_clocks() {
  local rc=$?
  echo "=== RESTORING CLOCKS (rc=$rc) ===" | tee -a "${OUT}/devfreq-restore.log"
  for n in "${NODES[@]}"; do
    if [ -n "${ORIG_GOV[$n]:-}" ]; then
      echo "${ORIG_GOV[$n]}" | sudo -n tee "/sys/class/devfreq/${n}/governor" >/dev/null || true
      echo "${ORIG_MIN[$n]}" | sudo -n tee "/sys/class/devfreq/${n}/min_freq" >/dev/null || true
      echo "${ORIG_MAX[$n]}" | sudo -n tee "/sys/class/devfreq/${n}/max_freq" >/dev/null || true
      echo "$n restored gov=$(cat /sys/class/devfreq/${n}/governor) min=$(cat /sys/class/devfreq/${n}/min_freq) max=$(cat /sys/class/devfreq/${n}/max_freq) cur=$(cat /sys/class/devfreq/${n}/cur_freq)" | tee -a "${OUT}/devfreq-restore.log"
    fi
  done
  sha256sum /lib/librknnrt.so | tee -a "${OUT}/devfreq-restore.log"
}

lock_perf() {
  echo "performance" | sudo -n tee /sys/class/devfreq/dmc/governor >/dev/null
  echo 1848000000 | sudo -n tee /sys/class/devfreq/dmc/min_freq /sys/class/devfreq/dmc/max_freq >/dev/null
  echo "performance" | sudo -n tee /sys/class/devfreq/fdab0000.npu/governor >/dev/null
  echo 1000000000 | sudo -n tee /sys/class/devfreq/fdab0000.npu/min_freq /sys/class/devfreq/fdab0000.npu/max_freq >/dev/null
  echo "performance" | sudo -n tee /sys/class/devfreq/fb000000.gpu/governor >/dev/null
  echo 1000000000 | sudo -n tee /sys/class/devfreq/fb000000.gpu/min_freq /sys/class/devfreq/fb000000.gpu/max_freq >/dev/null
  sleep 0.5
  {
    echo "=== LOCKED $(date -Iseconds) ==="
    for n in "${NODES[@]}"; do
      echo "$n gov=$(cat /sys/class/devfreq/${n}/governor) cur=$(cat /sys/class/devfreq/${n}/cur_freq)"
    done
  } | tee "${OUT}/devfreq-locked.log"
}

save_clocks
trap restore_clocks EXIT
lock_perf

IMG_ARGS=()
if [ -n "${IMG}" ] && [ -f "${IMG}" ]; then
  IMG_ARGS=(--image "${IMG}")
fi

echo "=== TABLE A: YOLOv8n INT8 & FP16 Output Path A/B/C ===" | tee "${OUT}/table_a_det.log"
"${BIN}/ev_seg_bench" --mode det --model "${MODELS}/yolov8n_i8.rknn" "${IMG_ARGS[@]}" --warmup 20 --iters 200 | tee -a "${OUT}/table_a_det.log"
"${BIN}/ev_seg_bench" --mode det --model "${MODELS}/yolov8n_fp16.rknn" "${IMG_ARGS[@]}" --warmup 10 --iters 60 | tee -a "${OUT}/table_a_det.log"
"${BIN}/ev_seg_bench" --mode det --model "${MODELS}/yolov8n_fp16.rknn" "${IMG_ARGS[@]}" --raw-fp16 --warmup 10 --iters 60 | tee -a "${OUT}/table_a_det.log"

echo "=== TABLE A (3-Core NPU Pool): YOLOv8n INT8 & FP16 ===" | tee "${OUT}/table_a_pool.log"
"${BIN}/ev_seg_bench" --mode det_pool --model "${MODELS}/yolov8n_i8.rknn" "${IMG_ARGS[@]}" --pool 3 --warmup 30 --iters 300 | tee -a "${OUT}/table_a_pool.log"
"${BIN}/ev_seg_bench" --mode det_pool --model "${MODELS}/yolov8n_fp16.rknn" "${IMG_ARGS[@]}" --pool 3 --raw-fp16 --warmup 15 --iters 90 | tee -a "${OUT}/table_a_pool.log"

echo "=== TABLE B: YOLOv8n-seg Mask Synthesis (Scalar vs NEON vs Mali-G610 OpenCL vs ROI NEON) ===" | tee "${OUT}/table_b_seg.log"
"${BIN}/ev_seg_bench" --mode seg --model "${MODELS}/yolov8n_seg_i8.rknn" "${IMG_ARGS[@]}" --warmup 15 --iters 100 --csv "${OUT}/table_b_seg_i8.csv" | tee -a "${OUT}/table_b_seg.log"
"${BIN}/ev_seg_bench" --mode seg --model "${MODELS}/yolov8n_seg_fp16.rknn" "${IMG_ARGS[@]}" --warmup 10 --iters 50 --csv "${OUT}/table_b_seg_fp16.csv" | tee -a "${OUT}/table_b_seg.log"

echo "=== TABLE C: Single-Board 1080P H.264 MppDecoder -> RGA3 -> 3-Core NPU Zero-Copy Replay ===" | tee "${OUT}/table_c_replay.log"
"${BIN}/ev_replay_bench" --video "${VIDEO}" --model "${MODELS}/yolov8n_i8.rknn" --pool 3 --frames 300 | tee -a "${OUT}/table_c_replay.log"
"${BIN}/ev_replay_bench" --video "${VIDEO}" --model "${MODELS}/yolov8n_i8.rknn" --pool 1 --frames 150 | tee -a "${OUT}/table_c_replay.log"

echo "=== DONE M7 BENCHMARKS ==="
