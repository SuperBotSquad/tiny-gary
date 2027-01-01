---
description: The one production workflow. Takes any video from script to finished master through SNN Studio. Every show brief and every one-off video runs this; nothing else describes the production sequence.
---

# Make a Video

This is how every video is made, whatever the show. A show brief says **what** to make: the format, the characters, the rules of that show. This workflow says **how**: the order of work, what is recorded in SNN Studio, and what is checked.

If you are following a show brief, its rules add to this workflow. They never replace a step of it.

**A show brief** is a workflow file in `.agent/workflows/` for something made more than once, so every episode is the same kind of video with different content. It holds only what is particular to that show: the format (aspect ratio, length, the beats every episode has), the cast and their standing assets (start images, voices, bumpers), the rules of the show, the style and any prompt wording it needs, its own script, image and clip checks, and its public voice if it is published. It never repeats the production steps below. A one-off video needs no brief: the operator's request is the brief.

## Supervision

Before starting, know which mode you are in. `training-mode.md` defines both.

- **Training mode (the default).** Stop at every line marked ⏸ **Gate** and wait for the operator.
- **Released.** The operator has said to run without the gates. Run straight through. You still stop for an escalation (something failed QA three times), a blocker, and anything in "Always" below.

## Always

These hold in both modes.

1. **Nothing is generated unless the operator asked for this video.** A request to make it is the authorisation for its generations. Never spend render time on something nobody asked for.
2. **SNN Studio is the record.** Plan on the beat before you generate; stage the result with its recipe the moment it exists. If the Studio is unreachable, stop and say so. If the operator asks you to start it, see the `snn_studio` skill.
3. **QA comes before the operator.** Every script, image and clip goes through its QA workflow first. You fix or regenerate, up to 3 attempts, before anything is presented. A fourth failure is an escalation, not a presentation.
4. **You never approve.** Beats, takes and assemblies are approved by the operator in the Studio. You stage and select; they approve.
5. **This workflow does not publish.** It ends with a finished master in the Studio. Publishing is a separate request from the operator, and not part of making the video.
6. **Say what you could not check.** If you cannot hear, or cannot see, name those points for the operator. An unchecked item is never reported as passed.

## Recording work in the Studio

Everything goes through `python .agent/skills/snn_studio/src/studio.py <command>` (see `.agent/skills/snn_studio/SKILL.md`). Record as you go, never in a batch at the end.

| What | How |
|---|---|
| Script text for a beat | `studio.py beat-update <beatId> --set "directorNotes=..."` (the Script Notes field). Usually one beat per camera cut (`screenplay-guide.md`). |
| A generation about to be made | `studio.py plan --beat <beatId> --kind ... --model ... --prompt ...`, before queueing it |
| A finished image, clip or audio file | `studio.py stage --beat <beatId> --file ... --tag ...` with its recipe, or generate and stage in one command with `studio.py generate <workflow> ... --beat <beatId> --tag ...`. Rejected takes are staged too: `--inactive --rating needs_work --feedback "<what failed>"` |
| An edit (trim, flip, mix, grade) | `studio.py stage ... --source-type edited --model ffmpeg --inputs <sourceAssetId> --step "ffmpeg: <what was done>"`. A new take; the original stays. |
| A QA note, issue or question | About one beat: `studio.py comment --beat <beatId> --text ...`. About the whole video (pacing, sound, order): `--video <videoId>`. About the whole project: `--project <projectId>`. `studio.py resolve <id>` when dealt with. Script Notes is for the script only. |
| A reference asset | `studio.py upload <file> --project <id> --tags <role> --source-type ...`, then `studio.py take-add <beatId> --set assetId=... --set tag=reference --set "notes=<why>"` |
| What is waiting on you | `studio.py inbox --project <id>`: retakes and open comments on beats, on videos and on the project. Read it before you start a video and before every gate. An open project comment is a standing instruction for every video in that project. |

**Media has one home.** Project folders hold `PROJECT.md` and written documents. Working files go in the project's own `temp/` and are scratch once staged.

## The sub-workflows

| Sub-workflow | When |
|---|---|
| `screenplay-guide.md` | Writing any script |
| `qa-script.md` | After every script draft |
| `collect-ref-assets.md` | After the script is settled, before any image |
| `start-image-workflow.md` | Making start images |
| `qa-image-asset.md` | After every generated image |
| `voice-selection.md` | A new character needs a voice |
| `qa-video-clip.md` | After every rendered clip |

---

## Step 1: Script

