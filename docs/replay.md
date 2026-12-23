# Delivery replay

Use **Workbench → Replay delivery history** at `/workbench/replay` to ask how historical delivery delays would affect the demo portfolio. The query console still uses the synthetic Gold snapshot. A replay runs locally without an agent, SQL request or external service. It cannot change the network or update Gold.

## Source and grain

USAID's [Supply Chain Shipment Pricing Data](https://data.amerigeoss.org/dataset/supply-chain-shipment-pricing-data) covers health commodity shipments. The catalog lists [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/). The raw CSV came from a [public mirror](https://github.com/MSadriAghdam/Supply-Chain-Prediction_Neural-Network-ML/blob/main/SCMS_Delivery_History_Dataset.csv). The app ships aggregate statistics only. The checksum identifies the exact mirror file used in the analysis. It cannot establish that the mirror matches the original agency release.

1. Require unique line IDs. Group 10,324 lines by the 7,030 distinct `ASN/DN #` values.
2. Count a notice once when all its lines agree on scheduled date, client delivery date and mode. Exclude all ten notices with conflicting schedules. Keep missing modes in the Unknown group.
3. Subtract Scheduled Delivery Date from Delivered to Client Date in calendar days. Early arrivals count as zero delay. The recorded date is an administrative timestamp and is excluded.
4. Store frequencies by mode and day, plus overall counts and the range of scheduled dates. All 7,020 notices have completion dates. The 798 late notices represent 11.37% of these observations.

| Mode | Notices | Late | Late share | Mean days among late notices |
| --- | ---: | ---: | ---: | ---: |
| Air | 4,539 | 388 | 8.5% | 19.2 |
| Air charter | 494 | 52 | 10.5% | 15.1 |
| Ocean | 322 | 58 | 18.0% | 41.1 |
| Truck | 1,439 | 297 | 20.6% | 17.4 |
| Unknown | 226 | 3 | 1.3% | 36.7 |

These groups span different routes, commodities and periods. Comparing them is descriptive. The data cannot establish the causal effect of changing transport mode or estimate supplier-specific lead times. Unfinished shipments are outside this sample.

To rebuild the counts from the repository root, keep the raw file under the ignored `build/` directory. The compiler checks SHA-256 before writing `apps/web/data/scms.json`. Normal builds use the checked-in counts offline.

```sh
curl -fL --create-dirs -o build/scms-history.csv https://raw.githubusercontent.com/MSadriAghdam/Supply-Chain-Prediction_Neural-Network-ML/main/SCMS_Delivery_History_Dataset.csv
python -m scripts.scms build/scms-history.csv
python -m pytest -q agents/tests/test_replay.py
```

## Shipment analysis

Choose **Workbench → Analyze your data** for calculations directly on completed shipments. Enter one record at a time, paste CSV or tab-separated rows with headers, or choose a CSV file or JSON array. The import replaces the current dataset only after all rows pass validation. Manual entry adds to the dataset. Clear the records or reload to discard the session.

```csv
shipment_id,scheduled_date,delivered_date,supplier,product,quantity,unit_price
A1,2025-01-10,2025-01-12,North,Motor,10,25.50
B2,2025-01-14,2025-01-13,West,Pump,5,300
```

The first three columns are required. Use the ID and date rules below. Supplier and product are optional labels. Supply quantity and unit price together or leave both blank. Quantity must be a positive integer. Use one currency for all prices with a decimal point and at most two decimal places. The currency selector changes the displayed unit without conversion.

Each late shipment contributes its full priced value once. Unpriced records still contribute to counts and delays. P95 uses nearest rank across completed shipments, including zero days for early and on-time arrivals. The slider adds calendar days to each actual arrival in the selected group before recalculating lateness. In the example, late goods are worth 255.00. After two additional days both shipments arrive late and the value reaches 1,755.00. These results use only the supplied data. The query console and multi-tier replay remain separate.

## Private deliveries for network replay

Use the downloadable example in **Local file** or save the following illustrative rows under `build/deliveries.csv`. The importer accepts a UTF-8 CSV with headers or a JSON array of objects with exactly the same three string fields. The SCMS source has its own separate compiler.

```csv
shipment_id,scheduled_date,delivered_date
D1,2025-01-10,2025-01-12
D2,2025-01-11,2025-01-10
```

```json
[
  {"shipment_id":"D1","scheduled_date":"2025-01-10","delivered_date":"2025-01-12"},
  {"shipment_id":"D2","scheduled_date":"2025-01-11","delivered_date":"2025-01-10"}
]
```

Use distinct pseudonymous IDs matching `[A-Za-z0-9_.:/-]{1,128}`. Dates must be valid YYYY-MM-DD values within 3,650 days of each other. A file must contain 1–20,000 deliveries and fit within 2 MiB. Invalid records fail the whole import. Select the relevant vendor or route before importing. Each row contributes equal weight.

The page computes a frequency distribution in memory. **Clear file** discards the active selection and summary. The browser never forwards the file to the agent, a model provider or an upload endpoint. The CLI prints a summary and simulation to stdout. Keep private exports outside version control.

## Scenario interpretation

Replay draws with replacement from the selected day counts. The default includes on-time and early records. **Sample late deliveries only** conditions on observed lateness. When there are no late records this option is unavailable. More trials reduce sampling noise but cannot establish how representative the observations are.

Each trial uses the sampled delay as a hypothetical Tier 3 shock. Downstream suppliers inherit weighted delays and the synthetic risk multipliers described in [operations](operations.md). Each alternate uses the same shock and multipliers as its baseline. The selected transfer maximizes expected exposure reduction among feasible single-edge options. No action is executed.

Python and TypeScript replay use seed 42, sampling the delay first and then the risk factors in Gold row order. P50 and P95 interpolate sorted trial values. The peak delay is the maximum finished-product delay in each trial. Headline metrics include all sampled trials. The histogram displays only positive peaks so the zero-day mass cannot hide the tail.

For S301 with all modes and 2,000 trials, the simulated mean exposure is $206,205. Shifting 45% of S201 demand to S310 gives $72,943 residual mean exposure and takes P95 peak delay from 9.64 to 3.25 days. Prices, demand, sourcing links and capacity are synthetic. The exercise estimates delayed sales in a hypothetical supply network. It does not measure actual USAID losses, avoided costs or validated forecasts.
