"""
Norm Map - local server.

Serves the page on http://localhost:8766 and adds two helpers:
  /wt/<path>  -> forwards to War Thunder's own local map server (127.0.0.1:8111),
                 so the page can read map.img, map_info.json and map_obj.json.
  /cache_ref  -> keeps a copy of the game's current map picture in maps/live

Only standard Python 3 is needed. Run:  python serve.py
"""
import http.server
import json
import os
import socketserver
import sys
import threading
import urllib.request
import webbrowser

PORT = 8766
GAME = "http://127.0.0.1:8111"
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain from the registry
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map,
                          **{".js": "text/javascript", ".json": "application/json", ".html": "text/html",
                             ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"})

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, fmt, *args):  # keep the console quiet
        pass

    def end_headers(self):
        # the page and scripts are always re-read; the map pictures may be kept by the browser,
        # but only after asking whether they have changed
        live = self.path.startswith("/maps/live/")
        self.send_header("Cache-Control", "no-cache" if self.path.startswith("/maps/") and not live else "no-store")
        super().end_headers()

    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/wt/"):
            target = GAME + "/" + self.path[4:].split("?")[0]
            try:
                with urllib.request.urlopen(target, timeout=1.5) as r:
                    data = r.read()
                    ctype = r.headers.get("Content-Type", "application/octet-stream")
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except Exception as e:
                self.send_json(502, {"error": "War Thunder map server not reachable", "detail": str(e)})
            return
        if self.path.startswith("/cache_ref"):
            # save the game's current map picture and map info so later sessions can use them
            import re as _re, urllib.parse as _up
            q = _up.parse_qs(_up.urlparse(self.path).query)
            mid = (q.get("map") or [""])[0]
            if not _re.fullmatch(r"[a-z_]{1,40}", mid):
                self.send_json(400, {"error": "bad map id"})
                return
            try:
                with urllib.request.urlopen(GAME + "/map_info.json", timeout=1.5) as r:
                    info = json.loads(r.read())
                with urllib.request.urlopen(GAME + "/map.img", timeout=3) as r:
                    img = r.read()
                    ctype = r.headers.get("Content-Type", "")
                if not info.get("valid", True) or len(img) < 1000:
                    raise ValueError("no map in the game right now")
                ext = ".png" if ("png" in ctype or img[:4] == b"\x89PNG") else ".jpg"
                folder = os.path.join(ROOT, "maps", "live")
                os.makedirs(folder, exist_ok=True)
                for old in (".png", ".jpg"):
                    try:
                        os.remove(os.path.join(folder, mid + old))
                    except OSError:
                        pass
                with open(os.path.join(folder, mid + ext), "wb") as f:
                    f.write(img)
                import time as _t
                info["image"] = "maps/live/" + mid + ext
                info["saved"] = _t.strftime("%Y-%m-%d %H:%M")
                with open(os.path.join(folder, mid + ".json"), "w") as f:
                    json.dump(info, f)
                self.send_json(200, info)
            except Exception as e:
                self.send_json(502, {"error": str(e)})
            return
        if self.path == "/ping":
            self.send_json(200, {"ok": True})
            return
        super().do_GET()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    port = PORT
    for p in range(PORT, PORT + 20):
        try:
            srv = Server(("127.0.0.1", p), Handler)
            port = p
            break
        except OSError:
            continue
    else:
        print("No free port found.")
        return
    url = f"http://localhost:{port}/"
    print(f"Norm Map running at {url}")
    print("Keep this window open while you use the map. Close it to stop.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
