---
name: elevenlabs
description: ElevenLabs text-to-speech from the command line - list and search the account's voices, audition a voice, and render a line or a whole script to MP3. Optional; needs an API key. Check the voice skill first, which looks for an existing voice before anything is generated.
---

# ElevenLabs Skill

One command, `src/elevenlabs.py`, over the ElevenLabs REST API. Standard library only.

## Setup (optional)

The key comes from the config `elevenlabs.json`, read through the config skill:
```json
{ "api_key": "YOUR_KEY_HERE" }
```
Without a key every API command says "not configured" and exits `3`. Voices can be made without it.

## Commands

```bash
E="python .agent/skills/elevenlabs/src/elevenlabs.py"

$E check                                          # key works? voice count, and usage if the key may read it
$E voices                                         # every voice in the account
$E voices --search "warm" --gender female --accent british --use-case narration --limit 10
$E voices --json                                  # full entries (labels, preview URL) for scripts
$E models

$E preview --voice-id <ID> --out preview.mp3      # standard audition line, fast model
$E preview --voice-id <ID> --text "One line from the script." --out preview.mp3
$E speak   --voice-id <ID> --text "The line." --out vo.mp3
$E speak   --voice-id <ID> --text - --out vo.mp3 < script.txt      # long text on stdin
$E speak   --voice-id <ID> --script script.txt --out vo.mp3 --settings tight --stability 0.7
$E speak   --voice-id <ID> --text "The line." --out vo.mp3 --dry-run   # shows the request, spends nothing
```

- `preview` and `speak` cost credits; `check`, `voices` and `models` do not.
- `--search` words must all appear somewhere in the voice's name, description, use case, accent, gender or age.
- Each command ends with one `RESULT {...}` line (`speak`: out, voice_id, model, settings, characters, bytes).
  With `--json`, `voices`, `models` and `check` print only JSON.
- Exit codes: 0 done, 1 the API refused or failed (its message is shown), 2 bad arguments,
  3 not configured or not reachable.

## Models and settings

| | Model | Use |
|---|---|---|
| `preview` default | `eleven_turbo_v2_5` | auditions: fast and cheap |
| `speak` default | `eleven_multilingual_v2` | finals: best quality |

`--model` overrides either. Voice settings start from `--settings warm` (stability 0.45, similarity 0.80,
style 0.15: natural, expressive) or `--settings tight` (0.60 / 0.85 / 0.05: steady, controlled), and
`--stability`, `--similarity`, `--style` (each 0 to 1) and `--no-speaker-boost` adjust them.

## Picking a voice

ElevenLabs labels voices by gender, age, accent, use case and description. Filter on those with
`voices`, `preview` two or three candidates with the same line, and let the operator choose by ear.
