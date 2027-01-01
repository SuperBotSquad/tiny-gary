"""
clip_qa.py - show a video clip to Gemini with a prompt and print what it says.

This is the one tool for model-based clip inspection: the QA workflows and final review.
A Gemini key is optional. Without one this tool says so and exits with code 3; the caller
then checks the clip another way (`speech_check.py`, and looking at frames directly).

Usage:
    python .agent/skills/clip_qa/src/clip_qa.py <video file> --prompt "<what to check>"
    python .agent/skills/clip_qa/src/clip_qa.py <video file> --prompt-file <file or - for stdin>
    python .agent/skills/clip_qa/src/clip_qa.py <video file> --prompt "..." --output <report file>
    python .agent/skills/clip_qa/src/clip_qa.py --check          # is a key configured? sends nothing

The model's answer goes to stdout and nothing else does; progress goes to stderr,
so a caller can parse stdout directly.

API key: the config `gemini.json`
(`{"api_key": "..."}`), else the older config `google_images.json` (same shape).

Exit codes: 0 answer printed, 1 failed (upload or model error), 2 bad arguments, 3 no key configured.
"""
import argparse
import json
import mimetypes
import os
import sys
import time

DEFAULT_MODEL = "gemini-2.5-flash"
CONFIG_FILES = ("gemini.json", "google_images.json")


def _log(msg):
    print(msg, file=sys.stderr, flush=True)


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


def get_api_key():
    """Return the Gemini API key, or None if none is configured."""
    harness = _load_config_harness()
    if harness is None:
        return None
    for name in CONFIG_FILES:
        try:
            raw = harness.get(name)
        except FileNotFoundError:
            raw = ""
        if not raw:
            continue
        try:
            key = (json.loads(raw).get("api_key") or "").strip()
        except ValueError:
            key = ""
        if key:
            return key
    return None


def analyze(video_path, prompt, model=DEFAULT_MODEL, temperature=0.3, max_output_tokens=8192):
    """Upload the clip, ask the model, delete the upload, return the model's text."""
    from google import genai  # noqa: PLC0415
    from google.genai import types  # noqa: PLC0415

    key = get_api_key()
    if not key:
        raise RuntimeError(
            f"No Gemini API key. Ask the operator to add the config {CONFIG_FILES[0]!r} with an api_key."
        )
    client = genai.Client(api_key=key)

    mime = mimetypes.guess_type(video_path)[0] or "video/mp4"
    _log(f"[clip_qa] uploading {os.path.basename(video_path)} ({os.path.getsize(video_path) / 1e6:.1f} MB)")
    upload = client.files.upload(file=video_path, config=types.UploadFileConfig(mime_type=mime))
    try:
        while upload.state.name == "PROCESSING":
            time.sleep(3)
            upload = client.files.get(name=upload.name)
        if upload.state.name == "FAILED":
            raise RuntimeError("The model service could not process the video.")
        _log(f"[clip_qa] asking {model}")
        response = client.models.generate_content(
            model=model,
            contents=[upload, prompt],
            config=types.GenerateContentConfig(temperature=temperature, max_output_tokens=max_output_tokens),
        )
        return response.text or ""
    finally:
        try:
            client.files.delete(name=upload.name)
        except Exception:  # noqa: BLE001 - cleanup only; the upload expires on its own
            pass


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Show a video clip to Gemini with a prompt and print the answer.")
    p.add_argument("video", nargs="?", help="Path to a local video file")
    p.add_argument("--prompt", help="What to check, as text")
    p.add_argument("--prompt-file", help="Read the prompt from a file, or - for stdin")
    p.add_argument("--model", default=DEFAULT_MODEL, help=f"Gemini model (default {DEFAULT_MODEL})")
    p.add_argument("--output", help="Also save the answer to this file")
    p.add_argument("--check", action="store_true", help="Only report whether an API key is configured. Sends nothing.")
    args = p.parse_args(argv)

    if args.check:
        ok = bool(get_api_key())
        print("key configured" if ok else "no key configured")
        return 0 if ok else 3

    if not args.video:
        p.error("a video file is required")
    if not os.path.isfile(args.video):
        p.error(f"not a file: {args.video}")
    if args.prompt and args.prompt_file:
        p.error("give --prompt or --prompt-file, not both")
    if args.prompt_file:
        prompt = sys.stdin.read() if args.prompt_file == "-" else open(args.prompt_file, encoding="utf-8").read()
    else:
        prompt = args.prompt
    if not prompt or not prompt.strip():
        p.error("a prompt is required (--prompt or --prompt-file)")

    if not get_api_key():
        _log("[clip_qa] not configured: no Gemini key. This check is optional - "
             "use speech_check.py and inspect frames directly instead.")
        return 3
    try:
        text = analyze(args.video, prompt, model=args.model)
    except Exception as e:  # noqa: BLE001 - one clear line for the caller, non-zero exit
        _log(f"[clip_qa] FAILED: {type(e).__name__}: {e}")
        return 1
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            f.write(text)
        _log(f"[clip_qa] saved to {args.output}")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
