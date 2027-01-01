# Kromoss Turbo (`kromoss_int8_convrot.safetensors`)

## Overview

Kromoss Turbo (part of the MOSS-Image family) is a **specialized engine for Spatial Layout Control, Typography / Title Text, and Surgical Image Editing**. Running with an 8-step DMD2 Turbo LoRA and the Qwen 3.5 9B text encoder, Kromoss natively interprets structured JSON layout specifications, placing characters, props, and legible text banners at exact bounding-box coordinates on the canvas.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `kromoss_int8_convrot.safetensors` | `models/diffusion_models/` |
| **LoRA** | `8-steps-dmd2-lora.safetensors` | `models/loras/` |
| **Text Encoder** | `qwen3.5_9b_int8_convrot.safetensors` | `models/text_encoders/` |
| **VAE** | `qwen_image_2.1_vae_bf16.safetensors` | `models/vae/` |

## Bundled Workflows & Scripts

* **API Workflow**: [`kromoss_turbo.api.json`](../src/workflows/kromoss_turbo.api.json)
* **Metadata**: [`kromoss_turbo.meta.json`](../src/workflows/kromoss_turbo.meta.json)
* **Dedicated Layout Editor CLI**: [`moss_edit.py`](../src/tools/moss_edit.py)

## Primary Use Cases

1. **Precision Staging via JSON Layouts**:
   * Lock down exact positions for each character (for example one on the left, one on the right) without drift.
   * Place props, signs, background screens, and graphics into exact pixel regions.
2. **Surgical Image Editing**:
   * Change one element in a scene (e.g., add a hat to a character, swap a prop, or rewrite on-screen text) while leaving the rest of the composition intact.
3. **High-Legibility Graphics & Lower-Thirds**:
   * Renders exact strings on title cards and lower-third straps (e.g., `"CHAPTER ONE: THE HARBOUR"`).

## Coordinate Space & Layout Format

Kromoss uses a centralized coordinate space (`abs_centralized`) with `yxyx` format on a 1024x1024 canvas (coordinates range from `-512` to `+512` with `(0, 0)` at the center):
* `bbox: [ymin, xmin, ymax, xmax]`

### Example JSON Layout Payload:

```json
{
  "summary": {"caption": "A radio studio at night with wood-panelled walls and warm lamp lighting."},
  "items": [
    {
      "label": "character",
      "caption": "A late-night radio host in a grey cardigan and round glasses, seated, leaning toward the microphone.",
      "bbox": [-220, -420, 280, 50]
    },
    {
      "label": "object",
      "caption": "A vintage broadcast microphone with call letters on a metal plate.",
      "bbox": [50, -80, 300, 120]
    },
    {
      "label": "text",
      "caption": "High-contrast yellow lower-third strap across the bottom.",
      "text": "ON AIR: THE MIDNIGHT HOUR",
      "bbox": [340, -480, 470, 480]
    }
  ],
  "bbox_coord_space": "abs_centralized",
  "bbox_format": "yxyx"
}
```

## Recommended Generation Parameters

* **Steps**: 8 steps (enforced by the DMD2 Turbo LoRA).
* **Sampler / Scheduler**: `euler` / `simple`.
* **CFG Scale**: 1.0 (do not increase CFG when using DMD2 distillation).
* **Dimensions**: `1024x1024`.

## CLI Usage

```bash
# Standard text-to-image prompt:
python .agent/skills/comfyui/src/tools/generate.py kromoss_turbo \
  --prompt "a lighthouse keeper reading by lamplight at a wooden desk" --seed 42 --out-dir temp/

# JSON layout execution via moss_edit:
python .agent/skills/comfyui/src/tools/moss_edit.py demo --seed 42 --out-dir temp/
```

## VRAM & Hardware Profile

* **Format**: int8 convrot quantization (~5.4 GB diffusion checkpoint + ~9.7 GB text encoder).
* **VRAM Footprint**: ~15 GB peak during generation.
* **Compatibility**: Comfortably runs on a 16 GB GPU (tested on an RTX 4060 Ti). Fast execution (~8–12 seconds per 8-step render).
