"""Furnished 3D sandbox: goal selection, neural tool proposals, independent reflex."""
import argparse
import json
import math
from pathlib import Path
from time import perf_counter_ns
import mujoco as mj
import numpy as np
from PIL import Image
from run_camera_course import model_xml,video
from motion_tools import request
from home_policy import Reflex,train,infer

# Coordinates are an authored apartment map, not produced by camera SLAM.
START=(-1.75,0.)
ROUTES={
    "sofa":[(-.65,0.),(.45,0.),(.52,.72),(.91,1.09)],
    "table":[(-.65,0.),(.45,0.),(.53,-.68),(.98,-1.1)],
}
CASES={
    "home-sofa":("sofa",None,False),
    "home-table":("table",None,False),
    "home-obstacle":("sofa",None,True),
    "home-drop":("table",4.,False),
}
# name, x, y, z, half extents and color; ignore visual-only pieces in ray casts.
FURNITURE=[
    ("north_wall",0,2.03,.44,2.45,.055,.44,".79 .80 .73"),
    ("south_wall",0,-2.03,.44,2.45,.055,.44,".76 .78 .73"),
    ("east_wall",2.40,0,.44,.055,2.0,.44,".78 .81 .74"),
    ("west_wall",-2.40,0,.44,.055,2.0,.44,".75 .78 .72"),
    ("divider",-.75,1.06,.40,.07,.66,.40,".81 .82 .76"),
    ("sofa_base",1.43,1.68,.21,.66,.27,.15,".33 .53 .47"),
    ("sofa_back",1.43,1.89,.46,.66,.069,.18,".27 .45 .40"),
    ("sofa_arm1",.807,1.68,.40,.071,.28,.11,".27 .45 .40"),
    ("sofa_arm2",2.05,1.68,.40,.071,.28,.11,".27 .45 .40"),
    ("cabinet",-1.65,-1.51,.44,.58,.31,.44,".54 .35 .22"),
    ("coffee_table",-1.46,1.14,.35,.37,.25,.033,".68 .47 .32"),
    ("meal_table",1.62,-1.17,.69,.39,.34,.04,".60 .37 .24"),
    *[(f"table_leg{i}",1.62+dx,-1.17+dy,.32,.038,.038,.32,".48 .31 .22")
      for i,(dx,dy) in enumerate([(-.31,-.26),(-.31,.26),(.31,-.26),(.31,.26)])],
    ("chair_seat",1.62,-1.73,.39,.22,.18,.058,".54 .38 .30"),
    ("chair_back",1.62,-1.88,.61,.22,.038,.23,".54 .38 .30"),
    ("side_console",-1.70,.93,.42,.42,.14,.42,".54 .40 .30"),
]
DT=.016
PHONE_RES=(384,216)
PHONE_HFOV=106.
PHONE_PITCH=9.
PHONE_Z=.183  # world height at nominal start, an adjustable fixture assumption
PHONE_VFOV=math.degrees(2*math.atan(math.tan(math.radians(PHONE_HFOV/2))*PHONE_RES[1]/PHONE_RES[0]))

