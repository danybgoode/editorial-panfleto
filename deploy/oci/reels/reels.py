#!/usr/bin/env python3
"""panfleto-reels: render the cortes' Instagram reels on the VM, not in a Vercel function.

Every ten minutes (panfleto-reels.timer) this asks the site for the next reel due (GET /cortes/reels/next), runs the
ffmpeg recipe the site wrote over the layers the site drew, and sends the mp4 back (PUT /cortes/reels/<id>). The site
keeps every decision (which corte, which template, the exact ffmpeg arguments, where the file is stored); this only
supplies the CPU. 6 Dec 2026: rendered inside a function, reels alone would spend Vercel's free Active CPU.

Standard library only. Runs in the image built from ./Dockerfile (python3 + ffmpeg); nothing is installed on the host.
Env: PANFLETO_URL (default https://panfleto.com.mx), REELS_JOB_SECRET (required), FFMPEG (default ffmpeg),
REELS_PER_RUN (default 3). `--check` proves ffmpeg can render and the site accepts the secret, without rendering.
"""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

UA = "panfleto-reels/1"
CORTE_ID = re.compile(r"^\d{4}-\d{2}-\d{2}-(matutina|sobremesa|cierre|alcance-\d{4}|seccion-\d{4})$")
HASH = re.compile(r"^[0-9a-z]{1,16}$")
LAYER = re.compile(r"^layer-\d{1,2}\.png$")
OUTPUT = "reel.mp4"
MAX_JOB_BYTES = 8 * 1024 * 1024
MAX_REEL_BYTES = 4 * 1024 * 1024  # the site takes no body over 4.5 MB (a function's limit)
FFMPEG_TIMEOUT = 600
NEEDED_FILTERS = ("gradients", "anullsrc", "overlay", "fade", "noise")
# Filters and options that open files or sockets of their own; the recipe never needs them.
FORBIDDEN = re.compile(r"(^|[;,\[\]'=:])\s*(a?movie|sendcmd|asendcmd|zmq|azmq|textfile|filename|ass|subtitles)\s*=", re.I)


class JobError(Exception):
    pass


def validate(job):
    """The job as the site sent it, refused if anything in it could reach outside the work folder."""
    if not isinstance(job, dict):
        raise JobError("not an object")
    corte, digest, args, layers = job.get("corteId"), job.get("hash"), job.get("args"), job.get("layers")
    if not isinstance(corte, str) or not CORTE_ID.match(corte):
        raise JobError(f"bad corteId {corte!r}")
    if not isinstance(digest, str) or not HASH.match(digest):
        raise JobError(f"bad hash {digest!r}")
    if job.get("output") != OUTPUT:
        raise JobError(f"output must be {OUTPUT}")
    if not isinstance(layers, list) or not layers or len(layers) > 40:
        raise JobError("layers must be a short non-empty list")
    names = []
    for layer in layers:
        name = layer.get("name") if isinstance(layer, dict) else None
        if not isinstance(name, str) or not LAYER.match(name) or not isinstance(layer.get("png"), str):
            raise JobError(f"bad layer {name!r}")
        names.append(name)
    if len(set(names)) != len(names):
        raise JobError("layer names repeat")
    if not isinstance(args, list) or not args or not all(isinstance(a, str) for a in args):
        raise JobError("args must be a list of strings")
    if args[-1] != OUTPUT:
        raise JobError(f"the last argument must be {OUTPUT}")
    for arg in args:
        # ffmpeg reads and writes only the files named here, all inside the work folder.
        if arg.startswith("/") or ".." in arg or "://" in arg or arg.startswith(("file:", "pipe:", "concat:")) \
                or FORBIDDEN.search(arg):
            raise JobError(f"argument not allowed: {arg[:40]!r}")
    return corte, digest, names


def request(env, method, path, body=None, opener=None, timeout=90):
    url = env.get("PANFLETO_URL", "https://panfleto.com.mx").rstrip("/") + path
    headers = {"Authorization": f"Bearer {env['REELS_JOB_SECRET']}", "User-Agent": UA}
    if body is not None:
        headers["Content-Type"] = "video/mp4"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as res:
            return res.status, res.read(MAX_JOB_BYTES + 1)
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000)


