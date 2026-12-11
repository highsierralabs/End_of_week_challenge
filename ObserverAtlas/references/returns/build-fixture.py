"""Retrieve geocentric J2000 apparent directions and ranges from the public Horizons API."""
import datetime
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

BASE = "https://ssd.jpl.nasa.gov/api/horizons.api"
CASES = [
    ("Mars", 499, "2022-10-24", "2023-01-19"),
    ("Mars", 499, "2024-12-01", "2025-03-02"),
    ("Mercury", 199, "2025-03-09", "2025-04-13"),
    ("Jupiter", 599, "2024-10-02", "2025-02-12"),
]

def fetch(body, number, start, stop):
    params = dict(COMMAND=str(number), OBJ_DATA="NO", MAKE_EPHEM="YES", CSV_FORMAT="YES",
                  EPHEM_TYPE="VECTORS", CENTER="500@399", REF_SYSTEM="ICRF", REF_PLANE="ECLIPTIC",
                  OUT_UNITS="AU-D", VEC_TABLE="1", TIME_TYPE="UT", VEC_CORR="LT+S",
                  START_TIME=start, STOP_TIME=stop, STEP_SIZE="1 d")
    url = BASE + "?" + urlencode({"format":"json", **{k:"'"+v+"'" for k,v in params.items()}})
    with urlopen(url, timeout=75) as stream:
        response = json.load(stream)
    text = response.get("result","")
    if "$$SOE" not in text: raise ValueError(response.get("error") or text)
    rows = []
    for i,line in enumerate(text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()):
        cells = line.split(",")
        date = datetime.date.fromisoformat(start) + datetime.timedelta(days=i)
        assert float(cells[0]) == 2440587.5 + (date-datetime.date(1970,1,1)).days
        x,y,z = map(float,cells[2:5])
        rows.append([round(math.degrees(math.atan2(y,x)) % 360,8),
                     round(math.degrees(math.atan2(z,math.hypot(x,y))),8),round(math.sqrt(x*x+y*y+z*z),9)])
    assert date == datetime.date.fromisoformat(stop)
    return {"planet":body,"startUTC":start,"stopUTC":stop,"rows":rows}

if __name__ == "__main__":
    cases = []
    for case in CASES:
        print("Retrieving",case[0],case[2],flush=True)
        cases.append(fetch(*case))
    dest = Path(__file__).resolve().parents[2] / "tests" / "returns" / "horizons.json"
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(cases,separators=(",",":"))+"\n",encoding="utf-8")
