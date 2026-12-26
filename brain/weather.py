"""Training weather: 20 years of real days from eight different climates.

Sacramento is here too, but only up to 2019. The benchmark scores on 2020 to 2025, which training never sees.
Open-Meteo Historical Weather API, CC BY 4.0. python weather.py
"""
import json
import pathlib
import time
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "data" / "weather"
PLACES = {
    "sacramento": (38.58, -121.49), "phoenix": (33.45, -112.07), "denver": (39.74, -104.98), "chicago": (41.88, -87.63),
    "atlanta": (33.75, -84.39), "seattle": (47.61, -122.33), "boston": (42.36, -71.06), "austin": (30.27, -97.74),
}
FIELDS = "temperature_2m_max,temperature_2m_mean,et0_fao_evapotranspiration,precipitation_sum"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (lat, lon) in PLACES.items():
        path = OUT / f"{name}.json"
        if path.exists():
            continue
        url = ("https://archive-api.open-meteo.com/v1/archive?"
               f"latitude={lat}&longitude={lon}&start_date=2000-01-01&end_date=2019-12-31&daily={FIELDS}&timezone=auto")
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=90) as answer:
                    daily = json.load(answer)["daily"]
                break
            except Exception as problem:  # the free service asks callers to slow down now and then
                print("RETRY", name, problem, flush=True)
                time.sleep(70)
        else:
            print("FAILED", name, flush=True)
            continue
        path.write_text(json.dumps({"latitude": lat, **daily}), encoding="utf-8")
        print("OK", name, len(daily["time"]), flush=True)
        # Twenty years counts as about 520 calls, and the free limit is 600 a minute.
        time.sleep(62)


main()
