import sys
from pathlib import Path

from pyspark.sql import SparkSession

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from lakehouse.run import pipeline

pipeline(
    SparkSession.builder.getOrCreate(),
    sys.argv[1],
    "/Volumes/aegis/bronze/incoming",
    lambda layer, name: f"aegis.{layer}.{name}",
)
