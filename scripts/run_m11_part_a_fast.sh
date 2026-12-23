#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
BUILD="${WS}/build_rel"
OUT="${WS}/outputs/m11"
COCO="${WS}/assets/coco_val2017"
CALIB="${WS}/assets/coco_calib"
EVAL31="${WS}/assets/coco_eval"
H264="${WS}/assets/video/coco_real_1080p.h264"
MODELS="${WS}/assets/models"
SCRIPTS="${WS}/src_sync/scripts"
PYDEPS="${WS}/pydeps/lib/python3.9/site-packages"

DMC="/sys/class/devfreq/dmc"
NPU="/sys/class/devfreq/fdab0000.npu"
GPU="/sys/class/devfreq/fb000000.gpu"

mkdir -p "${OUT}"

ORIG_DMC_GOV=$(cat "${DMC}/governor")
ORIG_DMC_MIN=$(cat "${DMC}/min_freq")
ORIG_DMC_MAX=$(cat "${DMC}/max_freq")
ORIG_DMC_POLL=$(cat "${DMC}/polling_interval")
ORIG_NPU_GOV=$(cat "${NPU}/governor")
ORIG_NPU_MIN=$(cat "${NPU}/min_freq")
ORIG_NPU_MAX=$(cat "${NPU}/max_freq")
ORIG_GPU_GOV=$(cat "${GPU}/governor")

cleanup() {
  sudo -n sh -c "echo ${ORIG_DMC_GOV} > ${DMC}/governor; echo ${ORIG_DMC_MIN} > ${DMC}/min_freq; echo ${ORIG_DMC_MAX} > ${DMC}/max_freq; echo ${ORIG_DMC_POLL} > ${DMC}/polling_interval" || true
  sudo -n sh -c "echo ${ORIG_NPU_GOV} > ${NPU}/governor; echo ${NPU_MIN:-$ORIG_NPU_MIN} > ${NPU}/min_freq; echo ${ORIG_NPU_MAX} > ${NPU}/max_freq" || true
  sudo -n sh -c "echo ${ORIG_GPU_GOV} > ${GPU}/governor" || true
  rm -f /dev/shm/ev_ipc_shm_* /dev/shm/ev_qos_flight_* /dev/shm/ev_probe_* || true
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
  } > "${OUT}/devfreq-restore-fast.log"
}
trap cleanup EXIT INT TERM

set_devfreq() {
  local dmc_hz="$1"
  local npu_hz="$2"
  sudo -n sh -c "echo userspace > ${DMC}/governor; echo ${dmc_hz} > ${DMC}/userspace/set_freq"
  sudo -n sh -c "echo userspace > ${NPU}/governor; echo ${npu_hz} > ${NPU}/userspace/set_freq"
  sleep 0.3
  echo "LOCKED dmc_cur=$(cat ${DMC}/cur_freq) npu_cur=$(cat ${NPU}/cur_freq) dmc_poll=$(cat ${DMC}/polling_interval)"
}

set_devfreq 1848000000 1000000000 > "${OUT}/devfreq-locked-fast.log"

echo "=== A4: Fair Cross-Process IPC Benchmark (5 modes) ==="
"${BUILD}/ev_ipc_bench" --h264 "${H264}" --frames 100 --warmup 20 --jpeg-quality 90 \
  | tee "${OUT}/a4_ipc_fair_bench.log"

echo "=== A5: LLM Measured DMC Bandwidth (polling_interval=10ms, sampler=100Hz) ==="
sudo -n sh -c "echo 10 > ${DMC}/polling_interval"
rm -f "${OUT}/a5_llm_dmc_bw.csv"
{
  for dmc in 528000000 1848000000; do
    set_devfreq "${dmc}" 1000000000
    "${BUILD}/ev_llm_bench" \
      --model "${MODELS}/Qwen2.5-1.5B-Instruct-rk3588-w8a8-opt-1-hybrid-ratio-0.0.rkllm" \
      --prompt-lens 256 --max-new-tokens 64 --runs 3 --warmup 1 \
      --cpus 4 --cpu-mask 0xf0 --sample-dmc-hz 100 \
      --tag "1.5b_dmc${dmc}_npu1000000000" --csv "${OUT}/a5_llm_dmc_bw.csv"
  done
} | tee "${OUT}/a5_llm_dmc_bw.log"
sudo -n sh -c "echo ${ORIG_DMC_POLL} > ${DMC}/polling_interval"

set_devfreq 1848000000 1000000000 >> "${OUT}/devfreq-locked-fast.log"

