#!/usr/bin/env python3
"""Export Qwen2.5-1.5B-Instruct to single-core RK3588 W8A8 .rkllm (num_npu_core=1).

Must run on x86_64 Linux (or Docker `--platform linux/amd64`) with
rkllm-toolkit==1.2.1 matching the board's librkllmrt.so v1.2.1.

Example:
  python3 scripts/export_rkllm_1core.py \
    --model-dir /path/to/Qwen2.5-1.5B-Instruct \
    --output /path/to/Qwen2.5-1.5B-Instruct-rk3588-w8a8-1core.rkllm \
    --dataset /path/to/data_quant.json
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import platform
import sys
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(16 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir", required=True, help="Local HuggingFace Qwen2.5-1.5B-Instruct dir")
    parser.add_argument("--output", required=True, help="Output .rkllm path")
    parser.add_argument("--dataset", default=None, help="Calibration JSON path (optional)")
    parser.add_argument("--quantized-dtype", default="w8a8", choices=["w8a8", "w8a8_g128", "w4a16"])
    parser.add_argument("--target-platform", default="rk3588")
    parser.add_argument("--num-npu-core", type=int, default=1)
    parser.add_argument("--max-context", type=int, default=1024)
    parser.add_argument("--opt-level", type=int, default=1)
    args = parser.parse_args()

    machine = platform.machine().lower()
    if machine not in ("x86_64", "amd64") or sys.platform != "linux":
        print(
            f"ERROR: rkllm-toolkit==1.2.1 requires x86_64 Linux, got {sys.platform}/{machine}",
            file=sys.stderr,
        )
        return 2

    try:
        from rkllm.api import RKLLM
    except ImportError as exc:
        print(f"ERROR: Failed to import rkllm.api ({exc}). Install rkllm-toolkit==1.2.1.", file=sys.stderr)
        return 3

    try:
        tk_ver = importlib.metadata.version("rkllm-toolkit")
    except Exception:
        tk_ver = "unknown"
    print(f"rkllm-toolkit version: {tk_ver}")
    print(
        f"config: model={args.model_dir} dtype={args.quantized_dtype} "
        f"platform={args.target_platform} num_npu_core={args.num_npu_core} "
        f"opt_level={args.opt_level} max_context={args.max_context}"
    )

    llm = RKLLM()
    ret = llm.load_huggingface(model=args.model_dir, device="cpu")
    if ret != 0:
        print(f"ERROR: load_huggingface failed rc={ret}", file=sys.stderr)
        return ret

    ret = llm.build(
        do_quantization=True,
        optimization_level=args.opt_level,
        quantized_dtype=args.quantized_dtype,
        quantized_algorithm="normal",
        target_platform=args.target_platform,
        num_npu_core=args.num_npu_core,
        extra_qparams=None,
        dataset=args.dataset,
        hybrid_rate=0.0,
        max_context=args.max_context,
    )
    if ret != 0:
        print(f"ERROR: build failed rc={ret}", file=sys.stderr)
        return ret

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    ret = llm.export_rkllm(str(out_path))
    if ret != 0:
        print(f"ERROR: export_rkllm failed rc={ret}", file=sys.stderr)
        return ret

    digest = sha256_file(out_path)
    print(f"EXPORT_OK path={out_path} bytes={out_path.stat().st_size} sha256={digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
