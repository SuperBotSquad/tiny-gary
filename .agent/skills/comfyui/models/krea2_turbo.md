# Krea2 Turbo (`krea2_turbo_fp8_scaled.safetensors`)

## Overview

Krea2 Turbo is a **stylized 8-step text-to-image engine**, tailored for punchy, gritty, high-contrast aesthetics. It pairs with the `krea2_darkbrush.safetensors` style LoRA and the Qwen3VL-4B text encoder.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `krea2_turbo_fp8_scaled.safetensors` | `models/diffusion_models/` |
| **LoRA** | `krea2_darkbrush.safetensors` | `models/loras/` |
| **Text Encoder** | `qwen3vl_4b_fp8_scaled.safetensors` | `models/text_encoders/` |

## Bundled Workflows & Scripts

* **API Workflow**: [`krea2_turbo_t2i.api.json`](../src/workflows/krea2_turbo_t2i.api.json)
* **Metadata**: [`krea2_turbo_t2i.meta.json`](../src/workflows/krea2_turbo_t2i.meta.json)

## Primary Use Cases

1. **Gritty Investigative B-Roll**:
   * Staging high-contrast, noir, or underground scenes for documentary and investigative pieces.
2. **Dramatic Lighting & Stylized Still Shots**:
   * Applying the Darkbrush aesthetic for mood pieces, figures in shadowed corridors, and dramatic title cards.

## Recommended Generation Parameters

* **Steps**: 8 steps.
* **Sampler / Scheduler**: `euler` / `simple`.
* **CFG Scale**: 1.0 – 1.5.
* **LoRA Strength**: 0.6 – 0.8 when `krea2_darkbrush.safetensors` is enabled.

## CLI Usage

```bash
# Plain generation
python .agent/skills/comfyui/src/tools/generate.py krea2_turbo_t2i \
  --prompt "an investigator examining documents under a harsh single desk lamp" \
  --out-dir temp/

# With Darkbrush style LoRA
python .agent/skills/comfyui/src/tools/generate.py krea2_turbo_t2i \
  --prompt "a shadowy informant in a parking garage" \
  --lora --lora-strength 0.8 \
  --out-dir temp/
```

## VRAM & Hardware Profile (Crucial Note)

* **VRAM Bottleneck Warning**: Running the diffusion model + Qwen3VL-4B text encoder + LLM prompt refinement + LoRA simultaneously can exceed 16 GB of VRAM (observed on an RTX 4060 Ti).
* **Rule**: Keep prompt refinement OFF (`--refine-prompt` disabled). Turn on LoRA only when needed, and always pass `--free-memory-first` when calling `generate.py`.
