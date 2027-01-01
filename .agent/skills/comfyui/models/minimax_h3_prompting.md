# MiniMax H3 Reference-to-Video: Prompt Format and Fixes

The required format for prompts when using MiniMax H3 ReferenceToVideo (`ref2video`, Node 136) in ComfyUI with a starter image, a voice reference audio file, and specific dialogue lines. It applies to any character in any style.

---

## 🎯 1. The 3-Block Prompt Format

Prompts MUST be structured into exactly **3 clean blocks** separated by double newlines (`\n\n`). Do NOT add extra meta-instruction paragraphs, prompt engineering boilerplate, or negative directive walls.

```text
<Audio 1> is the voice timbre reference for [Character Name]. <Picture 1> is [image_filename]: [short 1-sentence character and backdrop description matching reference image].

[Shot 1] Wide medium shot of [Character Name] (S1) standing in [location] speaking: <d>[English] Spoken dialogue sentence 1 here.</d> [Shot 2] Hard camera jump cut to extreme tight close-up of [Character Name] (S1) cocking head 30 degrees: <d>[English] Spoken dialogue sentence 2 here.</d>

overall_soundscape: [Short 1-sentence soundscape description].
```

---

## 🎥 2. Enforcing Hard Camera Cuts Between Sentences

To force MiniMax H3 to execute an unmissable, hard camera cut transition between spoken sentences (rather than smoothing into a continuous camera move):

1. **High-Contrast Framing**: Pair contrasting shot framing levels (e.g. `[Shot 1] Wide medium shot of [Character] (S1)...` followed immediately by `[Shot 2] Hard camera jump cut to extreme tight close-up of [Character] (S1)...`).
2. **Explicit Cut Trigger**: Use the phrase `Hard camera jump cut to extreme tight close-up of ...` immediately following the closing sentence tag `</d>`.
3. **Dialogue Sentence Tagging**: Every spoken sentence MUST be wrapped in `<d>[English] Spoken sentence here.</d>` under its respective `[Shot X]` header.

---

## 🛑 3. Soundscape & Shot Keyword Safety Rules

1. 🚫 **SOUNDSCAPE WORDS SUMMON WHAT THEY NAME**: A soundscape such as `"Press conference room ambience"` or `"Stadium press box"` makes MiniMax H3 add the people and objects that belong to that place (crowds, glasses, microphones). Describe only the sound of the scene that is actually on screen (e.g., `"Quiet room tone"`, `"Film room projector hum"`).
2. 🚫 **NAME THE CHARACTER THE SAME WAY IN EVERY SHOT**: Every `[Shot X]` header MUST repeat the character's name, its speaker tag, and the one or two words that say what kind of character it is (its medium or build), so the model keeps the same character and style across multi-shot cuts.
3. 🚫 **NO VISUAL DIVERGENCE**: In the `<Picture 1>` header line, ONLY describe features that exist in the reference image file. Never describe added glasses, microphones, flags, or curtains that are absent from the reference image.

---

## 🗣️ 4. Preventing Closed-Lip "Murmuring"

If a character's mouth is closed in the reference image, the model tends to keep it closed during speech.

1. **Describe the mouth movement physically in every spoken shot.** Say what the mouth and jaw do as the character speaks, in terms that suit how the character is built.
2. **Never Rely on Abstract Attitude**: Prompts like `"leaning forward with cynical intensity"` animate body lean while leaving the mouth shut. Always pair emotion with a physical description of the speech.
3. **Explicit Closed-Mouth Hold**: When a shot should end in silence, say so: the character closes its mouth and holds still for a stated time.
