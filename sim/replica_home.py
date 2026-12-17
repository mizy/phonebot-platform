"""Optional ReplicaCAD single-level common area; metres match the viewer GLB."""
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
from run_home import xml as legacy_xml

ASSETS = Path(__file__).resolve().parents[1] / ".local/decision-engine/scene-intake/replicacad"
HALF = (5., 8.5)
GOALS = {
    "replica-living": ("living room entrance", "green", (-1.37, .50), ".09 .65 .21"),
    "replica-window": ("window-side lounge", "orange", (2.11, -5.53), ".95 .34 .09"),
}
ROOMS = [("入口", -1.37, 2.90), ("客厅", -1.37, .50), ("窗边休息区", 2.11, -5.53)]
CASES = {name: (name, None, False) for name in GOALS}

@lru_cache(maxsize=1)
def load():
    try:
        meta = json.loads((ASSETS / "collision.json").read_text())
        digest = sha256((ASSETS / "apartment.glb").read_bytes()).hexdigest()
    except (ValueError, OSError):
        return None
    return meta if digest == meta.get("asset_sha256") else None

def has_floor(meta, x, y):
    from math import floor
    grid = meta["floor"]
    col = floor((x - grid["x0"]) / grid["step"])
    row = floor((-y - grid["z0"]) / grid["step"])
    rows = grid["rows"]
    return 0 <= row < len(rows) and 0 <= col < len(rows[row]) and rows[row][col] == "1"

def scene_xml(meta):
    base = legacy_xml(False)
    lo, hi = base.index('<camera name="overview"'), base.index('      <body name="chassis"')
    # Only near-floor obstacles; this is a single-floor wheeled model, not a stair simulation.
    shapes = []
    for i, (x, y, wx, wy) in enumerate(meta["boxes"]):
        shapes.append(f'<geom name="replica_collider_{i}" group="2" type="box" pos="{x} {y} .085" size="{wx} {wy} .085"/>')
    for name, (_, _, (x,y), rgb) in GOALS.items():
        shapes.append(f'<geom name="goal_{name}" type="cylinder" pos="{x} {y} .04" size=".153 .003" contype="0" conaffinity="0" rgba="{rgb} 1"/>')
    return base[:lo] + "\n".join(shapes) + "\n" + base[hi:]
