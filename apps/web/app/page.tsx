import Link from "next/link";
import {
  ArrowRight,
  ChartNoAxesColumn,
  ShieldCheck,
  CheckCircle2,
  CalendarDays,
  ArrowUpRight,
} from "lucide-react";
import { Topology } from "@/components/Topology";
import { PageTitle } from "@/components/shared";
import report from "@/data/eval_report.json";
import quality from "@/data/quality.json";

export default function Overview() {
  const labels = [
    "Grounding accuracy",
    "Refusal precision",
    "SQL validity",
    "PySpark validity",
    "Policy compliance",
  ];
  const checks = [
    "Schema consistency",
    "Null thresholds",
    "Data freshness",
    "Referential integrity",
    "Key uniqueness",
  ];
  return (
    <>
      <PageTitle
        title="System overview"
        desc="Supply chain risk intelligence and pipeline telemetry."
      >
        <div className="flex items-center gap-5">
          <span className="snapshot">
            <CalendarDays size={15} />
            {quality.as_of} UTC
          </span>
          <Link className="btn primary" href="/workbench">
            Open workbench <ArrowRight size={16} />
          </Link>
        </div>
      </PageTitle>
      <Topology />
      <div className="pair">
        <section className="panel">
          <div className="panelhead">
            <h2>
              <ChartNoAxesColumn />
              Agent benchmarks
            </h2>
            <span className="badge">
              {report.passed}/{report.total} passed
            </span>
          </div>
          <div className="measurements">
            {Object.values(report.scores).map((score, i) => (
              <div className="measure" key={i}>
                <span>{labels[i]}</span>
                <div className="meter">
                  <div style={{ width: score * 100 + "%" }} />
                </div>
                <b>{(score * 100).toFixed(1)}%</b>
              </div>
            ))}
          </div>
          <div className="panelbottom">
            Evaluation suite
            <Link href="/benchmarks">
              View cases <ArrowUpRight />
            </Link>
          </div>
        </section>
        <section className="panel">
          <div className="panelhead">
            <h2>
              <ShieldCheck />
              Data quality
            </h2>
            <span className="badge">{quality.tables.length} Gold tables</span>
          </div>
          <div className="measurements">
            {Object.keys(quality.tables[0].checks).map((name, i) => {
              const passed = quality.tables.filter(
                (r) => r.checks[name as keyof typeof r.checks],
              ).length;
              return (
                <div className="checkrow" key={name}>
                  <span>{checks[i]}</span>
                  <small>
                    {passed} / {quality.tables.length}
                  </small>
                  <span className="success">
                    <CheckCircle2 size={15} />
                    {passed === quality.tables.length ? "Passed" : "Review"}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="panelbottom">
            {quality.quarantined} records quarantined
            <Link href="/lakehouse">
              Inspect tables <ArrowUpRight />
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
