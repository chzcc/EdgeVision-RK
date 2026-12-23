#!/usr/bin/env python3
"""M8 Part A: ONNX graph surgery on Rockchip split-head yolov8n.onnx.

1. Rewrites the 3 INT8-noisy prefilter branches:
     Clip(ReduceSum(scores, axis=1), 0, 1)  -->  ReduceMax(scores, axis=1, keepdims=1)
   Eliminates 80x asymmetric INT8 quantization noise floor accumulation (8036 -> ~40 cells).
2. Builds:
   - yolov8n_maxhead_i8.rknn        (pure INT8 channel-quantized on rewritten graph)
   - yolov8n_maxhead_hybrid_i8.rknn (internal outlier convs pinned to FP16 while all 9
                                     network output tensors remain INT8 NC1HWC2)
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

import onnx
from onnx import helper


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def rewrite_reducesum_to_reducemax(src_onnx: Path, dst_onnx: Path) -> list:
    model = onnx.load(str(src_onnx))
    opset = max((o.version for o in model.opset_import if o.domain == ""), default=12)
    graph = model.graph

    # Map producer output -> node
    prod_of = {}
    for n in graph.node:
        for out in n.output:
            prod_of[out] = n

    output_names = {o.name for o in graph.output}
    replacements = []
    nodes_to_remove = set()
    new_nodes = []

    for out_info in graph.output:
        dims = [d.dim_value for d in out_info.type.tensor_type.shape.dim]
        if len(dims) == 4 and dims[1] == 1 and dims[2] in (80, 40, 20):
            clip_node = prod_of.get(out_info.name)
            if clip_node is None:
                continue
            if clip_node.op_type == "Clip":
                rs_node = prod_of.get(clip_node.input[0])
                nodes_to_remove.add(clip_node.name)
            else:
                rs_node = clip_node
            if rs_node is None or rs_node.op_type != "ReduceSum":
                raise RuntimeError(f"Expected ReduceSum feeding {out_info.name}, got {rs_node}")
            nodes_to_remove.add(rs_node.name)

            score_in = rs_node.input[0]
            new_name = rs_node.name.replace("ReduceSum", "ReduceMax")
            if opset <= 17:
                rm = helper.make_node(
                    "ReduceMax",
                    inputs=[score_in],
                    outputs=[out_info.name],
                    name=new_name,
                    axes=[1],
                    keepdims=1,
                )
            else:
                axes_name = f"{new_name}_axes"
                init = helper.make_tensor(axes_name, onnx.TensorProto.INT64, [1], [1])
                graph.initializer.append(init)
                rm = helper.make_node(
                    "ReduceMax",
                    inputs=[score_in, axes_name],
                    outputs=[out_info.name],
                    name=new_name,
                    keepdims=1,
                )
            new_nodes.append(rm)
            replacements.append({
                "output": out_info.name,
                "removed": [rs_node.name, clip_node.name if clip_node.op_type == "Clip" else ""],
                "added": rm.name,
                "score_input": score_in,
            })

    if len(replacements) != 3:
        raise RuntimeError(f"Expected 3 ReduceSum prefilter branches, found {len(replacements)}")

    # Rebuild node list preserving topological order
    rebuilt = []
    inserted = set()
    rm_by_score = {r["score_input"]: n for r, n in zip(replacements, new_nodes)}
    for n in graph.node:
        if n.name in nodes_to_remove:
            continue
        rebuilt.append(n)
        for out in n.output:
            if out in rm_by_score and out not in inserted:
                rebuilt.append(rm_by_score[out])
                inserted.add(out)
    for r, n in zip(replacements, new_nodes):
        if r["score_input"] not in inserted:
            rebuilt.append(n)

    del graph.node[:]
    graph.node.extend(rebuilt)
    # Strip unused Constant nodes orphaned by removing Clip min/max inputs
    used_inputs = {inp for n in graph.node for inp in n.input} | output_names
    pruned = [n for n in graph.node if n.op_type != "Constant" or any(o in used_inputs for o in n.output)]
    del graph.node[:]
    graph.node.extend(pruned)

    onnx.checker.check_model(model)
    dst_onnx.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(model, str(dst_onnx))
    return replacements


def build_maxhead_i8(onnx_path: Path, rknn_path: Path, dataset_txt: Path) -> None:
    from rknn.api import RKNN

    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(
            mean_values=[[0, 0, 0]],
            std_values=[[255, 255, 255]],
            target_platform="rk3588",
            quantized_dtype="asymmetric_quantized-8",
            quantized_algorithm="normal",
            quantized_method="channel",
            optimization_level=3,
        ) == 0
        assert rknn.load_onnx(model=str(onnx_path)) == 0
        assert rknn.build(do_quantization=True, dataset=str(dataset_txt)) == 0
        assert rknn.export_rknn(str(rknn_path)) == 0
    finally:
        rknn.release()


def build_maxhead_hybrid(onnx_path: Path, rknn_path: Path, dataset_txt: Path, work_dir: Path) -> list:
    """Use hybrid_quantization_step1/step2 to keep the 3 internal classification
    outlier convs (model.22/cv3.{0,1,2}.1) in float16 while keeping ALL 9 network
    outputs INT8 NC1HWC2."""
    from rknn.api import RKNN

    work_dir.mkdir(parents=True, exist_ok=True)
    stem = onnx_path.stem
    model_path = work_dir / f"{stem}.model"
    data_path = work_dir / f"{stem}.data"
    cfg_path = work_dir / f"{stem}.quantization.cfg"

    rknn = RKNN(verbose=False)
    try:
        assert rknn.config(
            mean_values=[[0, 0, 0]],
            std_values=[[255, 255, 255]],
            target_platform="rk3588",
            quantized_dtype="asymmetric_quantized-8",
            quantized_algorithm="normal",
            quantized_method="channel",
            optimization_level=3,
        ) == 0
        assert rknn.load_onnx(model=str(onnx_path)) == 0
        rc = rknn.hybrid_quantization_step1(
            dataset=str(dataset_txt),
            proposal=False,
        )
        if rc != 0:
            raise RuntimeError(f"hybrid_quantization_step1 failed: {rc}")
    finally:
        rknn.release()

    # Step 1 writes <stem>.{model,data,quantization.cfg} in CWD
    cwd_cfg = Path(f"{stem}.quantization.cfg")
    cwd_model = Path(f"{stem}.model")
    cwd_data = Path(f"{stem}.data")
    assert cwd_cfg.exists(), f"Missing {cwd_cfg}"
    text = cwd_cfg.read_text()

    # Find internal cv3.{0,1,2}.1 conv output tensor names (NOT final .2/Sigmoid network outputs!)
    targets = []
    for line in text.splitlines():
        if re.search(r"cv3\.[012]/cv3\.[012]\.1/(conv|Conv|act)", line):
            m = re.search(r"['\"]?(/model\.22/cv3\.[012]/cv3\.[012]\.1/[^'\":\s]+)['\"]?", line)
            if m and m.group(1) not in targets:
                targets.append(m.group(1))
    # Cap to the 3 conv/act outputs matching RKNN outlier report
    selected = [t for t in targets if t.endswith("Conv_output_0")][:3]
    if not selected:
        selected = targets[:3]
    print(f"[hybrid] Pinning {len(selected)} internal outlier layers to float16: {selected}")

    # Insert into custom_quantize_layers section
    lines = []
    in_custom = False
    inserted = False
    for line in text.splitlines():
        lines.append(line)
        if line.strip().startswith("custom_quantize_layers:"):
            in_custom = True
            for t in selected:
                lines.append(f"    {t}: float16")
            inserted = True
        elif in_custom and line.strip().startswith("}"):
            in_custom = False
    if not inserted:
        lines.append("custom_quantize_layers:")
        for t in selected:
            lines.append(f"    {t}: float16")
    # Clean '{}' if empty dict syntax is present on custom_quantize_layers line
    patched = "\n".join(lines).replace("custom_quantize_layers: {}", "custom_quantize_layers:")
    cfg_path.write_text(patched + "\n")
    cwd_model.replace(model_path)
    cwd_data.replace(data_path)
    cwd_cfg.unlink()

    rknn2 = RKNN(verbose=False)
    try:
        assert rknn2.config(
            mean_values=[[0, 0, 0]],
            std_values=[[255, 255, 255]],
            target_platform="rk3588",
            quantized_dtype="asymmetric_quantized-8",
            quantized_algorithm="normal",
            quantized_method="channel",
            optimization_level=3,
        ) == 0
        rc = rknn2.hybrid_quantization_step2(
            model_input=str(model_path),
            data_input=str(data_path),
            model_quantization_cfg=str(cfg_path),
        )
        if rc != 0:
            raise RuntimeError(f"hybrid_quantization_step2 failed: {rc}")
        assert rknn2.export_rknn(str(rknn_path)) == 0
    finally:
        rknn2.release()
    return selected


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src-onnx", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--calib-list", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()

    maxhead_onnx = args.out_dir / "yolov8n_maxhead.onnx"
    maxhead_i8 = args.out_dir / "yolov8n_maxhead_i8.rknn"
    maxhead_hybrid = args.out_dir / "yolov8n_maxhead_hybrid_i8.rknn"

    replacements = rewrite_reducesum_to_reducemax(args.src_onnx, maxhead_onnx)
    print(f"[surgery] Rewrote {len(replacements)} prefilter branches -> {maxhead_onnx}")

    base = args.calib_list.parent
    imgs = [str((base / l.strip()).resolve()) for l in args.calib_list.read_text().splitlines() if l.strip()]
    ds_txt = args.out_dir / "_m8_calib.txt"
    ds_txt.write_text("\n".join(imgs) + "\n")

    print("[surgery] Building yolov8n_maxhead_i8.rknn ...")
    build_maxhead_i8(maxhead_onnx, maxhead_i8, ds_txt)

    print("[surgery] Building yolov8n_maxhead_hybrid_i8.rknn ...")
    pinned = []
    hybrid_err = None
    try:
        pinned = build_maxhead_hybrid(maxhead_onnx, maxhead_hybrid, ds_txt, args.out_dir / "_hybrid_work")
    except Exception as e:
        hybrid_err = str(e)
        print(f"[surgery] Hybrid build failed (inspect cfg): {e}")

    ds_txt.unlink(missing_ok=True)
    manifest = {
        "src_onnx_sha256": sha256(args.src_onnx),
        "maxhead_onnx_sha256": sha256(maxhead_onnx),
        "replacements": replacements,
        "outputs": {
            maxhead_i8.name: {"sha256": sha256(maxhead_i8), "bytes": maxhead_i8.stat().st_size},
        },
        "hybrid_pinned_layers": pinned,
        "hybrid_error": hybrid_err,
    }
    if maxhead_hybrid.exists() and hybrid_err is None:
        manifest["outputs"][maxhead_hybrid.name] = {
            "sha256": sha256(maxhead_hybrid),
            "bytes": maxhead_hybrid.stat().st_size,
        }
    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
