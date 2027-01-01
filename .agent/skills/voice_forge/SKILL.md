---
name: voice_forge
description: Adjust an existing voice recording (pitch, formant, speed, tone, effects) with the Voice Forge app (apps/voice-forge). One command - file in, adjusted WAV out - over its REST API. Use it to tweak a character voice reference or a rendered clip's audio when the voice is close but not right. It does not create or clone voices.
---

# Voice Forge Skill

**App:** `apps/voice-forge/`, the agent's own app (README at `apps/voice-forge/README.md`; web UI and
API docs at its address, `/docs`).
**Rule:** REST API only. Never touch its `storage/` folder or its database.
**Address:** the config `voice-forge.json` (`{"base_url": ...}`) if it
exists, else the app's documented local address `http://127.0.0.1:3200`.

## What it is for

Voice Forge is a deterministic audio processor: FFmpeg plus sample-level DSP. Nothing in it is AI.
It takes a spoken audio file and returns an altered copy. Use it when:
- a character's **voice reference** (for example, a voice ripped from a generated clip) is nearly
  right but needs to be deeper, brighter, slower, rougher, and so on;
- the **full audio of a rendered clip** is nearly right and a retake is not worth it.

Do not use it to invent a voice. New voices come from a voice or video model first.

## Commands

```bash
F="python .agent/skills/voice_forge/src/forge.py"

$F status                                  # up? version, preset and clip counts (exit 3 = not reachable)
$F presets                                 # name, category, description (--json adds each preset's params)
$F schema                                  # every parameter: type, range, default, meaning
$F schema --param formant_shift_semitones  # just one

# File in -> adjusted WAV out (upload, process, download in one command)
$F process voice_raw.wav --out voice_older.wav --preset "Elderly Voice"
$F process voice_raw.wav --out voice_deeper.wav --param pitch_semitones=-3 --param formant_shift_semitones=-2
$F process clip_audio.wav --out clip_room.wav --preset "elderly" --param reverb_space=small_room --param reverb_mix=0.15
$F process voice_raw.wav --out out.wav --params - < params.json     # a JSON object on stdin

$F clips                                   # clips stored in the app
$F delete <audio_id> [--dry-run]           # remove a stored clip and its renders (--dry-run: show, send nothing)
```

- `--preset` takes the name in any case, a unique part of it, or the id. The preset's own settings
  are kept and your `--params` / `--param` changes go on top (the app on its own would drop the
  preset's settings when params are sent; the command merges them for you).
- Parameter names are checked against the app's schema before anything is uploaded.
- The uploaded clip stays in the app so the operator can compare in the web UI; add `--cleanup` to
  delete it afterwards.
- It prints one `RESULT {...}` line: `out`, `audio_id`, `render_id`, `preset`, `overrides` (your
  changes on top of the preset), `changed_params` (everything that differs from the defaults), `duration_sec`, and `step`: a ready-made recipe step
  such as `voice_forge: preset "Elderly Voice" + {"reverb_mix":0.15}` for wherever the result is filed.
- Exit codes: 0 done, 1 the app refused or failed (its message is shown), 2 bad arguments, 3 not reachable.

If `presets` (or any preset) fails with a server error while `status` and `schema` work, the running
app is older than its code: ask the operator to restart Voice Forge.

## Common jobs

| The operator wants | Start from |
|---|---|
| Older | preset "Elderly Voice", or "Deeper / Mature Voice" for middle age |
| Younger | preset "Brighter / Youthful Voice" |
| On a radio, CB or intercom | preset "Tactical Walkie-Talkie / Pilot" (narrow band and grit); "Vintage Radio Announcer" for an old broadcast sound |
| Over a loudspeaker or PA | preset "Public Megaphone" |
| In a hallway or small room | no preset: `--param reverb_space=small_room --param reverb_mix=0.15`; add a short `delay_ms` for a hard-walled corridor |
| In a big hall or outdoors | `--param reverb_space=cathedral` (or `canyon`) |
| Robot, monster, ghost | presets "Classic Dalek / Robot", "Deep Monster / Demon", "Ethereal Ghost" |

Presets are starting points: adjust with `--param`, and listen-test with the operator. The agent cannot hear the result.

## Rules

- The adjusted file is a **new** piece of media, made from the original. Record where it came from
  and the `step` line when it is filed.
- One voice reference per character: if an adjusted file replaces a character's voice, it replaces it everywhere.
- The operator approves voices by ear. The agent cannot hear; never mark a voice as good on its own judgement.
