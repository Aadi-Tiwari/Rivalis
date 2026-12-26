"""Packs the fine-tuned voice for the browser: 4 bit weights, one file, runs on the graphics card through WebGPU.

python pack.py runs/voice ../public/voice
"""
import json
import pathlib
import shutil
import subprocess
import sys

import onnx

run, out = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve()
work = run.parent / f"{run.name}-onnx"
subprocess.run([sys.executable, "-m", "onnxruntime_genai.models.builder", "-i", str(run), "-o", str(work), "-p", "int4", "-e", "webgpu", "-c", str(run.parent / "cache"),
                "--extra_options", "shared_embeddings=true"], check=True, capture_output=True)
(out / "onnx").mkdir(parents=True, exist_ok=True)
model = onnx.load(str(work / "model.onnx"))
settings = json.loads((run / "config.json").read_text(encoding="utf-8"))
head = settings.get("head_dim") or settings["hidden_size"] // settings["num_attention_heads"]
# The browser library sizes its memory from the file, so this has to be a number and not a name.
for value in [*model.graph.input, *model.graph.output]:
    for dim in value.type.tensor_type.shape.dim:
        if dim.dim_param == "kv_cache_dim":
            dim.dim_value = head
onnx.save(model, str(out / "onnx/model_q4f16.onnx"))
for name in ("config.json", "generation_config.json"):
    shutil.copy(run / name, out / name)
for name in ("tokenizer.json", "tokenizer_config.json"):
    shutil.copy(work / name, out / name)
settings = json.loads((out / "tokenizer_config.json").read_text(encoding="utf-8"))
template = work / "chat_template.jinja"
if "chat_template" not in settings and template.exists():
    settings["chat_template"] = template.read_text(encoding="utf-8")
    (out / "tokenizer_config.json").write_text(json.dumps(settings), encoding="utf-8")
print(round((out / "onnx/model_q4f16.onnx").stat().st_size / 1e6), "MB")
