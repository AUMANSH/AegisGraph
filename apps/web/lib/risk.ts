import type gold from "@/data/gold.json";
import { population, type Profile } from "./history";

// Keep raw shipments and restricted contract fields out of the browser.
export function replayNetwork(data: typeof gold) {
  return {
    suppliers: data.suppliers.map(({ supplier_id, tier }) => ({
      supplier_id,
      tier,
    })),
    bom: data.bom.map(({ source_id, target_id, share }) => ({
      source_id,
      target_id,
      share,
    })),
    risk: data.risk.map(({ supplier_id, risk_score, elasticity }) => ({
      supplier_id,
      risk_score,
      elasticity,
    })),
    contracts: data.contracts.map(({ supplier_id, spare_capacity }) => ({
      supplier_id,
      spare_capacity,
    })),
    skus: data.skus.map(
      ({ supplier_id, sku_id, product, daily_units, unit_price }) => ({
        supplier_id,
        sku_id,
        product,
        daily_units,
        unit_price,
      }),
    ),
  };
}
export type Network = ReturnType<typeof replayNetwork>;

function percentile(sorted: number[], q: number) {
  const index = (sorted.length - 1) * q,
    i = Math.floor(index);
  return sorted[i] + (sorted[Math.ceil(index)] - sorted[i]) * (index - i);
}
const ascending = (a: number, b: number) => a - b;

export function simulate(
  data: Network,
  source: string,
  trials: number,
  input:
    { profile: Profile; lateOnly: boolean } | { events: typeof gold.events },
) {
  if (!Number.isInteger(trials) || trials < 100 || trials > 10000)
    throw Error("Invalid trial count");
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
  const history =
    "profile" in input ? population(input.profile, input.lateOnly) : null;
  const events =
    "events" in input
      ? input.events.filter((e) => e.supplier_id === source)
      : [];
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
          peaks: [] as number[],
        })),
    );
  const delay: number[] = [],
    affected = new Set<string>();
  const exposures: number[] = [];
  const impacts = data.skus.map(() => ({ revenue: 0, days: [] as number[] }));
  let loss = 0;
  for (let i = 0; i < trials; i++) {
    const shock = history
      ? history[Math.floor(rand() * history.length)]
      : duration *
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
      if (!change && shock && !affected.size)
        Object.keys(days).forEach((k) => {
          if (days[k]) affected.add(k);
        });
      let revenue = 0,
        peak = 0;
      for (const [j, sku] of data.skus.entries()) {
        const daysLate = days[sku.supplier_id] || 0;
        const amount = daysLate * sku.unit_price * sku.daily_units;
        revenue += amount;
        if (!change) {
          impacts[j].revenue += amount;
          impacts[j].days.push(daysLate);
        }
        peak = Math.max(peak, daysLate);
      }
      (change ? change.peaks : delay).push(peak);
      return revenue;
    }
    const baseline = cascade();
    exposures.push(baseline);
    loss += baseline;
    for (const c of candidates) c.saved += (baseline - cascade(c)) / trials;
  }
  delay.sort(ascending);
  const max = Math.max(1, delay[delay.length - 1]),
    bins = Array<number>(16).fill(0);
  delay.forEach((d) => bins[Math.min(15, Math.floor((16 * d) / max))]++);
  const best = candidates.sort((a, b) => b.saved - a.saved)[0];
  return {
    source,
    trials,
    revenue: Math.round(loss / trials),
    revenue_p95: Math.round(percentile(exposures.sort(ascending), 0.95)),
    products: data.skus.flatMap(({ sku_id, product, supplier_id }, i) =>
      affected.has(supplier_id)
        ? [
            {
              sku_id,
              product,
              revenue: Math.round(impacts[i].revenue / trials),
              p95: percentile(impacts[i].days.sort(ascending), 0.95),
            },
          ]
        : [],
    ),
    p50: percentile(delay, 0.5),
    p95: percentile(delay, 0.95),
    bins,
    on_time: delay.filter((d) => d === 0).length,
    max,
    affected: [...affected],
    reroute:
      best?.saved >= 0.5
        ? {
            target: best.target,
            alternate: best.alternate,
            fraction: best.fraction,
            saved: Math.round(best.saved),
            residual: Math.round(loss / trials - best.saved),
            p95: percentile(best.peaks.sort(ascending), 0.95),
          }
        : null,
  };
}
