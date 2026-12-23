#!/usr/bin/env python3
"""Compute CLIP R@1/5/10 and bootstrap 95% CI from ev_clip_bench rank CSVs (M11 A2)."""

import argparse
import csv
import json
import random
from pathlib import Path


def bootstrap_ci(hits: list[int], iters: int = 10000, seed: int = 20261223) -> tuple[float, float]:
    n = len(hits)
    rng = random.Random(seed)
    means = []
    for _ in range(iters):
        s = 0
        for _ in range(n):
            s += hits[rng.randrange(n)]
        means.append(100.0 * s / n)
    means.sort()
    lo = means[int(0.025 * (iters - 1))]
    hi = means[int(0.975 * (iters - 1))]
    return lo, hi


def analyze_file(path: Path, iters: int, seed: int) -> dict:
    rk32, rk8 = [], []
    with path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rk32.append(int(row["rank_fp32"]))
            rk8.append(int(row["rank_i8dot"]))
    n = len(rk32)
    if n == 0:
        raise ValueError(f"Empty rank file: {path}")

    def metrics(ranks: list[int]) -> dict:
        h1 = [1 if 0 < r <= 1 else 0 for r in ranks]
        h5 = [1 if 0 < r <= 5 else 0 for r in ranks]
        h10 = [1 if 0 < r <= 10 else 0 for r in ranks]
        ci_lo, ci_hi = bootstrap_ci(h1, iters=iters, seed=seed)
        return {
            "n": n,
            "R@1": round(100.0 * sum(h1) / n, 3),
            "R@1_ci95_lo": round(ci_lo, 3),
            "R@1_ci95_hi": round(ci_hi, 3),
            "R@5": round(100.0 * sum(h5) / n, 3),
            "R@10": round(100.0 * sum(h10) / n, 3),
            "median_rank": sorted(r for r in ranks if r > 0)[sum(1 for r in ranks if r > 0) // 2],
        }

    return {
        "fp32": metrics(rk32),
        "i8dot": metrics(rk8),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ranks-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--iters", type=int, default=10000)
    parser.add_argument("--seed", type=int, default=20261223)
    args = parser.parse_args()

    results = {}
    for p in sorted(args.ranks_dir.glob("ranks_*.csv")):
        variant = p.stem[len("ranks_"):]
        results[variant] = analyze_file(p, args.iters, args.seed)
        f = results[variant]["fp32"]
        i = results[variant]["i8dot"]
        print(
            f"BOOTSTRAP variant={variant} n={f['n']} "
            f"fp32 R@1={f['R@1']:.2f}% [{f['R@1_ci95_lo']:.2f},{f['R@1_ci95_hi']:.2f}] "
            f"R@5={f['R@5']:.2f}% R@10={f['R@10']:.2f}% | "
            f"i8dot R@1={i['R@1']:.2f}% [{i['R@1_ci95_lo']:.2f},{i['R@1_ci95_hi']:.2f}] "
            f"R@5={i['R@5']:.2f}% R@10={i['R@10']:.2f}%"
        )

    payload = {"bootstrap_iters": args.iters, "seed": args.seed, "variants": results}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
