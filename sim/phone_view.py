"""PhoneBot CAD mount approximation, shared by live MuJoCo and browser rendering."""
import math
import re

# CAD: cylinder from x=100.0 to 100.8 mm, centered at y=-59, z=128 mm;
# its axis is +X. MuJoCo chassis nominal datum is 36 mm above ground.
LENS_BODY_METERS = (.1008, -.059, .128-.036)
HORIZONTAL_FOV = 106.0  # rectilinear placeholder, not calibrated to the physical Realme
ASPECT = 16/9
VERTICAL_FOV = math.degrees(2*math.atan(math.tan(math.radians(HORIZONTAL_FOV)/2)/ASPECT))


def apply_live_mount(xml):
    x,y,z=LENS_BODY_METERS
    camera=f'<camera name="phone" pos="{x:.6f} {y:.6f} {z:.6f}" xyaxes="0 -1 0 0 0 1" fovy="{VERTICAL_FOV:.8f}"/>'
    revised, count=re.subn(r'<camera name="phone"[^>]*/>',camera,xml)
    if count!=1: raise ValueError("expected one mounted camera")
    return revised
