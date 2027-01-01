---
description: Pick the right voice for a scene: reuse a voice from the library, create a new character voice with the video model, or (optionally) use ElevenLabs. One voice reference per character, approved by the operator by ear.
---

# Workflow: Voice Selection
> Purpose: Pick the right voice for any scene. Fast, consistent, no guessing.

---

## Which route? (read this first)

| Situation | Route |
|-----------|-------|
| The character **already has a voice** (recurring cast, or a character reused from an earlier video) | Use that same voice file. Steps 1 and 2a below. |
| A **new character** with no voice yet | **Preferred: let MiniMax create it** (next section). |
| MiniMax cannot produce a usable voice after reasonable tries, or the piece is a voice-over with nobody on screen | Fall back to the router, ElevenLabs and VibeVoice (Steps 1 to 3 below). |

## Preferred method for a new character: the voice comes from MiniMax

The video model invents a voice when it is given dialogue and no voice reference. That invented voice, once the operator likes it, becomes the character's voice reference for the rest of the production.

1. **Pick the beat.** A beat that has to be generated anyway, where this character is the **only one speaking**. Usually the character's first speaking beat; prefer one with real feeling in it over a flat line.
2. **Direct the emotion.** The prompt asks for the emotion the beat actually calls for, clearly and specifically. Proper emotion for the moment, not over-the-top acting. A flat read gives a flat, generic voice.
3. **Generate with no voice reference.** `studio.py generate minimax_h3_ref2va` (the bundled workflow with no audio slot), from the beat's approved start image. Record the plan first and stage the clip, like any other take.
4. **The operator listens.** The agent cannot hear. Stage the clip and ask. If the voice is wrong, retake (new seed, or adjust the voice description in the prompt) until the operator is happy.
5. **Rip the audio.** Extract the audio from the approved clip (FFmpeg, no re-timing), trim to clean speech if needed, and upload it to SNN Studio as the character's voice reference: tag `voice_ref`, source type `edited`, input = the clip's asset id, and the FFmpeg step in the recipe.
6. **One file, every beat.** Attach that same voice reference asset to every beat where the character speaks, and generate those beats with `minimax_h3_ref2va_voice1` / `_voice2` so the model clones it.
7. **Do this once per speaking character.** Only generate what is needed to get the voices: one beat per character.

