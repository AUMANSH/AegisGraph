import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseShipments,
  shipment,
  summarize,
  template,
} from "../lib/shipments";

const item = {
  shipment_id: "A",
  scheduled_date: "2024-02-28",
  delivered_date: "2024-03-01",
  product: 'Gear, size "B"',
  supplier: "S1",
  quantity: 3,
  unit_price: 0.29,
};
test("manual, JSON, CSV and spreadsheet data produce the same amounts", () => {
  const expected = shipment(item, 1, new Set());
  const csv =
    Object.keys(item).join(",") +
    '\nA,2024-02-28,2024-03-01,"Gear, size ""B""",S1,3,0.29';
  assert.deepEqual(parseShipments(csv), [expected]);
  assert.deepEqual(parseShipments(JSON.stringify([item])), [expected]);
  assert.equal(
    parseShipments(
      "Shipment ID\tScheduled Date\tDelivered Date\nA\t2024-02-28\t2024-03-01",
    )[0].diff,
    2,
  );
  assert.equal(expected.cents, 87);
});
test("slippage consumes early delivery buffer before counting a shipment once", () => {
  const rows = parseShipments(template);
  assert.equal(summarize(rows).delayedCents, 25500);
  assert.equal(summarize(rows, 1).late, 1);
  assert.deepEqual(summarize(rows, 2), {
    total: 2,
    late: 2,
    priced: 2,
    delayedCents: 175500,
    p95: 4,
    unpricedLate: 0,
  });
});
test("missing prices are distinct from zero prices", () => {
  const rows = parseShipments(
    JSON.stringify([
      { ...item, unit_price: 0 },
      { ...item, shipment_id: "B", unit_price: null, quantity: null },
    ]),
  );
  assert.equal(rows[0].cents, 0);
  assert.equal(rows[1].cents, null);
  assert.equal(summarize(rows).unpricedLate, 1);
});
test("invalid files fail atomically and never replace good rows", () => {
  for (const invalid of [
    { quantity: 0 },
    { quantity: 1.2 },
    { quantity: 1e20 },
    { unit_price: "NaN" },
    { unit_price: -5 },
    { unit_price: 0.005 },
    { supplier: [] },
    { quantity: null },
    { shipment_id: "A" },
    { sku: 3 },
  ])
    assert.throws(() =>
      parseShipments(
        JSON.stringify([item, { ...item, shipment_id: "B", ...invalid }]),
      ),
    );
  assert.throws(() => parseShipments(template.replace("North", '"North')));
  assert.throws(() => parseShipments(template.replace("product", "Supplier")));
});
