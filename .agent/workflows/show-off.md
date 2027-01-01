---
description: The agent makes one video of up to three minutes, entirely of its own choosing, from a blank page to a finished master, to show what this install can do. No approvals: the operator asks, and watches the result. Run it only when the operator asks for it.
---

# Show Off

Invoked when the operator says "show off", "show me what you can do", or asks for a video and leaves everything about it to you.

One video, entirely your own: idea, story, look, sound, edit, title. You take it from nothing to a finished master with the models this machine has. It shows the operator what you and their setup can do, and it exercises the whole chain: script, references, start images, clips, sound, assembly.

This workflow says nothing about what to make. It contains no example of a subject, a genre, a look, a tone or a script, on purpose. Do not go looking for one in other workflows either.

## How it runs

**No approvals. You do not stop.** The operator asked to see what you can do, so you go from the idea to the finished master without waiting for a go-ahead at any point. Asking for a show-off is the operator's release from training mode for this one video, and it is the request that authorises its generations. The record-keeping in `make-a-video.md` ("Always" and "Recording work in the Studio") still applies in full.

- You decide everything creative, and you plan, generate, check, stage, assemble and export on your own.
- You never approve your own beats or takes in the Studio. The operator can approve them afterwards if they want to.
- Report progress at meaningful points (script written, references done, each clip, preview, master). A progress report is not a question: keep working.
- Stop only for a real blocker: ComfyUI or SNN Studio is not answering, or no ready workflow can make a video at all. Nothing else is: not an empty optional setting, and not a background command the session stopped. Mention it in the next progress report and keep working.
- If the operator speaks up while you work, do what they say. They are the operator.

**Direction.** Normally there is none: the idea is entirely yours. Sometimes the operator hands you the workflow with a direction, such as a theme for the season or an occasion. If they do, make something that fits it, and the rest is still yours. If they do not, do not go looking for one.

**Size.** Up to 3 minutes, unless the operator gives another length. Choose the length the idea deserves, not the maximum. Before the first generation, tell the operator in one line how many clips there are and roughly how long the renders will take (measure one clip before you trust an estimate), then carry on.

**Where it lives.** A show-off is not a project. It has no folder in `projects/` and no `PROJECT.md`, and it does not point to any project.

- **In SNN Studio.** Everything goes into one standing Studio project titled **Show Off**. Find it with `studio.py projects`; if it does not exist yet, create it once. Each show-off is one new video in that project, titled for the piece. All media, scripts, the pitch, status notes, checks, lessons and the report live there, as beats, takes and comments (use video-level comments for the pitch and status).
- **On disk, nothing is kept.** Prefer not to write anything locally. If a tool needs a file on disk (a download, a frame sheet, a transcript, a render on its way to the Studio), put it in `temp/show-off/<date>-<video-title>/` and pass that path as `--out-dir` to every tool. Never save into `projects/` or the root folder.
- **Clean up at the end.** When the master is staged and the operator has been told, delete that `temp/show-off/<date>-<video-title>/` folder. Anything worth keeping is already in the Studio with its recipe.

## Before you start

Read these, in this order. They are binding where they apply.

- `soul.md` and every rule in `.agent/skills/agent_knowledge`
- `.agent/skills/snn_studio/SKILL.md` and `.agent/skills/comfyui/SKILL.md`, including the model notes in `.agent/skills/comfyui/models/` for each model you intend to use
- `screenplay-guide.md`, `qa-script.md`, `collect-ref-assets.md`, `qa-image-asset.md`, `qa-video-clip.md`

Then find out what you actually have. Run `generate.py list` and `generate.py status`. **Plan the video around the workflows that are bundled today**, not around what a document says might exist. Run `model_check.py` too: a bundled workflow whose model files are missing cannot be used. If your idea needs a kind of asset no ready workflow can make (for example separate music, or a voice with no picture), design around it. Do not discover it at the edit. If the operator would rather have the missing models, tell them which files and which folders (the model check prints both) and help them get them if they ask.

