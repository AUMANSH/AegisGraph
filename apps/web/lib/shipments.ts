import { delivery, readRows } from "./history";

export const columns = [
  "shipment_id",
  "scheduled_date",
  "delivered_date",
  "supplier",
  "product",
  "quantity",
  "unit_price",
];
export const template =
  columns.join(",") +
  "\nA1,2025-01-10,2025-01-12,North,Motor,10,25.50\nB2,2025-01-14,2025-01-13,West,Pump,5,300\n";

function label(value: unknown, i: number) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > 100 || /[\r\n\t]/.test(value))
    throw Error("Record " + i + ": use short text for supplier and product");
  return value.trim();
}

function decimal(v: unknown) {
  return typeof v === "number" || typeof v === "string" ? String(v).trim() : "";
}

export function shipment(input: unknown, i: number, seen: Set<string>) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Record " + i + ": expected a shipment object");
  const row = input as Record<string, unknown>;
  if (Object.keys(row).some((k) => !columns.includes(k)))
    throw Error(
      "Record " + i + ": unsupported columns. Check the sample headers.",
    );
  const base = delivery(row, i, seen);
  const quantity = decimal(row.quantity),
    price = decimal(row.unit_price);
  let cents: number | null = null;
  if ((row.quantity ?? "") !== "" || (row.unit_price ?? "") !== "") {
    if (
      !/^[1-9]\d*$/.test(quantity) ||
      !Number.isSafeInteger(Number(quantity)) ||
      !/^\d+(\.\d{1,2})?$/.test(price)
    )
      throw Error(
        "Record " +
          i +
          ": provide a positive whole quantity and a nonnegative price with up to two decimal places, or leave both blank",
      );
    const [units, fraction = ""] = price.split(".");
    cents = Number(quantity) * Number(units + fraction.padEnd(2, "0"));
    if (!Number.isSafeInteger(cents))
      throw Error("Record " + i + ": shipment value is too large");
  }
  return {
    ...base,
    supplier: label(row.supplier, i),
    product: label(row.product, i),
    quantity,
    unit_price: price,
    cents,
  };
}
export type Shipment = ReturnType<typeof shipment>;

export function parseShipments(text: string, filename?: string) {
  const seen = new Set<string>();
  const input = readRows(
    text,
    filename ?? (text.trimStart().startsWith("[") ? "paste.json" : "paste.csv"),
    true,
  );
  const rows = input.map((row, i) => shipment(row, i + 1, seen));
  checkTotal(rows);
  return rows;
}

export function checkTotal(rows: Shipment[]) {
  if (rows.length > 20000) throw Error("Maximum 20,000 shipments");
  if (!Number.isSafeInteger(rows.reduce((s, r) => s + (r.cents ?? 0), 0)))
    throw Error("Total shipment value is too large");
}

// Keep signed deviations so early arrivals retain their buffer under a delay.
export function summarize(rows: Shipment[], extraDays = 0) {
  const delays = rows
    .map((r) => Math.max(0, r.diff + extraDays))
    .sort((a, b) => a - b);
  const late = rows.filter((r) => r.diff + extraDays > 0);
  return {
    total: rows.length,
    priced: rows.filter((r) => r.cents !== null).length,
    late: late.length,
    unpricedLate: late.filter((r) => r.cents === null).length,
    delayedCents: late.reduce((s, r) => s + (r.cents ?? 0), 0),
    p95: delays[Math.ceil(0.95 * delays.length) - 1] ?? 0,
  };
}
