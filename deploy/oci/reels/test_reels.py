import base64
import io
import json
import subprocess
import unittest
import urllib.error

import reels

SECRET = "s" * 40
ENV = {"PANFLETO_URL": "https://site.example", "REELS_JOB_SECRET": SECRET}
PNG = base64.b64encode(b"\x89PNG fake").decode()


def job(**over):
    j = {
        "corteId": "2026-12-06-alcance-1450", "hash": "abc123", "template": "ultima-hora", "output": "reel.mp4",
        "layers": [{"name": "layer-0.png", "png": PNG}, {"name": "layer-1.png", "png": PNG}],
        "args": ["-y", "-f", "lavfi", "-i", "gradients=s=1080x1920:c0=0x0d0c0b", "-i", "layer-0.png", "-i", "layer-1.png",
                 "-filter_complex", "[0:v]noise=alls=5[bg0];[2:v]format=rgba,fade=in:st=0.6:d=0.45:alpha=1[l0]",
                 "-c:v", "libx264", "reel.mp4"],
    }
    j.update(over)
    return j


class Res(io.BytesIO):
    def __init__(self, status, body=b""):
        super().__init__(body)
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class Site:
    """A fake panfleto: answers GET next with the queued replies and records every request."""

    def __init__(self, nexts, put_status=200):
        self.nexts, self.put_status, self.calls = list(nexts), put_status, []

    def __call__(self, req, timeout):
        self.calls.append(req)
        assert req.headers["Authorization"] == f"Bearer {SECRET}"
        if req.get_method() == "GET":
            status, body = self.nexts.pop(0)
        else:
            status, body = self.put_status, b"{}"
        if status >= 400:
            raise urllib.error.HTTPError(req.full_url, status, "x", {}, io.BytesIO(body))
        return Res(status, body)


def ffmpeg_ok(cmd, cwd, capture_output, timeout):
    assert cmd[0] == "ffmpeg" and cmd[-1] == "reel.mp4"
    for name in ("layer-0.png", "layer-1.png"):
        with open(f"{cwd}/{name}", "rb") as f:
            assert f.read() == b"\x89PNG fake"
    with open(f"{cwd}/reel.mp4", "wb") as f:
        f.write(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 100)
    return subprocess.CompletedProcess(cmd, 0, b"", b"")


class Validate(unittest.TestCase):
    def test_accepts_the_sites_recipe(self):
        self.assertEqual(reels.validate(job())[0], "2026-12-06-alcance-1450")

    def test_refuses_anything_that_reaches_outside_the_work_folder(self):
        for bad in ("/etc/passwd", "../x.png", "http://evil/x", "file:x", "pipe:1", "[0:v]movie=x.png[m]",
                    "drawtext=textfile=secret", "sendcmd=f=c.txt"):
            with self.subTest(bad=bad), self.assertRaises(reels.JobError):
                reels.validate(job(args=["-i", bad, "reel.mp4"]))

    def test_refuses_odd_ids_names_and_outputs(self):
        for over in ({"corteId": "../x"}, {"hash": "A/B"}, {"output": "x.mp4"},
                     {"layers": [{"name": "../layer-0.png", "png": PNG}]}, {"layers": []},
                     {"args": ["-i", "layer-0.png", "other.mp4"]}):
            with self.subTest(over=over), self.assertRaises(reels.JobError):
                reels.validate(job(**over))


class One(unittest.TestCase):
    def test_nothing_due(self):
        site = Site([(204, b"")])
        self.assertEqual(reels.one(ENV, opener=site, run=ffmpeg_ok, log=lambda *_: None), "nothing")
        self.assertEqual(site.calls[0].full_url, "https://site.example/cortes/reels/next")

    def test_renders_and_sends_the_reel_back_for_that_text(self):
        site = Site([(200, json.dumps(job()).encode())])
        self.assertEqual(reels.one(ENV, opener=site, run=ffmpeg_ok, log=lambda *_: None), "saved")
        put = site.calls[1]
        self.assertEqual(put.get_method(), "PUT")
        self.assertEqual(put.full_url, "https://site.example/cortes/reels/2026-12-06-alcance-1450?hash=abc123")
        self.assertEqual(put.data[4:8], b"ftyp")

    def test_a_corte_edited_while_rendering_is_dropped_quietly(self):
        site = Site([(200, json.dumps(job()).encode())], put_status=409)
        self.assertEqual(reels.one(ENV, opener=site, run=ffmpeg_ok, log=lambda *_: None), "stale")

    def test_failures_raise_so_the_unit_fails(self):
        with self.assertRaises(reels.JobError):
            reels.one(ENV, opener=Site([(503, b'{"error":"unavailable"}')]), run=ffmpeg_ok, log=lambda *_: None)

        def ffmpeg_fails(cmd, cwd, capture_output, timeout):
            return subprocess.CompletedProcess(cmd, 1, b"", b"No such filter: 'gradients'")

        with self.assertRaisesRegex(reels.JobError, "gradients"):
            reels.one(ENV, opener=Site([(200, json.dumps(job()).encode())]), run=ffmpeg_fails, log=lambda *_: None)
        with self.assertRaises(reels.JobError):
            reels.one(ENV, opener=Site([(200, json.dumps(job()).encode())], put_status=500), run=ffmpeg_ok,
                      log=lambda *_: None)


class Main(unittest.TestCase):
    def test_refuses_to_run_without_a_real_secret(self):
        self.assertEqual(reels.main([], env={"REELS_JOB_SECRET": "short"}), 2)

    def test_check_says_when_the_site_does_not_know_the_secret(self):
        def ffmpeg_lists(cmd, capture_output, timeout):
            out = b" .. gradients  ->V\n .. anullsrc ->A\n overlay \n fade \n noise \n V..... libx264 \n"
            return subprocess.CompletedProcess(cmd, 0, out, b"")

        self.assertEqual(reels.check(ENV, opener=Site([(204, b"")]), run=ffmpeg_lists), "ok")
        with self.assertRaisesRegex(reels.JobError, "REELS_JOB_SECRET"):
            reels.check(ENV, opener=Site([(404, b"")]), run=ffmpeg_lists)


if __name__ == "__main__":
    unittest.main()
