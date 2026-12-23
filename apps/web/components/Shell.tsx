"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  Workflow,
  Database,
  SquareTerminal,
  Settings2,
  X,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { createContext, useState, useRef } from "react";
import quality from "@/data/quality.json";

const links = [
  ["/", "Overview", Workflow],
  ["/ontology", "Ontology", Boxes],
  ["/workbench", "Workbench", SquareTerminal],
  ["/lakehouse", "Lakehouse", Database],
] as const;
export const KeyContext = createContext("");
export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname(),
    dialog = useRef<HTMLDialogElement>(null);
  const [secret, setSecret] = useState(""),
    [draft, setDraft] = useState("");
  return (
    <KeyContext.Provider value={secret}>
      <header>
        <div className="wrap bar">
          <Link className="brand" href="/">
            <svg
              width="32"
              height="34"
              viewBox="0 0 32 34"
              fill="none"
              aria-hidden
            >
              <path d="M16 1 30 9v16L16 33 2 25V9Z" fill="#17201f" />
              <path
                d="M16 2v15m14 8-14-8-14 8m0-16 14 16L30 9"
                stroke="white"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            AegisGraph
          </Link>
          <nav>
            {links.map(([href, name, Icon]) => (
              <Link
                key={href}
                href={href}
                aria-current={
                  pathname === href
                    ? "page"
                    : pathname.startsWith(href + "/")
                      ? "location"
                      : undefined
                }
              >
                <Icon size={16} />
                {name}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
              <i className="dot" />
              {secret
                ? "Live planner"
                : quality.passed
                  ? "Snapshot verified"
                  : "Quality alert"}
            </span>
            <button
              className="btn icon"
              title="Runtime settings"
              onClick={() => {
                setDraft(secret);
                dialog.current?.showModal();
              }}
            >
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">{children}</main>
      <dialog ref={dialog} className="drawer" onClose={() => setDraft("")}>
        <div className="panelhead">
          <h2>
            <Settings2 />
            Runtime settings
          </h2>
          <button
            title="Close"
            className="icon"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <form
          className="p-6 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            setSecret(draft.trim());
            dialog.current?.close();
          }}
        >
          <h3 className="flex gap-2 items-center">
            <KeyRound size={17} />
            Optional live planner
          </h3>
          <p>
            Leave the key blank for deterministic execution. Live mode sends
            your query and metric definitions directly to the model provider.
            Each proposed field and aggregation must match the server’s plan.
          </p>
          <label className="block font-medium">
            API key
            <input
              type="password"
              className="mt-2 w-full"
              autoComplete="off"
              value={draft}
              placeholder="Session only"
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <p className="flex gap-2">
            <ShieldCheck size={19} className="shrink-0" />
            The key stays in browser memory until you clear it or reload this
            page.
          </p>
          <div className="flex gap-2">
            <button type="submit" className="btn primary">
              Save settings
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSecret("");
                setDraft("");
                dialog.current?.close();
              }}
            >
              Clear key
            </button>
          </div>
        </form>
      </dialog>
    </KeyContext.Provider>
  );
}
