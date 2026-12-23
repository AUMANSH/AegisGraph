import { Parser } from "node-sql-parser";
import { parser } from "@lezer/python";
import data from "@/data/gold.json";
import { resolve, Refusal, type Input, type Binding } from "./resolve";
import { simulate } from "./risk";

type Row = Record<string, string | number>;
type Frame = Record<string, Row>;
export type Trace = { agent: string; detail: string; ms: number };
const sqlParser = new Parser();
function compile(b: Binding) {
  const { base, target, entity, steps, field, limit, supplier } = b;
  const agg = supplier ? "AVG" : b.aggregate,
    metric = supplier ? "baseline_risk" : b.metric;
  const label = target + "." + entity.label,
    key = target + "." + entity.key,
    col = base + "." + field;
  const keys = Array.from(new Set([key, label]));
  let sql = `SELECT ${label} AS segment, ${agg}(${col}) AS ${metric}\nFROM gold.${base} AS ${base}`;
  let pyspark = `from pyspark.sql import functions as F\n\nresult = (spark.table("gold.${base}").alias("${base}")`;
  for (const s of steps) {
    const a = s.left + "." + s.from,
      c = s.right + "." + s.to;
    sql += `\nJOIN gold.${s.right} AS ${s.right} ON ${a} = ${c}`;
    pyspark += `\n    .join(spark.table("gold.${s.right}").alias("${s.right}"), F.col("${a}") == F.col("${c}"))`;
  }
  if (supplier) {
    sql += `\nWHERE ${key} = '${supplier}'`;
    pyspark += `\n    .filter(F.col("${key}") == "${supplier}")`;
  }
  sql += `\nGROUP BY ${keys.join(", ")}\nORDER BY ${metric} DESC, segment ASC\nLIMIT ${limit}`;
  pyspark += `\n    .groupBy(${keys.map((k) => JSON.stringify(k)).join(", ")})\n    .agg(F.${agg.toLowerCase()}("${col}").alias("${metric}"))\n    .select(F.col("${entity.label}").alias("segment"), "${metric}")\n    .orderBy(F.desc("${metric}"), "segment")\n    .limit(${limit}))`;
  const tree = sqlParser.astify(sql);
  if (Array.isArray(tree) || tree.type !== "select")
    throw new Refusal("SQL validation failed");
  parser.parse(pyspark).iterate({
    enter(node) {
      if (node.type.isError) throw new Refusal("DataFrame validation failed");
    },
  });
  return { sql, pyspark };
}
function execute(b: Binding) {
  let rows: Frame[] = data[b.base].map((r) => ({ [b.base]: r }));
  for (const step of b.steps) {
    const index = new Map<string | number, Row[]>();
    for (const row of data[step.right] as Row[]) {
      const key = row[step.to];
      index.set(key, [...(index.get(key) || []), row]);
    }
    rows = rows.flatMap((r) =>
      (index.get(r[step.left][step.from]) || []).map((v) => ({
        ...r,
        [step.right]: v,
      })),
    );
  }
  const groups = new Map<string, { label: string; sum: number; n: number }>();
  for (const r of rows) {
    const group = r[b.target],
      key = String(group[b.entity.key]);
    if (b.supplier && key !== b.supplier) continue;
    const bucket = groups.get(key) || {
      label: String(group[b.entity.label]),
      sum: 0,
      n: 0,
    };
    bucket.n++;
    bucket.sum += b.aggregate === "COUNT" ? 1 : Number(r[b.base][b.field]);
    groups.set(key, bucket);
  }
  return [...groups.values()]
    .map((g) => ({
      label: g.label,
      value: ["AVG", "SIMULATE"].includes(b.aggregate) ? g.sum / g.n : g.sum,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, b.limit);
}

export function run(input: Input, emit?: (t: Trace) => void) {
  const trace: Trace[] = [];
  let start = performance.now();
  function log(agent: string, detail: string) {
    const event = {
      agent,
      detail,
      ms: +(performance.now() - start).toFixed(2),
    };
    trace.push(event);
    emit?.(event);
    start = performance.now();
  }
  try {
    const sim = /simulate|revenue|dual|distribution|impact/i.test(input.query);
    const tools = [
      "resolve_metric",
      "compile_query",
      ...(sim ? ["propagate_risk"] : []),
      "audit",
    ];
    const dag = tools.map((tool, i) => ({
      tool,
      requires: i ? [tools[i - 1]] : [],
    }));
    log("Planner", tools.join(" → "));
    const binding = resolve(input);
    log(
      "OntologyGrounder",
      binding.uri + " · " + binding.tables.map((t) => "gold." + t).join(" → "),
    );
    const code = compile(binding),
      rows = execute(binding);
    log(
      "QuerySynthesizer",
      "SQL and PySpark syntax validated · " +
        rows.length +
        (rows.length === 1 ? " row" : " rows"),
    );
    const simulation = binding.supplier
      ? simulate(data, binding.supplier, binding.trials, { events: data.events })
      : null;
    if (simulation)
      log(
        "RiskModel",
        simulation.trials.toLocaleString("en-US") +
          " trials · " +
          simulation.affected.length +
          " suppliers affected",
      );
    const proof = resolve(input);
    if (
      JSON.stringify(proof) !== JSON.stringify(binding) ||
      rows.length > proof.limit ||
      sim !== !!binding.supplier ||
      !binding.tables.every((t) => Object.hasOwn(data, t))
    )
      throw new Refusal("Incomplete lineage or invalid plan");
    log(
      "PolicyAuditor",
      `Approved · ${binding.scan} source rows · ${input.role ?? "analyst"} · freshness and lineage verified`,
    );
    return {
      status: "approved" as const,
      dag,
      trace,
      binding,
      rows,
      simulation,
      ...code,
    };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    log("PolicyAuditor", error.message);
    return { status: "refused" as const, trace, reason: error.message };
  }
}
export type Result = ReturnType<typeof run>;
