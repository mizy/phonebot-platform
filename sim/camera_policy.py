"""Small learned pixel classifier; control consumes no simulator coordinates."""
import math
import random

# Training examples are independently jittered synthetic material colors, not test frames.
# A fitted three-class centroid classifier maps normalized RGB to background, guide, obstacle.
MATERIALS = [
    ((.67,.66,.61),(.32,.33,.34),(.84,.87,.90),(.06,.27,.20)),
    ((.03,.15,.84),(.09,.24,.64),(.13,.34,.82)),
    ((.86,.07,.03),(.74,.12,.085),(.72,.19,.10)),
]


def chroma(rgb):
    t = max(1e-5, sum(rgb))
    return tuple(c/t for c in rgb)


def train(seed=998):
    rng = random.Random(seed)
    groups = []
    for materials in MATERIALS:
        rows = []
        for i in range(900):
            rgb = rng.choice(materials)
            exposure = rng.uniform(.35, 1.2)
            novel = [max(.008, min(1., c*exposure+rng.uniform(-.037,.037))) for c in rgb]
            rows.append(chroma(novel))
        groups.append(tuple(sum(p[j] for p in rows)/len(rows) for j in range(3)))
    return tuple(groups)


MODEL = train()


def classify(r, g, b):
    if r+g+b < 54:
        return 0
    x = chroma((r,g,b))
    ds = [sum((u-v)**2 for u,v in zip(x, mean)) for mean in MODEL]
    i = min(range(len(ds)), key=ds.__getitem__)
    # Reject uncertain classification instead of interpreting a dark/missing guide as free space.
    return i if min(ds) < .115 else 0


def observation(bgra,w,h):
    if bgra is None or len(bgra)!=w*h*4:
        return None,None,0.0
    blue,red=0,0
    blue_x=0.0
    red_min=w
    red_max=-1
    # Ground bottom-mid is where the route should be visible. Broad guard near center.
    for y in range(int(h*.18),int(h*.94),3):
        for x in range(1,w,3):
            b,g,r,_=bgra[(y*w+x)*4:(y*w+x)*4+4]
            label=classify(r,g,b)
            if label==1 and .58*h<=y<=.88*h:
                weight=1.0 + (y/h-.58)
                blue_x += (x-w/2)*weight
                blue += weight
            if label==2 and .15*w<x<.85*w:
                red+=1
                red_min=min(red_min,x)
                red_max=max(red_max,x)
    if blue<8:
        return None,None,red/((w//3)*(h//3))
    return blue_x/(blue*w/2), max(0,red_max-red_min)/w,red/((w//3)*(h//3))


class Policy:
    def __init__(self):
        self.latched=False
        self.stop_reason=None
        self.omega=0.0

    def decide(self, frame,w,h):
        if self.latched:
            return 0.0,0.0,self.stop_reason
        error,extent,coverage=observation(frame,w,h)
        if coverage>=.19:
            self.latched,self.stop_reason=True,"visual_obstacle"
        elif error is None:
            self.latched,self.stop_reason=True,"vision_lost"
        elif extent>.61 and coverage>.10:
            self.latched,self.stop_reason=True,"visual_obstacle"
        if self.latched:
            return 0.0,0.0,self.stop_reason
        want=max(-1.35,min(1.35,-2.7*error))
        self.omega=.50*self.omega+.50*want
        v=.18*max(.50,1.-.55*abs(error))
        return v,self.omega,"tracking"
