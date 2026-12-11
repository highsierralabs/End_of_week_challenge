"""Open the printed loopback address to use the extracted Observer's Atlas. Python 3.7+."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile
ROOT = Path(__file__).resolve().parent


class AtlasHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path != "/offline-edition.zip":
            return super().do_GET()
        # Only include the shipped edition when offering another portable copy.
        import json
        names = [f["path"] for f in json.loads((ROOT / "offline-catalogue.json").read_text(encoding="utf8"))["files"]]
        names += ["offline-catalogue.json", "offline-worker.js", "START-HERE.txt", "serve-atlas.py"]
        buf = BytesIO()
        with ZipFile(buf, "w", ZIP_DEFLATED) as archive:
            for name in names:
                archive.write(ROOT / name, "observer-atlas/" + name)
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Length", str(buf.tell()))
        self.end_headers()
        self.wfile.write(buf.getvalue())


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(AtlasHandler, directory=str(ROOT))) as server:
        print("Open http://127.0.0.1:%d/ in your browser. Press Ctrl+C to close." % server.server_port, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
