"""Serve only public-project preview assets, on local loopback."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PORT = 8783
PUBLIC = {"/", "/index.html", "/console/style.css", "/console/replay.js", "/console/app.js",
          "/README.md", "/docs/simulation/acceptance-criteria.md", "/docs/simulation/replay-format.md"}
MIME = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".md": "text/markdown"}


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        self.respond()

    def do_HEAD(self):
        self.respond(False)

    def respond(self, body=True):
        path = urlsplit(self.path).path
        if self.headers.get("Host") != f"127.0.0.1:{PORT}" or path not in PUBLIC:
            self.send_error(404)
            return
        path = "/index.html" if path == "/" else path
        file = ROOT / path.lstrip("/")
        if not file.resolve().is_relative_to(ROOT) or not file.is_file():
            self.send_error(404)
            return
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", MIME[file.suffix] + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if body:
            self.wfile.write(data)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", PORT), Preview) as srv:
        srv.serve_forever()
