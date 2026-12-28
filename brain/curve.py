"""The learning curve on the front page: every saved network on the way to the shipped one, all scored on the same exam.

python practice.py --exam --price 0.08 --resume <network> scores one of them. python curve.py runs/nine writes src/data/training.json.
"""
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
log = json.loads((HERE / sys.argv[1] / "log.json").read_text())
EARLIER = 4_735_488  # seasons of practice before sprinklers and kilos were part of it
# Network, seasons practised by then, exam score.
SAVED = [("runs/study5", 0, 0.6957), ("runs/five", 2_304_000, 0.7168), ("runs/six", EARLIER, 0.7069), ("runs/p0.15", EARLIER + 33 * 1024, 0.7364)]
FROM = EARLIER + (33 + 138) * 1024  # where the last run picked up

price, food = log["price"], log["food"]
goal = lambda r: (1 - food) * r["harvest"] + food * r["food"] + 0.1 * r["safe"] + 0.03 * r["bright"] - price * r["used"]
curve = [[seasons, score] for _, seasons, score in SAVED] + [[FROM + row["step"] * log["batch"], row["goal"]] for row in log["rows"]]
best = max(range(len(curve)), key=lambda i: curve[i][1])
simple = round((goal(log["simple"]["hand"]) + goal(log["simple"]["spray"])) / 2, 4)
out = {"simple": simple, "studied": 6000, "seasons": curve[best][0], "curve": curve[: best + 1]}
(HERE.parent / "src/data/training.json").write_text(json.dumps(out) + "\n", encoding="utf-8", newline="\n")
print("simple", simple, "copying", curve[0][1], "shipped", curve[best][1], "after", curve[best][0], "seasons")