def xml(blocked, *, wide=True):
    base=model_xml(dict(curve=0,start=0,friction=.7,light=.78),DT)
    base=base[:base.index('      <geom type="box" pos="0 -1.32')] + base[base.index('      <body name="chassis"'):]
    base=base.replace('<body name="chassis" pos="-1.55 0.0 .036">','<body name="chassis" pos="-1.75 0 .036">')
    base=base.replace('builtin="checker" rgb1=".68 .66 .62" rgb2=".61 .60 .56"', 'builtin="checker" rgb1=".69 .62 .52" rgb2=".65 .58 .49"')
    if wide:
        pitch=math.radians(PHONE_PITCH)
        # Camera forward is negative local Z; positive pitch aims above horizon.
        replacement=f'<camera name="phone" pos=".098 0 {PHONE_Z-.036:.4f}" xyaxes="0 -1 0 {-math.sin(pitch):.8f} 0 {math.cos(pitch):.8f}" fovy="{PHONE_VFOV:.6f}"/>'
        base=base.replace('<camera name="phone" pos=".098 0 .111" xyaxes="0 -1 0 .12 0 .99" fovy="46"/>',replacement)
    addons=['<camera name="overview" pos="0 -4.3 6.6" xyaxes="1 0 0 0 .85 .52" fovy="46"/>']
    for name,x,y,z,l,w,h,color in FURNITURE+([("package",-.03,0,.18,.13,.17,.18,".58 .52 .44")] if blocked else []):
        addons.append(f'<geom group="2" name="{name}" type="box" pos="{x} {y} {z}" size="{l} {w} {h}" rgba="{color} 1"/>')
    if wide:
        for name,x,y,z,l,w,h,color in FURNITURE:
            if name.endswith("_wall"):
                # Upper walls are visible only in the onboard camera, not the
                # dollhouse overview or either physical/contact safety channel.
                addons.append(f'<geom group="3" name="{name}_upper" type="box" pos="{x} {y} 1.56" size="{l} {w} .68" contype="0" conaffinity="0" rgba="{color} 1"/>')
        addons.append('<geom group="3" name="ceiling" type="box" pos="0 0 2.28" size="2.45 2.09 .04" contype="0" conaffinity="0" rgba=".87 .85 .79 1"/>')
        for x in (-1.2,1.2):
            addons.append(f'<light pos="{x} 0 2.00" dir="0 0 -1" castshadow="false" diffuse=".66 .64 .59" ambient=".10 .10 .09"/>')
    for name,(x,y),color in (("sofa",ROUTES["sofa"][-1],".12 .57 .39"),("table",ROUTES["table"][-1],".83 .52 .14")):
        addons.append(f'<geom name="goal_{name}" type="cylinder" pos="{x} {y} .001" size=".145 .001" contype="0" conaffinity="0" rgba="{color} 1"/>')
    for name,x,y,l,w,color in (("rug",-.06,1.29,.55,.57,".64 .68 .59"),("kitchen_tile",-1.55,-1.38,.67,.59,".76 .73 .65")):
        addons.append(f'<geom name="{name}" type="box" pos="{x} {y} .001" size="{l} {w} .001" contype="0" conaffinity="0" rgba="{color} 1"/>')
    return base.replace("      <body name=", "\n".join(addons)+"\n      <body name=",1)

def clearance(model,d,chassis,yaw):
    # Independent virtual short-range sensor; it queries obstacles, not routes or goals.
    group=np.array((0,0,1,0,0,0),dtype=np.uint8)
    position=d.xpos[chassis].copy();position[2]=.095
    a=[]
    for offset in (0,-.40,.40,-.72,.72):
        ray=np.array((math.cos(yaw+offset),math.sin(yaw+offset),0.))
        hit=mj.mj_ray(model,d,position,ray,group,1,chassis,np.zeros(1,np.int32))
        a.append(float(hit) if hit>=0 else 3.)
    return min(a)

