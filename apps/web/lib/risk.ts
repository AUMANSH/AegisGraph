import data from "@/data/gold.json";

export function simulate(source: string, trials: number) {
  let seed = 42;
  const rand = () =>
    ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) + 0.5) / 4294967296;
  const tiers = Object.fromEntries(
    data.suppliers.map((s) => [s.supplier_id, s.tier]),
  );
  const edges = [...data.bom].sort(
    (a, b) => tiers[b.source_id] - tiers[a.source_id],
  );
  if (
    tiers[source] !== 3 ||
    edges.some((e) => tiers[e.source_id] !== tiers[e.target_id] + 1)
  )
    throw Error("Invalid dependency graph");
  const events = data.events.filter((e) => e.supplier_id === source);
  const duration = events.length
    ? events.reduce((s, e) => s + e.duration, 0) / events.length
    : 7;
  const candidates = edges
    .filter((e) => e.source_id === source)
    .flatMap((e) =>
      edges
        .filter((a) => a.target_id === e.target_id && a.source_id !== source)
        .map((a) => ({
          target: e.target_id,
          alternate: a.source_id,
          fraction: Math.min(
            e.share,
            data.contracts.find((c) => c.supplier_id === a.source_id)!
              .spare_capacity,
          ),
          saved: 0,
        })),
    );
  const delay: number[] = [],
    affected = new Set<string>();
  let loss = 0;
  for (let i = 0; i < trials; i++) {
    const shock =
      duration *
      Math.exp(
        0.42 *
          Math.sqrt(-2 * Math.log(rand())) *
          Math.cos(2 * Math.PI * rand()),
      );
    const factors: Record<string, number> = {};
    for (const r of data.risk)
      factors[r.supplier_id] =
        rand() < r.risk_score ? 1 + Math.max(0, r.elasticity) : 1;
    function cascade(change?: (typeof candidates)[number]) {
      const days: Record<string, number> = { [source]: shock };
      for (const e of edges) {
        const { source_id: a, target_id: b } = e;
        if (!days[a]) continue;
        const share =
          e.share +
          (change?.target === b
            ? a === source
              ? -change.fraction
              : a === change.alternate
                ? change.fraction
                : 0
            : 0);
        days[b] = (days[b] || 0) + days[a] * share * factors[b];
      }
      if (i === 0 && !change) Object.keys(days).forEach((k) => affected.add(k));
      let revenue = 0,
        peak = 0;
      for (const sku of data.skus) {
        const daysLate = days[sku.supplier_id] || 0;
        revenue += daysLate * sku.unit_price * sku.daily_units;
        peak = Math.max(peak, daysLate);
      }
      if (!change) delay.push(peak);
      return revenue;
    }
    const baseline = cascade();
    loss += baseline;
    for (const c of candidates) c.saved += (baseline - cascade(c)) / trials;
  }
  delay.sort((a, b) => a - b);
  const max = Math.max(1, delay[delay.length - 1]),
    bins = Array<number>(16).fill(0);
  delay.forEach((d) => bins[Math.min(15, Math.floor((16 * d) / max))]++);
  const best = candidates.sort((a, b) => b.saved - a.saved)[0];
  return {
    source,
    trials,
    revenue: Math.round(loss / trials),
    p50: delay[Math.floor(0.5 * trials)],
    p95: delay[Math.floor(0.95 * trials)],
    bins,
    max,
    affected: [...affected],
    reroute: best?.saved > 0 ? best : null,
  };
}
