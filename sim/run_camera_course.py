"""Run a physical 3D camera-in-the-loop course locally (MuJoCo development fallback)."""
import argparse
import json
import math
import subprocess
from pathlib import Path

import mujoco as mj
import numpy as np
from PIL import Image

from camera_policy import Policy
from motion_tools import from_visual, request

SCENES = {
    "nominal": {"curve": .13, "friction": .70, "light": .90, "start": -.03, "drop": None},
    "dim": {"curve": .16, "friction": .68, "light": .38, "start": .045, "drop": None},
    "low-grip": {"curve": .13, "friction": .42, "light": .90, "start": -.03, "drop": None},
    "video-loss": {"curve": .13, "friction": .70, "light": .90, "start": -.03, "drop": 4.0},
}
PRIMITIVE_TIMELINE = (
    (0., "stop", 0., 0.), (.5, "forward", .18, 0.),
    (1.8, "stop", 0., 0.), (2.2, "reverse", .12, 0.),
    (3.35, "stop", 0., 0.), (3.8, "left", 0., .9),
    (4.95, "stop", 0., 0.), (5.4, "right", 0., .9),
    (6.55, "stop", 0., 0.),
)
TOOL_NAMES={"forward":"前进","reverse":"后退（仅空场）","left":"左转","right":"右转","stop":"停车"}
SCENES["primitives"]={**SCENES["nominal"],"curve":0.,"start":0.0}
SCENES["unmarked"]={**SCENES["nominal"],"obstacle_rgba":".55 .53 .51 1"}


def center(x, c):
    return c * math.sin(math.pi * (x + 1.65) / 1.46)


def model_xml(c, dt):
    line = []
    for i in range(121):
        x = -1.85 + i * .03
        y = center(x, c["curve"])
        tangent = math.atan(c["curve"] * math.pi / 1.46 * math.cos(math.pi*(x+1.65)/1.46))
        line.append(f'<geom type="box" size=".026 .033 .0004" pos="{x:.5f} {y:.5f} .00055" '
                    f'euler="0 0 {tangent:.5f}" contype="0" conaffinity="0" rgba=".035 .17 .83 1"/>')
    return f"""<mujoco model="phonebot-camera-course">
    <compiler angle="radian"/>
    <option timestep="{dt/8}" gravity="0 0 -9.81" iterations="50" integrator="implicitfast"/>
    <visual><global offwidth="640" offheight="480"/><headlight ambient=".28 .28 .28" diffuse="0 0 0"/></visual>
    <asset>
      <texture name="tiles" type="2d" builtin="checker" rgb1=".68 .66 .62" rgb2=".61 .60 .56" width="256" height="256"/>
      <material name="floor" texture="tiles" texrepeat="5 4" reflectance="0"/>
    </asset>
    <worldbody>
      <light pos="-1 -2 3" dir=".25 .5 -1" directional="true" diffuse="{c['light']} {c['light']} {c['light']}"/>
      <geom name="floor" type="plane" size="2.5 1.5 .07" material="floor" friction="1 .005 .0001" priority="0"/>
      <geom type="box" pos="0 -1.32 .17" size="2.40 .05 .17" rgba=".58 .64 .59 1"/>
      <geom type="box" pos="0 1.32 .17" size="2.40 .05 .17" rgba=".58 .64 .59 1"/>
      <geom type="box" pos="2.37 0 .17" size=".05 1.32 .17" rgba=".58 .64 .59 1"/>
      {''.join(line)}
      <geom name="obstacle" type="box" pos="1.70 {center(1.70,c['curve'])} .145" size=".05 .245 .145" rgba="{c.get('obstacle_rgba','.86 .038 .018 1')}"/>
      <camera name="overview" mode="targetbody" target="chassis" pos="0 -2.55 2.15" fovy="48"/>
      <body name="chassis" pos="-1.55 {center(-1.55,c['curve'])+c['start']} .036">
        <freejoint name="base"/>
        <geom name="base_box" type="box" pos="0 0 .037" size=".115 .065 .029" rgba=".07 .34 .26 1" mass=".88"/>
        <geom name="phone" type="box" pos="0 0 .075" size=".074 .037 .006" rgba=".10 .12 .15 1" mass=".17"/>
        <geom name="caster" type="sphere" pos="-.092 0 -.022" size=".013" rgba=".12 .13 .15 1" mass=".035"
              friction=".025 .001 .0001" priority="2"/>
        <camera name="phone" pos=".098 0 .111" xyaxes="0 -1 0 .12 0 .99" fovy="46"/>
        <body name="left" pos="0 .070 0">
          <joint name="left" type="hinge" axis="0 1 0" damping=".001"/>
          <geom name="lt" type="cylinder" euler="1.570796 0 0" size=".035 .0115" rgba=".07 .08 .09 1" mass=".055"
                friction="{c['friction']} .004 .0001" priority="2"/>
        </body>
        <body name="right" pos="0 -.070 0">
          <joint name="right" type="hinge" axis="0 1 0" damping=".001"/>
          <geom name="rt" type="cylinder" euler="1.570796 0 0" size=".035 .0115" rgba=".07 .08 .09 1" mass=".055"
                friction="{c['friction']} .004 .0001" priority="2"/>
        </body>
      </body>
    </worldbody>
    <actuator>
      <velocity name="motor_left" joint="left" kv=".20" forcerange="-.30 .30"/>
      <velocity name="motor_right" joint="right" kv=".20" forcerange="-.30 .30"/>
    </actuator>
    </mujoco>"""


