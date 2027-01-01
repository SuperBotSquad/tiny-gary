# MiniMax H3 Ref2Video (`minimax_h3_ref2va_pruned_int8_convrot.safetensors`)

## Overview

MiniMax H3 Reference-to-Video (`ref2va`) is a **flagship video engine for dialogue**. It is purpose-built to take a static visual starter frame (`ref_image_0`) and voice-cloned reference audio (`ref_audio_0`), generating complete, broadcast-quality 15-second video clips with native lip-sync, expressive facial articulation, gestures, and audio-visual synchronization directly in the diffusion latent space.

Unlike traditional pipelines that render silent video and layer dialogue on top, MiniMax H3 conditions video frames on the audio waveform and exact phonetic timings.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` (~19.5 GB) | `models/diffusion_models/` |
| **Text Encoder** | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` (~15.7 GB) | `models/text_encoders/` |
| **Video VAE** | `minimax_h3_video_vae_fp16.safetensors` (~5.2 GB) | `models/vae/` |
| **Audio VAE** | `minimax_h3_audio_vae_fp32.safetensors` (~605 MB) | `models/vae/` |
| **Optional ControlNet Patch** | `minimax_h3_fun_controlnet_union_pruned_int8_convrot.safetensors` | `models/model_patches/` |

## Primary Use Cases

1. **Talking Characters**:
   * Generates one or two characters delivering scripted lines to camera or to each other, in any style the start image establishes.
2. **Synchronized Lip Movement & Character Dialogue**:
   * Matches mouth movements, head tilts, and gestures directly to spoken dialogue enclosed in `<d>[English]...</d>` tags.
3. **New Characters & Cutaways**:
   * Uses a voice reference (or none, letting the model invent the voice) and starter portraits to produce additional speakers.

## ComfyUI Node Graph Wiring

In the bundled API graph (`src/workflows/minimax_h3_ref2va_voice1.api.json`):

* **Node `137` (`LoadImage`)**: Loads the starter seed frame (uploaded per run with `--input start_image=<file>`).
* **Node `141` (`LoadAudio`)**: Loads the voice timbre clip (uploaded per run with `--input voice1=<file>`).
* **Node `136` (`MiniMaxH3ReferenceToVideo`)**: Connects both references into the core sampler:
  ```json
  "ref_images.ref_image_0": ["137", 0],
  "ref_audios.ref_audio_0": ["141", 0]
  ```

<a id="controlnet"></a>
### Motion & Pose Guidance (ControlNet Union)

When using `minimax_h3_fun_controlnet_union_pruned_int8_convrot.safetensors`:
* Injected into the diffusion model pipeline via ComfyUI model patching nodes.
* Provides fine-grained camera motion constraints, pose tracking, and depth conditioning for complex scene blocking.

## Prompting Syntax & Tags (Mandatory)

MiniMax H3 requires structured tags inside the text prompt to bind references:

1. **`<Audio 1>`**: Designates the primary speaker voice profile mapped from `ref_audio_0`.
2. **`<Picture 1>`**: Designates the starter visual composition from `ref_image_0`.
3. **`<d>[English] ... </d>`**: Encloses the exact spoken dialogue line for lip-flap synthesis.
4. **`[Shot N]`**: Demarcates camera framing (e.g., `[Shot 1] Medium shot...`).

### Standard Production Prompt Template:

```text
<Audio 1> is the voice timbre reference for [Character A].
<Picture 1> is [image_filename]: [Character A] and [Character B] in [location].
[Shot 1] Medium close-up of [Character A] (viewer's left) in <Picture 1>.
[Character A], speaking in the voice of <Audio 1>, says [how the line is delivered]:
<d>[English] Spoken line here.</d>
[Character A] [physical action while speaking].
[Character B] remains on the right, listening.
Background elements remain sharp and stationary.
overall_soundscape: [Short soundscape description].
```

## Production Guidelines & Gotchas

* **Duration**: Up to 15 seconds per clip.
* **Statelessness**: Each generation is an independent render. MiniMax H3 does not recall prior clips; always re-specify character appearances and the setting.
* **Voice reference or invented voice**: A character who already has a voice gets its voice file as `<Audio N>` (`minimax_h3_ref2va_voice1` / `_voice2`), so the timbre is cloned. With **no** voice file (`minimax_h3_ref2va`) the model invents a voice from the prompt's description of the speaker. That is the preferred way to create a **new** character's voice: generate one emotional solo beat with no reference, have the operator approve the voice by ear, then rip that clip's audio and use it as the character's `<Audio N>` from then on. When no reference is given, describe the voice in the prompt (age, pitch, pace, texture) and do not write an `<Audio N>` line.
* **Run it**: `python .agent/skills/comfyui/src/tools/generate.py minimax_h3_ref2va --prompt "..." --override duration=5 --seed 42 --input start_image=<path-to-start-image>`.

## VRAM & Hardware Profile

* **Total Weight Footprint**: ~41 GB across quantized model files.
* **Runtime**: Requires `--enable-dynamic-vram` on ComfyUI launch (PyTorch pinned to `2.7.0+cu128`).
* **Execution Time**: ~4–7 minutes per 15-second high-definition clip on a 16 GB GPU (RTX 4060 Ti) at default settings.
* **Safety Rule**: Never interrupt or kill ComfyUI or its launcher while MiniMax H3 is actively processing a prompt.

---

## Observed in production (2026-12, RTX 4060 Ti 16 GB)

Measured on one seven-clip vertical short. Treat as a starting point and re-measure.

- **Working to a deadline?** Start at `megapixels=0.3` or lower.
- **Render time.** At `megapixels=0.4`, a 12 to 15 second dialogue clip took 45 to 75 minutes; a 7 second clip with no dialogue took about 20 minutes. At `megapixels=0.2`, a 15 second clip took about 25 minutes. Use `--no-wait` and `collect` (see the skill's "Long renders").
- **Dialogue clips can come out with no background sound.** Clips with spoken lines had true silence (below -50 dB) between every line, even with ambience described in `overall_soundscape`. A clip with no dialogue and the same kind of soundscape line produced continuous ambience. Measure every dialogue clip with `silencedetect`; plan for an ambience bed on the Music/SFX track rather than retaking for it.
- **Ambience-only clips work as a sound source.** An empty location as the start image, a prompt that says nobody appears, and a soundscape line ending "No music, no voices, no speech" gave a usable bed at `megapixels=0.2`. Level varies a lot between runs (one came out 20 dB quieter than another): measure and match levels before mixing.
- **Music can be requested in a clip with no dialogue** by describing it in `overall_soundscape`. It cannot be judged without hearing it.
- **Voice consistency.** Creating the voice in the first clip (no voice reference), cutting a clean line from it as a voice reference, and passing that reference to every later clip kept one character's voice consistent across six clips.
- **Framing drifts toward the face.** Clips tended to reframe more frontal and closer than their start image. Do not rely on a background prop staying in frame.
- **The model adds anatomy.** A stylized character designed without a body part gained it when the pose invited it. State the body plan in the prompt and avoid poses that imply the missing part.
- **Small word slips happen** (a tense change on one word). Compare a transcript with the script word for word; when the transcript disagrees on a single word, re-run it with a larger Whisper model before deciding.
