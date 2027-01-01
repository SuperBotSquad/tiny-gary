# MiniMax H3 First/Last Frame Video (`minimax_h3_fl2va_pruned_int8_convrot.safetensors`)

## Overview

MiniMax H3 First/Last-to-Video (`fl2va`) is a specialized video checkpoint designed for **keyframe interpolation, camera transitions, and dynamic scene morphs**. Unlike the `ref2va` checkpoint, `fl2va` accepts both a starting keyframe and an ending keyframe, synthesizing coherent temporal motion, camera travel, and environmental progression between them.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `minimax_h3_fl2va_pruned_int8_convrot.safetensors` (~19.5 GB) | `models/diffusion_models/` |
| **Text Encoder** | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | `models/text_encoders/` |
| **Video VAE** | `minimax_h3_video_vae_fp16.safetensors` | `models/vae/` |
| **Audio VAE** | `minimax_h3_audio_vae_fp32.safetensors` | `models/vae/` |

## Primary Use Cases

1. **Camera Transitions & Pans**:
   * Smoothly transitioning between a wide shot (start frame) and an over-the-shoulder or close frame (end frame).
2. **Environmental & Narrative Progression**:
   * Showing visual progression (e.g., day turning to night outside a window, or a room filling with papers/clutter).
3. **B-Roll & Action Sequences**:
   * Motion shots without synchronized character dialogue, where visual composition must strictly begin and end at specific keyframes.

## Dialogue & Voice Handling: Native Speech vs. Voice Cloning

* **Native Dialogue & Lip-Sync Supported:** `fl2va` generates high-quality spoken dialogue and lip-synchronized character speech directly from prompt descriptions and `<d>[English] spoken text </d>` tags. It synthesizes the voice natively in diffusion latent space based on character and vocal tone described in the prompt.
* **No Voice Cloning Input:** Unlike `ref2va`, `fl2va` does **not** accept an external reference audio file to clone a specific person's voice timbre.
* **When to choose `fl2va` for speaking:** Use `fl2va` when you have a start frame (or start + stop frames) and want natural character dialogue and lip-sync where the exact voice can be natively synthesized from the prompt rather than cloned from a specific voice sample file.
* **Non-Interchangeable Inputs:** `fl2va` takes `first_frame` and optional `last_frame`. Feeding `ref_audio` to an `fl2va` node graph is invalid because its DiT conditioning pipeline uses frame boundary rows rather than reference audio slots.

## ComfyUI Node Graph Wiring

* Accepts two image inputs: `first_frame` (Node `LoadImage`) and `last_frame` (Node `LoadImage`).
* Uses standard MiniMax H3 motion guidance and prompt description for the movement occurring between frames.

## Recommended Generation Parameters

* **Steps**: 25–35 steps.
* **Duration**: 5–15 seconds.
* **FPS**: 24 fps.
