"""
SNN Studio API client - the ONLY way the agent talks to SNN Studio.

Everything goes over the Studio's REST API. This module never opens the Studio's
database and never reads or writes its storage folder, so it works the same
whether the Studio runs on this machine or on a remote host.

Where the Studio lives is one setting. The config `snn-studio.json` holds:

    {"base_url": "http://127.0.0.1:3100", "agent_key": "", "agent_id": "my-agent"}

The agent's work is recorded under `agent_id`. A local Studio needs no key; `agent_key` is only for a
hosted Studio locked with agent keys (AGENT_API_KEYS in its .env).

Usage:
    from studio_client import StudioClient
    st = StudioClient()
    project = st.request("POST", "/api/projects", json={"title": "My Project"})
    result = st.upload("clip.mp4", projectId=project["id"], generatorModel="minimax-h3-ref2va",
                       prompt="...", sourceType="generated")
"""

import hashlib
import json
import mimetypes
import os
import sys
import time
from pathlib import Path

import httpx

CONFIG_FILE = "snn-studio.json"
# <agent root>/.agent/skills/snn_studio/src: the agent is named after its own folder unless the config says otherwise
DEFAULT_AGENT_ID = Path(__file__).resolve().parents[4].name.lower().replace(" ", "-")
DEFAULT_BASE_URL = "http://127.0.0.1:3100"


class StudioError(RuntimeError):
    """An API call failed. `status` is the HTTP status (0 when the Studio was unreachable)."""

    def __init__(self, message, status=0, details=None):
        super().__init__(message)
        self.status = status
        self.details = details


def _load_config_harness():
    """Locate config.py the same way every skill does - walk up until found."""
    d = os.path.dirname(os.path.abspath(__file__))
    while True:
        for candidate in (d, os.path.join(d, "config")):
            if os.path.isfile(os.path.join(candidate, "config.py")):
                if candidate not in sys.path:
                    sys.path.insert(0, candidate)
                import config  # noqa: PLC0415

                return config
        parent = os.path.dirname(d)
        if parent == d:
            return None
        d = parent


def load_settings(base_url=None, agent_id=None):
    """Resolve {base_url, agent_key, agent_id}.

    Everything comes from the config; only the address may be overridden by an argument (--base-url).
    The key only ever comes from the config - there is no fallback for it.
    """
    cfg = {}
    harness = _load_config_harness()
    if harness is not None:
        try:
            raw = harness.get(CONFIG_FILE)
            if raw:
                cfg = json.loads(raw)
        except FileNotFoundError:
            cfg = {}
    # The address is not a secret, so an install with no config yet falls back to the Studio's
    # documented local address. The key has no fallback: without it a Studio that requires
    # sign-in answers 401 and the error names the missing config.
    url = base_url or cfg.get("base_url") or DEFAULT_BASE_URL
    return {
        "base_url": url.rstrip("/"),
        "agent_key": cfg.get("agent_key") or None,
        "agent_id": agent_id or cfg.get("agent_id") or DEFAULT_AGENT_ID,
    }


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


# Recipe fields an asset can carry. The Studio stores them on the asset so a good
# result is repeatable and a bad one is a recorded lesson.
RECIPE_FIELDS = ("sourceType", "generatorModel", "prompt", "negativePrompt", "seed", "inputAssetIds", "paramsJson")
META_FIELDS = ("name", "mediaType", "folderId", "projectId", "notes", "tags") + RECIPE_FIELDS


