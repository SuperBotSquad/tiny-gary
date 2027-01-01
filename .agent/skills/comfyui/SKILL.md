---
name: comfyui
description: Universal ComfyUI skill for any agent. Generate images, video, music and voice through a running ComfyUI server's HTTP API from the command line - no browser, no scratch scripts. Every output comes with a reproducible recipe file that any other tool can consume.
---

# ComfyUI Skill

A self-contained, app-agnostic skill: it talks to ComfyUI and nothing else. Getting an output
*into* an app, a project or a document is the job of that destination's own skill - hand it the
output file and its `.recipe.json`.

> **Rule #0: API only.** Inputs go up with `--input` / `upload_input`, outputs come down with
> `download_output`. Never copy files into ComfyUI's `input/` folder and never read its `output/`
> folder: those paths do not exist on a remote server, and they are outside the agent's root.
>
> **Rule #1: Never automate the browser UI.** Use the HTTP API only (`/prompt`, `/history`,
> `/view`, `/free`, ...), so open browser tabs and their UI state are never disturbed.
>
> **Rule #2: Command line, not scratch code.** Everything an agent needs is a CLI command below.
> If a task seems to need a throwaway Python script, the skill is missing a feature: tell the
> operator instead of writing one.

---

## Setup

Settings come only from the `comfyui.json` config, read through the agent's standard config skill
(`.agent/skills/config/get_config.py`):

```json
{ "base_url": "http://127.0.0.1:8188" }
```

