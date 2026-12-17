"""Quantified commands for the simulator; measured pose is the completion authority."""
import math
import re
import unicodedata
from dataclasses import dataclass

ACTIONS = ("forward", "left", "right", "hold", "stop")
MODEL_DISTANCES = (0., .02, .04, .06, .08, .12)
MODEL_ANGLES = (0., 5., 10., 15., 20., 25.)
NUMBER = r"(?:[0-9]{1,4}(?:\.[0-9]{1,3})?|\.[0-9]{1,3}|半|[零一二两三四五六七八九十百]{1,5})"
DIR = r"(?:向左|往左|左|逆时针|向右|往右|右|顺时针)"


@dataclass(frozen=True)
class Target:
    kind: str  # degrees or meters
    amount: float
    allowed: tuple[str, ...]


def _number(s):
    if s=="半":
        return .5
    try: return float(s)
    except ValueError: pass
    digits="零一二三四五六七八九"
    if "十" not in s and "百" not in s:
        return float("".join(str(digits.index(c.replace("两","二"))) for c in s))
    total=0
    current=0
    for c in s.replace("两","二"):
        if c in "十百":
            total+=(current or 1)*(10 if c=="十" else 100)
            current=0
        else:
            current=digits.index(c)
    return float(total+current)


def parse_target(text):
    text=re.sub(r"\s+","",unicodedata.normalize("NFKC",text)).lower()
    text=re.sub(r"^(?:请小车|请|让小车|小车|先)","",text)
    text=text.rstrip("。!？?")
    text=re.sub(r"(?:吧|一下)$","",text)
    turn=re.fullmatch(rf"(?:原地)?(?P<side>{DIR})?(?:原地)?(?:转动?|旋转)(?P<qty>一整圈|一圈|一周|个圈|圈|{NUMBER}(?:度|°))(?:角度)?",text)
    if turn:
        qty=turn["qty"]
        amount=360. if not qty.endswith(("度","°")) else _number(qty[:-1])
        if not 1<=amount<=360: raise ValueError("angle outside bounds")
        side=turn["side"] or ""
        allowed=("left",) if "左" in side or "逆" in side else ("right",) if "右" in side or "顺" in side else ("left","right")
        return Target("angle",amount,allowed)
    drive=re.fullmatch(rf"(?:向前走|往前走|往前开|向前开|直行|前进|向前|往前|走|开)(?P<qty>{NUMBER})(?P<unit>毫米|厘米|公分|米|mm|cm|m)",text)
    if drive:
        unit=drive["unit"]
        amount=round(_number(drive["qty"])*(.001 if unit in ("毫米","mm") else .01 if unit in ("厘米","公分","cm") else 1),6)
        if not .02<=amount<=3.: raise ValueError("distance outside bounds")
        return Target("distance",amount,("forward",))
    return None


def proposal_schema(target):
    distances = ([0.,target.amount] if target.kind=="distance" else [0.]) if target else list(MODEL_DISTANCES)
    angles = ([0.,target.amount] if target.kind=="angle" else [0.]) if target else list(MODEL_ANGLES)
    actions=list((*target.allowed,"hold","stop") if target else ACTIONS)
    return {"type":"object","properties":{
        "action":{"type":"string","enum":actions},
        "distance_m":{"type":"number","enum":distances},
        "angle_deg":{"type":"number","enum":angles}},
        "required":["action","distance_m","angle_deg"],"additionalProperties":False}


def constrained_schema(target):
    base=proposal_schema(target)["properties"]
    variants=[]
    for action in base["action"]["enum"]:
        distances=[v for v in base["distance_m"]["enum"] if (v>0)==(action=="forward")]
        angles=[v for v in base["angle_deg"]["enum"] if (v>0)==(action in ("left","right"))]
        if not distances or not angles: continue
        variants.append({"type":"object","properties":{
            "action":{"type":"string","enum":[action]},
            "distance_m":{"type":"number","enum":distances},
            "angle_deg":{"type":"number","enum":angles}},
            "required":["action","distance_m","angle_deg"],"additionalProperties":False})
    return {"anyOf":variants}


def validate_proposal(value,target=None):
    schema=proposal_schema(target)["properties"]
    if not isinstance(value,dict) or set(value)!=set(schema):
        raise ValueError("invalid proposal fields")
    a,d,h=value["action"],value["distance_m"],value["angle_deg"]
    if a not in schema["action"]["enum"] or any(type(v) not in (int,float) for v in (d,h)):
        raise ValueError("invalid action or quantity type")
    if d not in schema["distance_m"]["enum"] or h not in schema["angle_deg"]["enum"]:
        raise ValueError("invalid quantity range")
    if (d>0)!=(a=="forward") or (h>0)!=(a in ("left","right")):
        raise ValueError("quantity does not match the action")
    return value


class Progress:
    def __init__(self, proposal, pose):
        self.action=proposal["action"]
        self.angle= self.action in ("right","left")
        self.target=proposal["angle_deg"] if self.angle else proposal["distance_m"]
        self.x,self.y,self.heading=pose
        self.previous=self.heading
        self.actual=0.

    def update(self,pose):
        x,y,yaw=pose
        if self.angle:
            sign=1 if self.action=="left" else -1
            self.actual+=sign*math.degrees(math.remainder(yaw-self.previous,2*math.pi))
            self.previous=yaw
        else:
            self.actual=(x-self.x)*math.cos(self.heading)+(y-self.y)*math.sin(self.heading)

    def remaining(self):
        return max(0.,self.target-self.actual)

    def complete(self,velocity):
        if self.angle:
            return abs(self.actual-self.target)<=1.5 and abs(velocity[5])<.06
        return abs(self.actual-self.target)<=.009 and math.hypot(*velocity[:2])<.025
