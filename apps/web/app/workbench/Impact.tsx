import type { simulate } from "@/lib/risk";
const usd = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

export function Impact({ s }: { s: ReturnType<typeof simulate> }) {
  const route = s.reroute;
  const delayed = s.trials - s.on_time;
  const positive = s.bins.slice();
  positive[0] -= s.on_time;
  return (
    <div className="p-5 space-y-4">
      <div className="stats">
        <div>
          Mean exposure<b>{usd(s.revenue)}</b>
        </div>
        <div>
          P50 peak delay<b>{s.p50.toFixed(2)} d</b>
        </div>
        <div>
          P95 peak delay<b>{s.p95.toFixed(2)} d</b>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3 justify-between mono">
        <span>P95 exposure</span>
        <b>{usd(s.revenue_p95)}</b>
      </div>
      <div className="flex flex-wrap gap-x-3 items-center justify-between">
        <h3>Peak delay in affected trials</h3>
        <span className="mono">
          {delayed.toLocaleString("en-US")} of{" "}
          {s.trials.toLocaleString("en-US")} trials
        </span>
      </div>
      {delayed > 0 && (
        <>
          <div className="hist">
            {positive.map((n, i) => (
              <div
                key={i}
                style={{
                  height:
                    (n ? Math.max(1, (100 * n) / Math.max(...positive)) : 0) +
                    "%",
                }}
                title={`${((s.max * i) / 16).toFixed(1)}–${((s.max * (i + 1)) / 16).toFixed(1)} days · ${n} trials`}
              />
            ))}
          </div>
          <div className="flex justify-between mono">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i}>{((s.max * i) / 4).toFixed(1)} d</span>
            ))}
          </div>
        </>
      )}
      <div className="notice">
        <h3>Mitigation recommendation</h3>
        {route ? (
          <p>
            Shift {(route.fraction * 100).toFixed(0)}% of {route.target} demand
            from {s.source} to {route.alternate} to reduce expected exposure by{" "}
            <b>{usd(route.saved)}</b>. After the shift, mean exposure is{" "}
            <b>{usd(route.residual)}</b> and P95 peak delay is{" "}
            <b>{route.p95.toFixed(2)} d</b>.
          </p>
        ) : (
          <p>No contracted alternate reduces exposure under this shock.</p>
        )}
      </div>
      {s.products.length ? (
        <>
          <h3>Exposed products</h3>
          <div className="overflow-x-auto">
            <table className="impactTable">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>P95 delay</th>
                  <th>Mean USD</th>
                </tr>
              </thead>
              <tbody>
                {s.products.map((row) => (
                  <tr key={row.sku_id}>
                    <td>{row.product}</td>
                    <td>{row.p95.toFixed(2)} d</td>
                    <td>{usd(row.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p>No finished goods were delayed in these trials.</p>
      )}
      {s.affected.length > 0 && (
        <p className="mono">Affected suppliers · {s.affected.join(" / ")}</p>
      )}
    </div>
  );
}
