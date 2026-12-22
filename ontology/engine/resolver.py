import re
from collections import deque
from pathlib import Path

import yaml
from rdflib import OWL, RDF, RDFS, Graph, Namespace

from lakehouse.contracts.validator import columns

ROOT = Path(__file__).resolve().parents[1]
AG = Namespace("https://aegisgraph.org/supply#")


class Refusal(ValueError):
    """A request outside the published semantic boundary."""


class Resolver:
    def __init__(self):
        self.graph = Graph().parse(ROOT / "schema/supply_chain.ttl", format="turtle")

        def load(name):
            return yaml.safe_load((ROOT / f"contracts/{name}.yaml").read_text())

        self.entities = load("entities")
        self.edges = load("relationships")
        self.metrics = load("metrics")
        self.policy = load("policies")
        self.names = {v["table"].split(".")[1]: k for k, v in self.entities.items()}
        for name, spec in self.entities.items():
            schema = columns(self.table(name))
            if (AG[name], RDF.type, OWL.Class) not in self.graph or not {
                spec["key"],
                spec["label"],
            } <= schema.keys():
                raise ValueError(f"unbound class {name}")
        for name, r in self.edges.items():
            for prop, value in [
                (RDFS.domain, r["source"]),
                (RDFS.range, r["target"]),
                (OWL.inverseOf, r["inverse"]),
            ]:
                if (AG[name], prop, AG[value]) not in self.graph:
                    raise ValueError(f"axiom mismatch {name}")
            for side, key in [("source", "from"), ("target", "to")]:
                if r[key] not in columns(self.table(r[side])):
                    raise ValueError(f"unknown join field {name}")
        for name, spec in self.metrics.items():
            if (AG[name], RDFS.domain, AG[spec["entity"]]) not in self.graph or spec[
                "field"
            ] not in columns(self.table(spec["entity"])):
                raise ValueError(f"unbound metric {name}")

    def table(self, entity):
        return self.entities[entity]["table"].split(".")[1]

    def export(self):
        text = (ROOT / "schema/supply_chain.ttl").read_text()

        def nodes(items):
            return {
                k: {
                    **v,
                    "uri": str(AG[k]),
                    "axiom": next(s for s in text.splitlines() if s.startswith("ag:" + k + " ")),
                    "yaml": yaml.safe_dump({k: v}, sort_keys=False),
                }
                for k, v in items.items()
            }

        return {
            "entities": nodes(self.entities),
            "edges": nodes(self.edges),
            "metrics": nodes(self.metrics),
            "policy": self.policy,
        }

    def path(self, start, goal):
        queue = deque([(start, [])])
        seen = {start}
        while queue:
            node, path = queue.popleft()
            if node == goal:
                return path
            for name, r in self.edges.items():
                for a, b, x, y in [
                    (r["source"], r["target"], r["from"], r["to"]),
                    (r["target"], r["source"], r["to"], r["from"]),
                ]:
                    if a == node and b not in seen:
                        seen.add(b)
                        queue.append(
                            (
                                b,
                                path
                                + [
                                    {
                                        "edge": name,
                                        "left": self.table(a),
                                        "right": self.table(b),
                                        "from": x,
                                        "to": y,
                                    }
                                ],
                            )
                        )
        raise Refusal("no join path")

    def resolve(self, query, role="analyst", ages=None, limit=20, trials=2000, counts=None):
        policy = self.policy["roles"].get(role)
        if not policy or type(limit) is not int or not 1 <= limit <= policy["max_rows"]:
            raise Refusal("row or role policy")
        text = " ".join(query.lower().strip(" ?").split())
        text = re.sub(
            r"^(?:show |rank |what is |simulate |calculate |list |compare |estimate |model |run |the )+",
            "",
            text,
        )
        text = re.sub(r" (?:across|per) ", " by ", text)
        match = re.fullmatch(r"(.+?)(?: by (.+?))?(?: for (s\d{3}))?", text)
        if not match:
            raise Refusal("unknown metric")
        term, dimension, sid = match.groups()
        metric = next((k for k, v in self.metrics.items() if term in [k, *v["aliases"]]), None)
        if not metric:
            raise Refusal("unknown metric")
        m = self.metrics[metric]
        group = (
            next((k for k, v in self.entities.items() if dimension in v["aliases"]), None)
            if dimension
            else m["groups"][0]
        )
        if group not in m["groups"]:
            raise Refusal("unknown dimension")
        simulate = m["aggregate"] == "SIMULATE"
        if simulate:
            if not sid or not 301 <= int(sid[1:]) <= 316:
                raise Refusal("specify a Tier 3 supplier")
            if type(trials) is not int or not 100 <= trials <= policy["max_trials"]:
                raise Refusal("simulation budget")
        elif sid:
            raise Refusal("unsupported filter")
        path = self.path(m["entity"], group)
        base = self.table(m["entity"])
        tables = (
            self.policy["simulation_tables"] if simulate else [base] + [e["right"] for e in path]
        )
        fields = [base + "." + m["field"]] + (["skus.unit_price"] if simulate else [])
        if any(field in policy["denied"] for field in fields):
            raise Refusal("restricted field")
        if ages is None or any(
            not 0 <= ages.get(t, -1) <= self.entities[self.names[t]]["freshness_hours"]
            for t in tables
        ):
            raise Refusal("stale or missing snapshot")
        if (
            counts is None
            or any(t not in counts for t in tables)
            or sum(counts[t] for t in tables) > policy["max_scan"]
        ):
            raise Refusal("scan budget")
        return {
            "metric": metric,
            "uri": str(AG[metric]),
            "group": group,
            "group_uri": str(AG[group]),
            "path": path,
            "tables": tables,
            "lineage": [{"source": "gold." + t, "target": str(AG[self.names[t]])} for t in tables],
            "limit": limit,
            "supplier": sid.upper() if sid else None,
            "trials": trials if simulate else 0,
        }
