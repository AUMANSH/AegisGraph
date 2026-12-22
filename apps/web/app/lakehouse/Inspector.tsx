"use client";
import { useState } from "react";
import {
  ArrowRight,
  Database,
  Layers3,
  CheckCircle2,
  FileCode2,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { PageTitle, Tabs, Code } from "@/components/shared";
import dq from "@/data/quality.json";
import stages from "@/data/stages.json";
import artifacts from "@/data/artifacts.json";

type FileName = keyof typeof artifacts;
function Artifact({ title, files }: { title: string; files: FileName[] }) {
  const [name, set] = useState(files[0]);
  const lang = name.endsWith("sql")
    ? "sql"
    : name.endsWith("json")
      ? "json"
      : name.endsWith("py")
        ? "python"
        : "yaml";
  return (
    <section className="panel">
      <div className="panelhead flex-wrap">
        <h2>
          <FileCode2 />
          {title}
        </h2>
        <select
          value={name}
          aria-label={title + " file"}
          onChange={(e) => set(e.target.value as FileName)}
        >
          {files.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <Code lang={lang} code={artifacts[name]} />
    </section>
  );
}
export default function Inspector({
  gold,
}: {
  gold: Record<string, Record<string, unknown>[]>;
}) {
  const [layer, setLayer] = useState("Gold"),
    [table, choose] = useState("risk"),
    [tab, change] = useState("Rows"),
    [page, go] = useState(0);
  const snapshot = layer === "Bronze" ? stages.bronze : stages.silver;
  const tables = Object.keys(layer === "Gold" ? gold : snapshot);
  const quality = dq.tables.find((t) => t.table === table)!;
  const current = snapshot[table as keyof typeof snapshot];
  const rows: Record<string, unknown>[] =
    layer === "Gold" ? gold[table as keyof typeof gold] : current.rows;
  const schema = layer === "Gold" ? quality.schema : current.columns;
  function switchTo(n: string) {
    setLayer(n);
    go(0);
    if (n !== "Gold" && !Object.hasOwn(snapshot, table)) choose("suppliers");
  }
  return (
    <>
      <PageTitle
        title="Lakehouse inspector"
        desc="Follow raw inputs through conformance and feature engineering."
      >
        <span className="badge warn">
          {dq.quarantined} quarantined at ingestion
        </span>
      </PageTitle>
      <div className="medallion">
        {["Bronze", "Silver", "Gold"].map((s, i) => (
          <div className="flex items-center grow gap-4" key={s}>
            {i > 0 && <ArrowRight size={18} />}
            <button
              aria-pressed={layer === s}
              className="panel"
              onClick={() => switchTo(s)}
            >
              <Layers3 size={24} color={["#b07245", "#7e8d9c", "#bf8e19"][i]} />
              <span>
                <b>{s}</b>
                <small>
                  {
                    [
                      "Ingest & quarantine",
                      "Deduplicate & version",
                      "Aggregates & features",
                    ][i]
                  }
                </small>
              </span>
              <span className="mono ml-auto">
                {i === 2 ? dq.tables.length : 7} tables
              </span>
            </button>
          </div>
        ))}
      </div>
      <section className="panel mt-5">
        <div className="panelhead flex-wrap">
          <h2>
            <Database />
            {layer} tables
          </h2>
          <Tabs items={["Rows", "Schema"]} current={tab} change={change} />
        </div>
        <div className="tablewrap">
          <aside>
            {tables.map((key) => (
              <button
                key={key}
                aria-pressed={key === table}
                onClick={() => {
                  choose(key);
                  go(0);
                }}
              >
                {key}
                <ChevronRight size={14} />
              </button>
            ))}
          </aside>
          <div className="min-w-0">
            <div className="panelhead">
              <h3 className="mono">
                {layer.toLowerCase()}.{table}
              </h3>
              <span className="mono">
                {layer === "Gold" ? rows.length : current.count} rows
              </span>
            </div>
            <div className="overflow-auto max-h-96">
              <table>
                <thead>
                  <tr>
                    {(tab === "Rows"
                      ? Object.keys(schema)
                      : ["Column", "Type"]
                    ).map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tab === "Rows"
                    ? rows.slice(page * 7, page * 7 + 7).map((r, i) => (
                        <tr key={i}>
                          {Object.keys(schema).map((c) => (
                            <td key={c}>{String(r[c] ?? "—")}</td>
                          ))}
                        </tr>
                      ))
                    : Object.entries(schema).map(([k, v]) => (
                        <tr key={k}>
                          <td>{k}</td>
                          <td>{v}</td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
            {tab === "Rows" && (
              <div className="panelbottom">
                {layer === "Gold"
                  ? "Page " + (page + 1) + " of " + Math.ceil(rows.length / 7)
                  : "First five records"}
                <span className="flex">
                  <button
                    className="icon"
                    title="Previous"
                    disabled={!page}
                    onClick={() => go(page - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    title="Next"
                    className="icon"
                    disabled={(page + 1) * 7 >= rows.length}
                    onClick={() => go(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </span>
              </div>
            )}
            <div className="topofoot flex-wrap">
              <b>Gold checks</b>
              {Object.entries(quality.checks).map(([k, v]) => (
                <span key={k} className={v ? "success" : "danger"}>
                  <CheckCircle2 size={14} />
                  {k}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>
      <div className="pair cloud">
        <Artifact title="Databricks" files={["databricks.yml", "unity.sql"]} />
        <Artifact
          title="Microsoft Fabric"
          files={["lakehouse.json", "Risk.tmdl", "refresh.py"]}
        />
      </div>
    </>
  );
}
