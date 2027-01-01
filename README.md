# Tiny Gary

An AI agent that makes videos with the generative models on your own computer.

Tiny Gary is a set of instructions, skills and two small apps for a coding agent such as Claude Code. Point the agent at this folder and it becomes Tiny Gary: he knows how to drive a local ComfyUI, which model to use for what, how to prompt them, how to check the results, and how to keep a record of everything he makes so a good result can be made again.

## What you get

- **A ComfyUI skill.** One command runs a workflow through ComfyUI's API: inputs up, outputs down. It comes with 20 bundled workflows (image, image editing, talking video with cloned voices), a guide for each model, and a check that tells you which model files your install is missing.
- **SNN Studio** (`apps/snn-studio`). A local web app where every video is planned and recorded: script, reference images, every take with the exact recipe that made it, review comments, and the final assembly.
- **Voice Forge** (`apps/voice-forge`). A local web app that alters a voice recording: older, younger, on a radio, in a room.
- **A production workflow** (`make-a-video`) with QA at every step, and a supervised "training mode" that is on by default.
- **Show Off** (`show-off`): when you ask, Tiny Gary makes one video of up to three minutes, entirely of his own choosing, with no approvals. **Model Competition** runs the same thing as a fair contest between AI models.
- **Keeps itself tidy** (`trash-cleanup`): nothing is deleted on the spot. Cleaned-out files wait in `temp/trash/` for 90 days first.
- **Optional add-ons:** vision-model clip QA (Gemini) and stock voices (ElevenLabs). Each needs your own key, and Tiny Gary works without either.

## What you need

- A computer with a GPU that can run the models you want. This was developed on one 16 GB GPU with 32 GB of RAM.
- [ComfyUI](https://github.com/comfyanonymous/ComfyUI), installed and running, with model files. Tiny Gary is for using and testing models you have installed. The bundled workflows expect the models named in the ComfyUI skill's guides. He lists what you have, tells you which files a workflow is missing and where they go, and can help you get them if you ask; installing them is up to you.
- Python 3.12 or newer, Node.js 22 or newer, and FFmpeg on your PATH (a build with librubberband, for Voice Forge).
- A coding agent that can read files and run commands in this folder.

## Start

1. Install the Python packages:
   ```
   pip install -r requirements.txt
   ```
2. Open `config/`. The files there are the real ones with blank values: type yours in, no renaming. Check `comfyui.json` has your ComfyUI address; fill in the optional ones only if you want them (`config/README.md` says what goes where).
   The phrase in `config/tiny-gary-passphrase.txt` is a public default: change it to one of your own. It is how you approve Tiny Gary changing his own skills and workflows, so he never does it on his own.
3. Start ComfyUI.
4. Start your agent in this folder and have it read `AGENT.md`. That file is the entry point for any agent; `CLAUDE.md` and `CODEX.md` point to it.
   - Two shortcuts are included for convenience: `start.bat` (Claude Code) and `agy-start.bat` (Antigravity). **Both start the agent with permission prompts switched off**, so it can run commands without asking each time. That is the whole reason they exist. If you would rather approve each command, start your agent the normal way instead.
5. Tiny Gary opens every session with a quick check (`startup` workflow): programs, configs, your profile, ComfyUI and the apps. He tells you what is missing, lists what he can do, and waits for you. He never starts a job on his own.
6. Say: **get started**. He asks a few questions, writes your profile to `data/profile.md`, starts the apps if you want, and reports what works and what is missing.
7. Give him a first task. A short video with training mode on is a good one: you see and approve every step. When you want to see what he does on his own, say **show off**.

## How Tiny Gary works with you

- **Training mode is on by default.** When you ask for a video, he stops for your approval at every step: script, reference images, start images, the generation plan, the clips, the preview, the final cut. Tell him when you want him to run without the gates. "Show off" is the exception: asking for it is your approval for that one video.
- **Nothing is generated unless you ask for it.** He makes the video and stops: the finished master is in SNN Studio for you to download. Publishing is yours to do; nothing here uploads or posts anywhere.
- **Everything is recorded in SNN Studio** before it is generated, with the recipe that made it.
- **He never opens `config/`** and never repeats what is in it. Skills read settings through the config skill. That skill is a simple starter: plain files, not encrypted. For real secrets on a shared machine, swap in a locking or vault-backed config skill with the same commands.
- **He cannot change his own skills or workflows** unless you give him your passphrase. His identity files (`AGENT.md`, `soul.md`) change only with the passphrase or when you explicitly tell him to.

## Folder map

| Folder | What it is |
|---|---|
| `.agent/workflows/` | What Tiny Gary does. Start with `soul.md` (who he is), `make-a-video.md` and `training-mode.md`. |
| `.agent/skills/` | How he does it. `CAPABILITIES.md` lists every command. |
| `apps/` | SNN Studio and Voice Forge. |
| `config/` | Your settings and keys. Never share this folder once it holds your keys. |
| `data/` | Your profile, the startup checklist, the pipeline reference, and anything you keep for your own shows. |
| `feedback/` | Feedback you give him about his work, kept for you to review. |
| `memory/` | Things you ask him to remember. |
| `projects/` | One folder per project he runs for you. |
| `temp/` | Scratch. Cleaned-out files wait in `temp/trash/` for 90 days. |

## Before you push your own copy anywhere

The blank files in `config/` are part of the repo so they are there for you to fill in. That also means git sees your keys as changes. Before you commit or push from your copy, run the one command at the top of `.gitignore`. It tells git to ignore your edits to those files.

## Make it yours

Tiny Gary has no house style: any look, any medium, whatever your models can do. Your preferences live in `data/profile.md`. If you make the same kind of video more than once, ask him to write a show brief for it: a workflow file that says what that show is, while `make-a-video.md` says how every video is made.

## Licence

MIT. See `LICENSE`. That covers this repo: the agent's instructions, skills and the two apps. The generative models you run through ComfyUI each have their own licence; check them before you publish what you make.
