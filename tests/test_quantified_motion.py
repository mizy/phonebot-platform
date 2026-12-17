from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"sim"))
from quantified_motion import Progress, parse_target, validate_proposal


class QuantifiedCommand(unittest.TestCase):
    def test_units_and_turn_directions(self):
        self.assertEqual(parse_target("转６０°").amount,60)
        self.assertEqual(parse_target("右转六十度").allowed,("right",))
        self.assertEqual(parse_target("逆时针原地转一圈").amount,360)
        self.assertEqual(parse_target("前进30厘米").amount,.3)
        self.assertEqual(parse_target("向前走半米").amount,.5)
        self.assertEqual(parse_target("前进200mm").amount,.2)
        self.assertIsNone(parse_target("去厨房"))
        for bad in ("转720°","前进4米","前进1毫米","转0度"):
            with self.assertRaises(ValueError): parse_target(bad)

    def test_action_must_match_quantity_and_command(self):
        target=parse_target("前进30厘米")
        self.assertEqual(validate_proposal({"action":"forward","distance_m":.3,"angle_deg":0},target)["distance_m"],.3)
        for bad in [
            {"action":"forward","distance_m":.12,"angle_deg":0},
            {"action":"forward","distance_m":.3,"angle_deg":5},
            {"action":"left","distance_m":.3,"angle_deg":0},
            {"action":"hold","distance_m":.3,"angle_deg":0},
            {"action":"forward","distance_m":True,"angle_deg":0},
            {"action":"forward","distance_m":0,"angle_deg":0},
        ]:
            with self.assertRaises(ValueError): validate_proposal(bad,target)

    def test_lateral_drift_does_not_count_as_forward(self):
        progress=Progress({"action":"forward","distance_m":.3,"angle_deg":0},(0.,0.,0.))
        progress.update((0.,.3,0.))
        self.assertEqual(progress.remaining(),.3)
        self.assertFalse(progress.complete([0]*6))