`base_url` is required. An optional `namespace` sets the default prefix for uploaded inputs and
output files (otherwise the agent's root folder name). If the config is not set, every command
stops and names the missing config. Ask the operator to add it.
Pointing at another server is a config change, not a code change: inputs are uploaded per run, so
they follow automatically. The target server must have the models and custom nodes the workflow needs
(`model_check.py` tells you).

**Python dependency:** `httpx` (`pip install httpx`).

---

## Quick start

```bash
G="python .agent/skills/comfyui/src/tools/generate.py"

$G status                                   # is the server up, is the queue busy
$G list                                     # bundled workflows and their named fields
python .agent/skills/comfyui/src/tools/model_check.py   # which workflows this server can run

$G flux_schnell --prompt "a lighthouse on a rocky shore at dawn" --seed 42
# -> temp/comfy-out/<namespace>_flux_schnell_00001_.png
# -> temp/comfy-out/<namespace>_flux_schnell_00001_.png.recipe.json
```

---

## What can this server run?

Model files differ from machine to machine. Before planning work on a server you do not know, ask it:

```bash
python .agent/skills/comfyui/src/tools/model_check.py              # every bundled workflow: READY or what is missing
python .agent/skills/comfyui/src/tools/model_check.py <workflow>   # one workflow
python .agent/skills/comfyui/src/tools/model_check.py --installed  # every model file the server has, by folder
```

It compares each bundled workflow with the node types and model files the server reports, through
the API, and names any missing file and the ComfyUI `models/` subfolder it belongs in. It changes nothing.

Installing model files is the operator's job; this skill has no download command. When something is
missing, give the operator the file names and folders from the check. The model guides below say what
each file is for.

---

## Model guides

Reference notes per model family: what it is good at, prompt format, settings, VRAM, and lessons
learned in production. A guide existing does **not** mean the model is installed - run `model_check.py`.

| Category | Model | Guide |
|---|---|---|
| Image - multi-reference consistency | MiniMax H3 Image | [models/minimax_h3_image.md](models/minimax_h3_image.md) |
| Image - general generation & editing | Qwen Image 2.1 | [models/qwen_image_2.1.md](models/qwen_image_2.1.md) |
| Image - layout boxes & exact text | Kromoss Turbo (MOSS-Image) | [models/kromoss_turbo.md](models/kromoss_turbo.md) |
| Image - fast drafts | FLUX.1 Schnell | [models/flux_schnell.md](models/flux_schnell.md) |
| Image - stylized / high contrast | Krea2 Turbo | [models/krea2_turbo.md](models/krea2_turbo.md) |
| Video - talking character, voice cloning | MiniMax H3 Ref2Video | [models/minimax_h3_ref2va.md](models/minimax_h3_ref2va.md) |
| Video - motion between two keyframes | MiniMax H3 First/Last Frame | [models/minimax_h3_fl2va.md](models/minimax_h3_fl2va.md) |
| Video - prompting & directing (H3) | MiniMax H3 | [models/minimax_h3_prompting.md](models/minimax_h3_prompting.md), [models/minimax_h3_best_practices.md](models/minimax_h3_best_practices.md) |
| Music - short themes & loops | ACE Step 1.5 Turbo | [models/ace_step_music.md](models/ace_step_music.md) |
| Music - long-form scores | MiniMax Music 3 | [models/minimax_music3.md](models/minimax_music3.md) |
| Voice - TTS & voice cloning | VibeVoice | [models/vibevoice.md](models/vibevoice.md) |

### Which model for which job

| Task | Model | Why |
|---|---|---|
| Same character / set / props across many images | MiniMax H3 Image | Multi-reference conditioning (`<Picture 1>`, `<Picture 2>`, ...) |
| General illustration, editing one source image | Qwen Image 2.1 | Strong prompt comprehension, faithful materials, edit workflows |
| Precise placement, legible on-image text, maps | Kromoss Turbo | Bounding-box layout JSON, exact strings (see `moss_edit.py`) |
| Quick concept drafts | FLUX.1 Schnell | 4 steps, seconds per image |
| Gritty / noir / high-contrast style | Krea2 Turbo | Style LoRA (`--lora`) |
| Talking-character clip | MiniMax H3 Ref2Video | Lip-sync to dialogue, optional cloned voice |
| Camera move between two frames | MiniMax H3 FL2Video | Interpolates first -> last frame |
| Theme music, loops / long score | ACE Step / MiniMax Music 3 | Fast short pieces / long arrangements |
| Voice reference clips, multi-speaker speech | VibeVoice | Zero-shot cloning, up to 4 speakers |

---

## Bundled workflows (run by name)

`generate.py list` is the source of truth. At the time of writing:

| Workflow | Use it for | Inputs |
|---|---|---|
| `qwen_image_t2i` | Image from text only | none |
| `qwen_image_edit` | Edit / re-pose one source image (also: isolate a subject for a reference) | `image` |
| `qwen_image_edit_plus` | Combine two source images | `image1`, `image2` |
| `minimax_h3_image` | Image from one reference | `image` |
| `minimax_h3_image_2ref` ... `_7ref` | Image from several references; `imageN` is `<Picture N>` in the prompt | `image1` ... `imageN` |
| `minimax_h3_ref2va` | Video from a start image; the model invents the voice | `start_image` |
| `minimax_h3_ref2va_voice1` / `_voice2` | Video with one / two cloned voices (`<Audio 1>`, `<Audio 2>`) | `start_image`, `voice1`, (`voice2`) |
| `minimax_h3_ref2va_2img` / `_3img` (+ `_voice1`) | Video from a start image plus reference images (`<Picture 2>`, `<Picture 3>`) | `start_image`, `ref2`, `ref3`, (`voice1`) |
| `vibevoice_1_5b` | Speech in the voice of one reference recording | `voice1` |
| `flux_schnell`, `krea2_turbo_t2i`, `kromoss_turbo` | Drafts, stylized stills, layout control | none |

**Guide but no bundled workflow yet:** MiniMax H3 first/last-frame, ACE Step, MiniMax Music 3,
VibeVoice with several speakers. They cannot be run by name. Do not improvise a graph in a scratch script: add one properly
(see "Adding a workflow") or tell the operator it is needed.

Video defaults: 16:9 at 0.4 MP (832x480), 24 fps, 20 steps. Change with
`--override aspect_ratio="9:16 (Portrait Widescreen)"`, `--override megapixels=0.2`, `--override duration=<seconds>`.

---

## generate.py reference

```bash
G="python .agent/skills/comfyui/src/tools/generate.py"

# Text to image
$G qwen_image_t2i --prompt "a friendly robot reading a book, clean line art" --seed 42

# Edit from a local reference (uploaded through the API)
$G qwen_image_edit --prompt "same character in a royal blue shirt, standing in a kitchen" \
   --input image=refs/character.png --seed 42

# Several references
$G minimax_h3_image_3ref --prompt "the room from <Picture 1>, the character from <Picture 2>, holding the lamp from <Picture 3>" \
   --input image1=refs/room.png --input image2=refs/character.png --input image3=refs/lamp.png --seed 42

# Any API-format workflow file, any node input
$G --workflow my_graph.api.json --set 6.text="..." --set 31.seed=7 --input 12.image=refs/start.png --model-label my-model

# Machine-readable result: stdout is only the JSON result
$G flux_schnell --prompt "..." --seed 1 --json
```

| Flag | Does |
|---|---|
| `--prompt` / `--prompt-file <file or ->` | positive prompt (`-` reads stdin) |
| `--negative-prompt`, `--seed`, `--steps`, `--width`, `--height`, `--aspect-ratio`, `--megapixels`, `--batch-size` | common named fields (only if the workflow has them) |
| `--lora`, `--lora-name`, `--lora-strength`, `--refine-prompt` | workflow-specific switches (see its `meta.json`) |
| `--override key=value` | set any named field from the workflow's `meta.json` |
| `--set NODE.INPUT=value` | set any node input by node id |
| `--input key=<path>` | upload a local file and point a field (named or `NODE.INPUT`) at it |
| `--out-dir <dir>` | where outputs + recipes go (default `<agent root>/temp/comfy-out`) |
| `--namespace <name>` | prefix for uploaded inputs and output files (default: `namespace` in the config, else the agent's root folder name) |
| `--output-prefix <name>` | output filename prefix (namespace still prepended) |
| `--label <text>` | free-text label stored in the recipe and job ticket |
| `--model-label <name>` | model name recorded in the recipe (default: workflow name) |
| `--free-memory-first` | unload models before queueing (skipped automatically if the queue is busy) |
| `--json` | print one JSON object: `promptId`, `outputs`, `recipes`, `recipe` |
| `--no-wait` | queue, write a ticket, return at once (see "Long renders") |

Other commands: `list`, `status`, `upload <file> [--name N]`, `jobs`, `collect <promptId> [--wait]`.

### The recipe file

Every output `X.png` gets `X.png.recipe.json` beside it - enough to make the exact output again:

```json
{
  "generator": "comfyui",
  "workflow": "qwen_image_edit",
  "model": "qwen_image_edit",
  "prompt": "same character in a royal blue shirt ...",
  "negative_prompt": "...",
  "seed": 42,
  "fields": {"steps": 8},
  "inputs": {"image": {"file": "character.png", "server_name": "myagent_character.png"}},
  "label": "cover - take 2",
  "prompt_id": "...",
  "server": "http://127.0.0.1:8188",
  "submitted_at": "2026-12-20T10:00:00",
  "output": "myagent_qwen_edit_00001_.png",
  "collected_at": "2026-12-20T10:00:21"
}
```

Keys are neutral on purpose: any app's CLI skill can read this file and store the provenance in its
own format. That is how outputs move into an app - with that app's skill, not with this one.

### Layout control: moss_edit.py

Builds a MOSS-Image layout (centered `abs_centralized` coordinates, `yxyx` boxes in [-512, 512] on a
1024x1024 canvas) and runs it through `kromoss_turbo` via `generate.py`, so outputs get the same
namespacing and recipe files. Unknown flags pass straight through to `generate.py`.

```bash
M="python .agent/skills/comfyui/src/tools/moss_edit.py"
$M demo --seed 42                                            # before/after edit, same seed
$M run --layout-json '{"summary":"a bakery storefront","items":[{"label":"text","caption":"gold window lettering","text":"OPEN","bbox":[-440,-300,-330,300]}]}' --seed 7
$M run --layout layout.json --seed 7 --json
```

---

## Long renders: submit now, collect later

A video clip can render for an hour. Do not hold one command open that long - a session can lose a
long-running command even though ComfyUI finishes the render.

```bash
# 1. Submit (same flags as a normal run, plus --no-wait). Returns in seconds with the promptId.
$G minimax_h3_ref2va --prompt-file prompt.txt --seed 7 --input start_image=refs/start.png --no-wait --json

# 2. A minute later, confirm it is really rendering (see "Early failures").
$G jobs

# 3. Collect: downloads outputs and writes their recipe files.
$G collect <promptId>
```

| `collect` exit code | Meaning | Do |
|---|---|---|
| 0 | collected | review the output |
| 3 | still rendering or queued | check again later; `status` is a cheap poll |
| 1 | the render failed, or the server no longer knows the job | read the message, submit again |

- The ticket (`<out-dir>/_jobs/<promptId>.json`) holds the recipe, so `collect` needs only the prompt
  id. Use the same `--out-dir` for submit, `jobs` and `collect`, or a pending job looks as if it is missing.
- `collect` is safe to repeat. `collect <promptId> --wait --timeout <s>` waits inside the command.
- **One job at a time.** Collect a job before submitting the next.
- For a long render, poll with `status` rather than holding a background `collect --wait` open: a wait can be
  killed when memory is low. The render is not affected; run `collect` again in the foreground.
- `status` also shows free RAM and VRAM. Look before each video job, and use `--free-memory-first` on the first
  video job after image work.
- Poll with `status` between long sleeps; do not poll every few seconds for an hour.

### Early failures

A job can die in its first minutes with a model-load error such as `hostbuf_file_reader_read failed`.
It is intermittent and not caused by the prompt: submit the same job again. It is more likely straight
after `--free-memory-first`, so do not free memory between two runs of the same model family. Check a job
one minute after submitting it; a queue that is idle that soon means the job failed.

---

## Sharing one server: queue protocol

Several agents can share one ComfyUI. The queue runs jobs one at a time; the only dangerous call is a
bare `POST /free`, which evicts models even mid-render. This skill's client checks the queue before
freeing or interrupting, so through the CLI you are safe by default.

1. Never call `/free` unless the queue (`running` and `pending`) is empty - `--free-memory-first` and
   `ComfyUIClient.free_memory()` enforce this.
2. If the queue is busy, just submit: your job waits its turn, and the wait does not count against `--timeout`.
3. Do not `POST /interrupt` unless the running job is yours (`ComfyUIClient.interrupt(prompt_id=...)` checks).
4. Submit one job at a time so agents interleave fairly.
5. Namespacing is automatic: inputs and output prefixes get `--namespace` so concurrent agents never
   overwrite each other's files.

### Server & VRAM notes

- Quantized models (the `int8_convrot` checkpoints in the guides) were tested with ComfyUI launched as
  `--enable-dynamic-vram --disable-pinned-memory --disable-async-offload --disable-mmap` on a 16 GB GPU
  (RTX 4060 Ti, PyTorch 2.7 + CUDA 12.8). Your server may need different flags.
- Free memory when switching between heavy model families, not between runs of the same one.
- If ComfyUI runs under a launcher, never kill or restart it while a job is queued or rendering.

---

## Adding a workflow

ComfyUI's `/prompt` endpoint takes the **API format** (`{node_id: {class_type, inputs}}`), not the UI
graph format. Each bundled workflow in `src/workflows/` is two files:

- `<name>.api.json` - the executable graph.
- `<name>.meta.json` - `description`, optional `notes`, and an `overrides` map
  `{field: [node_id, input_key]}` so the CLI can set prompt, seed, size, inputs, etc. by name.

Any API-format file already runs without being bundled: `generate.py --workflow my_graph.api.json --set ...`.
Bundling one changes this skill, so it follows the agent's rules for changing skills (a draft copy
of the skill in `temp/skills/`, tested, reviewed by the operator, then promoted):

1. Build and test the workflow in ComfyUI.
2. Export it in API format (workflow menu -> Export (API)) and save it as `src/workflows/<name>.api.json`
   in the draft copy.
3. Write `<name>.meta.json` mapping `prompt`, `seed`, `width`, `height`, input images and so on to node ids.
4. Run `model_check.py <name>` and one real generation before asking for promotion.

---

## HTTP endpoints used

`POST /prompt` (queue) · `GET /history/{id}` (status, outputs) · `GET /queue` · `POST /upload/image`
(inputs: image, audio or video) · `GET /view` (download outputs) · `GET /system_stats` (liveness) ·
`GET /object_info[/<class>]` and `GET /models[/<folder>]` (model_check) · `POST /interrupt` · `POST /free`
