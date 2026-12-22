import test from "node:test";
import assert from "node:assert/strict";
import { run } from "../lib/engine";
import { POST } from "../app/api/agent/route";
import report from "../data/eval_report.json";

for (const c of report.cases)
  test(c.query, () => {
    const result = run({ query: c.query, ...c.options });
    assert.equal(result.status, c.status);
    if (result.status === "approved") {
      assert.equal(result.binding.metric, c.expected);
      assert.ok(result.rows.length > 0);
      const trace: { sql?: string; pyspark?: string; revenue?: number }[] =
        c.trace as { sql?: string; pyspark?: string; revenue?: number }[];
      const code = trace.find((t) => "sql" in t);
      assert.equal(result.sql, code?.sql);
      assert.equal(result.pyspark, code?.pyspark);
      if (result.simulation) {
        const s = result.simulation;
        assert.equal(
          s.bins.reduce((a, b) => a + b),
          s.trials,
        );
        assert.ok(s.p95 >= s.p50 && s.p50 > 0);
        assert.ok(
          Math.abs(
            s.revenue / Number(trace.find((t) => "revenue" in t)?.revenue) - 1,
          ) < 0.12,
        );
      }
    } else assert.equal("sql" in result, false);
  });
test("public role cannot be elevated", async () => {
  const res = await POST(
    new Request("https://example.org/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "penalty", role: "executive" }),
    }),
  );
  assert.equal(res.status, 400);
});
test("live plans cannot override contracts", () => {
  assert.equal(
    run({
      query: "risk score",
      candidate: {
        field: "penalty_usd",
        metric: "supplier_risk",
        dimension: "Supplier",
        aggregate: "SUM",
      },
    }).status,
    "refused",
  );
});
