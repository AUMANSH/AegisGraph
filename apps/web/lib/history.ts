export type Profile = {
  scheduled_from: string;
  scheduled_to: string;
  total: number;
  late: number;
  histogram: number[][];
};

export const maxBytes = 2 * 1024 * 1024;
const fields = ["shipment_id", "scheduled_date", "delivered_date"];
const checkFields = (keys: string[]) =>
  keys.length === fields.length && fields.every((name) => keys.includes(name));

// Shipment records occupy one line. Quoted fields may contain separators and escaped quotes.
function splitLine(line: string, separator: string, index: number) {
  const parts: string[] = [];
  let field = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === separator) {
      parts.push(field);
      field = "";
      closed = false;
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"')
      throw Error("Invalid quoting on line " + index);
    else field += char;
  }
  if (quoted) throw Error("Unclosed quote on line " + index);
  return [...parts, field];
}

function csv(text: string, extended: boolean) {
  const lines = text.split(/\r\n?|\n/);
  const first = lines.shift() ?? "";
  const separator = extended && first.includes("\t") ? "\t" : ",";
  const header = splitLine(first, separator, 1).map((name) =>
    extended ? name.trim().toLowerCase().replaceAll(" ", "_") : name,
  );
  if (new Set(header).size !== header.length || !header.every(Boolean))
    throw Error("Each column needs a unique name");
  if (!extended && !checkFields(header))
    throw Error("Expected " + fields.join(", "));
  const records = lines.filter(Boolean);
  if (records.length > 20000) throw Error("Maximum 20,000 deliveries");
  return records.map((line, i) => {
    const values = splitLine(line, separator, i + 2);
    if (values.length !== header.length)
      throw Error(
        "Record " + (i + 1) + ": expected " + header.length + " fields",
      );
    return Object.fromEntries(header.map((key, j) => [key, values[j]]));
  });
}

function day(value: unknown, index: number) {
  if (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    !value.startsWith("0000")
  ) {
    const ms = Date.parse(value);
    if (
      Number.isFinite(ms) &&
      new Date(ms).toISOString().slice(0, 10) === value
    )
      return ms / 86400000;
  }
  throw Error("Record " + index + ": use valid YYYY-MM-DD dates");
}

export function readRows(
  input: string,
  name: string,
  extended = false,
): unknown[] {
  if (new TextEncoder().encode(input).length > maxBytes)
    throw Error("File exceeds 2 MiB");
  const text = input.replace(/^\uFEFF/, "");
  let rows: unknown;
  if (/\.json$/i.test(name)) {
    try {
      rows = JSON.parse(text);
    } catch {
      throw Error("Invalid JSON. Use an array of shipment records.");
    }
  } else if (/\.csv$/i.test(name)) rows = csv(text, extended);
  else throw Error("Choose a CSV or JSON file");
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 20000)
    throw Error("Provide 1 to 20,000 deliveries");
  return rows;
}

export function delivery(
  row: Record<string, unknown>,
  i: number,
  seen: Set<string>,
) {
  const { shipment_id: id, scheduled_date: start, delivered_date: end } = row;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_.:/-]{1,128}$/.test(id))
    throw Error("Record " + i + ": invalid shipment_id");
  if (seen.has(id)) throw Error("Record " + i + ": duplicate shipment_id");
  seen.add(id);
  if (typeof start !== "string" || typeof end !== "string")
    throw Error("Record " + i + ": both delivery dates are required");
  const diff = day(end, i) - day(start, i);
  if (Math.abs(diff) > 3650)
    throw Error("Record " + i + ": dates exceed 3,650 days apart");
  return { shipment_id: id, scheduled_date: start, delivered_date: end, diff };
}

export function parseHistory(input: string, name: string): Profile {
  const rows = readRows(input, name);
  const seen = new Set<string>();
  const counts = new Map<number, number>();
  let from = "9999-12-31",
    to = "0001-01-01";
  for (const [index, row] of rows.entries()) {
    const i = index + 1;
    if (!row || typeof row !== "object" || !checkFields(Object.keys(row)))
      throw Error("Record " + i + ": expected " + fields.join(", "));
    const { scheduled_date: start, diff } = delivery(
      row as Record<string, unknown>,
      i,
      seen,
    );
    const delay = Math.max(0, diff);
    counts.set(delay, (counts.get(delay) ?? 0) + 1);
    if (start < from) from = start;
    if (start > to) to = start;
  }
  return {
    scheduled_from: from,
    scheduled_to: to,
    total: rows.length,
    late: rows.length - (counts.get(0) ?? 0),
    histogram: [...counts.entries()].sort(([a], [b]) => a - b),
  };
}

export function population(profile: Profile, lateOnly: boolean) {
  const days: number[] = [];
  for (const [delay, count] of profile.histogram) {
    if (
      !Number.isInteger(delay) ||
      delay < 0 ||
      delay > 3650 ||
      !Number.isInteger(count) ||
      count < 1 ||
      count + days.length > 20000
    )
      throw Error("Invalid delay histogram");
    if (!lateOnly || delay) for (let i = 0; i < count; i++) days.push(delay);
  }
  if (!days.length) throw Error("No eligible deliveries");
  return days;
}
