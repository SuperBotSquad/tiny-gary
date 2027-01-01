# Skill Capabilities Reference
> Single source of truth for all available skills. Include this file in any workflow or prompt that needs to know what tools are available.
---
## setup_check

Is the agent set up and ready? Programs and versions, packages, configs filled in (never shows values), the profile, services answering; lists the main workflows. Changes nothing. Used by the `startup` workflow.

| Action | Command |
|--------|---------|
| Run the checklist (`data/setup.json`) | `python .agent/skills/setup_check/src/check.py [--json] [--no-network]` |

**Docs:** `.agent/skills/setup_check/SKILL.md`
---
## agent_knowledge

Platform-agnostic constitution for all agents. Rules for how agents are built, operate, stay secure, and change over time. Read when answering questions about what you are and are not allowed to do.

**Docs:** `.agent/skills/agent_knowledge/SKILL.md`
---
## comfyui

Generate images, video, music, and voices through a running ComfyUI server's HTTP API — no browser, no clicking through the UI, no access to its folders. Universal: knows nothing about SNN Studio. The server address is one config value (`comfyui.json`, read through the config skill); every output gets a `.recipe.json` beside it.

| Action | Command |
|--------|---------|
| Server and queue status | `python .agent/skills/comfyui/src/tools/generate.py status` |
| List workflows and their fields | `python .agent/skills/comfyui/src/tools/generate.py list` |
| Which workflows have every model they need | `python .agent/skills/comfyui/src/tools/model_check.py` |
| Which model files are installed | `python .agent/skills/comfyui/src/tools/model_check.py --installed [folder]` |
| Generate (output + `<output>.recipe.json`) | `python .agent/skills/comfyui/src/tools/generate.py <workflow> --prompt "..." --seed 42 [--input image=<file>] [--json]` |
| Long render: submit, then collect | `generate.py <workflow> ... --no-wait`, then `generate.py jobs` / `generate.py collect <promptId>` |
| Layout control (MOSS / Kromoss) | `python .agent/skills/comfyui/src/tools/moss_edit.py run --layout-json '{...}' --seed 7` |
| Generate **and stage in SNN Studio** | use `studio.py generate` (snn_studio, below) |
| Run any API-format workflow file | `python .agent/skills/comfyui/src/tools/generate.py --workflow <file> --set NODE.INPUT=value` |

**Docs:** `.agent/skills/comfyui/SKILL.md`
---
## elevenlabs

ElevenLabs text-to-speech from the command line (optional, needs a key). Check the `voice` skill first.

| Action | Command |
|--------|---------|
| Key works? | `python .agent/skills/elevenlabs/src/elevenlabs.py check` |
| List / search voices | `elevenlabs.py voices [--search "warm" --gender female --json]` |
| Audition a voice | `elevenlabs.py preview --voice-id <ID> [--text "..."] --out <file.mp3>` |
| Render VO | `elevenlabs.py speak --voice-id <ID> --text "..." \| --text - \| --script <file> --out <file.mp3> [--dry-run]` |

**Docs:** `.agent/skills/elevenlabs/SKILL.md`
---
## clip_qa

Checks a rendered clip. A vision model if a Gemini key is configured (optional), a local speech check if not.

| Task | Command |
|------|---------|
| Ask a vision model about a clip | `python .agent/skills/clip_qa/src/clip_qa.py <video> --prompt "..."` |
| Is a Gemini key configured | `python .agent/skills/clip_qa/src/clip_qa.py --check` |
| Check the speech locally (no key) | `python .agent/skills/clip_qa/src/speech_check.py <video> --expect "<dialogue>"` |

**Docs:** `.agent/skills/clip_qa/SKILL.md`

---
## local_apps

Checks whether SNN Studio and Voice Forge are running, and starts one when the operator asks. Never stops an app; does not manage ComfyUI.

| Task | Command |
|------|---------|
| Which apps are running | `python .agent/skills/local_apps/src/apps.py status` |
| Start an app | `python .agent/skills/local_apps/src/apps.py start studio\|voice-forge` |

**Docs:** `.agent/skills/local_apps/SKILL.md`

---
## snn_studio

The ONLY way to talk to SNN Studio: one command per task over its REST API. Never the Studio's database or storage folder. The Studio address and agent key come from the config `snn-studio.json`.

