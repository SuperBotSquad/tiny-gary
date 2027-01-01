"""Offline tests for elevenlabs.py: a fake ElevenLabs API, no key or credits needed."""
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
import elevenlabs as el  # noqa: E402

REAL_REQUEST = el._request

VOICES = {"voices": [
    {"voice_id": "v1", "name": "Daniel", "category": "premade",
     "labels": {"gender": "male", "age": "middle aged", "accent": "british", "use case": "news",
                "description": "steady broadcaster"}},
    {"voice_id": "v2", "name": "Lily", "category": "premade",
     "labels": {"gender": "female", "age": "young", "accent": "british", "use case": "narration",
                "description": "warm velvety"}},
    {"voice_id": "v3", "name": "Mine", "category": "cloned", "labels": {}},
]}


class FakeAPI:
    def __init__(self):
        self.calls = []

    def __call__(self, method, path, payload=None, accept="application/json"):
        self.calls.append((method, path, payload))
        if path == "/voices":
            return json.dumps(VOICES).encode()
        if path == "/models":
            return json.dumps([{"model_id": "eleven_turbo_v2_5", "name": "Turbo"}]).encode()
        if path == "/user/subscription":
            return json.dumps({"tier": "creator", "character_count": 10, "character_limit": 100}).encode()
        if path.startswith("/text-to-speech/"):
            return b"ID3fake-mp3"
        raise el.ElevenError("HTTP 404")


def run(argv, stdin=None):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err), mock.patch.object(sys, "stdin", io.StringIO(stdin or "")):
        code = el.main(argv)
    return code, out.getvalue(), err.getvalue()


def last_result(text):
    return json.loads([ln for ln in text.splitlines() if ln.startswith("RESULT ")][-1][7:])


class TestElevenLabs(unittest.TestCase):
    def setUp(self):
        self.api = FakeAPI()
        patches = [mock.patch.object(el, "_request", self.api),
                   mock.patch.object(el, "_config_key", return_value="test")]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.tmp = tempfile.mkdtemp()

    def test_voices_filters_all_words(self):
        code, out, _ = run(["voices", "--search", "british warm"])
        self.assertEqual(code, 0)
        self.assertEqual(last_result(out)["ids"], ["v2"])

    def test_voices_gender_and_json(self):
        code, out, _ = run(["voices", "--gender", "male", "--json"])
        data = json.loads(out)
        self.assertEqual([v["voice_id"] for v in data["voices"]], ["v1"])
        self.assertEqual(data["voices"][0]["use_case"], "news")

    def test_speak_writes_file_and_sends_settings(self):
        out_path = os.path.join(self.tmp, "sub", "vo.mp3")
        code, out, _ = run(["speak", "--voice-id", "v1", "--text", "Hello there.", "--out", out_path,
                            "--settings", "tight", "--style", "0.3"])
        self.assertEqual(code, 0)
        with open(out_path, "rb") as f:
            self.assertEqual(f.read(), b"ID3fake-mp3")
        method, path, payload = self.api.calls[-1]
        self.assertEqual(path, "/text-to-speech/v1")
        self.assertEqual(payload["model_id"], el.SPEAK_MODEL)
        self.assertEqual(payload["voice_settings"]["stability"], 0.60)
        self.assertEqual(payload["voice_settings"]["style"], 0.3)
        self.assertEqual(last_result(out)["characters"], len("Hello there."))

    def test_speak_reads_stdin(self):
        out_path = os.path.join(self.tmp, "vo.mp3")
        code, _, _ = run(["speak", "--voice-id", "v1", "--text", "-", "--out", out_path], stdin="Line one.\nLine two.\n")
        self.assertEqual(code, 0)
        self.assertEqual(self.api.calls[-1][2]["text"], "Line one.\nLine two.")

    def test_preview_defaults(self):
        out_path = os.path.join(self.tmp, "p.mp3")
        code, _, _ = run(["preview", "--voice-id", "v2", "--out", out_path])
        self.assertEqual(code, 0)
        payload = self.api.calls[-1][2]
        self.assertEqual(payload["text"], el.AUDITION_LINE)
        self.assertEqual(payload["model_id"], el.PREVIEW_MODEL)

    def test_dry_run_sends_nothing(self):
        out_path = os.path.join(self.tmp, "d.mp3")
        code, out, _ = run(["speak", "--voice-id", "v1", "--text", "Hi.", "--out", out_path, "--dry-run"])
        self.assertEqual(code, 0)
        self.assertEqual(self.api.calls, [])
        self.assertFalse(os.path.exists(out_path))
        self.assertTrue(last_result(out)["dry_run"])

    def test_bad_setting_is_exit_2(self):
        code, _, err = run(["speak", "--voice-id", "v1", "--text", "Hi.", "--out", "x.mp3", "--stability", "2"])
        self.assertEqual(code, 2)
        self.assertIn("between 0 and 1", err)

    def test_missing_args_is_exit_2(self):
        code, _, _ = run(["speak", "--voice-id", "v1", "--out", "x.mp3"])
        self.assertEqual(code, 2)

    def test_not_configured_is_exit_3(self):
        with mock.patch.object(el, "_config_key", return_value=""), \
                mock.patch.object(el, "_request", REAL_REQUEST):
            code, _, err = run(["voices"])
        self.assertEqual(code, 3)
        self.assertIn("not configured", err)

    def test_check(self):
        code, out, _ = run(["check", "--json"])
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out)["tier"], "creator")

    def test_check_without_usage_permission(self):
        real = self.api.__call__

        def no_user(method, path, *a, **k):
            if path == "/user/subscription":
                raise el.ElevenError("HTTP 401 missing user_read")
            return real(method, path, *a, **k)
        with mock.patch.object(el, "_request", no_user):
            code, out, _ = run(["check"])
        self.assertEqual(code, 0)
        self.assertIn("3 voices", out)
        self.assertIn("user_read", out)



if __name__ == "__main__":
    unittest.main()
