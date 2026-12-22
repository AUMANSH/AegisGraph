from pyspark.sql import Window
from pyspark.sql import functions as F

from lakehouse.contracts.validator import TABLES, columns


def conform(frame, table):
    key = TABLES[table]["key"]
    version = Window.partitionBy(key, "updated_at").orderBy(F.desc("digest"))
    unique = (
        frame.withColumn("_rn", F.row_number().over(version))
        .filter("_rn=1")
        .select(*columns(table))
    )
    return unique


def history(frame, table):
    key = TABLES[table]["key"]
    timeline = Window.partitionBy(key).orderBy("updated_at")
    changes = F.sha2(F.to_json(F.struct(*[c for c in columns(table) if c != "updated_at"])), 256)
    marked = frame.withColumn("_hash", changes).withColumn("_last", F.lag("_hash").over(timeline))
    return (
        marked.filter("_last is null or _last <> _hash")
        .drop("_last", "_hash")
        .withColumn("valid_from", F.col("updated_at"))
        .withColumn("valid_to", F.lead("updated_at").over(timeline))
        .withColumn("is_current", F.col("valid_to").isNull())
    )


def check_references(tables):
    for table, frame in tables.items():
        for col, ref in TABLES[table].get("references", {}).items():
            parent = tables[ref]
            if frame.join(parent, frame[col] == parent[TABLES[ref]["key"]], "left_anti").take(1):
                raise ValueError(f"orphan: {table}.{col}")


def merge_delta(spark, frame, name, keys, replace_snapshot=False):
    from delta.tables import DeltaTable

    if not spark.catalog.tableExists(name):
        frame.write.format("delta").saveAsTable(name)
        return
    predicate = " AND ".join(f"t.{c}=s.{c}" for c in keys)
    operation = (
        DeltaTable.forName(spark, name)
        .alias("t")
        .merge(frame.alias("s"), predicate)
        .whenMatchedUpdateAll()
        .whenNotMatchedInsertAll()
    )
    if replace_snapshot:
        operation = operation.whenNotMatchedBySourceDelete()
    operation.execute()
