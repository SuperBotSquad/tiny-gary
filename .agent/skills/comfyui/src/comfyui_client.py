"""
ComfyUI API Client - submit workflows to a running ComfyUI server and pull results.

Usage:
    from comfyui_client import ComfyUIClient
    cu = ComfyUIClient()

    prompt_id = cu.queue_prompt(workflow_dict)
    history = cu.wait_for_completion(prompt_id)
    files = cu.get_output_files(history)
    cu.download_output(files[0], dest_path)

    # Inputs go up through the API too (never copy into ComfyUI's folders)
    name = cu.upload_input('start.png', name='myagent_myproject_start.png')
    workflow['137']['inputs']['image'] = name

    # Free VRAM between heavy generations (skipped automatically if the queue is busy)
    cu.free_memory()

Settings come only from the `comfyui.json` config, read through the agent's standard config
skill (.agent/skills/config/get_config.py):
    {"base_url": "http://127.0.0.1:8188", "namespace": "optional-prefix"}
If it is not set, the client stops with a message naming the missing config.
"""

import importlib.util
import json
import os
import time
import uuid

import httpx

CONFIG_FILE = 'comfyui.json'
# The standard config skill is a sibling of this skill: .agent/skills/config/get_config.py
_CONFIG_SKILL = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                             '..', '..', 'config', 'get_config.py'))


def _read_config(name):
    """Read one config through the agent's config skill. Returns '' if it is not set."""
    if not os.path.isfile(_CONFIG_SKILL):
        return ''
    spec = importlib.util.spec_from_file_location('agent_config_skill', _CONFIG_SKILL)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.get(name) or ''


def read_settings(config_file=CONFIG_FILE):
    """The comfyui.json config as a dict ({} if it is not set or not valid JSON)."""
    try:
        return json.loads(_read_config(config_file) or '{}') or {}
    except ValueError:
        return {}


class ComfyUIError(RuntimeError):
    """Raised when a queued prompt finishes with an error (e.g. OOM, missing model)."""


