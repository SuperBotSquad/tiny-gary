# FLUX.1 Schnell (`flux1-schnell-fp8.safetensors`)

## Overview

FLUX.1 Schnell is an **ultra-fast draft and concept engine for rapid text-to-image generation**. Distilled down to a 4-step sampling trajectory, it delivers remarkable photorealism, detailed text comprehension, and rapid turnarounds for testing visual concepts, framing ideas, and mockups before committing to heavier render pipelines.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Checkpoint** | `flux1-schnell-fp8.safetensors` | `models/checkpoints/` |
| **Text Encoder** | `umt5_xxl_fp8_e4m3fn_scaled.safetensors` *(embedded or loaded via text_encoders)* | `models/text_encoders/` |
| **VAE** | `flux2-vae_small.safetensors` *(or embedded FLUX VAE)* | `models/vae/` |

## Bundled Workflows & Scripts

* **API Workflow**: [`flux_schnell.api.json`](../src/workflows/flux_schnell.api.json)
* **Metadata**: [`flux_schnell.meta.json`](../src/workflows/flux_schnell.meta.json)

## Primary Use Cases

1. **Rapid Pre-Production Concepting**:
   * Quick-testing background stage ideas (e.g., interiors, street corners, landscapes) in under 5 seconds.
2. **Storyboard Drafts**:
   * Producing initial composition sketches and lighting studies for any scene before committing to a slower model.
3. **Emergency High-Speed Fallback**:
   * Instant image generation when turnaround time is critical and an 8-to-30 step generation would delay production.

## Recommended Generation Parameters

* **Steps**: 4 steps (do not exceed 4; distilled model degrades at higher step counts).
* **Sampler / Scheduler**: `euler` / `simple` or `sgm_uniform`.
* **CFG Scale**: 1.0 (CFG must remain 1.0; Schnell uses guidance distillation).
* **Dimensions**: `1024x1024` (Square), `1280x720` (16:9 Landscape), or `720x1280` (9:16 Vertical).

## CLI Usage

```bash
python .agent/skills/comfyui/src/tools/generate.py flux_schnell \
  --prompt "a courier on a bicycle crossing a rainy city square at dusk, warm shop-window lighting" \
  --seed 42 \
  --out-dir temp/
```

## VRAM & Hardware Profile

* **Format**: fp8 quantized weights (~17.2 GB checkpoint).
* **VRAM Footprint**: Loaded into VRAM dynamically via ComfyUI's DynamicVRAM loader.
* **Compatibility**: Highly reliable on 16GB cards. Always execute `cu.free_memory()` if switching between FLUX and MiniMax H3.
