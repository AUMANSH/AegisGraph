from functools import reduce
from operator import or_

from pyspark.sql import functions as F

from lakehouse.contracts.validator import columns


def ingest(frame, table, batch_id):
    fields = columns(table)
    schema = ", ".join(f"{field} {dtype}" for field, dtype in fields.items()) + ", _corrupt string"
    parsed = (
        frame.select(
            F.col("value").alias("payload"),
            F.from_json("value", schema, {"columnNameOfCorruptRecord": "_corrupt"}).alias("record"),
        )
        .select("payload", "record.*")
        .withColumn("source_table", F.lit(table))
        .withColumn("batch_id", F.lit(batch_id))
        .withColumn("ingested_at", F.current_timestamp())
        .withColumn("digest", F.sha2("payload", 256))
    )
    invalid = reduce(or_, [F.col(c).isNull() for c in fields])
    reason = (
        F.when(F.col("_corrupt").isNotNull(), "malformed")
        .when(invalid, "required field")
        .when(F.size(F.json_object_keys("payload")) != len(fields), "schema drift")
    )
    if table == "suppliers":
        reason = reason.when(~F.col("tier").between(1, 3), "invalid tier")
    if table == "bom":
        reason = reason.when((F.col("share") <= 0) | (F.col("share") > 1), "invalid allocation")
    routed = parsed.withColumn("reason", reason)
    return routed.filter("reason is null").drop("reason", "payload", "_corrupt"), routed.filter(
        "reason is not null"
    ).select("payload", "reason", "source_table", "batch_id", "ingested_at", "digest")
