"""Retrieve quantity 29 at four UTC dates for all seven Earth-observable planets (stdlib)."""
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

dates = ["2000-01-01", "2012-06-06", "2022-12-08", "2025-03-23"]
targets = dict(Mercury=199, Venus=299, Mars=499, Jupiter=599, Saturn=699, Uranus=799, Neptune=899)
results = {}
for planet, target in targets.items():
    params = dict(format="json", COMMAND=str(target), CENTER="500@399", EPHEM_TYPE="OBSERVER",
                  OBJ_DATA="NO", QUANTITIES="29", TLIST_TYPE="CAL", TLIST="'"+ "','".join(dates)+"'",
                  TIME_TYPE="UT", CSV_FORMAT="YES", CAL_FORMAT="CAL")
    url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urlencode(params)
    with urlopen(url, timeout=35) as response:
        report = json.load(response)["result"]
    if "$$SOE" not in report:
        raise ValueError(report)
    data = report.split("$$SOE")[1].split("$$EOE")[0]
    symbols = [row.strip().strip(",").split(",")[-1].strip() for row in data.splitlines() if row.strip()]
    assert len(symbols) == len(dates), (planet, data)
    results[planet] = dict(zip(dates, symbols))
out = Path(__file__).with_name("horizons.json")
out.write_text(json.dumps(results, indent=2) + "\n", encoding="utf8")
print(f"Saved {len(dates)*len(results)} geocentric constellation IDs.")
