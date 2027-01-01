# SNN Studio — User Guide & Operator Manual (v0.2.2)

Welcome to **SNN Studio**, the professional video production suite and Director Deck designed for seamless collaboration between human directors and AI creative agents.

Whether you are directing an investigative documentary, a vertical mobile short, or a satirical broadcast package, SNN Studio gives you complete creative control over every beat, take, audio stem, conditioning reference, and generation prompt.

---

## 1. Pure Light Editorial Theme & Core Views

SNN Studio features a dedicated **Pure Light Editorial Theme** crafted for directors working in brightly lit studio environments. With a crisp `#f4f6f9` background, slate 900 typography, and high-contrast card borders, your visual plates and video takes pop with absolute clarity.

Your project is organized into structured narrative units called **Beats**. Navigate across three core views in the top navigation bar:

### 🎬 Flow View (Default / Director Deck)
The primary creative canvas and Director Deck. Displays beats in customizable multi-column layouts with full-width Cinema Stages, real-time audio visualization, screenplay notes, generation telemetry, and Candidate Take Drawers.

### 🎞️ Filmstrip View
A horizontal visual narrative strip displaying the active visual plate for every beat in sequential order. Use this to quickly verify visual pacing, color harmony, and continuity across the entire episode.

### ⏱️ Timeline View
A traditional multi-track non-linear editor (V1, V2, A1, A2). Allows precise sample-accurate slip trims, audio volume envelopes, and clip placement before final assembly.

---

## 2. Director Controls Bar (Flow View)

Directly above the beat cards in Flow View sits the **Director Controls Bar**, giving you instant control over framing, overlays, layout density, and search:

| Control | Function | Description |
| :--- | :---: | :--- |
| **16:9 Landscape / 9:16 Short** | Format Switcher | Instantly toggles the entire Director Deck between 16:9 widescreen broadcast and 9:16 vertical short format. Cinema stages and candidate thumbnails adjust adaptively. |
| **Safe Zones: On / Off** | Overlay Toggle | Renders broadcast title-safe and mobile UI-safe guides. In 9:16 mode, displays TikTok / YouTube Shorts overlay zones (comment bar, profile buttons, audio ticker) so your subjects are never obscured. |
| **2 / 3 / 4 Columns** | Density Selector | Choose 2 Columns for detailed editing and large previews, 3 Columns for standard balance, or 4 Columns for high-density episode-wide reviews. |
| **Beat Search Filter** | Real-Time Filter | Type in the search box to filter beats instantly by beat number, title, character name (e.g. *Mara*, *Jonas*), or script dialogue. |
| **Expand / Collapse Scripts** | Bulk Toggle | Quickly toggle all beat screenplay blocks open or closed across the entire episode. |
| **Close All Drawers** | Bulk Action | Closes all open Candidate Take Drawers with a single click to restore a clean overview. |
| **+ Add Beat** | Blank Beat Insertion | Appends a brand-new blank beat to the end of the project. |

---

## 3. Cinema Stage & Auditioning Levels

The **Cinema Stage** is the centerpiece of each beat card. It features an adaptive aspect ratio player, an inviting Empty Stage state, the Stage Reference Moodboard, and the Stage Audio Desk:

### Cinema Stage Modes
- **Adaptive Aspect Ratio:** Automatically formats to 16:9 (widescreen) or 9:16 (vertical mobile short) based on your Director Controls Bar setting.
- **Empty Stage State:** When no take is active in the current modality, an inviting dashed canvas appears with a **+ Pick from Library** button to stage assets directly from the project library.
- **Stage Reference Moodboard:** When the **Refs** modality tab is selected, the Cinema Stage transforms into a visual conditioning moodboard showcasing active reference slots (`#1`–`#9`), role badges (`Character`, `Style`, `Motion`, etc.), media previews, and director intent notes.
- **Stage Audio Desk:** When previewing audio stems or when viewing the Audio tab, the cinema stage transforms into the Stage Audio Desk, displaying an animated frequency spectrum visualizer and duration badge.
- **Safe Zone Guides:** When Safe Zones are enabled, dashed guide boxes and mobile interaction zones render directly over the player.

