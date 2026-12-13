"""Run these tests with the simulation Python environment."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"sim"))
try:
    from home_policy import Reflex, infer, train
except ModuleNotFoundError as e:
    if e.name != "numpy":
        raise
    Reflex = None


@unittest.skipUnless(Reflex, "install sim/requirements.txt")
class HomePolicyTest(unittest.TestCase):
    def test_model_choices(self):
        weights,acc=train()
        self.assertEqual(sum(a.size for a in weights),196)
        self.assertGreater(acc,.94)
        for bearing,name in [(0.8,"left"),(0.0,"forward"),(-0.8,"right")]:
            self.assertEqual(infer(weights,bearing,.65)[0],name)

    def test_camera_freshness_denial_latches_on_recovery(self):
        reflex=Reflex()
        self.assertEqual(reflex.filter("forward",1,.98,1),("forward",""))
        self.assertEqual(reflex.filter("forward",1.13,1,1),("stop","camera_stale"))
        self.assertEqual(reflex.filter("left",1.14,1.14,1),("stop","camera_stale"))

    def test_sensor_and_tool_fail_closed(self):
        self.assertEqual(Reflex().filter("forward",1,1,.22),("stop","obstacle_near"))
        self.assertEqual(Reflex().filter("forward",1,1,float("nan")),("stop","obstacle_near"))
        self.assertEqual(Reflex().filter("reverse",1,1,1),("stop","invalid_tool"))
        self.assertEqual(Reflex().filter("forward",1,1.1,1),("stop","camera_stale"))
