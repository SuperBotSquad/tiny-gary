---
name: snn_studio
description: The only way the agent talks to SNN Studio. One command per task over the Studio REST API - projects, videos, beats, takes, generating with the comfyui skill and staging the results, uploads with full recipe, comments and feedback, timeline, assembly, downloads. Never the Studio's database, never its storage folder.
---

# SNN Studio Skill

SNN Studio is where every project, script beat, asset, take and render lives. It is the
humans' only window into what the agent is making, and the single home for media.

## The rules this skill enforces

1. **API only.** Every call goes to the Studio REST API. Never open `prisma/dev.db`, never read or
   write `apps/snn-studio/storage/`, never build an `/uploads/...` row by hand. The Studio may be on
   another machine; only the API is guaranteed to exist.
2. **No one-off scripts.** If a task needs the Studio, it is a `studio.py` command. If a command is
   missing, use `studio.py call`. If the API itself cannot do it, that is a Studio gap: report it.
3. **Plan before generating.** Record what is about to be generated on the beat (`plan`) *before*
   anything is queued.
4. **Recipe on everything.** Every generated or edited file is stored with how it was made: model,
   prompt, seed, input assets, settings, and each processing step. `upload`, `stage` and
   `attach-render` refuse generated or edited media that arrives without it.
5. **The Studio is the only media store.** Once a file is staged it does not also live in a project
   folder. Check with `find` before keeping or re-uploading anything.
6. **Unreachable means stop.** If a command reports the Studio is unreachable, stop and report. Do not generate untracked work. If the operator then asks you to start it (and it is a local Studio), use `.agent/skills/local_apps/SKILL.md`.

## Configuration

One config, `snn-studio.json`, read through the config harness:

```json
{ "base_url": "http://127.0.0.1:3100", "agent_key": "", "agent_id": "my-agent" }
```

Your work is recorded under `agent_id`: the Studio treats a call that names its agent as that agent, and a local Studio needs no key for it (`whoami` shows `"type": "agent"`). `agent_key` is only for a hosted Studio locked with agent keys (`AGENT_API_KEYS` in its `.env`).

Pointing the agent at a hosted Studio is a change to `base_url` and nothing else. The address can also be
given per call with `--base-url` (it is not a secret). The key only ever comes from the config.

## Output, exit codes, dry run

- One JSON result on stdout; errors on stderr.
- Exit codes: **0** done · **1** the Studio refused, or a local input problem · **2** bad arguments · **3** `collect`: still rendering, try again later · **4** the Studio is unreachable (stop and report).
- `--dry-run` (before the command) shows every write the command would make (`{"dry_run": true, "would_send": [...]}`) and sends none of them; reads still run. Use it before any `*-delete`, `asset-archive`, or a `call` that changes something. `generate` and `collect` refuse it (they run ComfyUI).

## Commands

```bash
S="python .agent/skills/snn_studio/src/studio.py"

$S whoami                                   # which Studio, signed in as whom
$S --help                                   # every command;  $S <command> --help for options
```

### Set up a production

```bash
$S project-create --set "title=Acme Springfield" --set 'tags=["client_ad"]'
$S video-create <projectId> --set "title=Spot A" --set aspectRatio=9:16 --set targetDuration=30
$S script-import <videoId> --set "rawText=MARA: You're late.\n\nJONAS: The bridge was up."
$S beat-add <videoId> --set "title=Cold open" --set duration=6 --set order=1
$S beat-update <beatId> --set "directorNotes=<full screenplay for this beat>"
$S video <videoId>                          # everything: beats, takes, comments, timeline
```

### Generate something (plan -> generate, staged automatically)

`generate` runs the **comfyui** skill (installed beside this one) and files every output in the
Studio with its full recipe. The comfyui skill knows nothing about the Studio; this command does
the Studio half: pulls `asset:` inputs, stages the outputs on the beat, closes the plan.

