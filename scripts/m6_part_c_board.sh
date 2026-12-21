#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
board=$1 stage=$2
rk=OFF
[[ "$board" != 4 ]] || rk=ON
out=evidence

command_line() { printf '$'; printf ' %q' "$@"; printf '\n'; }
run() {
    command_line "$@"
    local rc=0
    "$@" || rc=$?
    printf 'exit=%s\n' "$rc"
    return "$rc"
}

build() {
    local mode=$1 type=Debug asan=OFF tsan=OFF flags='-Wall -Wextra -Werror'
    local -a extra=() sanitizers=()
    case "$mode" in
        release) type=Release ;;
        asan)
            asan=ON flags+=' -fno-pie'
            extra=(-DCMAKE_POSITION_INDEPENDENT_CODE=OFF -DCMAKE_EXE_LINKER_FLAGS=-no-pie)
            sanitizers=(ASAN_OPTIONS=detect_leaks=1:halt_on_error=1 LSAN_OPTIONS=exitcode=23) ;;
        tsan) tsan=ON; sanitizers=(TSAN_OPTIONS=halt_on_error=1:exitcode=66) ;;
    esac
    printf 'board=%s mode=%s configure/build/CTest\n' "$board" "$mode" >&2
    run cmake -S . -B "$mode" "-DCMAKE_BUILD_TYPE=$type" "-DCMAKE_CXX_FLAGS=$flags" \
        -DEV_BUILD_CAPTURE=ON -DEV_BUILD_IPC=ON -DEV_BUILD_TESTS=ON "-DEV_BUILD_RK3588=$rk" \
        "-DEV_ENABLE_ASAN=$asan" "-DEV_ENABLE_TSAN=$tsan" "${extra[@]}" \
        -DCMAKE_EXPORT_COMPILE_COMMANDS=ON >"$out/$mode-configure.log" 2>&1 || return
    local rc=0 warnings
    run cmake --build "$mode" --parallel 3 >"$out/$mode-build.log" 2>&1 || rc=$?
    warnings=$(grep -ic 'warning:' "$out/$mode-build.log" || true)
    printf 'warning_lines=%s\n' "$warnings" >>"$out/$mode-build.log"
    [[ "$rc" == 0 && "$warnings" == 0 ]] || return 1
    [[ "$stage" != profile ]] || return 0
    (cd "$mode" && run env "${sanitizers[@]}" ctest --output-on-failure) \
        >"$out/$mode-ctest.log" 2>&1 || return
    printf 'board=%s mode=%s passed\n' "$board" "$mode" >&2
}

{
    run uname -a
    run c++ --version
    run cmake --version
    run sha256sum src/inference/rknn_detector.cpp src/inference/rknn_detector.hpp \
        src/inference/infer_demo.cpp tests/test_postprocess.cpp
} >"$out/environment.log" 2>&1

status=0
release_ready=no
modes=(release asan tsan)
[[ "$stage" != profile ]] || modes=(release)
for mode in "${modes[@]}"; do
    if build "$mode"; then
        [[ "$mode" != release ]] || release_ready=yes
    else
        status=1
        printf 'board=%s mode=%s failed, see logs\n' "$board" "$mode" >&2
    fi
done
if [[ "$board" != 4 || "$release_ready" != yes ]]; then
    exit "$status"
fi

demo=release/ev_infer_demo
if [[ "$stage" != profile ]]; then
    {
        run "$demo" --help
        for option in missing-path pool-conflict; do
            rc=0
            args=(--perf-detail)
            expected='Missing value for --perf-detail'
            if [[ "$option" == pool-conflict ]]; then
                args=(--perf-detail unused.txt --pool 3)
                expected='--perf-detail requires a single RKNN context'
            fi
            run "$demo" --model unused --input unused "${args[@]}" >"$out/cli-$option.log" 2>&1 || rc=$?
            cat "$out/cli-$option.log"
            if [[ "$rc" != 1 ]] || ! grep -Fq -- "$expected" "$out/cli-$option.log"; then
                status=1
            fi
        done
    } >"$out/cli-validation.log" 2>&1
fi
[[ "$stage" != gates ]] || exit "$status"

run sha256sum -c inputs.sha256 >"$out/input-sha256.log" 2>&1
run ldd "$demo" >"$out/runtime-library.log" 2>&1
runtime=$(awk '$1 == "librknnrt.so" { print $3 }' "$out/runtime-library.log")
run sha256sum "$runtime" >>"$out/runtime-library.log" 2>&1