class StudioClient:
    def __init__(self, base_url=None, agent_id=None, timeout=120.0):
        s = load_settings(base_url, agent_id)
        self.base_url = s["base_url"]
        self.agent_id = s["agent_id"]
        self.has_key = bool(s["agent_key"])
        headers = {"X-Agent-Id": self.agent_id}
        if s["agent_key"]:
            headers["X-Agent-Key"] = s["agent_key"]
        self.http = httpx.Client(base_url=self.base_url, headers=headers, timeout=timeout)

    # --- core -----------------------------------------------------------------

    def request(self, method, path, json=None, params=None, files=None, data=None, timeout=None):
        """Call the API and return the parsed JSON body. Raises StudioError on any failure."""
        try:
            kwargs = {"json": json, "params": params, "files": files, "data": data}
            if timeout is not None:
                kwargs["timeout"] = timeout
            resp = self.http.request(method.upper(), path, **kwargs)
            # A busy Studio occasionally answers a read or a metadata update with a bare 5xx.
            # Those calls are safe to repeat; uploads and other POSTs are not retried.
            attempts = 0
            while resp.status_code >= 500 and method.upper() in ("GET", "PATCH") and files is None and attempts < 3:
                attempts += 1
                time.sleep(1.5 * attempts)
                resp = self.http.request(method.upper(), path, **kwargs)
        except httpx.HTTPError as e:
            raise StudioError(
                f"SNN Studio is unreachable at {self.base_url} ({type(e).__name__}: {e}). "
                f"Stop and report - do not carry on without Studio tracking."
            ) from e
        if resp.status_code >= 400:
            try:
                body = resp.json()
                msg = body.get("error") or resp.text
                details = body.get("details")
            except ValueError:
                msg, details = resp.text[:500], None
            if resp.status_code == 401 and not self.has_key:
                msg += f" (this Studio is locked with agent keys and config {CONFIG_FILE!r} has no agent_key - ask the operator to add it)"
            raise StudioError(f"{method.upper()} {path} -> {resp.status_code}: {msg}", resp.status_code, details)
        if not resp.content:
            return None
        ctype = resp.headers.get("content-type", "")
        return resp.json() if "application/json" in ctype else resp.text

    def get(self, path, **params):
        return self.request("GET", path, params={k: v for k, v in params.items() if v is not None} or None)

    # --- assets ---------------------------------------------------------------

    def find_by_hash(self, file_hash, include_archived=False):
        """Assets whose bytes match this SHA-256, across every project and the shared library."""
        res = self.get("/api/assets", hash=file_hash, scope="all", includeArchived="true" if include_archived else None)
        return res["items"]

    def find_file(self, path):
        """Is this local file already in the Studio? Returns matching assets (possibly empty)."""
        return self.find_by_hash(sha256_file(path))

    def upload(self, path, **meta):
        """Upload a local file as an asset (multipart). Returns {"asset": {...}, "deduplicated": bool}.

        Files are sent as bytes, never as a server-side path, so this works against a remote Studio.
        The Studio de-duplicates on SHA-256: the same bytes in the same project return the existing asset.
        """
        if not os.path.isfile(path):
            raise StudioError(f"File not found: {path}")
        unknown = set(meta) - set(META_FIELDS)
        if unknown:
            raise StudioError(f"Unknown asset fields: {sorted(unknown)}")
        fields = {}
        for k, v in meta.items():
            if v is None:
                continue
            fields[k] = json.dumps(v) if isinstance(v, (list, dict)) else str(v)
        mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
        with open(path, "rb") as f:
            return self.request(
                "POST", "/api/assets",
                files={"file": (os.path.basename(path), f, mime)},
                data=fields,
                timeout=1800.0,
            )

    def replace_file(self, asset_id, path):
        mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
        with open(path, "rb") as f:
            return self.request("POST", f"/api/assets/{asset_id}/replace",
                                files={"file": (os.path.basename(path), f, mime)}, timeout=1800.0)

    def download(self, url_or_asset, dest, proxy=False):
        """Download an asset's media (or any /uploads/... URL) to a local path."""
        if isinstance(url_or_asset, dict):
            url = (url_or_asset.get("proxyUrl") if proxy else None) or url_or_asset["fileUrl"]
        else:
            url = url_or_asset
        # Accept a full URL, and undo shells (Git Bash) that rewrite a leading "/uploads/..." into a disk path.
        marker = url.replace("\\", "/").find("/uploads/")
        if marker < 0:
            raise StudioError(f"Not a Studio media URL (expected /uploads/...): {url}")
        url = url.replace("\\", "/")[marker:]
        os.makedirs(os.path.dirname(os.path.abspath(dest)) or ".", exist_ok=True)
        try:
            with self.http.stream("GET", url, timeout=1800.0) as resp:
                if resp.status_code >= 400:
                    raise StudioError(f"GET {url} -> {resp.status_code}", resp.status_code)
                with open(dest, "wb") as f:
                    for chunk in resp.iter_bytes(1024 * 1024):
                        f.write(chunk)
        except httpx.HTTPError as e:
            raise StudioError(f"Download failed from {self.base_url}{url}: {e}") from e
        return dest

    # --- beats, takes, comments -------------------------------------------------

    def beat(self, beat_id):
        return self.get(f"/api/beats/{beat_id}")

    def beat_context(self, beat_id):
        """(beat, videoId, projectId) - the ids needed to file an asset or a comment against a beat."""
        beat = self.beat(beat_id)
        video_id = beat["videoId"]
        project_id = (beat.get("video") or {}).get("projectId")
        if not project_id:
            project_id = self.get(f"/api/videos/{video_id}")["projectId"]
        return beat, video_id, project_id

    def comment(self, beat_id, content, request_retake=False, timecode=None):
        _, video_id, _ = self.beat_context(beat_id)
        body = {"content": content}
        if request_retake:
            body["requestRetake"] = True
        if timecode is not None:
            body["timecode"] = timecode
        return self.request("POST", f"/api/videos/{video_id}/beats/{beat_id}/comments", json=body)

    def comment_on_video(self, video_id, content):
        """A comment on the whole video (not one beat)."""
        return self.request("POST", f"/api/videos/{video_id}/comments", json={"content": content})

    def comment_on_project(self, project_id, content):
        """A comment on the whole project. `project_id` may be the id or the slug."""
        return self.request("POST", f"/api/projects/{project_id}/comments", json={"content": content})

    def resolve_comment(self, comment_id, resolved=True):
        return self.request("PATCH", f"/api/comments/{comment_id}", json={"resolved": resolved})

    def add_take(self, beat_id, asset_id, **fields):
        body = {"assetId": asset_id, **{k: v for k, v in fields.items() if v is not None}}
        return self.request("POST", f"/api/beats/{beat_id}/takes", json=body)

    # --- assembly -------------------------------------------------------------

    def wait_for_assembly(self, job_id, timeout=3600, poll=3.0, on_progress=None):
        start = time.time()
        while True:
            job = self.get(f"/api/assembly/{job_id}")
            if job["status"] in ("completed", "failed"):
                return job
            if on_progress:
                on_progress(job)
            if time.time() - start > timeout:
                raise StudioError(f"Assembly {job_id} still {job['status']} after {timeout}s")
            time.sleep(poll)
