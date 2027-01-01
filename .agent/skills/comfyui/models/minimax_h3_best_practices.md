# MiniMax H3: Directing & Engineering Best Practices Guide
## Comparative Analysis: `fl2va` vs. `ref2va`

This guide codifies the architectural distinctions, prompt syntax rules, and production selection criteria between the two MiniMax H3 model variants in ComfyUI.

---

## 1. Quick Decision Matrix: Which Model Do I Use?

| Production Scenario | Recommended Model | Primary Reason |
|---|---|---|
| **Voice Cloning (Specific Cloned Actor)** | **`ref2va`** | Ingests an external voice audio file (`<Audio 1>`) to precisely clone timbre, cadence, and vocal identity with synced lip-flap. |
| **Multi-Character Consistency Across Cuts** | **`ref2va`** | Ingests multiple reference images (`<Picture 1>`, `<Picture 2>`) to maintain exact character facial/wardrobe identity across cuts. |
| **Keyframed Dialogue & Acting (Native Voice)** | **`fl2va`** | Delivers native, lip-synced character speech between start/end frames without needing an external audio stem. |
| **Action & Impact Physics** | **`fl2va`** | Superior raw sharpness, rigid body collision fidelity, and zero visual hallucination between keyframes. |
| **Keyframe Transitions (Start $\rightarrow$ Stop)** | **`fl2va`** | Interpolates a smooth, physically coherent camera flight or subject transformation between two explicit images. |
| **B-Roll, Sweeping Vistas & Establishing Shots** | **`fl2va`** | Sharper background detail, landscape rendering, and cleaner camera travel dynamics. |
| **Pure Camera Moves on a Scene** | **`fl2va`** | Tighter control over camera speed, amplitude, and trajectory without character drift. |

---

## 2. Model Deep Dive: `minimax_h3_fl2va` (First/Last-to-Video)

### Architecture & Strengths
* **Core Function:** Synthesizes temporal motion, physics, and synchronized audio between keyframe boundaries (1 image = I2V start frame; 2 images = First-and-Last frame interpolation).
* **Sharpness & Fidelity:** Consistently renders higher baseline visual resolution and edge sharpness than `ref2va` because it is mathematically constrained to start and/or land on provided pixel latents.
* **Audio & Dialogue Capabilities:** Generates native 32 kHz stereo audio in a single pass—including ambient environmental soundscapes, Foley impacts, musical score, and **spoken character dialogue with synced lip movement** via `<d>[English] spoken text </d>`. Voice timbre is synthesized natively from prompt descriptions (e.g., "in a deep raspy whisper").
* **Limitation:** **Does NOT support voice cloning.** It does not accept external audio reference files (`<Audio 1>`). If you need an established actor's exact cloned voice (a recurring character's established voice), use `ref2va`.

### Prompt Syntax for `fl2va`
In `fl2va`, describe the **physical action, spoken dialogue, and camera travel** occurring between the frames:
```text
At 0.00 seconds into the target video, <Picture 1> is fully referenced.
The camera trucks right with moderate amplitude at medium speed.
Uncle Bren shouts a fierce battle cry:
<d>[English] "Hold the ridge! Drive them into the gorge!" </d>
He thrusts the fire-hardened ash spear into the path of the charging beast. The thick shaft bends under immense strain, snapping in half with an explosive fracture as dust billows across the scree.
At 00:06.000, the shot transitions to <Picture 2> as the Allosaurus crashes onto its side.
```

---

## 3. Model Deep Dive: `minimax_h3_ref2va` (Omni-Reference Video)

### Architecture & Strengths
* **Core Function:** Ingests one starting plate (`<Picture 1>`), one or more voice timbre audio tracks (`<Audio 1>`), and up to multiple auxiliary visual references (`<Picture 2>`, `<Picture 3>`, etc.).
* **Voice Cloning & Lip-Sync:** Ingests external reference audio files into its audio conditioning stream to **clone voice timbre, pitch, and vocal identity**, while synthesizing synchronized facial phonemes and mouth movements frame-by-frame.
* **Character Consistency Across Cuts:** Allows bringing in characters who do not exist on Frame 1 by referencing their approved model sheets in subsequent camera cuts.
* **Limitation:** Raw image sharpness can slightly soften over long takes if not prompted with tight stylistic and lighting constraints.

### Prompt Syntax for `ref2va`
`ref2va` requires explicit role assignment and tag binding:
```text
<Audio 1> is the voice timbre reference for Doran.
<Picture 1> is the starting frame: 17yo Doran sitting on the sandstone ledge against the granite monolith.
<Picture 2> is Uncle Bren: 46yo muscular hominid in a fur-trimmed vest.

The camera pushes in with small amplitude at slow speed toward Doran.
Doran wipes sweat from his brow, his jaw tensed in shock.
<d>[English] "That was the first one I killed. I was seventeen." </d>

At 00:07.000, the camera cuts to an over-the-shoulder medium shot of Uncle Bren matching <Picture 2>, looking out over the canyon wash with a grim, stoic expression.
```

---

## 4. Official Camera Motion & Cut Directing Rules

MiniMax H3 responds to structured cinematography grammar:

### Rule 1: The "Cut vs. Motion" Law
* **Only cut when introducing new information:** A new subject, a new location, a time jump, or a dramatic reverse angle.
* **Do NOT use a cut just to shift framing slightly:** If the subject remains the same and you only want a closer look, prompt a **camera movement** (push in). Cutting to the same subject from almost the same angle creates an unnatural "slideshow / jump-cut" artifact.

### Rule 2: Standard Camera Cut Syntax
Always anchor cuts to a single, precise timestamp (never a range):
* `At 00:04.500, the camera cuts to...`
* `At 00:08.000, the shot transitions to...`
* `At 00:11.200, the shot switches to...`

### Rule 3: The 3-Part Camera Movement Formula
Every camera instruction should combine: **[Type] + [Amplitude] + [Speed]**

* **Camera Types:** `push in`, `pull out`, `zoom in`, `zoom out`, `pan left/right`, `truck left/right`, `tilt up/down`, `pedestal up/down`, `arc shot`, `tracking shot`, `static shot`, `POV`, `camera shake`.
* **Amplitudes:** `small amplitude`, `moderate amplitude`, `large amplitude`.
* **Speeds:** `slow speed`, `moderate speed`, `fast speed`.

*Examples:*
* `"The camera pushes in with small amplitude at slow speed toward the Allosaurus's yellow eye."`
* `"The camera tilts up with moderate amplitude at fast speed following the dust cloud."`
* `"The camera tracks left with large amplitude at medium speed alongside the running boy."`

---

## 5. Audio Conditioning Best Practices

1. **Clean Voice Timbre (`ref_audio_0`):**
   * Feed a 5–15 second clean, dry, uncompressed vocal stem (no background music, no reverb, no room echo).
2. **Dialogue Enclosure (`<d>[Language] ... </d>`):**
   * Spoken words must be verbatim inside `<d>[English] ... </d>`.
3. **Soundscape Separation:**
   * Describe ambient audio and Foley separately:
   * *Overall Soundscape:* Desert wind howling through fissures, deep guttural reptilian growl, sharp flint clicking against stone.
   * *Non-diegetic Music:* Analog Moog synthesizer drone fading into total silence.