Know your own limits: for example, whether you can see images, watch video, or hear audio. Whatever you cannot check yourself, list by name in the final report for the operator to check.

## Stage 0 — Idea and script

1. Come up with more than one idea before choosing. Your first idea is the one most likely to resemble everyone else's first idea.
2. **Do not play it safe.** Ask of your chosen idea: has this operator already made this many times? If yes, it is the safe choice. Familiar tools and formats are comfortable for you; that is not a reason for anyone to like the result.
3. Remember who will watch it. The video has seconds to earn attention and one clear reason to be liked.
   - **A practical note on look.** The video models on this machine currently give cleaner, steadier results with stylised, non-photoreal subjects than with photoreal people, real animals or real places. Photoreal is allowed. If your idea needs it, make it, and budget more retakes. This describes what to expect, not what to choose: pick the look that serves the idea. `data/reference/styles.json` is a menu of the range, not a rule.
4. Write the full script in the screenplay format and run `qa-script.md` on it yourself.
5. Check feasibility against the bundled workflows: every beat must be makeable with a start image and one clip, at the clip lengths the video model supports. Count the clips and estimate the GPU time (measure one clip before you trust an estimate).
6. Create the video in the **Show Off** Studio project (`studio.py video-create`) and enter the beats.
7. Post the pitch as a comment on the video (`studio.py comment --video <videoId> --text "[PITCH] ..."`) and tell the operator in a few lines, then keep going without waiting:
   - the idea in two or three sentences, the other ideas you considered, and why you chose this one
   - the look and sound you intend
   - your honest confidence, as a number, and what you think the biggest risk is
   - clip count and estimated render time

Once you start generating, the story and the dialogue are locked; you may still change the look.

If the operator gives a lesson along the way, log it as a resolved `[LESSON]` comment on the beat it concerns.

## Stage 1 — References

Follow `collect-ref-assets.md` and section G of `qa-image-asset.md`.

- One reference per character, per location, per hero prop. Plan each, generate, stage with its recipe, check, attach to every beat that uses it.
- The character reference defines the character's **body plan**. Write it down in words (what parts the character has and how many, and what it deliberately does not have). Every later prompt and every later check uses that list.
- If a new character needs a voice, decide now how it will be created and how every later clip will reuse it (a voice reference taken from the first approved clip is one way). A voice that is re-invented per clip will not match.

## Stage 2 — Start images

Follow `start-image-workflow.md` and `qa-image-asset.md`.

- One start image per clip, built from the references, never from text alone.
- Check every image against the references before making a clip from it: body plan count, colours, props, screen direction, time of day, where the light comes from.
- **A mismatch against a reference fails the image.** Do not select it with a note that it is minor. Whatever is in the start image is in every frame of the clip.
- Continuity across beats is checked across beats: put all start images side by side in one sheet and look at them together before generating any clip.
- Text on screen is never generated by an image or video model. Add it in the edit.

## Stage 3 — Clips

Follow the video model's notes and `qa-video-clip.md`.

- Make the clip that establishes a voice first. Check it, take the voice reference from it, stage the reference, attach it to every beat that character speaks in.
- **Use submit-and-collect for every clip** (`studio.py generate ... --no-wait`, then `studio.py collect <promptId>`; see "Long renders" in the snn_studio skill). A clip can render longer than a command or a session survives. Check each job one minute after submitting; resubmit if it died early. If the session stops a background wait, the render is not lost: run `studio.py collect <promptId>` in the foreground until it returns 0. Never leave a finished render uncollected.
- One job at a time. As soon as one is collected, submit the next, then QA the collected one while it renders.
- **Budget in numbers.** After the first clip: measured render time × clips left, plus one retake for every three clips. If that does not fit in about two thirds of the time left, cut now: fewer or shorter beats, or lower `megapixels`.
- Plan before each generation, stage every result with its recipe, including takes you reject. Record failed runs that produced no file as a comment on the beat.
- QA each clip yourself with every tool you have: duration, a frame sheet across the whole clip, a transcript of the dialogue compared word for word with the script, loudness, and a silence measurement.
- If you cannot hear, say exactly what you could not judge (voice quality, performance, stray sounds, music) in the take's feedback, and list those points for the operator.
- Prefer the cheapest fix that works: trim, crop, mute a span, or re-level an otherwise good clip before spending another render on it. An edited copy is staged as an `edited` take with the source clip as its input, and the original stays on the beat unselected.
- Mind the render time you were given. Know your time per clip and how many retakes that allows. Spend retakes on faults a viewer would notice.

