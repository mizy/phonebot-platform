"""Small fitted action network, bounded execution, and a latched reflex stop."""
from dataclasses import dataclass
import numpy as np

ACTIONS = ("left", "forward", "right", "stop")

def features(bearing, distance):
    b = np.asarray(bearing)
    return np.stack((np.sin(b), np.cos(b), np.minimum(np.asarray(distance), 1.5)), axis=-1)

def train(seed=23):
    """Fit a small policy against a steering demonstrator, not against test routes."""
    rng = np.random.default_rng(seed)
    bearing = rng.uniform(-np.pi, np.pi, 6000)
    distance = rng.uniform(0, 1.65, len(bearing))
    x = features(bearing, distance)
    target = np.where(distance < .065, 3, np.where(bearing > .15, 0, np.where(bearing < -.15, 2, 1)))
    w1 = rng.normal(0, .35, (3, 24)); b1 = np.zeros(24)
    w2 = rng.normal(0, .30, (24, 4)); b2 = np.zeros(4)
    one_hot = np.eye(4)[target]
    for _ in range(1300):
        i = rng.integers(4800, size=128)
        h = np.tanh(x[i] @ w1 + b1)
        z = h @ w2 + b2
        q = np.exp(z - z.max(axis=1, keepdims=True))
        e = (q / q.sum(axis=1, keepdims=True) - one_hot[i]) / len(i)
        dh = (e @ w2.T) * (1 - h*h)
        w2 -= .24*h.T@e; b2 -= .24*e.sum(axis=0)
        w1 -= .24*x[i].T@dh; b1 -= .24*dh.sum(axis=0)
    weights = tuple(a.astype(np.float32) for a in (w1,b1,w2,b2))
    j = np.argmax(np.tanh(x[4800:]@w1+b1)@w2+b2, axis=1)
    return weights, float(np.mean(j==target[4800:]))

def infer(weights,bearing,distance):
    w1,b1,w2,b2=weights
    z=np.tanh(features(bearing,distance)@w1+b1)@w2+b2
    q=np.exp(z-z.max());q/=q.sum()
    return ACTIONS[int(np.argmax(q))], float(q.max())

@dataclass
class Reflex:
    latched: str = ""
    def filter(self, action, t, last_frame, clearance):
        if not self.latched:
            if last_frame is None or not np.isfinite(last_frame) or not np.isfinite(t) or t < last_frame or t-last_frame > .128:
                self.latched = "camera_stale"
            elif not np.isfinite(clearance) or clearance <= .235:
                self.latched = "obstacle_near"
            elif action not in ACTIONS:
                self.latched = "invalid_tool"
        return ("stop",self.latched) if self.latched else (action,"")
