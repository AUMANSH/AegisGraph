"""Isolated history input for scenarios. Never merge a replay into Gold."""

import csv
import io
import json
import re
from collections import Counter
from datetime import date
from pathlib import Path

FIELDS = {"shipment_id", "scheduled_date", "delivered_date"}
MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 20000


def profile(deliveries):
    if not deliveries:
        raise ValueError("At least one delivery is required")
    counts = Counter(max(0, (end - start).days) for start, end in deliveries)
    return {
        "scheduled_from": min(start for start, _ in deliveries).isoformat(),
        "scheduled_to": max(start for start, _ in deliveries).isoformat(),
        "total": len(deliveries),
        "late": len(deliveries) - counts[0],
        "histogram": sorted(counts.items()),
    }


def _rows(text, suffix):
    if suffix == ".json":
        rows = json.loads(text)
        if not isinstance(rows, list):
            raise ValueError("Expected a JSON array")
        yield from rows
    elif suffix == ".csv":
        reader = csv.reader(io.StringIO(text, newline=""), strict=True)
        header = next(reader, [])
        if len(header) != 3 or set(header) != FIELDS:
            raise ValueError("Expected shipment_id, scheduled_date and delivered_date")
        for row in reader:
            if row:
                yield dict(zip(header, row, strict=True))
    else:
        raise ValueError("Use .csv or .json")


def load_history(path: Path):
    with path.open("rb") as source:
        raw = source.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("File exceeds 2 MiB")
    seen = set()
    deliveries = []
    for i, row in enumerate(_rows(raw.decode("utf-8-sig"), path.suffix.lower()), 1):
        if i > MAX_ROWS:
            raise ValueError("File exceeds 20,000 deliveries")
        if not isinstance(row, dict) or set(row) != FIELDS:
            raise ValueError(f"Record {i}: invalid columns")
        ident = row["shipment_id"]
        if not isinstance(ident, str) or not re.fullmatch(r"[a-zA-Z0-9_.:/-]{1,128}", ident):
            raise ValueError(f"Record {i}: invalid shipment_id")
        if ident in seen:
            raise ValueError(f"Record {i}: duplicate shipment_id")
        seen.add(ident)
        dates = [row["scheduled_date"], row["delivered_date"]]
        try:
            if any(
                not isinstance(d, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", d)
                for d in dates
            ):
                raise ValueError
            start, end = map(date.fromisoformat, dates)
            if abs((end - start).days) > 3650:
                raise ValueError
        except ValueError:
            raise ValueError(f"Record {i}: use YYYY-MM-DD dates within 3,650 days") from None
        deliveries.append((start, end))
    return profile(deliveries)
