"""The other 34 weeks of the demo year. The 18 summer weeks stay in sacramento-summers.json, which the benchmark uses.
Open-Meteo Historical Weather API, CC BY 4.0. python scripts/sacramento-year.py
"""
import datetime as dt
import json
import pathlib
import urllib.request

DATA = pathlib.Path(__file__).resolve().parent.parent / "src" / "data"
FIELDS = "temperature_2m_max,temperature_2m_mean,et0_fao_evapotranspiration,precipitation_sum"
SUMMER, YEAR = 18, 52

summers = json.loads((DATA / "sacramento-summers.json").read_text(encoding="utf-8"))["summers"]
url = ("https://archive-api.open-meteo.com/v1/archive?latitude=38.58&longitude=-121.49"
       f"&start_date=2020-04-20&end_date=2026-05-31&daily={FIELDS}&timezone=auto")
with urllib.request.urlopen(url, timeout=90) as answer:
    daily = json.load(answer)["daily"]
days = {t: [daily[f][i] for f in FIELDS.split(",")] for i, t in enumerate(daily["time"])}


def week(start, n):
    first = start + dt.timedelta(weeks=n)
    rows = [days[(first + dt.timedelta(days=d)).isoformat()] for d in range(7)]
    mean = [sum(r[k] for r in rows) / 7 for k in range(4)]
    middle = first + dt.timedelta(days=3)
    return {"dayOfYear": middle.timetuple().tm_yday, "tMax": round(mean[0], 1), "tMean": round(mean[1], 1),
            "et0": round(mean[2], 2), "rain": round(mean[3] * 7, 1)}


rest, off = {}, 0.0
for year, known in summers.items():
    start = dt.date(int(year), 1, 1) + dt.timedelta(days=known[0]["dayOfYear"] - 1 - 3)  # weeks are named after their middle day
    for n in range(SUMMER):
        again = week(start, n)
        off = max(off, *(abs(again[k] - known[n][k]) for k in ("tMax", "tMean", "et0")), abs(again["rain"] - known[n]["rain"]))
    rest[year] = [week(start, n) for n in range(SUMMER, YEAR)]
print("biggest difference from the summers already saved:", round(off, 2))
(DATA / "sacramento-rest.json").write_text(json.dumps({"source": "Open-Meteo Historical Weather API (CC BY 4.0), weekly means", "years": rest}, separators=(",", ":")), encoding="utf-8")
print({y: (len(w), min(x["tMean"] for x in w)) for y, w in rest.items()})
