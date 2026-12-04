#!/usr/bin/env python3
"""Detached board-local EdgeVision supervisor. See --help for start/status/stop."""

import argparse
from contextlib import nullcontext
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import shlex
import shutil
import signal
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parents[1]
PROC = Path("/proc")
SYS = Path("/sys")
LOCK = Path("/tmp/edgevision-m3-hardware.lock")
APP_NAMES = {"ev_ipc", "edge_vision", "mosquitto", "mosquitto_sub", "mediamtx-v1.21.", "ffmpeg"}
RTSP_PORT = 8554
MQTT_PORT = 1883


def read(path):
    try:
        return path.read_text().strip()
    except OSError:
        return None


def write_json(path, value):
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(value) + "\n")
    pending.replace(path)


def capture(command, timeout=5):
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
        return {"exit": result.returncode, "stdout": result.stdout, "stderr": result.stderr}
    except (OSError, subprocess.TimeoutExpired) as error:
        return {"exit": None, "error": str(error)}


def devfreq_dirs():
    return sorted(path for path in (SYS / "class/devfreq").glob("*")
                  if "rknpu" in path.name or path.name.endswith(".npu"))


def listeners(board):
    ports = {str(RTSP_PORT)}
    if board == "4":
        ports.add(str(MQTT_PORT))
    result = capture(["ss", "-H", "-ltnp"])
    if result["exit"] != 0:
        raise RuntimeError(f"listener query failed: {result}")
    return [line for line in result["stdout"].splitlines() if line.split()[3].rsplit(":", 1)[-1] in ports]


def process_identity(pid):
    raw = read(PROC / str(pid) / "stat")
    if raw:
        fields = raw.rsplit(")", 1)[1].split()
        if fields[0] != "Z":
            return fields[19]  # /proc stat field 22, start time.
    return None


def app_processes():
    return sorted(int(path.parent.name) for path in PROC.glob("[0-9]*/comm")
                  if read(path) in APP_NAMES and process_identity(path.parent.name))


def user_home():
    return Path(pwd.getpwnam(os.environ.get("SUDO_USER", pwd.getpwuid(os.getuid()).pw_name)).pw_dir)


def system_state():
    keys = user_home() / ".ssh/authorized_keys"
    digest = hashlib.sha256(keys.read_bytes()).hexdigest() if keys.exists() else None
    iw = shutil.which("iw") or "/usr/sbin/iw"
    return {
        "authorized_keys_sha256": digest,
        "wifi_power_save": capture([iw, "dev", "wlan0", "get", "power_save"]),
        "devfreq_governors": {str(path): read(path) for path in
                              sorted((SYS / "class/devfreq").glob("*/governor"))},
    }


def hardware_sample():
    zones = sorted((SYS / "class/thermal").glob("thermal_zone*"))
    policies = sorted((SYS / "devices/system/cpu/cpufreq").glob("policy*"))
    load = SYS / "kernel/debug/rknpu/load"
    npu_load = read(load)
    if npu_load is None and os.geteuid() != 0:
        npu_load = capture(["sudo", "-n", "cat", str(load)])
    return {
        "temperatures_mc": {zone.name: {"type": read(zone / "type"), "temp": read(zone / "temp")}
                            for zone in zones},
        "cpu_khz": {policy.name: {"cpus": read(policy / "related_cpus"),
                                "freq": read(policy / "scaling_cur_freq")} for policy in policies},
        "npu": {path.name: {"freq_hz": read(path / "cur_freq"), "governor": read(path / "governor")}
                for path in devfreq_dirs()},
        "npu_load": npu_load,
    }


def resources(pid):
    base = PROC / str(pid)
    status = read(base / "status") or ""
    rss = next((int(line.split()[1]) for line in status.splitlines() if line.startswith("VmRSS:")), None)
    try:
        fds = sum(1 for _ in (base / "fd").iterdir())
    except OSError:
        fds = None
    return {"pid": pid, "rss_kib": rss, "fds": fds}


