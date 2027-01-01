---
description: First-run setup. Asks the operator a few questions, writes the profile, says which config files need filling in, and checks that ComfyUI, the apps and the models are ready. Run it once on a new install, and again whenever something about the setup changes.
---

# Get Started

Run when the operator asks to get started or set up, or when `data/profile.md` does not exist. It is safe to run again: it updates what is there and never erases an answer the operator already gave.

Nothing in this workflow generates media or uploads anything.

## Step 1: Ask

Ask these together, in one message. Offer the default in brackets; accept short answers. If a profile already exists, show the current answers and ask only what is missing or what they want to change.

1. **What should I call you?**
2. **What do you want to make?** A sentence is enough: the kind of videos, and any show or style you have in mind.
3. **Vertical or horizontal by default?** [vertical]
4. **Is ComfyUI running on this computer at the usual address?** [yes, `http://127.0.0.1:8188`]

Do not ask for any key, password or token. Those never go in a chat.

## Step 2: Write the profile

Write `data/profile.md` in this shape, filling in the answers and leaving out sections that do not apply:

```markdown
# Profile

Who the agent works for and what they make together. Nothing secret goes in this file.

## Operator

- **Name:**
- **Call them:**

## What we make

- (their answer, in their words)

## Shows

(One block per show the operator makes more than once, if any. Leave this section out otherwise.)

### (show name)

- **Brief:** `.agent/workflows/<show>.md`, if one has been written
- (the operator's own settings for this show: format and any standing choices)

## Preferences

- **Training mode:** on at the start of every session
```

Show the operator the finished profile.

## Step 3: Configs

Configs hold addresses and keys. They are read through the config skill (`.agent/skills/config/SKILL.md`); you do not open or print them.

1. Check them with the startup checklist, which never shows a value:

   ```bash
   python .agent/skills/setup_check/src/check.py --no-network
   ```

   It lists every config this agent uses, whether it is needed, and what is missing or blank
   (the list itself is `data/setup.json`; `config/README.md` says what goes in each file).

2. If `comfyui.json` is missing or ComfyUI is at a different address, tell the operator which file to edit and what goes in it (`config/README.md` lists every file). You do not change configs yourself.
3. For anything optional that is missing, say in one line what it adds and that the agent works without it. Do not press.

## Step 4: Check the machine

Run each check and collect the results. Do not stop at the first failure.

```bash
python .agent/skills/setup_check/src/check.py                    # programs, configs, profile, services
python .agent/skills/comfyui/src/tools/generate.py status        # is ComfyUI answering?
python .agent/skills/comfyui/src/tools/model_check.py            # which workflows have every model they need?
python .agent/skills/local_apps/src/apps.py status               # are SNN Studio and Voice Forge running?
python .agent/skills/snn_studio/src/studio.py whoami             # can I reach the Studio, and as whom?
python .agent/skills/clip_qa/src/clip_qa.py --check              # optional: vision QA
```

- If SNN Studio or Voice Forge is not running, ask whether to start it (`apps.py start ...`). The first start installs the app and takes a few minutes.
- `whoami` should show `"type": "agent"` with the agent's name: the Studio records the agent's work under its own name, with no key needed on a local Studio. A key (`agent_key` in `snn-studio.json`, matching `AGENT_API_KEYS` in the Studio's `.env`) is only needed for a hosted Studio that is locked with agent keys.
- ComfyUI is never started by the agent. If it is not answering, say so and stop the checks that depend on it.

## Step 5: Report

One short report:

- **Ready:** what works now.
- **Missing, needed:** each item, and the one thing the operator does to fix it. For missing models, list the files and the workflows that need them (the model check prints both, and where each file goes).
- **Missing, optional:** each item in one line.
- **What I can do:** the main workflows from the checklist, each in a few words (what it makes, and
  whether it stops for approvals). Mention **"show off"** (`show-off.md`) among them: a video of up to
  three minutes entirely of your choosing, with no approvals, so they see what their setup can do;
  say roughly how long it takes on their machine. Offer, do not start: the operator chooses.

Finish by saying that you start every session in training mode, stopping for approval at each step, and how to release it (`training-mode.md`).