1. Get the brief: from the show's workflow, or from the operator. If the show is about real events, research them now with web search.
2. Write the script to `screenplay-guide.md` and the show brief's rules.
3. In the Studio, create the project (or use the show's existing one), a video, and its beats: usually one per camera cut (strong advice, with the exceptions, in `screenplay-guide.md`). Put the full script for each beat in its Script Notes.
4. Run `qa-script.md`. Fix every failure and update the beats after each pass.

Present: the Studio link, what the script covers, anything that needed escalation.

⏸ **Gate 1: script.**

## Step 2: Reference assets

A reference is an ingredient, not a scene: a clean picture of one thing, fed back to the model so that thing looks the same every time.

- **Character:** the whole character, alone, plain background. One per character.
- **Prop:** the prop alone, plain background.
- **Location:** the empty set, no characters, no hero props. One per location.
- **Voice:** an existing character's voice file. A new character's voice is made in Step 6; list it as "to be created".

1. Run `collect-ref-assets.md`: list everything the script needs, find what exists, generate what does not (QA with `qa-image-asset.md` section G).
2. Put every reference in the Studio with its role tag, and attach it to every beat it appears in, with a note saying why.

Each character, prop and location has one approved reference, and that same asset is used on every beat.

Present: the inventory (asset, type, source, beats), gaps and how they were filled.

⏸ **Gate 2: references.**

## Step 3: Start images

A start image is frame 0 of a clip. Follow `start-image-workflow.md`. Two rules it enforces:

- **Built from references, never from text alone.** A character or location that has a reference is always generated with that reference as an input. Text-only generation gives a different face every time.
- **Anticipation.** The image shows the moment before the action (the wind-up, the approach), never the action or its aftermath. The clip animates from this state.

1. For each beat, write the prompt and record the plan in the Studio.
2. Generate, run `qa-image-asset.md`, regenerate up to 3 times.
3. Stage every image as it finishes: passed ones as candidates, failed ones inactive with the reason.

Present: the staged images and the prompt used for each.

⏸ **Gate 3: start images.**

## Step 4: Stop images (only if needed)

Needed only for first/last-frame clips (`fl2va`). For `ref2va` clips, say that none are needed and move on.

For each `fl2va` clip, make a stop image showing the settled state after the action. Plan, generate, QA and stage exactly as in Step 3.

⏸ **Gate 4: stop images** (skipped when there are none).

## Step 5: The generation plan

The last check before video renders.

1. Confirm every input for every clip is an asset in the Studio and has passed QA: start image, stop image, references, voices.
2. Write the plan, one entry per clip: workflow, prompt, duration, start image asset, stop image asset if any, voice assignments.
3. Flag anything that would block a clip.

Inputs go to ComfyUI through its API when the clip is queued (`studio.py generate ... --input key=asset:<id>`), never by copying files.

⏸ **Gate 5: the generation plan.** In training mode nothing is queued for video until this is approved.

## Step 6: New voices (only if needed)

Skip if every speaking character already has a voice reference. Otherwise follow `voice-selection.md`:

1. For each new character, pick one beat where only that character speaks.
2. Generate those beats first, with no voice reference, so the model invents the voice.
3. The operator listens. You cannot judge a voice.
4. For each approved voice: take the audio from the clip, stage it as the character's voice reference, and attach it to every beat where the character speaks. To adjust a voice that is close, use the `voice_forge` skill.

⏸ **Gate 6: voices.** This gate stays in both modes whenever there is a new voice: a voice is approved by ear.

## Step 7: Clips

One clip at a time, in order:

1. Record the plan on the beat, then generate with `studio.py generate <workflow> ... --beat <beatId> --tag <tag> --plan <planId>` (snn_studio skill; it runs the `comfyui` skill and stages the result with its recipe when it finishes). For long renders add `--no-wait`, then `studio.py collect <promptId>` (see "Long renders" in the snn_studio skill).
2. Run `qa-video-clip.md` on the clip.
3. **Pass:** make it the selected take (`studio.py take-update <takeId> --set isActive=true`). **Fail:** leave it unselected with the reason (`--set rating=needs_work --set "feedback=..."`), revise the prompt, retake. Up to 3 retakes.
4. Report progress as each clip finishes. Do not go quiet during a long run.

Prefer the cheapest fix that works: a trim, crop or re-level of a good clip before another render. Stage the edit as an `edited` take.

A clip that fails after 3 retakes is escalated with every attempt, what failed in each, and what you propose.

Present: one passed clip per beat, a note on retakes, any escalations, and what you could not check.

⏸ **Gate 7: clips.**

## Step 8: Preview and sound

1. Assemble a preview: `studio.py assemble --video <videoId> --type preview --layout --wait`. Intro and outro clips, if the show has them, are placed on the timeline like any other clip; the Studio conforms size, frame rate and loudness.
2. Check the whole video, not the clips: length, pacing, every cut, continuity between shots, level jumps, silence between lines.
   The preview does not level-match clips: measure each clip's span and set `volumeDb` on any take that sits too low.
3. Add sound where it is missing:
   - Music and stingers: `.agent/skills/comfyui/models/ace_step_music.md`, `minimax_music3.md`
   - Stock effects and ambience: the `envato` skill (optional; without it, generate the bed or leave it out and say so)
   - Voice effects: the `voice_forge` skill
4. Titles: upscale the clip to the master size first, then draw the text, on the darkest part of the frame. If there is no room for end titles, hold the final frame in an `edited` take.
5. Re-assemble and check again until it is clean.

Present: the preview, sound added, anything that needs the operator's eyes or ears.

⏸ **Gate 8: preview.** Changes the operator asks for are made, QA'd, staged, and the preview rebuilt, as many times as it takes.

## Step 9: Master

1. `studio.py assemble --video <videoId> --type master --wait`.
2. Check the master's QA record: size, A/V sync, loudness, true peak.
3. Set the video's status: `studio.py video-update <videoId> --set status=done`.
4. Report: the Studio link, the length, what was not checked, and any lessons (see `training-mode.md`).

⏸ **Gate 9: final sign-off.**

The master lives in the Studio. There is no local final file to keep.

## Publishing

Not part of this workflow. The video is finished when its master is in the Studio. Publishing it anywhere is a separate request from the operator.
