#!/usr/bin/env bash
set -eu

if [[ $# -ne 3 ]]; then
    echo "Usage: bash $0 sim1.mp4 sim2.mp4 sim3.mp4" >&2
    echo "Use recorded 1920x1080 H.264, 15 FPS, GOP 15, no B-frames." >&2
    exit 2
fi

for clip in "$@"; do
    if [[ ! -f "$clip" || ! -r "$clip" ]]; then
        printf 'Cannot read %s\n' "$clip" >&2
        exit 2
    fi
done

pids=()
cleanup() {
    trap '' INT TERM
    if (( ${#pids[@]} )); then
        kill -TERM "${pids[@]}" 2>/dev/null || true
        wait "${pids[@]}" 2>/dev/null || true
    fi
}
termination=0
starting=1
on_signal() {
    termination=$1
    if (( !starting )); then exit "$termination"; fi
}
trap cleanup EXIT
trap 'on_signal 130' INT
trap 'on_signal 143' TERM

channel=1
for clip in "$@"; do
    ffmpeg -nostdin -stream_loop -1 -re -i "$clip" -map 0:v:0 -c:v copy \
        -f rtsp -rtsp_transport tcp "rtsp://127.0.0.1:8554/sim${channel}" &
    pids+=("$!")
    if (( termination )); then exit "$termination"; fi
    ((channel += 1))
done

starting=0
if (( termination )); then exit "$termination"; fi
status=0
for pid in "${pids[@]}"; do
    wait "$pid" || status=$?
done
exit "$status"
