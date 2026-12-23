#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
BUILD="${WS}/build_rel"
OUT="${WS}/outputs/m11"
H264="${WS}/assets/video/coco_real_1080p.h264"
DET="${WS}/assets/models/yolov8n_6out_i8.rknn"
LLM="${WS}/assets/models/Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm"

DMC="/sys/class/devfreq/dmc"
NPU="/sys/class/devfreq/fdab0000.npu"
GPU="/sys/class/devfreq/fb000000.gpu"

TRIALS="${TRIALS:-5}"
DURATION_S="${DURATION_S:-60}"
COOLDOWN_S="${COOLDOWN_S:-60}"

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
  rm -f /dev/shm/ev_qos_flight_* /dev/shm/ev_ipc_shm_* /dev/shm/ev_probe_* || true
  {
    echo "timestamp=$(date -Is)"
    for d in "${DMC}" "${NPU}" "${GPU}"; do
      echo "$d gov=$(cat $d/governor) cur=$(cat $d/cur_freq) min=$(cat $d/min_freq) max=$(cat $d/max_freq)"
    done
    echo "dmc_polling_interval=$(cat ${DMC}/polling_interval)"
    echo "=== /dev/shm ev_* leftovers ==="
    ls -la /dev/shm/ev_* 2>&1 || true
    echo "=== system librknnrt.so ==="
    sha256sum /lib/librknnrt.so
  } > "${OUT}/devfreq-restore-a3.log"
}
trap cleanup EXIT INT TERM

sudo -n sh -c "echo userspace > ${DMC}/governor; echo 1848000000 > ${DMC}/userspace/set_freq"
sudo -n sh -c "echo userspace > ${NPU}/governor; echo 1000000000 > ${NPU}/userspace/set_freq"
sleep 0.5

CSV="${OUT}/a3_qos_repeated.csv"
LOG="${OUT}/a3_qos_repeated.log"
rm -f "${CSV}" "${LOG}"

run_one() {
  local trial="$1"
  local tag="$2"
  shift 2
  echo "=== TRIAL=${trial}/${TRIALS} TAG=${tag} start_temp_mc=$(cat /sys/class/thermal/thermal_zone0/temp) $(date -Is) ===" | tee -a "${LOG}"
  sudo -n "${BUILD}/ev_qos_bench" --tag "${tag}" --duration-s "${DURATION_S}" --target-fps 60 \
    --h264 "${H264}" --det-model "${DET}" --llm-model "${LLM}" --max-new-tokens 64 \
    --csv "${CSV}" "$@" 2>&1 | grep -E "QOS_RESULT|WARN|ERROR|Failed" | tee -a "${LOG}"
  echo "  cooldown ${COOLDOWN_S}s..." | tee -a "${LOG}"
  sleep "${COOLDOWN_S}"
}

for t in $(seq 1 "${TRIALS}"); do
  run_one "${t}" "solo_rt"             --mode solo_rt
  run_one "${t}" "solo_rt_2core"       --mode solo_rt_2core
  run_one "${t}" "solo_llm"            --mode solo_llm --llm-cpus 4 --llm-cpu-mask 0xf0
  run_one "${t}" "policy_a"            --mode policy_a --llm-cpus 4 --llm-cpu-mask 0xf0
  run_one "${t}" "policy_b"            --mode policy_b --llm-cpus 4 --llm-cpu-mask 0x0f
  run_one "${t}" "policy_c_fixed_5ms"  --mode policy_c_fixed --llm-cpus 4 --llm-cpu-mask 0x0f --pace-ms 5
  run_one "${t}" "policy_c_fixed_15ms" --mode policy_c_fixed --llm-cpus 4 --llm-cpu-mask 0x0f --pace-ms 15
  run_one "${t}" "policy_c_adaptive"   --mode policy_c_adaptive --llm-cpus 4 --llm-cpu-mask 0x0f --adaptive-thresh-us 12000 --adaptive-max-pace-ms 20
done

python3 "${WS}/src_sync/scripts/analyze_m11_qos.py" --csv "${CSV}" --out "${OUT}/a3_qos_stats.json" | tee "${OUT}/a3_qos_stats.log"
echo "=== A3 REPEATED QOS COMPLETE ==="
