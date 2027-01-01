---
description: Inspect every rendered clip (dialogue by transcription, picture by frames, sound by loudness) and retake failures (up to 3 times) before the operator sees it.
---

# QA: Video Clip Inspection Protocol

> **Standalone sub-workflow.** Run this on every rendered video clip. The agent inspects, identifies failures, and retakes — up to 3 regenerations — before the clip is ever shown to the operator. The operator only sees clips that have passed all checks.

---

## Who Runs This

The agent runs this on every rendered clip immediately after generation, and handles all retakes.

---

## The Tools

Use every tool that is available. None of them is required; the checklist below is.

| Tool | What it checks | Needs |
|---|---|---|
| Vision model: `python .agent/skills/clip_qa/src/clip_qa.py <video> --prompt "<the QA prompt>"` | Picture and sound together | A Gemini key (optional) |
| Local speech check: `python .agent/skills/clip_qa/src/speech_check.py <video> --expect "<scripted dialogue>"` | Whether the scripted words were spoken | Whisper and ffmpeg, no key |
| Your own eyes: pull frames with ffmpeg into the project's `temp/` and read them | Picture | An agent that can read images |

**With a Gemini key:** build the QA prompt from the checks below plus the beat's full `video_prompt` and `audio_prompt`, with the scripted dialogue verbatim so the model can compare word for word. Pass it inline (no scratch file).

