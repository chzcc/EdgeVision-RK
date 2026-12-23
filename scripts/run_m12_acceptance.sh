#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
OUT="$WS/outputs/m12"
BIN="$WS/build_rel/edge_vision"
BASE_CFG="$WS/configs/m12_gateway.yaml"
ACC_CFG="$OUT/m12_gateway_acc.yaml"
STORE="$WS/outputs/m12_store"
MEDIAMTX="/home/cat/.local/bin/mediamtx-v1.21.3"
GT_JSON="$WS/assets/video/m12_events_gt.json"
QRY_JSON="$WS/assets/video/m12_queries_24.json"

mkdir -p "$OUT"
rm -rf "$STORE" "$WS/outputs/c6_gateway_trace.jsonl"

save_devfreq() {
    for d in dmc fdab0000.npu fb000000.gpu; do
        echo "$d:gov=$(head -n 1 /sys/class/devfreq/$d/governor 2>/dev/null || echo NA) cur=$(head -n 1 /sys/class/devfreq/$d/cur_freq 2>/dev/null || echo NA) min=$(head -n 1 /sys/class/devfreq/$d/min_freq 2>/dev/null || echo NA) max=$(head -n 1 /sys/class/devfreq/$d/max_freq 2>/dev/null || echo NA)"
    done
    echo "dmc_poll=$(head -n 1 /sys/class/devfreq/dmc/polling_interval 2>/dev/null || echo NA)"
}

restore_devfreq() {
    echo dmc_ondemand | sudo tee /sys/class/devfreq/dmc/governor >/dev/null 2>&1 || true
    echo 50 | sudo tee /sys/class/devfreq/dmc/polling_interval >/dev/null 2>&1 || true
    echo rknpu_ondemand | sudo tee /sys/class/devfreq/fdab0000.npu/governor >/dev/null 2>&1 || true
    echo simple_ondemand | sudo tee /sys/class/devfreq/fb000000.gpu/governor >/dev/null 2>&1 || true
    echo 528000000 | sudo tee /sys/class/devfreq/dmc/min_freq >/dev/null 2>&1 || true
    echo 2112000000 | sudo tee /sys/class/devfreq/dmc/max_freq >/dev/null 2>&1 || true
    echo 300000000 | sudo tee /sys/class/devfreq/fdab0000.npu/min_freq >/dev/null 2>&1 || true
    echo 1000000000 | sudo tee /sys/class/devfreq/fdab0000.npu/max_freq >/dev/null 2>&1 || true
    rm -f /dev/shm/ev_* 2>/dev/null || true
    sudo rm -f /dev/shm/ev_* 2>/dev/null || true
    save_devfreq > "$OUT/devfreq-restore-m12.log"
    echo "shm_ev_count=$(ls /dev/shm/ev_* 2>/dev/null | wc -l)" >> "$OUT/devfreq-restore-m12.log"
    echo "librknnrt_sha256=$(sha256sum /lib/librknnrt.so | awk '{print $1}')" >> "$OUT/devfreq-restore-m12.log"
}

MTX_PID=""
MOSQ_PID=""
SUB_PID=""
PROBE_PID=""
GW_PID=""
cleanup() {
    if [ -n "$PROBE_PID" ] && kill -0 "$PROBE_PID" 2>/dev/null; then
        kill -INT "$PROBE_PID" 2>/dev/null || true
    fi
    if [ -n "$GW_PID" ] && kill -0 "$GW_PID" 2>/dev/null; then
        kill -INT "$GW_PID" 2>/dev/null || true
    fi
    [ -n "$SUB_PID" ] && kill "$SUB_PID" 2>/dev/null || true
    [ -n "$MOSQ_PID" ] && kill "$MOSQ_PID" 2>/dev/null || true
    [ -n "$MTX_PID" ] && kill "$MTX_PID" 2>/dev/null || true
    wait 2>/dev/null || true
    chown -R cat:cat "$OUT" "$STORE" "$WS/outputs/c6_gateway_trace.jsonl" 2>/dev/null || true
    restore_devfreq
}
trap cleanup EXIT

save_devfreq > "$OUT/devfreq-before-m12.log"

# Lock clocks for repeatable M12 acceptance numbers
echo userspace | sudo tee /sys/class/devfreq/dmc/governor >/dev/null
echo 1848000000 | sudo tee /sys/class/devfreq/dmc/max_freq >/dev/null
echo 1848000000 | sudo tee /sys/class/devfreq/dmc/min_freq >/dev/null
echo 1848000000 | sudo tee /sys/class/devfreq/dmc/userspace/set_freq >/dev/null
echo userspace | sudo tee /sys/class/devfreq/fdab0000.npu/governor >/dev/null
echo 1000000000 | sudo tee /sys/class/devfreq/fdab0000.npu/max_freq >/dev/null
echo 1000000000 | sudo tee /sys/class/devfreq/fdab0000.npu/min_freq >/dev/null
echo 1000000000 | sudo tee /sys/class/devfreq/fdab0000.npu/userspace/set_freq >/dev/null

# Create acceptance YAML with hold_after_eof_s: 35 and probe_interval_ms: 0
# (standalone resident ev_probe daemon attaches to /ev_gateway_trace below)
sed -e 's/max_frames: 0/max_frames: 0\n  hold_after_eof_s: 35/' \
    -e 's/probe_interval_ms: .*/probe_interval_ms: 0/' "$BASE_CFG" > "$ACC_CFG"