npu=/sys/class/devfreq/fdab0000.npu
dmc=/sys/class/devfreq/dmc
restore_log=$out/devfreq-restore.log
active=
declare -A original_governor original_min original_max original_cur original_set dirty

read_state() {
    local node=$1
    cat "$node/governor" "$node/cur_freq" "$node/min_freq" "$node/max_freq" | paste -sd ' '
}

sample() {
    local label=$1 node governor cur min max
    for node in "$npu" "$dmc"; do
        [[ -v original_governor[$node] ]] || continue
        read -r governor cur min max <<<"$(read_state "$node")"
        [[ -n "$governor" && "$cur" =~ ^[0-9]+$ && "$min" =~ ^[0-9]+$ && "$max" =~ ^[0-9]+$ ]] || return 1
        printf '%s %s node=%s governor=%s cur_freq=%s min_freq=%s max_freq=%s\n' \
            "$(date -Is)" "$label" "${node##*/}" "$governor" "$cur" "$min" "$max"
    done
}

snapshot() {
    local node=$1 governor cur min max
    read -r governor cur min max <<<"$(read_state "$node")"
    [[ -n "$governor" && "$cur" =~ ^[0-9]+$ && "$min" =~ ^[0-9]+$ && "$max" =~ ^[0-9]+$ ]]
    original_governor[$node]=$governor original_cur[$node]=$cur
    original_min[$node]=$min original_max[$node]=$max
    if [[ "$governor" == userspace ]]; then
        original_set[$node]=$(cat "$node/userspace/set_freq")
    fi
}

write_value() {
    local node=$1 field=$2 value=$3 actual rc=0
    actual=$(cat "$node/$field") || return
    [[ "$actual" != "$value" ]] || return 0
    dirty[$node]=yes
    {
        printf '$ printf %q %q | sudo -n tee %q\n' '%s\n' "$value" "$node/$field"
        printf '%s\n' "$value" | sudo -n tee "$node/$field" || rc=$?
        actual=$(cat "$node/$field") || rc=1
        printf 'exit=%s readback=%s expected=%s\n' "$rc" "$actual" "$value"
    } >>"$restore_log" 2>&1
    [[ "$rc" == 0 && "$actual" == "$value" ]]
}

bounds() {
    local node=$1 lo=$2 hi=$3 current_max
    current_max=$(cat "$node/max_freq") || return
    if (( lo > current_max )); then
        write_value "$node" max_freq "$hi" && write_value "$node" min_freq "$lo"
    else
        write_value "$node" min_freq "$lo" && write_value "$node" max_freq "$hi"
    fi
}

restore_node() {
    local node=$1 rc=0
    if [[ -v dirty[$node] ]]; then
        bounds "$node" "${original_min[$node]}" "${original_max[$node]}" || rc=1
        write_value "$node" governor "${original_governor[$node]}" || rc=1
        if [[ -v original_set[$node] ]]; then
            write_value "$node" userspace/set_freq "${original_set[$node]}" || rc=1
        fi
    fi
    return "$rc"
}

finish() {
    local rc=$? recovery=0 node governor cur min max attempt
    trap - EXIT
    trap '' HUP INT TERM
    if [[ -n "$active" ]]; then
        kill -TERM -- "-$active" 2>/dev/null || kill -TERM "$active" 2>/dev/null || true
        wait "$active" || true
    fi
    printf 'restore_begin status=%s\n' "$rc" >>"$restore_log"
    for node in "$dmc" "$npu"; do
        [[ -v original_governor[$node] ]] || continue
        restore_node "$node" || recovery=1
    done
    for attempt in {1..5}; do
        local same_current=yes
        sample "after/$attempt" >>"$restore_log" 2>&1 || recovery=1
        for node in "$npu" "$dmc"; do
            [[ -v original_governor[$node] ]] || continue
            read -r governor cur min max <<<"$(read_state "$node")"
            [[ "$governor:$min:$max" == "${original_governor[$node]}:${original_min[$node]}:${original_max[$node]}" ]] || recovery=1
            [[ "$cur" == "${original_cur[$node]}" ]] || same_current=no
        done
        [[ "$same_current" != yes ]] || break
        sleep 1
    done
    printf 'restored=%s current_matches_before=%s\n' "$([[ "$recovery" == 0 ]] && echo yes || echo no)" "$same_current" >>"$restore_log"
    tail -n 5 "$restore_log" >&2
    [[ "$recovery" == 0 ]] || exit 125
    exit "$rc"
}

