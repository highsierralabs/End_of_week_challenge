"""Reproduce the independent geocentric Horizons observer table for Saturn."""
import csv
import datetime as dt
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

def days(first, count):
    base=dt.date.fromisoformat(first)
    return [(base+dt.timedelta(days=i)).isoformat() for i in range(count)]

dates=sorted(set(["1800-01-01","1900-01-01","1995-08-10","2003-02-01","2009-08-11","2017-10-16",
                  "2022-12-08","2032-06-15","2050-12-31"]+days("2009-09-02",7)+days("2025-03-20",8)+days("2025-05-02",9)))
values={"COMMAND":"699","OBJ_DATA":"NO","MAKE_EPHEM":"YES","EPHEM_TYPE":"OBSERVER","CENTER":"500@399","TIME_TYPE":"UT",
        "QUANTITIES":"13,14,15,17,20","CAL_FORMAT":"JD","ANG_FORMAT":"DEG","CSV_FORMAT":"YES","EXTRA_PREC":"YES",
        "TLIST":" ".join(str(2440587.5+(dt.date.fromisoformat(d)-dt.date(1970,1,1)).days) for d in dates)}
url="https://ssd.jpl.nasa.gov/api/horizons.api?"+urlencode({"format":"json",**{k:"'"+v+"'" for k,v in values.items()}})
with urlopen(url,timeout=60) as stream:
    response=json.load(stream)
raw=response.get("result","")
if "$$SOE" not in raw: raise ValueError(response.get("error") or raw)
before,rest=raw.split("$$SOE",1)
head=next(csv.reader([line for line in before.splitlines() if "NP.ang" in line][-1:]))
head=[name.strip() for name in head]
result=[]
for date,row in zip(dates,csv.reader(rest.split("$$EOE")[0].strip().splitlines())):
    values=dict(zip(head,row))
    assert float(row[0]) == 2440587.5+(dt.date.fromisoformat(date)-dt.date(1970,1,1)).days
    result.append({"utc":date,**{k:float(values[v]) for k,v in {"disc":"Ang-diam","obsD":"ObsSub-LAT","sunD":"SunSub-LAT","pole":"NP.ang","au":"delta"}.items()}})
assert len(result)==len(dates)
dest=Path(__file__).resolve().parents[2]/"tests"/"saturn"/"horizons.json"
dest.parent.mkdir(parents=True,exist_ok=True)
dest.write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
