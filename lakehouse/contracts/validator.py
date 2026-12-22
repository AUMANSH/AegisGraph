import json
from datetime import date
from pathlib import Path

import yaml

RULES = yaml.safe_load(Path(__file__).with_name("tables.yaml").read_text())
TABLES = RULES["tables"]
BASE = tuple(TABLES)[:7]


def columns(table):
    return {**TABLES[table]["columns"], "updated_at": "date"}


def validate(tables, as_of, report=None):
    logs = []
    for name, spec in TABLES.items():
        frame = tables[name]
        actual = dict(frame.dtypes)
        expected = columns(name)
        exact = actual == expected
        checks = {
            "schema": exact,
            "nulls": False,
            "freshness": False,
            "references": False,
            "unique": False,
        }
        if exact:
            from pyspark.sql import functions as F

            fields = list(expected)
            key = spec["key"]
            stats = frame.agg(
                F.count("*").alias("_n"),
                F.countDistinct(key).alias("_unique"),
                F.max("updated_at").alias("_max"),
                *[F.count(c).alias(c) for c in fields],
            ).first()
            n = stats["_n"]
            checks["unique"] = bool(n and stats["_unique"] == n)
            checks["nulls"] = bool(
                n and all(1 - stats[c] / n <= RULES["null_fraction"] for c in fields)
            )
            checks["freshness"] = bool(
                stats["_max"]
                and 0 <= (date.fromisoformat(as_of) - stats["_max"]).days <= RULES["freshness_days"]
            )
            checks["references"] = all(
                TABLES[ref]["key"] in tables[ref].columns
                and not frame.join(
                    tables[ref], frame[col] == tables[ref][TABLES[ref]["key"]], "left_anti"
                ).take(1)
                for col, ref in spec.get("references", {}).items()
            )
        logs.append(
            {"table": name, "passed": all(checks.values()), "checks": checks, "schema": actual}
        )
    telemetry = {"as_of": as_of, "passed": all(t["passed"] for t in logs), "tables": logs}
    if report:
        Path(report).write_text(json.dumps(telemetry, indent=2))
    return telemetry
