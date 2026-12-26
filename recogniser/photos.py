"""Downloads openly licensed plant photos from iNaturalist for the plant recogniser.

python photos.py FOLDER [ANOTHER FOLDER WHOSE PHOTOS WE ALREADY HAVE]

kinds.csv says which plants: a search with ~ takes only photos without flowers, one with + only plants somebody grew,
for vegetables whose wild form is a weed that looks nothing like them. Only photos under CC0, CC BY or CC BY-SA. Every photo's owner and licence is written to
FOLDER/photos.csv. iNaturalist asks for at most 60 requests a minute and 5 GB of media an hour; this stays under both.
"""
import collections
import concurrent.futures as cf
import csv
import io
import json
import pathlib
import queue
import sys
import threading
import time
import urllib.parse
import urllib.request

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
AGENT = {"User-Agent": "plant-photo-study/1.0"}
LICENCES = "cc0,cc-by,cc-by-sa"
MOST, MORE, PER_PERSON, SHORT_SIDE = 300, 200, 14, 288
BYTES_A_SECOND = 1.25e6
# "No flowers seen": garden roots and greens are picked long before they flower, but wild ones are photographed in bloom.
LEAVES = {"term_id": 12, "term_value_id": 21}


def ask(path, **query):
    url = f"https://api.inaturalist.org/v1/{path}?" + urllib.parse.urlencode(query)
    for wait in (5, 30, 90):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as r:
                answer = json.load(r)
            time.sleep(1.1)
            return answer
        except Exception as problem:
            print("retry", path, problem, flush=True)
            time.sleep(wait)
    return {"results": []}


def number(plant):
    """The id iNaturalist gives a plant. Its list holds "Brassica oleracea acephala" where a gardener writes "var. acephala"."""
    if plant.isdigit():
        return int(plant)
    plain = lambda n: " ".join(w for w in n.lower().replace("×", " ").split() if w not in ("var.", "subsp."))
    for hit in ask("taxa", q=plain(plant), per_page=20)["results"]:
        if plain(hit["name"]) == plain(plant) and hit.get("iconic_taxon_name") == "Plantae":
            return hit["id"]
    print("no such plant:", plant, flush=True)


def find(label, searches, most, have):
    """Photo rows for one kind: grown by somebody first, because those stand in gardens, then growing wild. At most two photos of one sighting."""
    rows, seen, people = [], set(), collections.Counter()
    plants = [(number(s.lstrip("~+")), LEAVES if s.startswith("~") else {}, s.startswith("+")) for s in searches]
    for grown, until in ((True, 0.6 * most), (False, most)):
        for plant, extra, only_grown in plants:
            below = None
            if only_grown and not grown:
                continue
            while plant and len(rows) < until:
                query = {"taxon_id": plant, "photo_license": LICENCES, "photos": "true", "per_page": 200, "order_by": "id", "order": "desc", **extra}
                if grown:
                    query["captive"] = "true"
                if below:
                    query["id_below"] = below
                found = ask("observations", **query)["results"]
                if not found:
                    break
                below = found[-1]["id"]
                for sighting in found:
                    who = sighting["user"]["id"]
                    if sighting["id"] in seen or people[who] >= PER_PERSON or not sighting.get("taxon"):
                        continue
                    seen.add(sighting["id"])
                    for photo in sighting["photos"][:2]:
                        if (photo.get("license_code") or "") in LICENCES.split(",") and str(photo["id"]) not in have:
                            people[who] += 1
                            rows.append([label, photo["id"], sighting["id"], who, photo["license_code"], photo["attribution"], photo["url"].replace("square", "medium"), sighting["taxon"]["name"], int(bool(sighting.get("captive")))])
    return rows[:most]


class Pace:
    """Keeps all threads together under the hourly media limit."""

    def __init__(self):
        self.lock, self.free_at = threading.Lock(), time.time()

    def spend(self, size):
        with self.lock:
            self.free_at = max(self.free_at, time.time() - 5) + size / BYTES_A_SECOND
            wait = self.free_at - time.time()
        if wait > 0:
            time.sleep(wait)


def save(row, folder, pace):
    path = folder / row[0] / f"{row[1]}.jpg"
    if path.exists():
        return True
    try:
        with urllib.request.urlopen(urllib.request.Request(row[6], headers=AGENT), timeout=60) as r:
            data = r.read(8_000_000)
        pace.spend(len(data))
        image = Image.open(io.BytesIO(data)).convert("RGB")
        scale = SHORT_SIDE / min(image.size)
        if scale < 1:
            image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
        path.parent.mkdir(parents=True, exist_ok=True)
        image.save(path, quality=90)
        return True
    except Exception as problem:
        print("skip", row[0], row[1], type(problem).__name__, flush=True)
        return False


def main():
    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    pace, listing = Pace(), folder / "photos.csv"
    done, have, old = set(), set(), set()
    if listing.exists():
        done = {r[0] for r in csv.reader(listing.open(encoding="utf-8"))}
    for other in sys.argv[2:]:
        rows = list(csv.reader((pathlib.Path(other) / "photos.csv").open(encoding="utf-8")))
        have |= {r[1] for r in rows}
        old |= {r[0] for r in rows}
    kinds = [k for k in csv.DictReader((HERE / "kinds.csv").open(encoding="utf-8")) if k["kind"] not in done]
    ready = queue.Queue(6)

    def scout():
        for k in kinds:
            ready.put((k["kind"], find(k["kind"], k["searches"].split("|"), MORE if k["kind"] in old else MOST, have)))
        ready.put(None)

    threading.Thread(target=scout, daemon=True).start()
    with cf.ThreadPoolExecutor(10) as pool, listing.open("a", encoding="utf-8", newline="") as f:
        out = csv.writer(f)
        while (job := ready.get()) is not None:
            label, rows = job
            kept = [r for r, ok in zip(rows, pool.map(lambda r: save(r, folder, pace), rows)) if ok]
            out.writerows(kept)
            f.flush()
            print(time.strftime("%H:%M"), label, len(kept), "photos by", len({r[3] for r in kept}), "people,", sum(r[8] for r in kept), "grown", flush=True)


main()
