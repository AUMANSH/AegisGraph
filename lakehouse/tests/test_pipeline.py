from datetime import date

import pytest

from lakehouse.contracts.validator import validate
from lakehouse.datagen.generate import AS_OF, generate, write
from lakehouse.run import pipeline, session
from lakehouse.src.pipelines.gold_features import features, rolling
from lakehouse.src.pipelines.silver_conform import check_references, history


@pytest.fixture(scope="module")
def lake(tmp_path_factory):
    raw = tmp_path_factory.mktemp("raw")
    write(raw)
    spark = session()
    try:
        yield pipeline(spark, AS_OF, raw)
    finally:
        spark.stop()


def test_seed():
    assert generate() == generate()
    assert generate() != generate(seed=1)


def test_routes_and_dedup(lake):
    gold, stages, report = lake
    assert report["quarantined"] == 2
    assert stages["bronze"]["shipments"]["count"] == 2881
    assert gold["shipments"].count() == 2880
    assert report["passed"]


def test_history(lake):
    gold, stages, _ = lake
    versions = stages["silver"]["suppliers"]["rows"]
    assert versions[0]["valid_to"] == versions[1]["valid_from"] == date.fromisoformat(AS_OF)
    assert versions[0]["is_current"] is False
    assert versions[1]["is_current"]
    assert gold["suppliers"].count() == 32


def test_unchanged(lake):
    df = lake[0]["suppliers"].limit(1)
    assert (
        history(
            df.union(df.selectExpr(*df.columns[:-1], "date '2026-11-01' updated_at")), "suppliers"
        ).count()
        == 1
    )


def test_features(lake):
    risk = lake[0]["risk"]
    stats = risk.selectExpr("avg(breach_rate)", "avg(risk_score)").first()
    assert stats[0] == pytest.approx(stats[1], abs=1e-6)
    assert not risk.filter("risk_score<=0 or risk_score>=1 or entropy<0 or entropy>1").take(1)
    assert risk.where("supplier_id='S104'").first().entropy == 0
    assert risk.where("supplier_id='S101'").first().entropy > 0
    assert risk.where("supplier_id='S101'").first().elasticity > 0


def test_window(lake):
    import statistics

    df = lake[0]["shipments"].filter("supplier_id='S101'")
    sample = df.orderBy(df.arrival.desc()).take(30)
    observed = rolling(df).orderBy(df.arrival.desc()).first()
    assert observed.lead_variance == pytest.approx(
        statistics.pvariance(r.lead_days for r in sample)
    )


def test_quality_fail_closed(lake):
    from pyspark.sql import functions as F

    tables = dict(lake[0])
    tables["risk"] = tables["risk"].drop("lead_variance")
    tables["suppliers"] = tables["suppliers"].withColumn("country", F.lit(None).cast("string"))
    tables["skus"] = tables["skus"].withColumn("supplier_id", F.lit("unknown"))
    checks = {r["table"]: r["checks"] for r in validate(tables, "2026-12-25")["tables"]}
    assert not checks["risk"]["schema"]
    assert not checks["suppliers"]["nulls"]
    assert not checks["skus"]["references"]
    assert not checks["events"]["freshness"]
    with pytest.raises(ValueError, match="orphan"):
        check_references(tables)


def test_shares(lake):
    with pytest.raises(ValueError, match="unbalanced"):
        features({**lake[0], "bom": lake[0]["bom"].filter("source_id!='S301'")}, AS_OF)
