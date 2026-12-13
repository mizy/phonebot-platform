import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"sim"))
from agent_frame_gate import CameraFrame, FrameUnavailable, LiveFrameGate

JPEG = b"\xff\xd8fixture\xff\xd9"  # envelope fixture; no real camera image

class AgentFrameGateTest(unittest.TestCase):
    def test_same_rule_for_user_and_tool_continuation(self):
        gate=LiveFrameGate()
        self.assertTrue(gate.receive(CameraFrame(11,200,JPEG)))
        self.assertEqual(gate.prepare("go to sofa",now_ms=280).frame.seq,11)
        self.assertTrue(gate.receive(CameraFrame(12,300,JPEG)))
        self.assertFalse(gate.receive(CameraFrame(11,200,JPEG)))
        self.assertFalse(gate.receive(CameraFrame(13,290,JPEG)))
        continuation=gate.prepare("tool result",now_ms=350)
        self.assertEqual((continuation.frame.seq,continuation.age_ms),(12,50))

    def test_not_allowed_to_issue_text_only_request(self):
        gate=LiveFrameGate()
        with self.assertRaisesRegex(FrameUnavailable,"camera_unavailable"):
            gate.prepare("start",now_ms=0)
        self.assertFalse(gate.receive(CameraFrame(1,100,b"")))
        self.assertTrue(gate.receive(CameraFrame(1,100,JPEG)))
        with self.assertRaisesRegex(FrameUnavailable,"camera_frame_stale"):
            gate.prepare("retry",now_ms=601)
        with self.assertRaisesRegex(FrameUnavailable,"camera_frame_stale"):
            gate.prepare("bad clock",now_ms=99)
        gate.invalidate()
        with self.assertRaisesRegex(FrameUnavailable,"camera_unavailable"):
            gate.prepare("tool result",now_ms=102)
