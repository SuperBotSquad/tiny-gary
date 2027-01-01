# Pipeline Reference

What has to be running, which model files the video work needs, and the problems already solved once. Read this before generating.

How a video is made is in `.agent/workflows/make-a-video.md`. The agent reaches ComfyUI and SNN Studio through their APIs only (the `comfyui` and `snn_studio` skills). Each address is one config value (`comfyui.json`, `snn-studio.json`).

---

## What you need running

| Piece | Default address | Notes |
|---|---|---|
| ComfyUI | `http://127.0.0.1:8188` | Does all generation. Needs the models below. Started by the operator. |
| SNN Studio | `http://127.0.0.1:3100` | `apps/snn-studio`. Every generation is recorded here first. Assembles the final video. |
| Voice Forge | `http://127.0.0.1:3200` | `apps/voice-forge`. Optional; adjusts voice recordings. |
| FFmpeg and ffprobe | on `PATH` | Frame pulls, trims, audio rips. |
| Whisper (`openai-whisper`) | Python package | Optional. Local speech check and caption sidecars. |

Check all of it at once with the checks in `.agent/workflows/get-started.md`, Step 4.

The setup this was developed on: one 16 GB GPU, 32 GB of system RAM. Four 12-second clips can take over an hour of render time on hardware like that. Measure one clip before trusting an estimate.

**Never start, restart or kill ComfyUI (or whatever launcher owns its process).** It may be mid-generation. Check the queue: `generate.py status`.

## Model files for talking video

| File | Folder under ComfyUI `models/` | Purpose |
|---|---|---|
| `minimax_h3_ref2va_pruned_int8_convrot.safetensors` | `diffusion_models/` | Reference image plus reference audio: talking characters with cloned voices. About 19.5 GB. |
| `minimax_h3_fl2va_pruned_int8_convrot.safetensors` | `diffusion_models/` | First/last-frame variant. No reference audio, so no voice cloning. Not interchangeable with ref2va. |
| `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | `text_encoders/` | Text encoder |
| `minimax_h3_video_vae_fp16.safetensors` | `vae/` | Video VAE |
| `minimax_h3_audio_vae_fp32.safetensors` | `vae/` | Audio VAE |

The image, music and voice models are described one per file in `.agent/skills/comfyui/models/`. To see what this install is missing: `python .agent/skills/comfyui/src/tools/model_check.py`.

## Reference assets

A piece's reference assets (start images, character plates, voice references, bumpers) are uploaded to SNN Studio once and sent to ComfyUI through its API with each job. A show that runs more than once lists its standing assets in its show brief. Never copy files into ComfyUI's folders.

---

## Known gotchas

### Mixed clip sizes
Generated clips come out small (for example 352x608 at 24 fps at 0.2 megapixels); bumpers are 1080x1920 at 30 fps. SNN Studio's assembly conforms every clip to the output size, frame rate and audio format, and normalises loudness, so they can share a timeline. If you ever join clips by hand with FFmpeg, normalise every input first or the concat fails.

### A new character's voice
- In a clip where an established character hands over to a new one, keep the established character's voice reference.
- Give the new character **no** audio reference. The video model invents the voice from the text description (for example "speaks in a measured, authoritative tone").
- Pass only the voices that speak in that clip. A voice reference that is passed but not used can end up on the wrong character.

### Word count drives everything
About 22 to 28 spoken words fit a 12-second clip. Over 30 and the audio rushes or is cut off. Count the dialogue only.

### QA tool errors are not clip failures
A QA service error (503, 429, timeout, no key) is never a reason to throw away or re-render a clip. Check it another way (`.agent/workflows/qa-video-clip.md`).

### Interrupted runs
The Studio is the record of what exists. After an interruption, `studio.py inbox --project <id>` lists plans that were never staged; `generate.py jobs` lists renders that were queued and not collected. Resume from those. Do not re-render a beat that already has a passed take.
