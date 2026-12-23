"""Reproduce aggregate delivery delay counts from the pinned SCMS CSV."""

import argparse
import csv
import hashlib
import io
import json
from collections import defaultdict
from datetime import date
from pathlib import Path

from lakehouse.delivery_history import profile

SHA256 = "918b992dd3e8d4b64d2a727b2c4ea607603d0c58f19484e73f7b78528c6a8673"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def parse_date(value):
    day, month, year = value.split("-")
    return date(2000 + int(year), MONTHS.index(month) + 1, int(day))


def summarize(rows):
    notices = defaultdict(set)
    ids = set()
    for row in rows:
        key = row["ASN/DN #"].strip()
        if not key or not row["ID"] or row["ID"] in ids:
            raise ValueError("Missing notice or invalid line ID")
        ids.add(row["ID"])
        notices[key].add(
            (
                parse_date(row["Scheduled Delivery Date"]),
                parse_date(row["Delivered to Client Date"]),
                row["Shipment Mode"],
            )
        )
    groups = defaultdict(list)
    for values in notices.values():
        # Never overweight multi-item shipments or pick an arbitrary revised date.
        if len(values) == 1:
            start, end, mode = next(iter(values))
            groups["All modes"].append((start, end))
            groups["Unknown" if mode == "N/A" else mode].append((start, end))
    return {
        "lines": len(ids),
        "notices": len(notices),
        "conflicts": len(notices) - len(groups["All modes"]),
        "profiles": {key: profile(pairs) for key, pairs in sorted(groups.items())},
    }


def compile_snapshot(path):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Unexpected SCMS checksum. Review the upstream revision first.")
    rows = csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""))
    return {"sha256": SHA256, **summarize(rows)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    snapshot = compile_snapshot(args.csv)
    Path("apps/web/data/scms.json").write_text(
        json.dumps(snapshot, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"
    )
    for mode, stats in snapshot["profiles"].items():
        print(mode, stats["total"], "deliveries,", stats["late"], "late")
