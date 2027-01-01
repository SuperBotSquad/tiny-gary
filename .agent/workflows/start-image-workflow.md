---
description: Make consistent start images (frame 0 of each clip) with MiniMax H3 Image and multi-reference conditioning, so faces, wardrobe, sets and props hold from beat to beat.
---

# Workflow: Consistent Start Images

A start image is frame 0 of a video clip. This workflow makes consistent 16:9 start images with
**MiniMax H3 Image** and multi-reference conditioning (`<Picture 1>` ... `<Picture N>`), so faces,
wardrobe, sets and props hold from beat to beat.

It prevents the four classic failures:
1. **Character drift:** face, skin tone, hair or wardrobe changing between cuts.
2. **Location mismatch:** architecture, lighting angle or sky shifting between beats.
3. **Prop drift:** props changing shape or material, or vanishing.
4. **Pre-action violations:** characters mid-motion, mouths open, or looking into the lens.

Everything runs from the command line through the skills. Never write a script, and never build
a ComfyUI graph by hand: the graphs are bundled in the comfyui skill. The model, its files and its
settings are in `.agent/skills/comfyui/models/minimax_h3_image.md`.

---

## Steps

### 1. Gather the approved references

Every `<Picture N>` input must be an approved **reference image** (`collect-ref-assets.md`): one
character alone and full body, or one prop alone, or one empty location. Never feed a scene, a
previous start image or a finished frame into a reference slot: the model copies everything in the
picture, not just the part you meant. Use the same reference asset for a given character, prop or
location on every beat. You need each reference's Studio asset id.

### 2. Pick the workflow by the number of references

| References | Workflow |
|---|---|
| 1 | `minimax_h3_image` (field `image`) |
| 2 to 7 | `minimax_h3_image_2ref` ... `minimax_h3_image_7ref` (fields `image1` ... `imageN`; `imageN` is `<Picture N>`) |

Settings come with the workflow (6 steps, CFG 1.0, 2048x1152). Leave them alone unless the model
guide says otherwise. For a different frame use `--override width=... --override height=...`
(multiples of 32). On an unfamiliar machine, first check that it can run:
`python .agent/skills/comfyui/src/tools/model_check.py minimax_h3_image_4ref`.

### 3. Assign the slots

| Slot | Reference | Prompt token | Purpose |
| :--- | :--- | :--- | :--- |
| `image1` | Character A | `<Picture 1>` | Primary speaking character or screen-left subject |
| `image2` | Character B | `<Picture 2>` | Secondary character or screen-right partner |
| `image3` | Character C or a prop | `<Picture 3>` | Additional character, foreground prop or specific asset |
| `image4` | Location / set plate | `<Picture 4>` | The set's architecture and lighting |

With fewer references, drop the unused slots and renumber. Keep the same order on every beat of a video.

### 4. Write the prompt with the formula (section "Prompt formula" below)

### 5. Record the plan, then generate and stage in one command

```bash
S="python .agent/skills/snn_studio/src/studio.py"

$S plan --beat <beatId> --kind start_image --model minimax_h3_image_4ref --seed <n> \
   --inputs <charA>,<charB>,<prop>,<set> --why "<what this frame must show>" --prompt-file - < prompt.txt

$S generate minimax_h3_image_4ref --prompt-file - --seed <n> \
   --input image1=asset:<charA> --input image2=asset:<charB> \
   --input image3=asset:<prop> --input image4=asset:<set> \
   --beat <beatId> --tag start_image --label "Take 1" --plan <planCommentId> \
   --out-dir projects/active/<name>/temp/comfy-out < prompt.txt
```

(`prompt.txt` stands for the prompt piped on stdin. Any way of feeding stdin works, so no scratch
file is needed.) The take lands on the beat unselected and marked `needs_review`, with its full recipe.

### 6. Check the image (QA)

