---
name: clip_qa
description: Checks a rendered video clip. Shows it to Gemini with a prompt (optional, needs a key), or checks its speech locally with Whisper (no key).
---

# Clip QA Skill

Two commands for checking a clip after it renders. The rules for what to check and what counts as a pass are in `.agent/workflows/qa-video-clip.md`; this skill is only the tools.

## 1. Ask a vision model about the clip (optional)

```bash
python .agent/skills/clip_qa/src/clip_qa.py <video> --prompt "<what to check>"
python .agent/skills/clip_qa/src/clip_qa.py <video> --prompt-file <file, or - for stdin> [--output <report file>]
python .agent/skills/clip_qa/src/clip_qa.py --check        # is a key configured? sends nothing
```

- Prints the model's answer and nothing else on stdout. Progress goes to stderr.
- The clip is uploaded to Google for the check and deleted afterwards.
- **Key:** the config `gemini.json` (`{"api_key": "..."}`), read through the config skill.
- **No key is normal.** The command prints "not configured" and exits with code `3`. That is not a failure of the clip. Use the local check below and look at the frames yourself.
- Exit codes: `0` answer printed, `1` upload or model error, `2` bad arguments, `3` no key.

## 2. Check the speech locally (no key)

```bash
python .agent/skills/clip_qa/src/speech_check.py <video> --expect "<the scripted dialogue>"
```

- Transcribes the clip's audio with Whisper on this machine and reports how much of the scripted dialogue was spoken.
- Prints one JSON object: `speech`, `transcript`, `match`, `pass`, `issues`.
- It checks sound only. It cannot see the picture.
- Needs `ffmpeg` and the `openai-whisper` package. Exit `3` if either is missing.

## Without either

An agent that can read images checks the picture directly: pull frames with ffmpeg into the project's `temp/` and look at them. `qa-video-clip.md` says which frames and what to look for.
