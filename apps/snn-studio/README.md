# SNN Studio

Collaborative video editing, asset and assembly suite for humans **and** agents. Built to the
v2.5.0 specification: non-destructive takes, a global + project media library,
Flow View storyboarding, a Filmstrip multi-track timeline, an FFmpeg assembly engine, and a
self-documenting symmetric REST API.

> **The Parity Law** — anything an agent can do via the REST API, a human can do in the web UI,
> and vice versa. The UI is a thin client over the same `/api/*` endpoints agents call.

## Quick start

```powershell
cd apps\snn-studio
npm install
node first-run.mjs          # creates .env from .env.example (first time only)
npx prisma db push          # creates prisma/dev.db (SQLite)
npm run seed                # optional: demo project with ffmpeg-generated media
npm run dev                 # http://127.0.0.1:3100
```

Or double-click `run.bat`: it does all of the above on a first start, and on every later start it brings the database up to date with the code (new tables and columns after an update; it never removes data).

After pulling an update without `run.bat`: `npm install`, then `npx prisma db push`.

Requirements: Node 22+, FFmpeg + ffprobe on `PATH` (or `FFMPEG_PATH` / `FFPROBE_PATH`).

## Configuration (`.env`)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | `file:./dev.db` for SQLite, or a PostgreSQL URL on Railway |
| `STORAGE_DIR` | Local disk root for `media/`, `proxies/`, `renders/` |
| `AUTH_SECRET` | NextAuth session signing secret |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth (human sign-in, locked to `ALLOWED_EMAIL_DOMAIN`) |
| `AGENT_API_KEYS` | Comma-separated accepted `X-Agent-Key` values. Leave empty on a local Studio: an API call that sends `X-Agent-Id` is recorded under that agent, and the web UI is the human. Set it on a hosted Studio; then agents must also send a valid `X-Agent-Key` (in development mode a named agent is still trusted). |
| `IMPORT_ALLOWED_ROOTS` | Filesystem roots agents may import from with `sourcePath` |

`.env.example` documents every variable. `first-run.mjs` (run by `run.bat`) creates the local `.env` from it on a fresh install; `.env` is git-ignored.

## Authentication

- **Humans:** NextAuth v5 Google OAuth (optionally restricted to `ALLOWED_EMAIL_DOMAIN` if set).
- **Agents:** send `X-Agent-Key: <key>` and `X-Agent-Id: <agent-name>` on every request. The id is
  used for authorship on takes, comments and events.

## Agent surface

- OpenAPI 3.1: `GET /api/openapi.json` (public discovery document)
- Interactive docs: `GET /api/docs`
- Events: poll `GET /api/projects/:id/events` or register a webhook with
  `POST /api/webhooks/subscribe` (`retake_requested`, `beat_approved`, `take_staged`,
  `assembly_ready`, `assembly_failed`, `comment_added`, `asset_ingested`, `video_created`,
  `video_status_changed`).

Typical loop for an agent:

```bash
H='-H "X-Agent-Key: $SNN_AGENT_KEY" -H "X-Agent-Id: my-agent" -H "content-type: application/json"'
BASE=http://127.0.0.1:3100

# 1. Project + video
curl $H -d '{"title":"Acme Dealer Video Ads"}' $BASE/api/projects
curl $H -d '{"title":"Master Cut","aspectRatio":"16:9"}' $BASE/api/projects/$PROJECT/videos

# 2. Script → beats
curl $H -d '{"rawText":"MARA: You are late.\n\nJONAS: The bridge was up."}' $BASE/api/videos/$VIDEO/import-script

# 3. Stage media (rendered outside the app) as takes
curl $H -d '{"sourcePath":"C:/.../seg01_take1.mp4","projectId":"'$PROJECT'","tags":["video_render"]}' $BASE/api/assets
curl $H -d '{"assetId":"'$ASSET'"}' $BASE/api/beats/$BEAT/takes

# 4. Lay out, assemble, poll, download
curl $H -d '{}' $BASE/api/videos/$VIDEO/timeline/from-beats
curl $H -d '{"type":"preview_proxy"}' $BASE/api/videos/$VIDEO/assembly
curl $H $BASE/api/assembly/$JOB
curl $H -o out.mp4 "$BASE$OUTPUT_URL?download=1"
```

Uploads also accept `multipart/form-data` (`file` + metadata) and `{ "sourceUrl": "https://..." }`.
Every ingest is SHA-256 deduplicated; a 720p H.264 proxy and waveform peaks are generated in the
background.

## Media pipeline

- **Ingest:** ffprobe metadata → SHA-256 dedup → `storage/media/` → background 720p/30fps/48kHz proxy
  (`storage/proxies/`) + waveform peaks (400 buckets) stored on the asset.
- **Streaming:** `/uploads/*` is authenticated and supports HTTP 206 byte ranges (`?download=1` for
  attachments).
