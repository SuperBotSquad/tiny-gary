"""Offline tests for forge.py against a fake Voice Forge (local HTTP server).

    python -m pytest -q .agent/skills/voice_forge/tests
"""
import atexit
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

# Settings come only from the config skill, so the command runs from a copy of the skill inside a
# throwaway agent folder: <root>/.agent/skills/{voice_forge,config} and <root>/config/voice-forge.json.
SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.join(tempfile.mkdtemp(), "agentroot")
for _name, _src in (("voice_forge", SKILL),
                    ("config", next(p for p in (os.path.join(SKILL, "..", "config-drive"), os.path.join(SKILL, "..", "config"))
                                    if os.path.isdir(p)))):
    shutil.copytree(_src, os.path.join(ROOT, ".agent", "skills", _name),
                    ignore=shutil.ignore_patterns("tests", "__pycache__", ".pytest_cache"))
os.makedirs(os.path.join(ROOT, "config"))
atexit.register(shutil.rmtree, os.path.dirname(ROOT), True)
FORGE = os.path.join(ROOT, ".agent", "skills", "voice_forge", "src", "forge.py")
DEFAULTS = {"pitch_semitones": 0.0, "speed": 1.0, "reverb_space": "none", "reverb_mix": 0.0, "bandpass_low_hz": 20.0}
SCHEMA = {"defaults": DEFAULTS, "schema": {"properties": {
    "pitch_semitones": {"type": "number", "minimum": -24, "maximum": 24, "default": 0.0, "description": "pitch"},
    "speed": {"type": "number", "minimum": 0.5, "maximum": 2.0, "default": 1.0, "description": "speed"},
    "reverb_space": {"enum": ["none", "small_room", "cathedral"], "default": "none", "description": "room"},
    "reverb_mix": {"type": "number", "minimum": 0, "maximum": 1, "default": 0.0, "description": "wet"},
    "bandpass_low_hz": {"type": "number", "minimum": 20, "maximum": 2000, "default": 20.0, "description": "hp"}}}}
PRESETS = [
    {"id": "builtin-elderly", "name": "Elderly Voice", "category": "natural", "description": "older",
     "is_builtin": True, "params": dict(DEFAULTS, pitch_semitones=-2.0, speed=0.92)},
    {"id": "builtin-radio", "name": "Vintage Radio Announcer", "category": "media", "description": "radio",
     "is_builtin": True, "params": dict(DEFAULTS, bandpass_low_hz=300.0)},
    {"id": "builtin-radio-2", "name": "Tactical Walkie-Talkie / Pilot", "category": "media", "description": "cb",
     "is_builtin": True, "params": dict(DEFAULTS, bandpass_low_hz=500.0)},
]


class FakeForge:
    def __init__(self):
        self.processed, self.deleted, self.clips = [], [], []
        self.broken_presets = False
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def send(self, code, body, ctype="application/json"):
                data = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                path = urlparse(self.path).path
                if path == "/api/health":
                    return self.send(200, {"status": "ok", "version": "1.0.0", "presets_count": 3, "audio_clips_count": len(fake.clips)})
                if path == "/api/schema":
                    return self.send(200, SCHEMA)
                if path == "/api/presets":
                    if fake.broken_presets:
                        return self.send(500, b"Internal Server Error", "text/plain")
                    return self.send(200, PRESETS)
                if path == "/api/audio":
                    return self.send(200, fake.clips)
                if path.startswith("/api/renders/") and path.endswith("/file"):
                    return self.send(200, b"RIFF-processed-wav", "audio/wav")
                return self.send(404, {"detail": "not found"})

            def do_POST(self):
                path = urlparse(self.path).path
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                if path == "/api/audio":
                    cid = f"clip{len(fake.clips) + 1}"
                    fake.clips.append({"id": cid, "filename": "in.wav", "duration_sec": 1.0, "created_at": "2026-12-20T00:00:00"})
                    return self.send(201, {"id": cid})
                if path.endswith("/process"):
                    req = json.loads(body)
                    if set(req) - {"params", "preset_id"} or set(req.get("params", {})) - set(DEFAULTS):
                        return self.send(422, {"detail": "extra fields not permitted"})
                    fake.processed.append(req)
                    return self.send(200, {"id": f"r{len(fake.processed)}", "params": req["params"],
                                           "duration_sec": 1.05, "cached": False})
                return self.send(404, {"detail": "not found"})

            def do_DELETE(self):
                fake.deleted.append(urlparse(self.path).path.rsplit("/", 1)[1])
                return self.send(204, b"")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = FakeForge()

    @classmethod
    def tearDownClass(cls):
        cls.fake.server.shutdown()

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.wav = os.path.join(self.tmp, "in.wav")
        with open(self.wav, "wb") as f:
            f.write(b"RIFF-input")
        self.fake.processed.clear(), self.fake.deleted.clear()
        self.fake.broken_presets = False

    def forge(self, *args, url=None, stdin=None):
        with open(os.path.join(ROOT, "config", "voice-forge.json"), "w", encoding="utf-8") as f:
            json.dump({"base_url": url or self.fake.url}, f)
        r = subprocess.run([sys.executable, FORGE, *args], input=stdin, capture_output=True, timeout=60)
        result = None
        for line in r.stdout.decode("utf-8").splitlines():
            if line.startswith("RESULT "):
                result = json.loads(line[7:])
        return r.returncode, result, r.stderr.decode("utf-8")


