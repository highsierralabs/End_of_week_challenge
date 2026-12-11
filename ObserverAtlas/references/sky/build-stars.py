"""Regenerate the atlas stars from the pinned HYG 4.1 release (stdlib only)."""
import csv
import io
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
REVISION = "c7f7f883fe678cc7680169a50ccd7dcc49b060ce"
URL = f"https://raw.githubusercontent.com/astronexus/HYG-Database/{REVISION}/hyg/CURRENT/hygdata_v41.csv"

def select_stars():
    with urlopen(URL, timeout=90) as source:
        catalog = csv.DictReader(io.TextIOWrapper(source, encoding="utf-8"))
        records = []
        for star in catalog:
            if star["id"] == "0":
                continue  # The Sun is the HYG origin.
            ra = float(star["ra"]) * 15
            dec = float(star["dec"])
            magnitude = float(star["mag"])
            # Bright stars across the sky. Deeper coverage includes planetary
            # latitude and chart margins on both sides of the ecliptic.
            if magnitude > 6 or (abs(dec) > 48 and magnitude > 4 and not star["proper"]):
                continue
            records.append([round(ra % 360, 4), round(dec, 4), magnitude,
                            star["proper"], star["con"], int(star["hip"] or 0)])
    return sorted(records, key=lambda row: (row[2], row[0]))

def main():
    records = select_stars()
    path = ROOT / "src" / "sky" / "stars-data.json"
    payload = "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":"))
                                  for row in records) + "\n]\n"
    path.write_bytes(payload.encode("utf-8"))
    print(f"Selected {len(records)} entries from HYG 4.1.")

if __name__ == "__main__":
    main()
