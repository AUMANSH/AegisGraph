"use client";

import { useMemo, useState, useRef } from "react";
import Link from "next/link";
import {
  Database,
  ChartColumn,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import { Tabs } from "@/components/shared";
import scms from "@/data/scms.json";
import { parseHistory, maxBytes, type Profile } from "@/lib/history";
import { simulate, type Network } from "@/lib/risk";
import { Impact } from "../Impact";

const count = (n: number) => n.toLocaleString("en-US");
const modes: Record<string, Profile> = scms.profiles;
const columns = "shipment_id,scheduled_date,delivered_date";
const example =
  columns + "\nD1,2025-01-10,2025-01-12\nD2,2025-01-11,2025-01-10\n";

function Observations({ profile: p }: { profile: Profile }) {
  const rate = (100 * p.late) / p.total;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3>
          {count(p.total)} {p.total === 1 ? "delivery" : "deliveries"}
        </h3>
        <span className="mono">
          {p.scheduled_from} → {p.scheduled_to}
        </span>
      </div>
      <div
        className="flex h-2 overflow-hidden rounded-sm bg-emerald-600"
        aria-hidden
      >
        <div className="ml-auto bg-amber-500" style={{ width: rate + "%" }} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <span className="flex items-center gap-2">
          <i className="dot" />
          {count(p.total - p.late)} on time or early
        </span>
        <span className="flex items-center gap-2">
          <i className="w-2 h-2 rounded-full bg-amber-500" />
          {count(p.late)} late ({rate.toFixed(1)}%)
        </span>
      </div>
    </div>
  );
}

