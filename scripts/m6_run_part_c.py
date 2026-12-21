#!/usr/bin/env python3
"""Run the M6 Part C checks serially with existing SSH credentials."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shlex
import subprocess
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT.parent / "outputs/edgevision-m6-part-c"
BOARDS = {"4": "192.168.1.135", "1n": "192.168.1.139"}
MODELS = {
    "m2_fp16": "models/yolov8n_fp16.rknn",
    "m2_i8": "models/yolov8n_i8.rknn",
    "hybrid_head_outputs": "models/.cache/m6_part_b/hybrid_head_outputs/hybrid_head_outputs.rknn",
}
SAMPLE = "models/.cache/m2_sample.nv12"
PROBE = r"""
export LC_ALL=C
hostname; id; uname -m
command -v cmake; command -v flock
printf '\nEdgeVision processes\n'
ps -eo comm= | grep -Ex 'ev_eval|ev_infer_demo|edge_vision|ev_ipc' || true
printf '\nDevfreq topology\n'
for n in /sys/class/devfreq/*; do
    [ -d "$n" ] || continue
    ls -ld "$n"
    for f in available_frequencies available_governors governor cur_freq min_freq max_freq userspace/set_freq; do
        printf '\n%s\n' "$f"
        ls -l "$n/$f"; cat "$n/$f"
    done
done
printf '\nNoninteractive sudo policy\n'
sudo -n -l
rc=$?
printf 'sudo_list_exit=%s\n' "$rc"
"""
REMOTE = r"""
set -eu
export LC_ALL=C
exec 9>/tmp/edgevision-m3-hardware.lock
flock -n 9 || { echo hardware_lock=busy >&2; exit 73; }
echo hardware_lock=acquired >&2
processes() { ps -eo comm= | grep -Ex 'ev_eval|ev_infer_demo|edge_vision|ev_ipc' || true; }
existing=$(processes)
if [[ -n "$existing" ]]; then
    printf 'existing_edgevision_processes:\n%s\n' "$existing" >&2
    exit 73
fi
key_hash() {
    if [[ -f "$HOME/.ssh/authorized_keys" ]]; then sha256sum < "$HOME/.ssh/authorized_keys"; else echo absent; fi
}
before=$(key_hash)
work=$(mktemp -d /tmp/edgevision-m6-part-c.XXXXXXXX)
runner=
printf 'board=%s workspace=%s authorized_keys_before=%s\n' "$1" "$work" "$before" >&2
cleanup() {
    local rc=$? archive_rc=0 residual=0 proc cwd after same=no removed=no left
    trap - EXIT
    trap '' HUP INT TERM
    [[ ! -d "$work/evidence" ]] || tar -C "$work" -czf - evidence || archive_rc=$?
    cd /
    case "$work" in /tmp/edgevision-m6-part-c.????????) rm -rf -- "$work" || rc=125 ;; *) exit 125 ;; esac
    after=$(key_hash) || rc=125
    [[ "$before" != "$after" ]] || same=yes
    for proc in /proc/[0-9]*/cwd; do
        cwd=$(readlink "$proc" 2>/dev/null) || continue
        case "$cwd" in "$work"|"$work/"*|"$work (deleted)") residual=$((residual+1));; esac
    done
    left=$(processes | grep -c . || true)
    [[ -e "$work" ]] || removed=yes
    printf 'workspace=%s workspace_removed=%s residual_process_count=%s edgevision_process_count=%s authorized_keys_unchanged=%s authorized_keys_after=%s archive_exit=%s\n' \
        "$work" "$removed" "$residual" "$left" "$same" "$after" "$archive_rc" >&2
    printf 'remaining_part_c_workspaces:\n' >&2
    find /tmp -maxdepth 1 -type d -name 'edgevision-m6-part-c.*' -print >&2
    [[ "$residual:$left:$removed:$same:$archive_rc" == 0:0:yes:yes:0 ]] || exit 125
    exit "$rc"
}
terminate() {
    local signal=$1 rc=$2
    trap '' HUP INT TERM
    if [[ -n "$runner" ]]; then
        kill "-$signal" -- "-$runner" 2>/dev/null || kill "-$signal" "$runner" 2>/dev/null || true
        wait "$runner" || true
    fi
    exit "$rc"
}
trap cleanup EXIT
trap 'terminate HUP 129' HUP
trap 'terminate TERM 130' INT
trap 'terminate TERM 143' TERM
cd "$work"
mkdir evidence
tar -xf -
setsid --wait bash scripts/m6_part_c_board.sh "$1" "$2" >&2 &
runner=$!
wait "$runner"
"""


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def model_inputs():
    manifest = json.loads((ROOT / "models/yolov8n_manifest.json").read_text(encoding="utf-8-sig"))
    rows, checks, audit = [], [], []
    for name, path in MODELS.items():
        model = ROOT / path
        if name == "hybrid_head_outputs":
            manifest_path = model.with_suffix(".manifest.json")
            hybrid = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
            if hybrid["size_bytes"] != model.stat().st_size:
                raise ValueError(f"Unexpected size for {path}")
            expected = hybrid["model_sha256"]
        else:
            manifest_path = ROOT / "models/yolov8n_manifest.json"
            expected = manifest["model_sha256"][model.name]
        actual = sha256(model)
        audit.append(f"{name} {path} {actual} expected={expected} manifest={manifest_path.relative_to(ROOT)}")
        if actual != expected:
            audit.append("exit=1")
            (OUT / "model-sha256.log").write_text("\n".join(audit) + "\n", encoding="utf-8")
            raise ValueError(f"Manifest hash mismatch for {path}")
        checks.append(f"{actual}  {path}\n")
        rows.append(f"{name} {path}\n")
    frame_hash = sha256(ROOT / SAMPLE)
    checks.append(f"{frame_hash}  {SAMPLE}\n")
    audit.extend((f"sample {SAMPLE} {frame_hash}", "exit=0"))
    (OUT / "model-sha256.log").write_text("\n".join(audit) + "\n", encoding="utf-8")
    return "".join(rows), "".join(checks)


def ssh_command(board, remote):
    temp = Path(tempfile.gettempdir())
    identity = os.environ.get(
        "EV_BOARD_IDENTITY", str(temp / "edgevision-rk-m0-ssh-4e82051274f740f5ac9ae4c8a1e4b864/id_ed25519")
    )
    hosts = temp / "edgevision-m3-board4-known_hosts" if board == "4" else Path.home() / ".ssh/known_hosts"
    hosts = os.environ.get(f"EV_BOARD_{board.upper()}_KNOWN_HOSTS", str(hosts))
    command = [
        "ssh", "-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=8", "-o", "ServerAliveInterval=10",
        "-o", "ServerAliveCountMax=3", "-o", f"UserKnownHostsFile={hosts}", "-i", identity,
        f"cat@{BOARDS[board]}", remote,
    ]
    return command, identity


def probe(board):
    command, identity = ssh_command(board, "bash -c " + shlex.quote(PROBE))
    with (OUT / board / "devfreq-probe.log").open("wb") as log:
        log.write((subprocess.list2cmdline(command).replace(identity, "<existing identity>") + "\n").encode())
        log.flush()
        result = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        log.write(f"\nssh_exit={result.returncode}\n".encode())
    print(f"board={board} probe ssh_exit={result.returncode}", flush=True)
    return result.returncode


def verify(board, stage, model_rows, checks):
    target = OUT / board
    bundle_path = target / f"{stage}-input.tar"
    inputs = ["CMakeLists.txt", "src", "tests", "third_party", "scripts/m6_part_c_board.sh"]
    if board == "4":
        inputs.extend((*MODELS.values(), SAMPLE))
    with tarfile.open(bundle_path, "w") as bundle:
        for path in inputs:
            bundle.add(ROOT / path, path)
        if board == "4":
            for path, content in (("models.tsv", model_rows), ("inputs.sha256", checks)):
                data = content.encode()
                info = tarfile.TarInfo(path)
                info.size = len(data)
                bundle.addfile(info, io.BytesIO(data))

    remote = f"bash -c {shlex.quote(REMOTE)} m6-c {board} {stage}"
    command, identity = ssh_command(board, remote)
    archive_path = target / f"{stage}-board-evidence.tar.gz"
    log_path = target / f"{stage}-ssh-cleanup.log"
    with bundle_path.open("rb") as bundle, archive_path.open("wb") as archive, log_path.open("wb") as log:
        log.write((subprocess.list2cmdline(command).replace(identity, "<existing identity>") + "\n").encode())
        with subprocess.Popen(command, stdin=bundle, stdout=archive, stderr=subprocess.PIPE) as ssh:
            for line in ssh.stderr:
                log.write(line)
                log.flush()
                print(line.decode(errors="replace").rstrip(), flush=True)
            code = ssh.wait()
        log.write(f"\nssh_exit={code}\n".encode())
    if archive_path.stat().st_size:
        with tarfile.open(archive_path) as archive:
            for member in archive.getmembers():
                path = Path(member.name)
                if path.is_absolute() or ".." in path.parts or path.parts[0] != "evidence":
                    raise ValueError(f"Unexpected evidence path: {member.name}")
                if member.isdir():
                    continue
                if not member.isfile():
                    raise ValueError(f"Unexpected evidence type: {member.name}")
                output = target.joinpath(*path.parts[1:])
                output.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as stream:
                    output.write_bytes(stream.read())
    print(f"board={board} stage={stage} ssh_exit={code}", flush=True)
    return code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("probe", "full", "gates", "profile"))
    parser.add_argument("board", choices=(*BOARDS, "both"), default="both", nargs="?")
    args = parser.parse_args()
    if args.stage == "profile" and args.board != "4":
        parser.error("profile requires Board 4")
    boards = BOARDS if args.board == "both" else (args.board,)
    for board in boards:
        (OUT / board).mkdir(parents=True, exist_ok=True)
    model_rows, checks = model_inputs()
    statuses = [probe(board) for board in boards]
    if args.stage != "probe":
        statuses = [status or verify(board, args.stage, model_rows, checks) for board, status in zip(boards, statuses)]
    return next((status for status in statuses if status), 0)


if __name__ == "__main__":
    raise SystemExit(main())
