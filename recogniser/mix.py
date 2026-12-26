"""Averages two finished runs into one network of the same size.

python mix.py runs/two runs/three runs/mixed
python train.py STORE PHOTOS... --start runs/mixed --steps 0 --out runs/plants-2

The second run went on from the first, so they are close enough for the average to be a network too, and a steadier one:
about 1 more in 150 right on the settings photos. The second line sets its confidence and scores it.
"""
import pathlib
import sys

import torch

first, second, out = map(pathlib.Path, sys.argv[1:4])
kinds = [torch.load(run / "best.pt", map_location="cpu")["kinds"] for run in (first, second)]
assert kinds[0] == kinds[1]
a, b = (torch.load(run / "state.pt", map_location="cpu")["slow"] for run in (first, second))
out.mkdir(parents=True, exist_ok=True)
torch.save({"slow": {k: (a[k] + v) / 2 if v.dtype.is_floating_point else v for k, v in b.items()}}, out / "state.pt")
torch.save({"kinds": kinds[0]}, out / "best.pt")
