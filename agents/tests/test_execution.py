import json
from pathlib import Path

from agents.runtime.engine import Runtime
from lakehouse.run import lines_frame, session


def test_compiled_dataframes_match_sql():
    local = Path("build/gold.json")
    data = json.loads((local if local.exists() else Path("apps/web/data/gold.json")).read_text())
    runtime = Runtime(data, "2026-12-21")
    spark = session()
    try:
        for name, rows in data.items():
            if name != "shipments":
                df = lines_frame(spark, [json.dumps(row) for row in rows])
                from pyspark.sql import functions as F

                from lakehouse.contracts.validator import columns

                schema = ", ".join(f"{c} {t}" for c, t in columns(name).items())
                df.select(F.from_json("value", schema).alias("r")).select(
                    "r.*"
                ).createOrReplaceTempView(name)
        seen = set()
        for case in json.loads(Path("evals/cases.json").read_text()):
            if case["expected"] is None:
                continue
            result = runtime.run(case["query"], **case["options"])
            code = result["trace"][2]["pyspark"].replace('"gold.', '"')
            if code in seen:
                continue
            seen.add(code)
            scope = {"spark": spark}
            exec(code, scope)
            actual = scope["result"].collect()
            assert len(actual) == len(result["rows"])
            for row, expected in zip(actual, result["rows"]):
                assert row[0] == expected[0] and abs(row[1] - expected[1]) < 1e-6
    finally:
        spark.stop()