echo "=== A1: YOLOv8n 9-out vs 6-out COCO 500 Evaluation + 31-Image Parity ==="
# Prepare 20-image calib list inside COCO dir for m6_make_eval_set.py
ls "${CALIB}"/*.jpg | xargs -n1 basename | awk '{print "val2017/" $0}' > "${COCO}/coco_subset_20.txt"
python3 "${SCRIPTS}/m6_make_eval_set.py" --cache "${COCO}" --output "${OUT}"

{
  echo "--- ev_eval yolov8n_i8 (9-out default) ---"
  "${BUILD}/ev_eval" --model "${MODELS}/yolov8n_i8.rknn" \
    --list "${COCO}/m6_eval_500.txt" --out "${OUT}/a1_yolov8n_i8_500.json" \
    --conf 0.001 --nms 0.7 --max-det 300 --core 0
  echo "--- ev_eval yolov8n_6out_i8 (zerocopy_nc1hwc2_neon) ---"
  "${BUILD}/ev_eval" --model "${MODELS}/yolov8n_6out_i8.rknn" \
    --list "${COCO}/m6_eval_500.txt" --out "${OUT}/a1_yolov8n_6out_i8_500.json" \
    --conf 0.001 --nms 0.7 --max-det 300 --core 0 --zero-copy-output --backend neon
} | tee "${OUT}/a1_eval.log"

echo "--- A1 31-image parity (yolov8n_6out_i8) ---"
ls "${EVAL31}"/*.jpg | xargs -n1 basename | sort > "${OUT}/coco_eval_31.txt"
python3 "${SCRIPTS}/check_m7_parity.py" \
  --bin "${BUILD}/ev_seg_bench" --model "${MODELS}/yolov8n_6out_i8.rknn" \
  --eval-dir "${EVAL31}" --list "${OUT}/coco_eval_31.txt" \
  --out "${OUT}/parity_31_6out.json" | tee "${OUT}/parity_31_6out.log"

if PYTHONPATH="${PYDEPS}" python3 -c "import pycocotools" >/dev/null 2>&1; then
  PYTHONPATH="${PYDEPS}" python3 "${SCRIPTS}/m6_coco_score.py" \
    --annotations "${COCO}/instances_val2017_subset500.json" \
    --results "${OUT}/a1_yolov8n_i8_500.json" \
    --csv "${OUT}/a1_yolov8n_i8_500.csv" \
    --summary "${OUT}/a1_yolov8n_i8_500.summary.json" | tee "${OUT}/a1_score_i8.log"
  PYTHONPATH="${PYDEPS}" python3 "${SCRIPTS}/m6_coco_score.py" \
    --annotations "${COCO}/instances_val2017_subset500.json" \
    --results "${OUT}/a1_yolov8n_6out_i8_500.json" \
    --csv "${OUT}/a1_yolov8n_6out_i8_500.csv" \
    --summary "${OUT}/a1_yolov8n_6out_i8_500.summary.json" | tee "${OUT}/a1_score_6out.log"
else
  echo "NOTE: pycocotools not installed on board; score JSONs on host."
fi

echo "=== A2: CLIP-ViT-B/32 COCO 1k Retrieval + Bootstrap 95% CI ==="
python3 "${SCRIPTS}/prepare_clip_coco1k.py" \
  --coco-dir "${COCO}" --calib-dir "${CALIB}" --tok-dir "${WS}/assets/clip_tok" \
  --out-dir "${COCO}/clip1k" --manifest "${OUT}/clip_coco1k_manifest.json"

"${BUILD}/ev_clip_bench" --mode vit_ab \
  --eval-dir "${COCO}/val2017" \
  --list "${COCO}/clip1k/coco1k_images.txt" \
  --text-model "${MODELS}/clip_text_fp16.rknn" \
  --queries "${COCO}/clip1k/coco1k_queries.txt" \
  --ranks-out "${OUT}/clip_1k_ranks" \
  --variant "fp16:${MODELS}/clip_images_fp16.rknn" \
  --variant "i8:${MODELS}/clip_images_i8.rknn" \
  --variant "hybrid:${MODELS}/clip_images_hybrid.rknn" \
  --variant "hyb_norm:${MODELS}/clip_images_hyb_norm.rknn" \
  | tee "${OUT}/a2_clip_1k.log"

python3 "${SCRIPTS}/eval_clip_bootstrap.py" \
  --ranks-dir "${OUT}/clip_1k_ranks" \
  --out "${OUT}/a2_clip_1k_bootstrap.json" | tee "${OUT}/a2_clip_1k_bootstrap.log"

echo "=== M11 PART A FAST SUITE COMPLETE ==="
