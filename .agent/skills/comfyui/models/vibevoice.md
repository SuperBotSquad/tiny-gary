# VibeVoice (`models/vibevoice/`)

## Overview

VibeVoice is a **voice synthesis and zero-shot voice-cloning engine**, running as an accelerated custom node in ComfyUI (`VibeVoice-ComfyUI`, optimized via SageAttention). It generates the foundational character voice references (one clip per character) that condition MiniMax H3's video generation engine.

## Model Files & Storage Locations

Located in the ComfyUI install's `models/vibevoice/` folder:

| Component | Path / Snapshot | Purpose |
|---|---|---|
| **VibeVoice 1.5B (REQUIRED)** | `models--microsoft--VibeVoice-1.5B/` | **Always use this model** — fast and reliable |
| **Qwen 2.5 1.5B** | `models--Qwen--Qwen2.5-1.5B/` | Alignment and speech token processing |
| **Tokenizer** | `tokenizer/` | Audio tokenization and phoneme parsing |

> **HARD RULE:** **NEVER use `VibeVoice-Large`.** Always use **`VibeVoice-1.5B`** for both single-speaker and multi-speaker synthesis. `VibeVoice-Large` is slow and crashes ComfyUI.

## Run it

```bash
python .agent/skills/comfyui/src/tools/generate.py vibevoice_1_5b --prompt "The line to speak. [pause:500] And the next." \
   --input voice1=refs/narrator.wav --seed 42 --out-dir <dir>
```

Fields: `prompt`, `voice1` (required), `seed`, `steps` (20), `cfg_scale` (1.3), `speed` (0.8 to 1.2), `output_prefix`.
The bundled workflow speaks with one voice. Several speakers in one pass has no bundled workflow yet.

## Primary Use Cases

1. **Multi-Speaker Dialogue Generation (`VibeVoiceMultipleSpeakersNode`)**:
   * Supports conversations between up to 4 distinct speakers in a single generation pass.
   * Uses labeled script formatting:
     ```text
     [1]: You said the boat would be here by six.
     [2]: I said the tide would be here by six.
     [1]: That is not the same thing.
     [2]: No. It is not.
     ```
   * Pairs each speaker `[N]` with an independent reference audio sample for zero-shot voice cloning.
   * Always use **`VibeVoice-1.5B`** (never `VibeVoice-Large`).
2. **Character Voice Reference Generation (`VibeVoiceSingleSpeakerNode`)**:
   * Generates single-speaker audio reference clips used as `<Audio 1>`, `<Audio 2>` and so on, one per character.
3. **Supporting Voice Pools**:
   * Generates custom speech samples for supporting characters across various accents, pitch ranges, and pacing.
4. **Pause Control & Natural Cadence**:
   * Supports explicit pause tags like `[pause]` or millisecond pauses `[pause:500]` directly in the script text.

## Integration with MiniMax H3

Once VibeVoice synthesizes a voice sample:
1. Keep the `.mp3` or `.wav` with your project (or in your app's media library). Never copy it into ComfyUI's `input/` folder: that folder is outside the agent's root and does not exist on a remote server.
2. Pass it when the clip is queued: `generate.py minimax_h3_ref2va_voice1 ... --input voice1=<path-to-voice-file>`. The tool uploads it through the API and points the `LoadAudio` node at it.
3. Reference it in the prompt using the `<Audio N>` tag.

## Performance & Hardware

* Uses SageAttention acceleration for near-instant inference.
* Leaves a minimal VRAM footprint (~2–3 GB), making it ideal for running prior to video generation.
