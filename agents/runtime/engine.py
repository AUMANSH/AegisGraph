import ast
import json
import sqlite3
from datetime import date
from pathlib import Path

import sqlglot
from sqlglot import exp

from agents.tools.risk_model import simulate
from ontology.engine.resolver import Refusal, Resolver

TOOLS = json.loads(Path(__file__).with_name("tools.json").read_text())


class Planner:
    def plan(self, query):
        if (
            not isinstance(query, str)
            or not 0 < len(query) <= TOOLS[0]["inputSchema"]["properties"]["query"]["maxLength"]
        ):
            raise Refusal("query length")
        steps = ["resolve_metric", "compile_query"]
        if any(
            word in query.lower()
            for word in ("simulate", "revenue", "dual", "distribution", "impact")
        ):
            steps.append("propagate_risk")
        steps.append("audit")
        return [
            {"tool": step, "requires": steps[i - 1 : i] if i else []}
            for i, step in enumerate(steps)
        ]


class OntologyGrounder:
    def __init__(self, data, as_of):
        self.resolver = Resolver()
        self.counts = {k: len(v) for k, v in data.items()}
        self.ages = {
            k: 24
            * (date.fromisoformat(as_of) - date.fromisoformat(max(r["updated_at"] for r in v))).days
            for k, v in data.items()
            if v
        }

    def bind(self, query, role, stale, limit, trials):
        ages = {**self.ages, **{k: 48 for k in stale}}
        return self.resolver.resolve(query, role, ages, limit, trials, self.counts)


class QuerySynthesizer:
    def compile(self, r, b):
        m = r.metrics[b["metric"]]
        group = r.entities[b["group"]]
        base = r.table(m["entity"])
        table = r.table(b["group"])
        label = f"{table}.{group['label']}"
        key = f"{table}.{group['key']}"
        agg = m["aggregate"]
        field = f"{base}.{m['field']}"
        if b["supplier"]:
            # The extraction query returns the shock profile. The simulator consumes the bound graph.
            agg = "AVG"
            metric = "baseline_risk"
        else:
            metric = b["metric"]
        keys = list(dict.fromkeys([key, label]))
        sql = f"SELECT {label} AS segment, {agg}({field}) AS {metric}\nFROM gold.{base} AS {base}"
        py = f'from pyspark.sql import functions as F\n\nresult = (spark.table("gold.{base}").alias("{base}")'
        for edge in b["path"]:
            left, right = edge["left"], edge["right"]
            a, c = left + "." + edge["from"], right + "." + edge["to"]
            sql += f"\nJOIN gold.{right} AS {right} ON {a} = {c}"
            py += f'\n    .join(spark.table("gold.{right}").alias("{right}"), F.col("{a}") == F.col("{c}"))'
        if b["supplier"]:
            sql += f"\nWHERE {key} = '{b['supplier']}'"
            py += f'\n    .filter(F.col("{key}") == "{b["supplier"]}")'
        sql += (
            f"\nGROUP BY {', '.join(keys)}\nORDER BY {metric} DESC, segment ASC\nLIMIT {b['limit']}"
        )
        py += f'\n    .groupBy({", ".join(json.dumps(k) for k in keys)})\n    .agg(F.{agg.lower()}("{field}").alias("{metric}"))\n    .select(F.col("{group["label"]}").alias("segment"), "{metric}")\n    .orderBy(F.desc("{metric}"), "segment")\n    .limit({b["limit"]}))'
        self.validate(sql, py, b)
        return sql, py

    def validate(self, sql, py, b):
        parsed = sqlglot.parse(sql)
        if len(parsed) != 1 or not isinstance(parsed[0], exp.Select):
            raise Refusal("invalid query")
        tables = {t.name for t in parsed[0].find_all(exp.Table)}
        if not tables.issubset(b["tables"]) or any(
            t.db != "gold" for t in parsed[0].find_all(exp.Table)
        ):
            raise Refusal("unbound source")
        tree = ast.parse(py)
        compile(tree, "<query>", "exec")
        for n in ast.walk(tree):
            if isinstance(n, ast.Call) and (
                not isinstance(n.func, ast.Attribute)
                or n.func.attr
                not in {
                    "table",
                    "alias",
                    "join",
                    "col",
                    "groupBy",
                    "filter",
                    "agg",
                    "count",
                    "sum",
                    "avg",
                    "select",
                    "orderBy",
                    "desc",
                    "limit",
                }
            ):
                raise Refusal("invalid call")


class PolicyAuditor:
    def audit(self, b, proof, dag, rows):
        if (
            b != proof
            or len(rows) > b["limit"]
            or ["gold." + t for t in b["tables"]] != [x["source"] for x in b["lineage"]]
        ):
            raise Refusal("lineage or row bound")
        if bool(b["supplier"]) != any(t["tool"] == "propagate_risk" for t in dag):
            raise Refusal("plan mismatch")


class Runtime:
    def __init__(self, data, as_of):
        self.data = data
        self.grounder = OntologyGrounder(data, as_of)
        self.db = sqlite3.connect(":memory:")
        self.db.execute("ATTACH ':memory:' AS gold")
        for k, v in data.items():
            if k not in self.grounder.resolver.names or not v:
                continue
            fields = list(v[0])
            if not all(c.isidentifier() for c in fields):
                raise ValueError("invalid schema")
            self.db.execute(f"CREATE TABLE gold.{k} ({', '.join(fields)})")
            self.db.executemany(
                f"INSERT INTO gold.{k} VALUES ({','.join('?' for _ in fields)})",
                [[row[c] for c in fields] for row in v],
            )
        self.db.execute("PRAGMA query_only=ON")

    def run(self, query, role="analyst", stale=(), limit=20, trials=2000):
        trace = []
        try:
            dag = Planner().plan(query)
            trace.append({"agent": "Planner", "dag": dag})
            args = (query, role, stale, limit, trials)
            b = self.grounder.bind(*args)
            trace.append({"agent": "OntologyGrounder", "binding": b})
            sql, py = QuerySynthesizer().compile(self.grounder.resolver, b)
            rows = self.db.execute(sql).fetchall()
            trace.append({"agent": "QuerySynthesizer", "sql": sql, "pyspark": py})
            sim = None
            if b["supplier"]:
                sim = simulate(self.data, b["supplier"], b["trials"])
                trace.append({"agent": "RiskModel", "revenue": sim["revenue"], "p95": sim["p95"]})
            PolicyAuditor().audit(b, self.grounder.bind(*args), dag, rows)
            trace.append({"agent": "PolicyAuditor", "verdict": "approved"})
            return {
                "status": "approved",
                "metric": b["metric"],
                "trace": trace,
                "rows": rows,
                "simulation": sim,
            }
        except Refusal as error:
            return {
                "status": "refused",
                "reason": str(error),
                "trace": [{"agent": "PolicyAuditor", "verdict": "refused", "reason": str(error)}],
            }
