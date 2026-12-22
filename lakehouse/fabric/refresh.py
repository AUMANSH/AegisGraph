# Fabric notebook source
# METADATA ********************
# META {
# META   "kernel_info": {"name": "synapse_pyspark"}
# META }

# PARAMETERS CELL ********************
as_of = "2026-12-21"
source = "Files/incoming"

# CELL ********************
from pyspark.sql import SparkSession

from lakehouse.run import pipeline

spark = SparkSession.builder.getOrCreate()
for layer in ("bronze", "silver", "gold"):
    spark.sql(f"CREATE SCHEMA IF NOT EXISTS {layer}")
_, _, quality = pipeline(spark, as_of, source, lambda layer, name: f"{layer}.{name}")
print(quality)
