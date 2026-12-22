"""A repeatable automotive network. Timestamps are UTC business time."""

import json
import random
from datetime import date, timedelta
from pathlib import Path

AS_OF = "2026-12-21"
NAMES = (
    "Kanto",
    "Vega",
    "Baltic",
    "Orion",
    "Pacific",
    "Sierra",
    "Delta",
    "Atlas",
    "Nord",
    "Meridian",
)
REGIONS = (
    "Japan",
    "Mexico",
    "Poland",
    "Germany",
    "Taiwan",
    "India",
    "Malaysia",
    "USA",
    "Vietnam",
    "Korea",
)
PRODUCTS = (
    "Drive inverter",
    "Battery controller",
    "Thermal pump",
    "Radar module",
    "Power converter",
    "Motor assembly",
)


def generate(seed=42, as_of=AS_OF):
    rng = random.Random(seed)
    end = date.fromisoformat(as_of)

    def day(n):
        return (end - timedelta(days=n)).isoformat()

    data = {
        name: []
        for name in ("suppliers", "facilities", "skus", "bom", "shipments", "events", "contracts")
    }

    def add(table, **row):
        data[table].append(dict(updated_at=row.pop("updated_at", as_of), **row))

    for i, name in enumerate(("Nagoya", "Monterrey", "Gdansk", "Dresden")):
        add(
            "facilities",
            facility_id=f"F{i + 1}",
            name=name,
            country=REGIONS[i],
            capacity=1800 + i * 275,
        )
    for i, product in enumerate(PRODUCTS):
        add(
            "skus",
            sku_id=f"K{i + 1}",
            product=product,
            supplier_id=f"S{101 + i}",
            unit_price=155 + 38 * i,
            daily_units=rng.randint(240, 820),
        )
    for tier, count in [(1, 6), (2, 10), (3, 16)]:
        for i in range(count):
            sid = f"S{tier * 100 + 1 + i}"
            facility = f"F{1 + i % 4}"
            name = (
                NAMES[i % 10]
                + " "
                + ("Systems", "Motion", "Metals", "Materials")[tier - 1 + i // 10]
            )
            lead = 3 * tier + rng.randint(1, 6)
            if i == 0:
                add(
                    "suppliers",
                    supplier_id=sid,
                    name=name + " Ltd",
                    tier=tier,
                    country=REGIONS[i % 10],
                    facility_id=facility,
                    updated_at=day(120),
                )
            add(
                "suppliers",
                supplier_id=sid,
                name=name,
                tier=tier,
                country=REGIONS[i % 10],
                facility_id=facility,
            )
            add(
                "contracts",
                contract_id=f"C{sid[1:]}",
                supplier_id=sid,
                target_days=lead,
                penalty_usd=rng.randint(1, 10) * 500,
                spare_capacity=round(rng.uniform(0.12, 0.48), 2),
            )
            shocks = [rng.randrange(2, 85) for _ in range(rng.randint(1, 6))]
            for j, ago in enumerate(shocks):
                add(
                    "events",
                    event_id=f"E{sid[1:]}-{j}",
                    supplier_id=sid,
                    event_date=day(ago),
                    kind=rng.choice(["Flood", "Port closure", "Quality hold", "Power outage"]),
                    severity=round(rng.uniform(0.2, 0.95), 2),
                    duration=rng.randint(3, 14),
                )
            for n in range(90):
                late = sum(ago - 5 < n <= ago for ago in shocks)
                add(
                    "shipments",
                    shipment_id=f"T{sid[1:]}-{n}",
                    supplier_id=sid,
                    facility_id=facility,
                    arrival=day(n),
                    lead_days=max(1, round(rng.gauss(lead - 1, 1.6) + late * 4)),
                    units=rng.randint(40, 800),
                )
            if tier < 3:
                size = 10 if tier == 1 else 16
                share = 1.0 if i in (3, 5) else round(rng.uniform(0.55, 0.85), 2)
                for offset, weight in enumerate([share, round(1 - share, 2)]):
                    if weight:
                        source = f"S{(tier + 1) * 100 + 1 + (i + offset * (size // 2 + 1)) % size}"
                        add(
                            "bom",
                            edge_id=f"{source}-{sid}",
                            source_id=source,
                            target_id=sid,
                            share=weight,
                        )
    data["shipments"].append(data["shipments"][0].copy())
    return data


def raw(data):
    for table, rows in data.items():
        lines = [json.dumps(r, sort_keys=True) for r in rows]
        if table == "shipments":
            lines.extend(["{broken", '{"shipment_id":"missing-fields"}'])
        yield table, lines


def write(path=Path("build/raw"), seed=42, as_of=AS_OF):
    path.mkdir(parents=True, exist_ok=True)
    for table, lines in raw(generate(seed, as_of)):
        (path / f"{table}.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    write()
