"""Retrieve fifteen ordered 97-day Horizons series serially and verify every epoch."""
import datetime as dt
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import re
import struct
from urllib.parse import urlencode
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
API = "https://ssd.jpl.nasa.gov/api/horizons.api"
BODIES = {"Mercury": 199, "Venus": 299, "Earth": 399, "Mars": 499, "Jupiter": 599,
          "Saturn": 699, "Uranus": 799, "Neptune": 899}
START = dt.date(1800, 1, 2)
STOP = dt.date(2050, 12, 31)
STEP = 97
COUNT = (STOP - START).days // STEP + 1
LAST = START + dt.timedelta(days=(COUNT - 1) * STEP)
COMMON = {"MAKE_EPHEM": "YES", "OBJ_DATA": "NO", "EPHEM_TYPE": "VECTORS", "REF_SYSTEM": "ICRF",
          "OUT_UNITS": "AU-D", "CSV_FORMAT": "YES", "TIME_TYPE": "UT", "VEC_TABLE": "1",
          "START_TIME": START.isoformat(), "STOP_TIME": LAST.isoformat(), "STEP_SIZE": str(STEP) + " d"}
VIEWS = {"orbit": {"CENTER": "500@10", "REF_PLANE": "ECLIPTIC", "VEC_CORR": "NONE"},
         "sight": {"CENTER": "500@399", "REF_PLANE": "FRAME", "VEC_CORR": "LT+S"}}

def field(header, name):
    match = re.search(r"^" + re.escape(name) + r"\s*:\s*(.+)$", header, re.M)
    if not match:
        raise ValueError("Missing Horizons field " + name)
    return match.group(1).strip()

def fetch(name, command, view):
    params = {**COMMON, **VIEWS[view], "COMMAND": str(command)}
    url = API + "?" + urlencode({"format": "json", **{k: "'" + v + "'" for k, v in params.items()}})
    with urlopen(url, timeout=120) as response:
        answer = json.load(response)
    report = answer.get("result", "")
    if "$$SOE" not in report or "$$EOE" not in report:
        raise ValueError(answer.get("error") or report[-2000:])
    head, table = report.split("$$SOE", 1)
    observed = {k: field(head, k) for k in ("Target body name", "Center body name", "Reference frame", "Output type", "EOP file")}
    centre = "Sun (10)" if view == "orbit" else "Earth (399)"
    frame = "Ecliptic of J2000.0" if view == "orbit" else "ICRF"
    mode = "GEOMETRIC" if view == "orbit" else "LT+S"
    if not (observed["Target body name"].startswith(f"{name} ({command})") and
            observed["Center body name"].startswith(centre) and observed["Reference frame"] == frame and
            observed["Output type"].startswith(mode) and field(head, "Output units") == "AU-D" and
            field(head, "Center-site name") == "BODY CENTER" and "JDUT " in head):
        raise ValueError(f"Unexpected {name}/{view} header: {observed}")
    rows = table.split("$$EOE", 1)[0].strip().splitlines()
    if len(rows) != COUNT:
        raise ValueError(f"Expected {COUNT} epochs, received {len(rows)}")
    data = bytearray()
    for index, line in enumerate(rows):
        jd, _, x, y, z, tail = line.split(",")
        expected = 2440587.5 + (START - dt.date(1970, 1, 1)).days + index * STEP
        xyz = tuple(map(float, (x, y, z)))
        if float(jd) != expected or tail.strip() or not all(map(math.isfinite, xyz)):
            raise ValueError("Invalid vector or date at " + line)
        data.extend(struct.pack("<ddd", *xyz))
    return data, observed

def main():
    manifest = {"schema": 1, "source": API, "common": COMMON, "views": VIEWS,
                "cadenceDays": STEP, "first": START.isoformat(), "last": LAST.isoformat(),
                "epochs": COUNT, "encoding": "series-major little-endian float64 triples XYZ in AU",
                "series": []}
    payload = bytearray()
    for name, command in BODIES.items():
        for view in VIEWS:
            if view == "sight" and name == "Earth":
                continue
            print(f"Retrieving {name} {view}", flush=True)
            data, header = fetch(name, command, view)
            manifest["series"].append({"planet": name, "command": command, "view": view, "header": header})
            payload.extend(data)
    manifest["vectors"] = len(payload) // 24
    manifest["sha256Raw"] = hashlib.sha256(payload).hexdigest()
    buffer = io.BytesIO()
    with gzip.GzipFile(fileobj=buffer, mode="wb", mtime=0, filename="") as archive:
        archive.write(payload)
    # No partial output is installed if a query fails.
    (HERE / "vectors.f64.gz").write_bytes(buffer.getvalue())
    (HERE / "manifest.json").write_bytes((json.dumps(manifest, indent=2) + "\n").encode())
    print(f"Wrote {manifest['vectors']} vectors through {LAST}.")

if __name__ == "__main__":
    main()
