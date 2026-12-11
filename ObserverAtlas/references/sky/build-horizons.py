"""Fetch the test vectors from JPL Horizons serially. Requires only Python 3."""
import datetime
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
API = "https://ssd.jpl.nasa.gov/api/horizons.api"
BODIES = {"Mercury":199, "Venus":299, "Earth":399, "Mars":499, "Jupiter":599,
          "Saturn":699, "Uranus":799, "Neptune":899}
DATES = ["1800-01-02","1850-04-20","1900-06-30","1950-03-01","2000-01-01",
         "2012-06-06","2022-09-01","2022-10-30","2022-12-08","2023-01-12",
         "2023-03-01","2026-12-11","2050-12-31"]

def julian_day(date):
    epoch = datetime.date(1970, 1, 1)
    return 2440587.5 + (datetime.date.fromisoformat(date) - epoch).days

def query(command, options):
    params = {"format":"json","COMMAND":str(command),"OBJ_DATA":"NO","MAKE_EPHEM":"YES",
              "CSV_FORMAT":"YES","TLIST":" ".join(str(julian_day(date)) for date in DATES),**options}
    # Horizons requires quoting around values containing separators.
    url = API + "?" + urlencode({k:(v if k=="format" else "'"+v+"'") for k,v in params.items()})
    with urlopen(url, timeout=60) as response:
        result = json.load(response)
    reply = result.get("result", "")
    if "$$SOE" not in reply:
        raise ValueError(result.get("error") or reply)
    data = reply.split("$$SOE",1)[1].split("$$EOE",1)[0].strip().splitlines()
    if len(data) != len(DATES):
        raise ValueError(f"Expected {len(DATES)} rows, received {len(data)}")
    return [line.split(",") for line in data]

def vectors(body, command, site, frame, correction):
    rows = query(command,{"EPHEM_TYPE":"VECTORS","CENTER":"500@"+site,"REF_SYSTEM":"ICRF",
                          "REF_PLANE":frame,"OUT_UNITS":"AU-D","VEC_TABLE":"1","TIME_TYPE":"UT",
                          "VEC_CORR":correction})
    vectors = []
    for date, row in zip(DATES,rows):
        if float(row[0]) != julian_day(date):
            raise ValueError(f"Unexpected epoch for {body} on {date}")
        vectors.append([float(value) for value in row[2:5]])
    return vectors

def main():
    fixture = {"dates": DATES, "bodies": {}}
    for name, command in BODIES.items():
        print(f"Retrieving {name}", flush=True)
        orbit = vectors(name,command,"10","ECLIPTIC","NONE")
        record = {"orbit": orbit}
        if name != "Earth":
            record["sight"] = vectors(name,command,"399","FRAME","LT+S")
            rows = query(command,{"EPHEM_TYPE":"OBSERVER","CENTER":"500@399",
                                  "TIME_TYPE":"UT","QUANTITIES":"10","CAL_FORMAT":"JD",
                                  "ANG_FORMAT":"DEG","EXTRA_PREC":"YES"})
            phase = []
            for date, row in zip(DATES, rows):
                if abs(float(row[0])-julian_day(date)) > 1e-5:
                    raise ValueError(f"Unexpected phase epoch for {name} on {date}")
                # Observer tables add blank placeholders for observer status.
                phase.append(float(next(value for value in reversed(row[1:]) if value.strip())) / 100)
            record["illuminated"] = phase
        fixture["bodies"][name] = record
    dest = ROOT / "tests" / "sky" / "horizons.json"
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes((json.dumps(fixture,indent=2)+"\n").encode("utf-8"))

if __name__ == "__main__":
    main()
