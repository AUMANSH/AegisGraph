import json
from pathlib import Path

import pytest

from agents.runtime.engine import QuerySynthesizer, Runtime
from agents.tools.risk_model import simulate
from ontology.engine.resolver import Refusal


@pytest.fixture(scope="module")
def data():
    local = Path("build/gold.json")
    return json.loads((local if local.exists() else Path("apps/web/data/gold.json")).read_text())


def test_reroute(data):
    result = simulate(data, "S301")
    assert result == simulate(data, "S301")
    assert set(result["affected"]) == {"S301", "S201", "S208", "S101", "S102", "S105"}
    route = result["reroute"]
    assert 0 < route["saved"] < result["revenue"]
    assert route["fraction"] <= next(
        r["spare_capacity"] for r in data["contracts"] if r["supplier_id"] == route["alternate"]
    )


def test_single_source(data):
    assert simulate(data, "S304")["reroute"] is None


def test_cycle(data):
    with pytest.raises(ValueError):
        simulate({**data, "bom": [{"source_id": "S101", "target_id": "S301", "share": 1}]}, "S301")


def test_no_leak(data):
    runtime = Runtime(data, "2026-12-21")
    for q in ("penalty", "volume; DROP TABLE suppliers"):
        result = runtime.run(q)
        assert result["status"] == "refused"
        assert "sql" not in json.dumps(result)


@pytest.mark.parametrize(
    "sql,py",
    [
        ("DELETE FROM gold.risk", ""),
        ("SELECT * FROM raw.risk", ""),
        ("SELECT * FROM gold.risk", "print('invalid')"),
    ],
)
def test_ast(sql, py):
    with pytest.raises(Refusal):
        QuerySynthesizer().validate(sql, py, {"tables": ["risk"]})


def test_multihop_results(data):
    result = Runtime(data, "2026-12-21").run("Disruption count by facility")
    assert sum(r[1] for r in result["rows"]) == len(data["events"])
    assert result["trace"][2]["sql"].count("JOIN") == 2
