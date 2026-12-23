"""Conditional shock model with common random draws for counterfactual routing."""

from math import floor

import numpy as np


def replay_draws(history, late_only, trials, seed, profiles):
    """Match browser sampling order. Use one common shock for the whole network."""
    days, counts = [], []
    for delay, count in history["histogram"]:
        if type(delay) is not int or not 0 <= delay <= 3650 or type(count) is not int or count < 1:
            raise ValueError("Invalid delay histogram")
        if delay or not late_only:
            days.append(delay)
            counts.append(count)
    if not counts or sum(counts) > 20000:
        raise ValueError("Expected 1 to 20,000 eligible deliveries")
    population = np.repeat(days, counts)

    def draws():
        state = seed
        for _ in range(trials * (1 + len(profiles))):
            state = (1664525 * state + 1013904223) & 0xFFFFFFFF
            yield (state + 0.5) / 4294967296

    matrix = np.fromiter(draws(), dtype=float).reshape(trials, -1)
    shock = population[(matrix[:, 0] * len(population)).astype(int)]
    return shock, matrix[:, 1:].T


def simulate(data, source, trials=2000, seed=42, *, history=None, late_only=False):
    suppliers = {r["supplier_id"]: r["tier"] for r in data["suppliers"]}
    if suppliers.get(source) != 3 or not 100 <= trials <= 20000:
        raise ValueError("invalid simulation parameters")
    edges = sorted(data["bom"], key=lambda e: -suppliers[e["source_id"]])
    if any(suppliers[e["target_id"]] != suppliers[e["source_id"]] - 1 for e in edges):
        raise ValueError("invalid tier transition")
    profiles = {r["supplier_id"]: r for r in data["risk"]}
    spare = {r["supplier_id"]: r["spare_capacity"] for r in data["contracts"]}
    events = [r for r in data["events"] if r["supplier_id"] == source]
    duration = np.mean([r["duration"] for r in events]) if events else 7
    if history is not None:
        shock, draws = replay_draws(history, late_only, trials, seed, profiles)
    else:
        if late_only:
            raise ValueError("Late-only sampling requires delivery history")
        rng = np.random.default_rng(seed)
        shock = rng.lognormal(np.log(duration), 0.42, trials)
        draws = rng.random((len(profiles), trials))
    multipliers = {
        s: np.where(draw < p["risk_score"], 1 + max(0, p["elasticity"]), 1)
        for (s, p), draw in zip(profiles.items(), draws, strict=True)
    }

    def propagate(shift=None):
        days = {s: np.zeros(trials) for s in suppliers}
        days[source] = shock
        for e in edges:
            a, b = e["source_id"], e["target_id"]
            weight = e["share"]
            if shift and shift["target"] == b:
                if a == source:
                    weight -= shift["fraction"]
                if a == shift["alternate"]:
                    weight += shift["fraction"]
            days[b] += days[a] * weight * multipliers[b]
        loss = sum(
            days[r["supplier_id"]] * r["unit_price"] * r["daily_units"] for r in data["skus"]
        )
        delay = np.maximum.reduce([days[r["supplier_id"]] for r in data["skus"]])
        return loss, delay, days

    loss, delay, days = propagate()
    options = []
    for e in edges:
        if e["source_id"] != source:
            continue
        for alt in edges:
            a = alt["source_id"]
            if a != source and alt["target_id"] == e["target_id"]:
                shift = {
                    "target": e["target_id"],
                    "alternate": a,
                    "fraction": min(e["share"], spare[a]),
                }
                residual, peak, _ = propagate(shift)
                saved = float(np.mean(loss - residual))
                if saved >= 0.5:
                    options.append(
                        {
                            **shift,
                            "saved": saved,
                            "residual": floor(float(residual.mean()) + 0.5),
                            "p95": round(float(np.percentile(peak, 95)), 2),
                        }
                    )
    best = max(options, key=lambda r: r["saved"], default=None)
    if best:
        best["saved"] = floor(best["saved"] + 0.5)
    p50, p95 = np.percentile(delay, [50, 95])
    counts, bins = np.histogram(delay, bins=16, range=(0, max(1, float(delay.max()))))
    return {
        "source": source,
        "trials": trials,
        "revenue": floor(float(loss.mean()) + 0.5),
        "revenue_p95": floor(float(np.percentile(loss, 95)) + 0.5),
        "products": [
            {
                "sku_id": r["sku_id"],
                "product": r["product"],
                "p95": round(float(np.percentile(days[r["supplier_id"]], 95)), 2),
                "revenue": floor(
                    float(days[r["supplier_id"]].mean()) * r["unit_price"] * r["daily_units"] + 0.5
                ),
            }
            for r in data["skus"]
            if days[r["supplier_id"]].any()
        ],
        "p50": round(float(p50), 2),
        "p95": round(float(p95), 2),
        "bins": counts.tolist(),
        "on_time": int(np.count_nonzero(delay == 0)),
        "max": float(bins[-1]),
        "affected": [s for s, d in days.items() if d.any()],
        "reroute": best,
    }