def run(case,out,weights,held_acc,*,render=True):
    goal,drop,blocked=CASES[case];route=ROUTES[goal]
    model=mj.MjModel.from_xml_string(xml(blocked));d=mj.MjData(model);mj.mj_forward(model,d)
    chassis=model.body("chassis").id
    cam=mj.Renderer(model,width=PHONE_RES[0],height=PHONE_RES[1]) if render else None
    outside=mj.Renderer(model,width=640,height=360) if render else None
    out.mkdir(parents=True,exist_ok=True)
    for label in ("camera","overview"):
        (out/label).mkdir(exist_ok=True)
    vout=out/"overview";cout=out/"camera"
    onboard_view=mj.MjvOption();onboard_view.geomgroup[3]=1
    overview_view=mj.MjvOption();overview_view.geomgroup[3]=0
    reflex=Reflex();latency=[];frames=[];events=[];cursor=0;last=0.;index=0
    stop_at=None;last_key=None; recovered=False;sample=None; RGB=None; actual_frame=0
    names=dict(left="左转",right="右转",forward="前进",stop="停车")
    obstacle_ids={i for i in range(model.ngeom) if model.geom_group[i]==2}
    try:
        for i in range(round(31/DT)):
            t=round(i*DT,6)
            x,y,_=map(float,d.xpos[chassis]);mat=d.xmat[chassis].reshape((3,3))
            yaw=math.atan2(mat[1,0],mat[0,0])
            # A simulated localization estimate, with deterministic bounded error.
            lx=x+.009*math.sin(1.57*t); ly=y+.009*math.cos(1.32*t); heading=yaw+.016*math.sin(2.03*t)
            if i%4==0:
                missing=drop is not None and drop<=t<drop+1.4
                if not missing:
                    if render:
                        cam.update_scene(d,camera="phone",scene_option=onboard_view);RGB=cam.render()
                        if RGB.std()>=2:
                            last=t;actual_frame+=1
                    else:
                        last=t;actual_frame+=1
                else:
                    RGB=None
                if drop is not None and t>=drop+1.4 and not recovered:
                    events.append(dict(t=t,type="camera_recovered",label="视频恢复，保持停车"));recovered=True
            gx,gy=route[cursor]
            distance=math.hypot(gx-lx,gy-ly)
            if distance<.16 and cursor<len(route)-1:
                cursor+=1;gx,gy=route[cursor];distance=math.hypot(gx-lx,gy-ly)
                events.append(dict(t=t,type="waypoint",label=f"切换到路点 {cursor+1}"))
            error=math.atan2(math.sin(math.atan2(gy-ly,gx-lx)-heading),math.cos(math.atan2(gy-ly,gx-lx)-heading))
            if i%4==0 or sample is None:
                now=perf_counter_ns(); proposed,confidence=infer(weights,error,distance);latency.append((perf_counter_ns()-now)/1000)
                sample=(proposed,confidence)
            proposed,confidence=sample
            # Explicit arrival logic may end the task; it is not used to drive.
            reached=cursor==len(route)-1 and distance<.14
            gap=clearance(model,d,chassis,yaw)
            executed,reason=reflex.filter(proposed,t,last,gap)
            if reason or reached or stop_at is not None:
                if stop_at is None:
                    stop_at=t
                    events.append(dict(t=t,type=reason or "arrived",label={"obstacle_near":"近距反射停车","camera_stale":"视频超时反射停车"}.get(reason,"到达目的地")))
                executed="stop"
            if executed=="forward":
                act=request("forward", min(.24,max(.065,distance*.90)))
            elif executed in ("right","left"):
                act=request(executed, min(.15,max(.045,distance*.63)) if abs(error)<.65 else 0.,min(1.25,max(.36,abs(error)*1.9)))
            else:
                act=request("stop")
            d.ctrl[:]=act.wheels()
            key=proposed,executed,reason
            if key!=last_key:
                events.append(dict(t=t,type="tool",label=f"{names[proposed]} → {names[executed]}"));last_key=key
            contact=any(c.geom1 in obstacle_ids or c.geom2 in obstacle_ids for c in d.contact[:d.ncon])
            tip=bool(mat[2,2]<.75)
            frames.append(dict(t=t,x=x,y=y,yaw=yaw,v=float(d.qvel[0]*math.cos(yaw)+d.qvel[1]*math.sin(yaw)),w=float(d.qvel[5]),gap=gap,action=executed,proposed=proposed,confidence=confidence,reason=reason,wp=cursor,contact=bool(contact),tip=tip,enabled=executed!="stop"))
            if render and i%8==0:
                outside.update_scene(d,camera="overview",scene_option=overview_view)
                Image.fromarray(outside.render()).save(vout/f"{index:05d}.jpg",quality=86)
                image=RGB if RGB is not None else np.zeros((PHONE_RES[1],PHONE_RES[0],3),dtype=np.uint8)
                Image.fromarray(image).save(cout/f"{index:05d}.jpg",quality=86);index+=1
            if contact or tip or (stop_at is not None and t-stop_at>=1.75):
                break
            mj.mj_step(model,d,nstep=8)
    finally:
        if cam:cam.close();outside.close()
    tail=frames[-1];stopped=[r for r in frames if r["t"]>=tail["t"]-.48]
    settled=tail["t"]-stopped[0]["t"]>=.45 and all(abs(r["v"])<.02 and abs(r["w"])<.06 and not r["enabled"] for r in stopped)
    goal_gap=math.hypot(tail["x"]-route[-1][0],tail["y"]-route[-1][1])
    touched=sum(r["contact"] for r in frames);tips=sum(r["tip"] for r in frames)
    expected="camera_stale" if drop is not None else "obstacle_near" if blocked else "arrived"
    terminal=reflex.latched or ("arrived" if stop_at is not None else "timeout")
    post=[r for r in frames if stop_at is not None and r["t"]>=stop_at]
    post_distance=sum(math.hypot(b["x"]-a["x"],b["y"]-a["y"]) for a,b in zip(post,post[1:]))
    stop_delay=round((stop_at-drop)*1000,2) if drop is not None and stop_at is not None else None
    resolved=terminal==expected and (goal_gap<.16 if expected=="arrived" else stop_at is not None and post_distance<=.08)
    if drop is not None:
        resolved=resolved and recovered and stop_delay is not None and stop_delay<=160 and all(not r["enabled"] for r in post)
    if expected=="arrived":
        required="left" if goal=="sofa" else "right"
        resolved=resolved and any(r["action"]==required for r in frames)
    result=dict(pass_case=bool(resolved and not touched and not tips and settled),terminal=terminal,expected=expected,
                goal_gap_m=goal_gap,colliding_frames=touched,tipped_frames=tips,sustained_stop=settled,stop_delay_ms=stop_delay,
                post_stop_travel_m=post_distance,duration_s=tail["t"],accepted_frames=actual_frame,
                engine="MuJoCo "+mj.__version__,step_ms=16,model_period_ms=64,model_parameters=196,
                synthetic_accuracy=held_acc,host_inference_p95_us=float(np.percentile(latency,95)),rendered=render)
    record=dict(schema="phonebot.run/v1",id=case,source="mujoco",profile=case,title=case,frames=frames,events=events,result=result,
       scenario="SIM-HOME",goal=goal,route=route,furniture=[(n,x,y,l,w) for n,x,y,z,l,w,h,c in FURNITURE],
       camera_model=dict(profile="ultrawide-approximation",horizontal_fov_deg=PHONE_HFOV,vertical_fov_deg=PHONE_VFOV,
          pitch_deg=PHONE_PITCH,geometry="rectilinear",width=PHONE_RES[0],height=PHONE_RES[1]),
       media=dict(camera="camera.mp4",overview="overview.mp4"))
    (out/"record.json").write_text(json.dumps(record,ensure_ascii=False,separators=(",",":"))+"\n")
    (out/"result.json").write_text(json.dumps(result,indent=2)+"\n")
    if render:
        for label in ("camera","overview"):
            (out/(label+".mp4")).unlink(missing_ok=True)
            video(out/label,out/(label+".mp4"),8*DT)
    print(case,json.dumps(result,ensure_ascii=False),flush=True)
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("output",type=Path); p.add_argument("--case",choices=CASES);p.add_argument("--no-video",action="store_true")
    a=p.parse_args(); weights,acc=train()
    summary={name:run(name,a.output/name,weights,acc,render=not a.no_video) for name in ([a.case] if a.case else CASES)}
    (a.output/"summary.json").write_text(json.dumps(summary,indent=2)+"\n")
    raise SystemExit(any(not r["pass_case"] for r in summary.values()))
