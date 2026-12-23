#!/usr/bin/env python3
"""Generate a reproducible 1080P 60 FPS H.264 Annex-B replay video with 24 GT events
for EdgeVision-RK M12 multimodal gateway acceptance testing.

Zero third-party Python dependencies: uses only stdlib + ffmpeg.
Pre-converts background and crops to YUV420p so ffmpeg runs zero per-frame swscale.

Geometry matches configs/m12_gateway.yaml exactly:
  - zone_intrusion_a: [[180, 320], [760, 320], [760, 960], [180, 960]]
  - zone_loiter_b:    [[1120, 320], [1740, 320], [1740, 960], [1120, 960]] (dwell >= 2.5s)
  - gate_line_c:      [960, 180] -> [960, 1020] (crossing events use y_foot=295 so they do not enter A/B)
"""

import argparse
import hashlib
import json
import math
import random
import subprocess
import sys
import time
from pathlib import Path

W, H, FPS = 1920, 1080, 60
SEED = 20261224

TARGET_CATS = [
    (1, 0, "person"),
    (3, 2, "car"),
    (6, 5, "bus"),
    (8, 7, "truck"),
    (18, 16, "dog"),
    (19, 17, "horse"),
    (23, 21, "bear"),
    (24, 22, "zebra"),
    (25, 23, "giraffe"),
]

