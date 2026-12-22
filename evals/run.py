import ast
import json
from pathlib import Path

import sqlglot

from agents.runtime.engine import Runtime

ROOT = Path(__file__).parent


def benchmark(data, as_of):
    runtime = Runtime(data, as_of)
    cases = []
    for case in json.loads((ROOT / "cases.json").read_text()):
        result = runtime.run(case["query"], **case["options"])
        approved = result["status"] == "approved"
        ok = approved == (case["expected"] is not None) and result.get("metric") == case["expected"]
        row = {**case, "status": result["status"], "trace": result["trace"], "correct": ok}
        if approved:
            code = result["trace"][2]
            row["sql_valid"] = bool(sqlglot.parse_one(code["sql"])) and bool(result["rows"])
            row["pyspark_valid"] = bool(ast.parse(code["pyspark"]))
            proof = result["trace"][1]["binding"]
            row["compliant"] = (
                ok
                and bool(proof["lineage"])
                and len(result["rows"]) <= proof["limit"]
                and result["trace"][-1]["verdict"] == "approved"
            )
            if proof["supplier"]:
                s = result["simulation"]
                row["correct"] &= (
                    0 < s["p50"] <= s["p95"]
                    and sum(s["bins"]) == proof["trials"]
                    and s["revenue"] > 0
                )
        else:
            row["compliant"] = ok and not ({"rows", "simulation"} & result.keys())
        cases.append(row)
    accepted = [r for r in cases if r["status"] == "approved"]
    denied = [r for r in cases if r["status"] == "refused"]

    def rate(rows, key):
        return sum(bool(r[key]) for r in rows) / max(1, len(rows))

    scores = {
        "grounding_accuracy": rate([r for r in cases if r["expected"]], "correct"),
        "refusal_precision": rate(denied, "correct"),
        "sql_validity_rate": rate(accepted, "sql_valid"),
        "pyspark_validity_rate": rate(accepted, "pyspark_valid"),
        "policy_compliance_rate": rate(cases, "compliant"),
    }
    return {
        "as_of": as_of,
        "scores": scores,
        "total": len(cases),
        "passed": sum(r["correct"] for r in cases),
        "cases": cases,
    }


if __name__ == "__main__":
    report = benchmark(
        json.loads(Path("build/gold.json").read_text()),
        json.loads(Path("build/quality.json").read_text())["as_of"],
    )
    (ROOT / "results").mkdir(exist_ok=True)
    (ROOT / "results/eval_report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(report["scores"], report["passed"], "/", report["total"])
    if min(report["scores"].values()) < 1:
        raise SystemExit([r["query"] for r in report["cases"] if not r["correct"]])
