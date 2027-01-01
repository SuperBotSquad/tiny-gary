"""Offline tests for studio.py generate / collect / stage --recipe.

    python -m pytest -q .agent/skills/snn_studio/tests

Runs the real studio.py and the real comfyui skill beside it, against a fake SNN Studio and a
fake ComfyUI (local HTTP servers). No GPU, no real Studio, nothing leaves this machine.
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
import uuid
from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Settings come only from the config skill, so the commands run from copies of the skills inside
# a throwaway agent folder: <root>/.agent/skills/{snn_studio,comfyui,config} and <root>/config/.
ROOT = os.path.join(tempfile.mkdtemp(), "agentroot")
SKILLS = os.path.dirname(SKILL)
for _name, _src in (("snn_studio", SKILL), ("comfyui", os.path.join(SKILLS, "comfyui")),
                    ("config", next(p for p in (os.path.join(SKILLS, "config-drive"), os.path.join(SKILLS, "config"))
                                    if os.path.isdir(p)))):
    shutil.copytree(_src, os.path.join(ROOT, ".agent", "skills", _name),
                    ignore=shutil.ignore_patterns("tests", "__pycache__", ".pytest_cache"))
os.makedirs(os.path.join(ROOT, "config"))
atexit.register(shutil.rmtree, os.path.dirname(ROOT), True)
STUDIO = os.path.join(ROOT, ".agent", "skills", "snn_studio", "src", "studio.py")


def write_config(name, settings):
    with open(os.path.join(ROOT, "config", name), "w", encoding="utf-8") as f:
        json.dump(settings, f)
sys.path.insert(0, os.path.join(SKILL, "src"))
import studio  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\nfake"


def _serve(handler_cls):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))


class FakeStudio:
    def __init__(self):
        self.uploads, self.takes, self.resolved = [], [], []
        fake = self

        class H(Handler):
            def do_GET(self):
                path = urlparse(self.path).path
                if path.startswith("/api/assets/"):
                    aid = path.rsplit("/", 1)[1]
                    return self.send(200, {"id": aid, "name": f"{aid}.png", "fileUrl": f"/uploads/{aid}.png"})
                if path.startswith("/uploads/"):
                    return self.send(200, PNG + path.encode(), "image/png")
                if path.startswith("/api/beats/"):
                    return self.send(200, {"id": path.rsplit("/", 1)[1], "videoId": "V1", "video": {"projectId": "P1"}})
                return self.send(404, {"error": "not found"})

            def do_POST(self):
                path = urlparse(self.path).path
                raw = self.body()
                if path == "/api/assets":
                    msg = BytesParser(policy=email_policy).parsebytes(
                        b"Content-Type: " + self.headers["Content-Type"].encode() + b"\r\n\r\n" + raw)
                    fields = {}
                    for part in msg.iter_parts():
                        name = part.get_param("name", header="content-disposition")
                        if name != "file":
                            fields[name] = part.get_payload(decode=True).decode("utf-8")
                    fake.uploads.append(fields)
                    aid = f"A{len(fake.uploads)}"
                    return self.send(200, {"asset": {"id": aid, "fileUrl": f"/uploads/{aid}.png"}, "deduplicated": False})
                if path.startswith("/api/beats/") and path.endswith("/takes"):
                    take = json.loads(raw)
                    fake.takes.append(take)
                    return self.send(200, {"id": f"T{len(fake.takes)}", "takeNumber": len(fake.takes),
                                           "tag": take.get("tag"), "isActive": take.get("isActive", False)})
                return self.send(404, {"error": "not found"})

            def do_PATCH(self):
                path = urlparse(self.path).path
                if path.startswith("/api/comments/"):
                    cid = path.rsplit("/", 1)[1]
                    fake.resolved.append(cid)
                    return self.send(200, {"id": cid, "resolved": True})
                return self.send(404, {"error": "not found"})

        self.server, self.url = _serve(H)


class FakeComfy:
    def __init__(self):
        self.prompts, self.uploads = {}, []
        self.hold = self.fail_next = False
        fake = self

        class H(Handler):
            def do_GET(self):
                path = urlparse(self.path).path
                if path == "/system_stats":
                    return self.send(200, {})
                if path == "/queue":
                    running = [[0, pid, {}, {}, []] for pid in fake.prompts] if fake.hold else []
                    return self.send(200, {"queue_running": running, "queue_pending": []})
                if path.startswith("/history/"):
                    pid = path.rsplit("/", 1)[1]
                    job = fake.prompts.get(pid)
                    return self.send(200, {} if (not job or fake.hold) else {pid: job})
                if path == "/view":
                    return self.send(200, PNG + b"-output", "image/png")
                return self.send(404, {})

            def do_POST(self):
                raw = self.body()
                if self.path == "/prompt":
                    wf = json.loads(raw)["prompt"]
                    pid = str(uuid.uuid4())
                    outputs = {nid: {"images": [{"filename": f"{n['inputs']['filename_prefix']}_00001_.png",
                                                 "subfolder": "", "type": "output"}]}
                               for nid, n in wf.items() if isinstance(n.get("inputs", {}).get("filename_prefix"), str)}
                    if fake.fail_next:
                        fake.fail_next = False
                        fake.prompts[pid] = {"status": {"completed": False, "messages": [
                            ["execution_error", {"exception_message": "CUDA out of memory"}]]}, "outputs": {}}
                    else:
                        fake.prompts[pid] = {"status": {"completed": True, "messages": []}, "outputs": outputs}
                    return self.send(200, {"prompt_id": pid})
                if self.path == "/upload/image":
                    name = raw.split(b'filename="', 1)[1].split(b'"', 1)[0].decode()
                    fake.uploads.append(name)
                    return self.send(200, {"name": name, "subfolder": "", "type": "input"})
                if self.path == "/free":
                    return self.send(200, {})
                return self.send(404, {})

        self.server, self.url = _serve(H)


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.studio, cls.comfy = FakeStudio(), FakeComfy()

    @classmethod
    def tearDownClass(cls):
        cls.studio.server.shutdown()
        cls.comfy.server.shutdown()

    def setUp(self):
        self.out = tempfile.mkdtemp()
        self.studio.uploads.clear(), self.studio.takes.clear(), self.studio.resolved.clear()

    def run_studio(self, args, stdin=None):
        write_config("snn-studio.json", {"base_url": self.studio.url, "agent_key": "", "agent_id": "tester"})
        write_config("comfyui.json", {"base_url": self.comfy.url, "namespace": "testns"})
        r = subprocess.run([sys.executable, STUDIO, *args], input=stdin, capture_output=True, timeout=90)
        return r.returncode, r.stdout.decode("utf-8"), r.stderr.decode("utf-8")


class Generate(Base):
    def test_asset_input_staged_with_full_recipe_and_plan_resolved(self):
        code, out, err = self.run_studio(
            ["generate", "qwen_image_edit", "--prompt", "same character, blue shirt", "--seed", "3",
             "--input", "image=asset:AS1", "--beat", "B1", "--tag", "start_image", "--label", "Take 1",
             "--plan", "C9", "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        result = json.loads(out)
        # the asset was downloaded and handed to ComfyUI as a namespaced upload
        self.assertIn("testns_AS1_AS1.png", self.comfy.uploads)
        self.assertEqual(result["inputAssetIds"], ["AS1"])
        # one asset uploaded with the mapped recipe
        self.assertEqual(len(self.studio.uploads), 1)
        up = self.studio.uploads[0]
        self.assertEqual(up["projectId"], "P1")
        self.assertEqual(up["sourceType"], "generated")
        self.assertEqual(up["generatorModel"], "qwen_image_edit")
        self.assertEqual(up["prompt"], "same character, blue shirt")
        self.assertEqual(up["seed"], "3")
        self.assertEqual(json.loads(up["inputAssetIds"]), ["AS1"])
        params = json.loads(up["paramsJson"])
        self.assertEqual(params["workflow"], "qwen_image_edit")
        self.assertEqual(params["promptId"], result["promptId"])
        self.assertEqual(params["label"], "Take 1")
        # on the beat as an unselected candidate, and the plan is closed
        self.assertEqual(self.studio.takes[0], {"assetId": "A1", "tag": "start_image", "label": "Take 1",
                                                "isActive": False, "rating": "needs_review"})
        self.assertEqual(self.studio.resolved, ["C9"])
        self.assertEqual(result["staged"][0]["takeNumber"], 1)
        self.assertEqual(result["planResolved"], "C9")

    def test_flag_values_never_become_the_workflow_name(self):
        code, out, err = self.run_studio(["generate", "--prompt", "a lighthouse", "--seed", "7", "flux_schnell",
                                          "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        self.assertEqual(len(json.loads(out)["outputs"]), 1)

    def test_prompt_on_stdin_utf8(self):
        prompt = "A sign that reads “OPEN” — café → 2027"
        code, out, err = self.run_studio(["generate", "flux_schnell", "--prompt-file", "-", "--seed", "1",
                                          "--beat", "B1", "--tag", "reference", "--out-dir", self.out],
                                         stdin=prompt.encode("utf-8"))
        self.assertEqual(code, 0, err)
        self.assertEqual(self.studio.uploads[0]["prompt"], prompt)
        self.assertNotIn("rating", self.studio.takes[0])  # reference takes get no rating

    def test_without_beat_nothing_is_staged(self):
        code, out, err = self.run_studio(["generate", "flux_schnell", "--prompt", "x", "--seed", "1",
                                          "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        result = json.loads(out)
        self.assertEqual(self.studio.uploads, [])
        self.assertTrue(os.path.isfile(result["outputs"][0]))
        self.assertIn("--recipe", result["next"])

    def test_comfy_failure_stages_nothing(self):
        self.comfy.fail_next = True
        code, out, err = self.run_studio(["generate", "flux_schnell", "--prompt", "x", "--seed", "1",
                                          "--beat", "B1", "--tag", "video", "--plan", "C1", "--out-dir", self.out])
        self.assertNotEqual(code, 0)
        self.assertIn("out of memory", err.lower())
        self.assertEqual((self.studio.uploads, self.studio.takes, self.studio.resolved), ([], [], []))

    def test_beat_needs_tag(self):
        code, _, err = self.run_studio(["generate", "flux_schnell", "--prompt", "x", "--beat", "B1"])
        self.assertEqual(code, 2)
        self.assertIn("--tag", err)


class LongRenders(Base):
    def test_no_wait_collect_stages_once(self):
        self.comfy.hold = True
        code, out, err = self.run_studio(["generate", "qwen_image_edit", "--prompt", "slow", "--seed", "2",
                                          "--input", "image=asset:AS7", "--beat", "B2", "--tag", "video",
                                          "--plan", "C2", "--out-dir", self.out, "--no-wait"])
        self.assertEqual(code, 0, err)
        pid = json.loads(out)["promptId"]
        self.assertEqual(self.studio.uploads, [])
        code, out, err = self.run_studio(["collect", pid, "--out-dir", self.out])
        self.assertEqual(code, 3, err)
        self.comfy.hold = False
        code, out, err = self.run_studio(["collect", pid, "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        first = json.loads(out)
        self.assertEqual(len(self.studio.uploads), 1)
        self.assertEqual(json.loads(self.studio.uploads[0]["inputAssetIds"]), ["AS7"])
        self.assertEqual(self.studio.resolved, ["C2"])
        # again: same result, nothing staged twice
        code, out, err = self.run_studio(["collect", pid, "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out), first)
        self.assertEqual((len(self.studio.uploads), len(self.studio.takes)), (1, 1))


class StageRecipe(Base):
    def test_stage_from_recipe_file(self):
        code, out, err = self.run_studio(["generate", "flux_schnell", "--prompt", "harbour at dusk", "--seed", "11",
                                          "--out-dir", self.out])
        self.assertEqual(code, 0, err)
        result = json.loads(out)
        code, out, err = self.run_studio(["stage", "--beat", "B3", "--tag", "start_image",
                                          "--file", result["outputs"][0], "--recipe", result["recipes"][0],
                                          "--inputs", "AS1,AS2"])
        self.assertEqual(code, 0, err)
        up = self.studio.uploads[0]
        self.assertEqual((up["prompt"], up["seed"], up["generatorModel"]), ("harbour at dusk", "11", "flux_schnell"))
        self.assertEqual(json.loads(up["inputAssetIds"]), ["AS1", "AS2"])
        self.assertEqual(json.loads(up["paramsJson"])["workflow"], "flux_schnell")


class DryRun(Base):
    def test_delete_is_shown_not_sent(self):
        # the fake Studio has no DELETE handler: a real send would fail with exit 1
        code, out, err = self.run_studio(["--dry-run", "take-delete", "T9"])
        self.assertEqual(code, 0, err)
        res = json.loads(out)
        self.assertTrue(res["dry_run"])
        self.assertEqual(res["would_send"], [{"method": "DELETE", "path": "/api/takes/T9", "params": None,
                                              "body": None, "files": None, "form": None}])

    def test_resolve_is_shown_not_sent(self):
        code, out, err = self.run_studio(["--dry-run", "call", "PATCH", "/api/comments/C1", "--set", "resolved=true"])
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["would_send"][0]["body"], {"resolved": True})
        self.assertEqual(self.studio.resolved, [])

    def test_generate_refuses_dry_run(self):
        code, _, err = self.run_studio(["--dry-run", "generate", "flux_schnell", "--prompt", "x"])
        self.assertEqual(code, 2)
        self.assertIn("does not apply", err)


class ExitCodes(Base):
    def test_unreachable_is_4(self):
        write_config("snn-studio.json", {"base_url": "http://127.0.0.1:9", "agent_key": "", "agent_id": "t"})
        r = subprocess.run([sys.executable, STUDIO, "whoami"], capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 4)

    def test_refused_is_1(self):
        code, _, _ = self.run_studio(["call", "GET", "/api/nothing-here"])
        self.assertEqual(code, 1)

    def test_bad_arguments_is_2(self):
        code, _, _ = self.run_studio(["take-delete"])
        self.assertEqual(code, 2)


class ArgSplit(unittest.TestCase):
    def test_split(self):
        keep, extra = studio.split_generate_args(
            ["generate", "--prompt", "a b", "wf", "--seed", "4", "--beat", "B", "--tag", "video", "--lora",
             "--override", "duration=5", "--input", "image=asset:X", "--set", "6.text=hi"])
        self.assertEqual(keep, ["generate", "wf", "--beat", "B", "--tag", "video", "--input", "image=asset:X"])
        self.assertEqual(extra, ["--prompt", "a b", "--seed", "4", "--lora", "--override", "duration=5",
                                 "--set", "6.text=hi"])

    def test_other_commands_untouched(self):
        argv = ["comment", "--beat", "B", "--text", "generate"]
        self.assertEqual(studio.split_generate_args(argv), (argv, []))


if __name__ == "__main__":
    unittest.main()
