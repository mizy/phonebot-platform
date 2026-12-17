import binascii
from pathlib import Path
import json
import sys
import time
import unittest

try:
    import mujoco
    import websockets
except ImportError as exc:
    raise unittest.SkipTest(f'Install sim/requirements.txt and websockets: {exc}')
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"sim"))
from video_decision import DEADLINE, FRAME_SIZE, Simulation, decision_prompt, frame_bytes, parse_instruction, read_action, spin_instruction


class VideoDecision(unittest.TestCase):
    def test_only_complete_allowlisted_actions(self):
        self.assertEqual(read_action({"finish_reason":"stop","message":{"content":'{"action":"right"}'}}),"right")
        for action in ("reverse","move_forward",3):
            with self.assertRaises(ValueError):
                read_action({"finish_reason":"stop","message":{"content":json.dumps({"action":action})}})
        with self.assertRaises(ValueError):
            read_action({"finish_reason":"length","message":{"content":'{"action":"right"}'}})

    def test_rejects_black_and_wrong_size_frames(self):
        import base64
        import io
        from PIL import Image
        for size, color in [(FRAME_SIZE,"black"),((FRAME_SIZE[0]-1,FRAME_SIZE[1]),"red")]:
            f=io.BytesIO()
            Image.new("RGB",size,color).save(f,format="JPEG")
            with self.assertRaises(ValueError):
                frame_bytes(base64.b64encode(f.getvalue()).decode())
        good=io.BytesIO();Image.new("RGB",FRAME_SIZE,"red").save(good,format="JPEG")
        self.assertEqual(frame_bytes(base64.b64encode(good.getvalue()).decode()),good.getvalue())
        with self.assertRaises(binascii.Error):
            frame_bytes("not an image!?")

    def test_text_reaches_model_without_dropdown_override(self):
        cmd, goal=parse_instruction(" 向左转 ")
        self.assertEqual((cmd,goal),("向左转",None))
        self.assertIn(cmd,decision_prompt("living",cmd))
        self.assertNotIn("green",decision_prompt("living",cmd))
        cmd,goal=parse_instruction("请去厨房。")
        self.assertEqual(goal,"kitchen")
        self.assertIn(cmd,decision_prompt(goal,cmd,navigate_text=True))
        self.assertIn("orange",decision_prompt(goal,cmd,navigate_text=True))
        for bad in (None,13,"x"*241,"a\nb"):
            with self.assertRaises(ValueError):
                parse_instruction(bad)

    def test_room_object_search_uses_landmark_without_false_arrival(self):
        instruction,goal=parse_instruction("去客厅茶几")
        self.assertIsNone(goal)
        prompt=decision_prompt("replica-window",instruction)
        self.assertIn("green",prompt)
        self.assertIn(instruction,prompt)
        self.assertNotIn("orange",prompt)
        self.assertNotIn("green",decision_prompt("replica-living","去厨房餐桌"))
        self.assertNotIn("green",decision_prompt("replica-living","找茶几"))

    def test_spin_completes_from_measured_yaw_even_crossing_wrap(self):
        import math
        self.assertEqual(spin_instruction("转圈"),"either")
        self.assertEqual(spin_instruction("顺时针原地转一圈"),"right")
        self.assertEqual(spin_instruction("向左转一圈"),"left")
        self.assertIsNone(spin_instruction("向左转"))
        for side in ("right","left"):
            sim=Simulation("apt-living")
            origin=sim.pose()
            self.assertEqual(len(sim.scan_poses()),4)
            self.assertEqual(sim.pose(),origin)
            total=0.
            sign=1 if side=="left" else -1
            for _ in range(80):
                heading=sim.heading()
                r=sim.execute(side,spin_remaining=2*math.pi-total)
                self.assertFalse(r["contact"])
                total+=sign*math.remainder(r["yaw"]-heading,2*math.pi)
                if abs(math.degrees(total)-360)<1.5 and abs(sim.d.qvel[5])<.06:break
            self.assertAlmostEqual(math.degrees(total),360,delta=1.5)
            self.assertLess(abs(sim.d.qvel[5]),.06)

    def test_distance_request_does_not_override_near_obstacle(self):
        sim=Simulation("home-obstacle")
        for _ in range(35):
            row=sim.execute("forward",travel_remaining=.8)
            if row["reason"]: break
        self.assertEqual(row["reason"],"near_obstacle")
        self.assertEqual(row["executed"],"stop")
        self.assertFalse(row["contact"])

    def test_spin_stops_if_visual_frame_is_unavailable(self):
        sim=Simulation("apt-living")
        start=sim.heading()
        row=sim.execute("right",spin_remaining=6.28,fault="camera_missing")
        self.assertEqual(row["executed"],"stop")
        self.assertEqual(row["reason"],"camera_missing")
        self.assertAlmostEqual(start,row["yaw"],places=4)

    def test_stale_and_foreign_frames(self):
        sim=Simulation("home-sofa")
        req=sim.issue()
        with self.assertRaisesRegex(ValueError,"foreign"):
            sim.valid(dict(req,mission="wrong",image=""))
        sim.request_ns=time.monotonic_ns()-int((DEADLINE+1)*1e9)
        with self.assertRaisesRegex(ValueError,"expired"):
            sim.valid(dict(req,image=""))

    def test_motion_updates_sim_but_fault_latches(self):
        sim=Simulation("home-drop")
        row=sim.execute("forward")
        self.assertEqual(row["executed"],"forward")
        self.assertGreater(row["delta_m"],.001)
        self.assertEqual(sim.execute("left",fault="camera_missing")["executed"],"stop")
        again=sim.execute("right")
        self.assertEqual(again["reason"],"camera_missing")
        self.assertEqual(again["executed"],"stop")

    def test_shadow_records_but_does_not_execute(self):
        row=Simulation("home-table").execute("right",shadow=True)
        self.assertEqual((row["candidate"],row["executed"],row["reason"]),("right","stop","shadow"))


