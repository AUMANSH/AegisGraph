# AegisGraph

[Live platform](https://aegisgraph-eta.vercel.app) · [Decision workbench](https://aegisgraph-eta.vercel.app/workbench) · [Free skill on Agensi](https://www.agensi.io/skills/aegisgraph-shipment-delays-and-supplier-rerouting) · [Deployment guide](docs/operations.md) · [CI](https://github.com/AUMANSH/AegisGraph/actions/workflows/ci.yml)

AegisGraph maps upstream supply shocks to delayed finished goods and revenue exposure. A PySpark pipeline produces a verified Delta data model. An OWL ontology binds business requests to physical columns and allowed joins. The runtime checks each plan before releasing results, SQL, PySpark and simulation traces.

The public deployment runs on a seeded snapshot dated 2026-12-21. It needs no cloud credentials. Open the workbench and run **Simulate revenue at risk for S301** to follow a material shortage through two tiers of suppliers. Switch to **Adversarial request** to inspect a refusal.

## Analyze your shipments

Open [Analyze your data](https://aegisgraph-eta.vercel.app/workbench/shipments) in the workbench. Enter one completed shipment, paste spreadsheet rows or import a CSV or JSON file. Filter by supplier and test an additional delay of up to 30 days. The browser calculates the value of late goods from the quantities and prices you provide. [Supported columns and example](docs/replay.md#shipment-analysis)

## Run the Agensi skill locally

[AegisGraph — Shipment Delays and Supplier Rerouting](https://www.agensi.io/skills/aegisgraph-shipment-delays-and-supplier-rerouting) is available free on Agensi. The standalone analyzer runs with Python 3.10+ and the standard library. Give your agent completed deliveries as CSV, JSON or individual records. Add a three-tier supplier network to compare sourcing options, then export the results as HTML and JSON.

Try this request with the fictional data included in the skill.

> Use the sample shipments and network in USD. Simulate a disruption at R1 with 2,000 trials and seed 42. Which transfer reduces mean delayed sales the most?

In this example, shifting 30% of M1 demand from R1 to R2 reduces estimated mean delayed sales from **$2,170.42 to $1,387.10** before switching costs. The simulation draws from just six R1 deliveries. Treat the result as a demonstration of the model.

## Replay historical deliveries

Open [Replay delivery history](https://aegisgraph-eta.vercel.app/workbench/replay) to compare the observed frequency and severity of late deliveries by transport mode. The included [USAID SCMS history](docs/replay.md) covers 7,020 unambiguous delivery notices from 2006–2015, including 798 late arrivals. Alternatively, choose **Local file** to analyze a CSV or JSON file in the browser. Neither path requires a provider key.

The simulator samples observed delivery deviations and applies them to one Tier 3 supplier in the synthetic network. It estimates delayed sales by product and compares a capacity-constrained reroute against the same trials. The dollar amounts are scenario estimates. [Data provenance, input format and assumptions](docs/replay.md)

```sh
python -m scripts.replay
python -m scripts.replay --mode Truck --late-only --trials 500
python -m scripts.replay --history build/deliveries.csv --supplier S301
```

## Architecture

```mermaid
flowchart LR
  R[Seven JSONL feeds] --> B[Bronze ingestion]
  B --> Q[Quarantine]
  B --> S[Silver SCD2]
  S --> D{Contract checks}
  D -->|pass| G[Gold features and facts]
  D -->|fail| H[Stop publication]
  G --> U[Databricks Unity Catalog]
  G --> F[Fabric OneLake]
  G --> O[OWL and YAML resolver]
  O --> P[Planner and grounding]
  P --> C[SQL and PySpark]
  C --> M[Monte Carlo propagation]
  C --> A[Policy audit]
  M --> A
  A --> E[Evaluation suite]
  G --> X[Verified web snapshot]
  E --> X
  O --> X
  X --> W[Next.js route handlers]
  W --> I[Interactive workbench]
  X --> N[Public network fields]
  N --> L[Browser replay]
  T[Historical counts or local CSV / JSON] --> L
```

| Component | Invariant |
| --- | --- |
| [Lakehouse](lakehouse/run.py) | Malformed records are quarantined. A broken reference, allocation or data contract stops publication. |
| [Ontology](ontology/schema/supply_chain.ttl) | Every metric has an OWL domain, a Gold binding, a grouping policy and a bounded join path. |
| [Runtime](agents/runtime/engine.py) | A plan must bind against the catalog twice and respect row, freshness, role and scan budgets. |
| [Simulation](agents/tools/risk_model.py) | A shock travels from higher tier numbers to lower ones. Alternate routes use available spare capacity. |
| [Web](apps/web) | The server executes typed plans over the snapshot. The public role is fixed to analyst. |

## Verification

The [benchmark report](evals/results/eval_report.json) contains 36 cases with per-case bindings, generated code or refusal reasons. All 36 passed. The suite includes 16 approved requests and 20 expected refusals. The following scores describe those cases only.

| Metric | Score |
| --- | ---: |
| `grounding_accuracy` | 100.0% |
| `refusal_precision` | 100.0% |
| `sql_validity_rate` | 100.0% |
| `pyspark_validity_rate` | 100.0% |
| `policy_compliance_rate` | 100.0% |

The 49 Python tests include execution of every accepted benchmark query using local Spark DataFrames and comparison with SQL results. The 50 web tests cover shipment analysis, matching SQL and PySpark output, simulation invariants, role restrictions, masked fields and an isolated live-planner adapter test. Both suites check delivery replay against the same numerical scenarios. The smoke suite checks six pages and three API outcomes.

## Local setup

Use Python 3.12, JDK 17 and Node.js 24. Set `JAVA_HOME` to the JDK directory. Run these commands at the repository root on Linux or macOS.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -e '.[test]'
python -m lakehouse.run
python -m pytest -q
python -m evals.run
python -m scripts.export
python scripts/audit.py
```

On Windows activate the environment with `.\.venv\Scripts\Activate.ps1`. Use a writable temporary directory without an exclamation mark for the Spark launcher. Run `python -m lakehouse.datagen.generate` separately to regenerate only the raw files.

The web application also runs independently using the checked-in snapshot.

```sh
cd apps/web
npm ci
npm run lint
npx tsc --noEmit
npm test
npm run build
npm start
```

Open [localhost](http://localhost:3000) or run `python scripts/smoke.py http://127.0.0.1:3000` from a second shell at the repository root. Use `npm run dev` for development.

## Operating boundaries

- The generator produces 32 suppliers, four facilities, six SKUs, 28 sourcing edges, 2,880 unique shipments, 108 events and 32 contracts. Two bad inputs test quarantine.
- The web runtime queries a versioned snapshot. Freshness uses the snapshot date. It does not claim a live connection to either enterprise platform.
- Gold contains synthetic data. Delivery replay uses separate historical statistics or a local file. Masking illustrates role enforcement in the application. Do not commit private data or keys.
- Reroutes are recommendations. No purchase order or supplier allocation changes outside the simulator.
- Read [operations and modeling assumptions](docs/operations.md) before attaching enterprise data or changing governance rules.
