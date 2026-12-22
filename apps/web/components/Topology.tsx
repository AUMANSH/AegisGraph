"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Workflow,
  X,
  Database,
  Network,
  Bot,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Zoom } from "./shared";
import quality from "@/data/quality.json";
import graph from "@/data/ontology.json";

const nodes = [
  [
    "Source data",
    "7 datasets",
    90,
    155,
    "Suppliers, facilities, products, allocations, shipments, events and contracts.",
    "/lakehouse",
  ],
  [
    "PySpark",
    "Medallion pipeline",
    326,
    155,
    "Quarantine, version history and rolling features produce " +
      quality.tables.length +
      " verified Gold tables.",
    "/lakehouse",
  ],
  [
    "Databricks",
    "Unity Catalog",
    562,
    82,
    "A policy-bound job writes Delta tables and registers supplier and facility features.",
    "/lakehouse",
  ],
  [
    "Microsoft Fabric",
    "OneLake",
    562,
    228,
    "A shared notebook publishes features to OneLake for a Direct Lake semantic model.",
    "/lakehouse",
  ],
  [
    "Ontology",
    Object.keys(graph.entities).length +
      " entities · " +
      Object.keys(graph.edges).length +
      " relations",
    798,
    155,
    "OWL classes and contracts bind business terms to columns, freshness limits and permitted joins.",
    "/ontology",
  ],
  [
    "Agent runtime",
    "4 governed agents",
    1034,
    155,
    "Plan a query, resolve terms, compile SQL and PySpark, and audit results.",
    "/workbench",
  ],
] as const;
function Mark({ index: i }: { index: number }) {
  const Icon = [Database, null, null, null, Network, Bot][i];
  if (Icon)
    return (
      <Icon
        size={27}
        strokeWidth={1.8}
        color={i === 5 ? "#04785c" : "#374450"}
      />
    );
  return (
    <svg width="31" height="30" viewBox="0 0 32 32" fill="none" aria-hidden>
      {i === 1 ? (
        <path
          d="M2 18 13 14 17 2l4 10 10-2-7 9 4 10-11-6-10 7 5-10Z"
          stroke="#e46816"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      ) : i === 2 ? (
        <path
          d="M2 10 16 3l14 7-14 7L2 10Zm0 5v2l14 7 14-7v-2M2 22v2l14 7 14-7v-2"
          stroke="#eb4935"
          strokeLinejoin="round"
          strokeWidth="2.3"
        />
      ) : (
        <>
          <path d="M6 10Q7 4 13 4L31 2 28 11 5 16Z" fill="#28bda2" />
          <path d="M5 15 28 10 25 19 4 24Z" fill="#0c967e" />
          <path d="M4 22 24 18 22 26 7 30Q0 31 2 25Z" fill="#087160" />
          <path d="M6 10 13 9 8 26Q7 30 4 30Q0 29 2 23Z" fill="#56d3b2" />
        </>
      )}
    </svg>
  );
}
export function Topology() {
  const [selected, select] = useState<number | null>(null),
    [zoom, setZoom] = useState(100),
    [large, setLarge] = useState(false);
  const item = selected === null ? null : nodes[selected];
  const connections = [
    "M177 155H239",
    "M413 155H432Q444 155 444 143V94Q444 82 456 82H475",
    "M413 155H432Q444 155 444 167V216Q444 228 456 228H475",
    "M649 82H668Q680 82 680 94V143Q680 155 692 155H711",
    "M649 228H668Q680 228 680 216V167Q680 155 692 155H711",
    "M885 155H947",
  ];
  return (
    <section className={"panel topology " + (large ? "enlarged" : "")}>
      <div className="panelhead">
        <h2>
          <Workflow />
          System topology
        </h2>
        <div className="flex items-center gap-3">
          <Zoom value={zoom} onZoom={setZoom} reset={() => setZoom(100)} />
          <button
            className="icon"
            title={large ? "Exit full screen" : "Full screen"}
            onClick={() => setLarge(!large)}
          >
            {large ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      <div className="gridpaper relative overflow-auto">
        <div
          className="topomap"
          style={{ width: zoom + "%", minWidth: (930 * zoom) / 100 }}
        >
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 1124 310"
            fill="none"
            preserveAspectRatio="none"
          >
            {connections.map((d, i) => (
              <g key={d}>
                <path d={d} stroke="#94a3a3" strokeWidth="1.55" />
                <path
                  className="pulse"
                  d={d}
                  stroke="#059472"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray="4 140"
                  strokeDashoffset={-i * 18}
                />
              </g>
            ))}
          </svg>
          {nodes.map(([name, caption, x, y], i) => (
            <button
              key={name}
              aria-pressed={selected === i}
              className="mapnode"
              style={{ left: x / 11.24 + "%", top: y / 3.1 + "%" }}
              onClick={() => select(selected === i ? null : i)}
            >
              {i > 0 && <b className="port left" />}
              {i < 5 && <b className="port right" />}
              <span className="flex items-center justify-between mb-3">
                <Mark index={i} />
                <i className="dot" />
              </span>
              <strong>{name}</strong>
              <small>{caption}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="topofoot">
        {item ? (
          <>
            <b>{item[0]}</b>
            <span className="grow">{item[4]}</span>
            <Link href={item[5]}>
              Inspect <ArrowUpRight size={14} />
            </Link>
            <button title="Clear selection" onClick={() => select(null)}>
              <X size={16} />
            </button>
          </>
        ) : (
          <>
            <span className="flex gap-2 items-center">
              <i className="dot" />
              Configured component
            </span>
            <span className="flex gap-2 items-center">
              <i className="line" />
              Data flow
            </span>
            <span className="ml-auto hidden sm:block">
              Select a component to inspect
            </span>
          </>
        )}
      </div>
    </section>
  );
}
