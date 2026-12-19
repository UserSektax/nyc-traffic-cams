#!/usr/bin/env python3
"""Optional local server for the NYC traffic camera viewer (standard library only).

index.html works on its own from the bundled cameras.js. Run this server when you
want the camera list fetched live from NYC DOT instead: browsers won't let a page
read NYC DOT's list directly, so this server reads it and hands it to the page at
/api/cameras.

  python3 server.py                  # open http://localhost:8000
  python3 server.py --host 0.0.0.0   # also reachable from a phone on the same Wi-Fi
  python3 server.py --update         # refresh the bundled cameras.js, then exit
  python3 server.py --down           # check every camera's picture, save down.js, then exit
"""
import argparse
import calendar
import concurrent.futures
import json
import re
import socket
import sys
import time
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SOURCE = "https://webcams.nyctmc.org/api/cameras"
HERE = Path(__file__).resolve().parent
CACHE_SECONDS = 300
_cache = {"at": 0.0, "body": b""}


def fetch_cameras():
    """Return NYC DOT's online cameras as compact dicts, sorted by name."""
    req = urllib.request.Request(SOURCE, headers={"User-Agent": "nyc-traffic-cams/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.load(resp)
    cams = [
        {
            "id": c["id"],
            "name": " ".join(c["name"].split()),
            "lat": round(float(c["latitude"]), 6),
            "lng": round(float(c["longitude"]), 6),
            "area": c["area"],
        }
        for c in data
        if str(c.get("isOnline", "true")).lower() == "true"
    ]
    return sorted(cams, key=lambda c: c["name"].lower())


def bundle_rows(cams):
    return [json.dumps(c, separators=(",", ":")) for c in cams]


def write_bundle(cams, path=HERE / "cameras.js", min_count=0):
    """Save cams to path as cameras.js. Returns True if it wrote the file.

    Refuses (and leaves the file alone) when there are fewer than min_count cameras,
    so a bad answer from NYC DOT can't empty the list. Leaves the file alone when the
    cameras are the same as last time, so its saved date says when the list last changed.
    """
    if len(cams) < min_count:
        print(f"Refused: only {len(cams)} cameras (need at least {min_count}).")
        return False
    rows = bundle_rows(cams)
    if path.exists():
        old = path.read_text(encoding="utf-8").splitlines()
        if [line.rstrip(",") for line in old if line.startswith("{")] == rows:
            print(f"No changes ({len(cams)} cameras).")
            return False
    saved = time.strftime("%Y-%m-%d")
    path.write_text(
        f"// NYC DOT traffic cameras, saved {saved} from {SOURCE}\n"
        "// Refresh with: python3 server.py --update\n"
        f'window.NYC_CAMERAS = {{"saved":"{saved}","cameras":[\n' + ",\n".join(rows) + "\n]};\n",
        encoding="utf-8",
    )
    print(f"Saved {len(cams)} cameras to {path}")
    return True


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?", 1)[0] == "/api/cameras":
            self.send_cameras()
        else:
            super().do_GET()

    def send_cameras(self):
        now = time.time()
        if now - _cache["at"] > CACHE_SECONDS:
            try:
                _cache["body"] = json.dumps(fetch_cameras()).encode()
                _cache["at"] = now
            except Exception as exc:  # keep serving the last good copy if NYC DOT is down
                if not _cache["body"]:
                    self.send_error(502, f"Could not reach NYC DOT: {exc}")
                    return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(_cache["body"])))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(_cache["body"])


def lan_address():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return None


# ---- broken cameras (down.js): each camera's picture fetched twice, a minute apart ----
PICTURE = "https://webcams.nyctmc.org/api/cameras/{}/image"
TINY_BYTES = 3000         # a normal 352x240 picture is 7-25 KB; under 3 KB it's garbled blocks
REFRESH_SECONDS = 12 * 3600
MOST_DOWN = 0.25          # more than this share down means the check itself failed