cat > "$OUT/mediamtx_m12.yml" <<'EOF'
logLevel: warn
rtspAddress: :8554
rtmp: no
hls: no
webrtc: no
srt: no
paths:
  ev:
EOF
"$MEDIAMTX" "$OUT/mediamtx_m12.yml" > "$OUT/mediamtx.log" 2>&1 &
MTX_PID=$!

cat > "$OUT/mosquitto_m12.conf" <<'EOF'
listener 1883 127.0.0.1
allow_anonymous true
EOF
/usr/sbin/mosquitto -c "$OUT/mosquitto_m12.conf" > "$OUT/mosquitto.log" 2>&1 &
MOSQ_PID=$!
sleep 1

mosquitto_sub -h 127.0.0.1 -p 1883 -t "edgevision/gateway/alerts" > "$OUT/c5_mqtt_alerts.jsonl" 2>&1 &
SUB_PID=$!
sleep 0.5

# Attach standalone resident ev_probe daemon to /ev_gateway_trace
# Invoke this script via `sudo bash run_m12_acceptance.sh` so $GW_PID and $PROBE_PID are direct children.
echo "=== Starting edge_vision --config $ACC_CFG ==="
"$BIN" --config "$ACC_CFG" > "$OUT/c7_gateway_acceptance.log" 2>&1 &
GW_PID=$!

for _ in $(seq 1 25); do
    [ -e /dev/shm/ev_gateway_trace ] && break
    sleep 0.2
done
if [ -e /dev/shm/ev_gateway_trace ]; then
    "$WS/build_rel/ev_probe" --shm /ev_gateway_trace --interval-ms 20 --duration-ms 0 > "$OUT/c6_ev_probe.log" 2>&1 &
    PROBE_PID=$!
fi

# Probe RTSP output stream once publishing starts
sleep 8
timeout 12 ffprobe -v error -rtsp_transport tcp \
    -show_entries stream=codec_name,width,height,r_frame_rate \
    -of default=noprint_wrappers=1 rtsp://127.0.0.1:8554/ev > "$OUT/c1_rtsp_ffprobe.log" 2>&1 || true

# Wait until EOF hold starts (logged in c7_gateway_acceptance.log), max 180s
for _ in $(seq 1 90); do
    if ! kill -0 "$GW_PID" 2>/dev/null; then
        break
    fi
    if grep -q "EOF reached, holding HTTP query server" "$OUT/c7_gateway_acceptance.log" 2>/dev/null; then
        break
    fi
    sleep 2
done

# Give MQTT/store 2s to flush last event, then run all 24 HTTP /search queries
sleep 2
curl -sS --max-time 5 "http://127.0.0.1:8080/health" > "$OUT/c5_health.json" 2>&1 || true
echo "" >> "$OUT/c5_health.json"

python3 - "$QRY_JSON" "$OUT/c5_search_results.json" <<'PYEOF'
import json, sys, urllib.parse, urllib.request
from pathlib import Path

queries = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
results = []
for q in queries:
    url = "http://127.0.0.1:8080/search?k=5&q=" + urllib.parse.quote(q["query"])
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        body = {"error": str(e), "results": []}
    results.append({**q, "response": body})
Path(sys.argv[2]).write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Ran {len(results)} HTTP /search queries -> {sys.argv[2]}")
PYEOF

# Stop standalone ev_probe cleanly before edge_vision unlinks shm
if [ -n "$PROBE_PID" ] && kill -0 "$PROBE_PID" 2>/dev/null; then
    kill -INT "$PROBE_PID" 2>/dev/null || true
    wait "$PROBE_PID" || true
    PROBE_PID=""
fi

# Send clean SIGINT and wait for exit
kill -INT "$GW_PID" 2>/dev/null || true
wait "$GW_PID"
GW_RC=$?
GW_PID=""
echo "GATEWAY_EXIT=$GW_RC" >> "$OUT/c7_gateway_acceptance.log"

# Fix ownership of outputs created under root so user scripts can archive cleanly
chown -R cat:cat "$OUT" "$STORE" "$WS/outputs/c6_gateway_trace.jsonl" 2>/dev/null || true

# Archive store, thumbs, and Perfetto trace
cp -f "$STORE/events.jsonl" "$OUT/c4_events.jsonl" 2>/dev/null || true
ls -lh "$STORE/thumbs/" > "$OUT/c4_thumbs_list.log" 2>&1 || true
cp -f "$WS/outputs/c6_gateway_trace.jsonl" "$OUT/c6_gateway_trace.jsonl" 2>/dev/null || true
TO_PERFETTO="$WS/src_sync/tools/to_perfetto.py"
if [ -f "$OUT/c6_gateway_trace.jsonl" ] && [ -f "$TO_PERFETTO" ]; then
    python3 "$TO_PERFETTO" --input "$OUT/c6_gateway_trace.jsonl" --output "$OUT/c6_gateway_trace.json" > "$OUT/c6_perfetto.log" 2>&1 || true
fi

# Score recall/FPR + latency + retrieval
python3 "$WS/scripts/score_m12_acceptance.py" \
    --gt "$GT_JSON" \
    --events "$OUT/c4_events.jsonl" \
    --search "$OUT/c5_search_results.json" \
    --out "$OUT/c7_acceptance_score.json" | tee "$OUT/c7_acceptance_score.log"

echo "ACCEPTANCE_DONE rc=$GW_RC"
