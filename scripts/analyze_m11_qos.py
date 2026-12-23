#!/usr/bin/env python3
"""Aggregate repeated ev_qos_bench CSV trials and run two-sided Welch's t-tests (M11 A3 / B1)."""

import argparse
import csv
import json
import math
from collections import defaultdict
from pathlib import Path


def mean_std(vals: list[float]) -> tuple[float, float]:
    n = len(vals)
    if n == 0:
        return 0.0, 0.0
    m = sum(vals) / n
    if n < 2:
        return m, 0.0
    v = sum((x - m) ** 2 for x in vals) / (n - 1)
    return m, math.sqrt(v)


def _betacf(a: float, b: float, x: float) -> float:
    max_iter = 200
    eps = 3.0e-12
    fpmin = 1.0e-30
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d
    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def betainc(a: float, b: float, x: float) -> float:
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    lbeta = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b)
    bt = math.exp(lbeta + a * math.log(x) + b * math.log(1.0 - x))
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def welch_ttest(a: list[float], b: list[float]) -> dict:
    na, nb = len(a), len(b)
    if na < 2 or nb < 2:
        return {"t": None, "df": None, "p_value": None, "diff": None}
    ma, sa = mean_std(a)
    mb, sb = mean_std(b)
    va, vb = sa * sa, sb * sb
    se2 = va / na + vb / nb
    if se2 <= 0.0:
        p = 1.0 if abs(ma - mb) < 1e-12 else 0.0
        return {"t": 0.0 if p == 1.0 else math.inf, "df": float(na + nb - 2), "p_value": p, "diff": mb - ma}
    t = (ma - mb) / math.sqrt(se2)
    num = se2 * se2
    den = ((va / na) ** 2) / (na - 1) + ((vb / nb) ** 2) / (nb - 1)
    df = num / den if den > 0.0 else float(na + nb - 2)
    x = df / (df + t * t)
    p = betainc(0.5 * df, 0.5, x)
    return {
        "mean_a": round(ma, 4),
        "mean_b": round(mb, 4),
        "diff_b_minus_a": round(mb - ma, 4),
        "t": round(t, 4),
        "df": round(df, 2),
        "p_value": p,
        "significant_005": p < 0.05,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    groups = defaultdict(list)
    with args.csv.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            groups[row["mode"]].append(row)

    fields = [
        "rt_fps", "miss25_pct", "e2e_p50_ms", "e2e_p99_ms", "post_p50_ms",
        "llm_reqs", "llm_tok_s", "llm_prefill_ms", "temp_start_c", "temp_end_c", "probe_cpu_pct",
    ]
    summary = {}
    for mode, rows in groups.items():
        s = {"n": len(rows)}
        for k in fields:
            if k in rows[0]:
                vals = [float(r[k]) for r in rows]
                m, sd = mean_std(vals)
                s[k] = {"mean": round(m, 4), "std": round(sd, 4), "values": vals}
        summary[mode] = s
        print(
            f"STATS mode={mode:20s} n={len(rows)} "
            f"fps={s['rt_fps']['mean']:.2f}±{s['rt_fps']['std']:.2f} "
            f"miss25={s['miss25_pct']['mean']:.2f}±{s['miss25_pct']['std']:.2f}% "
            f"p50={s['e2e_p50_ms']['mean']:.2f}±{s['e2e_p50_ms']['std']:.2f} "
            f"p99={s['e2e_p99_ms']['mean']:.2f}±{s['e2e_p99_ms']['std']:.2f} "
            f"llm_reqs={s.get('llm_reqs', {}).get('mean', 0):.2f}±{s.get('llm_reqs', {}).get('std', 0):.2f} "
            f"llm={s['llm_tok_s']['mean']:.2f}±{s['llm_tok_s']['std']:.2f} tok/s "
            f"T={s.get('temp_start_c', {}).get('mean', 0):.1f}->{s.get('temp_end_c', {}).get('mean', 0):.1f}C"
        )

    pairs = [
        ("solo_rt", "solo_rt_2core", "miss25_pct"),
        ("solo_rt", "solo_rt_2core", "e2e_p99_ms"),
        ("solo_rt_2core", "policy_b", "miss25_pct"),
        ("solo_rt_2core", "policy_b", "e2e_p99_ms"),
        ("policy_a", "policy_b", "miss25_pct"),
        ("policy_a", "policy_b", "e2e_p99_ms"),
        ("policy_b", "policy_c_adaptive", "miss25_pct"),
        ("policy_b", "policy_c_adaptive", "e2e_p99_ms"),
        ("policy_c_fixed_5ms", "policy_c_adaptive", "miss25_pct"),
        ("policy_c_fixed_15ms", "policy_c_adaptive", "miss25_pct"),
        ("policy_b", "policy_c_adaptive", "llm_tok_s"),
        ("solo_rt_2core", "policy_d_exclusive", "miss25_pct"),
        ("solo_rt_2core", "policy_d_exclusive", "e2e_p99_ms"),
        ("policy_c_adaptive", "policy_d_adaptive", "miss25_pct"),
        ("policy_c_adaptive", "policy_d_adaptive", "e2e_p99_ms"),
        ("policy_d_exclusive", "policy_d_adaptive", "miss25_pct"),
    ]
    ttests = []
    for a, b, metric in pairs:
        if a in summary and b in summary and metric in summary[a] and metric in summary[b]:
            res = welch_ttest(summary[a][metric]["values"], summary[b][metric]["values"])
            entry = {"a": a, "b": b, "metric": metric, **res}
            ttests.append(entry)

    # Holm-Bonferroni step-down correction across the evaluated test family
    m = len(ttests)
    order = sorted(range(m), key=lambda idx: ttests[idx]["p_value"])
    running_max = 0.0
    for rank, idx in enumerate(order):
        adj = min(1.0, (m - rank) * ttests[idx]["p_value"])
        running_max = max(running_max, adj)
        ttests[idx]["p_holm"] = running_max
        ttests[idx]["sig_holm_005"] = running_max < 0.05

    for entry in ttests:
        print(
            f"WELCH {entry['a']} vs {entry['b']} [{entry['metric']}]: "
            f"diff={entry['diff_b_minus_a']:+.3f} t={entry['t']:.3f} df={entry['df']:.2f} "
            f"p={entry['p_value']:.4e} p_holm={entry['p_holm']:.4e} "
            f"sig={entry['significant_005']} sig_holm={entry['sig_holm_005']}"
        )

    payload = {"summary": summary, "welch_ttests": ttests}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