def fetch_picture(cid):
    """One picture as {status, type, body}, or None if it couldn't be fetched."""
    req = urllib.request.Request(f"{PICTURE.format(cid)}?t={time.time()}", headers={"User-Agent": "nyc-traffic-cams/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return {"status": resp.status, "type": resp.headers.get("Content-Type", ""), "body": resp.read()}
    except Exception:
        return None


def picture_ok(p):
    """A complete JPEG: answered 200 as an image, with JPEG's start and end markers."""
    return bool(p) and p["status"] == 200 and p["type"].startswith("image/") \
        and p["body"][:2] == b"\xff\xd8" and p["body"].rstrip()[-2:] == b"\xff\xd9"


def judge(first, second):
    """Why a camera is down, from two pictures a minute apart, or None if it works.

    One bad answer isn't enough (NYC DOT sometimes cuts a picture short), so each sign has to
    show both times. NYC DOT stamps the time on every picture, so the same bytes twice means
    the camera is stuck; its error screens ("Camera error", "Not enough power") never change either.
    """
    ok1, ok2 = picture_ok(first), picture_ok(second)
    if not ok1 and not ok2:
        return "no picture"
    if not (ok1 and ok2):
        return None
    if first["body"] == second["body"]:
        return "frozen"
    if len(first["body"]) < TINY_BYTES and len(second["body"]) < TINY_BYTES:
        return "garbled"
    return None


def check_down(ids, fetch=fetch_picture, wait=time.sleep, gap=60):
    """{camera id: reason} for the cameras that look down."""
    def round_():
        with concurrent.futures.ThreadPoolExecutor(12) as pool:
            return dict(zip(ids, pool.map(fetch, ids)))
    start = time.time()
    first = round_()
    wait(max(0, gap - (time.time() - start)))
    second = round_()
    return {cid: why for cid in ids if (why := judge(first[cid], second[cid]))}


def write_down(down, path=HERE / "down.js", now=None, total=None):
    """Save down.js. Returns True if it wrote the file.

    The same list is rewritten only when its check time is over 12 hours old (the app ignores
    a list older than 36 hours), so the scheduled job commits only when something changed.
    Refuses when more than a quarter of the cameras look down: that's the check failing, not NYC.
    """
    now = time.time() if now is None else now
    if total and len(down) > MOST_DOWN * total:
        print(f"Refused: {len(down)} of {total} cameras look down; keeping the old list.")
        return False
    if path.exists():
        text = path.read_text(encoding="utf-8")
        try:
            old = json.loads(text[text.index("{"):text.rindex("}") + 1])
            age = now - calendar.timegm(time.strptime(old["checked"], "%Y-%m-%dT%H:%M:%SZ"))
            if old["down"] == down and age < REFRESH_SECONDS:
                print(f"No changes ({len(down)} down).")
                return False
        except (ValueError, KeyError):
            pass
    checked = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now))
    body = json.dumps({"checked": checked, "down": dict(sorted(down.items()))}, indent=0)
    path.write_text(
        "// Cameras whose picture looked broken when checked (frozen, no picture, or garbled).\n"
        "// Refresh with: python3 server.py --down\n"
        f"window.NYC_DOWN = {body};\n",
        encoding="utf-8",
    )
    print(f"Saved {len(down)} down cameras to {path}")
    return True


def saved_ids(path=HERE / "cameras.js"):
    return re.findall(r'"id":"([^"]+)"', path.read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description="Serve the NYC traffic camera viewer.")
    parser.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 to allow other devices")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--update", action="store_true", help="refresh cameras.js and exit")
    parser.add_argument("--min", type=int, default=0, metavar="N",
                        help="with --update: refuse to save fewer than N cameras (exit code 1)")
    parser.add_argument("--down", action="store_true", help="check every camera's picture, save down.js and exit")
    args = parser.parse_args()

    if args.down:
        ids = saved_ids()
        write_down(check_down(ids), total=len(ids))
        return

    if args.update:
        cams = fetch_cameras()
        if len(cams) < args.min:
            write_bundle(cams, min_count=args.min)
            sys.exit(1)
        write_bundle(cams)
        return

    server = ThreadingHTTPServer((args.host, args.port), partial(Handler, directory=str(HERE)))
    print(f"NYC traffic cams running at http://localhost:{args.port}")
    if args.host == "0.0.0.0" and (ip := lan_address()):
        print(f"On your phone (same Wi-Fi): http://{ip}:{args.port}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
