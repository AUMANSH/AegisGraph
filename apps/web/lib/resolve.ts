import graph from "@/data/ontology.json";
import quality from "@/data/quality.json";
import data from "@/data/gold.json";
import tools from "@/data/tools.json";

export type Input = {
  query: string;
  limit?: number;
  trials?: number;
  stale?: string[];
  role?: string;
  candidate?: {
    metric: string;
    dimension: string;
    aggregate: string;
    field: string;
  };
};
export class Refusal extends Error {}
type Entity = keyof typeof graph.entities;
type Metric = keyof typeof graph.metrics;
type Table = keyof typeof data;
type Step = {
  edge: string;
  left: Table;
  right: Table;
  from: string;
  to: string;
};
const table = (name: Entity) =>
  graph.entities[name].table.split(".")[1] as Table;
const entities = Object.keys(graph.entities) as Entity[];
function path(start: Entity, goal: Entity) {
  const queue: { node: Entity; steps: Step[] }[] = [{ node: start, steps: [] }];
  const seen = new Set<Entity>([start]);
  while (queue.length) {
    const { node, steps } = queue.shift()!;
    if (node === goal) return steps;
    for (const [edge, r] of Object.entries(graph.edges)) {
      const forward = r.source === node;
      if (!forward && r.target !== node) continue;
      const next = (forward ? r.target : r.source) as Entity;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({
        node: next,
        steps: [
          ...steps,
          {
            edge,
            left: table(node),
            right: table(next),
            from: forward ? r.from : r.to,
            to: forward ? r.to : r.from,
          },
        ],
      });
    }
  }
  throw new Refusal("No contracted join path");
}

export function resolve({
  query,
  role = "analyst",
  stale = [],
  limit = 20,
  trials = 2000,
  candidate,
}: Input) {
  if (!Object.hasOwn(graph.policy.roles, role))
    throw new Refusal("Unknown role");
  const policy = graph.policy.roles[role as keyof typeof graph.policy.roles];
  if (!Number.isInteger(limit) || limit < 1 || limit > policy.max_rows)
    throw new Refusal("Row limit exceeds policy");
  const text = query
    .toLowerCase()
    .trim()
    .replace(/\?$/, "")
    .replace(/\s+/g, " ")
    .replace(
      /^(?:show |rank |what is |simulate |calculate |list |compare |estimate |model |run |the )+/,
      "",
    )
    .replace(/ (?:across|per) /g, " by ");
  const [, term, group, id] =
    text.match(/^(.+?)(?: by (.+?))?(?: for (s\d{3}))?$/) || [];
  const metric = (Object.keys(graph.metrics) as Metric[]).find(
    (k) => k === term || graph.metrics[k].aliases.includes(term),
  );
  if (!metric)
    throw new Refusal(
      "No governed metric matches this request. Choose a registered metric and dimension.",
    );
  const m = graph.metrics[metric],
    start = m.entity as Entity;
  const dimension = group
    ? entities.find((k) => graph.entities[k].aliases.includes(group))
    : (m.groups[0] as Entity);
  if (!dimension || !m.groups.includes(dimension))
    throw new Refusal("Dimension is outside this metric contract");
  const simulation = m.aggregate === "SIMULATE",
    supplier = id?.toUpperCase();
  const schema = tools[1].inputSchema.properties;
  if (simulation) {
    if (!supplier || !new RegExp(schema.supplier!.pattern).test(supplier))
      throw new Refusal("Specify a Tier 3 supplier from S301 to S316");
    if (
      !Number.isInteger(trials) ||
      trials < schema.trials!.minimum ||
      trials > policy.max_trials
    )
      throw new Refusal("Simulation exceeds the trial budget");
  } else if (supplier)
    throw new Refusal("Supplier filters require a simulation");
  if (
    candidate &&
    (candidate.metric !== metric ||
      candidate.dimension !== dimension ||
      candidate.aggregate !== m.aggregate ||
      candidate.field !== m.field)
  )
    throw new Refusal("Live plan conflicts with the metric contract");
  const steps = path(start, dimension),
    base = table(start),
    target = table(dimension);
  const tables = simulation
    ? (graph.policy.simulation_tables as Table[])
    : [base, ...steps.map((s) => s.right)];
  const denied: string[] = policy.denied;
  if (
    denied.includes(base + "." + m.field) ||
    (simulation && denied.includes("skus.unit_price"))
  )
    throw new Refusal("Field access denied for this role");
  let scan = 0;
  for (const t of tables) {
    const entity = entities.find((e) => table(e) === t)!;
    const age =
      (Date.parse(quality.as_of) -
        Math.max(...data[t].map((r) => Date.parse(r.updated_at)))) /
      3600000;
    if (
      stale.includes(t) ||
      !quality.tables.find((r) => r.table === t)?.passed ||
      !(age >= 0 && age <= graph.entities[entity].freshness_hours)
    )
      throw new Refusal("Freshness or quality check failed for gold." + t);
    scan += data[t].length;
  }
  if (scan > policy.max_scan) throw new Refusal("Scan exceeds role budget");
  return {
    metric,
    dimension,
    uri: m.uri,
    formula: m.formula,
    entity: graph.entities[dimension],
    base,
    target,
    tables,
    steps,
    scan,
    supplier,
    limit,
    trials,
    field: candidate?.field ?? m.field,
    aggregate: candidate?.aggregate ?? m.aggregate,
  };
}
export type Binding = ReturnType<typeof resolve>;
