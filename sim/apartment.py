"""Authored 9 × 6.6 m home fixture. One geometry source for rendering and collisions."""
import math
import re

from run_home import xml as legacy_xml

HALF = (4.5, 3.3)
START = (0., -.55, math.pi/2)
# All are open-floor points; no waypoint from this map is supplied to the model.
GOALS = {
    "living": ("living room", "green", (-.82,-1.83), ".09 .65 .21"),
    "bed1": ("main bedroom", "blue", (-2.9,1.72), ".14 .37 .9"),
    "bed2": ("second bedroom", "purple", (0.,1.73), ".58 .22 .83"),
    "bed3": ("third bedroom", "yellow", (2.91,1.72), ".95 .78 .07"),
    "kitchen": ("kitchen", "orange", (3.,-1.88), ".95 .34 .09"),
    "bath": ("bathroom", "red", (-3.4,-1.88), ".89 .13 .13"),
}
# Passage center coordinates; included in topology tests.
DOORS = ((-2.93,1.),(0.,1.),(2.93,1.),(3.,-1.18),(-3.42,-1.18))
LAYOUT_CASES = {"apt-"+key:(key,None,False) for key in GOALS}
ROOMS = [
    ("主卧", -3.19, 1.38), ("次卧", -.25, 1.38), ("第三卧室", 2.72, 1.38),
    ("客厅", -.28, -1.25), ("厨房", 2.89, -1.58), ("卫生间", -3.49, -1.58),
    ("过道", -.08, .26),
]

def apartment_xml():
    # Reuse the existing chassis, actuator, wide-angle camera, floor contact and timestep.
    base=legacy_xml(False)
    base=re.sub(r'(name="floor" type="plane" size=")[^"]+',r'\g<1>4.5 3.3 .07',base,count=1)
    lo=base.index('<camera name="overview"')
    hi=base.index('      <body name="chassis"',lo)
    g=[]
    def box(name,x,y,z,a,b,c,color,group=2):
        contact='' if group==2 else ' contype="0" conaffinity="0"'
        g.append(f'<geom name="{name}" group="{group}" type="box" pos="{x} {y} {z}" size="{a} {b} {c}" rgba="{color} 1"{contact}/>')
    def horizontal(tag,y,a,b,doors=()):
        end=a
        for i,(left,right) in enumerate((*doors,(b,b))):
            if left>end: box(f"wall_{tag}_{i}",(end+left)/2,y,1.16,(left-end)/2,.065,1.16,".83 .82 .77")
            if right>left:
                box(f"header_{tag}_{i}",(left+right)/2,y,2.20,(right-left)/2,.065,.12,".83 .82 .77",3)
                box(f"threshold_{tag}_{i}",(left+right)/2,y,.003,(right-left)/2,.082,.003,".6 .48 .35",3)
            end=right
    def vertical(tag,x,a,b):
        box(f"wall_{tag}",x,(a+b)/2,1.16,.065,(b-a)/2,1.16,".83 .82 .77")
    horizontal("north",3.235,-4.5,4.5)
    horizontal("south",-3.235,-4.5,4.5)
    vertical("west",-4.435,-3.3,3.3); vertical("east",4.435,-3.3,3.3)
    horizontal("bedrooms",1.,-4.435,4.435,((-3.43,-2.43),(-.50,.50),(2.43,3.43)))
    vertical("beds1",-1.5,1.,3.235);vertical("beds2",1.5,1.,3.235)
    horizontal("bath",-1.18,-4.435,-2.30,((-3.92,-2.92),))
    vertical("bathside",-2.30,-3.235,-1.18)
    horizontal("kitchen",-1.18,2.12,4.435,((2.5,3.5),))
    vertical("kitchenside",2.12,-3.235,-1.18)
    box("ceiling",0,0,2.355,4.5,3.3,.035,".92 .91 .86",3)
    for i,x in enumerate((-3.79,-.8,2.18),1):
        # Box footprints correspond to visible furniture, not invisible barriers.
        box(f"bed_{i}_frame",x,2.24,.22,.535,.91,.22,".45 .31 .22")
        box(f"bed_{i}_duvet",x,2.24,.49,.51,.875,.08,".45 .54 .65",3)
        box(f"bed_{i}_pillow",x,2.92,.58,.32,.12,.044,".91 .88 .80",3)
        box(f"closet_{i}",x+.95,2.96,.79,.27,.24,.79,".61 .48 .38")
    box("apt_sofa_base",-.76,-2.79,.25,1.02,.35,.25,".31 .49 .41")
    box("apt_sofa_back",-.76,-3.055,.60,1.02,.115,.16,".31 .49 .41",3)
    box("apt_rug",-.60,-1.97,.004,1.44,.65,.004,".72 .68 .62",3)
    box("apt_coffee",.24,-1.96,.23,.33,.26,.23,".61 .46 .29")
    box("dining_top",1.37,-2.62,.71,.48,.35,.045,".59 .41 .27")
    for i,(x,y) in enumerate(((1,-2.88),(1.74,-2.88),(1,-2.36),(1.74,-2.36))):
        box(f"dining_leg_{i}",x,y,.34,.043,.043,.34,".52 .36 .25")
    box("kitchen_tile",3.29,-2.19,.002,1.08,.99,.002,".77 .75 .68",3)
    box("kitchen_counter",3.30,-2.95,.45,1.04,.26,.45,".70 .66 .60")
    box("kitchen_stone",3.30,-2.95,.925,1.05,.272,.027,".86 .84 .74",3)
    box("kitchen_sink",3.08,-2.95,.955,.292,.15,.012,".31 .38 .41",3)
    box("kitchen_stove",3.77,-2.95,.955,.277,.159,.012,".12 .13 .14",3)
    box("bath_tile",-3.37,-2.19,.002,1.018,.99,.002,".77 .81 .82",3)
    box("bath_shower",-4.04,-2.81,.09,.325,.33,.09,".78 .86 .85")
    box("bath_toilet",-3.27,-2.94,.22,.22,.24,.22,".90 .92 .91")
    box("bath_tank",-3.27,-3.10,.48,.227,.10,.22,".90 .92 .91")
    box("bath_vanity",-2.63,-2.82,.40,.25,.38,.40,".74 .83 .83")
    box("bath_basin",-2.63,-2.82,.827,.26,.39,.036,".89 .94 .93",3)
    for key,(_,_,(x,y),color) in GOALS.items():
        g.append(f'<geom name="goal_{key}" type="cylinder" pos="{x} {y} .012" size=".153 .003" contype="0" conaffinity="0" rgba="{color} 1"/>')
    return base[:lo]+"\n".join(g)+"\n"+base[hi:]
