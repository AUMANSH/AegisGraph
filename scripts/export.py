import json
from pathlib import Path

from ontology.engine.resolver import Resolver


def load(path):
    return json.loads(Path(path).read_text())


def export():
    folder = Path("apps/web/data")
    folder.mkdir(exist_ok=True, parents=True)
    report = load("evals/results/eval_report.json")
    dq = load("build/quality.json")
    if not dq["passed"] or report["passed"] != report["total"] or report["as_of"] != dq["as_of"]:
        raise ValueError("snapshot failed verification")
    cloud = Path("lakehouse")
    artifacts = {
        f.name: f.read_text()
        for f in [
            cloud / "databricks/databricks.yml",
            cloud / "databricks/unity.sql",
            cloud / "fabric/lakehouse.json",
            cloud / "fabric/model/definition/tables/Risk.tmdl",
            cloud / "fabric/refresh.py",
        ]
    }
    stages = load("build/stages.json")
    for restricted in Resolver().policy["roles"]["analyst"]["denied"]:
        table, field = restricted.split(".")
        for layer in stages.values():
            for sample in layer.get(table, {}).get("rows", []):
                sample[field] = "Restricted"
                sample.pop("digest", None)
    for name, doc in {
        "artifacts": artifacts,
        "ontology": Resolver().export(),
        "tools": load("agents/runtime/tools.json"),
        "eval_report": report,
        "stages": stages,
        "gold": load("build/gold.json"),
        "quality": dq,
    }.items():
        (folder / f"{name}.json").write_text(json.dumps(doc, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    export()