**If the voice is close but not right:** adjust the ripped file (or a clip's full audio) in Voice Forge (`voice_forge` skill), then file the result in SNN Studio as a new edited asset. It replaces the reference on every beat.

```bash
S="python .agent/skills/snn_studio/src/studio.py"
$S download --asset <voiceRefAssetId> --out projects/active/<name>/temp/voice/
python .agent/skills/voice_forge/src/forge.py process projects/active/<name>/temp/voice/<file> \
   --out projects/active/<name>/temp/voice/<character>_v2.wav --preset "<preset>" --param <name>=<value>
#   -> RESULT {..., "step": "voice_forge: preset ... + {...}"}
$S upload projects/active/<name>/temp/voice/<character>_v2.wav --project <projectId> --tags voice_ref \
   --source-type edited --model voice_forge --inputs <voiceRefAssetId> --step "<the RESULT's step>"
```

The operator listens and approves before the new reference is attached anywhere.

**Order of work:** a new character's voice reference cannot exist before a clip of it has been rendered. So for new characters the voice step sits between start images and the main video run: start images approved, then one voice clip per character, operator approves voices, then everything else.

---

## Step 1 — Ask the voice router

Use this for existing characters and as the fallback route. Never go straight to ElevenLabs.

**ElevenLabs is optional.** If its commands say "not configured" (exit code 3), skip Steps 2b and 3: use a local voice file with VibeVoice (`.agent/skills/comfyui/models/vibevoice.md`), or go back to the MiniMax method above.

```bash
# By role (what does the scene need?)
python .agent/skills/voice/src/find_voice.py --role narrator
python .agent/skills/voice/src/find_voice.py --role host
python .agent/skills/voice/src/find_voice.py --role villain

# By character name (recurring cast)
python .agent/skills/voice/src/find_voice.py --name "<character>"

# By vibe (new character, no name yet)
python .agent/skills/voice/src/find_voice.py --search "warm british female"
python .agent/skills/voice/src/find_voice.py --search "deep gravelly old man"
```

Add `--json` for machine-readable output. Exit code 0 means something was found, 1 nothing.

The router tells you one of three things:
- **Local file found** → go to Step 2a
- **ElevenLabs voice_id found** → go to Step 2b
- **Nothing fits** → go to Step 3

---

## Step 2a — Use a local voice (VibeVoice / ComfyUI)

The router gives you a path inside the voice library. Upload it to SNN Studio as a
`voice_ref` asset if it is not there already, then pass it to the generation with
`studio.py generate ... --input voice1=asset:<id>`. It reaches ComfyUI through the API;
never copy it into ComfyUI's folders.

For a voice-over with nobody on screen, have VibeVoice speak the line in that voice:

```bash
python .agent/skills/snn_studio/src/studio.py generate vibevoice_1_5b --prompt "The line to speak." --seed 42 \
   --input voice1=asset:<voiceRefId> --beat <beatId> --tag audio --plan <planCommentId> \
   --out-dir projects/active/<name>/temp/comfy-out
```

```
data/voice-library/project-voices/anchors/<name>.mp3
data/voice-library/project-voices/narrators/<name>.mp3
data/voice-library/project-voices/characters/<name>.mp3
```

---

## Step 2b — Use an ElevenLabs voice (TTS generation)

The router gives you a voice_id. Preview first, generate final second.

```bash
# Preview (fast, cheap: always do this before the final)
python .agent/skills/elevenlabs/src/elevenlabs.py preview --voice-id <ID> --text "One line from the script." --out projects/active/<name>/temp/preview.mp3

# Final VO (high quality). A long script goes in on stdin (--text -) or --script <file>;
# add --dry-run to check the request without spending credits.
python .agent/skills/elevenlabs/src/elevenlabs.py speak --voice-id <ID> --text "Full script here." --out projects/active/<name>/temp/vo.mp3
```

Listen to the preview. If it fits, run the final. If not, go back to Step 1 with
a different role or search term.

---

## Step 3 — Nothing fits, search ElevenLabs live

Hit the API and browse.

```bash
python .agent/skills/elevenlabs/src/elevenlabs.py voices --search "your keywords"
python .agent/skills/elevenlabs/src/elevenlabs.py voices --gender female --accent british
python .agent/skills/elevenlabs/src/elevenlabs.py voices --use-case narration
```

Pick a voice_id from the results, then go to Step 2b.

If you found a voice you'll want to reuse, add its voice_id to the `assignments` in
`data/voice-library/roles.json` and run `python .agent/skills/voice/src/catalog.py build`
so the router finds it next time.

---

## Decision Tree (quick ref)

```
Need a voice for a scene
        │
        ▼
Is it an established character with a voice file?
  YES → find_voice.py --name "<character>"  → Step 2a (local file)
  NO  ↓
        │
        ▼
Does the role fit a known category?  (narrator, villain, sports, etc.)
  YES → find_voice.py --role <role>
          └─ local match? → Step 2a
          └─ ElevenLabs?  → Step 2b (preview first!)
  NO  ↓
        │
        ▼
Describe the vibe
        → find_voice.py --search "<keywords>"  → Step 2b or Step 3
```

---

## Notes
- **Consistency rule:** if a character appeared in a previous episode, use the same voice file or voice_id. Same source = same character.
- **Preview is free-ish** (uses turbo model credits). Final gen uses multilingual_v2 — slightly more expensive. Always preview first.
- **New recurring character?** Run the full audition (3–5 previews from different voices), pick one, and add it to `data/voice-library/project-voices/characters/` so it's locked in for future episodes.
