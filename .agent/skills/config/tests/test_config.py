"""Tests for the disk config skill: run against a copy inside a throwaway agent folder."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class TestConfig(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.skill = os.path.join(self.root, ".agent", "skills", "config")
        shutil.copytree(SKILL, self.skill, ignore=shutil.ignore_patterns("tests", "__pycache__"))
        self.cfg = os.path.join(self.root, "config")
        os.makedirs(self.cfg)
        self.addCleanup(shutil.rmtree, self.root, True)

    def run_cli(self, *args, stdin=""):
        r = subprocess.run([sys.executable, os.path.join(self.skill, "get_config.py"), *args],
                           input=stdin, capture_output=True, text=True, timeout=30)
        return r.returncode, r.stdout, r.stderr

    def write(self, name, text):
        with open(os.path.join(self.cfg, name), "w", encoding="utf-8") as f:
            f.write(text)

    def test_get_exists_and_bare_name(self):
        self.write("a.json", '{"x": 1}')
        self.assertEqual(self.run_cli("get", "a.json")[1], '{"x": 1}')
        self.assertEqual(self.run_cli("a.json")[1], '{"x": 1}')
        self.assertEqual(self.run_cli("exists", "a.json")[1], "true")
        self.assertEqual(self.run_cli("exists", "b.json")[1], "false")
        self.assertEqual(self.run_cli("get", "b.json")[1], "")

    def test_status_never_shows_values(self):
        self.write("k.json", '{"api_key": "SECRET123", "base_url": ""}')
        code, out, _ = self.run_cli("status", "k.json")
        self.assertEqual(code, 0)
        self.assertNotIn("SECRET123", out)
        data = json.loads(out)
        self.assertEqual(data["blank_fields"], ["base_url"])
        self.assertEqual(data["fields"], ["api_key", "base_url"])
        self.assertFalse(json.loads(self.run_cli("status", "nope.json")[1])["exists"])

    def test_check_compares_without_printing(self):
        self.write("agent-passphrase", "open sesame\n")
        code, out, _ = self.run_cli("check", "agent-passphrase", stdin="open sesame")
        self.assertEqual((code, out.strip()), (0, "match"))
        code, out, _ = self.run_cli("check", "agent-passphrase", stdin="wrong")
        self.assertEqual((code, out.strip()), (1, "no match"))
        self.assertNotIn("sesame", out)
        self.assertEqual(self.run_cli("check", "missing", stdin="x")[0], 1)

    def test_set_from_stdin_and_argument(self):
        self.assertEqual(self.run_cli("set", "s.json", "-", stdin='{"a": "b"}')[0], 0)
        with open(os.path.join(self.cfg, "s.json"), encoding="utf-8") as f:
            self.assertEqual(f.read(), '{"a": "b"}')
        self.run_cli("set", "t.txt", "value")
        with open(os.path.join(self.cfg, "t.txt"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "value")

    def test_paths_are_refused(self):
        outside = os.path.join(self.root, "secret.txt")
        with open(outside, "w") as f:
            f.write("outside")
        for bad in ("../secret.txt", "..\\secret.txt", "sub/x.json", outside, ".."):
            code, out, err = self.run_cli("get", bad)
            self.assertEqual(code, 2, bad)
            self.assertNotIn("outside", out)
        self.assertEqual(self.run_cli("set", "../x", "v")[0], 2)
        self.assertFalse(os.path.exists(os.path.join(self.root, "x")))

    def test_bad_usage_is_exit_2(self):
        self.assertEqual(self.run_cli()[0], 2)
        self.assertEqual(self.run_cli("set", "only-name")[0], 2)


if __name__ == "__main__":
    unittest.main()