```bash
# 1. BEFORE generating: record the plan on the beat
$S plan --beat <beatId> --kind video --model minimax-h3-ref2va --seed 42 \
        --inputs <startImageAssetId>,<voiceAssetId> --params '{"duration":8}' \
        --why "tight two-shot, the host reacts late" --prompt-file - < prompt.txt
#    -> {"planCommentId": "..."}

# 2. Generate and stage in one command
$S generate minimax_h3_ref2va_voice1 --prompt-file - --seed 42 --override duration=8 \
   --input start_image=asset:<startImageAssetId> --input voice1=asset:<voiceAssetId> \
   --beat <beatId> --tag video --label "Take 1" --plan <planCommentId> \
   --out-dir projects/active/<name>/temp/comfy-out
```

- **Studio flags:** `--input key=asset:<id>` (downloaded, handed to comfyui, its id recorded in the
  recipe; `key=<path>` works too), `--beat`, `--tag`, `--label`, `--plan`, `--rating`, `--out-dir`,
  `--no-wait`. Every other flag (`--prompt`, `--prompt-file -`, `--seed`, `--override k=v`,
  `--set NODE.INPUT=v`, `--workflow <file>`, `--model-label`, `--free-memory-first`, ...) goes to
  comfyui `generate.py` unchanged. Bundled workflows: `python .agent/skills/comfyui/src/tools/generate.py list`.
- Each output is staged as an **unselected** take rated `needs_review` (reference takes: no rating);
  QA decides what happens next. Without `--beat` the outputs stay local and the result says how to
  stage them later (`stage --recipe`).
- Prints one JSON result: `promptId`, `outputs`, `recipes`, `inputAssetIds`, `staged`
  (`assetId`, `takeId`, `takeNumber`), `planResolved`. Exit 0 done, 1 failed (comfyui's error tail is
  shown; nothing is staged and the plan stays open), 2 bad arguments.

**Long renders: submit now, collect later.** A video can render for an hour; do not hold one
command open that long.

```bash
$S generate minimax_h3_ref2va ... --beat <beatId> --tag video --plan <planCommentId> --no-wait
#    -> {"promptId": "...", "next": "studio.py collect <promptId>"}
python .agent/skills/comfyui/src/tools/generate.py jobs     # a minute later: really rendering?
$S collect <promptId> [--out-dir <same dir>]                # 0 staged, 3 still rendering, 1 failed
```

The beat, tag, plan and input asset ids wait in a ticket (`<out-dir>/_studio/<promptId>.json`), so
`collect` needs only the prompt id (and the same `--out-dir`). `collect` is safe to repeat: nothing is
staged twice. One job at a time: collect before submitting the next.

**Staging a file by hand** (an output made outside `generate`, or kept local):

```bash
$S stage --beat <beatId> --file <output.png> --tag start_image --label "Take 2" \
         --recipe <output.png>.recipe.json --inputs <assetId>,<assetId> --plan <planCommentId>
# or give the recipe as flags:
$S stage --beat <beatId> --file <output.mp4> --tag video --model minimax-h3-ref2va --seed 42 \
         --inputs <startImageAssetId> --params '{"duration":8}' --prompt-file - --plan <planCommentId>
```

`--tag` is the drawer on the beat: `start_image`, `stop_image`, `video`, `audio`, `reference`.
Rejected takes are staged too, with `--inactive --rating needs_work --feedback "<what failed>"`.
Long prompts: `--prompt-file -` reads stdin, so no scratch file is needed.

### Edits (FFmpeg and other non-generative work)

A trim, flip, mix or grade is a new take with an `edited` recipe that names its source:

```bash
$S stage --beat <beatId> --file <trimmed.mp4> --tag video --label "Take 1 (trimmed intro)" --active \
         --source-type edited --model ffmpeg --inputs <sourceAssetId> \
         --step "ffmpeg: -ss 2.4 -c copy (drop 2.4s of intro gibberish)"
```

`--step` repeats and keeps order, so a chain of operations is recorded as it happened.

