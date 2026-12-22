import test from "node:test";
import assert from "node:assert/strict";
import { propose } from "../lib/live";
import { POST } from "../app/api/agent/route";
import stages from "../data/stages.json";

test("browser supplies a plan without relaying the provider key", async (t) => {
  const secret = "ephemeral-test-value";
  const query = "Show risk score by facility";
  const expected = {
    metric: "supplier_risk",
    field: "risk_score",
    dimension: "Facility",
    aggregate: "AVG",
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.ok(new URL(url).protocol === "https:");
      assert.equal(
        new Headers(options.headers).get("Authorization"),
        "Bearer " + secret,
      );
      return Response.json({
        choices: [{ message: { content: JSON.stringify(expected) } }],
      });
    },
  );
  const plan = await propose(query, secret);
  assert.deepEqual(plan, expected);
  const body = JSON.stringify({ query, candidate: plan });
  assert.ok(!body.includes(secret));
  const response = await POST(
    new Request("https://example.org/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  assert.equal((await response.json()).status, "approved");
});
test("intermediate samples mask analyst restrictions", () => {
  for (const layer of Object.values(stages)) {
    assert.ok(
      layer.contracts.rows.every((r) => r.penalty_usd === "Restricted"),
    );
  }
});
