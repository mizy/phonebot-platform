"""Serve public-project assets and generated local footage only on loopback."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".local/camera-v1"
PORT = 8783
PUBLIC = {"/", "/index.html", "/console/style.css", "/console/replay.js",
          "/console/app.js", "/console/camera.js", "/console/camera.css", "/README.md",
          "/docs/simulation/acceptance-criteria.md", "/docs/simulation/replay-format.md"}
MIME = {".html":"text/html", ".js":"text/javascript", ".css":"text/css",
        ".md":"text/markdown", ".mjs":"text/javascript", ".png":"image/png",
        ".step":"model/step", ".FCStd":"application/octet-stream", ".json":"application/json", ".mp4":"video/mp4"}
HOME_PROPS = {
    "/simulation-props/replica-apartment.glb": "replicacad/apartment.glb",
    "/simulation-props/sofa_02.glb": "sofa_02.glb",
    "/simulation-props/vintage_day_bed.glb": "vintage_day_bed.glb",
}
MIME[".glb"] = "model/gltf-binary"
PUBLIC.update({
    "/console/assembly.mjs","/console/assembly.css","/console/vendor/mz-3d-viewer.mjs",
    "/cad/assets/phonebot-chassis-review.step","/cad/assets/phonebot-chassis.json",
    "/cad/assets/phonebot-chassis-checks.json","/cad/assets/phonebot-chassis.FCStd",
    "/cad/assets/phonebot-chassis-views.png","/cad/assets/phonebot-chassis-side.png",
    "/console/workflow.js","/console/workflow.css", "/console/video-decision.mjs",
    "/simulation.html", "/console/simulation.css", "/console/home-render.mjs",
    "/docs/simulation/on-device-vlm-results.json",
    "/docs/architecture/video-decision-engine.md", "/docs/simulation/video-decision-loop.md",
})
PUBLIC.update("/console/vendor/assets/"+p.name
              for p in (ROOT/"console/vendor/assets").glob("*.worker-*.js"))
HOME_RUNTIME = ROOT / ".local/home-wide-v1"
HOME_RUNS = {
    "home-sofa":"家居 · 左转到沙发", "home-table":"家居 · 右转到餐桌",
    "home-obstacle":"家居 · 纸箱挡路", "home-drop":"家居 · 视频中断与恢复",
}
RUNS = dict([
    *HOME_RUNS.items(),
    ("nominal-16","连续弯 · 障碍停车"), ("primitives-16","基础动作 · 空场"),
    ("dim-16","弱光 · 初始偏位"), ("low-grip-16","低抓地"),
    ("video-loss-16","视频中断 · 16 ms"), ("video-loss-8","视频中断 · 8 ms"),
    ("unmarked-16","无标记障碍 · 反例"),
])


def run_folder(name):
    return (HOME_RUNTIME if name in HOME_RUNS else RUNTIME) / name

def available_run(name):
    folder = run_folder(name)
    return all((folder/f).is_file() for f in ("record.json", "camera.mp4", "overview.mp4"))


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        self.respond()

    def do_HEAD(self):
        self.respond(False)

    def respond(self, body=True):
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            self.send_error(404)
            return
        path = urlsplit(self.path).path
        if path == "/camera.html":
            self.send_response(308)
            self.send_header("Location", "/index.html")
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        if path == "/camera-runs/catalog.json":
            data=json.dumps([dict(id=k,title=v) for k,v in RUNS.items() if available_run(k)],ensure_ascii=False).encode()
            self.send_blob(data, MIME[".json"],body)
            return
        if path in HOME_PROPS:
            file=ROOT / ".local/decision-engine/scene-intake" / HOME_PROPS[path]
        elif path in PUBLIC:
            file=ROOT / (path if path!="/" else "/index.html").lstrip("/")
        else:
            match=re.fullmatch(r"/camera-runs/([a-z0-9-]+)/(record\.json|camera\.mp4|overview\.mp4)",path)
            if not match or match[1] not in RUNS or not available_run(match[1]):
                self.send_error(404)
                return
            file=run_folder(match[1]) / match[2]
        if not file.resolve().is_relative_to(ROOT) or not file.is_file():
            self.send_error(404)
            return
        self.send_blob(file.read_bytes(),MIME[file.suffix],body)

    def send_blob(self,data,kind,body):
        whole=len(data)
        state=200
        header=None
        if kind=="video/mp4" and self.headers.get("Range"):
            m=re.fullmatch(r"bytes=(\d+)-(\d*)",self.headers["Range"])
            if not m or int(m[1])>=whole:
                self.send_response(416)
                self.send_header("Content-Range",f"bytes */{whole}")
                self.end_headers()
                return
            lo=int(m[1]);hi=min(int(m[2]),whole-1) if m[2] else whole-1
            if lo>hi:
                self.send_error(416)
                return
            data=data[lo:hi+1]
            header=f"bytes {lo}-{hi}/{whole}"
            state=206
        self.send_response(state)
        self.send_header("Content-Type",kind+("; charset=utf-8" if kind.startswith("text/") or kind=="application/json" else ""))
        self.send_header("Content-Length",str(len(data)))
        if kind=="video/mp4":
            self.send_header("Accept-Ranges","bytes")
        if header:
            self.send_header("Content-Range",header)
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        if body:
            self.wfile.write(data)


if __name__=="__main__":
    with ThreadingHTTPServer(("127.0.0.1",PORT),Preview) as srv:
        srv.serve_forever()
