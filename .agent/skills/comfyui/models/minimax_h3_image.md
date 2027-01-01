# MiniMax-H3-Image (`minimax_h3_image_pruned_int8_convrot.safetensors`)

## Overview

**MiniMax-H3-Image** is a 33.1B parameter open-weights Diffusion Transformer (DiT) text-to-image and multi-reference image-editing model. It uses **6-step PDD (Predictor-Corrector / Flow Matching)** sampling calibrated strictly for `CFG = 1.0`. 

Its greatest strength is **multi-reference conditioning**: you can feed up to 16 reference images into the model, designated in the prompt as `<Picture 1>`, `<Picture 2>`, `<Picture 3>`, etc. The vision-language text encoder (Qwen3-VL-32B) and image VAE anchor the entire visual world — set architecture, furniture surfaces, character facial features, and specific prop objects — ensuring flawless shot-to-shot continuity across multi-scene productions.

---

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model (DiT)** | `minimax_h3_image_pruned_int8_convrot.safetensors` (~19.54 GB) | `models/diffusion_models/` |
| **Text Encoder** | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` (14.61 GB) | `models/text_encoders/` |
| **Image VAE** | `minimax_h3_image_vae_fp16.safetensors` (1.09 GB) | `models/vae/` |

---

## Primary Use Cases

1. **Master Establishing & World Grounding**:
   * Establishing the complete physical geography (room walls, windows, furniture planes, and prop stations) before action starts.
2. **Shot-to-Shot Character & Prop Continuity**:
   * Pushing in from a wide master establishing shot to medium angles, three-quarter bench views, or tight macros while keeping props in their permanent physical stations (e.g. boiling kettle on the hearth station remains visible and simmering during ingredient prep).
3. **Precision Multi-Object Composition**:
   * Composing scenes with multiple specific reference items (e.g., `<Picture 1>` = room master, `<Picture 2>` = hero character likeness, `<Picture 3>` = specific stoneware mortar bowl).
4. **Frame 0 Video Start/Stop Image Generation**:
   * Generating immaculate, artifact-free starting and ending keyframes for `fl2va` or `i2v` video models without human fingers, floating objects, or mid-motion blur.

---

## ComfyUI Node Graph Wiring (API Format)

```json
{
  "1": {
    "class_type": "UNETLoader",
    "inputs": {
      "unet_name": "minimax_h3_image_pruned_int8_convrot.safetensors",
      "weight_dtype": "default"
    }
  },
  "2": {
    "class_type": "CLIPLoader",
    "inputs": {
      "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
      "type": "minimax",
      "device": "default"
    }
  },
  "3": {
    "class_type": "VAELoader",
    "inputs": {
      "vae_name": "minimax_h3_image_vae_fp16.safetensors"
    }
  },
  "11": {
    "class_type": "LoadImage",
    "inputs": {"image": "master_anchor.png", "upload": "image"}
  },
  "12": {
    "class_type": "LoadImage",
    "inputs": {"image": "character_portrait.png", "upload": "image"}
  },
  "4": {
    "class_type": "MiniMaxH3ImageConditioning",
    "inputs": {
      "clip": ["2", 0],
      "vae": ["3", 0],
      "prompt": "Inside the morning room from <Picture 1>, <Picture 2> sits at the table...",
      "width": 2048,
      "height": 1152,
      "images.image_1": ["11", 0],
      "images.image_2": ["12", 0]
    }
  },
  "5": {
    "class_type": "ConditioningZeroOut",
    "inputs": {"conditioning": ["4", 0]}
  },
  "6": {
    "class_type": "KSampler",
    "inputs": {
      "model": ["1", 0],
      "positive": ["4", 0],
      "negative": ["5", 0],
      "latent_image": ["4", 1],
      "seed": 910101,
      "steps": 6,
      "cfg": 1.0,
      "sampler_name": "euler",
      "scheduler": "simple",
      "denoise": 1.0
    }
  },
  "7": {
    "class_type": "VAEDecode",
    "inputs": {"samples": ["6", 0], "vae": ["3", 0]}
  },
  "8": {
    "class_type": "SaveImage",
    "inputs": {"filename_prefix": "minimax_render", "images": ["7", 0]}
  }
}
```

### Critical Implementation Rules:

1. **Autogrow Input Syntax in API Graphs**:
   * The `MiniMaxH3ImageConditioning` node uses ComfyUI's `COMFY_AUTOGROW_V3` format. In the flat API graph JSON, reference images **must** be keyed as `"images.image_1"`, `"images.image_2"`, etc. Passing bare `"image_1"` causes `TypeError: MiniMaxH3ImageConditioning.execute() got an unexpected keyword argument 'image_1'`.
2. **VAE Connection is Mandatory for Latent Anchoring**:
   * Connect `VAELoader` output into the optional `vae` input on `MiniMaxH3ImageConditioning`. Without it, pictures only condition the Qwen text encoder. With it, the images are encoded as spatial reference latents injected into the DiT.
3. **6 Steps PDD & CFG 1.0 Only**:
   * `steps: 6`, `cfg: 1.0`, `sampler_name: "euler"`, `scheduler: "simple"`. Do NOT use negative prompts or CFG > 1.0 (PDD flow matching is tuned strictly at CFG 1.0). Use `ConditioningZeroOut` for the negative input.
4. **Resolution**:
   * Must be a multiple of **32px** (e.g. `2048x1152` for 16:9, `2048x2048` for 1:1, or `2688x1536`).

---

## Production Continuity Methodology (Learned Best Practices)

1. **Master Table Coordinate System**:
   * Always render a **Master Establishing Shot (shot 01)** first. Establish a solid furniture surface (e.g. a low dark-wood tea table), the room walls, windows, and distinct zones (e.g. Hearth station on the left, Prep station on the right).
   * Feed that Master Establishing Shot as `<Picture 1>` for every single subsequent shot.
2. **Eliminating the "Vanishing Prop" Problem**:
   * When cutting between shots, keep active props in their physical stations. For example, if a kettle was boiled on the left hearth station, subsequent prep shots (measuring, grinding) must keep the kettle visibly simmering over its flame in the background on the left.
3. **Physical Interaction vs. Floating Props**:
   * For lifting or manipulating props (e.g. pouring from a heavy kettle), explicitly describe both paws/hands physically and securely gripping the handle and vessel body. The model adheres strictly to multi-reference spatial constraints and eliminates telekinesis/floating artifacts.
4. **Frame 0 Anticipation**:
   * Start Images for video clips must represent the breath *before* action occurs (e.g. water tumbler held upright poised directly above the kettle mouth *before* tipping to pour, or eyes peacefully closed before a fly lands).