## Stage 4 — Sound

- Measure the dialogue clips for silence between lines. Generated dialogue often arrives with no room tone at all, and a cut between two dry clips is audible.
- If the background is missing, add a bed on the Music/SFX track (see the missing-soundscape fix in `qa-video-clip.md`). Do not retake good performances to get a background.
- Use only sound you generated or the operator owns. Never a watermarked preview.
- Update the beats' sound notes to say what was actually made.

## Stage 5 — Assembly

1. Lay the selected takes onto the timeline in beat order, then place any beds and overlays.
2. Render a **preview** with the Studio's assembly engine. Download it and check the whole film, not the clips: total length against the limit, every cut, continuity from shot to shot, a transcript of the full film against the script, silence, loudness.
   - The preview does not level-match clips. A clip with no dialogue can sit 10 to 15 dB under the others: measure each clip's span and set `volumeDb` on its take.
   - Titles: upscale the clip to the master size first, then draw the text, on the darkest part of the frame. If the last line ends close to the end of the last clip, hold the final frame in an `edited` take to make room for end titles.
3. Fix, re-render the preview, and check again until it is clean.
4. Render the **master**. Check its QA record (size, sync, loudness) and look at it once more.

## The finished video

Tell the operator the master is ready and where it is in the Studio. Then a short report:

- the length, and what needs their eyes or ears because you could not check it yourself
- what went wrong and how you handled it, including failed runs and render time spent on anything that was not used
- your own count: retakes and render hours
- lessons that belong in a workflow or a skill. Write those as updated copies in the main `temp/workflows/` and `temp/skills/` for the operator to review (these are not part of the show-off's own temp folder, so the cleanup does not delete them). Put each lesson where it belongs (an image-check lesson goes in the image QA workflow, a tool gap goes in the skill), not in this file. Keep every example generic: no subject, style or script from this video.

**A show-off does not publish.** It ends here, with the master in the Studio for the operator to watch. Publishing it anywhere is the operator's own decision and a separate request.

## Record-keeping (applies at every stage)

SNN Studio is the record of the successes and the failures. A reviewer must be able to reconstruct the whole run from the Studio alone.

- Plan → generate → stage, every time. Nothing generated stays only on disk, and nothing is kept on disk after the show-off is done.
- Every asset carries its recipe (model, seed, prompt, inputs, edit steps).
- Rejected and replaced takes stay on the beat, unselected, with the reason in their feedback.
- Every check result goes in the take's feedback. Every operator correction goes in a `[LESSON]` comment on the beat it concerns.
- All Studio and ComfyUI work goes through the installed skills' commands. No helper scripts, no direct database or folder access.

## Done means

- The master is rendered, no longer than the limit, and the operator has been told.
- The Studio video, in the **Show Off** project, has every asset, recipe, check and lesson on its beat, and the pitch and the report as video comments.
- Nothing was saved to `projects/` or the root folder.
- `temp/show-off/<date>-<video-title>/` has been deleted. Nothing of this show-off is left in the main `temp/` except any proposed workflow or skill changes in `temp/workflows/` and `temp/skills/`.
- The report is delivered.
