"""Writes the trained recogniser as one small file the scan page can run in the browser.

python export.py runs/two ../public/namer plants
"""
import json
import pathlib
import sys

import numpy as np
import onnx
import onnxruntime as ort
import torch
from onnx import TensorProto, helper, numpy_helper

from photo_sets import KIND_OF, KINDS, table
from train import SHOWN, Namer

run, out, name = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
saved = torch.load(run / "best.pt", map_location="cpu")
model = Namer(len(saved["kinds"]), pretrained=False)
model.load_state_dict(saved["state"])


class Both(torch.nn.Module):
    """How sure it is of every kind, and what it saw: two plants that look alike to it have features that point the same way."""

    def __init__(self, namer):
        super().__init__()
        self.namer = namer

    def forward(self, photo):
        n = self.namer
        seen = n.net.avgpool(n.net.features((photo - n.mean) / n.spread)).flatten(1)
        return (n.net.classifier(seen) / n.heat).softmax(1), seen


model = Both(model).eval()
out.mkdir(parents=True, exist_ok=True)
file = out / f"{name}.onnx"
example = torch.rand(2, 3, SHOWN, SHOWN)
torch.onnx.export(model, (example,), str(file), input_names=["photo"], output_names=["sure", "seen"], dynamic_shapes=({0: torch.export.Dim("n", max=16), 2: torch.export.Dim("high", min=64, max=512), 3: torch.export.Dim("wide", min=64, max=512)},), dynamo=True, external_data=False)

# Half-precision storage: half the download, and the maths still runs in full precision.
net = onnx.load(str(file))
casts = []
for w in net.graph.initializer:
    if w.data_type == TensorProto.FLOAT and np.prod(w.dims) > 256:
        full = w.name
        w.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(w).astype(np.float16), full + "_half"))
        casts.append(helper.make_node("Cast", [full + "_half"], [full], to=TensorProto.FLOAT))
nodes = casts + list(net.graph.node)
del net.graph.node[:]
net.graph.node.extend(nodes)
# The exporter writes where every layer came from into the file: folders and user names of the PC it ran on.
for part in [net, net.graph, *net.graph.node, *net.graph.initializer, *net.graph.input, *net.graph.output, *net.graph.value_info, *net.functions]:
    part.doc_string = ""
    if hasattr(part, "metadata_props"):
        del part.metadata_props[:]
del net.graph.value_info[:]
onnx.checker.check_model(net)
onnx.save(net, str(file))

got = ort.InferenceSession(str(file), providers=["CPUExecutionProvider"]).run(None, {"photo": example.numpy()})[0]
gap = float(np.abs(got - model(example)[0].detach().numpy()).max())
assert gap < 0.01, gap
raw = file.read_bytes()
for word in (b"Users", b"site-packages", b".py", pathlib.Path.home().name.encode()):
    assert word not in raw, f"{word} is still in the file"

plants = {k["kind"]: k for k in KINDS} | {"nothing": {"name": "Not a plant", "like": "grass"}}
types = {t["type"]: t for t in table("types.csv")}
answers = []
for a in saved["kinds"]:
    kind = KIND_OF[a]
    called = types.get(a, plants[kind])
    answers.append({"id": a, "name": called["name"], **({"also": called["also"]} if called.get("also") else {}), "like": plants[kind]["like"], **({"of": kind} if a != kind else {}), **({"usual": float(plants[kind]["usual"])} if float(plants[kind].get("usual", 1)) < 1 else {})})
about = {"side": SHOWN, "answers": answers}
if (run / "report.json").exists():
    report = json.loads((run / "report.json").read_text())
    about |= {k: report[k] for k in ("photos", "first", "three", "sure", "trained_on", "people")}
(out / f"{name}.json").write_text(json.dumps(about, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"{file.stat().st_size / 1e6:.1f} MB, biggest difference from PyTorch {gap:.5f}")