class ApartmentPlacement(unittest.TestCase):
    def test_front_doorway_and_wall(self):
        from apartment import START
        sim=Simulation("apt-bed2")
        for _ in range(22):
            self.assertTrue(sim.jog("forward"))
        self.assertGreater(sim.spawn[1],1.15)
        restart=Simulation("apt-bed2",sim.spawn)
        self.assertEqual(restart.spawn,sim.spawn)
        self.assertEqual(restart.pose()["camera_pos"],sim.pose()["camera_pos"])
        self.assertEqual(restart.pose()["camera_mat"],sim.pose()["camera_mat"])
        self.assertEqual(restart.issue()["pose"]["time"],0.)
        blocked=Simulation("apt-living",[.95,.5,START[2]])
        for _ in range(25):
            blocked.jog("forward")
        self.assertLess(blocked.spawn[1],.79)
        self.assertFalse(blocked.jog("forward"))
        self.assertEqual(blocked.d.ctrl.tolist(),[0.,0.])
        with self.assertRaises(ValueError):
            Simulation("apt-bed2",[.95,1.,START[2]])
        for junk in ([float("nan"),0,0],[0,0,True],[0,0]):
            with self.assertRaises(ValueError):
                sim.validate_spawn(junk)

    def test_corridors_connect_all_six_destinations(self):
        from collections import deque
        from apartment import GOALS, HALF, START
        sim=Simulation("apt-living")
        seen=set()
        seed=tuple(round(v/.1) for v in START[:2])
        q=deque([seed])
        while q:
            x,y=q.popleft()
            if (x,y) in seen: continue
            try: sim.validate_spawn([x*.1,y*.1,0.])
            except ValueError: continue
            seen.add((x,y))
            for dx,dy in ((0,1),(0,-1),(1,0),(-1,0)):
                q.append((x+dx,y+dy))
        for name,(_,_,(x,y),_) in GOALS.items():
            self.assertIn((round(x/.1),round(y/.1)),seen,name)
        self.assertEqual(sim.half,HALF)


class MissionLoop(unittest.IsolatedAsyncioTestCase):
    async def drive(self, instruction, actions, spawn=None):
        import tempfile
        from unittest.mock import AsyncMock, patch
        import video_decision as vd

        class Renderer:
            state=vd.State.OPEN
            packets=[]

            async def send(self, data):
                self.packets.append(json.loads(data))

            async def recv(self):
                msg=self.packets[-1]
                if msg["type"]=="scene":
                    return '{"type":"ready"}'
                return json.dumps(dict(msg,type="scan_result" if msg["type"]=="scan" else "frame",
                                       image=str(msg.get("frame_id",0))))

        ws=Renderer()
        proposals=[dict(action=a,angle_deg=15 if a in ("left","right") else 0,
                        distance_m=.04 if a=="forward" else 0) for a in actions]
        model=AsyncMock(side_effect=proposals)
        with (tempfile.TemporaryDirectory() as temp,
              patch.object(vd,"LOG",Path(temp)/"run.json"),
              patch.object(vd.RUNTIME_MODEL,"load",AsyncMock()),
              patch.object(vd,"frame_bytes",str.encode),
              patch.object(vd,"infer_until_close",model)):
            await vd.run_session(ws,dict(case="apt-living",model="minicpm",lighting="daylight",
                                         shadow=False,instruction=instruction,spawn=spawn))
        self.assertEqual(ws.packets[-1]["type"],"ended")
        for call in model.await_args_list:
            self.assertEqual(call.args[4],instruction)
        return ws.packets[-1]["reason"],model.await_args_list

    async def test_free_text_continues_after_turn_and_hold(self):
        reason,calls=await self.drive("先观察走廊再绕开家具",["left","hold","forward","stop"])
        self.assertEqual(reason,"model_stop")
        self.assertEqual(len(calls),4)
        self.assertNotEqual(calls[0].args[2][-1],calls[1].args[2][-1])

    async def test_bounded_wait_and_rotation(self):
        for actions,expected in [(["hold"]*3,"repeated_hold"),(["left","right"]*4,"repeated_turns")]:
            reason,_=await self.drive("找空地",actions)
            self.assertEqual(reason,expected)

    async def test_only_measured_goal_can_confirm_stop(self):
        from apartment import GOALS
        task="穿过走廊，绕过沙发，到客厅入口停下"
        self.assertEqual(parse_instruction(task)[1],"living")
        self.assertIsNone(parse_instruction("去客厅看看再找沙发")[1])
        goal=[*GOALS["living"][2],0.]
        self.assertEqual((await self.drive(task,["stop"]))[0],"model_stop")
        self.assertEqual((await self.drive(task,["stop"],goal))[0],"arrived")
        self.assertEqual((await self.drive("找沙发",["stop"],goal))[0],"model_stop")
        self.assertEqual((await self.drive("左转60°",["stop"],goal))[0],"model_stop")
