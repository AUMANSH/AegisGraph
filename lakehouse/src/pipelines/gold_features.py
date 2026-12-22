from pyspark.sql import Window
from pyspark.sql import functions as F


def rolling(shipments):
    window = Window.partitionBy("supplier_id").orderBy(F.unix_date("arrival")).rangeBetween(-29, 0)
    return shipments.withColumn("lead_variance", F.var_pop("lead_days").over(window))


def features(current, as_of):
    s = current["shipments"].filter(F.col("arrival") <= F.lit(as_of).cast("date"))
    c = current["contracts"].select("supplier_id", "target_days")
    samples = (
        rolling(s)
        .join(c, "supplier_id")
        .withColumn("late", (F.col("lead_days") > F.col("target_days")).cast("double"))
    )
    activity = samples.groupBy("supplier_id").agg(
        F.max_by("lead_variance", "arrival").alias("lead_variance"),
        F.avg("late").alias("breach_rate"),
        F.count("*").alias("shipments"),
    )
    events = current["events"].filter(F.col("event_date") <= F.lit(as_of).cast("date")).alias("e")
    daily = (
        samples.alias("s")
        .join(
            events,
            (F.col("s.supplier_id") == F.col("e.supplier_id"))
            & F.datediff("arrival", "event_date").between(0, 4),
            "left",
        )
        .groupBy("s.supplier_id", "shipment_id", "lead_days", "target_days")
        .agg(F.coalesce(F.max("severity"), F.lit(0.0)).alias("shock"))
    )
    delays = daily.groupBy("supplier_id").agg(
        F.coalesce(
            F.regr_slope(F.col("lead_days") / F.col("target_days"), "shock"), F.lit(0.0)
        ).alias("elasticity")
    )
    alloc = current["bom"]
    if (
        alloc.groupBy("target_id")
        .agg(F.sum("share").alias("total"))
        .filter("abs(total - 1) > 0.000001")
        .take(1)
    ):
        raise ValueError("unbalanced sourcing shares")
    entropy = alloc.groupBy(F.col("target_id").alias("supplier_id")).agg(
        F.sum(-F.col("share") * F.log2("share")).alias("entropy")
    )
    # Smooth breach frequency with a Beta(2, 8) prior before adjusting for exposure.
    combined = (
        activity.join(delays, "supplier_id")
        .join(entropy, "supplier_id", "left")
        .fillna({"entropy": 0.0})
    )
    p = (F.col("breach_rate") * F.col("shipments") + 2) / (F.col("shipments") + 10)
    logit = (
        F.log(p / (1 - p))
        + 0.04 * F.sqrt("lead_variance")
        + 0.15 * F.col("elasticity")
        - 0.12 * F.col("entropy")
    )
    # Preserve ranking while matching the portfolio's observed breach prevalence.
    # Scale probabilities toward zero or one to stay inside the probability simplex.
    combined = combined.withColumn("raw", 1 / (1 + F.exp(-logit)))
    population = combined.agg(F.avg("raw").alias("mean_raw"), F.avg("breach_rate").alias("rate"))
    raw, mean, rate = F.col("raw"), F.col("mean_raw"), F.col("rate")
    calibrated = F.when(mean >= rate, raw * rate / mean).otherwise(
        1 - (1 - raw) * (1 - rate) / (1 - mean)
    )
    combined = combined.crossJoin(F.broadcast(population)).withColumn("risk_score", calibrated)
    risk = combined.select(
        "supplier_id",
        *[
            F.round(c, 6).alias(c)
            for c in ("lead_variance", "entropy", "elasticity", "risk_score", "breach_rate")
        ],
        "shipments",
    )
    throughput = s.groupBy("facility_id").agg(
        F.sum("units").alias("volume"),
        F.round(F.avg("lead_days"), 4).alias("mean_lead"),
        F.count("*").alias("shipments"),
    )
    return {
        k: v.withColumn("updated_at", F.lit(as_of).cast("date"))
        for k, v in {"risk": risk, "throughput": throughput}.items()
    }
