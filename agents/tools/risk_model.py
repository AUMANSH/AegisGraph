"""Conditional shock model with common random draws for counterfactual routing."""

import numpy as np


def simulate(data, source, trials=2000, seed=42):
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
    rng = np.random.default_rng(seed)
    shock = rng.lognormal(np.log(duration), 0.42, trials)
    multipliers = {
        s: np.where(rng.random(trials) < p["risk_score"], 1 + max(0, p["elasticity"]), 1)
        for s, p in profiles.items()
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
                saved = float(np.mean(loss - propagate(shift)[0]))
                if saved > 0:
                    options.append({**shift, "saved": round(saved)})
    p50, p95 = np.percentile(delay, [50, 95])
    counts, bins = np.histogram(delay, bins=16, range=(0, max(1, float(delay.max()))))
    return {
        "source": source,
        "trials": trials,
        "revenue": round(float(loss.mean())),
        "p50": round(float(p50), 2),
        "p95": round(float(p95), 2),
        "bins": counts.tolist(),
        "max": float(bins[-1]),
        "affected": [s for s, d in days.items() if d.any()],
        "reroute": max(options, key=lambda r: r["saved"], default=None),
    }