`--source-type edited` needs a non-empty `--inputs` list. Media made from scratch with FFmpeg or DSP that has no Studio parent file (a graphic end card, a procedural sound effect) has nothing to name as a source: stage it as `--source-type generated` with `--model ffmpeg` (or the tool's name) plus `--prompt` / `--step`. `stage --json` and the default output return `assetId`, `takeId` and `takeNumber` at the top level, not under a nested `take` or `id`.

### Reference media and human uploads

```bash
$S upload <file> --project <projectId> --tags character,starter --source-type uploaded --notes "from the operator"
$S take-add <beatId> --set assetId=<id> --set tag=reference --set "notes=locks Tom's jacket colour"
$S assets --project <projectId> --media-type image --tags character
$S download --asset <assetId> --out <path>   # pull a human-uploaded ref so ComfyUI can use it
```

### Feedback loop

Comments exist at three levels: one beat, the whole video, the whole project. A project comment is usually a standing instruction for every video; a video comment is about the cut as a whole. `inbox` shows the open ones at all three levels.

```bash
$S inbox --project <projectId>              # retake requests, open comments, plans never staged
$S events --project <projectId> --unread --mark-read
$S comment --beat <beatId> --resolved --text "[QA / RETAKE LOG] take 2 replaced take 1: closed-mouth murmur on line 2"
$S comment --beat <beatId> --text "[POLISH ROUND] room tone dips at 0:04"
$S comment --video <videoId> --text "Whole-video note: the pacing drags after the second segment"
$S comment --project <projectId> --text "Whole-project note: use the new intro bumper from now on"
$S video-comments <videoId>                 # comments on the whole video
$S project-comments <projectId>             # comments on the whole project
$S resolve <commentId> [<commentId> ...]     # any comment: beat, video or project
```

The agent never sets a beat or take to approved - only a human does.

### Timeline, assembly, delivery

```bash
$S assemble --video <videoId> --type preview --layout --wait   # lay out active takes, render, wait
$S assemble --video <videoId> --type master --wait
$S renders <videoId>
$S download --render <jobId> --out <path>
$S attach-render --video <videoId> --type master --file <captioned.mp4> \
     --source-type edited --model ffmpeg --inputs <masterAssetId> --step "ffmpeg: burn subtitles"
$S render-delete <jobId>
$S video-update <videoId> --set status=done        # draft ... rendered | done | published | archived | dead
$S project-update <projectId> --set status=done    # active | done | archived | dead
```

`timeline-layout` (and `assemble --layout`) clears V1, A1 and A2, then places each beat's first audio take on A1, clamped to the beat's length unless `playPastBeat=true`. For one full-film music/SFX bed: set the takes' `inPoint`, `outPoint` and `volumeDb` first, run `timeline-layout` once, attach the full bed with `clip-add` on `A2_MUSIC_SFX`, then run `assemble --type preview|master --wait` **without** `--layout`, which would clear it.

### Housekeeping

```bash
$S find <local file>                        # is this exact file already in the Studio? (SHA-256)
$S asset <assetId>                          # recipe + every video that uses it
$S asset-update <assetId> --set 'tags=["starter","hero"]'
$S asset-archive <assetId>                  # soft; asset-delete is permanent
$S --dry-run asset-delete <assetId>         # see exactly what a delete would do, first
$S asset-replace <assetId> <file>           # new bytes, same id, same uses
```

### Anything else

Every endpoint is reachable: `$S call <METHOD> /api/... [--query k=v] [--set k=v | --data '{...}']`.
`$S openapi` prints the whole API. `--set` values are JSON when they parse (`true`, `7.5`, `["a"]`),
otherwise text.

## Python

```python
import sys; sys.path.insert(0, ".agent/skills/snn_studio/src")
from studio_client import StudioClient
st = StudioClient()
video = st.get(f"/api/videos/{video_id}")
```

## Recipe field reference

| Flag | Stored as | Meaning |
|---|---|---|
| `--source-type` | `sourceType` | `generated`, `edited`, `uploaded`, `stock` |
| `--model` | `generatorModel` | model for a generation; tool for an edit |
| `--prompt` / `--negative` | `prompt` / `negativePrompt` | full text, not a summary |
| `--seed` | `seed` | text |
| `--inputs` | `inputAssetIds` | asset ids this was made from |
| `--params` | `paramsJson` | settings object (duration, steps, cfg, workflow name) |
| `--step` | `paramsJson.steps[]` | ordered `{tool, op}` processing steps |
| `--recipe` | all of the above | a comfyui `<output>.recipe.json`: model, prompt, negative prompt, seed, and `paramsJson` (`workflow`, `fields`, `comfyInputs`, `promptId`, `label`). Flags given beside it win |

`generate` and `collect` write the same fields from comfyui's recipe file, plus `inputAssetIds` for every `asset:` input.
