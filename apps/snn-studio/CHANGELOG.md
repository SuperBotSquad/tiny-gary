# Changelog

All notable changes to the SNN Studio suite will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] - 2026-12-24

- **Security updates:** Next.js 15.5.31, Zod 4, Vitest 4 and patched transitive packages; `npm audit` reports no known vulnerabilities. The OpenAPI document is now made with Zod's own JSON Schema output.
- **Assembly no longer hangs now and then.** The audio padding had no end, and FFmpeg could deadlock on it.
- **Fresh clones start:** `.env.example` is no longer ignored by git, so `first-run.mjs` finds it.

## [Unreleased] - 2026-12-20

- **Agents are recorded as themselves without a key on a local Studio.** An API call that sends `X-Agent-Id` is that agent when no agent keys are set up, or when the Studio runs in development mode; the web UI never sends the header, so it stays the human. A hosted Studio with `AGENT_API_KEYS` still requires a valid `X-Agent-Key`, and a named agent without one is refused rather than recorded as a human. A wrong key is always refused.

## [Unreleased] - 2026-12-03

API / UI parity pass. Everything below is available both ways.

### Added
- **Comments on a whole video and a whole project** (2026-12-05): beats already had comments; now the video and the project do too. API: `GET` / `POST /api/videos/:id/comments` and `GET` / `POST /api/projects/:id/comments` with `{ content }`; edit, resolve and delete through the existing `/api/comments/:id`. Each new comment emits `comment_added`. UI: a **Comments** button in the video editor header and a **Comments** tab on the project page, both showing the open count. Agent CLI: `studio.py comment --video|--project`, `video-comments`, `project-comments`; `inbox` lists open video and project comments.
- **Start-up keeps the database current:** `run.bat` runs `prisma db push` on every start, so an updated copy picks up new columns without a manual step. A fresh install creates its `.env` with `first-run.mjs`.
- **Video lifecycle tabs:** the project page's video tabs are now **Active, Done, Published, Archived, Dead, All**. Archived (shelved, may return) and Dead (abandoned) used to share one "Archived / Dead" tab. **Done** is a new video status for work that is finished but not published; the card menu has **Mark as done**, and an archived or dead video can be moved to the other bucket or restored. The editor's status menu lists `done` and `published`.
- **Find a file by hash:** `GET /api/assets?hash=<sha256>` returns the assets holding those exact bytes, so a client can ask "is this already in the Studio?" without uploading. `sourceType` is also a list filter.
- **`edited` source type:** media derived from other assets with a non-generative tool (FFmpeg trim, flip, mix, grade). Record the tool in `generatorModel`, the sources in `inputAssetIds` and the operations in `paramsJson.steps`. Selectable in the asset inspector.
- **Attach a finished cut as a render:** `POST /api/videos/:id/assemblies { assetId, type, note? }` attaches a library asset as a video's preview or master, for cuts made outside the assembly engine. It is measured like an export (A/V sync, loudness for masters) and marked `qa.external`. UI: **Attach preview / Attach master** in the Assembly panel.
- **Remove a render:** `DELETE /api/assembly/:id` deletes a finished job and the files the engine wrote for it (an attached library asset is kept; a running job is refused). UI: the trash button on each render in the Assembly panel.
- **Delete a project from the UI:** a project marked Dead shows **Delete permanently** (the API already had `DELETE /api/projects/:id`).
- **Add a webhook from the UI:** Settings → Agent webhooks has an add field (the API already had `POST /api/webhooks/subscribe`).
- `GET /api/beats/:id` includes `video { id, projectId, title }`.
- **Move a beat to another video:** `PATCH /api/beats/:id { videoId, order? }` moves the beat with its takes and comments (default position: the end) and keeps both videos' beat order dense. UI: the move-to-video button on the beat card lists the project's other videos.
- **Uploads over 10 MB work again:** `/api` and `/uploads` are excluded from the middleware matcher, so Next no longer buffers and truncates their request bodies.