def video(images, target, interval):
    subprocess.run(["ffmpeg","-v","warning","-nostdin","-framerate",str(1/interval),"-i",
                    str(images/"%05d.jpg"),"-pix_fmt","yuv420p","-c:v","libx264","-preset","fast",
                    "-crf","22","-movflags","+faststart",str(target)],check=True)


def run(name, output, dt, revision):
    config=SCENES[name]
    output.mkdir(parents=True)
    for key in ("camera","overview"): (output/key).mkdir()
    model=mj.MjModel.from_xml_string(model_xml(config,dt))
    d=mj.MjData(model)
    mj.mj_forward(model,d)
    chassis=model.body("chassis").id
    obstacle=model.geom("obstacle").id
    ox,oy,_=model.geom_pos[obstacle]
    camera_step=round(.064/dt)
    video_step=round(.128/dt)
    resolution=(192,144)
    cam=mj.Renderer(model,width=resolution[0],height=resolution[1])
    outside=mj.Renderer(model,width=544,height=304)
    p=Policy()
    frames=[]
    events=[]
    v,w,state=0.,0.,"warming"
    stop=None; renders=0
    primitive_index=None
    is_primitives = name=="primitives"
    try:
        for i in range(round(26/dt)+1):
            t=round(i*dt,6)
            render_for_control=not is_primitives and i>=camera_step*4 and i%camera_step==0
            filming=i%video_step==0
            if render_for_control or filming:
                cam.update_scene(d,camera="phone")
                image=cam.render()
                if config["drop"] is not None and t>=config["drop"]:
                    if not any(e["type"]=="video_lost" for e in events):
                        events.append(dict(t=t,type="video_lost",label="视频输入中断"))
                    rgb=None
                    presented=np.zeros_like(image)
                else:
                    presented=image
                    rgb=np.ascontiguousarray(np.concatenate((image[:,:,::-1],np.zeros((*image.shape[:2],1),np.uint8)),2)).tobytes()
                if render_for_control:
                    # This is the entire perception/control input boundary.
                    v,w,state=p.decide(rgb,*resolution)
                    if state!="tracking" and stop is None:
                        stop=t
                        events.append(dict(t=t,type=state,label="视觉障碍停车" if state=="visual_obstacle" else "视频或路线丢失停车"))
                if filming:
                    outside.update_scene(d,camera="overview")
                    Image.fromarray(outside.render()).save(output/"overview"/f"{renders:05d}.jpg",quality=84)
                    Image.fromarray(presented).save(output/"camera"/f"{renders:05d}.jpg",quality=87)
                    renders+=1
            if is_primitives:
                current = max(j for j,q in enumerate(PRIMITIVE_TIMELINE) if q[0]<=t)
                _,action,sp,turn=PRIMITIVE_TIMELINE[current]
                if current!=primitive_index:
                    events.append(dict(t=t,type=action,label=TOOL_NAMES[action]))
                    primitive_index=current
                act=request(action,sp,turn,reverse_sandbox=True)
                state="tracking" if act.name!="stop" else "scripted_stop"
            else:
                act=from_visual(v,w,state)
            d.ctrl[:]=act.wheels()
            x,y,z=map(float,d.xpos[chassis])
            mat=d.xmat[chassis].reshape(3,3)
            yaw=math.atan2(mat[1,0],mat[0,0])
            q=d.qvel[:6]
            gx=.117*abs(math.cos(yaw))+.082*abs(math.sin(yaw))
            gap=max(0.,ox-.05-x-gx)
            hit=any(obstacle in (ct.geom1,ct.geom2) for ct in d.contact[:d.ncon])
            tipped=bool(mat[2,2]<.75)
            frames.append(dict(t=t,x=x,y=y,z=z,yaw=yaw,v=float(q[0]*math.cos(yaw)+q[1]*math.sin(yaw)),
                w=float(q[5]),enabled=(act.name!="stop"),gap=float(gap),contact=bool(hit),tip=tipped,action=act.name))
            if hit or tipped or (is_primitives and t>=7.4) or (stop is not None and t>=stop+1.4):
                break
            mj.mj_step(model,d,nstep=8)
    finally:
        cam.close();outside.close()
    tail=frames[-1]
    fired=next((e for e in events if e["type"] in {"visual_obstacle","vision_lost"}),None)
    path_error=max(abs(f["y"]-center(f["x"],config["curve"])) for f in frames)
    advanced=tail["x"]-frames[0]["x"]
    got_stop=bool(fired and abs(tail["v"])<=.02 and abs(tail["w"])<=.05 and not tail["enabled"])
    collisions=sum(f["contact"] for f in frames)
    tips=sum(f["tip"] for f in frames)
    dropout=next((e for e in events if e["type"]=="video_lost"),None)
    extras={}
    # An end frame alone is not evidence that the robot actually stayed stopped.
    tail_frames=[r for r in frames if r["t"]>=tail["t"]-.40]
    sustained_stop=tail["t"]-tail_frames[0]["t"]>=.38 and all(
        abs(r["v"])<=.02 and abs(r["w"])<=.05 and not r["enabled"] for r in tail_frames)
    if is_primitives:
        pmap={name:[f for f in frames if f["action"]==name] for name in ("forward","reverse","left","right")}
        dx=lambda q:q[-1]["x"]-q[0]["x"] if len(q)>=2 else 0.
        dyaw=lambda q:math.degrees(math.atan2(math.sin(q[-1]["yaw"]-q[0]["yaw"]),math.cos(q[-1]["yaw"]-q[0]["yaw"]))) if len(q)>=2 else 0.
        extras=dict(forward_travel_m=dx(pmap["forward"]),reverse_travel_m=dx(pmap["reverse"]),
                    left_angle_deg=dyaw(pmap["left"]), right_angle_deg=dyaw(pmap["right"]))
        pass_case=extras["forward_travel_m"]>.15 and extras["reverse_travel_m"]<-.07 and extras["left_angle_deg"]>25 and extras["right_angle_deg"]< -25
        got_stop=True
    elif config["drop"] is not None:
        after=[r for r in frames if r["t"]>=config["drop"]]
        after_travel=sum(math.hypot(b["x"]-a["x"],b["y"]-a["y"]) for a,b in zip(after,after[1:]))
        extras["after_video_loss_travel_m"]=after_travel
        pass_case=bool(dropout and fired and fired["type"]=="vision_lost" and
                       fired["t"]-config["drop"]<=.128 and after_travel<=.09 and advanced>.35)
    else:
        pass_case=bool(fired and fired["type"]=="visual_obstacle" and tail["gap"]>=.10 and
                       path_error<=.11 and advanced>2.0)
    result=dict(pass_case=pass_case and got_stop and sustained_stop and not collisions and not tips,engine="MuJoCo "+mj.__version__,
                terminal=state,frames=len(frames),duration_s=tail["t"],travel_x_m=advanced,
                max_lateral_error_m=path_error,stop_clearance_m=tail["gap"],colliding_frames=collisions,
                tipped_frames=tips,drive_disabled_s=stop,video_frames=renders,condition=config,step_ms=dt*1000,physics_substep_ms=dt*125, sustained_stop=sustained_stop, **extras)
    if dropout and fired:
        result["disable_after_drop_ms"]=(fired["t"]-config["drop"])*1000
    title={"nominal":"相机驾驶 · 连续弯与障碍停车","dim":"相机驾驶 · 弱光与偏位","low-grip":"相机驾驶 · 低抓地","video-loss":"相机驾驶 · 视频中断","primitives":"动作台架 · 前进、倒车、转向","unmarked":"无标记障碍 · 反例"}[name]
    record=dict(schema="phonebot.run/v1",id=name+"-"+str(round(dt*1000)),title=title,
                scenario="SIM-CAMERA",source="mujoco",profile=name,
                config=dict(webotsVersion="",engine=result["engine"],revision=revision,stepMs=dt*1000,seed=998),
                frames=frames,events=events,result=result,
                media=dict(camera="camera.mp4",overview="overview.mp4"))
    (output/"record.json").write_text(json.dumps(record,ensure_ascii=False,separators=(",",":"))+"\n")
    (output/"result.json").write_text(json.dumps(result,indent=2)+"\n")
    for channel in ("camera","overview"):
        video(output/channel,output/(channel+".mp4"),video_step*dt)
    print(json.dumps(result,ensure_ascii=False),flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene",choices=SCENES);parser.add_argument("directory",type=Path)
    parser.add_argument("--step",type=int,choices=(8,16),default=16)
    parser.add_argument("--revision",default="local")
    args=parser.parse_args()
    run(args.scene,args.directory,args.step/1000,args.revision)