QUERY_TEMPLATES = {
    "person": ["a person walking in the scene", "human pedestrian moving", "a photo of a person"],
    "car": ["a car driving on the road", "an automobile vehicle", "a photo of a passenger car"],
    "bus": ["a large bus on the street", "public transit bus vehicle", "a photo of a bus"],
    "truck": ["a truck driving on the road", "heavy cargo truck vehicle", "a photo of a truck"],
    "dog": ["a dog standing outdoors", "a pet dog animal", "a photo of a dog"],
    "horse": ["a horse standing in a field", "an equine horse animal", "a photo of a horse"],
    "bear": ["a brown bear outdoors", "a large bear animal", "a photo of a bear"],
    "zebra": ["a striped zebra animal", "a zebra in the wild", "a photo of a zebra"],
    "giraffe": ["a tall giraffe outdoors", "a giraffe with long neck", "a photo of a giraffe"],
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def extract_crop_yuv420p(img_path: Path, x0: int, y0: int, cw: int, ch: int, nw: int, nh: int):
    """Use ffmpeg to crop & resize a JPEG directly to planar Y, U, V bytes (nw, nh even)."""
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(img_path),
        "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale={nw}:{nh}:flags=area",
        "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    y_sz = nw * nh
    uv_sz = (nw // 2) * (nh // 2)
    if len(res.stdout) != y_sz + 2 * uv_sz:
        raise RuntimeError(f"Unexpected YUV420p size for {img_path}: {len(res.stdout)}")
    y_buf = res.stdout[:y_sz]
    u_buf = res.stdout[y_sz : y_sz + uv_sz]
    v_buf = res.stdout[y_sz + uv_sz :]
    hw, hh = nw // 2, nh // 2
    return {
        "y": [y_buf[r * nw : (r + 1) * nw] for r in range(nh)],
        "u": [u_buf[r * hw : (r + 1) * hw] for r in range(hh)],
        "v": [v_buf[r * hw : (r + 1) * hw] for r in range(hh)],
    }


def collect_crops(coco_dir: Path, rng: random.Random, needed_per_cat: int = 4):
    ann_path = coco_dir / "annotations" / "instances_val2017.json"
    data = json.loads(ann_path.read_text(encoding="utf-8"))
    images = {im["id"]: im for im in data["images"]}
    by_cat = {cat_id: [] for cat_id, _, _ in TARGET_CATS}
    for ann in data["annotations"]:
        cid = ann["category_id"]
        if cid not in by_cat or ann.get("iscrowd", 0):
            continue
        x, y, bw, bh = ann["bbox"]
        area = bw * bh
        im = images.get(ann["image_id"])
        if not im:
            continue
        iw, ih = im["width"], im["height"]
        if bw < 90 or bh < 90 or area < 15000:
            continue
        if x < 5 or y < 5 or x + bw > iw - 5 or y + bh > ih - 5:
            continue
        by_cat[cid].append((im["file_name"], iw, ih, (x, y, bw, bh), area))

    crops = {}
    for cat_id, yolo_id, name in TARGET_CATS:
        cands = by_cat[cat_id]
        cands.sort(key=lambda t: (-t[4], t[0]))
        top_pool = cands[: min(80, len(cands))]
        rng.shuffle(top_pool)
        picked = []
        used_files = set()
        for fname, iw, ih, (x, y, bw, bh), _ in top_pool:
            if fname in used_files:
                continue
            img_path = coco_dir / "val2017" / fname
            if not img_path.is_file():
                continue
            pad_x = bw * 0.12
            pad_y = bh * 0.12
            x0 = max(0, int(x - pad_x) & ~1)
            y0 = max(0, int(y - pad_y) & ~1)
            x1 = min(iw, int(x + bw + pad_x))
            y1 = min(ih, int(y + bh + pad_y))
            cw = max(2, (x1 - x0) & ~1)
            ch = max(2, (y1 - y0) & ~1)
            if cw < 60 or ch < 60 or x0 + cw > iw or y0 + ch > ih:
                continue
            target_h = 260
            scale = min(target_h / ch, 340.0 / cw)
            nw = max(48, int(round(cw * scale)) & ~1)
            nh = max(48, int(round(ch * scale)) & ~1)
            try:
                planes = extract_crop_yuv420p(img_path, x0, y0, cw, ch, nw, nh)
            except Exception:
                continue
            picked.append({
                "file_name": fname,
                "yolo_id": yolo_id,
                "class_name": name,
                **planes,
                "w": nw,
                "h": nh,
            })
            used_files.add(fname)
            if len(picked) >= needed_per_cat:
                break
        if not picked:
            raise RuntimeError(f"No suitable COCO crops found for class {name}")
        crops[name] = picked
    return crops


def rgb_to_yuv(r: int, g: int, b: int):
    y = max(0, min(255, int(round(0.299 * r + 0.587 * g + 0.114 * b))))
    u = max(0, min(255, int(round(-0.1687 * r - 0.3313 * g + 0.5 * b + 128))))
    v = max(0, min(255, int(round(0.5 * r - 0.4187 * g - 0.0813 * b + 128))))
    return bytes([y]), bytes([u]), bytes([v])


def draw_rect_yuv(y_p, u_p, v_p, x0, y0, x1, y1, r, g, b, thick=4):
    yb, ub, vb = rgb_to_yuv(r, g, b)
    hw = W // 2
    for t in range(thick):
        yt, yb_row = (y0 + t) & ~1, (y1 - t) & ~1
        for yy in (yt, yb_row):
            if 0 <= yy < H:
                y_p[yy * W + x0 : yy * W + x1] = yb * (x1 - x0)
                u_p[(yy // 2) * hw + (x0 // 2) : (yy // 2) * hw + (x1 // 2)] = ub * ((x1 - x0) // 2)
                v_p[(yy // 2) * hw + (x0 // 2) : (yy // 2) * hw + (x1 // 2)] = vb * ((x1 - x0) // 2)
    for yy in range(max(0, y0), min(H, y1 + 1)):
        for xx in (x0, x1 - thick):
            y_p[yy * W + xx : yy * W + xx + thick] = yb * thick
            u_p[(yy // 2) * hw + (xx // 2) : (yy // 2) * hw + (xx // 2) + thick // 2] = ub * (thick // 2)
            v_p[(yy // 2) * hw + (xx // 2) : (yy // 2) * hw + (xx // 2) + thick // 2] = vb * (thick // 2)


def make_background_yuv420p() -> bytearray:
    y_sz = W * H
    uv_sz = (W // 2) * (H // 2)
    bg_y, bg_u, bg_v = rgb_to_yuv(48, 42, 38)
    y_p = bytearray(bg_y * y_sz)
    u_p = bytearray(bg_u * uv_sz)
    v_p = bytearray(bg_v * uv_sz)
    gy_b, _, _ = rgb_to_yuv(62, 55, 50)
    for gy in range(0, H, 160):
        y_p[gy * W : (gy + 1) * W] = gy_b * W
    for gx in range(0, W, 160):
        for yy in range(H):
            y_p[yy * W + gx] = gy_b[0]
    draw_rect_yuv(y_p, u_p, v_p, 180, 320, 760, 960, 80, 180, 255, 4)
    draw_rect_yuv(y_p, u_p, v_p, 1120, 320, 1740, 960, 80, 220, 120, 4)
    ly, lu, lv = rgb_to_yuv(255, 80, 80)
    hw = W // 2
    for yy in range(180, 1020):
        y_p[yy * W + 958 : yy * W + 962] = ly * 4
        u_p[(yy // 2) * hw + 479 : (yy // 2) * hw + 481] = lu * 2
        v_p[(yy // 2) * hw + 479 : (yy // 2) * hw + 481] = lv * 2
    return y_p + u_p + v_p


def blit_yuv420p(frame: bytearray, crop: dict, cx: int, y_foot: int) -> None:
    pw, ph = crop["w"], crop["h"]
    # Snap to even pixel coords for clean chroma alignment
    x0 = (cx - pw // 2) & ~1
    y0 = (y_foot - ph) & ~1
    sx0 = max(0, -x0) & ~1
    sy0 = max(0, -y0) & ~1
    dx0 = max(0, x0) & ~1
    dy0 = max(0, y0) & ~1
    dx1 = min(W, x0 + pw) & ~1
    dy1 = min(H, y0 + ph) & ~1
    if dx1 <= dx0 or dy1 <= dy0:
        return
    cw = dx1 - dx0
    ch = dy1 - dy0
    y_rows = crop["y"]
    for r in range(ch):
        doff = (dy0 + r) * W + dx0
        frame[doff : doff + cw] = y_rows[sy0 + r][sx0 : sx0 + cw]

    y_sz = W * H
    uv_sz = (W // 2) * (H // 2)
    hw = W // 2
    hsx0, hsy0 = sx0 // 2, sy0 // 2
    hdx0, hdy0 = dx0 // 2, dy0 // 2
    hcw, hch = cw // 2, ch // 2
    u_rows, v_rows = crop["u"], crop["v"]
    u_base = y_sz
    v_base = y_sz + uv_sz
    for r in range(hch):
        doff_u = u_base + (hdy0 + r) * hw + hdx0
        doff_v = v_base + (hdy0 + r) * hw + hdx0
        frame[doff_u : doff_u + hcw] = u_rows[hsy0 + r][hsx0 : hsx0 + hcw]
        frame[doff_v : doff_v + hcw] = v_rows[hsy0 + r][hsx0 : hsx0 + hcw]


def build_schedule(crops: dict):
    pick_idx = {name: 0 for _, _, name in TARGET_CATS}

    def next_crop(cname: str):
        lst = crops[cname]
        item = lst[pick_idx[cname] % len(lst)]
        pick_idx[cname] += 1
        return item

    events = []
    cur_f = 60

    intr_classes = ["person", "car", "dog", "bus", "bear", "person", "truck", "horse", "zebra", "giraffe"]
    for i, cname in enumerate(intr_classes):
        crop = next_crop(cname)
        dur = 135
        events.append({
            "gt_id": len(events) + 1,
            "rule_id": "zone_intrusion_a",
            "rule_type": "intrusion",
            "class_name": cname,
            "yolo_id": crop["yolo_id"],
            "coco_image": crop["file_name"],
            "crop": crop,
            "start_f": cur_f,
            "end_f": cur_f + dur,
            "y_foot": 680 if i % 2 == 0 else 800,
        })
        cur_f += dur + 45

    loit_classes = ["person", "car", "dog", "bear", "zebra", "giraffe"]
    for i, cname in enumerate(loit_classes):
        crop = next_crop(cname)
        dur = 270
        events.append({
            "gt_id": len(events) + 1,
            "rule_id": "zone_loiter_b",
            "rule_type": "loitering",
            "class_name": cname,
            "yolo_id": crop["yolo_id"],
            "coco_image": crop["file_name"],
            "crop": crop,
            "start_f": cur_f,
            "end_f": cur_f + dur,
            "y_foot": 700 if i % 2 == 0 else 820,
        })
        cur_f += dur + 45

    line_classes = ["person", "car", "bus", "truck", "horse", "dog", "zebra", "bear"]
    for i, cname in enumerate(line_classes):
        crop = next_crop(cname)
        dur = 135
        events.append({
            "gt_id": len(events) + 1,
            "rule_id": "gate_line_c",
            "rule_type": "line_crossing",
            "class_name": cname,
            "yolo_id": crop["yolo_id"],
            "coco_image": crop["file_name"],
            "crop": crop,
            "start_f": cur_f,
            "end_f": cur_f + dur,
            "y_foot": 295,
            "dir": 1 if i % 2 == 0 else -1,
        })
        cur_f += dur + 45

    return events, cur_f + 90


def render_event_pos(ev: dict, f: int):
    t = max(0.0, min(1.0, (f - ev["start_f"]) / max(1, ev["end_f"] - ev["start_f"])))
    if ev["rule_type"] == "intrusion":
        if t < 0.4:
            cx = 50 + (470 - 50) * (t / 0.4)
        elif t < 0.65:
            cx = 470
        else:
            cx = 470 - (470 - 50) * ((t - 0.65) / 0.35)
        return int(round(cx)), ev["y_foot"]
    if ev["rule_type"] == "loitering":
        if t < 0.10:
            cx = 1860 - (1860 - 1430) * (t / 0.10)
        elif t < 0.90:
            cx = 1430 + 30.0 * math.sin(((t - 0.10) / 0.80) * 2.0 * math.pi)
        else:
            cx = 1430 + (1860 - 1430) * ((t - 0.90) / 0.10)
        return int(round(cx)), ev["y_foot"]
    cx = (640 + (1280 - 640) * t) if ev["dir"] > 0 else (1280 - (1280 - 640) * t)
    return int(round(cx)), ev["y_foot"]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--coco-dir", type=Path, required=True)
    parser.add_argument("--out-video", type=Path, required=True)
    parser.add_argument("--out-gt", type=Path, required=True)
    parser.add_argument("--out-queries", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()

    t0 = time.time()
    rng = random.Random(args.seed)
    crops = collect_crops(args.coco_dir, rng, needed_per_cat=4)
    events, total_frames = build_schedule(crops)
    bg = make_background_yuv420p()
    bg_bytes = bytes(bg)
    print(f"Prepared {len(events)} events, {total_frames} frames in {time.time() - t0:.1f}s", file=sys.stderr, flush=True)

    args.out_video.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-i", "-",
        "-an", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "4",
        "-g", "60", "-bf", "0",
        "-f", "h264", str(args.out_video),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin is not None

    ev_idx = 0
    for f in range(total_frames):
        while ev_idx < len(events) and f > events[ev_idx]["end_f"]:
            ev_idx += 1
        active = events[ev_idx] if (ev_idx < len(events) and events[ev_idx]["start_f"] <= f <= events[ev_idx]["end_f"]) else None
        if active is not None:
            frame = bytearray(bg)
            cx, yf = render_event_pos(active, f)
            blit_yuv420p(frame, active["crop"], cx, yf)
            proc.stdin.write(frame)
        else:
            proc.stdin.write(bg_bytes)
        if f > 0 and f % 1000 == 0:
            print(f"  encoded {f}/{total_frames} frames ({time.time() - t0:.1f}s)", file=sys.stderr, flush=True)

    proc.stdin.close()
    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg exited with code {rc}")

    video_sha = sha256_file(args.out_video)
    gt_events = []
    queries = []
    for ev in events:
        gt_events.append({
            "gt_id": ev["gt_id"],
            "rule_id": ev["rule_id"],
            "rule_type": ev["rule_type"],
            "class_name": ev["class_name"],
            "yolo_id": ev["yolo_id"],
            "coco_image": ev["coco_image"],
            "start_frame": ev["start_f"],
            "end_frame": ev["end_f"],
            "start_s": round(ev["start_f"] / FPS, 3),
            "end_s": round(ev["end_f"] / FPS, 3),
        })
        tmpls = QUERY_TEMPLATES[ev["class_name"]]
        queries.append({
            "query_id": ev["gt_id"],
            "query": tmpls[(ev["gt_id"] - 1) % len(tmpls)],
            "target_class": ev["class_name"],
            "target_rule_type": ev["rule_type"],
            "target_gt_id": ev["gt_id"],
        })

    gt_doc = {
        "seed": args.seed,
        "width": W,
        "height": H,
        "fps": FPS,
        "total_frames": total_frames,
        "duration_s": round(total_frames / FPS, 3),
        "video_path": str(args.out_video),
        "video_sha256": video_sha,
        "counts": {
            "total": len(gt_events),
            "intrusion": sum(1 for e in gt_events if e["rule_type"] == "intrusion"),
            "loitering": sum(1 for e in gt_events if e["rule_type"] == "loitering"),
            "line_crossing": sum(1 for e in gt_events if e["rule_type"] == "line_crossing"),
        },
        "events": gt_events,
    }
    args.out_gt.parent.mkdir(parents=True, exist_ok=True)
    args.out_gt.write_text(json.dumps(gt_doc, indent=2) + "\n", encoding="utf-8")
    args.out_queries.parent.mkdir(parents=True, exist_ok=True)
    args.out_queries.write_text(json.dumps(queries, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {args.out_video} ({total_frames} frames, {gt_doc['duration_s']}s, "
          f"elapsed={time.time() - t0:.1f}s, sha256={video_sha[:16]}..., events={gt_doc['counts']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
