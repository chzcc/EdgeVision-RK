#!/usr/bin/env bash
set -euo pipefail

WS="/home/cat/edgeinfer-ws"
OUT="$WS/outputs/m12"
BIN="$WS/build_rel/edge_vision"
BASE_CFG="$WS/configs/m12_gateway.yaml"
SOAK_CFG="$OUT/m12_gateway_soak.yaml"
STORE="$WS/outputs/m12_soak_store"
DURATION_S="${1:-1800}"

mkdir -p "$OUT"
rm -rf "$STORE"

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
GW_PID=""
cleanup() {
    if [ -n "$GW_PID" ] && kill -0 "$GW_PID" 2>/dev/null; then
        kill -INT "$GW_PID" 2>/dev/null || true
        for _ in $(seq 1 20); do
            kill -0 "$GW_PID" 2>/dev/null || break
            sleep 0.5
        done
        kill -9 "$GW_PID" 2>/dev/null || true
    fi
    [ -n "$MOSQ_PID" ] && kill "$MOSQ_PID" 2>/dev/null || true
    [ -n "$MTX_PID" ] && kill "$MTX_PID" 2>/dev/null || true
    wait 2>/dev/null || true
    chown -R cat:cat "$OUT" "$STORE" 2>/dev/null || true
    restore_devfreq
}
trap cleanup EXIT

# Generate soak config: loop=true, dedicated store dir, no massive trace dump
sed -e 's/loop: false/loop: true/' \
    -e "s|store_dir: .*|store_dir: $STORE|" \
    -e 's|trace_dump_path: .*|trace_dump_path: ""|' \
    -e 's|shm_name: .*|shm_name: /ev_gateway_soak|' \
    "$BASE_CFG" > "$SOAK_CFG"

cat > "$OUT/mediamtx_soak.yml" <<'EOF'
logLevel: warn
rtspAddress: :8554
rtmp: no
hls: no
webrtc: no
srt: no
paths:
  ev:
EOF
/home/cat/.local/bin/mediamtx-v1.21.3 "$OUT/mediamtx_soak.yml" > "$OUT/mediamtx_soak.log" 2>&1 &
MTX_PID=$!

cat > "$OUT/mosquitto_soak.conf" <<'EOF'
listener 1883 127.0.0.1
allow_anonymous true
EOF
/usr/sbin/mosquitto -c "$OUT/mosquitto_soak.conf" > "$OUT/mosquitto_soak.log" 2>&1 &
MOSQ_PID=$!
sleep 1

CSV="$OUT/c7_soak_30m_monitor.csv"
echo "elapsed_s,parent_pid,parent_rss_kb,parent_fds,child_pid,child_rss_kb,child_fds,shm_ev_count,temp_c,mm_events" > "$CSV"

# Invoke this script via `sudo bash run_m12_soak_30m.sh 1800` so $GW_PID is a direct child.
"$BIN" --config "$SOAK_CFG" > "$OUT/c7_soak_30m.log" 2>&1 &
GW_PID=$!

# Wait for child to spawn & initialize
sleep 12
START=$(date +%s)
while true; do
    NOW=$(date +%s)
    ELAPSED=$((NOW - START))
    if ! kill -0 "$GW_PID" 2>/dev/null; then
        echo "SOAK_ABORT: edge_vision exited early at ${ELAPSED}s" >> "$OUT/c7_soak_30m.log"
        break
    fi
    CPID=$(pgrep -P "$GW_PID" | head -n 1 || echo "")
    PRSS=$(awk '/VmRSS/{print $2}' "/proc/$GW_PID/status" 2>/dev/null || echo 0)
    PFDS=$(ls "/proc/$GW_PID/fd" 2>/dev/null | wc -l)
    if [ -n "$CPID" ]; then
        CRSS=$(awk '/VmRSS/{print $2}' "/proc/$CPID/status" 2>/dev/null || echo 0)
        CFDS=$(ls "/proc/$CPID/fd" 2>/dev/null | wc -l)
    else
        CRSS=0
        CFDS=0
    fi
    SHM_CNT=$(ls /dev/shm/ev_* 2>/dev/null | wc -l)
    TEMP_C=$(awk '{printf "%.1f", $1/1000.0}' /sys/class/thermal/thermal_zone0/temp 2>/dev/null || echo 0)
    MM_EV=$(curl -sS --max-time 2 http://127.0.0.1:8080/health 2>/dev/null | sed -n 's/.*"events":\([0-9]*\).*/\1/p' || echo 0)
    echo "$ELAPSED,$GW_PID,$PRSS,$PFDS,${CPID:-0},$CRSS,$CFDS,$SHM_CNT,$TEMP_C,${MM_EV:-0}" >> "$CSV"
    if [ "$ELAPSED" -ge "$DURATION_S" ]; then
        break
    fi
    sleep 60
done

# Send clean SIGINT and verify exit + zero leftover children / shm
kill -INT "$GW_PID" 2>/dev/null || true
wait "$GW_PID"
GW_RC=$?
echo "SOAK_SIGINT_EXIT=$GW_RC" >> "$OUT/c7_soak_30m.log"
echo "LEFTOVER_PROCS=$(pgrep -af edge_vision || true)" >> "$OUT/c7_soak_30m.log"
echo "LEFTOVER_SHM=$(ls -la /dev/shm/ev_* 2>&1 || true)" >> "$OUT/c7_soak_30m.log"
GW_PID=""
echo "SOAK_DONE rc=$GW_RC"