class Supervisor:
    def __init__(self, args):
        self.args = args
        self.output = args.run_dir
        self.children = {}
        self.profilers = {}
        self.sim_publishers = {}
        self.original_governors = {}
        self.stop_signal = None
        self.app_pid = None
        self.elapsed = 0

    def request_stop(self, signum, _frame):
        self.stop_signal = signum

    def launch(self, label, command, *, profiler=False, separate_stderr=False):
        argv = [str(value) for value in command]
        print("$", shlex.join(argv), flush=True)
        stderr = (self.output / f"{label}-stderr.log")
        with (self.output / (label + ".log")).open("wb") as log, \
                (stderr.open("wb") if separate_stderr else nullcontext(subprocess.STDOUT)) as err:
            child = subprocess.Popen(argv, cwd=ROOT, stdin=subprocess.DEVNULL,
                                     stdout=log, stderr=err, start_new_session=True)
        group = self.profilers if profiler else self.children
        group[label] = child
        print(f"{label}_pid={child.pid}", flush=True)
        return child.pid

    def health(self):
        if self.stop_signal:
            raise InterruptedError(f"received signal {self.stop_signal}")
        for label, child in self.children.items():
            if child.poll() is not None:
                raise RuntimeError(f"{label} exited early, exit={child.returncode}")
        for pid, identity in self.sim_publishers.items():
            if process_identity(pid) != identity:
                raise RuntimeError(f"simulated clip publisher pid={pid} exited early")

    def wait_until(self, condition):
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            self.health()
            if condition():
                return
            time.sleep(0.2)
        raise TimeoutError("board services or RTSP publishers did not become ready")

    def publishers(self, paths):
        # Search only the tail so readiness checks do not reload a growing log.
        with (self.output / "mediamtx.log").open("rb") as log:
            log.seek(max(0, log.seek(0, os.SEEK_END) - 65536))
            tail = log.read().decode(errors="replace")
        return all(f"is publishing to path '{path}'" in tail for path in paths)

    def change_governor(self, path, value):
        if os.geteuid() == 0:
            path.write_text(value + "\n")
        else:
            command = ["sudo", "-n", "tee", str(path)]
            print("$", shlex.join(command), f"< {value}", flush=True)
            result = subprocess.run(command, input=value + "\n", text=True, timeout=5)
            result.check_returncode()
        print(f"governor {path} requested={value} observed={read(path)}", flush=True)
        if read(path) != value:
            raise RuntimeError(f"governor mismatch on {path}")

    def set_governors(self):
        if not self.args.governor:
            return
        for directory in devfreq_dirs():
            path = directory / "governor"
            original = read(path)
            if not original:
                raise RuntimeError(f"cannot read {path}")
            self.original_governors[path] = original
            self.change_governor(path, self.args.governor)
        if not self.original_governors:
            raise RuntimeError("NPU devfreq governor missing")

    def start_pipeline(self):
        args = self.args
        self.launch("mediamtx", [args.mediamtx, ROOT / f"scripts/m4_{args.board}_mediamtx.yml"])
        self.wait_until(lambda: any(f":{RTSP_PORT} " in line for line in listeners(args.board)))
        if args.board == "1n":
            self.app_pid = self.launch("ev_ipc", [
                args.binary, "--device", "/dev/video0", "--width", 1920, "--height", 1080,
                "--fps", 15, "--bitrate", 5000000, "--url", "rtsp://127.0.0.1:8554/cam"])
            if args.clips:
                sim_pid = self.launch("sim-streams", ["bash", ROOT / "scripts/m4_1n_sim_streams.sh", *args.clips])
            paths = ["cam", "sim1", "sim2", "sim3"] if args.clips else ["cam"]
        else:
            config = self.output / "mosquitto.conf"
            config.write_text("listener 1883 127.0.0.1\nallow_anonymous true\npersistence false\n")
            self.launch("mosquitto", [args.mosquitto, "-c", config])
            self.wait_until(lambda: any(f":{MQTT_PORT} " in line for line in listeners(args.board)))
            topic = "edgevision/alerts"
            self.launch("mqtt-json", ["mosquitto_sub", "-h", "127.0.0.1", "-p", MQTT_PORT, "-t", topic],
                        separate_stderr=True)
            paths = ["ev0", "ev1", "ev2", "ev3"]
            sources = ["cam", "sim1", "sim2", "sim3"]
            if args.single_source:
                paths = paths[:1]
                sources = [args.single_source]
            command = [args.binary, "--model", ROOT / "models/yolov8n_i8.rknn", "--pool", 3,
                       "--mqtt", "127.0.0.1:1883", "--mqtt-topic", topic,
                       "--alert-cooldown-ms", 5000, "--track-buffer", 30]
            for index, (source, path) in enumerate(zip(sources, paths)):
                command += ["--channel", f"{index},rtsp://{args.source_host}:8554/{source},rtsp://127.0.0.1:8554/{path}"]
            if args.pin_a76:
                command += ["--pin-a76"]
            if args.rt_prio:
                command += ["--rt-prio", args.rt_prio]
            self.app_pid = self.launch("edge_vision", command)
        self.wait_until(lambda: self.publishers(paths))
        if args.clips:
            publishers = capture(["ps", "--ppid", str(sim_pid), "-o", "pid=", "-o", "comm="])
            for line in publishers.get("stdout", "").splitlines():
                pid, name = line.split(maxsplit=1)
                identity = process_identity(pid)
                if identity and name == "ffmpeg":
                    self.sim_publishers[int(pid)] = identity
            if len(self.sim_publishers) != len(args.clips):
                raise RuntimeError(f"expected one live FFmpeg publisher per simulated clip: {publishers}")
            print(f"sim_publisher_pids={list(self.sim_publishers)}", flush=True)

    def thread_audit(self, label):
        base = PROC / str(self.app_pid) / "task"
        with (self.output / f"threads-{label}.log").open("w") as log:
            for task in sorted(base.iterdir()):
                log.write(f"\n{task}\n")
                for filename, keys in [("status", ("Name:", "Cpus_allowed_list:")),
                                       ("sched", ("policy ", "prio "))]:
                    for line in (read(task / filename) or "").splitlines():
                        if line.startswith(keys):
                            log.write(line + "\n")
            log.write(json.dumps(capture(["chrt", "-a", "-p", str(self.app_pid)])) + "\n")

    def profile(self):
        pid = self.app_pid
        duration = min(20, self.args.duration_sec)
        self.launch("top-H", ["top", "-H", "-b", "-d", 1, "-n", duration, "-p", pid], profiler=True)
        perf = self.args.perf
        if shutil.which(perf):
            prefix = [] if os.geteuid() == 0 else ["sudo", "-n"]
            self.launch("perf-record", [*prefix, perf, "record", "-g", "-N",
                                        "--call-graph", "dwarf,4096", "-F", 99, "-p", pid,
                                        "-o", self.output / "perf.data", "--", "sleep", duration],
                        profiler=True)
        else:
            (self.output / "perf-record.log").write_text(f"command unavailable: {perf}\n")

    def measure(self):
        self.thread_audit("start")
        if self.args.profile:
            self.profile()
        start = time.monotonic()
        self.measurement_started = start
        write_json(self.output / "ready.json", {"epoch": time.time(), "pid": self.app_pid})
        with (self.output / "resources.jsonl").open("w", buffering=1) as samples, \
                (self.output / "thread-stat.jsonl").open("w", buffering=1) as thread_stat:
            while time.monotonic() - start < self.args.duration_sec:
                self.health()
                stamp = time.monotonic() - start
                sample = {"epoch": time.time(), "elapsed_s": stamp, **hardware_sample()}
                sample["processes"] = {label: resources(child.pid) for label, child in self.children.items()}
                print(json.dumps(sample), file=samples)
                if self.args.profile and stamp <= 22:
                    tasks = (PROC / str(self.app_pid) / "task").glob("*/stat")
                    print(json.dumps({"elapsed_s": stamp, "clk_tck": os.sysconf("SC_CLK_TCK"),
                                      "stat": [line for path in tasks if (line := read(path))]}),
                          file=thread_stat)
                wakeup = start + int(stamp) + 1
                while time.monotonic() < wakeup and not self.stop_signal:
                    time.sleep(min(0.2, max(0, wakeup - time.monotonic())))
        self.elapsed = time.monotonic() - start
        self.health()
        self.thread_audit("end")

    def stop_child(self, child):
        if child.poll() is None:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        try:
            return child.wait(timeout=15)
        except subprocess.TimeoutExpired:
            print(f"SIGKILL after teardown timeout pid={child.pid}", flush=True)
            os.killpg(child.pid, signal.SIGKILL)
            return child.wait()

    def teardown(self):
        exits = {}
        for label, child in reversed(list(self.children.items()) + list(self.profilers.items())):
            try:
                exits[label] = self.stop_child(child)
            except (OSError, subprocess.SubprocessError) as error:
                print(f"teardown failed for {label}: {error}", flush=True)
                exits[label] = None
        return exits

    def audit(self, before, status, started, exits):
        profiler_exits = {label: exits.pop(label) for label in self.profilers}
        if "perf-record" in profiler_exits:
            command = [self.args.perf, "report", "--stdio", "-i", str(self.output / "perf.data")]
            if os.geteuid() != 0:
                command = ["sudo", "-n", *command]
            print("$", shlex.join(command), flush=True)
            report = capture(command, timeout=60)
            report_text = report.get("stdout", "") + report.get("stderr", "") + report.get("error", "")
            (self.output / "perf-report.log").write_text(f"{report_text}\nexit={report['exit']}\n")
        expected_sigterm = {"sim-streams": 128 + signal.SIGTERM, "mqtt-json": -signal.SIGTERM}
        if any(code != 0 and code != expected_sigterm.get(label, 0) for label, code in exits.items()):
            status = 1
        after = system_state()
        remaining = set(app_processes() if started else [])
        remaining.update(child.pid for child in self.children.values() if child.poll() is None)
        remaining = sorted(remaining)
        open_ports = listeners(self.args.board) if started else []
        restored = before["devfreq_governors"] == after["devfreq_governors"]
        keys = before["authorized_keys_sha256"] == after["authorized_keys_sha256"]
        wifi = before["wifi_power_save"] == after["wifi_power_save"]
        if remaining or open_ports or not restored or not keys or not wifi:
            status = 1
        return {"exit": status, "measured_s": self.elapsed, "children": exits, "profilers": profiler_exits,
                "completed_duration": self.elapsed >= self.args.duration_sec, "stop_signal": self.stop_signal,
                "residual_process_count": len(remaining), "remaining_pids": remaining, "listeners": open_ports,
                "authorized_keys_unchanged": "yes" if keys else "no", "wifi_power_save_unchanged": wifi,
                "devfreq_restored": restored, "before": before, "after": after}

    def run(self):
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, self.request_stop)
        signal.signal(signal.SIGHUP, signal.SIG_IGN)
        write_json(self.output / "supervisor.json", {"pid": os.getpid(), "start_time": process_identity(os.getpid())})
        try:
            lock = LOCK.open()
        except FileNotFoundError:
            try:
                lock = os.fdopen(os.open(LOCK, os.O_RDONLY | os.O_CREAT | os.O_EXCL, 0o644))
            except FileExistsError:
                lock = LOCK.open()
        with lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return self.run_locked()

    def run_locked(self):
        before = system_state()
        write_json(self.output / "system-before.json", before)
        status = 0
        started = False
        try:
            if app_processes() or listeners(self.args.board):
                raise RuntimeError("existing pipeline processes or listeners on this board")
            started = True
            self.set_governors()
            self.start_pipeline()
            self.measure()
        except InterruptedError as error:
            print(str(error), flush=True)
            if hasattr(self, "measurement_started"):
                self.elapsed = time.monotonic() - self.measurement_started
        except Exception as error:
            print(f"{type(error).__name__}: {error}", flush=True)
            status = 1
        finally:
            exits = self.teardown()
            for path, value in self.original_governors.items():
                try:
                    self.change_governor(path, value)
                except Exception as error:
                    print(f"governor restoration failed: {error}", flush=True)
                    status = 1
            result = self.audit(before, status, started, exits)
            write_json(self.output / "exit.json", result)
        return result["exit"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["start", "status", "stop", "run"])
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--board", choices=["1n", "4"])
    parser.add_argument("--duration-sec", type=int, default=43200)
    parser.add_argument("--clips", nargs=3, type=Path, metavar="MP4")
    parser.add_argument("--binary", type=Path)
    parser.add_argument("--mediamtx", type=Path, default=user_home() / ".local/bin/mediamtx-v1.21.3")
    parser.add_argument("--mosquitto", type=Path, default=Path("/usr/sbin/mosquitto"))
    parser.add_argument("--source-host", default="192.168.10.1")
    parser.add_argument("--single-source", choices=["cam", "sim1", "sim2", "sim3"])
    parser.add_argument("--pin-a76", action="store_true")
    parser.add_argument("--rt-prio", type=int, choices=range(1, 100), metavar="1..99")
    parser.add_argument("--governor", choices=["performance"])
    parser.add_argument("--profile", action="store_true")
    parser.add_argument("--perf", default="perf")
    args = parser.parse_args()
    args.run_dir = args.run_dir.resolve()
    if args.action in ("status", "stop"):
        if args.action == "status":
            completed = read(args.run_dir / "exit.json")
            if completed is not None:
                print(completed)
                return json.loads(completed)["exit"]
        identity = json.loads(read(args.run_dir / "supervisor.json") or "{}")
        if not identity or not identity["start_time"] or process_identity(identity["pid"]) != identity["start_time"]:
            print("supervisor inactive or not initialized")
            return 3
        if args.action == "stop":
            os.kill(identity["pid"], signal.SIGTERM)
        else:
            print("running", read(args.run_dir / "ready.json") or "starting", f"pid={identity['pid']}")
        return 0
    if not args.board or args.duration_sec <= 0:
        parser.error("start requires --board and a positive --duration-sec")
    if args.board == "1n" and (args.rt_prio or args.pin_a76 or args.profile or args.single_source or args.governor):
        parser.error("gateway tuning and profiling options require --board 4")
    if args.board == "4" and args.clips:
        parser.error("--clips is a 1n option")
    args.binary = (args.binary or ROOT / "release" / ("ev_ipc" if args.board == "1n" else "edge_vision")).resolve()
    args.mediamtx = args.mediamtx.resolve()
    args.mosquitto = args.mosquitto.resolve()
    if args.clips:
        args.clips = [path.resolve() for path in args.clips]
        if not all(path.is_file() for path in args.clips):
            parser.error("all clips must be readable files")
    if args.action == "start":
        args.run_dir.mkdir(parents=True)
        command = [sys.executable, str(Path(__file__).resolve()), "run", *sys.argv[2:]]
        with (args.run_dir / "supervisor.log").open("wb") as log:
            child = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True)
        print(f"supervisor_pid={child.pid} run_dir={args.run_dir}")
        return 0
    try:
        return Supervisor(args).run()
    except Exception as error:
        print(f"{type(error).__name__}: {error}", flush=True)
        write_json(args.run_dir / "exit.json", {"exit": 1, "error": str(error)})
        return 1


if __name__ == "__main__":
    sys.exit(main())
