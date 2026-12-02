"""Serve the 1N camera preview on the Windows loopback interface."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import threading
from urllib.parse import urlsplit


CAPTURE = (
    "v4l2-ctl -d /dev/video0 "
    "--set-fmt-video=width=1920,height=1080,pixelformat=NV12 "
    "--stream-mmap=3 --stream-skip=10 --stream-poll --stream-to=- | "
    "ffmpeg -hide_banner -loglevel error -nostdin -f rawvideo "
    "-pixel_format nv12 -video_size 1920x1080 -framerate 15 -color_range pc "
    "-i pipe:0 -vf scale=1280:720:in_range=full:out_range=full "
    "-c:v mjpeg -pix_fmt yuvj420p -q:v 4 -threads 2 -flush_packets 1 "
    "-f mpjpeg -boundary_tag frame pipe:1"
)


class PreviewServer(ThreadingHTTPServer):
    def __init__(self, port, command):
        super().__init__(("127.0.0.1", port), PreviewHandler)
        self.command = command
        self.capture_lock = threading.Lock()
        self.page = Path(__file__).with_suffix(".html").read_bytes()


class PreviewHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(self.server.page)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(self.server.page)
        elif path == "/stream":
            self.stream_camera()
        else:
            self.send_error(404)

    def stream_camera(self):
        if not self.server.capture_lock.acquire(blocking=False):
            self.send_error(503, "Camera preview is already open")
            return

        capture = None
        try:
            capture = subprocess.Popen(
                self.server.command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE
            )
            chunk = capture.stdout.read1(65536)
            if not chunk:
                self.send_error(502, "The camera did not return a frame")
                return

            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            while chunk:
                self.wfile.write(chunk)
                chunk = capture.stdout.read1(65536)
        except (ConnectionError, TimeoutError):
            pass
        finally:
            try:
                if capture is not None:
                    if capture.poll() is None:
                        capture.kill()
                    capture.stdout.close()
                    capture.wait()
            finally:
                self.server.capture_lock.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", default="cat@192.168.1.139")
    parser.add_argument("--port", default=8765, type=int)
    parser.add_argument("--identity", type=Path)
    parser.add_argument("--known-hosts", type=Path)
    args = parser.parse_args()

    ssh = "ssh"
    if os.name == "nt":
        ssh = str(Path(os.environ["WINDIR"]) / "System32" / "OpenSSH" / "ssh.exe")
    command = [
        ssh, "-T", "-n", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5",
        "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=2",
        "-o", "StrictHostKeyChecking=yes",
    ]
    if args.identity:
        command.extend(["-i", str(args.identity), "-o", "IdentitiesOnly=yes"])
    if args.known_hosts:
        command.extend(["-o", f"UserKnownHostsFile={args.known_hosts}"])
    command.extend(["--", args.target, CAPTURE])

    with PreviewServer(args.port, command) as server:
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
