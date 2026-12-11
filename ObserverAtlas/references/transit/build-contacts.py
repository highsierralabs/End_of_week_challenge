"""Download and verify the Sun and planet tracks for the three transit plates.

Run from ObserverAtlas with python references/transit/build-contacts.py.
The runtime consumes the resulting compact, offline JSON; no browser fetches Horizons.
"""
import csv
import json
import math
from pathlib import Path
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
ARCSEC = 180 / math.pi * 3600
# Capture at half the delivered step. The unused midpoint checks the interpolation.
ENCOUNTERS = [
    ("venus2012", "299", "2012-06-05 21:00", "2012-06-06 06:00", 5),
    ("mercury2019", "199", "2019-11-11 11:45", "2019-11-11 19:15", 5),
    ("venus2025", "299", "2025-03-21 00:00", "2025-03-25 00:00", 30),
]


def fetch(target, start, end, step):
    args = {"format": "json", "COMMAND": repr(target), "CENTER": "'500@399'",
            "MAKE_EPHEM": "'YES'", "OBJ_DATA": "'NO'", "EPHEM_TYPE": "'OBSERVER'",
            "START_TIME": repr(start), "STOP_TIME": repr(end), "STEP_SIZE": repr(f"{step} m"),
            "QUANTITIES": "'2,13,20'", "ANG_FORMAT": "'DEG'", "CSV_FORMAT": "'YES'",
            "APPARENT": "'AIRLESS'", "EXTRA_PREC": "'YES'"}
    url = API + "?" + urllib.parse.urlencode(args)
    with urllib.request.urlopen(url, timeout=40) as response:
        value = json.load(response)
    result = value["result"]
    if "$$SOE" not in result:
        raise RuntimeError(result[:500])
    text = result.split("$$SOE", 1)[1].split("$$EOE", 1)[0].strip()
    return [(row[0].strip(), *[float(v) for v in row[3:7]]) for row in csv.reader(text.splitlines())]


def coordinates(sun, planet):
    if sun[0] != planet[0] or planet[4] >= sun[4]:
        raise ValueError("Require simultaneous, inferior-planet rows.")
    ra_s, dec_s = map(math.radians, sun[1:3])
    ra_p, dec_p = map(math.radians, planet[1:3])
    delta = ra_p - ra_s
    east = math.cos(dec_p) * math.sin(delta)
    north = math.cos(dec_s) * math.sin(dec_p) - math.sin(dec_s) * math.cos(dec_p) * math.cos(delta)
    forward = math.sin(dec_s) * math.sin(dec_p) + math.cos(dec_s) * math.cos(dec_p) * math.cos(delta)
    perpendicular = math.hypot(east, north)
    scale = ARCSEC * math.atan2(perpendicular, forward) / perpendicular if perpendicular else 0
    return [round(east * scale, 5), round(north * scale, 5), round(sun[3]/2, 6), round(planet[3]/2, 6)]


def main():
    output = {}
    for name, target, start, end, step in ENCOUNTERS:
        sun = fetch("10", start, end, step)
        planet = fetch(target, start, end, step)
        if len(sun) != len(planet) or len(sun) % 2 != 1:
            raise ValueError("Incomplete or mismatched span")
        rows = [coordinates(s, p) for s, p in zip(sun, planet)]
        errors = []
        for i in range(1, len(rows)-1, 2):
            predicted = [(a+b)/2 for a, b in zip(rows[i-1], rows[i+1])]
            errors.append(math.hypot(predicted[0]-rows[i][0], predicted[1]-rows[i][1]))
        maximum = max(errors)
        if maximum > 1:
            raise ValueError("Withheld interpolation error exceeds one arcsecond")
        print(name, "samples", len(rows[::2]), "withheld midpoints", len(errors),
              "maximum centre offset error in arcseconds", round(maximum, 6))
        output[name] = {"start": datetime.strptime(start, "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc).isoformat(),
                        "stepMinutes": 2*step, "rows": rows[::2]}
    destination = Path(__file__).resolve().parents[2] / "src" / "transit" / "horizons.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(output, handle, separators=(",", ":"))
        handle.write("\n")


if __name__ == "__main__":
    main()
