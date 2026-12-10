"""Bounded motion primitives shared by camera policy and sandbox scope tests."""
from dataclasses import dataclass
import math


@dataclass(frozen=True)
class Motion:
    name: str
    v: float = 0.0
    w: float = 0.0

    def wheels(self):
        return ((self.v - .070 * self.w) / .035, (self.v + .070 * self.w) / .035)


def request(action, speed=0.0, turn=0.0, *, reverse_sandbox=False):
    if not math.isfinite(speed) or not math.isfinite(turn) or speed < 0 or turn < 0:
        raise ValueError("motion magnitudes must be finite and nonnegative")
    v, w = min(.25, speed), min(1.35, turn)
    if action == "stop":
        return Motion("stop")
    if action == "forward":
        return Motion(action, v, 0.0)
    if action == "reverse":
        return Motion(action, -min(.12, v), 0.) if reverse_sandbox else Motion("stop")
    if action == "left":
        return Motion(action, v, w)
    if action == "right":
        return Motion(action, v, -w)
    raise ValueError("unknown motion tool")


def from_visual(v,w,state):
    if state != "tracking":
        return request("stop")
    return request("left" if w>0 else "right" if w<0 else "forward",v,abs(w))
