#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
BUILD="${WS}/build_rel"
OUT="${WS}/outputs/m9"
MODELS="${WS}/assets/models"
H264="${WS}/assets/video/coco_real_1080p.h264"

M_05B_W8A8="${MODELS}/Qwen2.5-0.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm"
M_05B_G128="${MODELS}/Qwen2.5-0.5B-Instruct-rk3588-w8a8_g128-opt-1-hybrid-ratio-0.0.rkllm"
M_15B_W8A8="${MODELS}/Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm"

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

restore_devfreq() {
  sudo -n sh -c "echo ${ORIG_DMC_GOV} > ${DMC}/governor; echo ${ORIG_DMC_MIN} > ${DMC}/min_freq; echo ${ORIG_DMC_MAX} > ${DMC}/max_freq" || true
  sudo -n sh -c "echo ${ORIG_NPU_GOV} > ${NPU}/governor; echo ${ORIG_NPU_MIN} > ${NPU}/min_freq; echo ${ORIG_NPU_MAX} > ${NPU}/max_freq" || true
  sudo -n sh -c "echo ${ORIG_GPU_GOV} > ${GPU}/governor" || true
  {
    echo "timestamp=$(date -Is)"
    for d in "${DMC}" "${NPU}" "${GPU}"; do
      echo "$d gov=$(cat $d/governor) cur=$(cat $d/cur_freq) min=$(cat $d/min_freq) max=$(cat $d/max_freq)"
    done
    echo "=== system librknnrt.so ==="
    sha256sum /lib/librknnrt.so
  } > "${OUT}/devfreq-restore.log"
}
trap restore_devfreq EXIT INT TERM

set_devfreq() {
  local dmc_hz="$1"
  local npu_hz="$2"
  sudo -n sh -c "echo userspace > ${DMC}/governor; echo ${dmc_hz} > ${DMC}/userspace/set_freq"
  sudo -n sh -c "echo userspace > ${NPU}/governor; echo ${npu_hz} > ${NPU}/userspace/set_freq"
  sleep 0.3
  echo "LOCKED dmc_req=${dmc_hz} dmc_cur=$(cat ${DMC}/cur_freq) npu_req=${npu_hz} npu_cur=$(cat ${NPU}/cur_freq)"
}

{
  echo "timestamp=$(date -Is)"
  echo "dmc_avail=$(cat ${DMC}/available_frequencies)"
  echo "npu_avail=$(cat ${NPU}/available_frequencies)"
  echo "dmc_orig=${ORIG_DMC_GOV} (${ORIG_DMC_MIN}..${ORIG_DMC_MAX})"
  echo "npu_orig=${ORIG_NPU_GOV} (${ORIG_NPU_MIN}..${ORIG_NPU_MAX})"
  set_devfreq 1848000000 1000000000
} > "${OUT}/devfreq-locked.log"

echo "=== Part A: Cross-process SCM_RIGHTS dma-buf zero-copy vs tmpfs JPEG ==="
"${BUILD}/ev_ipc_bench" --h264 "${H264}" --frames 100 --warmup 20 --jpeg-quality 90 \
  | tee "${OUT}/ipc_dmabuf_bench.log"

echo "=== Part B: 3-Model Matrix @ DMC=1848 MHz, NPU=1000 MHz ==="
rm -f "${OUT}/llm_models_matrix.csv"
{
  "${BUILD}/ev_llm_bench" --model "${M_05B_W8A8}" --prompt-lens 64,256,512 \
    --max-new-tokens 64 --runs 3 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
    --tag qwen2.5-0.5b-w8a8 --csv "${OUT}/llm_models_matrix.csv"
  "${BUILD}/ev_llm_bench" --model "${M_05B_G128}" --prompt-lens 64,256,512 \
    --max-new-tokens 64 --runs 3 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
    --tag qwen2.5-0.5b-w8a8_g128 --csv "${OUT}/llm_models_matrix.csv"
  "${BUILD}/ev_llm_bench" --model "${M_15B_W8A8}" --prompt-lens 64,256,512 \
    --max-new-tokens 64 --runs 3 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
    --tag qwen2.5-1.5b-w8a8 --csv "${OUT}/llm_models_matrix.csv"
} | tee "${OUT}/llm_models_matrix.log"

echo "=== Part C: DMC x NPU Roofline Sweep ==="
rm -f "${OUT}/llm_roofline_sweep.csv"
{
  # Sweep 1: Vary DMC @ fixed NPU=1000 MHz (1.5B W8A8)
  for dmc in 528000000 1560000000 1848000000; do
    set_devfreq "${dmc}" 1000000000
    "${BUILD}/ev_llm_bench" --model "${M_15B_W8A8}" --prompt-lens 256 \
      --max-new-tokens 64 --runs 2 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
      --tag "1.5b_dmc${dmc}_npu1000000000" --csv "${OUT}/llm_roofline_sweep.csv"
  done

  # Sweep 2: Vary NPU @ fixed DMC=1848 MHz (1.5B W8A8)
  for npu in 300000000 700000000 1000000000; do
    set_devfreq 1848000000 "${npu}"
    "${BUILD}/ev_llm_bench" --model "${M_15B_W8A8}" --prompt-lens 256 \
      --max-new-tokens 64 --runs 2 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
      --tag "1.5b_dmc1848000000_npu${npu}" --csv "${OUT}/llm_roofline_sweep.csv"
  done

  # Cross-check 0.5B W8A8 DMC scaling (528 vs 1848 MHz)
  for dmc in 528000000 1848000000; do
    set_devfreq "${dmc}" 1000000000
    "${BUILD}/ev_llm_bench" --model "${M_05B_W8A8}" --prompt-lens 256 \
      --max-new-tokens 64 --runs 2 --warmup 1 --cpus 4 --cpu-mask 0xf0 \
      --tag "0.5b_dmc${dmc}_npu1000000000" --csv "${OUT}/llm_roofline_sweep.csv"
  done
} | tee "${OUT}/llm_roofline_sweep.log"

echo "=== M9 BENCHMARKS COMPLETE ==="
