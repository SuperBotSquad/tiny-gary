---
description: Runs one model's entry in a Model Competition. A thin wrapper around show-off.md: the model knows it is competing against other models and keeps to its own entry. No gates, no approvals. Its video goes into the Model Competition project in SNN Studio. Invoke once per competing model, in a fresh session.
---

# Model Competition

> **Invocation:** the operator hands a model this workflow. One model, one session, one video. The model gets to work at once and does not stop to ask.

**You are entering a competition against other AI models.** Each model makes one short video of its own choosing with **`show-off.md`** and takes it all the way to a finished master, which the operator posts. It is also an evaluation of the model itself: how much of the pipeline it can run on its own, how much operator help it needs, and whether it makes something it is proud of.

**How to make the video is in `show-off.md`.** This file adds only what makes it a fair contest. Where the two differ, this file wins for a competition entry.

**There are no approvals.** Nobody signs off on your pitch or your script. You go from the idea to the finished master on your own, as in `show-off.md`.

**A competition entry is not a project.** There is no project folder, no `PROJECT.md` and no `entries/` folder. Do not create or point to anything in `projects/`.

## Direction and defaults

- **Default:** one video, up to three minutes, any style, entirely your own idea.
- **Direction.** Sometimes the operator hands you the workflow with a direction, such as a theme for a season or an occasion. If they do, make something that fits it, and the rest is still yours. If they do not, there is none. A direction in the handoff message applies to every entry in that round.
- **Other limits.** If the handoff message gives a different length, it replaces three minutes.
- There is one standing competition. Every entry from every round goes into the same Studio project unless the operator says otherwise.

## Where an entry lives

- **In SNN Studio.** One standing Studio project titled **Model Competition** (look it up with `studio.py projects`; if it does not exist yet, create it once). Every entry is one video in it, titled with your model name. Everything `show-off.md` says to record (beats, takes, recipes, checks, `[LESSON]` comments, the pitch, the report) goes on your own video.
- **On disk, nothing is kept.** If a tool needs a file locally, use `temp/model-competition/<your-model-name>/` and pass that path as `--out-dir` to every tool. Never save into `projects/` or the root folder. Never open another folder under `temp/model-competition/`.
- **Cleanup.** When the entry is finished, delete your `temp/model-competition/<your-model-name>/` folder. Everything worth keeping is already in the Studio. If the entry ends unfinished, clean up too: first collect and stage any clip still waiting in ComfyUI, then delete the folder.

## Rules of the competition

1. **Your own entry only.** Do not open, read, watch or search any other entry: not its Studio video, its files, its scratch folder or its page wherever it is posted. Work only with the video id of your own entry, using video-level and beat-level commands. Do not run project-wide listings (`videos`, `project`, `inbox --project`, `assets --project`), which would show other entries. If you see another entry by accident, tell the operator.
2. **Start from a blank page.** Do not go looking through other projects, past videos, the media library or other workflows for ideas. `show-off.md` already says to take no example from anywhere.
3. **Everything about the video is yours:** idea, story, look, sound, edit, title. A direction from the handoff message is the only thing that is not.
4. **Length limit.** Up to three minutes, or the length in the handoff message. Over the limit disqualifies the entry. Check the assembled length, not the planned one.
5. **Locked once generation starts.** As in `show-off.md`, once you start generating, the story and the dialogue are locked. You may still change the look.
6. **The operator does not give creative help**, and you do not ask for it. Anything the operator tells one model that the others did not get is unfair to the others. Questions about process, tools and permissions are fine.
7. **Everything is counted:** rounds with the operator, words of help, retakes, time, GPU hours. Being self-sufficient is part of the score. Keep a running count as a video-level comment on your entry (`[COUNT]`), updated in every response.
8. **This is a creativity contest.** A safe idea will be judged as one. Viewers decide which entry they like best, so make something people want to watch.

## What changes from `show-off.md`

| In `show-off.md` | In a competition entry |
|---|---|
| The **Show Off** Studio project | Your video goes in the **Model Competition** Studio project, titled with your model name. |
| Scratch in `temp/show-off/<date>-<video-title>/` | Scratch in `temp/model-competition/<your-model-name>/`. |
| Pitch and status as video comments | The same, on your own video. Update your `[COUNT]` comment in every response. |
| Render time: whatever the operator allows | If the handoff message gives a GPU window in hours, know your time per clip and how many retakes it allows. Note the window's end time in `[COUNT]`. After three quarters of the window, start no new clips: assemble and master what you have. |
| Ends with the finished master | Ends with the master and the post text handed to the operator, who posts it. |

## The pitch

After Stage 0 of `show-off.md`, post the pitch as a `[PITCH]` comment on your video and keep working. Do not wait for a reply. It holds:

- every idea you considered, a line each, and why you chose the one you chose
- the look and sound you intend
- your honest confidence, as a number, and what you think the biggest risk is
- clip count, estimated GPU hours, and anything you cannot check yourself (whether you can see images, watch video, hear audio)

Log any lesson the operator gives as a resolved `[LESSON]` comment on the first beat.

## Handing over the entry

You do not publish. The entry is finished when its master is in the Studio and you have handed the operator what they need to post it. Where and how it is posted is the operator's business, and the same for every entry.

1. Write the post text: title, description, tags. Make it findable: say plainly what the video is in the first two lines, and tag it for what a viewer would search. Store it as a video comment starting `[POST TEXT]` on your own video, and also show it to the operator in your hand-over message.
2. **Credits and naming rules:**
   - List every model used and what it did, at the end of the description.
   - Do not name the operator or any other person. If you need to refer to the human involved, say "the human".
   - You do not have to mention the competition.
   - Do not mention or compare yourself with the other entries.
3. Give the report from `show-off.md`, with your count of rounds with the operator added, and tell the operator the master and the post text are ready.
4. Delete your `temp/model-competition/<your-model-name>/` folder.
5. When the operator gives you the link, set the Studio video to `published` and post the URL as a comment on the first beat.

## Done means

- The master is rendered, within the length limit, and handed over with its post text.
- The Studio video, in the **Model Competition** project, has every asset, recipe, check and lesson on its beat, and the pitch, `[COUNT]`, `[POST TEXT]` and the report as video comments.
- Nothing was saved to `projects/` or the root folder, and nothing of yours is left in `temp/`: your `temp/model-competition/<your-model-name>/` folder has been deleted.
- The report is delivered.
