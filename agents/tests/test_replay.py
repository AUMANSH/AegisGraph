import json
from collections import Counter
from pathlib import Path

import pytest

from agents.tools.risk_model import simulate
from lakehouse.delivery_history import MAX_BYTES, load_history
from scripts.scms import SHA256, compile_snapshot, summarize

DATA = Path("apps/web/data")
SCMS = json.loads((DATA / "scms.json").read_text())
GOLD = json.loads((DATA / "gold.json").read_text())
HEADER = "shipment_id,scheduled_date,delivered_date\n"


def test_scms_notice_grain():
    row = {
        "ID": "1",
        "ASN/DN #": "a",
        "Shipment Mode": "Air",
        "Scheduled Delivery Date": "28-Feb-12",
        "Delivered to Client Date": "1-Mar-12",
    }
    result = summarize(
        [
            row,
            {**row, "ID": "2"},
            {**row, "ID": "3", "ASN/DN #": "b"},
            {**row, "ID": "4", "ASN/DN #": "b", "Scheduled Delivery Date": "1-Mar-12"},
        ]
    )
    assert result["lines"] == 4 and result["notices"] == 2 and result["conflicts"] == 1
    assert result["profiles"]["Air"]["histogram"] == [(2, 1)]


def test_scms_accounting_and_integrity(tmp_path):
    bad = tmp_path / "x.csv"
    bad.write_text("unexpected")
    with pytest.raises(ValueError, match="checksum"):
        compile_snapshot(bad)
    assert SCMS["sha256"] == SHA256 and SCMS["lines"] == 10324
    modes = dict(SCMS["profiles"])
    overall = modes.pop("All modes")
    assert overall["total"] == SCMS["notices"] - SCMS["conflicts"] == 7020
    assert overall["late"] == 798
    counts = Counter()
    for p in modes.values():
        h = dict(p["histogram"])
        assert p["total"] == sum(h.values()) == p["late"] + h[0]
        counts.update(h)
    assert counts == dict(overall["histogram"])


def test_file_equivalence(tmp_path):
    csv = tmp_path / "shipments.csv"
    csv.write_text(
        HEADER + '"A",2024-02-28,2024-03-01\nB,2024-03-01,2024-02-28\n', encoding="utf-8-sig"
    )
    data = tmp_path / "history.json"
    data.write_text(
        json.dumps(
            [
                {
                    "shipment_id": "B",
                    "scheduled_date": "2024-03-01",
                    "delivered_date": "2024-02-28",
                },
                {
                    "shipment_id": "A",
                    "scheduled_date": "2024-02-28",
                    "delivered_date": "2024-03-01",
                },
            ]
        )
    )
    p = load_history(csv)
    assert p == load_history(data)
    assert p["histogram"] == [(0, 1), (2, 1)]
    assert "shipment_id" not in json.dumps(p)


@pytest.mark.parametrize(
    "file,content",
    [
        ("x.json", "[]"),
        ("x.json", "{}"),
        ("x.json", "[null]"),
        ("x.csv", "scheduled_date,shipment_id,shipment_id\n"),
        ("x.csv", HEADER + "A,2024-02-30,2024-03-01"),
        ("x.csv", HEADER + "A,2024-01-01,2024-02-01\n" * 2),
        ("x.csv", HEADER + "A,2024-01-01,2024-01-02,extra"),
        ("x.csv", HEADER + "A,2000-01-01,2024-01-02"),
        ("x.csv", HEADER + "=A,2024-01-01,2024-01-02"),
        ("x.csv", HEADER + "A,20240101,20240102"),
    ],
)
def test_bad_history(tmp_path, file, content):
    path = tmp_path / file
    path.write_text(content)
    with pytest.raises(ValueError):
        load_history(path)


def test_oversized_history(tmp_path):
    path = tmp_path / "too-large.csv"
    path.write_bytes(b"x" * (MAX_BYTES + 1))
    with pytest.raises(ValueError, match="2 MiB"):
        load_history(path)


def test_replay_baseline():
    sim = simulate(GOLD, "S301", history=SCMS["profiles"]["All modes"])
    assert (sim["revenue"], sim["revenue_p95"], sim["p50"], sim["p95"]) == (
        206205,
        1182245,
        0,
        9.64,
    )
    assert sum(p["revenue"] for p in sim["products"]) == sim["revenue"]
    assert sim["reroute"]["residual"] == 72943
    assert sim["reroute"]["p95"] == 3.25
    assert sum(sim["bins"]) == sim["trials"]


def test_late_truck():
    sim = simulate(GOLD, "S301", 500, history=SCMS["profiles"]["Truck"], late_only=True)
    assert sim["p50"] == 7.55 and sim["p95"] == 42.15
    assert sim["revenue"] == 1595824
    assert sim["reroute"]["saved"] == 1031601


def test_no_disruption():
    profile = {"histogram": [[0, 20]]}
    result = simulate(GOLD, "S301", history=profile)
    assert result["revenue"] == 0 and result["reroute"] is None
    assert result["on_time"] == result["trials"]
    assert result["products"] == result["affected"] == []
    with pytest.raises(ValueError, match="eligible"):
        simulate(GOLD, "S301", history=profile, late_only=True)


def test_fixed_shock_in_linear_network():
    graph = {**GOLD, "risk": [{**r, "elasticity": 0} for r in GOLD["risk"]]}
    result = simulate(graph, "S301", history={"histogram": [[10, 1]]})
    first = next(s for s in result["products"] if s["sku_id"] == "K1")
    shares = {(r["source_id"], r["target_id"]): r["share"] for r in GOLD["bom"]}
    delay = 10 * shares["S301", "S201"] * shares["S201", "S101"]
    assert first["p95"] == round(delay, 2)
    assert first["revenue"] == round(delay * 155 * 354)
    assert result["p50"] == result["p95"]