def render(job, names, ffmpeg="ffmpeg", run=subprocess.run):
    with tempfile.TemporaryDirectory(prefix="reel-") as work:
        for layer, name in zip(job["layers"], names):
            with open(os.path.join(work, name), "wb") as f:
                f.write(base64.b64decode(layer["png"], validate=True))
        done = run([ffmpeg, *job["args"]], cwd=work, capture_output=True, timeout=FFMPEG_TIMEOUT)
        if done.returncode != 0:
            raise JobError(f"ffmpeg exited {done.returncode}: {done.stderr[-400:].decode('utf-8', 'replace')}")
        with open(os.path.join(work, OUTPUT), "rb") as f:
            return f.read()


def one(env, opener=None, run=subprocess.run, log=print):
    """Renders the next reel due. Returns 'nothing', 'saved' or 'stale'; raises on anything that needs a look."""
    status, raw = request(env, "GET", "/cortes/reels/next", opener=opener)
    if status == 204:
        return "nothing"
    if status != 200:
        raise JobError(f"next job: HTTP {status} {raw[:200]!r}")
    if len(raw) > MAX_JOB_BYTES:
        raise JobError("next job: too large")
    job = json.loads(raw)
    corte, digest, names = validate(job)
    log(f"  rendering {corte} ({job.get('template')}, {len(names)} layers)")
    mp4 = render(job, names, env.get("FFMPEG", "ffmpeg"), run)
    if len(mp4) > MAX_REEL_BYTES or mp4[4:8] != b"ftyp":
        raise JobError(f"{corte}: ffmpeg made {len(mp4)} bytes that the site would refuse")
    status, raw = request(env, "PUT", f"/cortes/reels/{corte}?hash={digest}", body=mp4, opener=opener)
    if status == 200:
        log(f"  ✓ {corte}: {len(mp4) // 1024} KB saved")
        return "saved"
    if status == 409:  # the corte changed while it rendered; the next job makes the new one
        log(f"  {corte}: changed while rendering, dropped")
        return "stale"
    raise JobError(f"{corte}: upload answered HTTP {status} {raw[:200]!r}")


def check(env, opener=None, run=subprocess.run):
    """ffmpeg has what the recipe needs, and the site knows our secret (204 or 200, never its 404)."""
    done = run([env.get("FFMPEG", "ffmpeg"), "-hide_banner", "-filters"], capture_output=True, timeout=60)
    filters = done.stdout.decode("utf-8", "replace")
    missing = [f for f in NEEDED_FILTERS if not re.search(rf"\s{f}\s", filters)]
    if done.returncode != 0 or missing:
        raise JobError(f"ffmpeg lacks {', '.join(missing) or 'itself'}")
    done = run([env.get("FFMPEG", "ffmpeg"), "-hide_banner", "-encoders"], capture_output=True, timeout=60)
    if b"libx264" not in done.stdout:
        raise JobError("ffmpeg lacks libx264")
    status, raw = request(env, "GET", "/cortes/reels/next", opener=opener)
    if status not in (200, 204):
        raise JobError(f"the site answered HTTP {status}: is REELS_JOB_SECRET the same on Vercel and here?")
    return "ok"


def main(argv, env=None):
    env = dict(os.environ if env is None else env)
    if len(env.get("REELS_JOB_SECRET", "")) < 32:
        print("✗ REELS_JOB_SECRET is missing or shorter than 32 characters", file=sys.stderr)
        return 2
    try:
        if "--check" in argv:
            check(env)
            print("✓ ffmpeg can render reels and the site accepts our secret")
            return 0
        for _ in range(max(1, int(env.get("REELS_PER_RUN", "3")))):
            if one(env) == "nothing":
                break
        return 0
    except (JobError, OSError, ValueError, subprocess.TimeoutExpired) as e:
        # A failed unit is how the watchdog hears of it; the next run tries again.
        print(f"✗ {type(e).__name__}: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
