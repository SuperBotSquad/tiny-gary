---
description: The standard for every script: beat structure, detail level, how to split a script into beats, and directing advice for MiniMax H3. Read before writing or reviewing a script.
---

# SNN Studio Screenplay & Script Guide

This guide defines the required structure, detail level, and directorial standards for every script beat across all SNN Studio deliverables.

---

## The Core Directorial Law: A Script is a Production Blueprint

A beat's script is **never** just a prompt or a one-line camera note. A script is the master production blueprint used simultaneously by:
1. **The Director:** To gauge pacing, emotional tone, and narrative progression.
2. **The Visual Artists & Model Prompters (ComfyUI / Qwen / MiniMax):** To compose starter plates, camera angles, lighting, and wardrobe continuity.
3. **The Voice Actors & Audio Synthesizers (ElevenLabs):** To direct vocal performance, delivery, cadence, and parenthetical emotion.
4. **The Foley & Music Designers (Envato):** To layer realistic impacts, ambient soundscapes, and synthesizer themes.
5. **The Master Assembly Editor:** To ensure cut-to-cut continuity and seamless transitions.

> **RULE:** "Thin lines" (e.g., just `CAMERA: Wide shot`) are strictly forbidden as the beat's script. If an operator or cast member looks at a beat, they must see the complete scene as it will play on screen.

---

## Canonical 6-Part Beat Structure

Every single beat in SNN Studio must include the following 6 standardized sections:

```text
TIMECODE: [MM:SS.S – MM:SS.S (Xs)] | CAST: [CHARACTER_SLUG]

[SCENE SLUGLINE: EXT./INT. LOCATION - TIME OF DAY - CONTINUITY]

LOOK:
[Exact camera framing, lens choice, character blocking, wardrobe continuity, lighting, environmental backdrop, and art style. Always follow the Frame 1 Anticipation Rule: establish the coiled tension right before the action erupts.]

SOUND:
[Specific Foley effects, footfalls, creature vocalizations, environmental ambience, and musical score cues (analog synth, orchestral swells, or dramatic silence drops).]

DIALOGUE:
CHARACTER NAME
(parenthetical acting/delivery direction)
"Spoken dialogue line."
[Or explicit note: "(No dialogue — raw dinosaur combat SFX)"]

DIRECTOR'S STAGING & ASSEMBLY NOTES:
• Style: [Art direction, linework, color palette]
• Camera: [Motion, pan, tilt, tracking direction]
• Continuity: [Crucial weapon, wound, or character details that must match preceding/following beats]
• Audio / Transition: [Cut cues, J-cuts, L-cuts, or hard cuts]
```

---

## Production Breakdown by Section

### 1. Timecode & Slugline
* **Timecode:** Explicit start, stop, and nominal duration in seconds (e.g., `0:15.0 – 0:22.0 (7.0s)`).
* **Cast Slug:** Matches the canonical character voice profile (e.g., `DORAN_VO`, `UNCLE_BREN`, `ACTION_SFX`, `DR_CHEN`).
* **Scene Heading:** Industry-standard slugline indicating interior/exterior, specific geographic location, time of day, and continuity (e.g., `[EXT. CANYON TRAIL - DAY - MOMENTS LATER]`).

### 2. Visual Staging (`LOOK:`)
* **Framing & Angle:** Extreme Wide, Ground-Level Macro, Dutch-Angle Medium, Over-the-Shoulder, Extreme Close-Up.
* **Character Blocking & Wardrobe:** Specify the exact character state (e.g., *Doran in his sleeveless ragged buckskin tunic, unkempt dark mop of hair, gripping his notched ash walking pole*).
* **Setting & Atmosphere:** Ground the scene in its specific environment (e.g., *towering burnt-orange sandstone monoliths, heat shimmer over red dirt wash, blinding prehistoric sun*).
* **Art Direction Consistency:** Explicitly call out the production aesthetic (e.g., *1980s Ralph Bakshi cel animation, Frank Frazetta pulp fantasy, gouache matte painting, heavy black ink linework*).
* **Frame 1 Anticipation Principle:** Describe the stillness, tension, and leverage *before* impact. Do not prompt mid-strike speed lines or aftermath decay prematurely.

