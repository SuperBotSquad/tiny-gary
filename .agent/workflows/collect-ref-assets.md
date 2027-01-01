---
description: Gather, verify and file every reference asset a production needs (characters, locations, props, voices) in SNN Studio, after script approval and before any generation. The operator approves the inventory.
---

# Collect Reference Assets

> **Standalone sub-workflow.** Run this after script approval and before any image or video generation. Gather, verify, and ingest every reference asset the production needs. The operator approves the complete asset set before any generation begins.

---

## Purpose

Before the first start image is generated, every required conditioning asset must be:
1. Identified from the script
2. Located or generated
3. Ingested into SNN Studio with the correct tags
4. Staged in the relevant beat's conditioning slots

This step prevents mid-production blockers ("I don't have a voice ref for this character") and ensures visual/audio continuity before the pipeline starts.

---

## What a Reference Image Is (read this first)

A reference image is an **ingredient**, not a scene. It is a clean picture of **one thing** that gets fed back into the image model so that thing looks the same every time it appears. Start images are then built by combining references: *this* character + *this* prop + in *this* location.

**What they are for:** the image model has no memory. If a character is described in words on every beat, the model invents a slightly different character every time. Feeding it the same reference file on every beat is the only thing that keeps characters, props and locations consistent from one start image to the next.

### The three kinds

| Kind | What the image must be | Must NOT contain |
|------|------------------------|------------------|
| **Character reference** | The whole character, **full body, head to foot**, alone, on a plain neutral background, evenly lit. **One reference per character.** Pose: neutral by default, but if the character is only ever seen one way (a jogger who only jogs), a reference in that pose is fine. | Any location or scenery, any other character, any prop that is not part of the character's permanent design, dramatic scene lighting, cropping that cuts off part of the character. |
| **Prop reference** | The prop **alone**, whole, on a plain neutral background, evenly lit. | Characters, hands holding it, the location it lives in, other props. |
| **Location reference** | The **empty place**: the set as it stands with nobody in it. **One reference per location**, in neutral daylight. Night, fog, weather and time of day are instructions in the start-image prompt, not separate references. | Any character. Any hero prop that has its own reference (if the payphone is a prop, it is not in the location plate). |

### Do not multiply references

The image model can be told about a temporary state. A character who is sick, tired, wet, scorched or frightened in one scene is the **same reference** plus a description in the start-image prompt. A location at night is the **same reference** plus "at night". Making a second reference for a state the model can simply be told about adds work and adds a second file that can drift from the first.

**The exception:** make a second reference when the character's **body or design is really different** and stays that way across many beats, so that words alone will not hold it. Example: a character who is skinny early on and has gained a lot of weight later gets a skinny reference and a heavy reference. Each of those is then used consistently for its part of the story.

A close-up face or headshot can be added **in addition to** the full-body reference when a character has many close-ups. It never replaces the full-body reference.

### The one-file rule

Each character, prop and location has **exactly one approved reference asset** (plus the rare body-change exception above), and **that same Studio asset id** is attached to every beat where it appears. Never regenerate "another one like it" for a later beat, and never use a start image or a finished frame as a stand-in for the reference.

### What is NOT a reference image

- A scene with the character standing in the location. That is a **start image** (or look development).
- A "character sheet" that still has the street, the sky or other characters behind the subject.
- A location plate with the cast already in it.
- A cropped portrait used as the only reference for a character who appears full body.

Images like these can be kept as **look development** (they show the style works) but they fail as references: fed into the model, they drag everything else in the picture along with the subject.

### How to make them

1. **References come first.** Do not generate a scene and derive references from it.
2. One subject per image. Say so in the prompt: plain seamless neutral background, even light, the subject whole with clear margin on every side, nothing else in frame.
3. Pick the shape that fits the subject: tall for a standing figure or a lamp post, wide for a long prop or a location, square for round subjects.
4. When editing from an existing image, name what to **remove**. The edit model keeps the original composition unless told to drop it.
5. Run `qa-image-asset.md` section G on every reference before the operator sees it.
6. **Location references: never mention the characters.** Describing a set as the place where the characters will stand makes the model fill it with them. Describe only the empty place and its fixtures.
7. **Location references: name the style in concrete render terms** (stylised shapes, soft feature-film lighting, exaggerated proportions), not just its name. An empty set drifts toward photoreal more easily than a character does.

---

## Asset Types

| Asset Type | What It Is | Required For |
|------------|-----------|-------------|
| **Character reference** | Full-body image of one character alone on a plain background (see above) | Character consistency in every start image |
| **Prop reference** | One prop alone on a plain background (see above) | Prop consistency in every start image |
| **Character headshot** | Clear front-facing photo of the character's face (in addition to the full-body reference) | MiniMax H3 dual-reference conditioning (facial lock) |
| **Wardrobe reference** | Full-body shot showing complete costume/wardrobe | Wardrobe continuity across beats |
| **Voice reference** | .mp3/.wav clip of the character's speaking voice. For a **new** character this is ripped from the character's first approved MiniMax clip, so it does not exist yet at this stage: see `voice-selection.md` | Audio cloning (MiniMax H3 `ref_audio`, VibeVoice) |
| **Seed image** | Base ComfyUI starting plate (the cast together, or a character sheet) | First frame for all segments |
| **Location reference** | The empty set: the scene environment with no characters and no hero props in it (see above) | Backdrop consistency, art direction grounding |
| **Mood board** | Visual style reference(s) | Art direction for new shows or new episode aesthetics |
| **Prior episode assets** | Assets from previous episodes/beats | Continuity anchoring |

