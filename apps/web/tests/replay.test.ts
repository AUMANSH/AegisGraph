import test from "node:test";
import assert from "node:assert/strict";
import gold from "../data/gold.json";
import scms from "../data/scms.json";
import { parseHistory, maxBytes } from "../lib/history";
import { replayNetwork, simulate } from "../lib/risk";

const graph = replayNetwork(gold);
const header = "shipment_id,scheduled_date,delivered_date\n";
const rows = [
  {
    shipment_id: "A",
    scheduled_date: "2024-02-28",
    delivered_date: "2024-03-01",
  },
  {
    shipment_id: "B",
    scheduled_date: "2024-03-01",
    delivered_date: "2024-02-28",
  },
];

test("CSV and JSON agree across leap day and early delivery", () => {
  const profile = parseHistory(
    "\uFEFF" +
      header +
      '"A",2024-02-28,2024-03-01\r\nB,2024-03-01,2024-02-28\n',
    "x.csv",
  );
  assert.deepEqual(profile, parseHistory(JSON.stringify(rows), "x.JSON"));
  assert.deepEqual(profile.histogram, [
    [0, 1],
    [2, 1],
  ]);
  assert.equal(profile.late, 1);
  assert.ok(!JSON.stringify(profile).includes("shipment_id"));
});

test("bad history never yields a partial profile", () => {
  for (const input of [
    header,
    header + "a,2023-02-29,2023-03-01",
    header + "A,2024-03-01,2024-03-01,extra",
    header + "A,2024-01-01,2024-03-01\n".repeat(2),
    "shipment_id,scheduled_date,shipment_id\nA,2020-01-01,B",
    header + "=x,2024-01-01,2024-01-02",
    header + "x,2010-01-01,2024-01-02",
    "x".repeat(maxBytes + 1),
  ])
    assert.throws(() => parseHistory(input, "x.csv"));
  for (const input of [
    "[]",
    "[null]",
    "{}",
    "[",
    JSON.stringify([{ ...rows[0], cost: 100 }]),
    JSON.stringify(Array(20001).fill(null)),
  ])
    assert.throws(() => parseHistory(input, "x.json"));
});

test("observed replay agrees with Python including residual exposure", () => {
  const sim = simulate(graph, "S301", 2000, {
    profile: scms.profiles["All modes"],
    lateOnly: false,
  });
  assert.equal(sim.revenue, 206205);
  assert.equal(sim.revenue_p95, 1182245);
  assert.equal(sim.p50, 0);
  assert.equal(sim.p95.toFixed(2), "9.64");
  assert.equal(sim.reroute?.residual, 72943);
  assert.equal(sim.reroute?.p95.toFixed(2), "3.25");
  assert.equal(
    sim.products.reduce((n, p) => n + p.revenue, 0),
    sim.revenue,
  );
  assert.equal(
    sim.bins.reduce((a, b) => a + b),
    sim.trials,
  );
});
test("conditional truck replay agrees with Python", () => {
  const sim = simulate(graph, "S301", 500, {
    profile: scms.profiles.Truck,
    lateOnly: true,
  });
  assert.equal(sim.revenue, 1595824);
  assert.equal(sim.p50.toFixed(2), "7.55");
  assert.equal(sim.p95.toFixed(2), "42.15");
  assert.equal(sim.reroute?.saved, 1031601);
});
test("on-time deliveries do not imply a shock or an actionable reroute", () => {
  const profile = parseHistory(JSON.stringify([rows[1]]), "history.json");
  const sim = simulate(graph, "S301", 500, { profile, lateOnly: false });
  assert.equal(sim.revenue, 0);
  assert.equal(sim.on_time, sim.trials);
  assert.deepEqual(sim.products, []);
  assert.deepEqual(sim.affected, []);
  assert.equal(sim.reroute, null);
  assert.throws(() =>
    simulate(graph, "S301", 500, { profile, lateOnly: true }),
  );
});
test("browser graph excludes private and unrelated columns", () => {
  assert.deepEqual(Object.keys(graph.contracts[0]).sort(), [
    "spare_capacity",
    "supplier_id",
  ]);
  assert.ok(!("shipments" in graph));
  assert.ok(!JSON.stringify(graph).includes("penalty_usd"));
});
