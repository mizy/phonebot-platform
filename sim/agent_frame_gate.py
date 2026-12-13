"""Local reference contract for nano-agent's future per-request camera adapter.

Does not call a model, export frames, or issue motion. All times share one
monotonic clock. Sensor freshness and motor reflex stay independent.
"""
from dataclasses import dataclass
from math import isfinite


class FrameUnavailable(ValueError):
    """No usable current onboard frame; the model request must not be sent."""


@dataclass(frozen=True)
class CameraFrame:
    seq: int
    captured_at_ms: float
    jpeg: bytes


@dataclass(frozen=True)
class VisualTurn:
    text: str
    frame: CameraFrame
    age_ms: float


class LiveFrameGate:
    MAX_AGE_MS = 500.
    MAX_JPEG_BYTES = 512 * 1024

    def __init__(self):
        self._frame = None

    def receive(self, frame):
        if (type(frame.seq) is not int or frame.seq < 0 or not isfinite(frame.captured_at_ms)
                or frame.captured_at_ms < 0 or not isinstance(frame.jpeg, bytes)
                or not 4 <= len(frame.jpeg) <= self.MAX_JPEG_BYTES
                or not frame.jpeg.startswith(b"\xff\xd8") or not frame.jpeg.endswith(b"\xff\xd9")):
            return False
        # The camera encoder promises decoded pixel validity. This gate checks
        # only the envelope so corrupt/missing payload isn't silently stripped.
        if self._frame is not None and (frame.seq <= self._frame.seq or
                                        frame.captured_at_ms <= self._frame.captured_at_ms):
            return False
        self._frame = frame
        return True

    def invalidate(self):
        self._frame = None

    def prepare(self, text, *, now_ms):
        """Run immediately before each model request, including tool results."""
        if self._frame is None or not isfinite(now_ms):
            raise FrameUnavailable("camera_unavailable")
        age_ms = now_ms - self._frame.captured_at_ms
        if not 0 <= age_ms <= self.MAX_AGE_MS:
            raise FrameUnavailable("camera_frame_stale")
        return VisualTurn(text=text,frame=self._frame,age_ms=age_ms)