frequencies() { tr ' ' '\n' <"$1/available_frequencies" | grep -Ex '[0-9]+' | sort -nu; }
lock_clock() {
    local node=$1 freq=$2 actual
    write_value "$node" governor performance && bounds "$node" "$freq" "$freq" || return
    actual=$(cat "$node/cur_freq") || return
    printf 'lock node=%s requested=%s observed=%s\n' "$node" "$freq" "$actual" >>"$restore_log"
    [[ "$actual" == "$freq" ]]
}

benchmark() {
    local log=$1 rc=0
    shift
    printf 'board=4 %s\n' "$log" >&2
    sample "during/$log/before" >>"$restore_log"
    command_line timeout --kill-after=5s 240s "$demo" "$@" >"$log"
    timeout --kill-after=5s 240s "$demo" "$@" >>"$log" 2>&1 &
    active=$!
    while kill -0 "$active" 2>/dev/null; do
        sample "during/$log/running" >>"$restore_log"
        sleep 1
    done
    wait "$active" || rc=$?
    active=
    printf 'exit=%s\n' "$rc" >>"$log"
    sample "during/$log/after" >>"$restore_log"
    [[ "$rc" == 0 ]] && grep -q 'RKNN SDK=1\.5\.0 ' "$log"
}

sweep_point() {
    local axis=$1 freq=$2 name path
    while read -r name path; do
        local args=(--model "$path" --input "$frame")
        benchmark "$out/sweep/$axis-$freq-$name.core0.log" "${args[@]}" \
            --input-dmabuf --core-mask 1 --loops 300 || status=1
        benchmark "$out/sweep/$axis-$freq-$name.pool3.log" "${args[@]}" \
            --pool 3 --loops 500 || status=1
    done <models.tsv
}

mkdir -p "$out/perf_detail" "$out/sweep" "$out/want-float"
frame=models/.cache/m2_sample.nv12
snapshot "$npu"
if [[ -d "$dmc" ]]; then snapshot "$dmc"; fi
sample before >"$restore_log"
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
mapfile -t npu_freqs < <(frequencies "$npu")
[[ "${#npu_freqs[@]}" -ge 3 ]]
npu_max=${npu_freqs[-1]}
lock_clock "$npu" "$npu_max"

dmc_freqs=()
if [[ -r "$dmc/available_frequencies" ]]; then mapfile -t dmc_freqs < <(frequencies "$dmc"); fi
scenario=B
if [[ "${#dmc_freqs[@]}" -ge 3 ]]; then
    dmc_max=${dmc_freqs[-1]}
    dmc_points=("${dmc_freqs[0]}" "${dmc_freqs[${#dmc_freqs[@]} / 2]}" "$dmc_max")
    if lock_clock "$dmc" "${dmc_points[0]}" && lock_clock "$dmc" "${dmc_points[1]}" &&
        lock_clock "$dmc" "$dmc_max"; then
        scenario=A
    fi
fi
if [[ "$scenario" == B ]]; then
    printf 'DMC missing, fewer than three OPPs, or write/readback failed (see lines above)\n' >>"$restore_log"
    if [[ -v original_governor[$dmc] ]]; then restore_node "$dmc"; fi
fi

while read -r name path; do
    args=(--model "$path" --input "$frame" --input-dmabuf --core-mask 1)
    benchmark "$out/perf_detail/$name.run.log" "${args[@]}" --loops 1 \
        --perf-detail "$out/perf_detail/$name.txt" || status=1
    if [[ "$name" != m2_i8 ]]; then
        benchmark "$out/want-float/$name.default.log" "${args[@]}" --loops 300 || status=1
        benchmark "$out/want-float/$name.raw.log" "${args[@]}" --loops 300 --raw-fp16-output || status=1
    fi
done <models.tsv

if [[ "$scenario" == A ]]; then
    for freq in "${dmc_points[@]}"; do
        if ! lock_clock "$dmc" "$freq"; then
            printf 'DMC lock failed during the sweep, restoring DMC and falling back to the NPU sweep\n' >>"$restore_log"
            restore_node "$dmc"
            scenario=B
            break
        fi
        sweep_point dmc "$freq"
    done
fi
printf 'scenario=%s\n' "$scenario" >>"$restore_log"
for freq in "${npu_freqs[0]}" "${npu_freqs[${#npu_freqs[@]} / 2]}" "$npu_max"; do
    if [[ "$scenario" == A && "$freq" == "$npu_max" ]]; then
        printf 'npu high point reuses dmc-%s (same DMC/NPU setting)\n' "$dmc_max" >>"$restore_log"
        continue
    fi
    lock_clock "$npu" "$freq"
    sweep_point npu "$freq"
done
exit "$status"
