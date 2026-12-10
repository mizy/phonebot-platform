"""PhoneBot fit-review assembly. Run with FreeCAD's Python + Part, no vendor models."""
from pathlib import Path
import argparse
import hashlib
import itertools
import json
import math
import FreeCAD as App
import Part

V=App.Vector
p=argparse.ArgumentParser(description=__doc__)
p.add_argument("output",type=Path)
a=p.parse_args()
a.output.mkdir(parents=True,exist_ok=True)
doc=App.newDocument("PhoneBot_Review")
rows=[]

def box(x,y,z,dx,dy,dz):
    return Part.makeBox(dx,dy,dz,V(x,y,z))

def cy(r,h,x,y,z,axis=(0,0,1)):
    return Part.makeCylinder(r,h,V(x,y,z),V(*axis))

def ring(ro,ri,h,x,y,z,axis=(0,0,1)):
    return cy(ro,h,x,y,z,axis).cut(cy(ri,h,x,y,z,axis))

def cable(points,r):
    segments=[]
    for i,(a,b) in enumerate(zip(points[:-1],points[1:])):
        v,w=V(*a),V(*b)
        segments.append(Part.makeCylinder(r,(w-v).Length,v,w-v))
        if i: segments.append(Part.makeSphere(r,v))
    shape=segments[0]
    for item in segments[1:]:
        shape=shape.fuse(item)
    return shape.removeSplitter()

def add(id, label, group, color, shape, explode=(0,0,0), solid=True):
    assert shape.isValid() and shape.Volume>1e-6,(id,"invalid shape")
    fp=doc.addObject("Part::Feature",id)
    fp.Label=label
    fp.Shape=shape
    rows.append(dict(id=id,label=label,group=group,color=color,object=fp,shape=shape,explode=explode,solid=solid))

deck=box(-115,-55,59,230,110,5)
for x,y in [(-100,-13),(-100,13),(-79,-13),(-79,13),(-7,30),(-7,45),(7,30),(7,45),
             (-7,-30),(-7,-45),(7,-30),(7,-45),(76,-33),(76,33),(94,-33),(94,33)]:
    deck=deck.cut(cy(1.7,7,x,y,58))
add("deck","01 · 底盘板","base",0x2b6a56,deck)
for s,ch,cn in [(1,"L","左"),(-1,"R","右")]:
    axis=(0,s,0)
    g_y=25 if s>0 else -54
    shell=box(-17,g_y,23,34,29,24)
    motor=cy(11,16,0,s*25,35,(0,-s,0))
    add("motor"+ch,f"02 · {cn}减速电机占位","drive",0x72859a,shell.fuse(motor).removeSplitter(),(0,s*11,-10))
    wall_y=54 if s>0 else -57
    first=box(-23,wall_y,17,46,3,39)
    lip=box(-23,29 if s>0 else -54,55,46,28,4)
    mount=first.fuse(lip).removeSplitter().cut(cy(5.5,4,0,s*53.5,35,axis))
    add("bracket"+ch,f"03 · {cn}电机托架","drive",0xc99a56,mount,(0,s*22,-5))
    add("shaft"+ch,f"04 · {cn}输出轴 Ø6 示意","drive",0xf1c976,cy(3,24,0,s*54,35,axis),(0,s*34,0))
    add("hub"+ch,f"05 · {cn}轮毂适配件","drive",0x879cac,ring(12,3.2,20,0,s*60,35,axis),(0,s*53,1))
    add("wheel"+ch,f"06 · {cn}轮胎 Ø70","drive",0x26333b,ring(35,12,23,0,s*58.5,35,axis),(0,s*76,0))
    chamfer_post_y=33*s
    add("dockpost"+ch,f"08 · {cn}手机托支撑","phone",0x619d80,box(72,chamfer_post_y-4,64,26,8,4),(12,0,19))
caster_plate=box(-106,-18,54,28,36,5).cut(cy(1.7,7,-100,-13,53))
caster_plate=caster_plate.cut(cy(1.7,7,-100,13,53)).cut(cy(1.7,7,-79,-13,53)).cut(cy(1.7,7,-79,13,53))
fork=cy(4.7,24,-92,0,30).fuse(box(-101,-10,28,18,20,3)).removeSplitter()
fork=fork.fuse(box(-101,-10,11,18,3,18)).fuse(box(-101,7,11,18,3,18)).removeSplitter()
add("castermount","07 · 后脚轮安装板","base",0x577e72,caster_plate,(-19,0,-20))
add("casterfork","07 · 脚轮叉架与旋转柱","base",0x789894,fork,(-25,0,-30))
add("casterwheel","07 · 后万向轮","base",0x364c51,cy(12,14,-92,-7,12,(0,1,0)),(-36,0,-48))
# Phone screen faces rear (-X); main camera sits on the opposite face and looks forwards.
shelf=box(82,-81,68,25,162,4)
bumper=box(101,-81,72,5,162,10)
add("dock","08 · 手机托底与下挡边","phone",0x3d8468,shelf.fuse(bumper).removeSplitter(),(8,0,26))
for s,ch,cn in [(1,"L","左"),(-1,"R","右")]:
    y=s*78 if s>0 else s*82
    sideclip=box(87,y,72,14,4,23)
    add("clip"+ch,f"09 · {cn}软垫夹臂占位","phone",0x69a98b,sideclip,(15,s*21,39))
