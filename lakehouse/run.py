import json
from functools import reduce
from pathlib import Path

from pyspark.sql import DataFrame, SparkSession

from lakehouse.contracts.validator import BASE, TABLES, columns, validate
from lakehouse.datagen.generate import AS_OF, write
from lakehouse.src.pipelines.bronze_ingest import ingest
from lakehouse.src.pipelines.gold_features import features
from lakehouse.src.pipelines.silver_conform import check_references, conform, history, merge_delta


def session():
    return (
        SparkSession.builder.master("local[2]")
        .appName("AegisGraph")
        .config("spark.ui.enabled", "false")
        .config("spark.ui.showConsoleProgress", "false")
        .config("spark.sql.shuffle.partitions", 2)
        .config("spark.sql.session.timeZone", "UTC")
        .config("spark.sql.adaptive.enabled", "false")
        .getOrCreate()
    )


def lines_frame(spark, lines):
    # Local fixtures use JVM datasets to avoid native Hadoop file permissions on Windows.
    jvm = spark._jvm
    ds = spark._jsparkSession.createDataset(lines, jvm.org.apache.spark.sql.Encoders.STRING())
    return DataFrame(ds.toDF(), spark)


def pipeline(spark, as_of, root="build/raw", prefix=None):
    """Cloud runs merge all source versions before rebuilding intervals for late arrivals."""
    dead = []
    current = {}
    stages = {"bronze": {}, "silver": {}}

    def capture(layer, name, df):
        stages[layer][name] = {
            "count": df.count(),
            "columns": dict(df.dtypes),
            "rows": [r.asDict() for r in df.orderBy(TABLES[name]["key"], "updated_at").take(5)],
        }

    for name in BASE:
        if prefix:
            source = spark.read.text(f"{root}/{name}.jsonl")
        else:
            source = lines_frame(spark, (Path(root) / f"{name}.jsonl").read_text().splitlines())
        good, bad = ingest(source, name, as_of)
        dead.append(bad)
        if prefix:
            table = prefix("bronze", name)
            merge_delta(spark, good.dropDuplicates(["digest"]), table, ["digest"])
            good = spark.table(table)
        else:
            good = good.cache()
            capture("bronze", name, good)
        versions = conform(good, name)
        hist = history(versions, name).cache()
        if prefix:
            merge_delta(
                spark, hist, prefix("silver", name), [TABLES[name]["key"], "valid_from"], True
            )
        else:
            capture("silver", name, hist)
        current[name] = hist.where("is_current").select(*columns(name)).cache()
    quarantine = reduce(DataFrame.unionByName, dead)
    if prefix:
        merge_delta(
            spark,
            quarantine.dropDuplicates(["digest", "source_table"]),
            prefix("bronze", "quarantine"),
            ["digest", "source_table"],
        )
    check_references(current)
    gold = {**current, **{k: v.cache() for k, v in features(current, as_of).items()}}
    report = validate(gold, as_of)
    report["quarantined"] = quarantine.count()
    if not report["passed"]:
        raise ValueError(json.dumps(report))
    if prefix:
        for name, frame in gold.items():
            merge_delta(spark, frame, prefix("gold", name), [TABLES[name]["key"]], True)
        spark.createDataFrame([(as_of, json.dumps(report))], ["snapshot", "telemetry"]).write.mode(
            "append"
        ).format("delta").saveAsTable(prefix("gold", "quality_log"))
    return gold, stages, report


def main():
    write()
    spark = session()
    try:
        gold, stages, report = pipeline(spark, AS_OF)
        tables = {
            k: [row.asDict() for row in frame.orderBy(TABLES[k]["key"]).collect()]
            for k, frame in gold.items()
        }
        for name, value in {"gold": tables, "quality": report, "stages": stages}.items():
            Path(f"build/{name}.json").write_text(
                json.dumps(value, default=str, separators=(",", ":"))
            )
        print(
            "Verified", {k: len(v) for k, v in tables.items()}, "quarantine", report["quarantined"]
        )
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
