"""Measure floor pixels using geometry labels, at identical poses on both lenses."""
import argparse
import json
import math
from pathlib import Path
from statistics import mean
import numpy as np
import mujoco as mj
from run_home import PHONE_RES, PHONE_HFOV, PHONE_VFOV, PHONE_PITCH, xml


def measure(frames, times, wide):
    width,height=PHONE_RES if wide else (256,192)
    model=mj.MjModel.from_xml_string(xml(False,wide=wide))
    d=mj.MjData(model)
    geom_ids=[model.geom(k).id for k in ("floor","rug","kitchen_tile","goal_sofa","goal_table")]
    result=[]
    scene_option=mj.MjvOption();scene_option.geomgroup[3]=int(wide)
    with mj.Renderer(model,width=width,height=height) as renderer:
        renderer.enable_segmentation_rendering()
        for t in times:
            f=min(frames,key=lambda f:abs(f["t"]-t))
            d.qpos[:7]=[f["x"],f["y"],.036,math.cos(f["yaw"]/2),0.,0.,math.sin(f["yaw"]/2)]
            mj.mj_forward(model,d)
            renderer.update_scene(d,camera="phone",scene_option=scene_option)
            seg=renderer.render()
            floor=(seg[:,:,1]==int(mj.mjtObj.mjOBJ_GEOM)) & np.isin(seg[:,:,0],geom_ids)
            result.append(round(100*float(floor.mean()),2))
    return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("record",type=Path);p.add_argument("report",type=Path)
    a=p.parse_args()
    r=json.loads(a.record.read_text()); times=[0.,2.,5.,8.,11.,14.]
    old=measure(r["frames"],times,False);new=measure(r["frames"],times,True)
    obj=dict(equal_pose_samples_seconds=times,original_floor_percent=old,ultrawide_floor_percent=new,
             mean_original_floor_percent=round(mean(old),1),mean_ultrawide_floor_percent=round(mean(new),1),
             horizontal_fov_deg=PHONE_HFOV,vertical_fov_deg=round(PHONE_VFOV,1),pitch_deg=PHONE_PITCH,
             comparison_note="Fixed simulated pose, physical floor and rug pixel coverage from geometry IDs. Wide mode also models full-height indoor walls. Not physical Realme lens calibration.")
    a.report.write_text(json.dumps(obj,indent=2)+"\n")
    print(json.dumps(obj))
    raise SystemExit(mean(new)>=mean(old) or sum(n<o for n,o in zip(new,old))<5)
