import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"sim"))
from camera_policy import Policy, classify
from motion_tools import request, from_visual


class MotionTests(unittest.TestCase):
    def test_forward_and_reverse(self):
        self.assertTrue(all(x>0 for x in request("forward",.18).wheels()))
        self.assertEqual(request("reverse",.2).wheels(),(0.,0.))
        self.assertEqual(request("reverse",.2,reverse_sandbox=True).v,-.12)

    def test_left_right_and_stop(self):
        l=request("left",0,9)
        r=request("right",0,9)
        self.assertEqual(l.w,1.35)
        self.assertLess(l.wheels()[0],l.wheels()[1])
        self.assertGreater(r.wheels()[0],r.wheels()[1])
        self.assertEqual(from_visual(.25,1.,"vision_lost").wheels(),(0.,0.))
        with self.assertRaises(ValueError): request("forward",math.nan)

    def test_vision_classes_and_lost_video_latch(self):
        self.assertEqual(classify(39,87,210),1)
        self.assertEqual(classify(218,29,17),2)
        self.assertEqual(classify(180,179,170),0)
        p=Policy()
        self.assertEqual(p.decide(None,192,144),(0,0,"vision_lost"))
        self.assertEqual(p.decide(b"\xff"*(192*144*4),192,144),(0,0,"vision_lost"))


if __name__=="__main__":
    unittest.main()
