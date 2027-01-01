---
description: Inspect every generated image against a checklist and regenerate failures (up to 3 times) before the operator sees it.
---

# QA: Image Asset Inspection Protocol

> **Standalone sub-workflow.** Run this on every generated image. The agent inspects, identifies failures, and regenerates — up to 3 regenerations — before the image is ever shown to the operator. The operator only sees images that have passed all checks.

---

## Who Runs This

- **Primary:** The agent runs this on every generated image immediately after it comes back from ComfyUI. The agent also handles all regenerations.
- **Optional second-model review:** A second model can run this protocol cold. It needs: the image file + the beat's LOOK description + show art direction spec + image type (start / stop / reference) + this file. It returns a list of failures — the agent (or the calling agent) is responsible for fixing them by regenerating.

---

## The QA Loop

```
Generate image
  → Run all checks below
  → Any FAIL found?
      YES → Identify the specific issue → Revise the generation prompt → Regenerate → Re-run checks
            (up to 3 regenerations per image)
      NO  → Image passes QA → Stage in SNN Studio → Present to operator
  → Still failing after 3 regenerations?
      → Escalate to operator: show all 3 attempts, explain what failed and why,
        propose a prompt direction or ask for creative input
```

**3-regeneration limit:** The agent may regenerate an image up to 3 times. If it still fails on the third regeneration, escalate. Never present a failing image as passing.

---

## Internal Fix Log (tracked internally — not shown to operator unless escalating)

```
Attempt 1: Frame 1 violation — sword arm mid-swing. Fix: rewrote LOOK to show sword raised overhead, body coiled.
Attempt 2: Wardrobe mismatch — character in blue jacket, should be red. Fix: added "crimson leather jacket" explicitly.
Attempt 3: PASS. Staged in SNN Studio.
```

---

## Checklist

### A. Frame 1 Anticipation Rule (Start Images ONLY)

A start image is Frame 0/Frame 1. The video model animates *from* this state. If the action has already happened, there is nowhere to animate to.

- [ ] Character is in a **coiled, wound-up, anticipatory** state — NOT mid-action
- [ ] No motion blur or speed lines present anywhere in the image
- [ ] No collision, impact, deformation, or aftermath visible
- [ ] The character's pose implies imminent, specific motion — coiled tension is readable
- [ ] Anatomy is intact and clean — no smearing or distortion from implied speed
- [ ] There is compositional space for the expected motion to occur

**Examples:**
- ✅ Tail coiled tight, weight shifted to rear foot, locked on approaching target
- ✅ Heel dug into bedrock, spear braced at 45°, tracking the charging beast
- ✅ Speaker leaning in, breath drawn, mouth just parting, eyes on the listener
- ❌ Tail already mid-swing through the opponent
- ❌ Characters already grappling in a tangle of limbs

**Fix:** Rewrite the prompt to remove all mid-action language. Describe the wind-up, the aim, the brace — not the strike. Regenerate.

---

### B. Frame N Resolution Rule (Stop Images ONLY)

A stop image is the last frame — the settled endpoint the model interpolates toward.

- [ ] Character/scene shows the **settled, stable aftermath** state
- [ ] Physical state is logically consistent with the scripted action result
- [ ] Environment reflects the result (damage, displacement, repositioning as scripted)
- [ ] Clear, stable final pose — no mid-motion blur or speed lines
- [ ] Continuity with start image: same character, same environment, logical physical endpoint

**Fix:** Rewrite the prompt to describe the resting endpoint, not the motion. Regenerate.

---

### C. Composition & Readability

- [ ] Primary subject is **clearly identifiable** — not obscured, awkwardly cropped, or lost in background
- [ ] Framing matches the scripted shot type:
  - Wide = full environment and body visible with context
  - Medium = approximately chest-up with immediate surroundings
  - Close-up = face/hands/detail fill the frame
- [ ] No unintended visual clutter that could confuse the video model
- [ ] Background/environment matches the scripted scene location
- [ ] **Fixture counts and what shows through openings:** small architectural accents (lights, sconces, hardware) are not duplicated, and what shows through open doorways, windows and glass matches the scripted time of day (an interior doorway can bleed bright daylight, or a phantom closed door, behind the threshold)
- [ ] **Small light sources stay small.** A "tiny spark" or "ember" is often drawn as a moon-sized glowing ball. State its size against a familiar object, and say there is no moon or sun in the sky
- [ ] Adequate compositional space for the expected motion (don't frame subject at extreme edge if they'll be moving into the frame)
- [ ] Image reads clearly at a glance — a viewer knows immediately what they are looking at

**Fix:** Adjust prompt framing language. Specify shot type explicitly. Remove background complexity. Regenerate. If the framing and the subject already match and only a duplicated fixture or a backdrop bleed is wrong, fix that one detail with a targeted edit (`minimax_h3_image`, new seed) instead of regenerating from scratch.

---

### D. Character & Identity Continuity (MANDATORY GATE)

- [ ] **Step 2 Reference Match:** If the character was established in Step 2, does the generated face match the approved Step 2 reference plate (`char_*_ref.png`)?
  - Eye shape, bone structure, nose, facial hair, skin tone, and age must visibly match the reference plate.
  - Generating an established character using text-only prompts without wiring the Step 2 reference asset into ComfyUI is a **HARD FAIL**.
