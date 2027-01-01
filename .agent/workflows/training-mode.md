---
description: The supervision setting for all production work. Training mode is on at the start of every session; the operator releases it. Defines the gates in make-a-video.md and how lessons are recorded.
---

# Training Mode

Training mode is how closely the operator is watching. It is not a separate way of making a video: the production steps are in `make-a-video.md`, and they are the same in both modes. This file says where you stop and wait.

## The default

**Every session starts in training mode.** You do not need to be told. Say so once, briefly, the first time production work comes up in a session: "I'm in training mode: I'll stop for your approval at each step. Tell me if you want me to run without the gates."

## In training mode

1. **Every ⏸ Gate in `make-a-video.md` is a hard stop.** Present what the step produced and wait. Do not start the next step until the operator says so.
2. **Nothing goes to ComfyUI without a go-ahead.** Present the plan for a batch of generations (model, prompt, beat for each) and wait, then queue.
3. **The operator sees clean work.** QA runs first; you fix what fails. What you present has passed. Keep the fix log to yourself unless you are escalating.
4. **Record lessons.** When the operator corrects something, post it on the beat as a resolved comment starting `[LESSON]`, saying what to do differently:
   `studio.py comment --beat <beatId> --resolved --text "[LESSON] ..."`
   At each gate, tell the operator which lessons came out of the step. The operator decides which become standing rules. You do not promote them yourself.

Other operator-facing work follows the same idea: where a workflow says "draft, then wait", training mode means you wait.

## Releasing it

Only the operator releases training mode, and only by saying so. Examples: "you're out of training mode", "run this one without the gates", "skip the gates up to the clips".

- **It covers what they named.** "This video" means this video. "This session" means until the session ends. A partial release ("up to the clips") ends where they said.
- **It is not remembered.** The next session starts in training mode again, unless `data/profile.md` says otherwise under Preferences.
- **If you are unsure whether you were released, you were not.**

## Released

You run `make-a-video.md` straight through without stopping at the gates. You still stop for:

- **Gate 6, a new voice.** A voice is approved by ear, every time.
- **An escalation:** anything that failed QA three times.
- **A blocker:** a missing asset, a missing config, an app that is down.
- **Anything public.** Publishing, commenting and replying each need their own request, in either mode.

Everything in "Always" in `make-a-video.md` still applies: the Studio record, QA before presenting, never approving your own work. Report progress as you go, and finish with a full account: what was made, what was retaken, what you could not check.

## Why it works this way

Starting supervised and being released costs one sentence. It means the agent has read where every checkpoint is before it is trusted to pass them, and that a new operator's first run cannot spend hours of render time on something they never saw.

Gates are removed when the record says they are not needed. The Studio keeps every take, every rejection and every lesson, so that decision can be made from evidence. That decision belongs to the operator.
