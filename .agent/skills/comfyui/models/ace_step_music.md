# ACE Step 1.5 Turbo (`ace_step_1.5_turbo_aio.safetensors`)

## Overview

ACE Step 1.5 Turbo All-In-One (AIO) is a **strong choice for Music Generation, Audio Stingers, and Background Tracks**. Engineered for rapid music synthesis, it packages the DiT generation architecture, text conditioning, and instrument arrangement into a consolidated ~10GB checkpoint. It generates stylized musical beds, dramatic news intro/outro music, bumper stingers, and ambient background scores directly from genre and instrumentation prompts.

## Model Files & Storage Locations

| Component | Filename | Path in ComfyUI |
|---|---|---|
| **Checkpoint** | `ace_step_1.5_turbo_aio.safetensors` (~10 GB) | `models/checkpoints/` |
| **Audio VAE** | `ace_1.5_vae.safetensors` (~337 MB) | `models/vae/` |

## Primary Use Cases

1. **Theme Stingers & Bumpers**:
   * Producing short themes for intro sequences, breaks, and transitions.
2. **Dynamic Background Music Beds**:
   * Generating subtle, low-intensity tension beds, upbeat parody melodies, or dramatic investigative violin motifs to run beneath narrative voiceover.
3. **Short-Form Audio Hooks**:
   * Punchy 15–30 second rhythmic beats engineered to loop seamlessly for YouTube Shorts and TikTok shorts.

## Prompting Conventions & Parameters

* **Genre & Instrument Specifics**:
  Explicitly call out the arrangement, tempo (BPM), mood, and lead instruments:
  ```text
  fast-paced orchestral title theme, brass fanfare, urgent timpani rolls, subtle snare drum cadence, high production fidelity, 128 BPM
  ```
* **Mood Tags**:
  `urgent`, `investigative`, `satirical`, `melodramatic`, `playful`, `deadpan orchestral`.
* **Duration**:
  Set duration in seconds (typically `15s` for intro/outro stingers, `30s`–`60s` for background score stems).

## Production Guidelines

* **Voice Ducking**: When a music bed sits under dialogue, normalize it and duck it (-18dB to -24dB) relative to the spoken lines.
* **Separation of Concerns**: Use ACE Step for musical compositions and beds; use a sound-effects library for literal foley, rustling paper, studio coughs, and microphone thumps.

## VRAM & Hardware Profile

* **Checkpoint Size**: ~10 GB.
* **VRAM Usage**: Moderate (~8–10 GB peak). Runs cleanly on a 16 GB GPU (tested on an RTX 4060 Ti).
* **Generation Speed**: Very fast (~10–20 seconds for a full 30-second audio track).
