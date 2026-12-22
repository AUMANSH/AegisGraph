from pathlib import Path

from pyspark.sql import SparkSession

spark = SparkSession.builder.getOrCreate()
for statement in Path(__file__).with_name("unity.sql").read_text().split(";"):
    if statement.strip():
        spark.sql(statement)
