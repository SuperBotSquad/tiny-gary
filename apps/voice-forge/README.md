# Voice Forge

Standalone deterministic voice transformer web application and REST API. Built with zero AI voice synthesis/cloning and zero microphone capture—strictly **file-in, altered-file-out** with **100% UI and REST API parity**.

## Quick Start (Local Windows)

Double-click `run.bat`, or run from `apps/voice-forge`:

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 3200
```

Then open:
- **Web UI (Light Theme):** `http://127.0.0.1:3200/`
- **Interactive API Docs (Swagger):** `http://127.0.0.1:3200/docs`
- **OpenAPI 3.1 Spec:** `http://127.0.0.1:3200/openapi.json`

Requirements: Python 3.12+ and `ffmpeg` + `ffprobe` (compiled with `librubberband`) on `PATH` (or configured via `FFMPEG_PATH` / `FFPROBE_PATH`).

## Architecture & Parity

Both the Web UI (`app/static/*`) and external AI agents consume the exact same deterministic backend DSP engine (`FFmpeg/librubberband` + `NumPy` sample-level DSP) and SQLite state:

- **Audio Clips:** `POST /api/audio`, `GET /api/audio`, `GET /api/audio/{id}`, `GET /api/audio/{id}/waveform`, `GET /api/audio/{id}/file`, `DELETE /api/audio/{id}`
- **Presets (9 Built-in + Custom CRUD):** `GET /api/presets`, `GET /api/presets/{id}`, `POST /api/presets`, `PUT /api/presets/{id}`, `POST /api/presets/{id}/duplicate`, `DELETE /api/presets/{id}`
- **Processing & Lossless WAV Export:** `POST /api/audio/{id}/process`, `GET /api/audio/{id}/renders`, `GET /api/renders/{id}`, `GET /api/renders/{id}/waveform`, `GET /api/renders/{id}/file?download=1`, `DELETE /api/renders/{id}`
- **System:** `GET /api/health`, `GET /api/schema`

## Tests

```powershell
.venv\Scripts\python.exe -m pytest -v
```

## Railway / Container Deployment

The included `Dockerfile` installs `ffmpeg` and binds to `0.0.0.0:$PORT`. Mount a persistent volume to `/data/storage` (or configure `STORAGE_DIR` and `DATABASE_URL`) so uploaded clips, custom presets, and renders persist across deploys.

