"""Downloads photos of crops growing in gardens and fields from Wikimedia Commons.

python beds_photos.py FOLDER
python beds_photos.py test      the 20 beds in beds/labels.json we score the finder on, never to learn from

iNaturalist photos are mostly one leaf or one flower. These show whole plants, rows and beds from standing height, which
is what somebody scanning a garden takes. Every photo's page, author and licence is written to FOLDER/list.json.
Nothing here is ready to learn from: Commons files harvested, cooked and drawn vegetables under the same names, so
beds.csv says which ones a person kept after looking at them.
"""
import collections
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

AGENT = {"User-Agent": "plant-photo-study/1.0"}
MOST, WIDE = 70, 960
SKIP = re.compile(
    r"art|illustrat|drawing|painting|herbari|food|dish|cuisine|cooked|recipe|market|seeds?\b|fruit|harvest|juice|soup|salad|"
    r"sliced|shredded|microscop|disease|pest|insect|animals|eating|queen|logo|map|stamp|heraldry|by country|flowers?\b|oil|powder|dried|packag|trade|history|museum|people|festival|pollen|dna",
    re.I,
)
CROPS = {
    "nothing": ["Garden soil", "Soils", "Mulch", "Garden paths", "Wood planks", "Gravel paths", "Concrete pavements", "Bark mulch", "Raised garden beds by material", "Ploughed fields"],
    "lettuce": ["Lettuce fields", "Lactuca sativa var. crispa", "Lactuca sativa var. longifolia", "Lactuca sativa var. capitata", "Lactuca sativa (cultivars)", "Lettuce"],
    "beet": ["Beetroot", "Beta vulgaris subsp. vulgaris", "Beta vulgaris", "Sugar beet fields"], "chard": ["Chard", "Swiss chard"],
    "onion": ["Onion fields", "Allium cepa", "Allium fistulosum"], "garlic": ["Garlic fields", "Allium sativum", "Allium ampeloprasum"],
    "radish": ["Raphanus sativus", "Radishes", "Raphanus sativus var. sativus"], "turnip": ["Brassica rapa subsp. rapa", "Turnip", "Brassica rapa"],
    "carrot": ["Carrot fields", "Daucus carota subsp. sativus"], "spinach": ["Spinacia oleracea", "Spinach"],
    "kale": ["Brassica oleracea var. sabellica", "Brassica oleracea Acephala Group", "Brassica oleracea var. palmifolia"],
    "cabbage": ["Cabbage fields", "Brassica oleracea var. capitata", "Cabbages"], "broccoli": ["Brassica oleracea var. italica", "Broccoli"],
    "cauliflower": ["Brassica oleracea var. botrytis", "Cauliflower"], "celery": ["Apium graveolens", "Celery"], "parsley": ["Petroselinum crispum"],
    "basil": ["Ocimum basilicum"], "mint": ["Mentha spicata", "Mentha × piperita", "Mentha"], "tomato": ["Solanum lycopersicum", "Tomato plants", "Tomato cultivation"],
    "pepper": ["Capsicum annuum", "Capsicum cultivation", "Capsicum plants"], "eggplant": ["Solanum melongena"], "potato": ["Potato fields", "Solanum tuberosum"],
    "beans": ["Phaseolus vulgaris", "Phaseolus coccineus", "Vicia faba"], "peas": ["Pisum sativum"], "cucumber": ["Cucumis sativus"],
    "zucchini": ["Zucchini", "Courgettes", "Cucurbita pepo"], "squash": ["Cucurbita maxima", "Pumpkin fields", "Cucurbita moschata"],
    "strawberry": ["Strawberry fields", "Fragaria × ananassa"], "corn": ["Zea mays", "Maize fields"], "sweetpotato": ["Ipomoea batatas"],
    "melon": ["Cucumis melo"], "watermelon": ["Citrullus lanatus"], "marigold": ["Tagetes patula", "Tagetes erecta", "Tagetes"],
    "lavender": ["Lavandula angustifolia", "Lavandula"], "sunflower": ["Helianthus annuus"], "blueberry": ["Vaccinium corymbosum"],
    "leek": ["Leek fields", "Allium porrum", "Allium ampeloprasum var. porrum", "Leeks"], "redcabbage": ["Brassica oleracea var. capitata f. rubra", "Red cabbage"],
    "kohlrabi": ["Brassica oleracea var. gongylodes", "Kohlrabi"], "sprouts": ["Brassica oleracea var. gemmifera", "Brussels sprouts"],
    "pakchoi": ["Brassica rapa subsp. chinensis", "Bok choy"], "napa": ["Brassica rapa subsp. pekinensis", "Napa cabbage"], "rocket": ["Eruca vesicaria", "Eruca sativa"],
    "endive": ["Cichorium endivia"], "chicory": ["Cichorium intybus var. foliosum", "Radicchio"], "chives": ["Allium schoenoprasum"], "broadbean": ["Vicia faba"],
    # Words instead of a category, for what the categories have too little of.
    "cos-more": ["find:romaine lettuce garden", "find:cos lettuce growing", "find:romaine lettuce plants field"],
    "lettuce-more": ["find:lettuce garden bed", "find:lettuce row vegetable garden", "find:lettuce seedlings", "find:red leaf lettuce garden", "find:butterhead lettuce growing", "find:Lactuca sativa plants garden"],
    "beet-more": ["find:beetroot plants garden", "find:beet leaves growing garden", "find:Beta vulgaris garden row", "find:beetroot seedlings"],
    "radish-more": ["find:radish plants garden", "find:radish seedlings", "find:radishes growing soil", "find:Raphanus sativus leaves"],
    "turnip-more": ["find:turnip plants garden", "find:turnip field leaves", "find:swede rutabaga field"],
    "springonion": ["find:spring onion garden", "find:scallion growing", "find:Allium fistulosum garden"],
    "bed-more": ["find:raised bed vegetables", "find:vegetable garden rows", "find:kitchen garden lettuce", "find:square foot garden", "find:allotment vegetables rows"],
    # A low row of green leaves was mostly lettuce in all of the above, so more of what else it could be.
    "radish-rows": ["find:radish field", "find:radish leaves", "find:daikon field", "find:Raphanus sativus plant", "find:radishes garden bed", "find:radish crop", "find:radish greens", "Raphanus sativus var. longipinnatus"],
    "mustard-rows": ["find:mustard greens garden", "find:Brassica juncea plants", "find:mustard greens growing", "Brassica juncea"],
    "beet-rows": ["find:sugar beet field", "find:beetroot field", "find:beet greens growing", "find:beetroot allotment", "Sugar beet"],
    "turnip-rows": ["find:turnip leaves", "find:turnips growing", "find:rutabaga plants", "find:Brassica napus napobrassica", "Rutabaga"],
    "spinach-rows": ["find:spinach field", "find:spinach plants garden", "find:spinach growing", "Spinach fields"],
    "sorrel-rows": ["find:Rumex acetosa garden", "find:garden sorrel", "Rumex acetosa"],
    "dill": ["Anethum graveolens"], "coriander": ["Coriandrum sativum"], "rhubarb": ["Rheum rhabarbarum", "Rhubarb"], "parsnip": ["Pastinaca sativa subsp. sativa"],
}


