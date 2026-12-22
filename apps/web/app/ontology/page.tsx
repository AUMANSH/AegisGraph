"use client";
import { useRef, useState } from "react";
import { Boxes, Search, Route, ArrowRight, Clock3 } from "lucide-react";
import { PageTitle, Zoom, Code } from "@/components/shared";
import graph from "@/data/ontology.json";
import quality from "@/data/quality.json";

const points: Record<string, [number, number]> = {
  Supplier: [380, 300],
  Facility: [605, 300],
  Product: [115, 300],
  Shipment: [590, 90],
  Allocation: [155, 90],
  RiskProfile: [360, 90],
  Contract: [145, 500],
  Disruption: [380, 500],
  Throughput: [605, 500],
};
const entities: Record<string, typeof graph.entities.Supplier> = graph.entities;
const edges: Record<string, typeof graph.edges.covers> = graph.edges;
const names = Object.keys(entities);
const relations = Object.keys(edges);
export default function Explorer() {
  const [selection, set] = useState("Supplier"),
    [filter, filterBy] = useState("All entities"),
    [term, search] = useState("");
  const [zoom, scale] = useState(100),
    [offset, move] = useState([0, 0]),
    drag = useRef<number[] | null>(null);
  const relation = edges[selection],
    node = entities[selection],
    current = node || relation;
  const focus =
    filter === "All entities"
      ? names
      : names.filter(
          (n) =>
            n === filter ||
            Object.values(edges).some(
              (e) =>
                [e.source, e.target].includes(n) &&
                [e.source, e.target].includes(filter),
            ),
        );
  const matches = (key: string) =>
    key.toLowerCase().includes(term.trim().toLowerCase());
  const lineage = node ? [selection] : [relation.source, relation.target];
  function reset() {
    scale(100);
    move([0, 0]);
  }
  function select(name: string) {
    set(name);
    if (filter !== "All entities" && !focus.includes(name))
      filterBy("All entities");
  }
  function find(value: string) {
    search(value);
    const found = [...names, ...relations].find((n) =>
      n.toLowerCase().includes(value.trim().toLowerCase()),
    );
    if (value && found) select(found);
  }
  return (
    <>
      <PageTitle
        title="Ontology explorer"
        desc="Trace business concepts to physical Delta columns and governance rules."
      >
        <span className="snapshot">
          {names.length} entities · {relations.length} relations ·{" "}
          {Object.keys(graph.metrics).length} metrics
        </span>
      </PageTitle>
      <div className="explorer">
        <section className="panel flex flex-col">
          <div className="panelhead flex-wrap">
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Search ontology"
                placeholder="Search graph"
                value={term}
                onChange={(e) => find(e.target.value)}
              />
            </label>
            <select
              aria-label="Focus neighborhood"
              value={filter}
              onChange={(e) => {
                filterBy(e.target.value);
                if (names.includes(e.target.value)) set(e.target.value);
                search("");
                reset();
              }}
            >
              {["All entities", ...names].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <Zoom value={zoom} onZoom={scale} reset={reset} />
          </div>
          <svg
            className="gridpaper graph grow"
            viewBox="0 0 720 590"
            aria-label="Supply chain relationships"
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = [e.clientX, e.clientY, ...offset];
            }}
            onPointerMove={(e) => {
              if (drag.current) {
                const [x, y, a, b] = drag.current,
                  k = 720 / e.currentTarget.clientWidth;
                move([a + (e.clientX - x) * k, b + (e.clientY - y) * k]);
              }
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <defs>
              <marker
                id="arrow"
                markerWidth="7"
                markerHeight="7"
                refX="6"
                refY="3"
                orient="auto"
              >
                <path d="M0 0L6 3L0 6" fill="none" stroke="#74918b" />
              </marker>
            </defs>
            <g
              transform={`translate(${offset[0] + 360},${offset[1] + 295}) scale(${zoom / 100}) translate(-360,-295)`}
            >
              {Object.entries(edges).map(([key, e]) => {
                if (!focus.includes(e.source) || !focus.includes(e.target))
                  return null;
                const [x, y] = points[e.source],
                  [a, b] = points[e.target],
                  dx = a - x,
                  dy = b - y;
                const k = Math.min(67 / Math.abs(dx), 27 / Math.abs(dy));
                const bend =
                  key === "feeds" ? 70 : key === "hasSource" ? -70 : 0;
                const mx = (a + x) / 2 + bend,
                  my = (y + b) / 2 - bend * 0.52;
                return (
                  <g
                    key={key}
                    tabIndex={0}
                    role="button"
                    aria-label={key}
                    onKeyDown={(ev) => ev.key === "Enter" && select(key)}
                    onClick={() => select(key)}
                    opacity={
                      matches(key) || matches(e.source) || matches(e.target)
                        ? 1
                        : 0.19
                    }
                  >
                    <path
                      d={`M${x} ${y}Q${mx + bend} ${my - bend * 0.52} ${a - dx * k} ${b - dy * k}`}
                      fill="none"
                      stroke={selection === key ? "#088465" : "#90a6a3"}
                      strokeWidth={selection === key ? 3 : 1.5}
                      markerEnd="url(#arrow)"
                    />
                    <rect
                      x={mx - key.length * 3.65 - 5}
                      y={my - 10}
                      width={key.length * 7.3 + 10}
                      height="20"
                      rx="5"
                      fill={selection === key ? "#ccf5e3" : "#f8faf9"}
                    />
                    <text
                      x={mx}
                      y={my + 4}
                      fill="#435958"
                      fontFamily="monospace"
                      fontSize="12"
                      textAnchor="middle"
                    >
                      {key}
                    </text>
                  </g>
                );
              })}
              {focus.map((key) => {
                const [x, y] = points[key],
                  active = selection === key;
                return (
                  <g
                    key={key}
                    tabIndex={0}
                    role="button"
                    aria-label={key}
                    onKeyDown={(ev) => ev.key === "Enter" && select(key)}
                    onClick={() => select(key)}
                    opacity={matches(key) || lineage.includes(key) ? 1 : 0.28}
                  >
                    <rect
                      x={x - 65}
                      y={y - 25}
                      width="130"
                      height="50"
                      rx="8"
                      fill={active ? "#172523" : "white"}
                      stroke={active ? "#172523" : "#aab9ba"}
                    />
                    <circle cx={x - 50} cy={y} r="3.5" fill="#12a77d" />
                    <text
                      x={x + 7}
                      y={y + 5}
                      textAnchor="middle"
                      fontSize="14"
                      fontWeight="600"
                      fill={active ? "white" : "#182320"}
                    >
                      {key}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          <div className="topofoot">
            <Route size={15} />
            {term && ![...names, ...relations].some(matches)
              ? "No matching concept"
              : "Drag to pan · Select a node or relation to inspect"}
          </div>
        </section>
        <section className="panel inspect">
          <div className="panelhead">
            <h2>
              <Boxes />
              {selection}
            </h2>
            <span className="badge">{node ? "Class" : "Relation"}</span>
          </div>
          <div className="p-5 space-y-4">
            <div className="mono break-all">{current.uri}</div>
            <h3>OWL axiom</h3>
            <p className="mono break-words">{current.axiom}</p>
            <h3>Semantic contract</h3>
            <Code code={current.yaml} lang="yaml" />
            <h3>Delta lineage</h3>
            {relation && (
              <div className="flex gap-2 items-center mono">
                {relation.from}
                <ArrowRight size={14} />
                {relation.to}
              </div>
            )}
            {lineage.map((n) => {
              const entity = entities[n],
                table = entity.table.split(".")[1],
                schema = quality.tables.find((t) => t.table === table)!.schema;
              return (
                <div key={n}>
                  <p className="flex justify-between gap-2">
                    <b>{entity.table}</b>
                    <span className="flex gap-1 items-center">
                      <Clock3 size={13} />≤ {entity.freshness_hours} h
                    </span>
                  </p>
                  <div className="mono mt-2">
                    {Object.entries(schema).map(([k, v]) => (
                      <div className="flex justify-between" key={k}>
                        {k}
                        <span>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            {Object.entries(graph.metrics)
              .filter(([, m]) => lineage.includes(m.entity))
              .map(([k, m]) => (
                <div key={k}>
                  <b>{k}</b>
                  <p className="mono">{m.formula}</p>
                </div>
              ))}
          </div>
        </section>
      </div>
    </>
  );
}
