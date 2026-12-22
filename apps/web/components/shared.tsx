"use client";
import { useState, type ReactNode } from "react";
import { Check, Copy, Minus, Plus, Scan } from "lucide-react";
import Prism from "prismjs";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-python";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-json";

export function PageTitle({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children?: ReactNode;
}) {
  return (
    <div className="title">
      <div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {children}
    </div>
  );
}
export function Zoom({
  value,
  onZoom,
  reset,
}: {
  value: number;
  onZoom: (value: number) => void;
  reset: () => void;
}) {
  return (
    <div className="zoom">
      <button
        aria-label="Zoom out"
        disabled={value <= 60}
        onClick={() => onZoom(value - 10)}
      >
        <Minus />
      </button>
      <span>{value}%</span>
      <button
        aria-label="Zoom in"
        disabled={value >= 160}
        onClick={() => onZoom(value + 10)}
      >
        <Plus />
      </button>
      <button title="Reset view" onClick={reset}>
        <Scan />
      </button>
    </div>
  );
}
export function Code({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <button
        className="icon"
        title="Copy code"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </button>
      <pre>
        <code
          dangerouslySetInnerHTML={{
            __html: Prism.highlight(
              code,
              Prism.languages[lang] || Prism.languages.plain,
              lang,
            ),
          }}
        />
      </pre>
    </div>
  );
}
export function Tabs({
  items,
  current,
  change,
}: {
  items: string[];
  current: string;
  change: (s: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((t) => (
        <button key={t} aria-pressed={t === current} onClick={() => change(t)}>
          {t}
        </button>
      ))}
    </div>
  );
}