**Without a Gemini key** (`clip_qa.py` exits with code 3 and says "not configured"; this is normal, not a failure):
1. Run `speech_check.py` for section A (dialogue).
2. Pull frames for the picture checks: the first frame, the last frame, one frame per shot, and one each side of every cut. For example `ffmpeg -i clip.mp4 -vf fps=1 projects/active/<name>/temp/frames/f_%02d.jpg` (the project's own temp). Look at every one against sections B onward.
3. What you cannot check, say so. The agent cannot hear: voice quality, tone and timbre are noted as "not checked, needs the operator's ear" in the take's notes. Never report an unchecked item as passed.

---

## The QA Loop

```
Render clip
  → Inspect against all checks below (with the tools above)
  → Any FAIL found?
      YES → Identify the specific issue → Revise the prompt → Retake (re-queue ComfyUI) → Re-inspect
            (up to 3 retakes per clip)
      NO  → Clip passes QA → Stage as active take in SNN Studio → Proceed
  → Still failing after 3 retakes?
      → Escalate to operator: show all 3 attempts, explain what failed in each,
        what was tried, and ask for direction
```

**3-retake limit:** The agent may retake a clip up to 3 times. If it still fails, escalate. Never stage a failing clip as passing.

**QA tool failures:** If the vision model returns 503/429 or times out, retry the call up to 3 times, then fall back to the no-key method above. **A QA API failure never triggers a retake and is never counted as a visual failure.**

---

## Internal Fix Log (tracked internally — not shown to operator unless escalating)

```
Attempt 1: Dialogue fail — "Meet me at the harbour" heard as "Meet me at the har—" (clipped). Fix: shortened audio_prompt line, reduced word count.
Attempt 2: Hallucination — microphone stand appeared in Shot 2. Fix: removed "press room" from the soundscape line, restated the scripted setting in the prompt.
Attempt 3: PASS. Staged in SNN Studio.
```

---

## Checklist

### A. Dialogue Accuracy — HIGHEST PRIORITY

Transcribe every spoken line. Compare word-for-word against the script's DIALOGUE / `audio_prompt`.

- [ ] Every scripted word is spoken — no dropped words
- [ ] Every spoken word is correct — no substitutions (e.g., "the" → "a")
- [ ] No added words not in the script
- [ ] No garbled, rushed, or clipped words at the start or end of a line
- [ ] All lines from all speakers are present and in correct order
- [ ] **No repeated words or phrases.** A stutter such as "big and loud and loud" has every scripted word and still fails. Transcribe with word timings (`whisper <clip> --model small --word_timestamps True --output_format json --output_dir projects/active/<name>/temp`; the base model misreads names) and compare the order of the words with the script, not just which words are there
- [ ] **Speech starts when it should.** A clip can hold a second or more of silence before the first word. Trim the head with Studio `take-update` `inPoint` instead of retaking

**Fix for dropped words:** Shorten the audio_prompt slightly (fewer words to fit the 15s window). Adjust pacing cues. Retake.
**Fix for garbled words:** Simplify the sentence structure around the garbled word. Avoid consonant clusters or unusual proper nouns. Retake.
**Fix for wrong words:** Verify audio_prompt matches video_prompt dialogue exactly. Correct any discrepancy. Retake.
**Fix for a repeated word or phrase in an otherwise good clip: cut it out first.** A retake can trade a dialogue fault for a new picture fault.
1. Measure the audio level in 20 ms steps around the repeat. The gaps between phrases are usually true silence, so the boundaries are clear.
2. Put both cut points inside silence: one in the gap before the repeated phrase, one in the gap before the copy you keep.
3. Cut picture and sound at the same times with FFmpeg (`trim`/`atrim` plus `concat`, 10 ms audio fades at the join, `-crf 10`).
4. Compare the frames either side of the join. If the pose or framing jumps, retake instead.
5. Transcribe the cut clip again. Stage it as an `edited` take (source clip as input, cut points as the recipe step), select it, and keep the original unselected with the reason in its feedback.

---

### B. Lip Sync Quality

- [ ] Mouth movements are coherent with the spoken audio
- [ ] Lip sync is not visually distracting (minor imperfection acceptable; obvious mismatch is a fail)
- [ ] Mouth opens and closes on speech — no "murmuring" with barely-moving or clamped lips
- [ ] **Small or stylised faces: check a face crop, not the whole frame.** Crop the face and sample it at 4 fps (`-vf "crop=...,fps=4,tile=..."`) before deciding that the lips are clamped
- [ ] **Performance matches the line.** A sad line delivered with a broad grin passes every other check and still fails. The mood is usually set by the start image

**Fix for the wrong mood:** Regenerate the start image with the expression written in, then retake the clip from it.
**Fix for clamped-lip murmuring:** Describe the mouth movement physically in every spoken Shot description, not only the character's attitude (see `.agent/skills/comfyui/models/minimax_h3_prompting.md`). Retake.

---

### C. Shot Execution

- [ ] Camera moves/cuts match the scripted shots
- [ ] Hard cuts occur at the scripted transition points (between Shot 1 and Shot 2, etc.)
- [ ] Camera motion (`push-in`, `pull-out`, `pan`) is smooth and matches scripted `[Type] + [Amplitude] + [Speed]`
- [ ] No unintended camera drift, shake, or abrupt jumps
- [ ] Shot framing consistent with what was scripted (wide/medium/close)
- [ ] The two-shot-scale contrast between shots is visually clear

**Fix for missing cut:** Increase the contrast between Shot 1 and Shot 2 framing (wider → tighter, or add explicit "Hard camera jump cut to extreme tight close-up"). Retake.

---

### D. Character & Visual Consistency

- [ ] Character maintains consistent appearance throughout the clip
- [ ] No identity drift — no face morphing or partial transformation mid-clip
- [ ] Wardrobe stays consistent — no items appearing or disappearing
- [ ] **Body plan matches the reference in every sampled frame** — count limbs, hands, wings, tails and other countable parts against the character reference. A part the reference does not have is a FAIL, including when it was already in the start image
- [ ] Character occupies correct screen position (viewer's left vs. right as scripted) throughout
- [ ] **Count worn and held objects.** A gesture such as "lifts his hat" or "adjusts her glasses" can make the model draw a second copy in the hand while the first stays on the body. Count hats, glasses, scarves and tools in every sampled frame
- [ ] **State carried over from the previous beat.** Write down the state the previous beat ended on (lit/unlit, open/closed, held/dropped) and check it on this clip's frames yourself. A vision model judges one clip at a time and misses this

**Fix for a duplicated worn object:** Reword the gesture so the object stays single and on the body ("touches the brim of the hat he is wearing"), or use a gesture that does not involve it. Retake.

**Fix for a body plan mismatch in an otherwise good clip:** Crop before you retake. If the unwanted part sits at an edge of the frame, crop the clip to exclude it with FFmpeg, stage the cropped file as an `edited` take (source clip as input, the crop as a recipe step), select it, and keep the original unselected with the reason in its feedback. Check the crop still holds the action and that it survives the upscale. Retake only if a crop cannot remove it.

**Fix:** Reinforce character position language in both Shots. Add explicit "on the left" / "on the right" to every shot description. If identity drift persists, add a second reference image to the conditioning. Retake.

---

### E. Model Hallucinations & Scene Fidelity

- [ ] No unexpected objects in the scene not in the script or seed image
  - Common hallucinations: microphone stands, glasses/eyewear, curtains, flags, extra hands, extra characters, recording equipment
- [ ] No unexpected characters appearing mid-clip
- [ ] Background matches the scripted setting and seed image
- [ ] No legible text rendered by the model unless scripted
- [ ] No objects from voice/audio reference files bleeding into the visual
- [ ] **Events that are only heard stay out of the picture.** If the prompt names something happening outside the set, the model may stage it inside. Leave it out of the clip prompt and add its sound in the edit

**Fix:** Remove any prompt words that could summon the hallucinated object (soundscape lines are a common source). Restate the scripted setting and what is in it. Retake.

---

### F. Motion Quality

- [ ] Motion is natural and fluid — no frozen frames, jitter, or slideshow artifacts
- [ ] No "stop-motion" quality — motion must be fluid, not discretized (unless the style calls for it)
- [ ] Character movement is physically coherent
- [ ] Movement fits how the character is built and the style of the piece (check the show brief or style notes for its movement rules)

**Fix for movement that breaks the style:** State how the character moves, and how it does not, in the LOOK description of every shot. Retake.
**Confirm a reported "flicker" or "morphing" before acting on it.** A vision model sometimes reports faults that are not there. Pull 6 to 8 consecutive full-resolution frames from the region it names and look. Retake only if you can see the fault.
**Fix for frozen frame / jitter:** Adjust prompt pacing language. Try a different seed. Retake.

---

### G. Audio Quality

- [ ] No audio clipping or distortion on dialogue
- [ ] No dropout, pops, or silence mid-line
- [ ] No watermarked stock audio (listen for "AudioJungle" or similar verbal watermarks)
- [ ] Soundscape/ambience present and appropriate — not dead silence unless scripted. **Measure it, do not assume it:** `ffmpeg -i <clip> -af "silencedetect=noise=-50dB:d=0.3" -f null -` lists every stretch of true silence. A dialogue clip that drops below -50 dB between lines has no ambience, whatever the prompt asked for
- [ ] Voice timbre sounds like the reference character (if voice cloning used)
- [ ] **Room tone: trust `silencedetect` over the vision model.** It can report "ambience present" over stretches that measure below -50 dB
- [ ] **Ask about music by name.** A clip prompted with "No music" can still have soft music under the voice, and silence and loudness checks do not show it. Ask the vision model "is there any music?". If there is and a separate music bed is planned, keep only the spoken span of the audio in an `edited` take. Without a model that can hear, list it for the operator
- [ ] Dialogue audible and clear over any soundscape
- [ ] **Whisper false-positive guard on clips with no dialogue:** `speech_check.py` run on ambient rain, wind, room tone or instrumental music can print invented text with `"speech": true`. Confirm there is no stray speech on SFX, music and silent beats with `clip_qa.py` audio inspection plus silence and waveform measurements, not Whisper alone
- [ ] **Cross-clip voice loudness parity:** compare `mean_volume` and `max_volume` (`volumedetect`) across every speaking clip. A voice-creation clip made without `<Audio 1>` can land 10 to 13 dB quieter than later cloned clips, especially if the extracted reference `.wav` was gain-normalised before cloning. If a take passes the visual and lip-sync checks but sits more than 6 dB off the rest, match its gain in FFmpeg (`-c:v copy`, `volume` plus `alimiter`) and stage the result as an `edited` take, instead of spending a GPU retake
- [ ] **Match levels on speech, not on integrated loudness.** Integrated LUFS misleads for clips with sparse speech or loud effects. Take 50 ms frames, keep those above -38 dB, and compare their mean RMS across clips. Bring each voice within about 1 dB of the others with a per-clip gain, then normalise the whole film once
- [ ] **Effect-only clips can be very quiet** (mean around -30 to -38 dB). Give them a gain so they sit under the dialogue but clearly above the room bed, and measure the assembled film again
- [ ] **Pacing silence sweep:** after the `-50 dB` check, run `-af silencedetect=noise=-42dB:d=0.25` to find soft pauses at the head and tail of a clip that slow the cuts, and trim them with Studio `take-update` `inPoint` / `outPoint` before assembly

**Fix for watermarked audio:** This is a critical failure. The watermarked audio reference file must be identified and removed. Do not retake until the source file is replaced.
**Fix for missing soundscape:** Add explicit soundscape description to `overall_soundscape` footer. Retake.
**Fix for missing soundscape when the clip is otherwise good:** Do not retake a good performance for its background. Make an ambience bed instead: generate a short clip of the empty location with no character and a soundscape-only prompt (no speech, no music), take its audio, loop it with crossfades to the length needed, stage it as an `audio` take with its recipe, and place it on the Music/SFX track under the dialogue clips. Check the bed the same way (no silent gaps, no speech picked up by a transcript) and re-measure the assembled preview. An agent that cannot hear must say so and ask the operator to listen to the mix.

---

### H. Duration

- [ ] Clip length is within **±0.5 seconds** of the target duration
- [ ] Plan for clips slightly longer than requested (9 s came back as 9.42 s, 10 s as 10.13 s, 12 s as 12.25 s), and measure the assembled film, not the plan

**Fix:** Adjust word count in the script (fewer words = shorter delivery) or adjust target duration in the ComfyUI workflow node. Retake.

---

**Reviewing a whole film with a vision model:** its timestamps are approximate, and it can place a line in a shot that has none. Confirm against the per-clip transcripts before acting on a note.

---

## Retake Decision Matrix

| Failure Type | Retake? | Priority |
|-------------|---------|----------|
| Wrong / dropped / garbled dialogue | YES | HIGH |
| Model hallucination (unexpected objects/characters) | YES | HIGH |
| Character identity drift mid-clip | YES | HIGH |
| Clamped-lip murmuring (no jaw movement) | YES | HIGH |
| Movement that breaks the character's build or the style | YES | HIGH |
| Watermarked audio | YES — after source fix | HIGH |
| Repeated word or phrase, picture good | CUT FIRST; retake only if the join shows | HIGH |
| Duplicated worn or held object | YES, with the gesture reworded | HIGH |
| Wrong mood, words and picture good | YES, start image first, then the clip | MEDIUM |
| Obvious lip sync mismatch | YES | MEDIUM |
| Shot cut completely missing | YES | MEDIUM |
| Face morphing / identity drift | YES | MEDIUM |
| Minor camera jitter | Judgment call | LOW |
| Minor audio imperfection (non-dialogue) | Judgment call | LOW |
| Clip ±0.5–2s off target duration | Judgment call | LOW |
| QA API / network error | NEVER | — |

---

## Escalation (after 3 retakes)

If a clip still fails after 3 retake attempts:
- Stop. Do not stage the failing clip.
- Escalate to operator with:
  1. All 3 clip files (or paths) + a brief description of what failed in each
  2. What prompt changes were made across the attempts
  3. The specific failure that isn't resolving
  4. A recommended next step (e.g., "the seed image needs to be regenerated first," "the word count needs to be cut," "operator creative input needed on the shot design")