class ComfyUIClient:
    """Talks to a running ComfyUI server's HTTP API. Never touches the browser UI."""

    def __init__(self, config_file=CONFIG_FILE):
        # base_url is the only setting: point it at another server and everything follows,
        # because inputs go up with upload_input() and outputs come down with download_output().
        self.base_url = self._load_base_url(config_file).rstrip('/')
        self.client_id = str(uuid.uuid4())
        self.client = httpx.Client(timeout=60.0)

    @staticmethod
    def _load_base_url(filename):
        raw = _read_config(filename).strip()
        if not raw:
            raise FileNotFoundError(
                f'ComfyUI config {filename!r} is not set. Ask the operator to add it through the '
                f'config skill, e.g. {{"base_url": "http://127.0.0.1:8188"}}.'
            )
        cfg = json.loads(raw)
        if not cfg.get('base_url'):
            raise ValueError(f'ComfyUI config {filename!r} has no base_url.')
        return cfg['base_url']

    def is_alive(self, timeout=5.0):
        """True if the server responds. False (not an exception) if it's down or hung."""
        try:
            resp = self.client.get(f'{self.base_url}/system_stats', timeout=timeout)
            return resp.status_code == 200
        except httpx.HTTPError:
            return False

    def get_memory(self):
        """Free and total RAM and VRAM in GB, as the server reports them."""
        resp = self.client.get(f'{self.base_url}/system_stats')
        resp.raise_for_status()
        stats = resp.json()
        system, devices = stats.get('system', {}), stats.get('devices') or [{}]
        values = {'ram_free_gb': system.get('ram_free'), 'ram_total_gb': system.get('ram_total'),
                  'vram_free_gb': devices[0].get('vram_free'), 'vram_total_gb': devices[0].get('vram_total')}
        return {k: round(v / 1024 ** 3, 1) for k, v in values.items() if v is not None}

    # --- Queueing ---

    def queue_prompt(self, workflow):
        """Submit an API-format workflow dict. Returns the prompt_id."""
        payload = {'prompt': workflow, 'client_id': self.client_id}
        resp = self.client.post(f'{self.base_url}/prompt', json=payload)
        if resp.status_code != 200:
            raise ComfyUIError(f'Queue rejected ({resp.status_code}): {resp.text}')
        data = resp.json()
        if 'error' in data:
            raise ComfyUIError(f"Workflow validation failed: {data['error']}")
        return data['prompt_id']

    def get_queue(self):
        resp = self.client.get(f'{self.base_url}/queue')
        resp.raise_for_status()
        return resp.json()

    def get_history(self, prompt_id):
        resp = self.client.get(f'{self.base_url}/history/{prompt_id}')
        resp.raise_for_status()
        data = resp.json()
        return data.get(prompt_id)

    def wait_for_completion(self, prompt_id, timeout=1800, poll_interval=2):
        """Poll history until the prompt finishes. Raises ComfyUIError on failure/timeout.
        Time spent waiting in queue_pending behind another agent's job does not count
        against the execution timeout."""
        start = time.time()
        while time.time() - start < timeout:
            entry = self.get_history(prompt_id)
            if entry:
                status = entry.get('status', {})
                if status.get('completed'):
                    return entry
                for msg in status.get('messages', []):
                    if msg[0] == 'execution_error':
                        raise ComfyUIError(f'Execution error: {msg[1]}')
            else:
                # If our prompt_id is still waiting in queue_pending behind another agent's job,
                # reset the execution timer so queue wait time doesn't trigger a false timeout.
                try:
                    q = self.get_queue()
                    pending_ids = [item[1] for item in q.get('queue_pending', []) if len(item) > 1]
                    if prompt_id in pending_ids:
                        start = time.time()
                except Exception:
                    pass
            if not self.is_alive(timeout=5.0):
                raise ComfyUIError(
                    'ComfyUI server stopped responding mid-run (often a VRAM/out-of-memory hang). '
                    'Check GPU memory; the ComfyUI process may need a manual restart.'
                )
            time.sleep(poll_interval)
        raise ComfyUIError(f'Timed out after {timeout}s waiting on prompt {prompt_id}')

    def interrupt(self, prompt_id=None, force=False):
        """Cancel the currently executing job. In multi-agent mode, pass prompt_id
        to ensure we only interrupt if our own job is the one currently running."""
        if not force and prompt_id is not None:
            try:
                q = self.get_queue()
                running_ids = [item[1] for item in q.get('queue_running', []) if len(item) > 1]
                if prompt_id not in running_ids:
                    print(f'  [Queue] Prompt {prompt_id} is not the active running job — skipping /interrupt.')
                    return False
            except Exception as e:
                print(f'  [Queue] Queue check failed ({e}) — skipping /interrupt to be safe.')
                return False
        resp = self.client.post(f'{self.base_url}/interrupt')
        resp.raise_for_status()
        return True

    def free_memory(self, unload_models=True, free_memory=True, force=False):
        """Safely ask ComfyUI to unload models / free VRAM ONLY when the queue is empty.
        Never evicts models while another agent's job is running or pending unless force=True."""
        if not force:
            try:
                q = self.get_queue()
                running = q.get('queue_running', [])
                pending = q.get('queue_pending', [])
                if running or pending:
                    print(
                        f'  [Memory] Queue busy ({len(running)} running, {len(pending)} pending) '
                        f'— skipping /free to protect active/queued jobs.'
                    )
                    return False
            except Exception as e:
                print(f'  [Memory] Queue check failed ({e}) — skipping /free to be safe.')
                return False
        resp = self.client.post(
            f'{self.base_url}/free',
            json={'unload_models': unload_models, 'free_memory': free_memory},
        )
        resp.raise_for_status()
        print('  [Memory] VRAM cleared.')
        return True

    # --- Inputs ---

    def upload_input(self, path, name=None, subfolder='', overwrite=True):
        """Send a local file (image, audio or video) to the server's input folder over the API.

        Returns the name to put in a LoadImage / LoadAudio / LoadVideo node. This is how every
        input reaches ComfyUI - never copy files into its folders - so the same call works
        whether the server is on this machine or a remote one.
        Namespace the name (`<agent>_<project>_...`) so agents sharing the queue don't collide.
        """
        if not os.path.isfile(path):
            raise FileNotFoundError(f'Input file not found: {path}')
        filename = name or os.path.basename(path)
        with open(path, 'rb') as f:
            resp = self.client.post(
                f'{self.base_url}/upload/image',
                files={'image': (filename, f, 'application/octet-stream')},
                data={'type': 'input', 'subfolder': subfolder, 'overwrite': 'true' if overwrite else 'false'},
                timeout=600.0,
            )
        if resp.status_code != 200:
            raise ComfyUIError(f'Input upload rejected ({resp.status_code}): {resp.text[:300]}')
        data = resp.json()
        sub = data.get('subfolder') or ''
        return f"{sub}/{data['name']}" if sub else data['name']

    # --- Outputs ---

    def get_output_files(self, history_entry):
        """Extract [{filename, subfolder, type}, ...] for every saved image/video in a
        completed history entry."""
        files = []
        outputs = history_entry.get('outputs', {})
        for node_output in outputs.values():
            for kind in ('images', 'videos', 'audio', 'gifs'):
                for item in node_output.get(kind, []):
                    files.append({
                        'filename': item['filename'],
                        'subfolder': item.get('subfolder', ''),
                        'type': item.get('type', 'output'),
                    })
        return files

    def download_output(self, file_info, dest_path):
        """Download one output file (from get_output_files) to a local path."""
        params = {
            'filename': file_info['filename'],
            'subfolder': file_info.get('subfolder', ''),
            'type': file_info.get('type', 'output'),
        }
        resp = self.client.get(f'{self.base_url}/view', params=params)
        resp.raise_for_status()
        os.makedirs(os.path.dirname(dest_path) or '.', exist_ok=True)
        with open(dest_path, 'wb') as f:
            f.write(resp.content)
        return dest_path

    # --- Introspection ---

    def get_object_info(self, node_class=None):
        """Get node schemas - useful for validating model filenames, samplers, etc.
        before queueing (e.g. confirm a checkpoint dropdown actually has your file)."""
        url = f'{self.base_url}/object_info'
        if node_class:
            url += f'/{node_class}'
        resp = self.client.get(url)
        resp.raise_for_status()
        return resp.json()

    # --- Convenience: run and pull outputs in one call ---

    def run(self, workflow, timeout=1800, poll_interval=2):
        """Queue a workflow, wait for it, and return the list of output files
        (not yet downloaded - see get_output_files/download_output)."""
        prompt_id = self.queue_prompt(workflow)
        history = self.wait_for_completion(prompt_id, timeout=timeout, poll_interval=poll_interval)
        return self.get_output_files(history)