- **Assembly:** `src/server/assembly/graph.ts` turns the timeline into a single `filter_complex`
  (V1 base + V2 overlays with opacity, A1/A2 mixed with per-clip and per-track gain). Previews are
  720p `veryfast`; masters are 1080p `medium` with `loudnorm` to −14 LUFS. Jobs run one at a time
  in-process and report progress; masters get a QA record (A/V sync delta, integrated loudness,
  true peak).

## Editor & Director Deck

- **Director Deck (Flow View):** Pure Light editorial interface with responsive multi-column layouts (2, 3, or 4 columns). Includes:
  - **Director Controls Bar:** 16:9 Landscape vs 9:16 Shorts format switcher, Safe Zones mobile overlay toggle (title safe + TikTok / Shorts UI boundaries), 2/3/4 column density selector, real-time beat search filter (`#beatFilterInput`), bulk script expand/collapse, and `+ Add Beat`.
  - **Cinema Stage:** Adaptive 16:9 vs 9:16 aspect ratio player, Safe Zones overlay, Stage Audio Desk with live animated frequency spectrum visualizer, Stage Reference Moodboard for shot conditioning, clean Empty Stage state with `+ Pick from Library`, and 5 modality tabs (`Start Img`, `Video`, `Stop Img`, `Audio`, `Refs`).
  - **Candidate Take Drawers:** 5 collapsible drawers for `Start Img`, `Video`, `Stop Img`, `Audio`, and `Refs (Conditioning)`. Natural 1-click toggle (click inactive take to set winner ★; click active take to unselect `isActive: false` and empty the stage), multi-track audio stems, and up to 9 conditioning slots for MiniMax H3 / ComfyUI with role tagging and inline director intent notes ("Why is this included?"). Hover a start/stop/video candidate for **Flip horizontally**: a confirmation shows the take, then `POST /api/takes/:id/flip` renders a mirrored copy with FFmpeg and stages it as a new, unselected candidate take (the original is untouched).
  - **Video audio (mute / dB):** the **Video Audio** control in the take bar under each beat's stage mutes a video take's baked-in audio or trims it in dB. Both are saved on the take (`PATCH /api/takes/:id { "muted": true }` / `{ "volumeDb": -6 }`) and honoured by Preview Beat, Preview Whole Video (V1 clip volume) and the render.
  - **Beat Actions:** Move Earlier / Later handles (`[←]` / `[→]`), Click Beat Number badge to jump to any sequence position (1–N), Duplicate Beat (`POST /api/beats/:id/duplicate` clones beat and takes, shifting subsequent beats), Insert Blank Beat (`POST /api/videos/:id/beats`), and Delete Beat.
  - **Media Library:** 3-way scope switcher (`All Studio Media`, `This Project`, `Shared Only`), project origin badges, and quick hover asset deletion (`DELETE /api/assets/:id?hard=true`).
  - **Editorial Notes & Telemetry:** Inline screenplay editor, character tags, duration, AI generator model badges, seed numbers, 1-click prompt copy, and comments drawer (`retake_requested`).
  - **Comments at three levels:** on a beat (its card), on the whole video (**Comments** in the editor header, `GET`/`POST /api/videos/:id/comments`) and on the whole project (**Comments** tab on the project page, `GET`/`POST /api/projects/:id/comments`). All are edited, resolved and deleted through `/api/comments/:id`.
- **Filmstrip View:** preview monitor (live browser composition or rendered proxy), 9:16 mobile
  safe-zone overlay, ruler + V1/V2/A1/A2 tracks, drag-to-move, edge-drag trimming, track
  mute/volume, place-from-media, assembly panel with progress and QA.
- **Shortcuts:** press `?`. Space, J/K/L, I/O, ←/→, Tab (Flow ↔ Filmstrip), Delete.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on 127.0.0.1:3100 |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint with zero warnings allowed |
| `npm test` | Vitest: unit tests + API integration tests against a temp SQLite DB and real FFmpeg |
| `npm run check` | typecheck + lint + test + build |
| `npm run seed` | Demo project with synthetic media |

## Layout

```
prisma/schema.prisma        data model (spec §4 + WebhookSubscription, AssemblyJob.qaJson)
src/app/api/**              REST routes (spec §6) — each is a thin wrapper over src/server/services
src/app/uploads/[...path]   byte-range media streaming
src/server/services/*       projects, videos, beats, takes, assets, folders, timeline, assembly, events, tags
src/server/media/*          storage, ffmpeg/ffprobe helpers, range parsing
src/server/assembly/graph.ts pure FFmpeg graph builder (unit-tested)
src/server/openapi.ts       OpenAPI 3.1 document derived from the zod request schemas
src/components/**           UI: project hub, media pool, Flow/Filmstrip editor, settings
tests/**                    Vitest suite
```
