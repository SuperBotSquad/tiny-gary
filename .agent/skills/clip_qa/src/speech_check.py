"""
speech_check.py - a local check of a clip's speech. No key, no network.

Pulls the audio out of a clip, transcribes it with Whisper on this machine, and (when the
script is given) reports how much of the scripted dialogue was actually spoken.

    python .agent/skills/clip_qa/src/speech_check.py <video> [--expect "the scripted words"] [--expect-file <file>]

Prints one JSON object: {"speech": true|false, "transcript": "...", "match": 0.0-1.0 or null, "pass": true|false, "issues": [...]}

It checks sound only. It cannot see the picture: a clip that passes here still needs its
frames looked at (see `.agent/workflows/qa-video-clip.md`).

Needs ffmpeg on the PATH and the `openai-whisper` package.
Exit codes: 0 pass, 1 fail, 2 bad arguments, 3 whisper or ffmpeg is not installed.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

MATCH_FLOOR = 0.40  # below this share of scripted content words, the audio is wrong or garbled


def check(video_path, expected_text=None, model_name="base"):
    if not shutil.which("ffmpeg"):
        return 3, {"error": "ffmpeg is not installed or not on the PATH"}
    try:
        import whisper
    except ImportError:
        return 3, {"error": "the openai-whisper package is not installed (pip install openai-whisper)"}

    fd, wav = tempfile.mkstemp(suffix="_speech.wav")
    os.close(fd)
    try:
        r = subprocess.run(
            ["ffmpeg", "-y", "-i", video_path, "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1", wav],
            capture_output=True,
        )
        if r.returncode != 0 or os.path.getsize(wav) < 8000:
            return 1, {"speech": False, "transcript": "", "match": None, "pass": False,
                       "issues": ["the clip has no usable audio track"]}
        transcript = (whisper.load_model(model_name).transcribe(wav, fp16=False).get("text") or "").strip()
    finally:
        if os.path.exists(wav):
            os.unlink(wav)

    issues, match = [], None
    if len(transcript.split()) < 2:
        issues.append("no speech detected")
    elif expected_text:
        words = [w for w in re.findall(r"[a-z0-9']+", expected_text.lower()) if len(w) >= 4]
        if words:
            heard = transcript.lower()
            match = round(sum(1 for w in words if w in heard) / len(words), 2)
            if match < MATCH_FLOOR:
                issues.append(f"only {match:.0%} of the scripted content words were heard")
    result = {"speech": len(transcript.split()) >= 2, "transcript": transcript, "match": match,
              "pass": not issues, "issues": issues}
    return (0 if not issues else 1), result


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Local speech check for a clip (Whisper, no key).")
    p.add_argument("video")
    p.add_argument("--expect", help="The dialogue the clip should contain")
    p.add_argument("--expect-file", help="Read the expected dialogue from a file")
    p.add_argument("--model", default="base", help="Whisper model (default base)")
    args = p.parse_args(argv)
    if not os.path.isfile(args.video):
        p.error(f"not a file: {args.video}")
    expected = args.expect
    if args.expect_file:
        with open(args.expect_file, encoding="utf-8") as f:
            expected = f.read()
    code, result = check(args.video, expected, args.model)
    print(json.dumps(result, ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())
