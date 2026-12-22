import report from "@/data/eval_report.json";
import { PageTitle, Code } from "@/components/shared";
export default function Benchmarks() {
  return (
    <>
      <PageTitle
        title="Evaluation cases"
        desc={
          report.passed +
          " of " +
          report.total +
          " benchmark cases passed on " +
          report.as_of +
          "."
        }
      />
      <div className="panel">
        {report.cases.map((c, i) => (
          <details key={i}>
            <summary>
              <span className="mono mr-4">
                {String(i + 1).padStart(2, "0")}
              </span>
              {c.query}
              <span className="float-right badge">{c.status}</span>
            </summary>
            <Code code={JSON.stringify(c, null, 2)} lang="json" />
          </details>
        ))}
      </div>
    </>
  );
}
