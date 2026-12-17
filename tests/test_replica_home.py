import math
import unittest

import replica_home
from video_decision import Simulation, decision_prompt

@unittest.skipUnless(replica_home.load(), "optional local ReplicaCAD assets not installed")
class ReplicaHomeTest(unittest.TestCase):
    def test_entry_and_boundary(self):
        sim = Simulation("replica-living")
        self.assertEqual(sim.scene()["layout"], "replica")
        self.assertEqual(sim.scene()["asset_sha256"], replica_home.load()["asset_sha256"])
        self.assertGreater(len(sim.boxes), 100)
        for _ in range(30):
            self.assertTrue(sim.jog("forward"))
        self.assertTrue(math.isclose(sim.spawn[1], sim.destination[1], abs_tol=.001))
        for _ in range(100):
            if not sim.jog("forward"):
                break
        else:
            self.fail("The sofa/wall in this direction must halt placement")
        with self.assertRaises(ValueError):
            sim.validate_spawn([4.2, 8.0, 0])
        sim.jog("reset")
        self.assertEqual(sim.spawn, sim.home_spawn)

    def test_targets_match_the_same_scene(self):
        sim = Simulation("replica-window")
        self.assertIn("orange circular floor marker", decision_prompt(sim.goal))
        self.assertTrue(sim.validate_spawn([*sim.destination, 0]))
