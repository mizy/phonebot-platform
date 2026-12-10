"""Project the assembly's actual CAD tessellation into its three orthographic views."""
import argparse
import json
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("assets",type=Path)
a=p.parse_args()
parts=json.loads((a.assets/"phonebot-chassis.json").read_text())["parts"]
views=[
 ("俯视 · 从 +Z 看", (0,1,2), (1,-1,1)),
 ("侧视 · 从 −Y 看", (0,2,1), (1,-1,-1)),
 ("前视 · 从 +X 看", (1,2,0), (1,-1,1)),
]
out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 954 325" role="img" aria-label="手机车 CAD 三视图，单位毫米">','<rect width="954" height="325" fill="#f3f6ee"/>','<g font-family="sans-serif" fill="#284d42" font-size="13">']
def shade(color,s):
    return "#"+"".join(f"{round((color>>k&255)*s):02x}" for k in (16,8,0))
for j,(title,idx,sign) in enumerate(views):
    projected=[]
    for part in parts:
        v=part["vertices"]; t=part["triangles"]
        vertices=list(zip(v[::3],v[1::3],v[2::3]))
        color=part["color"]
        def screen(e):
            u,w,d=[e[i]*s for i,s in zip(idx,sign)]
            return (158+j*318+u*1.12, (151 if j==0 else 235)+w*1.12,d)
        for k in range(0,len(t),3):
            q=[screen(vertices[i]) for i in t[k:k+3]]
            az=(q[1][0]-q[0][0])*(q[2][1]-q[0][1])-(q[1][1]-q[0][1])*(q[2][0]-q[0][0])
            if abs(az)<.001: continue
            proj=" ".join(f"{x:.2f},{y:.2f}" for x,y,_ in q)
            projected.append((sum(z for _,_,z in q)/3,proj,shade(color,.95 if az<0 else .90)))
    out.append(f'<text x="{21+j*318}" y="27" font-weight="bold">{title}</text>')
    out.extend(f'<polygon points="{q}" fill="{c}" stroke="{c}" stroke-width=".25"/>' for _,q,c in sorted(projected))
    if j<2: out.append(f'<path d="M{317+j*318} 10V291" stroke="#d5e0d2"/>')
out += ['<path d="M23 291H135m-112-5v10m112-10v10" fill="none" stroke="#284d42" stroke-width="1.3"/>',
        '<text x="23" y="312">100 mm · 同比例</text>',
        '<text x="495" y="311">绿色：底盘／手机托 · 蓝线：USB · 橙线：动力</text>',
        '</g></svg>']
(a.assets/"phonebot-chassis-views.svg").write_text("\n".join(out)+"\n")
