"""Build docs/fish-models.json from the JSON returned by export-fish.luau.
Merge the model batches into one parts file; the species call is the second file.
Run from repo root: python tools/build-fish.py parts.json species.json
Bump ?v= in docs/fish-library.mjs afterwards so browsers load the new catalog.
"""
import json
import sys
from pathlib import Path

def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))

def short(values):
    return [round(v, 5) + 0.0 for v in values]

def build(parts):
    models = {}
    for name, rows in sorted(parts.items()):
        visible = []
        for label, shape, color, transparency, joint, x, y, z, *frame in rows:
            if transparency == 1:
                continue
            assert shape in ("Part", "WedgePart") and len(frame) == 12 and min(x, y, z) > 0, (name, label)
            part = dict(shape=shape, color=color, size=short([x, y, z]), frame=short(frame))
            # Only see-through parts and parts that swim on their own need the slower one-mesh-per-part path.
            if transparency > 0:
                part.update(name=label, opacity=round(1 - transparency, 2))
            if joint:
                part.update(name=label, joint=short(joint))
            visible.append(part)
        assert visible, name
        models[name] = visible
    return models

if __name__ == "__main__":
    models = build(read(sys.argv[1]))
    species = {id: dict(id=id, modelId=id, **s) for id, s in sorted(read(sys.argv[2]).items())}
    assert all(s["modelId"] in models for s in species.values())
    text = json.dumps(dict(models=models, species=species), separators=(",", ":"), allow_nan=False)
    Path("docs/fish-models.json").write_text(text, encoding="utf-8")
    print(len(models), "models,", len(species), "species,", sum(map(len, models.values())), "visible parts")
