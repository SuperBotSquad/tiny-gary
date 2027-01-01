#!/usr/bin/env python3
"""
forge.py - the agent's command line for Voice Forge (apps/voice-forge). One command per job,
over the app's REST API only (never its storage folder or database).

    python .agent/skills/voice_forge/src/forge.py status
    python .agent/skills/voice_forge/src/forge.py presets
    python .agent/skills/voice_forge/src/forge.py schema [--param pitch_semitones]
    python .agent/skills/voice_forge/src/forge.py process <in.wav> --out <out.wav> \
        [--preset "Elderly Voice"] [--param pitch_semitones=-3 --param reverb_space=small_room] \
        [--params '{"speed": 0.95}' | --params -]
    python .agent/skills/voice_forge/src/forge.py clips
    python .agent/skills/voice_forge/src/forge.py delete <audio_id> [--dry-run]

`process` uploads the file, applies the preset (if any) with your changes on top, downloads the
result and prints one RESULT line. Its "step" value is a ready-made recipe step for wherever the result is filed.

Address: the config `voice-forge.json` ({"base_url": ...}) if it exists,
else the app's documented local address http://127.0.0.1:3200.

Exit codes: 0 done, 1 the app refused or failed, 2 bad arguments, 3 Voice Forge not reachable.
"""

import argparse
import importlib.util
import json
import os
import sys

import httpx

DEFAULT_URL = "http://127.0.0.1:3200"
CONFIG_NAME = "voice-forge.json"
EXIT_FAILED, EXIT_ARGS, EXIT_UNREACHABLE = 1, 2, 3
_CONFIG_SKILL = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                             "..", "..", "config", "get_config.py"))


class ForgeError(Exception):
    def __init__(self, message, code=EXIT_FAILED):
        super().__init__(message)
        self.code = code


def _config_url():
    if not os.path.isfile(_CONFIG_SKILL):
        return None
    try:
        spec = importlib.util.spec_from_file_location("agent_config_skill", _CONFIG_SKILL)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        if hasattr(mod, "exists") and not mod.exists(CONFIG_NAME):
            return None
        raw = mod.get(CONFIG_NAME)
        return (json.loads(raw) or {}).get("base_url") if raw else None
    except Exception:  # noqa: BLE001 - a missing or unreadable optional config falls back to the default
        return None


def base_url():
    return (_config_url() or DEFAULT_URL).rstrip("/")


class Forge:
    def __init__(self, url=None):
        self.url = url or base_url()
        self.http = httpx.Client(base_url=self.url, timeout=600.0)

    def call(self, method, path, **kw):
        try:
            resp = self.http.request(method, path, **kw)
        except httpx.HTTPError as e:
            raise ForgeError(f"Voice Forge is not reachable at {self.url} ({type(e).__name__}). "
                             f"Is the app running? Start it only when the operator asks.", EXIT_UNREACHABLE) from e
        if resp.status_code >= 400:
            try:
                detail = resp.json().get("detail", resp.text)
            except ValueError:
                detail = resp.text
            hint = ""
            if resp.status_code == 500 and path.startswith("/api/presets"):
                hint = (" (If every preset call fails, the running app may be older than its code: "
                        "ask the operator to restart Voice Forge.)")
            raise ForgeError(f"{method} {path} -> {resp.status_code}: {str(detail)[:600]}{hint}")
        return resp

    def json(self, method, path, **kw):
        return self.call(method, path, **kw).json()


# --- helpers ------------------------------------------------------------------------

def parse_value(text):
    try:
        return json.loads(text)
    except ValueError:
        return text


def read_params(value):
    if not value:
        return {}
    raw = sys.stdin.read() if value == "-" else value
    try:
        params = json.loads(raw)
    except ValueError as e:
        raise ForgeError(f"--params is not valid JSON: {e}", EXIT_ARGS) from e
    if not isinstance(params, dict):
        raise ForgeError("--params must be a JSON object", EXIT_ARGS)
    return params


def find_preset(presets, wanted):
    """By id, exact name (any case), or a unique part of the name."""
    w = wanted.strip().lower()
    for p in presets:
        if p["id"].lower() == w or p["name"].lower() == w:
            return p
    hits = [p for p in presets if w in p["name"].lower()]
    if len(hits) == 1:
        return hits[0]
    names = ", ".join(f'"{p["name"]}"' for p in (hits or presets))
    raise ForgeError(f'No single preset matches "{wanted}". {"Matches" if hits else "Presets"}: {names}', EXIT_ARGS)


def check_params(params, schema):
    props = schema.get("schema", {}).get("properties", {})
    unknown = [k for k in params if k not in props]
    if unknown:
        raise ForgeError(f"Unknown parameter(s): {', '.join(unknown)}. Run `forge.py schema` for the list.", EXIT_ARGS)


def changed_from_defaults(params, defaults):
    return {k: v for k, v in params.items() if defaults.get(k) != v}


def step_text(preset, changes):
    parts = []
    if preset:
        parts.append(f'preset "{preset["name"]}"')
    if changes:
        parts.append(json.dumps(changes, separators=(",", ":"), ensure_ascii=False))
    return "voice_forge: " + (" + ".join(parts) if parts else "defaults (no change)")


def out(obj):
    sys.stdout.write("RESULT " + json.dumps(obj, ensure_ascii=True) + "\n")


# --- commands -----------------------------------------------------------------------

def cmd_status(f, args):
    health = f.json("GET", "/api/health")
    print(f"Voice Forge {health.get('version', '?')} at {f.url}: {health.get('status')}; "
          f"{health.get('presets_count')} presets, {health.get('audio_clips_count')} clips.")
    out(health)