### 3. Foley & Sound Design (`SOUND:`)
* Layer every sound element:
  * **Primary Foley:** Hooves on hardpack, wicker creaking, flint striking slate, knuckles gripping wood.
  * **Creature Audio:** Bone-shattering crunches, guttural roars, defensive hisses, chirps, breathing.
  * **Ambience:** Whistling canyon wind, sudden drops in cicada buzzing, loose scree sliding.
  * **Score:** Analog Moog synth drones, mournful chord progressions, dramatic silence drops 0.5s before an impact.

### 4. Spoken Dialogue & Acting Cues (`DIALOGUE:`)
* All dialogue must include acting parentheticals indicating tone, volume, and breath:
  * `(whispering harsh, raising clenched fist)`
  * `(screaming in raw horror, voice cracking)`
  * `(soft, gentle whisper, holding out palm)`
* If a beat has no spoken words, never leave it blank. Explicitly state the vocal/sound event:
  * `(No dialogue — brutal dinosaur combat SFX and shrieking raptor calls)`
  * `(No dialogue — stunned silence and ragged, shuddering breaths)`

### 5. Director's Staging & Assembly Notes
* **Continuity Anchors:** Call out critical props (e.g., *the ash spear snaps in half; the broken butt with the flint tip must remain in Doran's hands for Beat 15*).
* **Physics & Leverage:** Explicitly document the physical mechanics of the action (e.g., *the 45-degree brace into the bedrock cleft*).
* **Edit Cues:** Direct the post-production cut (e.g., *hold for 0.8s on the glazed eye before cutting to Beat 18 wide shot*).

---

## Canonical Reference Example (from Episode 1)

```text
TIMECODE: 1:36.5 – 1:44.0 (7.5s) | CAST: ACTION_SFX

[EXT. GRANITE MONOLITH BASE - DAY - CONTINUOUS]

LOOK:
Tight, visceral insert shot of Doran's hands and feet. In sheer survival panic, Doran’s hand claws through the red dirt and grips the thick, broken butt-half of Uncle Bren’s heavy ash spear. Spotting a narrow, triangular fissure in the solid granite monolith bedrock behind him, Doran jams the blunt notched butt firmly into the cleft. He digs both bare heels hard against the bedrock, aiming the razor-sharp obsidian spear point upward at exactly 45 degrees. Heavy black ink contours, 1980s Bakshi cel animation, dust particles clinging to skin.

SOUND:
Ash wood jamming violently into rock crevice; heels grinding hard into granite grit; sharp, panicked intake of breath; colossal Allosaurus footsteps shaking the bedrock.

DIALOGUE:
(No dialogue — pure instinctual survival action and ragged breathing)

DIRECTOR'S STAGING & ASSEMBLY NOTES:
• Crucial Tactical Physics: Explicitly show the blunt notched butt locked into the bedrock cleft. The spear points UP at 45° with the razor flint tip facing the descending beast.
• Pacing: High-tension coiled preparation before the climactic impalement in Beat 16.
• Continuity: Spear length must remain exactly half-shaft from the break in Beat 12.
```

---

## Splitting the Script into Beats: One Cut, One Beat, One Start Image

**Strong advice, not a hard rule:** split the script at every camera cut (a new angle, subject or place). Give each shot its own beat and its own start image.

**Why it usually works better:**
* A start image only locks the first shot. After a cut inside a clip, the model invents the rest: faces, wardrobe and sets can drift.
* A retake replaces one shot, without risking the good ones or splicing around a bad one.
* The start images, in order, become a storyboard you can check before spending any render time.

**When to keep several shots in one beat:** MiniMax H3's own camera cuts can work very well. Consider them when:
* the cuts stay with the same characters in the same place, or references hold everything that appears after the cut;
* continuous sound or performance across the cut matters more than exact control of each picture;
* a small surprise in the later shots would not hurt the story.

One continuous shot is always one beat, however long, including a two-character exchange where both are in frame and the timing is the point. When you choose a multi-cut beat, say why in the Director's Notes. If the shot after the cut comes back wrong, split the beat instead of rolling again.

**Short shots:** the model's shortest clip is about 5 seconds. Render a short shot long and trim to the best part.

**The glance test:** a start image is the *first frame* of its clip: it shows what is about to happen, not the action itself. Look through the start images in beat order without reading anything. If you can tell what the story is, the script and the images work. If you can't, fix them before making any video.

---

## Directing MiniMax H3: Longer Beats (Up to 15s) & Camera Cuts Inside a Beat

MiniMax H3 is a state-of-the-art cinematic video engine with capabilities that fundamentally expand how screenplays can be written and staged:

### 1. Extended Beat Lengths (Up to 15 Seconds)
* MiniMax H3 is **not** limited to 3–6 second micro-clips. A single beat can run up to **15 seconds** in full 1080p/24fps.
* **Directorial Impact:** Do not fragment natural dramatic beats into tiny, artificial 4-second snippets. If a moment plays as one continuous shot (e.g. an escalating two-character exchange with both in frame, or a slow stalking shot), write it as a single 10–15s beat. If it needs camera cuts, start from one beat per cut (above).

### 2. Multi-Shot Camera Cuts & Motion Syntax
* MiniMax H3 can execute **multiple distinct camera cuts** within a single rendered video file. Use this when it suits the moment (see "When to keep several shots in one beat").
* **The "Cut vs. Motion" Law:**
  * **Only cut when introducing new visual information:** A new character, a new location, a time jump, or a dramatic reverse angle.
  * **Do NOT use a cut to shift framing slightly:** If the subject remains the same and you just want to get closer, use **camera motion** (`The camera pushes in with small amplitude at slow speed toward...`). Cutting to the same subject from nearly the same angle causes an unnatural jump-cut/slideshow artifact.
* **Cut Syntax:** Anchor cuts to an exact timestamp:
  * `At 00:04.500, the camera cuts to...`
  * `At 00:08.000, the shot transitions to...`
* **Camera Movement Formula:** Always combine **[Type] + [Amplitude] + [Speed]**:
  * *Types:* `push in`, `pull out`, `zoom in/out`, `pan left/right`, `truck left/right`, `tilt up/down`, `tracking shot`, `static shot`, `POV`, `camera shake`.
  * *Amplitude & Speed:* `small amplitude`, `moderate amplitude`, `large amplitude` | `slow speed`, `moderate speed`, `fast speed`.
  * *Example:* `"The camera pushes in with moderate amplitude at slow speed toward Doran's hands..."`

### 3. Model Selection: `ref2va` vs. `fl2va`
* **Use `minimax_h3_ref2va` (Omni-Reference):** When **voice cloning** from an external audio reference (`<Audio 1>`) is required (e.g. matching a recurring character's established voice timbre), or when referencing multiple character sheets (`<Picture 1>`, `<Picture 2>`) across camera cuts to keep recurring cast members visually consistent.
* **Use `minimax_h3_fl2va` (First/Last Frame):** For **keyframe-bounded motion, action sequences, physical impacts, and camera transitions**—including scenes with **native dialogue and lip-sync** where voice timbre is synthesized directly from the prompt rather than cloned from an uploaded audio file. `fl2va` delivers higher raw pixel fidelity and rigid-body collision physics because it interpolates between explicit start and stop keyframes.

### 4. Directorial Advantage: Organic Pacing & Audio Flow
* When they work, multi-cut beats keep natural action momentum and emotional tension.
* Audio stems (dialogue, Foley, synth drones) remain uninterrupted across the internal camera cuts, avoiding abrupt jarring audio cuts between micro-beats.
* Full reference guide: [.agent/skills/comfyui/models/minimax_h3_best_practices.md](.agent/skills/comfyui/models/minimax_h3_best_practices.md)

---

## Database & Studio Ingestion Rules

1. **Both Fields Populated:** Always store the complete, formatted screenplay in both `beat.scriptText` and `beat.directorNotes`, with the `snn_studio` skill: `studio.py beat-update <beatId> --set scriptText=... --set directorNotes=...` (never the database).
2. **Never Mask Content:** Never write a 1-line note into `directorNotes` and leave `scriptText` as the only place with dialogue, as UI filters or exports may prioritize one over the other.
3. **Keep All Beats Synced:** When updating a script, update the project's script document (`projects/active/<name>/script.md`) and every beat in SNN Studio together.

