"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ChartColumn,
  Database,
  LockKeyhole,
  Plus,
  Trash2,
} from "lucide-react";
import { PageTitle, Tabs } from "@/components/shared";
import { maxBytes } from "@/lib/history";
import {
  columns,
  template,
  shipment,
  parseShipments,
  checkTotal,
  summarize,
  type Shipment,
} from "@/lib/shipments";

const labels = [
  "Shipment ID",
  "Scheduled date",
  "Delivered date",
  "Supplier",
  "Product",
  "Quantity",
  "Unit price",
];
const count = (value: number) => value.toLocaleString("en-US");

function Results({
  rows,
  remove,
}: {
  rows: Shipment[];
  remove: (id: string) => void;
}) {
  const [currency, setCurrency] = useState("USD");
  const [extra, setExtra] = useState(0);
  const [supplier, setSupplier] = useState("");
  const [limit, setLimit] = useState(20);
  const suppliers = useMemo(
    () => [...new Set(rows.map((r) => r.supplier).filter(Boolean))].sort(),
    [rows],
  );
  const active = suppliers.includes(supplier) ? supplier : "";
  const filtered = useMemo(
    () =>
      rows
        .filter((r) => !active || r.supplier === active)
        .sort((a, b) => b.diff - a.diff),
    [active, rows],
  );
  const observed = useMemo(() => summarize(filtered), [filtered]);
  const scenario = useMemo(() => summarize(filtered, extra), [filtered, extra]);
  const format = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
  });
  const money = (value: number | null) =>
    value === null ? "—" : format.format(value / 100);
  const value = (s: typeof observed) =>
    !s.priced || (s.late > 0 && s.unpricedLate === s.late)
      ? "—"
      : money(s.delayedCents);
  return (
    <section className="panel self-start">
      <div className="panelhead flex-wrap">
        <h2>
          <ChartColumn />
          Shipment analysis
        </h2>
        <div className="flex gap-2 flex-wrap">
          {suppliers.length > 0 && (
            <select
              className="max-w-40"
              aria-label="Filter supplier"
              value={active}
              onChange={(e) => {
                setSupplier(e.target.value);
                setLimit(20);
              }}
            >
              <option value="">All suppliers</option>
              {suppliers.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Input currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {["USD", "INR", "EUR", "GBP", "CAD", "AUD"].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="p-5 space-y-4">
        <div className="stats" aria-live="polite">
          <div>
            Late goods value<b>{value(observed)}</b>
          </div>
          <div>
            Late shipments
            <b>
              {count(observed.late)} / {count(observed.total)}
            </b>
          </div>
          <div>
            P95 delay<b>{observed.p95} d</b>
          </div>
        </div>
        <p className="text-xs">
          {observed.priced} of {observed.total} shipments priced. Values use
          quantity × unit price once per late shipment. Select the currency
          already used in your file. No conversion or loss estimate.
        </p>
        {observed.unpricedLate > 0 && (
          <p className="text-xs text-amber-800">
            Excluded {observed.unpricedLate} unpriced late{" "}
            {observed.unpricedLate === 1 ? "shipment" : "shipments"} from the
            value.
          </p>
        )}
        <div className="notice space-y-2">
          <label
            htmlFor="extra"
            className="flex justify-between font-semibold gap-2"
          >
            What if arrivals slip?<span>+{extra} days</span>
          </label>
          <input
            id="extra"
            className="w-full p-0 accent-emerald-700"
            type="range"
            min="0"
            max="30"
            value={extra}
            onChange={(e) => setExtra(Number(e.target.value))}
          />
          <p aria-live="polite">
            With {extra} extra days,{" "}
            <b>
              {scenario.late} of {scenario.total}
            </b>{" "}
            arrive late. P95 delay reaches <b>{scenario.p95} d</b>. Priced late
            goods total <b>{value(scenario)}</b>.
          </p>
        </div>
      </div>
      <div className="overflow-auto max-h-96">
        <table className="impactTable">
          <thead>
            <tr>
              <th>Shipment</th>
              <th>Product</th>
              <th>Delay</th>
              <th>Value</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((row) => (
              <tr key={row.shipment_id}>
                <td className="break-all">
                  {row.shipment_id}
                  <p>{row.supplier}</p>
                </td>
                <td className="whitespace-normal break-words">
                  {row.product || "—"}
                </td>
                <td
                  className={
                    row.diff > 0 ? "text-amber-800" : "text-emerald-700"
                  }
                >
                  {row.diff > 0 ? row.diff + " d" : "On time"}
                </td>
                <td>{money(row.cents)}</td>
                <td>
                  <button
                    className="icon"
                    aria-label={"Remove " + row.shipment_id}
                    onClick={() => remove(row.shipment_id)}
                  >
                    <Trash2 />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panelbottom flex-wrap">
        <span>
          Actual deliveries · {Math.min(filtered.length, limit)} of{" "}
          {filtered.length}
        </span>
        {filtered.length > limit && (
          <button className="btn" onClick={() => setLimit(limit + 50)}>
            Show more
          </button>
        )}
      </div>
    </section>
  );
}

export default function Shipments() {
  const [rows, setRows] = useState<Shipment[]>([]);
  const [tab, setTab] = useState("Enter a shipment");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");

  function fail(err: unknown) {
    setMessage("");
    setError(
      (err instanceof Error ? err.message : "Invalid records") +
        (rows.length ? " Existing records unchanged." : ""),
    );
  }
  function replace(next: Shipment[]) {
    setRows(next);
    setRevision((n) => n + 1);
    setError("");
    setText("");
    setFile(undefined);
    setMessage(
      "Imported " +
        count(next.length) +
        (next.length === 1 ? " shipment." : " shipments."),
    );
  }
  async function bulk() {
    setBusy(true);
    try {
      if (file && file.size > maxBytes) throw Error("File exceeds 2 MiB");
      const content = file
        ? new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          )
        : text;
      replace(parseShipments(content, file?.name));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        title="Analyze your data"
        desc="Use your own deliveries to measure delays and the value of late goods."
      >
        <Link className="btn" href="/workbench">
          <ArrowLeft size={15} /> Query console
        </Link>
      </PageTitle>
      <div className="pair work">
        <section className="panel self-start">
          <div className="panelhead flex-wrap">
            <h2>
              <Database />
              Your shipments
            </h2>
            <Tabs
              items={["Enter a shipment", "File or paste"]}
              current={tab}
              change={(v) => {
                if (!busy) {
                  setTab(v);
                  setError("");
                  setMessage("");
                }
              }}
            />
          </div>
          <div className="p-5 space-y-4">
            <p className="success">
              <LockKeyhole size={14} />
              Browser only · Refresh clears your data
            </p>
            <div key={revision}>
              <form
                method="dialog"
                spellCheck={false}
                hidden={tab !== "Enter a shipment"}
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    const record = Object.fromEntries(
                      new FormData(e.currentTarget),
                    );
                    const added = shipment(
                      record,
                      rows.length + 1,
                      new Set(rows.map((r) => r.shipment_id)),
                    );
                    const next = [...rows, added];
                    checkTotal(next);
                    setRows(next);
                    setError("");
                    setMessage("Added " + added.shipment_id + ".");
                    e.currentTarget.reset();
                  } catch (err) {
                    fail(err);
                  }
                }}
              >
                <div className="grid grid-cols-2 gap-3">
                  {columns.map((name, i) => (
                    <label
                      key={name}
                      className={
                        "flex min-w-0 flex-col gap-1 text-xs " +
                        (i === 0 ? "col-span-2" : "")
                      }
                    >
                      {labels[i]}
                      {i < 3 ? " *" : ""}
                      <input
                        name={name}
                        className="min-w-0 w-full"
                        required={i < 3}
                        type={i === 1 || i === 2 ? "date" : "text"}
                        inputMode={
                          i === 5 ? "numeric" : i === 6 ? "decimal" : "text"
                        }
                        placeholder={
                          [
                            "e.g. SH-001",
                            "",
                            "",
                            "Optional",
                            "Optional",
                            "e.g. 20",
                            "e.g. 150.00",
                          ][i]
                        }
                      />
                    </label>
                  ))}
                </div>
                <p className="my-3 text-xs">
                  * Required. Enter both quantity and unit price to calculate
                  value.
                </p>
                <button className="btn primary w-full">
                  <Plus size={15} />
                  Add shipment
                </button>
              </form>
              <div hidden={tab !== "File or paste"} className="space-y-3">
                <label className="block text-sm">
                  Choose a CSV or JSON file
                  <input
                    className="block mt-2 w-full min-w-0 text-xs"
                    type="file"
                    accept=".csv,.json"
                    disabled={busy}
                    onChange={(e) => {
                      setFile(e.target.files?.[0]);
                      setText("");
                      setError("");
                      setMessage("");
                    }}
                  />
                </label>
                {file ? (
                  <button
                    className="underline text-xs"
                    disabled={busy}
                    onClick={() => {
                      setFile(undefined);
                      setRevision((n) => n + 1);
                      setError("");
                    }}
                  >
                    Remove file
                  </button>
                ) : (
                  <label className="block text-sm">
                    Or paste CSV, spreadsheet rows or JSON
                    <textarea
                      className="mt-2 block w-full rounded-md border p-3 font-mono text-xs"
                      rows={5}
                      value={text}
                      disabled={busy}
                      placeholder={template}
                      onChange={(e) => {
                        setText(e.target.value);
                        setError("");
                        setMessage("");
                      }}
                      spellCheck={false}
                    />
                  </label>
                )}
                <p className="text-xs">
                  Use headers or a JSON array. The first three fields are
                  required. Limit 2 MiB or 20,000 shipments.
                </p>
                <p className="mono break-all">{columns.join(", ")}</p>
                <div className="flex flex-wrap gap-4 text-xs">
                  <a
                    className="underline"
                    download="shipments.csv"
                    href={
                      "data:text/csv;charset=utf-8," +
                      encodeURIComponent(template)
                    }
                  >
                    Download CSV template
                  </a>
                  {!file && (
                    <button
                      className="underline"
                      disabled={busy}
                      onClick={() => {
                        setText(template);
                        setError("");
                        setMessage("");
                      }}
                    >
                      Paste example
                    </button>
                  )}
                </div>
                <button
                  className="btn primary w-full"
                  disabled={busy || (!file && !text.trim())}
                  onClick={bulk}
                >
                  {busy
                    ? "Reading…"
                    : rows.length
                      ? "Replace data and analyze"
                      : "Analyze shipments"}
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="danger text-sm">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="success break-all">
                {message}
              </p>
            )}
            {(rows.length > 0 || file || text) && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  replace([]);
                  setMessage("");
                }}
              >
                Clear all data
              </button>
            )}
          </div>
        </section>
        {rows.length ? (
          <Results
            key={revision}
            rows={rows}
            remove={(id) => {
              setRows(rows.filter((r) => r.shipment_id !== id));
              setMessage("");
              setError("");
            }}
          />
        ) : (
          <section className="panel self-start">
            <div className="panelhead">
              <h2>
                <ChartColumn />
                Shipment analysis
              </h2>
            </div>
            <div className="p-5 space-y-3">
              <h3>Start with one delivery or a complete dataset</h3>
              <p>
                Add a shipment to see its delay. Include a supplier and product
                to identify which goods arrived late.
              </p>
              <p>
                Once you have records, move the delay slider to see how a
                disruption would change the value of goods arriving late.
              </p>
              <button className="btn" onClick={() => setTab("File or paste")}>
                Import a dataset
              </button>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
