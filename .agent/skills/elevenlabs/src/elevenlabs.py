"""
elevenlabs.py - the ElevenLabs text-to-speech API from the command line.

    python .agent/skills/elevenlabs/src/elevenlabs.py check
    python .agent/skills/elevenlabs/src/elevenlabs.py voices [--search warm --gender female ...] [--json]
    python .agent/skills/elevenlabs/src/elevenlabs.py models [--json]
    python .agent/skills/elevenlabs/src/elevenlabs.py speak --voice-id ID --text "Line." --out vo.mp3
    python .agent/skills/elevenlabs/src/elevenlabs.py speak --voice-id ID --text - --out vo.mp3 < script.txt
    python .agent/skills/elevenlabs/src/elevenlabs.py preview --voice-id ID --out preview.mp3

`speak` and `preview` cost credits; add --dry-run to see the request without sending it.
Every command ends with one `RESULT {json}` line (with --json, the whole output is JSON).

Key: the config `elevenlabs.json` ({"api_key": "..."}), read through the sibling config skill. The skill is optional: with no key, every API command exits 3.

Exit codes: 0 done, 1 the API refused or failed, 2 bad arguments, 3 not configured or not reachable.
"""
import argparse
import importlib.util
import json
import os
import sys
import urllib.error
import urllib.request

BASE_URL = "https://api.elevenlabs.io/v1"
CONFIG_NAME = "elevenlabs.json"
EXIT_FAILED, EXIT_ARGS, EXIT_NOT_CONFIGURED = 1, 2, 3
_CONFIG_SKILL = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                             "..", "..", "config", "get_config.py"))

# Voice settings. "warm" suits most narration and ads; "tight" is a steadier, controlled read.
SETTINGS = {
    "warm": {"stability": 0.45, "similarity_boost": 0.80, "style": 0.15, "use_speaker_boost": True},
    "tight": {"stability": 0.60, "similarity_boost": 0.85, "style": 0.05, "use_speaker_boost": True},
}
SPEAK_MODEL = "eleven_multilingual_v2"     # best quality, for finals
PREVIEW_MODEL = "eleven_turbo_v2_5"        # fast and cheap, for auditions
AUDITION_LINE = ("Good evening. Tonight, a story that experts are calling entirely avoidable. "
                 "And yet, here we are.")


class ElevenError(Exception):
    def __init__(self, message, code=EXIT_FAILED):
        super().__init__(message)
        self.code = code


# --------------------------------------------------------------------------- key

def _config_key():
    if not os.path.isfile(_CONFIG_SKILL):
        return ""
    try:
        spec = importlib.util.spec_from_file_location("agent_config_skill", _CONFIG_SKILL)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        if hasattr(mod, "exists") and not mod.exists(CONFIG_NAME):
            return ""
        raw = mod.get(CONFIG_NAME)
        return ((json.loads(raw) or {}).get("api_key") or "").strip() if raw else ""
    except Exception:  # noqa: BLE001 - an unreadable optional config counts as not configured
        return ""


def api_key():
    key = _config_key()
    if not key or key == "YOUR_KEY_HERE":
        raise ElevenError(f"ElevenLabs is not configured (no API key in the config `{CONFIG_NAME}`). "
                          "This skill is optional.", EXIT_NOT_CONFIGURED)
    return key


# --------------------------------------------------------------------------- HTTP