- [ ] **Body Plan Match (count the parts):** Put the image next to the reference and count what the character is built from: limbs, hands, wings, tails, antennae, eyes, ears, and anything else that comes in a number. Every count must match the reference. A part the reference does not have (extra legs, a second pair of arms, feet on a character designed without them) is a **HARD FAIL**, even when the image looks better with it. This matters most for non-human and stylized characters, where the model fills in "missing" anatomy on its own.
- [ ] **Wardrobe Continuity:** Wardrobe matches the approved Step 2 reference asset and the beat's LOOK description.
- [ ] **Cross-Beat Actor Consistency:** The character must undeniably be the same person across all beats in the commercial/show.
- [ ] **Specific Props:** Hero props called out in the script are present and correctly rendered.

**A mismatch against the reference is never a note.** Do not select the image with a remark such as "minor, accepted". Whatever is in a start image is in every frame of the clip made from it, and a clip costs far more to redo than an image. Fail it here.

**Fix for a body plan mismatch:** State the count in the prompt in plain words (what the character has, and what it does not have), and choose a framing that does not invite the missing part (for a character with no legs, do not ask for a seated pose). Regenerate.

**Fix:** If the character's facial identity or wardrobe drifts from the Step 2 reference plate, do NOT attempt text-only prompt tweaks. Wire the approved Step 2 reference image into ComfyUI using `qwen_image_edit` or `qwen_image_edit_plus` as an image input tensor. Regenerate.

---

### E. Style & Aesthetic Fidelity

- [ ] Art direction matches the **style chosen for the piece**: the show brief's art direction if there is one, otherwise the style agreed with the operator
- [ ] Linework, color palette, materials and rendering style match the established look
- [ ] No unintentional drift toward another style (for example toward photorealism in a stylized piece, or the reverse)
- [ ] Lighting matches the scripted time of day and environment
- [ ] Image feels tonally consistent with the rest of the piece
- [ ] **Night scenes built from a daylight location reference are actually dark.** Close shots of a wall or small detail often come back lit as daytime. Open the prompt with the darkness and its single light source, and repeat it at the end

**Fix:** Reinforce the style's own keywords in the prompt (medium, materials, rendering). Add negative prompt terms if model supports it. Regenerate.

---

### F. Generation Quality

- [ ] No significant generation artifacts (smearing, corrupted regions, glitch patterns)
- [ ] Anatomy is coherent — no extra limbs, fused body parts, impossible geometry
- [ ] Faces are legible and recognizable (match reference if reference images used)
- [ ] Any text in image is either fully legible and correct, or acceptably illegible hand-drawn style — never half-legible garbled AI text
- [ ] Image resolution sufficient for use as a conditioning plate (minimum 512px shortest side; 1080p preferred)
- [ ] No model watermarks bleeding into the image
- [ ] **Large plain surfaces are clean.** A big blank wall can gain pseudo-writing. Say "no drawings, no scribbles, no marks, no writing"

**Fix:** Adjust prompt to reduce model confusion in the problem area. Try a different seed. Use a different/stronger model if quality is consistently poor. Regenerate.

---

### G. Reference Asset Checks (Reference Images ONLY)

A reference image is an ingredient fed back into the model to keep one thing consistent. It is not a scene. The full definition is in `collect-ref-assets.md` ("What a Reference Image Is"). **Any single FAIL below fails the image as a reference**, however good it looks.

**All references:**
- [ ] **One subject only.** The image conveys exactly one conditioning signal. Nothing else in frame that the model could copy.
- [ ] Sharp, evenly lit, not blurry, not heavily filtered, not low-contrast. No dramatic scene lighting that would be baked into every later image.
- [ ] Matches the approved design (shape, colours, materials, style).

**Character reference:**
- [ ] The **whole character, full body**, head to foot (or top to base), nothing cropped off, clear margin on every side
- [ ] **Alone**: no other character, no location or scenery, no prop that is not part of its permanent design
- [ ] Plain neutral background
- [ ] Neutral pose and expression by default. A character only ever seen one way (a jogger who only jogs) may be referenced in that pose
- [ ] **One reference per character.** A temporary state (sick, tired, scorched) is described in the start-image prompt, not given its own reference. A second reference exists only where the body or design genuinely changes for a long stretch (skinny / heavy)
- A headshot may exist as an extra, with clean face fill and eyes and mouth clearly visible. It does not replace the full-body reference.

**Prop reference:**
- [ ] The prop **alone and whole** on a plain neutral background
- [ ] No character, no hand holding it, no location, no other prop

**Location reference:**
- [ ] The **empty set**: no characters anywhere in it
- [ ] No hero prop that has its own prop reference
- [ ] Enough of the environment to establish geometry, tone and colour palette
- [ ] **A seat or surface a character must use reads as what it is.** Could the character sit on it, stand on it, hold it? A bench described only by its materials can come back as a bed. Name its parts and its function in plain nouns ("a flat plank seat on two upright legs, with a backrest: clearly a bench to sit on, not a bed")
- [ ] **One reference per location**, in neutral daylight. Night, fog and weather are prompt instructions, not separate references

**Automatic FAIL as a reference** (keep as look development if it is useful, but do not attach it to a beat as a reference):
- A scene with the character standing in the location
- A "sheet" that still shows the street, sky, or other characters behind the subject
- A location plate with cast or hero props in it

**Fix:** Regenerate as a single isolated subject. When editing from an existing image, tell the model what to remove; it keeps the original composition unless told to drop it.

---

## Escalation (after 3 regenerations)

If an image still fails after 3 regeneration attempts:
- Stop. Do not stage or present the failing image.
- Escalate to operator with:
  1. All 3 generated images (or file paths)
  2. What specifically failed in each attempt
  3. What prompt changes were tried each time
  4. A proposed next direction (different model, different approach, operator provides a reference image, etc.)