add("phone","10 · 横装手机包络 156×74×9","phone",0x40546a,box(91,-78,72,9,156,74),(17,0,74))
add("screen","10 · 屏幕朝后","phone",0x779bb5,box(90.6,-72,78,.4,144,62),(17,0,74))
add("camera","10 · 后摄像头朝车前","phone",0xe1b966,cy(7,.8,100,-59,128,(1,0,0)),(17,0,74))
add("battery","11 · 独立动力电池占位","power",0x3f8193,box(-73,-21,64,64,42,20),(-63,0,29))
add("controller","12 · USB 执行板及电机驱动占位","power",0x335d68,box(9,-27,69,51,54,5),(-14,0,45))
for i,(x,y) in enumerate([(13,22),(13,-22),(56,22),(56,-22)]):
    add("stand"+str(i+1),"12 · 驱动板绝缘柱","power",0x819a93,cy(2.6,5,x,y,64),(-14,0,45))
add("switch","13 · 动力开关与保护占位","power",0xbd7048,box(-109,-14,64,22,28,14),(-78,0,26))
add("strain","14 · USB 插头与应力释放","wiring",0x468bc5,box(92,82,102,7,8,5),(13,0,20))
add("usb","14 · USB 数据线（蓝）","wiring",0x54a8e5,
    cable([(95.5,90,104.5),(95.5,105,104.5),(77,104,102),(63,84,100),(60,47,93),(53,32,83),(49,28,72)],1.55),(0,0,22),False)
add("supply","15 · 电池与开关动力线（橙）","wiring",0xe68e3a,
    cable([(-72,0,77),(-79,0,80),(-86,3,77),(-91,18,74),(-71,33,72),(-27,35,69),(8,35,70),(18,28,71)],1.40),(0,0,14),False)
for s,ch,cn in [(1,"L","左"),(-1,"R","右")]:
    add("motorWire"+ch,f"16 · {cn}电机动力支路（橙）","wiring",0xdc7541,
        cable([(31,s*28,71),(29,s*42,71),(29,s*53,70),(27,s*56,56),(23,s*54,47),(18,s*47,35)],1.20),(0,s*15,11),False)

doc.recompute()
step=a.output/"phonebot-chassis-review.step"
Part.export([r["object"] for r in rows],str(step))
roundtrip=Part.Shape()
roundtrip.read(str(step))
shape_parts=sum(len(r["shape"].Solids) for r in rows)
assert len(roundtrip.Solids)==shape_parts,(len(roundtrip.Solids),shape_parts)
shapes={r["id"]:r["shape"] for r in rows}
overlaps=[]
for u,v in itertools.combinations([r for r in rows if r["solid"]],2):
    if u["shape"].BoundBox.intersect(v["shape"].BoundBox):
        volume=u["shape"].common(v["shape"]).Volume
        if volume>.04: overlaps.append((u["id"],v["id"],round(volume,4)))
if overlaps:
    raise ValueError(f"Mechanical envelopes positively overlap: {overlaps}")
values={}
for s,ch in [(1,"L"),(-1,"R")]:
    wheel,hub,shaft=(shapes[n+ch].BoundBox for n in ("wheel","hub","shaft"))
    for axis in ("X","Z"):
        coord=lambda b:(getattr(b,axis+"Min")+getattr(b,axis+"Max"))/2
        assert abs(coord(wheel)-coord(hub))<.0001 and abs(coord(wheel)-coord(shaft))<.0001
    values[ch]={"wheel_center_from_midline_mm":round(abs((wheel.YMin+wheel.YMax)/2),3),
                "wheel_diameter_mm":round(wheel.ZLength,3),
                "bore_nominal_radial_clearance_mm":.20,
                "wheel_to_deck_static_side_clearance_mm":round((wheel.YMin-55) if s>0 else (-55-wheel.YMax),3)}
# Both housing+shaft groups remain within the wheel-side volume along the axle.
data=[]
for r in rows:
    verts,tri=r["shape"].tessellate(.22)
    data.append({**{k:r[k] for k in ("id","label","group","color","explode")},
        "vertices":[round(q,5) for v in verts for q in (v.x,v.y,v.z)],
        "triangles":[i for t in tri for i in t]})
receipt={"units":"mm","step_sha256":hashlib.sha256(step.read_bytes()).hexdigest(),
         "component_count":len(data),"step_solid_count":shape_parts,"mechanical_overlap_over_0p04mm3":overlaps,
         "wheels":values,"scope":"Concept-only static housing and wheel fit; excludes cable paths, fixings and real hardware tolerance."}
(a.output/"phonebot-chassis.json").write_text(json.dumps({"parts":data,"receipt":receipt},ensure_ascii=False,separators=(",",":"))+"\n")
(a.output/"phonebot-chassis-checks.json").write_text(json.dumps(receipt,indent=2)+"\n")
doc.saveAs(str(a.output/"phonebot-chassis.FCStd"))
print(json.dumps(receipt,indent=2))