---

## Step-by-Step

### Step 1 — Identify Required Assets from the Script

Go through every beat and list:
- Every **character**, speaking or not (the cat and the jogger count) → needs: full-body character reference; plus a headshot if it has close-ups. If it speaks it also needs a voice ref: an existing character's voice file is collected now; a **new** character's voice is listed as "to be created from its first MiniMax clip" (`voice-selection.md`) and is not a gap
- A character whose **body or design genuinely changes** for a long stretch (skinny / heavy) → a second character reference. A temporary state (sick, tired, scorched) does **not** get its own reference; it goes in the prompt
- Every **prop** that is handled, featured, or appears in more than one beat → needs: prop reference
- Every **distinct scene location** → needs: one empty location reference image (night / day is a prompt instruction, not a second reference)
- Every **new show or new visual style** → needs: mood board
- The **seed image** for the show (the first frame for all generations)

Build a simple inventory table before searching:

```
| Character/Location | Asset Type Needed | Found? | Source |
|--------------------|-------------------|--------|--------|
| [Character A] | headshot | — | — |
| [Character A] | voice ref | — | — |
| [Character B] | headshot | — | — |
| ...
```

---

### Step 2 — Check Existing Asset Sources (in this order)

Search these locations before generating or requesting anything new:

1. **SNN Studio media library** — search `All Studio Media` and `This Project` scopes; filter by character/location name tag
2. **SNN Studio shared library** (`studio.py assets --scope shared`) — character plates, seed images and voice files used across projects. Reference media lives in the Studio, not in local folders. Do not look in ComfyUI's folders: they are outside the agent's root and do not exist on a remote server
3. **Earlier videos of the same show** — in the show's SNN Studio project (`studio.py assets --project <id>`)

Mark each inventory row as found or missing after searching.

---

### Step 3 — A show's standing assets

A show that runs more than once keeps its permanent assets (seed image, voices, bumpers) in its Studio project and lists them in its show brief. Use the brief's list; do not search for them again.

A one-off character has no stock voice. Its voice is created from its first clip (`voice-selection.md`).

---

### Step 4 — Document Gaps

For any required asset not found, record:
- What is missing
- Proposed solution: generate new / request from operator / pull from approved external source
- Any dependency (e.g., "this character voice ref must be generated before Segment 3 can render")

**Do not guess, substitute, or use a "close enough" asset.** A wrong voice reference produces a wrong voice. A missing headshot produces facial drift. Report the gap and wait.

---

### Step 5 — Generate or Acquire Missing Assets

For each gap, propose a solution to the operator. In training mode, do not generate new assets without approval.

Common solutions:
- **Missing headshot:** Generate via `qwen_image_2.1_int8_convrot.safetensors` using character description from script
- **Missing voice ref:** Follow `voice-selection.md`. (VibeVoice copies a voice from a sample. It cannot make one from a description.)
- **Missing location ref:** Generate via `krea2_turbo_fp8_scaled.safetensors` using scene LOOK description
- **Missing wardrobe ref:** Pull from prior episode's assets folder or generate new

---

### Step 6 — Ingest into SNN Studio

For every asset (found or newly generated):

```bash
# Ingest a local file
python .agent/skills/snn_studio/src/studio.py upload "<file>" --project <project_id> \
     --tags <role_tag> --source-type uploaded|stock|generated --notes "<where it came from>"
```

**Role tags to use:**

| Asset Type | Tag |
|------------|-----|
| Character reference (full body, isolated) | `character_ref` |
| Prop reference (isolated) | `prop_ref` |
| Character headshot | `headshot` |
| Full-body wardrobe | `wardrobe_ref` |
| Voice reference | `voice_ref` |
| Seed image | `seed_image` |
| Location reference | `location_ref` |
| Mood board | `mood_board` |
| Intro/outro video | `show_asset` |

---

### Step 7 — Stage Assets in Beat Conditioning Slots

For each beat that uses conditioning assets:
- Open the beat in SNN Studio (Director Deck → Flow View → beat card)
- Add assets to the **Refs (Conditioning)** drawer slots
- Note the slot assignment:
  - `ref_image_0` → `<Picture 1>` (seed image)
  - `ref_image_1` → `<Picture 2>` (character headshot if dual-reference)
  - `ref_audio_0` → `<Audio 1>` (first speaker's voice)
  - `ref_audio_1` → `<Audio 2>` (second speaker's voice)
  - A character with no voice yet: no `ref_audio` assigned — model invents the voice

**Same asset, every beat.** Attach the one approved reference asset for a character, prop or location to every beat it appears in (`studio.py take-add <beatId> --set assetId=<the same id> --set tag=reference`). A beat with the Sun in it points at the Sun's reference file - the same file as every other Sun beat. When a reference is replaced, remove the old one from every beat and attach the new one to every beat; never leave two versions in use.

Add a **director intent note** to each conditioning slot: *"Why is this included?"* (e.g., "Facial lock for the lead — prevents identity drift across shots.")

---

## Human Approval Gate

Present to the operator:
- Complete asset inventory table (all required assets, type, source, SNN Studio asset ID, beat conditioning slot assignment)
- Any gaps and proposed solutions
- Any assets that required new generation (with what was generated and why)

**Do not proceed to start image generation until the operator explicitly approves the asset collection.**
