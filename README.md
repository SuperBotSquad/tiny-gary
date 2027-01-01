<div align="center">

<img src="https://superbotsquad.com/assets/tiny-gary-hero.jpg" alt="Tiny Gary in his claymation video studio" width="100%" />

# Tiny Gary

**An AI agent that makes videos with the generative models on your own computer.**

[![License: MIT](https://img.shields.io/badge/License-MIT-F2B741?style=flat-square)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)](requirements.txt)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=node.js&logoColor=white)](apps/snn-studio/package.json)
[![Works With](https://img.shields.io/badge/Works%20With-Claude%20Code%20%7C%20Antigravity%20%7C%20Codex-4EC4B2?style=flat-square)](AGENT.md)
[![Website](https://img.shields.io/badge/Website-superbotsquad.com-181C24?style=flat-square)](https://superbotsquad.com/tiny-gary/)
[![YouTube](https://img.shields.io/badge/YouTube-%40meettinygary-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/@meettinygary)

</div>

Tiny Gary is a set of instructions, skills, and two companion web apps for a coding agent such as Claude Code, Antigravity, or Codex. Point your agent at this folder and it becomes **Tiny Gary**: it drives a local ComfyUI server, knows which model to pick for each job, checks its own results, and records every take with the exact recipe that made it so a good shot can always be reproduced.

---

## Watch the Trailer & Season 1

<div align="center">

<a href="https://youtu.be/VUXlubZ3HX4">
  <img src="https://superbotsquad.com/assets/og-home.jpg" alt="Watch the Meet Tiny Gary Official Trailer on YouTube" width="760" />
</a>

**[Watch Official Trailer](https://youtu.be/VUXlubZ3HX4)** &nbsp;·&nbsp; **[Season 1 Playlist (14 Episodes)](https://www.youtube.com/playlist?list=PLZkeBW2oxOkk)** &nbsp;·&nbsp; **[Tiny Gary Showcase Page](https://superbotsquad.com/tiny-gary/)** &nbsp;·&nbsp; **[YouTube Channel (@meettinygary)](https://www.youtube.com/@meettinygary)**

</div>

Season 1 walks step by step through how Tiny Gary is built — folder anatomy, secret safety, skills vs. workflows, sandboxing, Training Mode, and companion apps.

---

## What's Inside

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="https://superbotsquad.com/tiny-gary/">
        <img src="https://superbotsquad.com/assets/apps/snn-studio-ui.jpg" alt="SNN Studio companion web app" width="100%" />
      </a>
      <br />
      <strong>SNN Studio</strong> (<code>apps/snn-studio</code>)<br />
      <sub>Plan and track every video: script, beats, reference plates, takes with exact recipes, review comments, and final timeline assembly.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="https://superbotsquad.com/tiny-gary/">
        <img src="https://superbotsquad.com/assets/apps/voice-forge-ui.jpg" alt="Voice Forge companion web app" width="100%" />
      </a>
      <br />
      <strong>Voice Forge</strong> (<code>apps/voice-forge</code>)<br />
      <sub>Shape any voice recording locally — pitch, formant, speed, tone, radio, and room effects — with one CLI command or in the browser.</sub>
    </td>
  </tr>
</table>

- **Universal ComfyUI Skill** — One command runs a workflow through ComfyUI's API (inputs up, outputs down). Ships with **20 bundled workflows** (images, editing, talking video with cloned voices), a guide per model, and a check showing which model files your install has or is missing.
- **Structured Production (`make-a-video`)** — Full pipeline with QA at every step and supervised **Training Mode** enabled by default.
- **Autonomous Modes (`show-off` & `model-competition`)** — On request, Tiny Gary makes a video up to three minutes entirely of his own choosing, or runs a fair side-by-side contest between AI models.
- **Safe Hygiene (`trash-cleanup`)** — Nothing is deleted on the spot; cleaned-out files wait in `temp/trash/` for 90 days first.
- **Optional Add-ons** — Vision-model clip QA (Gemini) and stock voices (ElevenLabs). Each uses your own key, and Tiny Gary works cleanly without either.

---

## How It Works

```mermaid
flowchart LR
    U["You (Any AI Coding Agent)"] --> E["AGENT.md & soul.md"]
    E --> W["Workflows<br/>(make-a-video, show-off, QA)"]
    W --> S["CLI Skills<br/>(comfyui, snn_studio, voice_forge)"]
    S --> C["ComfyUI Server<br/>(127.0.0.1:8188)"]
    S --> ST["SNN Studio<br/>(127.0.0.1:3100)"]
    S --> VF["Voice Forge<br/>(127.0.0.1:3200)"]
```

Every tool is wrapped as a standalone CLI skill, and every workflow orchestrates those skills with clear pass/fail checks. Your agent never touches app databases or storage folders directly — it works through the same REST APIs the UI uses.

---

## What You Need

- **GPU:** A computer with a GPU that can run the models you want (developed on one 16 GB GPU with 32 GB of RAM), or access to a remote ComfyUI server.
- **[ComfyUI](https://github.com/comfyanonymous/ComfyUI):** Installed and running with your model files. Tiny Gary lists what you have, flags missing files and where they go, and can help you source them if you ask; installing models is up to you.
- **Runtimes:** Python 3.12+, Node.js 22+, and FFmpeg on your `PATH` (a build with `librubberband`, for Voice Forge).
- **Coding Agent:** Any AI coding agent that can read files and run commands in this folder (Claude Code, Antigravity, Codex, etc.).

## Quick Start

1. **Install Python packages:**
   ```bash
   pip install -r requirements.txt
   ```
2. **Fill in `config/`:** The files there are already real config files with blank or default values — edit them in place, no renaming. Verify `comfyui.json` has your ComfyUI address; fill in optional keys only if you want them (`config/README.md` explains each file). Change `config/tiny-gary-passphrase.txt` from its public default to your own phrase.
3. **Start ComfyUI.**
4. **Open your agent in this folder** and have it read `AGENT.md` (`CLAUDE.md` and `CODEX.md` point to it).
   - Convenience launchers `start.bat` (Claude Code) and `agy-start.bat` (Antigravity) are included — **both start with permission prompts switched off**. If you prefer to approve each command, launch your agent the normal way instead.
5. **Startup check:** Tiny Gary runs `startup` at the start of every session — checking programs, configs, your profile, ComfyUI, and the apps — then waits for you.
6. **Say `get started`:** Tiny Gary asks a few questions, writes your profile to `data/profile.md`, offers to start the apps, and reports what is ready.
7. **Make your first video:** Ask for a short video with Training Mode on to review every step, or say **`show off`** to let Tiny Gary direct a piece start to finish.

> [!IMPORTANT]
> **Before you commit or push from your own copy:** The blank files in `config/` are tracked so they are ready to fill in. Run the one `git update-index --skip-worktree ...` command at the top of [`.gitignore`](.gitignore) so git ignores your local edits and keys.

> [!TIP]
> **Training Mode is on by default.** Every generation is recorded in SNN Studio with its recipe first, and Tiny Gary stops at each gate for your approval unless you release it for a specific task (or ask for `show off`).

---

<details>
<summary><strong>How Tiny Gary works with you (guardrails & rules)</strong></summary>

- **Nothing is generated unasked.** Video work ends with a finished master in SNN Studio for you to download. Publishing is always your call — nothing here uploads or posts anywhere.
- **Full reproducibility.** Every generated or edited asset is recorded in SNN Studio with the model, prompt, seed, input assets, and processing steps.
- **Isolated config access.** Tiny Gary never opens `config/` directly and never prints config values. Skills read settings through the bundled plain-file `config` skill (swap in a vault-backed skill with the same commands for shared machines).
- **Protected skills, workflows, and identity.** Core skills and workflows cannot change without your passphrase. Identity files (`AGENT.md`, `soul.md`) change only with your passphrase or explicit direction.

</details>

<details>
<summary><strong>Folder map</strong></summary>

| Folder | What it is |
| :--- | :--- |
| `.agent/workflows/` | What Tiny Gary does. Start with `soul.md`, `make-a-video.md`, and `training-mode.md`. |
| `.agent/skills/` | How he does it. `CAPABILITIES.md` lists every command. |
| `apps/` | SNN Studio and Voice Forge companion apps. |
| `config/` | Your settings and keys. Never share this folder once it holds secrets. |
| `data/` | Your profile, startup checklist, pipeline reference, and show assets. |
| `feedback/` | Feedback you submit about his work, kept for human review. |
| `memory/` | Notes you ask Tiny Gary to remember. |
| `projects/` | One folder per project (`active/` and `done/`). |
| `temp/` | Scratch workspace. Cleaned-out files wait in `temp/trash/` for 90 days. |

</details>

<details>
<summary><strong>Make it yours (custom show briefs)</strong></summary>

Tiny Gary has no house style — any look, any medium, whatever your models can run. Your preferences live in `data/profile.md`. When you make the same kind of video more than once, ask him to draft a **show brief** workflow that defines what the show is while `make-a-video.md` handles how every video is produced.

</details>

---

## Meet the Rest of the Squad

- **[Super Bot Squad](https://superbotsquad.com)** — Training videos, guides, quizzes, and agent blueprints.
- **[Henry David](https://github.com/SuperBotSquad/henry-david)** — Companion book-making AI agent and studio app ([Season 2 on superbotsquad.com](https://superbotsquad.com/season-2/)).
- **[YouTube (@meettinygary)](https://www.youtube.com/@meettinygary)** — Official trailer and Season 1 episodes.

## License

[MIT](LICENSE) © 2026 Super Bot Squad (superbotsquad.com). That covers this repo: instructions, skills, and both companion apps. Generative models you run through ComfyUI carry their own licences — check them before publishing what you make.
