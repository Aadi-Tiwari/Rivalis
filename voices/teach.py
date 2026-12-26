"""Writes practice conversations for the plant voices with a larger open model running on this PC.

Start the teacher first (Qwen3.8 27B in llama.cpp on 127.0.0.1:8099), then:
python teach.py data/states.jsonl data/talk.jsonl
Every answer is checked. A made-up number about the garden, a dodge or a lecture gets the exchange thrown out.
"""
import concurrent.futures as cf
import json
import pathlib
import random
import re
import sys
import urllib.request

SERVER = "http://127.0.0.1:8099/v1/chat/completions"
RULES = """You write dialogue for a garden game where every plant can hold a real conversation. Below is the exact brief one plant gets: its character, how it talks and its notes about the garden.
Write one conversation between the gardener and this plant as a JSON list of {"q": ..., "a": ...} with 6 exchanges, in the order given by the topics.

The gardener's lines: how real people type on a phone. Mix lazy ones ("u good?"), full sentences, typos, follow-ups that lean on the last answer ("why?", "and the other one?"). Never copy the topic's wording.
The plant's lines are what matters most. Write them the way a very good comedy writer who also knows gardening, science and people would:
- Answer the actual question in the first few words. Correct facts, correct maths, real advice.
- One to three short sentences, usually one or two. Let the character show in how it says things, not by announcing it. Be specific, surprising or funny when the moment allows, and kind when it does not.
- Read the notes carefully before saying anything about today. If it is not thirsty, it does not ask for water. If someone else is thirsty, it knows who. Say what a number means instead of reciting it.
- Percentages in the notes are how healthy or how full something is, never a chance of survival and never other plants. Write numbers as digits, and leave them out unless they help.
- The lawn is "it", other plants are "they". Only bring up being an AI when the gardener asks about exactly that.
- If the notes don't say something about this garden, admit it in a natural way. Never invent a number, a name or an event about this garden.
- General questions get real answers, never "I'm just a plant".
- No emojis, no dashes between clauses, no stage directions, no quotes around the line, no repeated jokes or openings within the conversation.
Answer with the JSON list only."""
ABOUT_TODAY = ["how it is feeling today", "whether to water it today", "who in the garden needs help most", "why it got the water it got", "what happens if nobody waters it for weeks", "its roots and soil",
               "the sunshine", "today's weather", "its closest neighbour", "how one other named plant is doing", "what the gardener should do right now", "comparing itself with another plant by name",
               "how big it will get", "whether it is worried about anything", "whether to pour ten more litres on it right now", "whether the water is shared fairly", "how the whole garden is doing", "the lawn"]
ANYTHING = ["a sum or a word problem", "a school science question", "how to cook or store this crop", "a recipe idea using two plants from the garden", "a joke", "a secret", "a bad day the gardener is having", "a silly hypothetical",
            "favourite music or food or film", "a rude remark", "a compliment", "what it thinks about another kind of vegetable that is not in the garden", "a pest or disease question", "when to pick or harvest it",
            "planting it in a flat with a balcony", "space, animals or the human body", "how to write a line of code or fix a sentence", "how photosynthesis or osmosis works", "a history or geography fact", "what it dreams about",
            "whether it is a real AI and how it works", "an opinion it has to defend", "a nonsense or garbled question", "saying goodnight", "just saying hi", "what it would do if it could walk", "how to help someone learn to garden",
            "climate change and water", "a riddle", "life advice", "whether it hurts to be eaten", "a translation into Spanish"]
CHECK = """Now check your own work as a strict editor. List the numbers (starting at 1) of every exchange where the plant's line does any of these:
- says something about this garden that the notes don't say or that contradicts them, or misreads a number
- gets a fact, a sum or a translation wrong, or gives advice a good gardener would not
- doesn't really answer what was asked, or makes no sense
Answer with a JSON list of numbers only, [] if all of them are fine."""
DODGES = re.compile(r"\bI'?m (only|just) a\b|100%|as an AI language model|\bfacts?\b.*\bnotes?\b|\bthe notes\b|\bmy notes\b|\*|^\W*\(", re.I)
UNITS = re.compile(r"(\d+(?:\.\d+)?)\s*(?:L\b|lit(?:re|er)s?\b|%|percent\b|°)", re.I)


def known(text):
    found = re.findall(r"\d+(?:\.\d+)?", text)
    return set(found) | {str(round(float(n))) for n in found}


def listed(chat, heat, most):
    ask = {"messages": chat, "temperature": heat, "top_p": 0.95, "max_tokens": most, "cache_prompt": True, "chat_template_kwargs": {"enable_thinking": False}}
    with urllib.request.urlopen(urllib.request.Request(SERVER, json.dumps(ask).encode(), {"Content-Type": "application/json"}), timeout=300) as r:
        text = json.load(r)["choices"][0]["message"]["content"]
    return text, json.loads(text[text.index("["):text.rindex("]") + 1])


def lesson(row):
    roll = random.Random(row["garden"] * 7 + 1)
    topics = roll.sample(ABOUT_TODAY, 3) + roll.sample(ANYTHING, 3)
    roll.shuffle(topics)
    chat = [{"role": "system", "content": RULES}, {"role": "user", "content": f"The plant's brief:\n<<<\n{row['system']}\n>>>\n\nTopics in order: {'; '.join(topics)}"}]
    try:
        text, pairs = listed(chat, 0.9, 1100)
        wrong = listed(chat + [{"role": "assistant", "content": text}, {"role": "user", "content": CHECK}], 0, 60)[1]
    except Exception:
        return None, 0, 0
    turns, facts = [], known(row["system"])
    for n, p in enumerate(pairs, 1):
        q, a = str(p.get("q", "")).strip(), re.sub(r"\s*[—–]\s*", ", ", str(p.get("a", "")).strip())
        facts |= known(q)
        bad = n in wrong or not q or not 2 < len(a) < 330 or DODGES.search(a) or set(UNITS.findall(a)) - facts
        turns.append({"q": q, "a": a.replace("’", "'"), "good": not bad})
    return {**row, "topics": topics, "turns": turns}, sum(t["good"] for t in turns), len(turns)


def main():
    rows = [json.loads(line) for line in pathlib.Path(sys.argv[1]).open(encoding="utf-8")]
    out = pathlib.Path(sys.argv[2])
    done = {json.loads(line)["garden"] for line in out.open(encoding="utf-8")} if out.exists() else set()
    rows = [r for r in rows if r["garden"] not in done][:int(sys.argv[3]) if len(sys.argv) > 3 else None]
    kept = asked = lost = 0
    with cf.ThreadPoolExecutor(8) as pool, out.open("a", encoding="utf-8") as f:
        for n, (talk, good, count) in enumerate(pool.map(lesson, rows), 1):
            kept, asked, lost = kept + good, asked + count, lost + (talk is None)
            if talk:
                f.write(json.dumps(talk, ensure_ascii=False) + "\n")
            if n % 25 == 0 or n == len(rows):
                f.flush()
                print(f"{n}/{len(rows)} plants, kept {kept} of {asked} answers, {lost} unreadable", flush=True)


main()
