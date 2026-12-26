"""Writes the big network as files the scan page can run on a graphics card, 4 bits a number, so 349 MB becomes 71.

python export_teacher.py runs/teacher runs/plants-3 ../public/namer names-1

It is cut into parts that load side by side. The plants the small network had better not answer, it does not answer either.
Asymmetric blocks of 16 kept every right answer on our settings beds (71.8% against 71.4%); bigger blocks lost 3 in 100.
"""
import json
import pathlib
import sys
import tempfile

import numpy as np
import onnx
import onnxruntime as ort
import torch
from onnx import TensorProto, helper, numpy_helper
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

from photo_sets import ANSWERS, KIND_OF
from teacher import PATCH, Tutor
from train import SHOWN

run, small, out, name = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3]), sys.argv[4]
PART = 25_000_000
SIDE = SHOWN // PATCH * PATCH
saved, quiet = torch.load(run / "best.pt", map_location="cpu"), torch.load(small / "best.pt", map_location="cpu")["quiet"]
assert saved["kinds"] == ANSWERS


class Names(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.tutor = Tutor(len(ANSWERS))
        self.tutor.load_state_dict(saved["state"])
        self.register_buffer("hush", torch.tensor([-1e4 if KIND_OF[a] in quiet else 0.0 for a in ANSWERS]))

    def forward(self, photo):
        return (self.tutor(photo) + self.hush).softmax(1)


model = Names().eval()
example = torch.rand(2, 3, SIDE, SIDE)
with tempfile.TemporaryDirectory() as tmp:
    whole = pathlib.Path(tmp) / "whole.onnx"
    torch.onnx.export(model, (example,), str(whole), input_names=["photo"], output_names=["sure"], opset_version=20, dynamo=True, external_data=False, dynamic_shapes={"photo": {0: torch.export.Dim("n", min=1, max=64)}})
    q = MatMulNBitsQuantizer(onnx.load(whole), bits=4, block_size=16, is_symmetric=False, accuracy_level=4)
    q.process()
net = q.model.model
casts = []
for w in net.graph.initializer:
    if w.data_type == TensorProto.FLOAT and np.prod(w.dims) > 100_000 and not any("MatMulNBits" == n.op_type and w.name in n.input for n in net.graph.node):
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
raw = net.SerializeToString()
# Three letters turn up by chance in 76 MB of weights, so this only reads the rest of the file.
words = onnx.ModelProto()
words.CopyFrom(net)
for w in words.graph.initializer:
    w.ClearField("raw_data")
    w.ClearField("float_data")
text = words.SerializeToString()
for word in (b"Users", b"site-packages", b".py", pathlib.Path.home().name.encode()):
    assert word not in text, f"{word} is still in the file"
got = ort.InferenceSession(raw, providers=["CPUExecutionProvider"]).run(None, {"photo": example.numpy()})[0]
print("biggest difference from PyTorch on noise", float(np.abs(got - model(example).detach().numpy()).max()))
parts = [raw[i:i + PART] for i in range(0, len(raw), PART)]
for i, p in enumerate(parts):
    (out / f"{name}.{i}").write_bytes(p)
(out / f"{name}.json").write_text(json.dumps({"side": SIDE, "parts": len(parts)}))
print(f"{len(raw) / 1e6:.1f} MB in {len(parts)} parts, side {SIDE}")
