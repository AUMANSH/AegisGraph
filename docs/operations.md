# Operating AegisGraph

## Snapshot publication

Run the pipeline, tests, evaluation and export in the order shown in the README. The local run uses in-memory Spark frames and writes JSON under `build/`. The two cloud entry points use the same transformations and Delta merges. Bronze rows carry an ingest timestamp, batch, source and payload digest. Input fixtures are reproducible. Ingestion timestamps record the actual run.

Silver keeps one version per natural key and business date. The payload digest breaks same-day ties. A change opens a half-open validity interval, and backfilled versions rebuild adjacent intervals. The cloud merge reconciles a complete history from retained Bronze versions. Never apply snapshot deletion to a partial history. A failed merge can leave individual Delta tables at different versions. Publish the snapshot only after the quality log and evaluation agree on the reporting date.

Quality checks compare exact Spark types, required-field coverage, latest business date, natural keys and references. Use the logs in `build/quality.json` and the input quarantine to investigate failures. On cloud runs, rejected inputs go to `bronze.quarantine`. Failed Gold validation raises the JSON report before Gold writes. Correct the input and rerun the same batch.

## Risk interpretation

These defaults apply to the governed query console. [Delivery replay](replay.md) uses an empirical shock distribution and a limited view of the same public graph. Both paths evaluate the same rerouting objective.

- Rolling population variance uses the most recent 30 calendar days of arrivals. Sourcing entropy uses base-two allocation weights. A single supplier has zero entropy. Suppliers without modeled upstream allocations also receive zero.
- Disruption elasticity is the regression slope of lead time divided by contracted lead time against the strongest incident severity in the five-day window ending at arrival.
- A Beta(2, 8) prior smooths the observed breach rate. Variance, elasticity and entropy shift log odds. A monotone correction matches mean risk to portfolio breach prevalence. This is in-sample calibration. Validate discrimination and calibration on future periods before operational use.
- The simulation conditions on a Tier 3 shock. Its duration follows a lognormal distribution centered in log space on historical duration. The fallback median is seven days. Risk-weighted Bernoulli shocks amplify downstream delays. Revenue exposure sums delayed days multiplied by units per day and unit price across finished goods. P50 and P95 summarize the maximum finished-good delay per trial.
- For each contracted alternate, evaluate the largest feasible single-edge transfer using the same random draws. Report the largest positive reduction in expected exposure. The objective is linear in shifted share under these assumptions. Costs, inventory buffers, simultaneous reroutes and purchase commitments are outside the model. Python and TypeScript use independent seeded random generators. Their sample estimates can differ.

## Governance and API

The public endpoint accepts a JSON POST at `/api/agent`. Requests use one registered phrase or metric identifier, optionally followed by `by <dimension>`. Simulations require `for S301` or another Tier 3 supplier. Unknown or compound concepts fail closed. Query text never runs as SQL or Python.

```sh
curl -fsS https://aegisgraph-eta.vercel.app/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"query":"Show supplier risk by facility","limit":10}'
```

Use `Accept: application/x-ndjson` for execution steps. Set `trials` between 100 and 10,000 for public simulations. The optional `stale` list can only invalidate named sources. The server rejects supplied roles and caps row and source scans. The simulation query extracts baseline risk. The propagation tool uses the full bound graph. Python runs analytical SQL against an in-memory, read-only SQLite snapshot. TypeScript executes equivalent joins and aggregates over exported rows. Both emit Spark DataFrame code.

Runtime settings optionally accept a browser-memory key. A live request sends the query and metric catalog directly to the provider. The adapter proposes a metric, dimension, field and aggregation. The server verifies all four against its own binding. A mismatched proposal cannot introduce a new field, change scope or submit arbitrary code. Reload the page to discard the key. Test the adapter against your provider in an approved environment before sending business queries.

## Databricks

Use a Unity Catalog workspace, a principal allowed to create catalog objects and compute policies, and CLI 1.14 or newer. The [bundle resource reference](https://docs.databricks.com/aws/en/dev-tools/bundles/resources) documents cluster policies under the direct engine. Override `node_type` for the workspace's cloud. Isolate development and production workspaces because the SQL catalog name is shared.

1. Authenticate the CLI, then run `databricks bundle validate -t dev` and `databricks bundle deploy -t dev` under `lakehouse/databricks`.
2. Run `unity.sql` once in a SQL workspace to create the landing volume. The job repeats the idempotent DDL. The primary keys on both feature tables register entity grain with Unity Catalog.
3. Upload the seven JSONL files from `build/raw` to `/Volumes/aegis/bronze/incoming`. Run `databricks bundle run -t dev refresh` with the snapshot date supplied through `BUNDLE_VAR_as_of`.
4. Verify `aegis.gold.quality_log`, quarantine counts and feature table keys before deploying the production target. Grant read access to Gold views according to the semantic policy. Keep Bronze and Silver restricted to ingestion principals.

## Microsoft Fabric

1. Obtain a scoped Fabric token as `FABRIC_TOKEN` and use `python lakehouse/fabric/publish.py "$WORKSPACE_ID"` to create a schema-enabled lakehouse. Wait for the SQL analytics endpoint to finish provisioning.
2. Attach AegisLakehouse as the notebook default. Stage JSONL inputs under `Files/incoming`. Build the project wheel with `python -m pip wheel --no-deps . -w dist` and install it in the Fabric environment without replacing its bundled Spark or Delta runtime. Install PyYAML in the environment.
3. Import `lakehouse/fabric/refresh.py` as a PySpark notebook, set the snapshot date and run it. Confirm the `gold` schema is visible through the SQL endpoint.
4. Supply the endpoint host with `python lakehouse/fabric/publish.py "$WORKSPACE_ID" --endpoint "$SQL_HOST"`. The publisher binds the Direct Lake model to the environment's [SQL endpoint](https://learn.microsoft.com/fabric/fundamentals/understand-best-practices-fabric-cicd). The provisioning commands create resources. Inspect existing items before rerunning them.

## Web deployment

From `apps/web`, use `vercel link --yes --project aegisgraph` and `vercel --prod --yes`. The CLI uploads this directory as its project root. Keep the Vercel root setting empty for that workflow. For a repository-root Git integration, set the root to `apps/web` before enabling automatic Git deployments.

Verify production from the repository root with `python scripts/smoke.py https://aegisgraph-eta.vercel.app`. If a response fails, inspect deployment logs and restore the previous verified deployment in Vercel. Keep the snapshot and application at the same revision. CI validates local Spark, evaluation, production compilation and HTTP behavior without cloud credentials.
