"""
Norm Mapa - local server.

Serves the page on http://localhost:8766 and adds two helpers:
  /wt/<path>  -> forwards to War Thunder's own local map server (127.0.0.1:8111),
                 so the page can read map.img, map_info.json and map_obj.json.
  /cache_ref  -> keeps a copy of the game's current map picture in maps/live
  /key        -> munition tracker: tells the page when the one launch key you chose
                 was pressed. No other key is looked at, nothing is stored or sent
                 anywhere, and it stops as soon as the page no longer asks.
  /update     -> asks GitHub for the number of the newest Norm Mapa release. It only
                 tells you; nothing is downloaded or installed. The page asks each
                 time it is opened, and not at all when "Check for updates" is off.

Only standard Python 3 is needed. Run:  python serve.py
"""
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import time
import urllib.request
import webbrowser

PORT = 8766
GAME = "http://127.0.0.1:8111"
RELEASES = "https://api.github.com/repos/MykaVonK/Norm-Map/releases/latest"      # the newest full release; drafts and pre-releases are left out
ROOT = os.path.dirname(os.path.abspath(__file__))


def key_reader():
    """A function that tells whether a key (Windows virtual-key code) is down now, or None if this is not Windows."""
    if sys.platform != "win32":
        return None
    import ctypes
    f = ctypes.windll.user32.GetAsyncKeyState
    f.argtypes, f.restype = [ctypes.c_int], ctypes.c_short
    return lambda vk: bool(f(vk) & 0x8000)


class KeyWatch:
    """Watches a single key while the page keeps asking about it, and remembers when it went down."""
    IDLE = 3.0          # seconds without a question until it stops

    def __init__(self, down):
        self.down, self.lock = down, threading.Lock()
        self.vk, self.asked, self.count, self.presses, self.running = 0, 0.0, 0, [], False

    def ask(self, vk, after):
        now = time.monotonic()
        with self.lock:
            if vk != self.vk:
                self.vk, self.presses = vk, []
            self.asked = now
            if not self.running:
                self.running, self.presses = True, []
                threading.Thread(target=self.run, daemon=True).start()
            return {"ok": True, "last": self.count, "presses": [{"id": i, "ago": round(now - t, 3)} for i, t in self.presses if i > after]}

    def run(self):
        vk, was = 0, True                       # a key that is already held down when we start does not count
        while True:
            now = time.monotonic()
            with self.lock:
                if now - self.asked > self.IDLE:
                    self.running, self.vk = False, 0
                    return
                if vk != self.vk:
                    vk, was = self.vk, True
            is_down = self.down(vk)
            if is_down and not was:
                with self.lock:
                    if vk == self.vk:
                        self.count += 1
                        self.presses = (self.presses + [(self.count, now)])[-20:]
            was = is_down
            time.sleep(0.01)


def newest_release():
    """The tag of the newest release on GitHub, such as "v0.24". Only the number is used, never a link or file from the answer."""
    ask = urllib.request.Request(RELEASES, headers={"User-Agent": "Norm-Map", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(ask, timeout=8) as r:
        tag = json.loads(r.read(1_000_000).decode("utf-8")).get("tag_name")
    if not isinstance(tag, str) or not re.fullmatch(r"v?\d{1,4}(\.\d{1,4}){1,3}", tag):
        raise ValueError("no version number in the answer")
    return tag


READ_KEY = key_reader()
WATCH = KeyWatch(READ_KEY) if READ_KEY else None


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

    def from_our_page(self):
        # other websites cannot send this header, so they can neither watch your launch key nor make us ask GitHub
        host = (self.headers.get("Host") or "").split(":")[0]
        if self.headers.get("X-Norm-Map") == "1" and host in ("localhost", "127.0.0.1"):
            return True
        self.send_json(403, {"error": "not allowed"})
        return False

    def do_GET(self):
        if self.path == "/update":
            if self.from_our_page():
                try:
                    self.send_json(200, {"ok": True, "tag": newest_release()})
                except Exception as e:          # no internet, GitHub busy, no release yet
                    self.send_json(200, {"ok": False, "error": type(e).__name__})
            return
        if self.path.startswith("/wt/"):
            path, _, query = self.path[4:].partition("?")
            target = GAME + "/" + path + ("?" + query if path == "hudmsg" else "")      # the battle log needs its "from which entry" numbers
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
        if self.path.startswith("/key?"):
            if not self.from_our_page():
                return
            from urllib.parse import parse_qs, urlparse
            q = parse_qs(urlparse(self.path).query)
            try:
                vk, after = int(q["vk"][0]), int(q.get("after", ["0"])[0])
            except (KeyError, ValueError):
                vk = 0
            if not 1 <= vk <= 254:
                self.send_json(400, {"error": "bad key"})
            elif WATCH is None:
                self.send_json(200, {"ok": False, "error": "windows only"})
            else:
                self.send_json(200, WATCH.ask(vk, after))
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
    print(f"Norm Mapa running at {url}")
    print("Keep this window open while you use the map. Close it to stop.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
