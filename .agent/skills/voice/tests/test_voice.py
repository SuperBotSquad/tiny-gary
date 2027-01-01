"""Offline tests for the voice skill: a temporary voice library and a fake elevenlabs command."""
import io
import json
import os
import sys
import tempfile
import textwrap
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
import catalog  # noqa: E402
import find_voice  # noqa: E402

FAKE_ELEVEN = textwrap.dedent('''
    import json, sys, os
    args = sys.argv[1:]
    if args[0] == "voices":
        print(json.dumps({"count": 3, "voices": [
            {"voice_id": "v1", "name": "Daniel", "category": "premade", "gender": "male", "accent": "british",
             "age": "middle aged", "use_case": "news", "description": "steady"},
            {"voice_id": "v2", "name": "Lily", "category": "premade", "gender": "female", "accent": "british",
             "age": "young", "use_case": "narration", "description": "warm"},
            {"voice_id": "v3", "name": "Mine", "category": "cloned", "gender": "", "accent": "", "age": "",
             "use_case": "", "description": ""}]}))
    elif args[0] == "preview":
        out = args[args.index("--out") + 1]
        with open(os.environ["FAKE_LOG"], "a") as f:
            f.write(json.dumps(args) + "\\n")
        if "--dry-run" not in args:
            os.makedirs(os.path.dirname(out), exist_ok=True)
            open(out, "wb").write(b"mp3")
        print("RESULT {}")
    else:
        sys.exit(2)
''')


def run(module, argv):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = module.main(argv)
    return code, out.getvalue(), err.getvalue()


class Library(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        lib = self.root / "data" / "voice-library"
        (lib / "project-voices" / "anchors").mkdir(parents=True)
        (lib / "project-voices" / "characters").mkdir(parents=True)
        (lib / "project-voices" / "anchors" / "host.mp3").write_bytes(b"x" * 2048)
        (lib / "project-voices" / "characters" / "goblin.mp3").write_bytes(b"x")
        (lib / "project-voices" / "index.json").write_text(json.dumps({
            "names": {"hosty": "anchors/host.mp3", "anchor-primary": "anchors/host.mp3"},
            "roles": {"anchor-primary": "anchors/host.mp3"}}), encoding="utf-8")
        (lib / "roles.json").write_text(json.dumps({
            "assignments": {"v1": ["anchor-primary", "narrator"]},
            "models": {"v1": "eleven_multilingual_v2"},
            "previews": [{"voice_id": "v1", "name": "Daniel", "label": "anchor-primary"},
                         {"voice_id": "v2", "name": "Lily", "label": "narrator-alt"}],
            "audition_line": "This is {name}."}), encoding="utf-8")
        fake = self.root / "fake_eleven.py"
        fake.write_text(FAKE_ELEVEN, encoding="utf-8")
        self.log = self.root / "calls.log"
        self.lib = lib
        patches = [mock.patch.dict(os.environ, {"FAKE_LOG": str(self.log)}),
                   mock.patch.object(catalog, "ELEVEN", fake)]
        for mod in (catalog, find_voice):
            patches.append(mock.patch.object(mod, "LIBRARY", lib))
        patches += [mock.patch.object(catalog, "ROLES_JSON", lib / "roles.json"),
                    mock.patch.object(find_voice, "LOCAL_DIR", lib / "project-voices"),
                    mock.patch.object(find_voice, "BY_ROLE_DIR", lib / "by-role"),
                    mock.patch.object(find_voice, "CATALOG_JSON", lib / "catalog.json"),
                    mock.patch.object(find_voice, "INDEX_JSON", lib / "project-voices" / "index.json")]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)


class TestCatalog(Library):
    def test_build_writes_catalog_and_roles(self):
        code, out, err = run(catalog, ["build"])
        self.assertEqual(code, 0, err)
        cat = json.loads((self.lib / "catalog.json").read_text(encoding="utf-8"))
        roles = {v["voice_id"]: v["roles"] for v in cat["voices"]}
        self.assertEqual(roles, {"v1": ["anchor-primary", "narrator"], "v2": ["narrator"], "v3": ["custom"]})
        self.assertEqual(cat["voices"][0]["voice_id"], "v3")  # non-premade first
        narr = json.loads((self.lib / "by-role" / "narrator.json").read_text(encoding="utf-8"))
        self.assertEqual({v["voice_id"] for v in narr["voices"]}, {"v1", "v2"})
        self.assertTrue((self.lib / "README.md").exists())

    def test_build_dry_run_writes_nothing(self):
        code, out, _ = run(catalog, ["build", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertFalse((self.lib / "catalog.json").exists())
        self.assertIn('"dry_run": true', out)

    def test_previews_filter_skip_and_settings(self):
        code, out, err = run(catalog, ["previews", "--roles", "narrator"])
        self.assertEqual(code, 0, err)
        calls = [json.loads(ln) for ln in self.log.read_text().splitlines()]
        self.assertEqual(len(calls), 1)
        args = calls[0]
        self.assertEqual(args[args.index("--text") + 1], "This is Lily.")
        self.assertEqual(args[args.index("--stability") + 1], "0.7")  # narrator settings
        self.assertTrue((self.lib / "previews" / "narrator-alt__v2.mp3").exists())
        code, out, _ = run(catalog, ["previews", "--roles", "narrator"])  # second run skips
        self.assertIn('"skipped": 1', out)

    def test_previews_without_list_is_exit_2(self):
        (self.lib / "roles.json").write_text("{}", encoding="utf-8")
        code, _, err = run(catalog, ["previews"])
        self.assertEqual(code, 2)
        self.assertIn("previews", err)


class TestFindVoice(Library):
    def test_role_local_first(self):
        code, out, _ = run(find_voice, ["--role", "anchor-primary", "--json"])
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual(data["local"][0]["file"], "anchors/host.mp3")
        self.assertTrue(data["local"][0]["exists"])

    def test_role_from_catalog_after_build(self):
        run(catalog, ["build"])
        code, out, _ = run(find_voice, ["--role", "narrator", "--json"])
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual({v["voice_id"] for v in data["catalog"]}, {"v1", "v2"})
        self.assertTrue(any("elevenlabs.py preview --voice-id" in s for s in data["next"]))

    def test_old_catalog_field_still_read(self):
        (self.lib / "catalog.json").write_text(json.dumps({"voices": [
            {"voice_id": "old", "name": "Old", "snn_roles": ["villain"]}]}), encoding="utf-8")
        code, out, _ = run(find_voice, ["--role", "villain", "--catalog-only", "--json"])
        self.assertEqual(json.loads(out)["catalog"][0]["voice_id"], "old")

    def test_name_and_search(self):
        code, out, _ = run(find_voice, ["--name", "Hosty"])
        self.assertEqual(code, 0)
        self.assertIn("anchors/host.mp3", out)
        self.assertTrue(out.strip().splitlines()[-1].startswith("RESULT "))
        run(catalog, ["build"])
        code, out, _ = run(find_voice, ["--search", "warm british", "--catalog-only", "--json"])
        self.assertEqual(json.loads(out)["catalog"][0]["voice_id"], "v2")  # two words match

    def test_nothing_found_is_exit_1(self):
        code, out, _ = run(find_voice, ["--name", "nobody-at-all"])
        self.assertEqual(code, 1)
        self.assertIn("elevenlabs.py voices --search", out)

    def test_list_local(self):
        code, out, _ = run(find_voice, ["--list-local", "--json"])
        data = json.loads(out)
        self.assertEqual(sorted(data["groups"]), ["anchors", "characters"])

    def test_bad_args_exit_2(self):
        code, _, _ = run(find_voice, [])
        self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