### Auditioning Levels
1. **Asset Audition (Default):** Direct take playback with standard HTML5 controls: scrub bar, play/pause, volume slider, and unmuted native audio.
2. **Quick Beat Preview:** Click **Preview Beat** in the card header. Plays the active visual plate in real-time sync with all approved audio stems (dialogue, Foley SFX, ambient beds, music) with animated audio waveform bars and scrubbable timeline. The video take's own (baked-in) audio always plays alongside the stems. To mute it, or trim it in dB, use the **Video Audio** control in the take bar directly under the stage (shown whenever a video take is on the stage). Both settings are saved on the take, so Preview Whole Video and the render honour them too.
3. **Whole Video Preview:** Click **Preview Whole Video** in the project header. Opens a responsive widescreen preview dialog with a master scrub bar and playback controls to verify pacing across all beats. It always plays the takes currently selected on the beats: if the stored timeline has drifted (a different take was selected, a video was muted, a stem was added), it is rebuilt from the beats first. The **Video audio** switch in the monitor header mutes the video clips' own audio for the monitor only; to mute a specific video in the render, use the take's mute (saved on the take) or the clip volume in the Filmstrip timeline.
3b. **Flip a visual:** Hover a start image, stop image or video candidate in its drawer and click the flip icon. Confirm in the dialog and SNN Studio renders a left-right mirrored copy and adds it to the same beat as a new, unselected candidate take. The original take and your selection are untouched, so you can compare and pick either.
4. **Theater Mode:** Click the **Theater** expand icon (`⛶`) to open a full-resolution theater screen with a dedicated audio stem mixing console (per-track dB trims, solo/mute, beat loop, and a **Video's own audio** mute row).

---

## 4. Candidate Take Drawers & Reference Conditioning

SNN Studio uses non-destructive take versioning. Staged options are organized into five dedicated modality drawers:
- 🖼️ **Start Img:** Frame 1 visual plate (staging, framing, character pose) — Single winner (★)
- 🎞️ **Video:** Rendered video clips (MiniMax, Wan, etc.) — Single winner (★)
- ⏹️ **Stop Img:** Optional end-frame plate for transitions or motion anchoring — Single winner (★)
- 🔊 **Audio:** Multi-track dialogue lines, Foley sound effects, ambient beds, and music — Multi-winner approved
- 📎 **Refs (Shot Conditioning):** Up to 9 conditioning slots for MiniMax H3 / ComfyUI / Kling IP-Adapter — Multi-active conditioning

### The Natural 1-Click Toggle
SNN Studio eliminates confusing buttons and tag clutter in favor of direct, natural interaction:
- **Visual Singles (Start, Video, Stop):** Click any inactive candidate take card. It immediately receives the gold star (★) badge, becomes the active winner, updates the Cinema Stage, and deselects any competing takes in that visual category. Click the active winner card again to deselect it (`isActive: false`) and return the Cinema Stage to its clean empty state.
- **Multi-Active Audio Stems:** Audio tracks support multi-winner selection—all approved dialogue, music, and Foley stems play simultaneously in beat sync.

### Shot Conditioning References (Up to 9 Slots)
Modern AI video models (such as MiniMax H3, Hailuo, Kling IP-Adapter, and ComfyUI pipelines) accept multiple image and video references to condition character identity, visual style, camera motion, and scene environments:
- **Up to 9 Slots:** Attach up to 9 conditioning references per beat.
- **Conditioning Roles:** Tag each reference with its specific functional role:
  - `Character` (`ref_character`) — Face, body, wardrobe, character likeness
  - `Style` (`ref_style`) — Lighting, palette, lens aesthetics, film grain
  - `Motion` (`ref_motion`) — Camera pan, tilt, zoom, subject kinetics
  - `Environment` (`ref_environment`) — Background setting, set, backdrop
  - `Prop` (`ref_prop`) — Handheld objects, microphone, document props
  - `Audio Drive` (`ref_audio`) — Audio conditioning reference
- **Director Intent Notes ("Why is this included?"):** Each reference card features an inline editable note. Click to enter instructions (e.g. *"Match the host's 3/4 turn angle from Episode 1"*) that auto-save on blur. Connected AI agents read `take.notes` to condition prompts and workflows.
- **Multi-Active Non-Destructive Conditioning:** Activating or deactivating conditioning references never displaces your primary visual plates (`start_image` or `video`).

---

## 5. Beat Actions: Rearranging, Duplication & Insertion

Directing complex scenes requires agile storyboarding. Every beat card header provides dedicated workflow actions:
- **⬅️ / ➡️ Move Earlier & Later:** Click the **Move Earlier** (`[←]`) or **Move Later** (`[→]`) arrow buttons in the card header (calls `PATCH /api/beats/:id { order: newOrder }`). This shifts the beat one position forward or backward in the timeline, seamlessly re-indexing neighboring beats.
- **🔢 Jump to Exact Position:** Click the **Beat Number badge** on the top left of any card (e.g. `[ 1 ]`). A popover appears allowing you to enter any target sequence number (1 to N) and jump the beat directly into place.
- **📋 Duplicate Beat:** Click **Duplicate** in the card header (or call `POST /api/beats/:id/duplicate`). Clones the beat, its director notes, screenplay, and all candidate takes into a new beat immediately following, shifting subsequent beats forward.
- **➕ Insert Blank Beat:** Click **+ Insert** in the card header (or **+ Add Beat** in the controls bar). Creates a fresh, empty beat card ready for new scripting and take staging.
- **🗑️ Delete Beat:** Safely deletes the beat and re-indexes remaining beats in sequence. Unbound candidate takes remain permanently safe in the project asset library.

---

## 6. Director's Notes & Generation Telemetry

### Director's Notes & Script Editor
Each beat card features a unified **Director's Notes & Script** box:
- Record character dialogue, voiceover lines, camera direction, and actor cues in one place.
- Saves automatically on blur.
- AI agents read this field directly when generating new video prompts and voiceover tracks.

### Generation Telemetry Card
Located directly below Director's Notes on each beat card:
- **Generator Model Badge:** Displays the exact AI model used (e.g. `minimax-h3-i2v`, `flux-dev`, `nanobanana`).
- **Seed Number:** The exact random seed for reproducibility.
- **Prompt Snippet & Copy Button:** Click **Copy** to instantly grab the full generation prompt to your clipboard.
- **Director Feedback:** Displays any revision notes or retake feedback recorded for this take.

---

## 7. Flagging Retakes & Review Workflow

Collaboration with AI agents follows a simple 3-state lifecycle:
1. **In Review:** New generations appear with an amber/blue `In Review` badge in the header dropdown.
2. **Approve:** If the take looks great, set the status dropdown to **Approved**. The beat turns green and emits `beat_approved`.
3. **Needs Retake:** If a take has visual glitches, bad lip-sync, or incorrect framing:
   - Select **Needs Retake** in the status dropdown.
   - The Comments drawer opens automatically. Enter your specific directorial critique (e.g. *"Mouth stops moving early. Need tighter framing on the host."*).
   - Connected AI agents instantly receive a `retake_requested` event, read your comments, generate a revised take addressing your notes, and stage it as `T2`!

### Comments at three levels

| Level | Where | Use it for |
| --- | --- | --- |
| **Beat** | The **Comments** button on the beat card | One shot: a glitch, a line reading, a retake request |
| **Video** | The **Comments** button in the editor header | The whole cut: pacing, music, the ending, the order of beats |
| **Project** | The **Comments** tab on the project page | Standing instructions for every video in the project |

Each shows how many comments are still open. Resolve a comment when it is dealt with, reopen it if it comes back, edit or delete it at any time. Agents read open comments at all three levels and post their own the same way. Only a beat comment can request a retake.

---

## 8. Video Assembly & Master Export

When all beats are approved:
1. **Preview Whole Video:** Click **Preview Whole Video** in the top header. SNN Studio compiles a fast 720p proxy so you can watch the entire episode end-to-end.
2. **Master Export:** Select **Export 1080p Master**. SNN Studio executes the timeline engine:
   - Conforming all video cuts to exact beat boundaries
   - Mixing all approved audio stems with volume trims
   - Applying automated broadcast loudness normalization (-14 LUFS)
   - Running automated lip-sync QA validation

Your finished, broadcast-ready MP4 is saved to your library and available for instant download!

---

## 9. Universal Media Library & Quick Asset Management

The **Media Library** (`/library`) serves as the central repository for all visual plates, audio stems, video takes, and conditioning assets:

### 3-Way Scope Switcher
Easily switch library visibility based on your creative workflow:
- **All Studio Media:** Universal catalog across all studio projects and shared library. Every asset displays its parent project badge (or `Global`), allowing cross-project asset discovery and reuse across episodes.
- **This Project:** Filters strictly to assets associated with the current project.
- **Shared Only:** Filters to cross-project shared assets (`projectId == null`).

### Quick Asset Delete
- Hover over any asset card in the library to reveal the quick delete trashcan button.
- Clicking it opens a confirmation dialog calling `DELETE /api/assets/:id?hard=true` to permanently purge the asset record and remove media/proxy files from disk.

---

## 10. Agent Parity & REST API Integration

SNN Studio adheres strictly to **The Parity Law**: anything a human director can do in the web UI, an AI agent can execute via the REST API.

- **OpenAPI 3.1 Specification:** Machine-readable discovery document served publicly at `GET /api/openapi.json`.
- **Interactive API Documentation:** Dependency-free interactive documentation viewer available at `GET /api/docs`.
- **Activity & Webhook Events:** Real-time event streaming via `GET /api/projects/:id/events` and webhook subscriptions via `POST /api/webhooks/subscribe` (`retake_requested`, `beat_approved`, `take_staged`, `assembly_ready`, `asset_ingested`).
