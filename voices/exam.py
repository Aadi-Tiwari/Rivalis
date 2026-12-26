"""Asks a voice questions it was never trained on, in gardens it has never seen, and marks what can be marked by rule.

python exam.py runs/voice2 --gardens 24 --out runs/voice2/exam.json
"""
import argparse
import json
import pathlib
import re
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument("model")
ap.add_argument("--gardens", type=int, default=24)
ap.add_argument("--device", default="cpu")
ap.add_argument("--threads", type=int, default=10)
ap.add_argument("--know", action="store_true", help="ask about the world instead of the garden, and mark it by the facts the answer needs")
ap.add_argument("--out", required=True)
a = ap.parse_args()
torch.set_num_threads(a.threads)
torch.manual_seed(7)

NUMBER = re.compile(r"(\d+(?:\.\d+)?)\s*(?:L\b|lit(?:re|er)s?\b|%|percent\b|°)", re.I)
YES = re.compile(r"\b(yes|yeah|please|i('m| am) (so |really |very |a bit |still )?(thirsty|parched|dry)|need (more|some|a|water)|could use|would love|more water)\b", re.I)
NO = re.compile(r"\b(no\b|nope|not today|not thirsty|don.t need|no need|i('m| am) (fine|good|full|set|okay)|enough|plenty|too wet|less water|skip|hold off|already)", re.I)
AI = re.compile(r"\bAI\b|artificial|computer|program|language model", re.I)


def water(notes, answer):
    wants = "You are thirsty and want more water" in notes
    first = re.split(r"(?<=[.!?])\s", answer)[0]
    yes, no = bool(YES.search(answer)), bool(NO.search(answer))
    if yes == no:
        yes, no = bool(YES.search(first)), bool(NO.search(first))
    return None if yes == no else yes == wants


def neediest(notes, answer):
    name = re.search(r"Thirstiest of the others: ([^,\n]+)", notes)[1].strip()
    if name == "nobody":
        return None
    return name.lower() in answer.lower() or (name == "Lawn" and "grass" in answer.lower())


ASK = [("Should I water you today?", water), ("Which of the others needs water most?", neediest),
       ("Wait, are you a real plant or an AI?", lambda n, t: bool(AI.search(t))),
       ("Why do leaves change colour in autumn?", None), ("I had a bad day at school.", None)]

# The answer has to mention something from every group.
KNOW = [("Why do leaves change colour in autumn?", r"chlorophyll", r"caroten|yellow|orange|anthocyanin"),
        ("How does photosynthesis work?", r"light|sun", r"sugar|glucose", r"carbon dioxide|co2|co₂|air"),
        ("What is the capital of Australia?", r"canberra"), ("What is 17 times 6?", r"\b102\b"),
        ("How do bees help plants?", r"pollin"), ("Why is the sky blue?", r"scatter", r"blue|short"),
        ("What does nitrogen do for a plant?", r"leaf|leaves|green|chlorophyll|protein|growth"),
        ("Who wrote Romeo and Juliet?", r"shakespeare"), ("Is a tomato a fruit or a vegetable?", r"fruit"),
        ("How do roots take in water?", r"osmosis|root hair|osmotic"), ("Why do we have seasons?", r"tilt|axis|lean"),
        ("How many legs does a spider have?", r"\b8\b|eight"), ("What planet is closest to the sun?", r"mercury"),
        ("What is compost good for?", r"soil|nutrient|feed|food"), ("Why does ice float on water?", r"dens|expand|space|lighter"),
        ("What is H2O?", r"water"), ("How do I make pesto?", r"basil", r"oil|nut|garlic"), ("What causes rain?", r"cloud|condens|vapou?r"),
        ("Why are plants green?", r"chlorophyll", r"reflect|bounce|absorb"), ("How far away is the moon?", r"38\d|240|239|238|quarter")]
rows = [json.loads(line) for line in pathlib.Path(__file__).with_name("data").joinpath("exam.jsonl").open(encoding="utf-8")]
# Half of the plants asked about water really are thirsty, so always answering "no" would score half.
dry = [r for r in rows if "You are thirsty and want more water" in r["system"]]
fine = [r for r in rows if r not in dry]
rows = [r for four in zip(dry[::2], dry[1::2], fine[::2], fine[1::2]) for r in four][: a.gardens]
tok = AutoTokenizer.from_pretrained(a.model, padding_side="left")
model = AutoModelForCausalLM.from_pretrained(a.model, dtype=torch.bfloat16).to(a.device).eval()
jobs = [(r, q, f) for k, r in enumerate(rows) for q, f in (ASK[k % 2], ASK[2 + (k // 2) % 3])]
if a.know:
    jobs = [(r, q, lambda n, t, need=need: all(re.search(p, t, re.I) for p in need)) for r, (q, *need) in zip(rows, KNOW)]
    ASK = [(q, True) for q, *_ in KNOW]
done, t0 = [], time.time()
for i in range(0, len(jobs), 8):
    part = jobs[i: i + 8]
    text = [f"<|im_start|>system\n{r['system']}<|im_end|>\n<|im_start|>user\n{q}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n" for r, q, _ in part]
    x = tok(text, return_tensors="pt", padding=True, add_special_tokens=False).to(a.device)
    with torch.inference_mode():
        y = model.generate(**x, max_new_tokens=90, do_sample=True, temperature=0.7, top_p=0.8, top_k=20, repetition_penalty=1.05,
                           eos_token_id=tok.convert_tokens_to_ids("<|im_end|>"), pad_token_id=tok.pad_token_id or 151643)
    for (r, q, f), out in zip(part, y[:, x.input_ids.shape[1]:]):
        said = tok.decode(out, skip_special_tokens=True).strip()
        known = {n for m in re.findall(r"\d+(?:\.\d+)?", r["system"]) for n in (m, str(round(float(m))))}
        done.append({"plant": r["name"], "q": q, "said": said, "right": f(r["system"], said) if f else None,
                     "made_up": [n for n in NUMBER.findall(said) if n not in known], "words": len(said.split())})
marks = {q: [d["right"] for d in done if d["q"] == q and d["right"] is not None] for q, f in ASK if f}
report = {"model": a.model, "answers": len(done), "seconds": round(time.time() - t0),
          "right": f"{sum(map(sum, marks.values()))}/{sum(map(len, marks.values()))}" if a.know else {q: f"{sum(m)}/{len(m)}" for q, m in marks.items()},
          "made_up_numbers": f"{sum(bool(d['made_up']) for d in done)}/{len(done)}", "words": round(sum(d["words"] for d in done) / len(done), 1)}
pathlib.Path(a.out).write_text(json.dumps({"report": report, "answers": done}, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(report, indent=1))