### Fixed
- **Live preview monitor no longer cuts off the end of a beat.** The monitor's clock ran on wall time; a clip that was slow to start playing stayed up to 0.8s behind it and lost that much off its tail when the clock reached the next clip. The clock now follows the V1 clip's actual playback position (released if the media ends, errors or stalls for 4s). (`preview-monitor.tsx`)
- **Creating a beat keeps its director notes.** `POST /api/videos/:id/beats` accepted `directorNotes` but only stored the legacy `notes` alias, so the text was dropped and a second `PATCH /api/beats/:id` was needed. `scriptText` and `directorNotes` are now both stored on create (`directorNotes` wins over `notes`, as on update).
- **Deleting a project no longer orphans its media.** The project's asset rows cascade away; their files are now removed from disk too, unless another catalog entry still points at the same bytes.

## [0.2.4] - 2026-11-04

### Added
- **Video audio control on the beat card:** a **Video Audio** mute button plus dB field in the take bar under the stage, shown whenever a video take is on the stage. It saves `Take.muted` and `Take.volumeDb` (`PATCH /api/takes/:id`), and `from-beats` lays the V1 clip out at the matching volume (0 when muted, `10^(dB/20)` otherwise), so Preview Beat, Preview Whole Video and the FFmpeg render all agree. Video candidate cards show a `muted` badge; the film-strip toggle in the beat player and the Theater mixer row write the same flag.
- **Flip horizontally → new take:** `POST /api/takes/:id/flip` renders a mirrored copy of a start image, stop image or video take with FFmpeg (`hflip`), ingests it as a generated asset (tagged `flipped`, linked via `inputAssetIds`) and stages it on the same beat as a new inactive candidate take. Hover a visual candidate card for the flip button; a confirmation dialog previews the take before the copy is rendered.
- **Download preview never hands out a stale draft:** each render records a fingerprint of the timeline it rendered (`qa.timelineFingerprint`, from `src/lib/timeline-fingerprint.ts`: track mutes / volumes and every clip's asset, position, trim, volume and opacity). The monitor compares it with the timeline as it is now, plus the beats-vs-timeline check. When the last draft is current the button downloads it; otherwise it reads **Render & download**, rebuilds the timeline from the beats if needed, renders a fresh 720p draft of exactly what the Live monitor plays and downloads that. Proxy mode shows a **Stale draft** badge for an outdated render.
- **One playback plan for both previews** (`src/lib/beat-visual.ts`): `planBeat(beat)` decides which visual and stems play, how long the beat lasts (its trimmed video, else the scripted duration stretched to the first stem), where each stem lands (A1 / A2, cut at the beat boundary unless `playPastBeat`) and every gain (video mute / dB, stem dB). `layoutFromBeats` (Preview Whole Video and the render), `BeatPlayer` (Preview Beat), the Theater dialog and the beat card stage all consume that plan, and `getTakeCategory` (which drawer a take belongs to) now lives there too, so the card, the previews and the timeline classify takes identically. Previously Preview Beat used the scripted beat duration while the timeline used the video's length, and each component carried its own copy of the stem filter.

### Fixed
- **Previews now respect the selected takes:**
  - The beat card, Preview Beat, Theater, Preview Whole Video and the render used to disagree about which visual a beat plays. One rule now applies everywhere, matching what the beat card puts on its stage: a beat with any video take is a video beat (the active video, else the first video candidate); the start image (active, else latest) plays only when the beat has no video at all.
  - The whole-video monitor defaulted to **Proxy** (the last rendered draft) whenever one existed, so it kept showing stale takes after a selection changed. It now defaults to **Live**, and the Flow view's **Preview Whole Video** switches to Live on open.
  - **Preview Whole Video** rebuilds the timeline from the beats whenever the stored V1/A1/A2 contents no longer match the current selections (visual order, video mute, stems). Manual trims, gain changes and V2 overlays do not trigger a rebuild.
- **Beat Preview — video audio no longer muted by audio stems:**
  - `BeatPlayer` / `BeatPreviewDialog` previously treated attached audio stems as a replacement for the video take's baked-in audio, silently muting the video whenever one or more stems were active. The video's own audio now always plays by default, layered with the stems.
  - Replaced the tri-state `videoAudioOverride` with an explicit `videoAudioMuted` toggle. The film-strip button in the transport bar (and the **Video's own audio** row in the Theater stem mixer) is now shown for every video take, not only when stems exist, and mutes/unmutes the video's audio on demand.

- **Video Preview / Filmstrip monitor — video clips laid out with audio:**
  - `layoutFromBeats` (`POST /api/videos/:id/timeline/from-beats`) no longer sets V1 video clips to `volume: 0` when the beat has audio stems. Video clips are always placed at `1.0`, so both the Live monitor and the FFmpeg render carry the video's own audio by default. Mute it per project with the V1 track mute or the clip volume slider (persisted, honoured by the render).
  - Added a monitor-only **Video audio** switch to the `PreviewMonitor` header (Live mode) to audition the composition with or without the video clips' baked-in audio. Disabled in Proxy mode, where the audio is already mixed into the render.
  - Added a **Rebuild from beats** button to the Full Video Preview dialog header so an existing timeline can be re-laid out from the current beats on demand (`POST /api/videos/:id/timeline/from-beats` with `clear: true`). Manual Filmstrip edits on that timeline are replaced.
  - Added `scripts/restore_video_clip_audio.ts` (supports `--dry-run`) to repair timelines laid out before this fix: it restores stored `volume: 0` video clips on video tracks to `1.0`.

---

## [0.2.3] - 2026-11-03

### Fixed
- **Beat Comments Drawer & Filter Pills:**
  - **Open Comments Priority:** Unresolved comments automatically float to the top of the comment list, sorted newest-first, preventing historical resolved QA entries from hiding active blockers beneath the scroll threshold.
  - **Filter Navigation Pills:** Added instant filter pills (`All`, `Open`, `Resolved`) with status counters in the drawer header; automatically defaults to `Open` when unresolved feedback exists.
  - **Visible Scrollbar in Light Theme:** Hardened `.studio-scroll` with high-contrast, theme-aware scrollbar thumb styles in `globals.css` so scroll containers are distinctly visible on light-mode cards.
  - **Auto-Scroll to New Comment:** Submitting a comment smoothly scrolls the drawer directly to the new entry.
  - **Expanded Viewport:** Increased comments drawer viewport from `max-h-56` to `max-h-72` with distinct amber left-border accents for open items.

- **Grand Cinema Theater Mode (`BeatPreviewDialog`):**
  - **Responsive Theater Proportions:** Rebuilt `BeatPreviewDialog` from rigid 896px modal into a grand widescreen theater layout (`95vw × 92vh`) with dynamic video scaling.
  - **Interactive Beat Navigation:** Added `<` / `>` header buttons and `←` / `→` arrow key navigation to step continuously through all project beats inside theater preview without modal closure.
  - **Double-Click Canvas Trigger:** Added double-click on beat card video canvas to immediately launch the large theater view.

- **Audio Separation & Clean Video Auditioning:**
  - **Reference Voice Asset Exclusion:** Strictly filtered out conditioning reference WAVs (`tag === "reference"` or `voice reference`) from beat playback stems in `beat-player.tsx` and `beat-card.tsx`.
  - **Native Synchronized Audio:** Ensured video takes play their embedded MiniMax H3 dialogue and sound effects with `muted={false}` and zero unwanted external stem overrides.

- **Timeline Assembly & Proxy Playback:**
  - Hardened `layoutFromBeats` to maintain contiguous V1 video clips with `volume: 1.0` and zero black gaps.
  - Extended proxy monitor toggle in `editor.tsx` to accept both `preview_proxy` and `master_export` job records.

---

## [0.2.2] - 2026-11-01

### Added
- **Multi-Reference Conditioning Drawer & Moodboard (`Refs` Tab):**
  - Dedicated 5th modality tab **`Refs`** (`Paperclip` icon) under each beat's Cinema Stage with slot count badge `(N/9)`.
  - Up to 9 simultaneous conditioning slots tailored for MiniMax H3, Hailuo, Kling, and ComfyUI IP-Adapter pipelines.
  - Multi-active non-destructive conditioning: reference takes remain active concurrently with primary start image plates and generative video takes without triggering visual sibling deactivation.
  - Role tag selector per reference (`Character`, `Style`, `Motion`, `Environment`, `Prop`, `Audio Drive`).
  - **Inline "Why is this included?" intent notes:** Real-time editable note input bound to `take.notes` on each reference card, allowing directors to specify exact visual conditioning intent (e.g., "Tom Cotton neck posture & tie lighting", "Camera push-in speed reference").
  - **Stage Reference Moodboard:** Interactive multi-slot moodboard rendered in the Cinema Stage when the `Refs` tab is active, displaying reference cards, role badges, and intent quotes.
- **Global Media Catalog & Scope Switcher:**
  - Added 3-way media scope navigation: `All Studio Media` (universal catalog across all 485+ workspace assets with project badges), `This Project`, and `Shared Only`.
  - Updated `/api/assets` and `/api/folders` query logic supporting `scope=all` to browse all project-scoped assets across projects.
  - Added `project` relationship to `AssetDTO` and asset cards.
- **Quick Hover Delete for Library Assets:**
  - Added direct trash can hover button on `AssetCard` with confirmation prompt calling `DELETE /api/assets/:id?hard=true` for rapid cleanup of failed or unwanted renders without opening the asset inspector.
- **Documentation & Agent API Reference:**
  - Updated user guide (`docs/USER_GUIDE.md`) to v0.2.2 detailing the 5th conditioning drawer, reference roles, Stage Reference Moodboard, Universal Media Library scopes, and quick asset deletion.
  - Enhanced OpenAPI 3.1 specification (`src/server/openapi.ts`) and interactive agent API documentation (`/api/docs`) documenting `POST /api/beats/:id/takes` (multi-active conditioning references and `notes`), `PATCH /api/takes/:id`, `GET /api/assets?scope=all`, and `DELETE /api/assets/:id?hard=true`.
  - Updated in-app `/help` documentation page with Section 4 detailing reference takes, conditioning roles, and director intent notes.

---

## [0.2.1] - 2026-11-01

### Fixed
- **Preview Whole Video Dialog:** Replaced rigid 384px `sm:max-w-sm` with responsive wide viewport dialog (`sm:max-w-6xl w-[94vw] h-[72vh]`), fixed `cn` utility in `src/lib/utils.ts` to use `twMerge` so media queries merge correctly without crushing the preview player.
- **Beat Sync Preview Video Jitter & Shaking:** Eliminated per-frame seeking and hardware decoder flushing during playback. Stabilized `BeatPlayer` playback effect with primitive dependency keys and throttled UI state updates to 12fps (80ms), preventing 60fps React render thrashing.
- **Beat Audio Auditioning:** Added automatic fallback to candidate audio stems when no audio take is explicitly approved yet. Handled initial audio `readyState < 1` with `canplay` listeners and immediate gain initialization so stems play reliably.
- **Filmstrip View & Video Thumbnails:** Fixed CSS Grid blowout by wrapping timeline tracks with `min-w-0 max-w-full overflow-hidden`. Updated `layoutFromBeats` to automatically populate timeline from candidate takes. Added video poster/thumbnail previews to timeline clips.
- **Mobile 9:16 Shorts Formatting:** Perfected vertical mobile monitor sizing, centering, and social safe-zone overlay (TikTok / Reels / Shorts) without overflowing controls.

---

## [0.2.0] - 2026-11-01

### Added
- **Pure Light Editorial Theme:** High-contrast editorial aesthetic tailored for directors working in bright studio environments (`#f4f6f9` background, slate 900 typography, crisp card borders, and JetBrains Mono generation telemetry).
- **Director Controls Bar (Flow View):**
  - **16:9 Landscape vs 9:16 Shorts Switcher:** Seamless toggle between widescreen broadcast and vertical short formats; Cinema Stages and candidate thumbnails adapt automatically.
  - **Safe Zones Mobile Overlay:** Title-safe margins and social platform UI boundary guides (TikTok, YouTube Shorts, Reels) to prevent critical action or captions from being obscured.
  - **Column Density Selector:** 2 Columns (detailed editing and large preview stages), 3 Columns (balanced view), and 4 Columns (high-density episode-wide review).
  - **Real-Time Beat Search Filter (`#beatFilterInput`):** Instant client-side filtering matching beat numbers, scene titles, character names, or screenplay dialogue.
  - **Bulk Script & Drawer Actions:** Single-click expand/collapse of all screenplay blocks across the episode, and single-click close for all open candidate drawers.
  - **+ Add Beat Button:** Quickly appends a fresh blank beat card to the end of the project.
- **Cinema Stage & Stage Audio Desk:**
  - Full-width cinema player with dynamic aspect ratio framing (16:9 or 9:16).
  - **Stage Audio Desk:** Interactive audio player featuring live animated frequency spectrum visualizer bars and duration indicator.
  - **Clean Empty Stage State:** Inviting dashed stage canvas with `+ Pick from Library` button when no take is active in the current modality.
  - **Quick Beat Preview Button:** Synchronized visual and multi-track audio playback with real-time waveform bars.
  - **4 Modality Tabs:** Direct switching between `Start Img`, `Video`, `Stop Img`, and `Audio`.
- **Candidate Take Drawers & Natural 1-Click Toggle:**
  - Collapsible drawers for each modality with item count badges.
  - **Natural 1-Click Toggle:** Clicking an inactive candidate take selects it as the active winner (★) and deselects competing visual takes; clicking the active winner deselects it (`PATCH /api/takes/:id` with `{ isActive: false }`) and returns the Cinema Stage to its clean empty state.
  - Zero button clutter (removed redundant "Clear Winner" button and duplicate tag pills).
  - Adaptive 16:9 and 9:16 thumbnail cards.
  - Multi-track audio stems drawer supporting simultaneous approved audio stems (dialogue, Foley SFX, ambient beds, music).
- **Beat Duplication & Storyboarding Actions:**
  - `POST /api/beats/:id/duplicate`: Clones the beat, screenplay notes, and candidate takes, inserting the copy directly after and shifting subsequent beats forward.
  - `POST /api/videos/:id/beats`: Inserts blank beat directly from card header or controls bar.
  - Safe beat deletion with automatic sequence re-indexing.
- **Documentation & Self-Documenting API:**
  - Updated `USER_GUIDE.md` and `README.md` with Director Deck workflows, safe zones, and controls.
  - Updated `/help` page with interactive guides for the controls bar, Cinema Stage, and Candidate Drawers.
  - Updated OpenAPI 3.1 specification (`/api/openapi.json` and `/api/docs`) documenting `POST /api/beats/:id/duplicate` and `PATCH /api/takes/:id` with `{ isActive: false }`.

---

## [0.1.0] - 2026-10-30

### Added
- Initial release of SNN Studio according to `app-scope.md` v2.5.0 specification.
- Non-destructive takes architecture, global and project media library, Flow View storyboarding, Filmstrip multi-track timeline, FFmpeg assembly engine, NextAuth Google OAuth authentication, and symmetric REST API for AI agents.
