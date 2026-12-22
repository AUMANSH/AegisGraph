import pytest
from rdflib import OWL, RDF

from ontology.engine.resolver import Refusal, Resolver


@pytest.fixture(scope="module")
def resolver():
    return Resolver()


def bind(r, q, **kwargs):
    opts = {"ages": dict.fromkeys(r.names, 1), "counts": dict.fromkeys(r.names, 50)}
    return r.resolve(q, **{**opts, **kwargs})


def test_schema(resolver):
    assert len(list(resolver.graph.subjects(RDF.type, OWL.Class))) == 9
    assert len(resolver.export()["edges"]) == 10
    assert all(resolver.path("Supplier", e) for e in resolver.entities if e != "Supplier")


@pytest.mark.parametrize(
    "term", ["rank supplier risk", "Show risk scores", "what is the risk score?"]
)
def test_alias(resolver, term):
    assert bind(resolver, term)["uri"].endswith("#supplier_risk")


def test_multihop(resolver):
    result = bind(resolver, "show disruption count by facility")
    assert result["tables"] == ["events", "suppliers", "facilities"]
    assert [e["edge"] for e in result["path"]] == ["affects", "locatedAt"]


@pytest.mark.parametrize(
    "query,opts",
    [
        ("margin", {}),
        ("penalty", {}),
        ("volume by contract", {}),
        ("volume", {"ages": {}}),
        ("entropy", {"limit": 101}),
        ("entropy", {"role": "guest"}),
        ("entropy", {"counts": {}}),
        ("simulate revenue at risk for S101", {}),
        ("revenue at risk for S301", {"role": "viewer"}),
    ],
)
def test_deny(resolver, query, opts):
    with pytest.raises(Refusal):
        bind(resolver, query, **opts)