def _request(method, path, payload=None, accept="application/json"):
    req = urllib.request.Request(
        BASE_URL + path, method=method,
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers={"xi-api-key": api_key(), "Accept": accept,
                 **({"Content-Type": "application/json"} if payload is not None else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.read()
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:500]
        raise ElevenError(f"ElevenLabs refused {method} {path}: HTTP {e.code} {body}") from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise ElevenError(f"ElevenLabs is not reachable ({e}).", EXIT_NOT_CONFIGURED) from e


def api_get(path):
    return json.loads(_request("GET", path).decode("utf-8"))


def api_tts(voice_id, payload):
    return _request("POST", f"/text-to-speech/{voice_id}", payload, accept="audio/mpeg")


# --------------------------------------------------------------------------- output

def result(data, as_json=False):
    if as_json:
        print(json.dumps(data, indent=2, ensure_ascii=False))
    else:
        print("RESULT " + json.dumps(data, ensure_ascii=False))


def voice_entry(v):
    labels = v.get("labels") or {}
    return {"voice_id": v.get("voice_id", ""), "name": v.get("name", ""),
            "category": v.get("category", ""), "gender": labels.get("gender", ""),
            "age": labels.get("age", ""), "accent": labels.get("accent", ""),
            "use_case": labels.get("use case", labels.get("use_case", "")),
            "description": labels.get("description", v.get("description", "") or ""),
            "labels": labels, "preview_url": v.get("preview_url", "")}


def filter_voices(voices, search=None, gender=None, age=None, accent=None, use_case=None):
    out = []
    for v in voices:
        if gender and v["gender"].lower() != gender.lower():
            continue
        if age and age.lower() not in v["age"].lower():
            continue
        if accent and accent.lower() not in v["accent"].lower():
            continue
        if use_case and use_case.lower() not in v["use_case"].lower():
            continue
        if search:
            hay = " ".join([v["name"], v["description"], v["use_case"], v["accent"], v["gender"], v["age"]]).lower()
            if not all(word in hay for word in search.lower().split()):
                continue
        out.append(v)
    return out


# --------------------------------------------------------------------------- commands

def cmd_check(args):
    voices = api_get("/voices").get("voices", [])
    data = {"configured": True, "voices": len(voices)}
    try:  # usage needs the key's user_read permission; not every key has it
        sub = api_get("/user/subscription")
        data.update(tier=sub.get("tier"), characters_used=sub.get("character_count"),
                    characters_limit=sub.get("character_limit"))
    except ElevenError:
        data["usage"] = "not available to this key (needs the user_read permission)"
    if not args.json:
        usage = (f"tier {data['tier']}, {data['characters_used']} of {data['characters_limit']} characters used"
                 if "tier" in data else data["usage"])
        print(f"ElevenLabs OK - {data['voices']} voices; usage: {usage}.")
    result(data, args.json)


def cmd_voices(args):
    voices = [voice_entry(v) for v in api_get("/voices").get("voices", [])]
    found = filter_voices(voices, args.search, args.gender, args.age, args.accent, args.use_case)
    shown = found[:args.limit] if args.limit else found
    if args.json:
        result({"count": len(found), "voices": shown}, True)
        return
    print(f"{'ID':<22} {'Name':<28} {'Gender':<8} {'Age':<12} {'Accent':<12} Use case")
    for v in shown:
        print(f"{v['voice_id']:<22} {v['name'][:27]:<28} {v['gender'][:7]:<8} {v['age'][:11]:<12} "
              f"{v['accent'][:11]:<12} {v['use_case']}")
    result({"count": len(found), "shown": len(shown), "ids": [v["voice_id"] for v in shown]})


def cmd_models(args):
    models = [{"model_id": m.get("model_id"), "name": m.get("name"),
               "can_do_text_to_speech": m.get("can_do_text_to_speech")} for m in api_get("/models")]
    if not args.json:
        for m in models:
            print(f"{m['model_id']:<36} {m['name']}")
    result({"count": len(models), "models": models} if args.json else {"count": len(models)}, args.json)


def read_text(args):
    if args.script:
        try:
            with open(args.script, encoding="utf-8") as f:
                return f.read().strip()
        except OSError as e:
            raise ElevenError(f"cannot read the script file: {e}", EXIT_ARGS) from e
    if args.text == "-":
        return sys.stdin.read().strip()
    return (args.text or "").strip()


def voice_settings(args):
    settings = dict(SETTINGS[args.settings])
    for name, value in (("stability", args.stability), ("similarity_boost", args.similarity),
                        ("style", args.style)):
        if value is not None:
            if not 0.0 <= value <= 1.0:
                raise ElevenError(f"--{name.split('_')[0]} must be between 0 and 1", EXIT_ARGS)
            settings[name] = value
    if args.no_speaker_boost:
        settings["use_speaker_boost"] = False
    return settings


def cmd_speak(args, default_text=None, default_model=SPEAK_MODEL):
    text = read_text(args) or (default_text or "")
    if not text:
        raise ElevenError("nothing to say: give --text, --text - (stdin) or --script", EXIT_ARGS)
    model = args.model or default_model
    payload = {"text": text, "model_id": model, "voice_settings": voice_settings(args)}
    info = {"out": os.path.abspath(args.out), "voice_id": args.voice_id, "model": model,
            "settings": payload["voice_settings"], "characters": len(text)}
    if args.dry_run:
        print(f"Dry run: would send {len(text)} characters to voice {args.voice_id} ({model}); nothing sent.")
        result({**info, "dry_run": True})
        return
    audio = api_tts(args.voice_id, payload)
    os.makedirs(os.path.dirname(info["out"]) or ".", exist_ok=True)
    with open(info["out"], "wb") as f:
        f.write(audio)
    print(f"Saved {args.out} ({len(audio) // 1024} KB, {len(text)} characters, {model}).")
    result({**info, "bytes": len(audio)})


def build_parser():
    p = argparse.ArgumentParser(prog="elevenlabs.py", description="ElevenLabs text-to-speech from the command line.")
    sub = p.add_subparsers(dest="command", required=True)

    s = sub.add_parser("check", help="is a key configured and working; usage this period")
    s.add_argument("--json", action="store_true")

    s = sub.add_parser("voices", help="list or search the voices in the account")
    s.add_argument("--search", help="words that must all appear in name, description, use case, accent, gender or age")
    s.add_argument("--gender")
    s.add_argument("--age")
    s.add_argument("--accent")
    s.add_argument("--use-case", dest="use_case")
    s.add_argument("--limit", type=int, default=0, help="show at most this many (default all)")
    s.add_argument("--json", action="store_true", help="full voice entries as JSON")

    s = sub.add_parser("models", help="list the models")
    s.add_argument("--json", action="store_true")

    for name, helptext in (("speak", f"text to an MP3 (default model {SPEAK_MODEL})"),
                           ("preview", f"a short audition MP3 (default model {PREVIEW_MODEL}, default line)")):
        s = sub.add_parser(name, help=helptext)
        s.add_argument("--voice-id", required=True)
        g = s.add_mutually_exclusive_group(required=(name == "speak"))
        g.add_argument("--text", help='the words; "-" reads them from stdin')
        g.add_argument("--script", help="a UTF-8 text file with the words")
        s.add_argument("--out", required=True, help="output .mp3 path")
        s.add_argument("--model")
        s.add_argument("--settings", choices=sorted(SETTINGS), default="warm",
                       help="voice settings to start from (default warm)")
        s.add_argument("--stability", type=float)
        s.add_argument("--similarity", type=float, help="similarity boost, 0-1")
        s.add_argument("--style", type=float)
        s.add_argument("--no-speaker-boost", action="store_true")
        s.add_argument("--dry-run", action="store_true", help="show the request; send nothing, spend nothing")
    return p


def main(argv=None):
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as e:
        return EXIT_ARGS if e.code not in (0, None) else 0
    try:
        if args.command == "check":
            cmd_check(args)
        elif args.command == "voices":
            cmd_voices(args)
        elif args.command == "models":
            cmd_models(args)
        elif args.command == "speak":
            cmd_speak(args)
        elif args.command == "preview":
            cmd_speak(args, default_text=AUDITION_LINE, default_model=PREVIEW_MODEL)
    except ElevenError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return e.code
    return 0


if __name__ == "__main__":
    sys.exit(main())