def cmd_presets(f, args):
    presets = f.json("GET", "/api/presets")
    if not args.json:
        for p in presets:
            print(f'{p["category"]:<8} {p["name"]:<40} {p["description"][:70]}')
    out({"presets": [{k: p[k] for k in ("id", "name", "category", "description", "params")} for p in presets]}
        if args.json else {"count": len(presets)})


def cmd_schema(f, args):
    data = f.json("GET", "/api/schema")
    props = data["schema"]["properties"]
    names = [args.param] if args.param else list(props)
    for n in names:
        if n not in props:
            raise ForgeError(f"No parameter {n!r}. Known: {', '.join(props)}", EXIT_ARGS)
    if args.json:
        out({n: props[n] for n in names})
        return
    for n in names:
        p = props[n]
        kind = "|".join(p["enum"]) if "enum" in p else p.get("type", "")
        rng = f" [{p['minimum']}..{p['maximum']}]" if "minimum" in p and "maximum" in p else ""
        print(f"{n:<26} {kind}{rng}  default {p.get('default')!r}: {p.get('description', '')}")


def cmd_process(f, args):
    if not os.path.isfile(args.file):
        raise ForgeError(f"Input file not found: {args.file}", EXIT_ARGS)
    schema = f.json("GET", "/api/schema")
    defaults = schema.get("defaults", {})
    preset = find_preset(f.json("GET", "/api/presets"), args.preset) if args.preset else None
    params = dict(preset["params"]) if preset else dict(defaults)
    params.update(read_params(args.params))
    for pair in args.param or []:
        if "=" not in pair:
            raise ForgeError(f"--param expects name=value, got {pair!r}", EXIT_ARGS)
        k, v = pair.split("=", 1)
        params[k.strip()] = parse_value(v)
    check_params(params, schema)

    with open(args.file, "rb") as fh:
        clip = f.json("POST", "/api/audio", files={"file": (os.path.basename(args.file), fh, "application/octet-stream")})
    body = {"params": params}
    if preset:
        body["preset_id"] = preset["id"]
    render = f.json("POST", f"/api/audio/{clip['id']}/process", json=body)
    data = f.call("GET", f"/api/renders/{render['id']}/file", params={"download": 1}).content
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "wb") as fh:
        fh.write(data)
    if args.cleanup:
        f.call("DELETE", f"/api/audio/{clip['id']}")

    final = render.get("params", params)
    changes = changed_from_defaults(final, defaults)
    # the step names the preset plus only what was changed on top of it
    overrides = changed_from_defaults(final, preset["params"]) if preset else changes
    step = step_text(preset, overrides)
    print(f"Saved {args.out} ({render.get('duration_sec')} s) - {step[len('voice_forge: '):]}")
    out({"out": os.path.abspath(args.out), "audio_id": clip["id"], "render_id": render["id"],
         "preset": preset["name"] if preset else None, "overrides": overrides, "changed_params": changes,
         "duration_sec": render.get("duration_sec"), "cached": render.get("cached"),
         "kept_in_app": not args.cleanup, "step": step})


def cmd_clips(f, args):
    clips = f.json("GET", "/api/audio")
    clips = clips if isinstance(clips, list) else clips.get("items", [])
    for c in clips:
        print(f'{c["id"]}  {c.get("duration_sec", 0):>6.1f}s  {c.get("created_at", "")[:19]}  {c.get("filename")}')
    out({"count": len(clips), "ids": [c["id"] for c in clips]})


def cmd_delete(f, args):
    if args.dry_run:
        out({"dry_run": True, "would_send": [{"method": "DELETE", "path": f"/api/audio/{args.audio_id}"}]})
        return
    f.call("DELETE", f"/api/audio/{args.audio_id}")
    print(f"Deleted clip {args.audio_id} and its renders from Voice Forge.")
    out({"deleted": args.audio_id})


def build_parser():
    p = argparse.ArgumentParser(prog="forge.py", description="Voice Forge from the command line (REST API only).")
    sub = p.add_subparsers(dest="command", required=True, metavar="<command>")
    sub.add_parser("status", help="is Voice Forge up; version and counts").set_defaults(fn=cmd_status)
    sp = sub.add_parser("presets", help="list presets (name, category, description)")
    sp.add_argument("--json", action="store_true", help="include every preset's params")
    sp.set_defaults(fn=cmd_presets)
    sp = sub.add_parser("schema", help="every DSP parameter: type, range, default, meaning")
    sp.add_argument("--param", help="just this parameter")
    sp.add_argument("--json", action="store_true")
    sp.set_defaults(fn=cmd_schema)
    sp = sub.add_parser("process", help="file in -> adjusted WAV out (upload, process, download)")
    sp.add_argument("file")
    sp.add_argument("--out", required=True, help="where to save the processed WAV")
    sp.add_argument("--preset", help="preset name (any case, or a unique part of it) or id")
    sp.add_argument("--params", help="JSON object of parameters ('-' reads stdin); applied on top of the preset")
    sp.add_argument("--param", action="append", metavar="NAME=VALUE", help="one parameter, repeatable; applied last")
    sp.add_argument("--cleanup", action="store_true", help="delete the uploaded clip from Voice Forge afterwards")
    sp.set_defaults(fn=cmd_process)
    sub.add_parser("clips", help="list clips stored in Voice Forge").set_defaults(fn=cmd_clips)
    sp = sub.add_parser("delete", help="delete a stored clip and its renders")
    sp.add_argument("audio_id")
    sp.add_argument("--dry-run", action="store_true", help="show the delete, send nothing")
    sp.set_defaults(fn=cmd_delete)
    return p


def main(argv=None):
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    args = build_parser().parse_args(argv)
    try:
        args.fn(Forge(), args)
    except ForgeError as e:
        sys.stderr.write(f"forge: {e}\n")
        return e.code
    return 0


if __name__ == "__main__":
    sys.exit(main())
