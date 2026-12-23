#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
BUILD="${WS}/build_rel"
OUT="${WS}/outputs/m10"
H264="${WS}/assets/video/coco_real_1080p.h264"
DET="${WS}/assets/models/yolov8n_6out_i8.rknn"
LLM="${WS}/assets/models/Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm"
TO_PERFETTO="${WS}/src_sync/tools/to_perfetto.py"

DMC="/sys/class/devfreq/dmc"
NPU="/sys/class/devfreq/fdab0000.npu"
GPU="/sys/class/devfreq/fb000000.gpu"

mkdir -p "${OUT}"

ORIG_DMC_GOV=$(cat "${DMC}/governor")
ORIG_DMC_MIN=$(cat "${DMC}/min_freq")
ORIG_DMC_MAX=$(cat "${DMC}/max_freq")
ORIG_NPU_GOV=$(cat "${NPU}/governor")
ORIG_NPU_MIN=$(cat "${NPU}/min_freq")
ORIG_NPU_MAX=$(cat "${NPU}/max_freq")
ORIG_GPU_GOV=$(cat "${GPU}/governor")

cleanup() {
  sudo -n sh -c "echo ${ORIG_DMC_GOV} > ${DMC}/governor; echo ${ORIG_DMC_MIN} > ${DMC}/min_freq; echo ${ORIG_DMC_MAX} > ${DMC}/max_freq" || true
  sudo -n sh -c "echo ${ORIG_NPU_GOV} > ${NPU}/governor; echo ${ORIG_NPU_MIN} > ${NPU}/min_freq; echo ${ORIG_NPU_MAX} > ${NPU}/max_freq" || true
  sudo -n sh -c "echo ${ORIG_GPU_GOV} > ${GPU}/governor" || true
  rm -f /dev/shm/ev_qos_flight_* /dev/shm/ev_probe_* || true
  {
    echo "timestamp=$(date -Is)"
    for d in "${DMC}" "${NPU}" "${GPU}"; do
      echo "$d gov=$(cat $d/governor) cur=$(cat $d/cur_freq) min=$(cat $d/min_freq) max=$(cat $d/max_freq)"
    done
    echo "=== /dev/shm ev_* leftovers ==="
    ls -la /dev/shm/ev_* 2>&1 || true
    echo "=== system librknnrt.so ==="
    sha256sum /lib/librknnrt.so
  } > "${OUT}/devfreq-restore.log"
}
trap cleanup EXIT INT TERM

lock_peak() {
  sudo -n sh -c "echo userspace > ${DMC}/governor; echo 1848000000 > ${DMC}/userspace/set_freq"
  sudo -n sh -c "echo userspace > ${NPU}/governor; echo 1000000000 > ${NPU}/userspace/set_freq"
  sleep 0.3
  echo "LOCKED dmc_cur=$(cat ${DMC}/cur_freq) npu_cur=$(cat ${NPU}/cur_freq)"
}

lock_peak > "${OUT}/devfreq-locked.log"

echo "=== Part A: Standalone ev_probe overhead @ 50 Hz (10s) ==="
sudo -n "${BUILD}/ev_probe" --interval-ms 20 --duration-ms 10000 \
  --shm /ev_probe_ovh --create-shm --dump "${OUT}/probe_standalone.jsonl" \
  | tee "${OUT}/ev_probe_overhead.log"

echo "=== Part B: Heterogeneous Co-Location QoS Ablation (60s per policy) ==="
rm -f "${OUT}/qos_ablation.csv"
{
  # 0a. Solo Real-Time Vision (60 FPS target)
  sudo -n "${BUILD}/ev_qos_bench" --mode solo_rt --h264 "${H264}" --det-model "${DET}" \
    --duration-s 30 --target-fps 60 --csv "${OUT}/qos_ablation.csv"

  # 0b. Solo RKLLM 1.5B
  sudo -n "${BUILD}/ev_qos_bench" --mode solo_llm --llm-model "${LLM}" \
    --duration-s 30 --max-new-tokens 64 --llm-cpus 4 --llm-cpu-mask 0xf0 \
    --csv "${OUT}/qos_ablation.csv"

  # 1. Policy A: Unisolated Baseline (RT 3 cores SCHED_OTHER + LLM 4x A76)
  sudo -n "${BUILD}/ev_qos_bench" --mode policy_a --h264 "${H264}" --det-model "${DET}" \
    --llm-model "${LLM}" --duration-s 60 --target-fps 60 --max-new-tokens 64 \
    --llm-cpus 4 --llm-cpu-mask 0xf0 --dump "${OUT}/trace_policy_a.jsonl" \
    --csv "${OUT}/qos_ablation.csv"

  # 2. Policy B: Spatial Core & big.LITTLE Partition (RT Core0/1 + A76 CPU4/5 FIFO prio 50 + LLM A55 CPU0..3)
  sudo -n "${BUILD}/ev_qos_bench" --mode policy_b --h264 "${H264}" --det-model "${DET}" \
    --llm-model "${LLM}" --duration-s 60 --target-fps 60 --max-new-tokens 64 \
    --llm-cpus 4 --llm-cpu-mask 0x0f --dump "${OUT}/trace_policy_b.jsonl" \
    --csv "${OUT}/qos_ablation.csv"

  # 3a. Policy C (Fixed Pacing 5 ms)
  sudo -n "${BUILD}/ev_qos_bench" --mode policy_c_fixed --h264 "${H264}" --det-model "${DET}" \
    --llm-model "${LLM}" --duration-s 60 --target-fps 60 --max-new-tokens 64 \
    --llm-cpus 4 --llm-cpu-mask 0x0f --pace-ms 5 \
    --csv "${OUT}/qos_ablation.csv"

  # 3b. Policy C (Fixed Pacing 15 ms)
  sudo -n "${BUILD}/ev_qos_bench" --mode policy_c_fixed --h264 "${H264}" --det-model "${DET}" \
    --llm-model "${LLM}" --duration-s 60 --target-fps 60 --max-new-tokens 64 \
    --llm-cpus 4 --llm-cpu-mask 0x0f --pace-ms 15 \
    --csv "${OUT}/qos_ablation.csv"

  # 3c. Policy C (Adaptive Closed-Loop Pacing driven by RT EWMA latency > 12 ms)
  sudo -n "${BUILD}/ev_qos_bench" --mode policy_c_adaptive --h264 "${H264}" --det-model "${DET}" \
    --llm-model "${LLM}" --duration-s 60 --target-fps 60 --max-new-tokens 64 \
    --llm-cpus 4 --llm-cpu-mask 0x0f --adaptive-thresh-us 12000 --adaptive-max-pace-ms 20 \
    --dump "${OUT}/trace_policy_c.jsonl" --csv "${OUT}/qos_ablation.csv"
} | tee "${OUT}/qos_ablation.log"

echo "=== Part C: Convert FlightRecorder JSONL -> Perfetto JSON ==="
python3 "${TO_PERFETTO}" --input "${OUT}/trace_policy_a.jsonl" --output "${OUT}/co_located_trace_policy_a.json"
python3 "${TO_PERFETTO}" --input "${OUT}/trace_policy_c.jsonl" --output "${OUT}/co_located_trace_policy_c.json"
ls -lh "${OUT}"/*.json

echo "=== M10 BENCHMARKS COMPLETE ==="