Use `qa-image-asset.md`. Compare the take side by side with every reference:
- every character keeps their face, skin, hair and wardrobe;
- the set matches the plate, and every prop is present, in place and unchanged;
- nobody is mid-motion or has an open mouth, and nobody looks into the lens;
- framing matches the beat's shot.

When the whole set is done, run the glance test (`screenplay-guide.md`): look through the start images
in beat order without reading anything. If the story isn't clear, fix the set before making any video.

Record the verdict on the take. A failed take stays on the beat, marked with what failed:
`studio.py take-update <takeId> --set rating=needs_work --set feedback="<what failed>"`.

### 7. Retakes and small fixes

- **New seed, same prompt** for a random miss. **Tighter prompt** (see the rules below) for a
  repeated miss.
- **Change one detail of an existing start image** (do this instead of a new seed when only one thing
  is wrong): pass the existing start image as `image1` and
  the reference for the detail as `image2` (`minimax_h3_image_2ref`), and tell the model to reproduce
  `<Picture 1>` exactly and change only that detail. This is the one case where a previous start
  image goes into a slot.

---

## Prompt formula

The prompt must bind each identity to its `<Picture N>`. Never describe a character without tying
their features to their slot. Build it in this order:

```
[Style DNA & medium]
Vintage 1950s B-movie sci-fi cinema still, hand-colorized black and white film aesthetic with vivid Technicolor dyes.

[Shot type & environment binding]
Medium two-shot on the sunlit marble asteroid terrace shown in <Picture 4>.

[Character A, bound to its slot]
On screen-left, Character A retains her exact face, azure-blue skin, cyan flipped bob with short bangs, and coral-pink space mini-tunic with standing mandarin collar from <Picture 1>, holding her cup in both hands, smiling warmly toward screen-right.

[Character B, bound to its slot]
On screen-right, Character B retains her exact face, vibrant emerald-green skin, towering sculpted green bouffant, and silver lamé space mini-dress with stiff saucer collar from <Picture 2>.

[Prop persistence & placement]
Beside Character B, the clear atomic glass water carafe from <Picture 3> rests securely on the top surface of the white marble balustrade.

[Pre-action & eyelines]
Both characters are in still, tranquil anticipation before any water is poured. Their eyelines meet across the terrace; nobody looks into the camera lens.

[Background & lighting anchor]
Background matches <Picture 4>: classical balustrades, pink hydrangeas, a giant golden ringed planet in a starry purple sky. Old Hollywood three-point key lighting, authentic 35mm film grain.
```

## The seven rules of continuity

1. **Anchor features explicitly.** Always write "`[Name]` retains their exact `[face / skin color /
   hairstyle / costume]` from `<Picture N>`", so the model copies identity from the reference instead
   of inventing it from the text.
2. **Pre-action, no motion.** A start image is the moment before the clip's action. Never mid-pour,
   mid-step or mid-word. Show a poised, resting state: the vessel *held above* the cup, hands on the
   rail, mouth gently closed.
3. **Ground every prop.** Give it a place: not "a carafe is there", but "the clear glass carafe rests
   on the flat marble surface of the balustrade, six inches left of Character B's hand". Ungrounded props
   float or morph between cuts.
4. **Eyeline discipline.** Characters play to each other, not the audience: "looking screen-left
   toward Character A", "in 3/4 profile looking across the table at Character B". Add "never looking at the
   camera, no direct lens address".
5. **Fully in frame or fully out.** A character cropped at the frame edge often comes back doubled or
   faceless. If they should only be felt in the shot, keep them out of frame and describe their
   effect (light, shadow).
6. **Empty slots invite inventions.** If the set has repeated seats or bays and one should be
   occupied, pass that character's reference as an extra input. Wording alone leaves it empty or
   fills it with the wrong thing.
7. **Show everything the clip will animate, in its starting state.** If five things should be lit and
   one is unlit in the image, the clip will not light it reliably. Count the small states
   (lit / unlit, open / closed).
