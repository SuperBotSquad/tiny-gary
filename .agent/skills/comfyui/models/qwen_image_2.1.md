# Qwen Image 2.1 (`qwen_image_2.1_int8_convrot.safetensors`)

## Overview

Qwen Image 2.1 is a **high-fidelity model for both Image Generation and Image Editing**. Built on the Qwen visual-language foundation, it excels at complex natural-language prompt comprehension, intricate photographic and material textures, legible typography, and semantic image-to-image manipulation.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `qwen_image_2.1_int8_convrot.safetensors` | `models/diffusion_models/` |
| **Text Encoder** | `qwen3vl_8b_int8_convrot.safetensors` *(or `qwen3.5_9b_int8_convrot.safetensors`)* | `models/text_encoders/` |
| **VAE** | `qwen_image_2.1_vae_bf16.safetensors` *(fallback: `qwen_image_vae.safetensors`)* | `models/vae/` |

## Primary Use Cases

1. **Starter Image Generation for Video**:
   * Generates clean 16:9 or 9:16 starter frames for MiniMax H3 Ref2Video.
   * Holds a chosen style faithfully, from photographic to handmade or illustrated, with convincing materials and surfaces.
2. **Semantic Image Editing & Character Reference Conditioning**:
   * **Mandatory Character Consistency (`qwen_image_edit.api.json`)**: Locks onto an approved character reference headshot/plate using `TextEncodeQwenImageEdit`. Spliced into positive conditioning via Qwen3-VL 8B vision tokens and VAE `reference_latents`. Prevents facial/actor drift across multiple beats.
   * **Multi-Reference Conditioning (`qwen_image_edit_plus.api.json`)**: Injects character reference (`image1`) alongside environment/location plate (`image2`) using `TextEncodeQwenImageEditPlus` with Qwen's native vision token prompt template.
   * Modifies existing scene elements (swapping props, changing background details, adding accessories like glasses or hats to a character) while preserving scene lighting and character identity.
3. **Text & Graphic Rendering**:
   * Accurately renders on-screen graphics, lower-third banners, newspaper headlines, and hand-lettered signs directly in the diffusion latent.

## Recommended Generation Parameters

* **Steps**: 20–30 steps (standard diffusion schedule).
* **Sampler / Scheduler**: `euler` / `simple` or `rescaled`.
* **CFG Scale**: 3.5 – 5.0 (natural contrast without oversaturation).
* **Native Resolutions**:
  * 16:9 Landscape: `1280x720` or `1344x768` (ideal for MiniMax H3 starter frames).
  * 9:16 Vertical: `720x1280` or `768x1344` (for vertical shorts).
  * 1:1 Square: `1024x1024` (for social/community stills).

## Prompting Conventions

* **Natural Language Framing**: Describe spatial relationships, textures, lighting, and materials rather than comma-separated tag soup.
* **Material Anchors**: Explicitly specify physical construction (*"a fisherman's jacket of cracked yellow oilskin with brass snaps, a rope-handled wooden crate, wet slate underfoot"*).
* **Lighting & Atmosphere**: Specify practical lighting (*"soft key light from camera left, slight rim lighting separating the subject from a dark backdrop"*).

## VRAM & Hardware Profile

* **Format**: int8 quantized with convolutional rotation (`int8_convrot`).
* **VRAM Footprint**: ~7.3 GB diffusion weights + ~9.3 GB text encoder.
* **Compatibility**: Fits within 16 GB of VRAM (tested on an RTX 4060 Ti) under ComfyUI's `--enable-dynamic-vram` runtime flag. Run `free_memory()` before queueing if switching from MiniMax H3.