def fetch(url):
    for wait in (3, 5, 8, 12, 20, 30, 60):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=25) as r:
                return r.read()
        except urllib.error.HTTPError as problem:
            # Told to slow down, so slow down. Anything else won't get better by asking again.
            if problem.code != 429 and problem.code < 500:
                print("  no", problem.code, url[-60:], flush=True)
                return None
            wait = max(wait, int(problem.headers.get("retry-after") or 0))
            print(time.strftime("%H:%M:%S"), "asked to wait", wait, "s", url[-50:], flush=True)
        except OSError:
            pass
        time.sleep(wait)
    return None


def ask(**query):
    data = fetch("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"format": "json", **query}))
    time.sleep(1)
    return json.loads(data).get("query", {}).get("pages", {}).values() if data else []


def files(category):
    """The photos filed directly under one category."""
    plain = lambda text: re.sub("<[^>]+>", "", text).strip()
    where = {"generator": "search", "gsrsearch": category[5:] + " filetype:bitmap", "gsrnamespace": 6, "gsrlimit": 100} if category.startswith("find:") else {"generator": "categorymembers", "gcmtitle": f"Category:{category}", "gcmtype": "file", "gcmlimit": 200}
    for page in ask(action="query", **where, prop="imageinfo",
                    iiprop="url|size|mime|extmetadata", iiurlwidth=WIDE, iiextmetadatafilter="LicenseShortName|Artist"):
        info = (page.get("imageinfo") or [{}])[0]
        about = info.get("extmetadata", {})
        licence = about.get("LicenseShortName", {}).get("value", "")
        if info.get("mime") != "image/jpeg" or min(info["width"], info["height"]) < 700 or SKIP.search(page["title"]):
            continue
        if not licence.startswith(("CC0", "CC BY")) or "NC" in licence or "ND" in licence:
            continue
        yield {"title": page["title"][5:], "thumb": info["thumburl"], "page": info["descriptionurl"], "licence": licence, "author": plain(about.get("Artist", {}).get("value", ""))[:120], "category": category}


def exam():
    here = pathlib.Path(__file__).resolve().parent / "beds"
    (here / "photos").mkdir(exist_ok=True)
    for bed in json.loads((here / "labels.json").read_text(encoding="utf-8")):
        file = here / "photos" / f"{bed['name']}.jpg"
        data = None if file.exists() else fetch(f"https://commons.wikimedia.org/wiki/Special:FilePath/{urllib.parse.quote(bed['title'])}?width=1280")
        if data:
            file.write_bytes(data)
            time.sleep(1)


def main():
    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    listing = folder / "list.json"
    rows = json.loads(listing.read_text(encoding="utf-8")) if listing.exists() else []
    done, seen = {r["kind"] for r in rows}, {r["title"] for r in rows}
    for kind, categories in CROPS.items():
        if kind in done:
            continue
        queue, visited, got, by = collections.deque((c, 0) for c in categories), set(), [], collections.Counter()
        while queue and len(got) < MOST and len(visited) < 14:
            category, depth = queue.popleft()
            if category in visited:
                continue
            visited.add(category)
            for row in files(category):
                # One keen photographer must not become the whole class.
                if row["title"] not in seen and by[row["author"]] < 20 and len(got) < MOST:
                    seen.add(row["title"])
                    by[row["author"]] += 1
                    got.append({"kind": kind, **row})
            if depth < 1 and not category.startswith("find:"):
                queue.extend((p["title"][9:], depth + 1) for p in ask(action="query", generator="categorymembers", gcmtitle=f"Category:{category}", gcmtype="subcat", gcmlimit=50) if not SKIP.search(p["title"]))
        (folder / kind).mkdir(exist_ok=True)
        for n, row in enumerate(got):
            data = fetch(row["thumb"])
            time.sleep(0.15)
            if data:
                row["file"] = f"{kind}/{n:03}.jpg"
                (folder / row["file"]).write_bytes(data)
        rows += [r for r in got if "file" in r]
        listing.write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding="utf-8")
        print(time.strftime("%H:%M"), kind, len(got), "from", len(by), "people", flush=True)


exam() if sys.argv[1] == "test" else main()
