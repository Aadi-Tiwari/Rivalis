"""Fine-tunes an open language model so it can speak for a plant.

python train.py C:/.../qwen3-4b --out runs/voice4
Only the small LoRA layers learn. They are folded back into the full model at the end, so the browser sees one ordinary model.
"""
import argparse
import json
import math
import pathlib
import random
import time

import torch
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer

HERE = pathlib.Path(__file__).resolve().parent
IGNORE = -100
# Qwen3 answers straight away after an empty thought. Leaving it out takes the model off the path it was taught on, and it forgets facts.
OPEN = "<|im_start|>assistant\n<think>\n\n</think>\n\n"


def rows(name):
    return [json.loads(line) for line in (HERE / "data" / name).open(encoding="utf-8")]


def spell(tok, talk):
    """Token ids for one conversation, and which of them the model has to learn to say."""
    ids = tok(f"<|im_start|>system\n{talk['system']}<|im_end|>\n", add_special_tokens=False)["input_ids"]
    aim = [IGNORE] * len(ids)
    for t in talk["turns"]:
        ask = tok(f"<|im_start|>user\n{t['q']}<|im_end|>\n{OPEN}", add_special_tokens=False)["input_ids"]
        say = tok(f"{t['a']}<|im_end|>", add_special_tokens=False)["input_ids"]
        # A thrown-out answer ends the conversation: everything after it may lean on something false.
        if not t["good"]:
            break
        end = tok("\n", add_special_tokens=False)["input_ids"]
        ids += ask + say + end
        aim += [IGNORE] * len(ask) + say + [IGNORE] * len(end)
    return ids, aim


def main():
    a = argparse.ArgumentParser()
    a.add_argument("base"); a.add_argument("--out", default="runs/voice"); a.add_argument("--epochs", type=int, default=2)
    a.add_argument("--batch", type=int, default=4); a.add_argument("--rate", type=float, default=1e-4); a.add_argument("--rank", type=int, default=32)
    a.add_argument("--anchor", type=float, default=0.5, help="how strongly to hold on to what the open model already knew")
    a.add_argument("--steps", type=int, default=0, help="stop early, for a trial run")
    a = a.parse_args()
    torch.manual_seed(1)
    random.seed(1)
    tok = AutoTokenizer.from_pretrained(a.base)
    model = AutoModelForCausalLM.from_pretrained(a.base, dtype=torch.bfloat16, attn_implementation="sdpa").cuda()
    model.config.use_cache = False
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    model = get_peft_model(model, LoraConfig(r=a.rank, lora_alpha=a.rank, lora_dropout=0.05, target_modules="all-linear", task_type="CAUSAL_LM"))
    model.print_trainable_parameters()

    data = [d for d in (spell(tok, t) for t in rows("talk.jsonl")) if any(y != IGNORE for y in d[1]) and len(d[0]) < 2048]
    random.shuffle(data)
    kept_back, data = data[:48], data[48:]

    def pack(batch):
        width = max(len(x) for x, _ in batch)
        return (torch.tensor([x + [tok.pad_token_id] * (width - len(x)) for x, _ in batch]).cuda(),
                torch.tensor([y + [IGNORE] * (width - len(y)) for _, y in batch]).cuda(),
                torch.tensor([[1] * len(x) + [0] * (width - len(x)) for x, _ in batch]).cuda())

    def loss_of(ids, aim, mask, anchor=0.0):
        """Scores only the plant's own words. Scoring the notes too would take several more gigabytes and teach nothing."""
        inner = model.get_base_model()
        said = aim[:, 1:] != IGNORE
        heard = inner.model(input_ids=ids, attention_mask=mask).last_hidden_state[:, :-1][said]
        guess = inner.lm_head(heard).float()
        loss = torch.nn.functional.cross_entropy(guess, aim[:, 1:][said])
        if anchor:
            with torch.no_grad(), model.disable_adapter():
                # A sample of the words is enough to hold it in place. Every copy of all their scores costs half a gigabyte.
                some = torch.randperm(len(guess), device=guess.device)[:128]
                before = inner.lm_head(inner.model(input_ids=ids, attention_mask=mask).last_hidden_state[:, :-1][said][some]).float().log_softmax(-1)
            loss = loss + anchor * torch.nn.functional.kl_div(guess[some].log_softmax(-1), before, log_target=True, reduction="batchmean")
        return loss

    @torch.no_grad()
    def check():
        model.eval()
        total = sum(loss_of(i, y, m).item() for i, y, m in (pack(kept_back[n:n + 4]) for n in range(0, len(kept_back), 4)))
        model.train()
        return total / math.ceil(len(kept_back) / 4)

    steps = a.steps or a.epochs * (len(data) // a.batch)
    learn = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(learn, a.rate, weight_decay=0.01)
    began, step, log = time.time(), 0, [[0, round(check(), 4)]]
    print(len(data), "conversations,", steps, "steps, loss on kept-back talk", log[0][1], flush=True)
    while step < steps:
        random.shuffle(data)
        for n in range(0, len(data) - a.batch + 1, a.batch):
            if step == steps:
                break
            for g in opt.param_groups:
                g["lr"] = a.rate * min(1, (step + 1) / 30) * (0.55 + 0.45 * math.cos(math.pi * step / steps))
            ids, aim, mask = pack(data[n:n + a.batch])
            loss = loss_of(ids, aim, mask, a.anchor)
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(learn, 1.0)
            opt.step()
            step += 1
            if step % 50 == 0 or step == steps:
                log.append([step, round(check(), 4)])
                print(f"{step}/{steps}  {time.time() - began:.0f} s  loss {loss.item():.3f}  kept-back {log[-1][1]}  {torch.cuda.max_memory_allocated() / 1e9:.1f} GB", flush=True)
    if a.steps:
        return
    out = HERE / a.out
    model = model.merge_and_unload()
    model.config.use_cache = True
    model.save_pretrained(out)
    tok.save_pretrained(out)
    (out / "report.json").write_text(json.dumps({"base": pathlib.Path(a.base).name, "conversations": len(data), "steps": steps, "loss": log}, indent=1))


if __name__ == "__main__":
    main()