class Process(Base):
    def test_preset_by_name_plus_one_change(self):
        out = os.path.join(self.tmp, "out", "old.wav")
        code, res, err = self.forge("process", self.wav, "--out", out, "--preset", "elderly voice",
                                    "--param", "reverb_space=small_room", "--param", "reverb_mix=0.2")
        self.assertEqual(code, 0, err)
        sent = self.fake.processed[-1]
        self.assertEqual(sent["preset_id"], "builtin-elderly")
        # the preset's own params are kept, the change is applied on top
        self.assertEqual(sent["params"]["pitch_semitones"], -2.0)
        self.assertEqual(sent["params"]["speed"], 0.92)
        self.assertEqual(sent["params"]["reverb_space"], "small_room")
        with open(out, "rb") as f:
            self.assertEqual(f.read(), b"RIFF-processed-wav")
        self.assertEqual(res["changed_params"], {"pitch_semitones": -2.0, "speed": 0.92,
                                                 "reverb_space": "small_room", "reverb_mix": 0.2})
        self.assertEqual(res["overrides"], {"reverb_space": "small_room", "reverb_mix": 0.2})
        self.assertEqual(res["step"], 'voice_forge: preset "Elderly Voice" + {"reverb_space":"small_room","reverb_mix":0.2}')
        self.assertTrue(res["kept_in_app"])

    def test_params_only_from_stdin_and_cleanup(self):
        out = os.path.join(self.tmp, "deep.wav")
        code, res, err = self.forge("process", self.wav, "--out", out, "--params", "-", "--cleanup",
                                    stdin=b'{"pitch_semitones": -3}')
        self.assertEqual(code, 0, err)
        self.assertNotIn("preset_id", self.fake.processed[-1])
        self.assertEqual(res["changed_params"], {"pitch_semitones": -3})
        self.assertEqual(self.fake.deleted, [res["audio_id"]])
        self.assertFalse(res["kept_in_app"])

    def test_unique_part_of_a_name(self):
        code, res, err = self.forge("process", self.wav, "--out", os.path.join(self.tmp, "w.wav"), "--preset", "walkie")
        self.assertEqual(code, 0, err)
        self.assertEqual(res["preset"], "Tactical Walkie-Talkie / Pilot")

    def test_ambiguous_preset_lists_matches(self):
        code, _, err = self.forge("process", self.wav, "--out", "x.wav", "--preset", "a")
        self.assertEqual(code, 2)
        self.assertIn("Matches", err)

    def test_unknown_parameter_refused_before_upload(self):
        before = len(self.fake.clips)
        code, _, err = self.forge("process", self.wav, "--out", "x.wav", "--param", "pich_semitones=-3")
        self.assertEqual(code, 2)
        self.assertIn("pich_semitones", err)
        self.assertEqual(len(self.fake.clips), before)

    def test_missing_input(self):
        code, _, err = self.forge("process", os.path.join(self.tmp, "nope.wav"), "--out", "x.wav")
        self.assertEqual(code, 2)


class Other(Base):
    def test_status(self):
        code, res, err = self.forge("status")
        self.assertEqual((code, res["status"]), (0, "ok"), err)

    def test_presets_and_schema(self):
        code, res, err = self.forge("presets")
        self.assertEqual((code, res["count"]), (0, 3), err)
        code, res, err = self.forge("schema", "--param", "reverb_space", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(res["reverb_space"]["enum"], ["none", "small_room", "cathedral"])

    def test_broken_presets_explained(self):
        self.fake.broken_presets = True
        code, _, err = self.forge("presets")
        self.assertEqual(code, 1)
        self.assertIn("restart Voice Forge", err)

    def test_unreachable(self):
        code, _, err = self.forge("status", url="http://127.0.0.1:9")
        self.assertEqual(code, 3)
        self.assertIn("not reachable", err)

    def test_clips_and_delete(self):
        code, res, err = self.forge("clips")
        self.assertEqual(code, 0, err)
        code, res, err = self.forge("delete", "clip1")
        self.assertEqual((code, res["deleted"]), (0, "clip1"), err)

    def test_delete_dry_run_sends_nothing(self):
        # an unreachable address proves nothing is sent: a real delete would fail
        code, res, err = self.forge("delete", "clip1", "--dry-run", url="http://127.0.0.1:9")
        self.assertEqual(code, 0, err)
        self.assertEqual(res["would_send"], [{"method": "DELETE", "path": "/api/audio/clip1"}])


if __name__ == "__main__":
    unittest.main()