export default function Replay({ network }: { network: Network }) {
  const [tab, setTab] = useState("USAID SCMS");
  const [mode, setMode] = useState("All modes");
  const [custom, setCustom] = useState<Profile>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState("S301");
  const [trials, setTrials] = useState(2000);
  const [conditional, setConditional] = useState(false);
  const local = tab === "Local file";
  const profile = local ? custom : modes[mode];
  const lateOnly = conditional && !!profile?.late;
  const result = useMemo(
    () =>
      profile ? simulate(network, source, trials, { profile, lateOnly }) : null,
    [network, profile, source, trials, lateOnly],
  );

  async function load(file: File) {
    setCustom(undefined);
    setLoading(true);
    setError("");
    setConditional(false);
    try {
      if (file.size > maxBytes) throw Error("File exceeds 2 MiB");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      setCustom(parseHistory(text, file.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read file");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="pair work">
      <div className="min-w-0 space-y-5">
        <section className="panel">
          <div className="panelhead flex-wrap">
            <h2>
              <Database />
              History
            </h2>
            <Tabs
              items={["USAID SCMS", "Local file"]}
              current={tab}
              change={(value) => {
                setTab(value);
                setConditional(false);
              }}
            />
          </div>
          <div className="p-5 space-y-5">
            <div hidden={!local} className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="history">
                Delivery file · CSV or JSON
              </label>
              <input
                ref={picker}
                className="w-full min-w-0 text-xs file:mr-3 file:rounded file:border-0 file:px-2 file:py-1"
                type="file"
                id="history"
                accept=".csv,.json"
                disabled={loading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void load(file);
                }}
              />
              <p className="success">
                <LockKeyhole size={13} />
                Processed in this browser only
              </p>
              <p className="text-xs">
                One row per shipment, or a JSON array of objects. Use YYYY-MM-DD
                dates. Up to 20,000 rows and 2 MiB.
              </p>
              <p className="mono break-all">{columns}</p>
              <p className="text-xs">
                For your own products, prices or manual entry,{" "}
                <Link className="underline" href="/workbench/shipments">
                  analyze your data
                </Link>
                .
              </p>
              <a
                className="text-xs underline underline-offset-2"
                download="delivery-template.csv"
                href={
                  "data:text/csv;charset=utf-8," + encodeURIComponent(example)
                }
              >
                Download sample CSV
              </a>
              {error && (
                <p role="alert" className="danger text-sm">
                  {error}
                </p>
              )}
              {custom && (
                <button
                  className="btn"
                  onClick={() => {
                    setCustom(undefined);
                    setConditional(false);
                    if (picker.current) picker.current.value = "";
                  }}
                >
                  Clear file
                </button>
              )}
            </div>
            {!local && (
              <>
                <label className="flex items-center justify-between gap-2">
                  Shipment mode
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    {[
                      "All modes",
                      ...Object.keys(modes).filter((m) => m !== "All modes"),
                    ].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {profile && <Observations profile={profile} />}
            {!local && (
              <p className="text-xs leading-5">
                <a
                  className="underline underline-offset-2"
                  href="https://github.com/MSadriAghdam/Supply-Chain-Prediction_Neural-Network-ML/blob/main/SCMS_Delivery_History_Dataset.csv"
                  target="_blank"
                  rel="noreferrer"
                >
                  USAID shipment pricing data
                </a>
                {" · "}
                {count(scms.lines)} line items across {count(scms.notices)}{" "}
                delivery notices. Excluded {scms.conflicts} notices with
                conflicting dates before filtering.
              </p>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="panelhead">
            <h2>
              <SlidersHorizontal />
              Scenario
            </h2>
            <span className="mono">Seed 42</span>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label>
                Tier 3 supplier
                <select
                  className="block mt-2 w-full"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  {network.suppliers
                    .filter((s) => s.tier === 3)
                    .map((s) => (
                      <option key={s.supplier_id}>{s.supplier_id}</option>
                    ))}
                </select>
              </label>
              <label>
                Trials
                <select
                  className="block mt-2 w-full"
                  value={trials}
                  onChange={(e) => setTrials(Number(e.target.value))}
                >
                  {[500, 2000, 5000, 10000].map((n) => (
                    <option key={n} value={n}>
                      {count(n)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2">
              <input
                className="accent-emerald-700"
                type="checkbox"
                checked={lateOnly}
                disabled={!profile?.late}
                onChange={(e) => setConditional(e.target.checked)}
              />{" "}
              Sample late deliveries only
            </label>
            <p className="text-xs leading-5">
              {lateOnly
                ? "Each trial assumes a delay. Results are conditional on a late delivery."
                : "Each trial samples one delivery. Early and on-time arrivals contribute zero days."}{" "}
              The delay enters at {source} and propagates to finished goods.
            </p>
            {profile && (lateOnly ? profile.late : profile.total) < 30 && (
              <p className="text-xs text-amber-800">
                Fewer than 30 observations. Repeated draws cannot add evidence
                about rare delays.
              </p>
            )}
          </div>
        </section>
        {!local && (
          <section className="panel overflow-x-auto">
            <div className="panelhead">
              <h2>Observed delays by mode</h2>
            </div>
            <table className="impactTable">
              <thead>
                <tr>
                  <th>Mode</th>
                  <th>Notices</th>
                  <th>Late</th>
                  <th>Avg late days</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(modes)
                  .filter(([name]) => name !== "All modes")
                  .map(([name, p]) => (
                    <tr
                      key={name}
                      className={name === mode ? "bg-emerald-50" : ""}
                    >
                      <td>
                        <button
                          className="underline underline-offset-2"
                          aria-pressed={name === mode}
                          onClick={() => setMode(name)}
                        >
                          {name}
                        </button>
                      </td>
                      <td>{count(p.total)}</td>
                      <td>{((p.late * 100) / p.total).toFixed(1)}%</td>
                      <td>
                        {p.late
                          ? (
                              p.histogram.reduce(
                                (sum, [days, n]) => sum + days * n,
                                0,
                              ) / p.late
                            ).toFixed(1)
                          : "—"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <p className="px-4 py-3 text-xs">
              Average days include late deliveries only. Routes and time periods
              vary by mode.
            </p>
          </section>
        )}
      </div>
      <section className="panel self-start" aria-live="polite">
        <div className="panelhead flex-wrap">
          <h2>
            <ChartColumn />
            Modeled impact
          </h2>
          <span className="mono">
            {source} · {local ? "Local file" : mode}
          </span>
        </div>
        {result ? (
          <>
            <Impact s={result} />
            <div className="panelbottom">
              Scenario estimates use synthetic prices, demand, routes and
              capacity. Exposure estimates the value of delayed sales before
              mitigation costs.
            </div>
          </>
        ) : (
          <p className="p-5">
            {loading
              ? "Reading deliveries…"
              : "Choose a valid delivery file to calculate exposure."}
          </p>
        )}
      </section>
    </div>
  );
}
