---
description: Inspect every script draft against a checklist and revise (up to 3 passes) before the operator sees it.
---

# QA: Script Inspection Protocol

> **Standalone sub-workflow.** Run this after every script draft. The agent finds issues and fixes them — up to 3 revision passes — before the script is ever shown to the operator. The operator only sees a script that has passed all checks.

---

## Who Runs This

- **Primary:** The agent runs this immediately after drafting any script. The agent also fixes any failures found.
- **Optional second-model review:** A second model can run this protocol cold. It needs: the script text + show identifier + this file. It returns a list of failures — the agent (or the calling agent) is responsible for fixing them.

---

## The QA Loop

```
Draft script
  → Run all checks below
  → Any FAIL found?
      YES → Fix the specific issue in the script → Re-run checks on changed beats (up to 3 passes)
      NO  → Script passes QA → Present to operator
  → Still failing after 3 passes?
      → Escalate to operator: explain what was attempted and what can't be resolved
```

**3-pass limit:** The agent may revise and re-check the script up to 3 times. If a beat still fails on the third pass, escalate with: what the failure is, what was tried, and why it couldn't be resolved. Do not present a failing script as passing.

---

## Internal Fix Log

Track fixes internally (not shown to operator unless escalating):

```
Pass 1: Beat 2 LOOK — Frame 1 violation. Fixed: replaced "tail mid-swing" with "tail coiled back, weight shifted."
Pass 1: Beat 4 — dialogue line not wrapped. Fixed: wrapped the line in <d>[English] ...</d>.
Re-check: all beats PASS.
```

---

## Checklist

### A. Structure & Format (All Shows)

For **every beat** in the script:

- [ ] All 6 required sections present:
  1. `TIMECODE` with start, stop, and duration
  2. `SCENE SLUGLINE` (INT./EXT. LOCATION - TIME - CONTINUITY)
  3. `LOOK:` with full visual staging
  4. `SOUND:` with specific Foley and score cues
  5. `DIALOGUE:` with parenthetical acting direction on every spoken line
  6. `DIRECTOR'S STAGING & ASSEMBLY NOTES:` with at least one continuity anchor
- [ ] **No thin lines.** A LOOK that only says "Wide shot." with no character, wardrobe, or environment detail = **FAIL** — expand it.
- [ ] Every spoken line has a parenthetical: `(whispering, clenched jaw)`, not just the dialogue text.
- [ ] Silent beats explicitly state what happens instead of dialogue:
  - ✅ `(No dialogue — brutal raptor combat SFX and shrieking calls)`
  - ❌ Empty DIALOGUE section

**Fix:** Missing section → write it. Thin LOOK → expand with character blocking, wardrobe, environment, lighting. Missing parenthetical → add it.

---

### B. Frame 1 Compliance (All Beats with a LOOK section)

The LOOK section describes Frame 0/Frame 1 of the video — the state just *before* the action.

- [ ] Character is in a **coiled, anticipatory, wound-up** state — NOT mid-action
- [ ] No motion blur, speed lines, or "already-colliding" anatomy described
- [ ] No aftermath, impact, or resolution described
- [ ] Character is in a physically stable, readable pose the model can animate from

**Examples:**
- ✅ `...tail coiled back tight like a spring, locked on the approaching raptor`
- ✅ `...both heels dug hard into bedrock, spear braced at 45 degrees, jaw set`
- ❌ `...tail smashing through the raptor's side in a blur of impact`
- ❌ `...already locked in a tangled brawl, limbs entangled`

**Fix:** Rewrite the LOOK to describe the moment just *before* the action. Move impact/aftermath language to Director's Notes as context for the next beat.

---

### C. Word Count & Timing

Count DIALOGUE / `audio_prompt` text only — not stage directions or tags.

- [ ] Spoken words fit the beat's duration: about 2.5 words per second, with a second of room at the end
- [ ] No beat is so full that the audio will rush or truncate
- [ ] If the piece has a show brief, its word-count and duration targets are met

**Fix:** Too many words → cut lines. Too few for the duration → expand, or shorten the beat. Never pad with filler — every word must earn its place.

---

### D. Speaker & Audio Tagging (MiniMax H3 Shows)

- [ ] Speaker slugs (S1, S2, S3) match the show's canonical assignment
- [ ] `<Audio 1>`, `<Audio 2>` tags in correct positions in `video_prompt` header
- [ ] Every spoken dialogue line wrapped: `<d>[English] Spoken sentence here.</d>`
- [ ] `overall_soundscape:` footer present in every `video_prompt`
- [ ] `[1]:`, `[2]:`, `[3]:` indicators correctly assigned in `audio_prompt`
- [ ] Shot headers labeled: `[Shot 1]`, `[Shot 2]`, etc.

- [ ] A character whose voice the model should invent has no `<Audio N>` line, and no other character's voice reference is passed in a way that could be given to them

**Fix:** Add missing tags directly. Remove an `<Audio N>` line that does not belong. Wrap unwrapped dialogue lines.

---

### E. Camera Cut & Motion Syntax (MiniMax H3 Shows)

- [ ] Cuts used only for new visual information (new character, new location, dramatic reverse)
- [ ] Camera motion (`push-in`, `pull-out`, `pan`) used for reframing — not a cut
- [ ] Camera motion descriptions include all three components: `[Type] + [Amplitude] + [Speed]`
  - ✅ `camera pushes in with moderate amplitude at slow speed`
  - ❌ `camera zooms in` (missing amplitude and speed)
- [ ] Hard cuts use the trigger phrase: `Hard camera jump cut to...`
- [ ] Cuts paired with contrasting shot scales (wide → tight, or tight → wide)

**Fix:** Replace near-identical-angle cuts with camera motion. Add missing amplitude/speed components. Add `Hard camera jump cut to...` trigger phrasing.

---

### F. Continuity

- [ ] Wardrobe and props established in early beats are consistent in later beats
- [ ] Prop state changes (broken, wet, lost) explicitly called out in Director's Staging Notes at the beat where the change occurs
- [ ] Environment/backdrop consistent across beats in the same scene
- [ ] Character screen position (left/right) consistent in continuous scenes

**Fix:** Add continuity notes to Director's Staging. Correct wardrobe descriptions to match established details.

---

### G. Show-Specific Rules

- [ ] If the piece has a show brief, every rule and script check in that brief is met
- [ ] No on-screen text, phone UI, or legible signs scripted, unless the piece calls for them

**Fix:** Rewrite the offending lines to meet the brief.

---

## Escalation (after 3 failed passes)

If a beat or segment still fails after 3 revision passes:
- Stop. Do not present the failing script as passing.
- Tell the operator specifically:
  1. Which beat/segment fails and what check
  2. What was tried across the 3 passes
  3. Why it's not resolving (e.g., the beat has no clear action to stage; the word count is fundamentally too high for this topic)
  4. A proposed path forward (e.g., choose a different story, restructure the beat)
