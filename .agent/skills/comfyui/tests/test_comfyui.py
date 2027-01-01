"""Offline tests for the comfyui skill: a fake ComfyUI server, no GPU, no real server.

    python -m pytest -q .agent/skills/comfyui/tests

Each test runs the real command-line tools (generate.py, moss_edit.py) against a local fake
server that speaks the parts of the ComfyUI HTTP API the skill uses.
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
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Settings come only from the config skill, so the tests run a copy of this skill inside a
# throwaway agent folder: <root>/.agent/skills/{comfyui,config} and <root>/config/comfyui.json.
ROOT = os.path.join(tempfile.mkdtemp(), 'agentroot')
shutil.copytree(SKILL, os.path.join(ROOT, '.agent', 'skills', 'comfyui'),
                ignore=shutil.ignore_patterns('tests', '__pycache__', '.pytest_cache'))
# the disk-backed config skill (an install may keep a differently-backed one as `config` and the
# disk one as `config-drive`); the copy is always named `config`, where the skill looks for it
_DISK_CONFIG = next(p for p in (os.path.join(SKILL, '..', 'config-drive'), os.path.join(SKILL, '..', 'config'))
                    if os.path.isdir(p))
shutil.copytree(_DISK_CONFIG, os.path.join(ROOT, '.agent', 'skills', 'config'),
                ignore=shutil.ignore_patterns('__pycache__'))
os.makedirs(os.path.join(ROOT, 'config'))
atexit.register(shutil.rmtree, os.path.dirname(ROOT), True)
CONFIG = os.path.join(ROOT, 'config', 'comfyui.json')
GENERATE = os.path.join(ROOT, '.agent', 'skills', 'comfyui', 'src', 'tools', 'generate.py')
MOSS = os.path.join(ROOT, '.agent', 'skills', 'comfyui', 'src', 'tools', 'moss_edit.py')


def write_config(settings=None):
    """Point the copy at a server (or remove the config with None)."""
    if settings is None:
        if os.path.exists(CONFIG):
            os.remove(CONFIG)
        return
    with open(CONFIG, 'w', encoding='utf-8') as f:
        json.dump(settings, f)
PNG = b'\x89PNG\r\n\x1a\nfake-image-bytes'


class FakeComfy:
    """Records what was queued and uploaded; finishes every job at once (or fails it)."""

    def __init__(self):
        self.prompts, self.uploads, self.frees = {}, [], 0
        self.fail_next = False
        self.hold = False  # True: jobs stay unfinished (history empty)
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, body, ctype='application/json'):
                data = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(code)
                self.send_header('Content-Type', ctype)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                url = urlparse(self.path)
                if url.path == '/system_stats':
                    return self._send(200, {'system': {'ram_free': 8 * 1024 ** 3, 'ram_total': 32 * 1024 ** 3},
                                            'devices': [{'vram_free': 4 * 1024 ** 3, 'vram_total': 16 * 1024 ** 3}]})
                if url.path == '/queue':
                    # a held (unfinished) job shows as running, as on a real server
                    running = [[i, pid, {}, {}, []] for i, pid in enumerate(fake.prompts)] if fake.hold else []
                    return self._send(200, {'queue_running': running, 'queue_pending': []})
                if url.path.startswith('/history/'):
                    pid = url.path.split('/')[-1]
                    job = fake.prompts.get(pid)
                    if not job or fake.hold:
                        return self._send(200, {})
                    return self._send(200, {pid: job['history']})
                if url.path == '/view':
                    q = parse_qs(url.query)
                    return self._send(200, PNG + q['filename'][0].encode(), 'image/png')
                return self._send(404, {'error': 'not found'})

            def do_POST(self):
                length = int(self.headers.get('Content-Length') or 0)
                body = self.rfile.read(length)
                if self.path == '/prompt':
                    workflow = json.loads(body)['prompt']
                    pid = str(uuid.uuid4())
                    outputs = {}
                    for node_id, node in workflow.items():
                        prefix = node.get('inputs', {}).get('filename_prefix')
                        if isinstance(prefix, str):
                            outputs[node_id] = {'images': [{'filename': f'{prefix}_00001_.png',
                                                            'subfolder': '', 'type': 'output'}]}
                    if fake.fail_next:
                        fake.fail_next = False
                        history = {'status': {'completed': False, 'messages': [
                            ['execution_error', {'exception_message': 'CUDA out of memory'}]]}, 'outputs': {}}
                    else:
                        history = {'status': {'completed': True, 'messages': []}, 'outputs': outputs}
                    fake.prompts[pid] = {'workflow': workflow, 'history': history}
                    return self._send(200, {'prompt_id': pid, 'number': len(fake.prompts)})
                if self.path == '/upload/image':
                    # multipart: pull the filename out of the Content-Disposition line
                    name = body.split(b'filename="', 1)[1].split(b'"', 1)[0].decode()
                    fake.uploads.append(name)
                    return self._send(200, {'name': name, 'subfolder': '', 'type': 'input'})
                if self.path == '/free':
                    fake.frees += 1
                    return self._send(200, {})
                return self._send(404, {'error': 'not found'})

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.url = f'http://127.0.0.1:{self.server.server_address[1]}'
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = FakeComfy()

    @classmethod
    def tearDownClass(cls):
        cls.fake.stop()

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.out = os.path.join(self.tmp, 'out')

    def run_tool(self, args, tool=GENERATE, stdin=None, url=True):
        write_config({'base_url': self.fake.url} if url else None)
        return subprocess.run([sys.executable, tool, *args], input=stdin, capture_output=True, timeout=60)

    def last_workflow(self):
        return list(self.fake.prompts.values())[-1]['workflow']


class Generate(Base):
    def test_text_to_image_writes_output_and_recipe(self):
        r = self.run_tool(['flux_schnell', '--prompt', 'a lighthouse at dawn', '--seed', '42',
                           '--namespace', 'testns', '--label', 'take 1', '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        result = json.loads(r.stdout)  # --json: stdout is only the result
        self.assertEqual(len(result['outputs']), 1)
        out = result['outputs'][0]
        self.assertTrue(os.path.isfile(out))
        self.assertTrue(os.path.basename(out).startswith('testns_'))
        with open(result['recipes'][0], encoding='utf-8') as f:
            recipe = json.load(f)
        self.assertEqual(recipe['generator'], 'comfyui')
        self.assertEqual(recipe['workflow'], 'flux_schnell')
        self.assertEqual(recipe['prompt'], 'a lighthouse at dawn')
        self.assertEqual(str(recipe['seed']), '42')
        self.assertEqual(recipe['label'], 'take 1')
        self.assertEqual(recipe['output'], os.path.basename(out))
        self.assertEqual(recipe['prompt_id'], result['promptId'])
        # the save node really got the namespace
        prefixes = [n['inputs']['filename_prefix'] for n in self.last_workflow().values()
                    if 'filename_prefix' in n.get('inputs', {})]
        self.assertTrue(prefixes and all(p.startswith('testns_') for p in prefixes))

    def test_namespace_from_config(self):
        write_config({'base_url': self.fake.url, 'namespace': 'cfgagent'})
        r = subprocess.run([sys.executable, GENERATE, 'flux_schnell', '--prompt', 'x', '--seed', '1',
                            '--out-dir', self.out, '--json'], capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertTrue(os.path.basename(json.loads(r.stdout)['outputs'][0]).startswith('cfgagent_'))

    def test_no_config_names_the_missing_config(self):
        r = self.run_tool(['flux_schnell', '--prompt', 'x', '--seed', '1', '--out-dir', self.out], url=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('comfyui.json', (r.stdout + r.stderr).decode())

    def test_input_file_is_uploaded_namespaced_and_recorded(self):
        ref = os.path.join(self.tmp, 'character.png')
        with open(ref, 'wb') as f:
            f.write(PNG)
        r = self.run_tool(['qwen_image_edit', '--prompt', 'same character, blue shirt', '--seed', '3',
                           '--input', f'image={ref}', '--namespace', 'testns', '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertIn('testns_character.png', self.fake.uploads)
        recipe = json.loads(r.stdout)['recipe']
        self.assertEqual(recipe['inputs']['image'], {'file': 'character.png', 'server_name': 'testns_character.png'})
        loaders = [n['inputs'].get('image') for n in self.last_workflow().values()
                   if n.get('class_type', '').startswith('LoadImage')]
        self.assertIn('testns_character.png', loaders)

    def test_prompt_from_stdin_utf8(self):
        prompt = 'A sign that reads “OPEN” — café, naïve, 2026 → 2027'
        r = self.run_tool(['flux_schnell', '--prompt-file', '-', '--seed', '5', '--out-dir', self.out, '--json'],
                          stdin=prompt.encode('utf-8'))
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertEqual(json.loads(r.stdout)['recipe']['prompt'], prompt)

    def test_prompt_from_stdin_windows_line_endings(self):
        r = self.run_tool(['flux_schnell', '--prompt-file', '-', '--seed', '5', '--out-dir', self.out, '--json'],
                          stdin='line one\r\nline two\r\n'.encode('utf-8'))
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertNotIn('\r', json.loads(r.stdout)['recipe']['prompt'])

    def test_execution_error_exits_nonzero_and_writes_nothing(self):
        self.fake.fail_next = True
        r = self.run_tool(['flux_schnell', '--prompt', 'x', '--seed', '1', '--out-dir', self.out, '--json'])
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('out of memory', (r.stderr + r.stdout).decode().lower())
        written = [f for _, _, fs in os.walk(self.out) for f in fs if not f.endswith('.json') or 'recipe' in f]
        self.assertEqual(written, [])

    def test_unknown_field_is_a_clear_error(self):
        r = self.run_tool(['flux_schnell', '--prompt', 'x', '--override', 'no_such_field=1', '--out-dir', self.out])
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('Named fields', r.stderr.decode())

    def test_status_reports_memory(self):
        r = self.run_tool(['status'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        info = json.loads(r.stdout)
        self.assertEqual((info['ram_free_gb'], info['vram_total_gb']), (8.0, 16.0))

    def test_vibevoice_sends_text_voice_and_the_small_model(self):
        ref = os.path.join(self.tmp, 'narrator.wav')
        with open(ref, 'wb') as f:
            f.write(b'RIFF')
        r = self.run_tool(['vibevoice_1_5b', '--prompt', 'Good evening.', '--seed', '7', '--input', f'voice1={ref}',
                           '--namespace', 'testns', '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        nodes = {n['class_type']: n['inputs'] for n in self.last_workflow().values()}
        self.assertEqual(nodes['LoadAudio']['audio'], 'testns_narrator.wav')
        self.assertEqual(nodes['VibeVoiceSingleSpeakerNode']['text'], 'Good evening.')
        self.assertEqual(nodes['VibeVoiceSingleSpeakerNode']['model'], 'VibeVoice-1.5B')
        self.assertEqual(nodes['SaveAudio']['filename_prefix'], 'testns_vibevoice_1_5b')

    def test_list_needs_no_server(self):
        r = self.run_tool(['list'], url=False)
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertIn('flux_schnell', r.stdout.decode())


class LongRenders(Base):
    def test_no_wait_then_collect_once(self):
        self.fake.hold = True
        r = self.run_tool(['flux_schnell', '--prompt', 'slow one', '--seed', '9', '--out-dir', self.out,
                           '--no-wait', '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        pid = json.loads(r.stdout)['promptId']
        # still rendering -> exit 3
        r = self.run_tool(['collect', pid, '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 3, r.stderr.decode())
        self.fake.hold = False
        r = self.run_tool(['collect', pid, '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        result = json.loads(r.stdout)
        self.assertTrue(os.path.isfile(result['outputs'][0]))
        with open(result['recipes'][0], encoding='utf-8') as f:
            self.assertEqual(json.load(f)['prompt'], 'slow one')
        # collecting again is safe and changes nothing
        r = self.run_tool(['collect', pid, '--out-dir', self.out, '--json'])
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertEqual(json.loads(r.stdout)['outputs'], result['outputs'])

    def test_collect_unknown_job(self):
        r = self.run_tool(['collect', 'no-such-id', '--out-dir', self.out])
        self.assertEqual(r.returncode, 1)


class MossEdit(Base):
    def test_inline_layout_runs_through_generate(self):
        layout = {'summary': {'caption': 'a bakery storefront'},
                  'items': [{'label': 'text', 'caption': 'gold lettering', 'text': 'OPEN', 'bbox': [-440, -300, -330, 300]}]}
        r = self.run_tool(['run', '--layout-json', json.dumps(layout), '--seed', '7', '--namespace', 'testns',
                           '--out-dir', self.out, '--json'], tool=MOSS)
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        sent = json.dumps(self.last_workflow())
        self.assertIn('OPEN', sent)
        self.assertIn('abs_centralized', sent)
        result = json.loads(r.stdout)
        self.assertTrue(os.path.isfile(result['recipes'][0]))

    def test_layout_from_stdin(self):
        layout = {'summary': {'caption': 'a quiet harbour'}, 'items': []}
        r = self.run_tool(['run', '--layout', '-', '--seed', '7', '--out-dir', self.out, '--json'], tool=MOSS,
                          stdin=json.dumps(layout).encode('utf-8'))
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        self.assertIn('a quiet harbour', json.dumps(self.last_workflow()))


class Bundle(unittest.TestCase):
    def test_every_bundled_workflow_is_consistent(self):
        wf_dir = os.path.join(SKILL, 'src', 'workflows')
        names = sorted(f[:-9] for f in os.listdir(wf_dir) if f.endswith('.api.json'))
        self.assertTrue(names)
        for name in names:
            with open(os.path.join(wf_dir, name + '.api.json'), encoding='utf-8') as f:
                graph = json.load(f)
            meta_path = os.path.join(wf_dir, name + '.meta.json')
            self.assertTrue(os.path.isfile(meta_path), f'{name}: no meta.json')
            with open(meta_path, encoding='utf-8') as f:
                meta = json.load(f)
            for field, (node_id, key) in meta.get('overrides', {}).items():
                self.assertIn(node_id, graph, f'{name}: field {field} points at missing node {node_id}')
                self.assertIn(key, graph[node_id]['inputs'], f'{name}: field {field} -> {node_id}.{key} missing')

    def test_no_agent_or_app_names(self):
        banned = ('gary', 'snn', 'stage-beat', 'asset:', 'henry')
        for root, _, files in os.walk(SKILL):
            if 'tests' in root or '__pycache__' in root:
                continue
            for fn in files:
                with open(os.path.join(root, fn), encoding='utf-8', errors='ignore') as f:
                    text = f.read().lower()
                for word in banned:
                    self.assertNotIn(word, text, f'{fn} mentions {word!r}')


if __name__ == '__main__':
    unittest.main()