| Action | Command |
|--------|---------|
| Which Studio, signed in as whom | `python .agent/skills/snn_studio/src/studio.py whoami` |
| All commands | `python .agent/skills/snn_studio/src/studio.py --help` |
| Show a write without sending it (deletes, archives, any change) | `studio.py --dry-run <command> ...` |
| Exit codes | 0 done, 1 refused/input problem, 2 bad arguments, 3 `collect` still rendering, 4 Studio unreachable |
| Record a plan before generating | `studio.py plan --beat <id> --kind video --model ... --prompt ...` |
| Generate with comfyui and stage every output on the beat | `studio.py generate <workflow> --prompt ... --seed 42 --input image=asset:<id> --beat <id> --tag video\|start_image\|stop_image\|audio\|reference --plan <commentId> [--out-dir <project>/temp/comfy-out]` |
| Long render: submit, then collect and stage | `studio.py generate ... --no-wait`, then `studio.py collect <promptId>` (exit 3 = still rendering) |
| Stage a comfyui output by hand | `studio.py stage --beat <id> --file <out> --tag ... --recipe <out>.recipe.json --inputs <assetIds>` |
| Upload a file with its recipe and put it on a beat | `studio.py stage --beat <id> --file <path> --tag video --model ... --prompt ... --seed ...` |
| Stage an FFmpeg edit | `studio.py stage ... --source-type edited --model ffmpeg --inputs <assetId> --step "ffmpeg: ..."` |
| What is waiting on Tiny Gary (retakes, open comments on beats, videos and the project) | `studio.py inbox --project <id>` |
| Comment on a beat, a whole video or a whole project | `studio.py comment --beat <id>` / `--video <id>` / `--project <id>` `--text ...` |
| Is this file already in the Studio | `studio.py find <file>` |
| Assemble and wait | `studio.py assemble --video <id> --type preview --layout --wait` |
| Any endpoint | `studio.py call <METHOD> /api/... [--set k=v]` |

**Docs:** `.agent/skills/snn_studio/SKILL.md`
---
## voice_forge

Adjust an existing voice recording (pitch, formant, speed, tone, effects) with Tiny Gary's own Voice Forge app (`apps/voice-forge`), through its REST API. File in, altered file out; it does not create voices. Use it to tweak a character voice reference or a rendered clip's audio.

| Action | Command |
|--------|---------|
| Is it up | `python .agent/skills/voice_forge/src/forge.py status` |
| Presets / parameters | `forge.py presets` / `forge.py schema [--param NAME]` |
| Adjust a file (one command) | `forge.py process <in> --out <out.wav> [--preset "Elderly Voice"] [--param pitch_semitones=-3 ...]` (prints the recipe `step`) |
| Stored clips | `forge.py clips` / `forge.py delete <audio_id>` |

**Docs:** `.agent/skills/voice_forge/SKILL.md`
---
## voice

Voice router. Call this BEFORE making any voice: local voice files first, then the agent's ElevenLabs catalog; returns a file path or a voice_id plus the next command. Also builds that catalog.

| Action | Command |
|--------|---------|
| Find a voice for a role | `python .agent/skills/voice/src/find_voice.py --role narrator [--json]` |
| Find a character by name | `find_voice.py --name "<character>"` |
| Keyword search | `find_voice.py --search "warm british female"` |
| List local voices | `find_voice.py --list-local` |
| Rebuild the catalog | `python .agent/skills/voice/src/catalog.py build [--dry-run]` (roles in `data/voice-library/roles.json`) |
| Audition previews | `catalog.py previews [--roles ...] [--dry-run]` |

**Docs:** `.agent/skills/voice/SKILL.md`
---
## config

Read, write, check and compare config files in `<root>/config/`. The only way skills and the agent touch config.

| Action | Command |
|--------|---------|
| Does it exist | `python .agent/skills/config/get_config.py exists <name>` |
| What is filled in (no values) | `get_config.py status <name>` |
| Compare the passphrase (prints neither) | `get_config.py check <name> < phrase` |
| Read a config | `get_config.py get <name>` |
| Write a config | `get_config.py set <name> - < value` |

**Docs:** `.agent/skills/config/SKILL.md`
---
