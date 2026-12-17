"""Merge JSON objects returned by export-fish.luau into one parts file.
For export-mesh.luau key each returned array by Astral MeshPart name.
Run from repo root: python tools/build-fish.py parts.json meshes.json
Only the visual catalog changes. Preserve all existing species metadata.
"""
import json
import sys
from pathlib import Path

def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))

def mesh_data(data):
    vertices, indices, colors = data
    assert len(indices) == 3 * len(colors) and min(indices) >= 0 and max(indices) < len(vertices)
    bounds = [(min(axis), max(axis)) for axis in zip(*vertices)]
    def normalized(point):
        return [2 * (value-low)/(high-low)-1 if high>low else 0
                for value,(low,high) in zip(point,bounds)]
    return dict(vertices=list(map(normalized,vertices)), indices=indices, colors=colors)

def build(parts, meshes, previous):
    models = {}
    for name, rows in sorted(parts.items()):
        # Keep the authored transparent shell and pivot hierarchy. Reject
        # mismatched Studio revisions until their Blender export is available.
        if name == "barreleye":
            saved = previous[name]
            assert sorted(r[0] for r in rows if r[3]!=1) == sorted(p["name"] for p in saved)
            models[name] = saved
            continue
        visible = []
        for label, shape, color, transparency, material, x,y,z, asset, *frame in rows:
            if transparency == 1:
                continue
            assert transparency == 0 and len(frame)==12 and min(x,y,z)>0
            part = dict(shape=shape, color=color, size=[x,y,z], frame=frame)
            if shape == "MeshPart":
                assert name == "astral_oarfish"
                part["mesh"] = mesh_data(meshes[label])
            else:
                assert shape in ("Part", "WedgePart")
            visible.append(part)
        assert visible, name
        models[name] = visible
    return models

if __name__ == "__main__":
    path = Path("docs/fish-models.json")
    old = read(path)
    models = build(read(sys.argv[1]), read(sys.argv[2]), old["models"])
    assert len(models) >= 128 and all(s["modelId"] in models for s in old["species"].values())
    text = json.dumps(dict(models=models, species=old["species"]), separators=(",",":"), allow_nan=False)
    path.write_text(text, encoding="utf-8")
    print(len(models), "models,", sum(map(len,models.values())), "visible parts")
