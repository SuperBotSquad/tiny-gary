"""Tests for setup_check against a throwaway agent folder with the disk config skill."""
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))
import check  # noqa: E402

SKILLS = HERE.parents[1]
DISK_CONFIG = next(p for p in (SKILLS / "config-drive", SKILLS / "config") if p.is_dir())


class Ok(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *a):
        pass


def run(argv):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = check.main(argv)
    return code, out.getvalue(), err.getvalue()


class TestCheck(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Ok)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        shutil.copytree(DISK_CONFIG, self.root / ".agent" / "skills" / "config",
                        ignore=shutil.ignore_patterns("tests", "__pycache__"))
        (self.root / ".agent" / "workflows").mkdir(parents=True)
        (self.root / ".agent" / "workflows" / "make-a-video.md").write_text(
            "---\ndescription: Makes a video.\n---\n# x\n", encoding="utf-8")
        (self.root / "config").mkdir()
        (self.root / "data").mkdir()
        for name, value in (("ROOT", self.root), ("CONFIG_SKILL", self.root / ".agent/skills/config/get_config.py"),
                            ("WORKFLOWS", self.root / ".agent/workflows")):
            p = mock.patch.object(check, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.spec = self.root / "data" / "setup.json"

    def write_spec(self, spec):
        self.spec.write_text(json.dumps(spec), encoding="utf-8")

    def cfg(self, name, text):
        (self.root / "config" / name).write_text(text, encoding="utf-8")

    def test_ready_when_everything_is_there(self):
        self.cfg("svc.json", json.dumps({"base_url": self.url, "api_key": "SECRET-VALUE"}))
        self.cfg("agent-passphrase", "mine")
        (self.root / "data" / "profile.md").write_text("me")
        self.write_spec({"programs": [{"name": "Python", "run": [sys.executable, "--version"], "min": "3.8"}],
                         "packages": [{"name": "json", "import": "json"}],
                         "configs": [{"name": "svc.json", "fields": ["base_url", "api_key"]},
                                     {"name": "agent-passphrase", "warn_if_equals": "change-this-phrase"}],
                         "files": [{"path": "data/profile.md"}],
                         "services": [{"name": "Svc", "config": "svc.json", "field": "base_url", "path": "/"}],
                         "workflows": ["make-a-video", "not-here"]})
        code, out, _ = run(["--spec", str(self.spec)])
        self.assertEqual(code, 0, out)
        self.assertIn("READY", out)
        self.assertNotIn("SECRET-VALUE", out)
        self.assertIn("make-a-video: Makes a video.", out)
        self.assertNotIn("not-here", out)

    def test_missing_and_blank_and_default_passphrase(self):
        self.cfg("svc.json", json.dumps({"base_url": "", "api_key": "x"}))
        self.cfg("agent-passphrase", "change-this-phrase\n")
        self.write_spec({"programs": [{"name": "Nope", "run": ["definitely-not-a-program-xyz"]},
                                      {"name": "Python", "run": [sys.executable, "--version"], "min": "99"}],
                         "configs": [{"name": "svc.json", "fields": ["base_url"]},
                                     {"name": "agent-passphrase", "warn_if_equals": "change-this-phrase"},
                                     {"name": "opt.json", "required": False}],
                         "files": [{"path": "data/profile.md", "hint": "say get started"}]})
        code, out, _ = run(["--spec", str(self.spec), "--json"])
        r = json.loads(out)
        self.assertEqual(code, 1)
        self.assertEqual(set(r["missing_required"]), {"Nope", "Python", "svc.json", "data/profile.md"})
        self.assertEqual(r["missing_optional"], ["opt.json"])
        checks = {c["name"]: c for c in r["checks"]}
        self.assertEqual(checks["svc.json"]["detail"], "blank: base_url")
        self.assertIn("default", checks["agent-passphrase"]["detail"])
        self.assertTrue(checks["agent-passphrase"]["ok"])
        self.assertEqual(checks["data/profile.md"]["hint"], "say get started")

    def test_service_down_and_no_network(self):
        self.write_spec({"services": [{"name": "Down", "default_url": "http://127.0.0.1:9", "path": "/"}]})
        self.assertEqual(run(["--spec", str(self.spec)])[0], 1)
        self.assertEqual(run(["--spec", str(self.spec), "--no-network"])[0], 0)

    def test_bad_spec_exit_2(self):
        self.assertEqual(run(["--spec", str(self.root / "missing.json")])[0], 2)
        self.spec.write_text("{not json")
        self.assertEqual(run(["--spec", str(self.spec)])[0], 2)


if __name__ == "__main__":
    unittest.main()
