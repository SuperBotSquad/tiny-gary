# MiniMax Music 3 (`minimax_music3_dit_fp16.safetensors`)

## Overview

MiniMax Music 3 is a **cinematic DiT (Diffusion Transformer) music generation engine**. Dedicated to high-fidelity, long-form musical compositions and cinematic score production, it offers nuanced instrumental arrangement, harmonic layering, and prompt-driven musical structure.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Diffusion Model** | `minimax_music3_dit_fp16.safetensors` (~4.9 GB) | `models/diffusion_models/` |
| **Text Encoder** | `minimax_music3_text_encoder_pruned_int8_convrot.safetensors` (~9.2 GB) | `models/text_encoders/` |
| **Audio VAE** | `minimax_music3_dav.safetensors` (~216 MB) | `models/vae/` |

*(Note: There is also a `.corrupt-20260923` backup artifact on disk from prior testing; ensure ComfyUI workflows reference the clean `minimax_music3_dit_fp16.safetensors` file).*

## Primary Use Cases

1. **Full Cinematic Documentary Scores**:
   * Long-form audio for 5–7 minute pieces requiring evolving movements (intro → tension build → dramatic reveal → deadpan resolution).
2. **Complex Multi-Instrument Arrangements**:
   * Rich orchestral movements, jazz quartets, or retro synthwave scores where intricate melodic phrasing is required.

## Prompting Conventions

* **Structure-Based Prompting**: Specify intro, verse/movement, and climax elements in the description:
  ```text
  [Style: Cinematic neo-noir mystery] Dark cello motif over muted upright piano, walking upright bass, gentle brushes on snare drum, slow building tension, subtle strings crescendo, 90 BPM.
  ```

## Hardware Profile

* **Total Weight Footprint**: ~14.3 GB (Diffusion DiT + Text Encoder).
* **VRAM Profile**: Comfortably supported via dynamic offloading on a 16 GB GPU (tested on an RTX 4060 Ti).
