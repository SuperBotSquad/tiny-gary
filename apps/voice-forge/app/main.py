"""FastAPI server exposing the symmetric Voice Forge REST API, OpenAPI docs, and Light Theme UI."""

from __future__ import annotations

import json
import re
import shutil
import time
import uuid
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .config import Settings, load_settings
from .db import get_conn, init_db, parse_params, parse_peaks, utc_now_iso
from .dsp.media import (
    MediaValidationError,
    check_rubberband_filter,
    extract_waveform_peaks,
    probe_audio,
    read_wav_float,
    transcode_to_working_wav,
    write_wav_pcm16,
)
from .dsp.pipeline import process_audio_file
from .schemas import (
    AudioClipOut,
    DeleteOut,
    DspParams,
    HealthOut,
    PresetCreate,
    PresetDuplicateRequest,
    PresetOut,
    PresetUpdate,
    RenderOut,
    RenderRequest,
    WaveformOut,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"


def _safe_filename_stem(name: str) -> str:
    stem = Path(name).stem or "voice"
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-")
    return cleaned[:48] or "voice"


def _row_to_audio_out(row: object) -> AudioClipOut:
    audio_id = row["id"]
    return AudioClipOut(
        id=audio_id,
        filename=row["filename"],
        original_format=row["original_format"],
        duration_sec=row["duration_sec"],
        sample_rate=row["sample_rate"],
        channels=row["channels"],
        file_size_bytes=row["file_size_bytes"],
        sha256=row["sha256"],
        created_at=row["created_at"],
        file_url=f"/api/audio/{audio_id}/file",
        waveform_url=f"/api/audio/{audio_id}/waveform",
    )


def _row_to_preset_out(row: object) -> PresetOut:
    return PresetOut(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        description=row["description"],
        is_builtin=bool(row["is_builtin"]),
        params=parse_params(row["params_json"]),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def _row_to_render_out(row: object, cached: bool = False) -> RenderOut:
    render_id = row["id"]
    return RenderOut(
        id=render_id,
        audio_id=row["audio_id"],
        preset_id=row["preset_id"],
        preset_name=row["preset_name"],
        params=parse_params(row["params_json"]),
        params_hash=row["params_hash"],
        duration_sec=row["duration_sec"],
        sample_rate=row["sample_rate"],
        channels=row["channels"],
        file_size_bytes=row["file_size_bytes"],
        render_ms=row["render_ms"],
        cached=cached,
        created_at=row["created_at"],
        file_url=f"/api/renders/{render_id}/file",
        download_url=f"/api/renders/{render_id}/file?download=1",
        waveform_url=f"/api/renders/{render_id}/waveform",
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the standalone Voice Forge FastAPI application."""
    cfg = settings or load_settings()
    cfg.ensure_dirs()
    init_db(cfg.database_path)

    app = FastAPI(
        title="Voice Forge API",
        version=__version__,
        description=(
            "Deterministic non-AI voice transformer and audio DSP API. "
            "Every Web UI control consumes these exact endpoints for 100% human/agent parity."
        ),
        openapi_url="/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
    )
    app.state.settings = cfg

    if STATIC_DIR.is_dir():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/", include_in_schema=False)
    def serve_ui() -> FileResponse:
        index_path = STATIC_DIR / "index.html"
        if not index_path.is_file():
            raise HTTPException(status_code=404, detail="Web UI assets not found.")
        return FileResponse(index_path)

    # ------------------------------------------------------------------
    # Health & Schema Inspection
    # ------------------------------------------------------------------
    @app.get("/api/health", response_model=HealthOut, tags=["System"])
    def get_health() -> HealthOut:
        ffmpeg_ok = shutil.which(cfg.ffmpeg_path) is not None or Path(cfg.ffmpeg_path).is_file()
        rubberband_ok = check_rubberband_filter(cfg.ffmpeg_path) if ffmpeg_ok else False
        with get_conn(cfg.database_path) as conn:
            presets_count = conn.execute("SELECT COUNT(*) FROM presets").fetchone()[0]
            clips_count = conn.execute("SELECT COUNT(*) FROM audio_clips").fetchone()[0]
        return HealthOut(
            status="ok",
            app="voice-forge",
            version=__version__,
            ffmpeg_available=ffmpeg_ok,
            rubberband_available=rubberband_ok,
            presets_count=presets_count,
            audio_clips_count=clips_count,
        )

    @app.get("/api/schema", tags=["System"])
    def get_dsp_schema() -> JSONResponse:
        """Return the DspParams JSON schema and default neutral parameter values."""
        return JSONResponse(
            {
                "defaults": DspParams().model_dump(mode="json"),
                "schema": DspParams.model_json_schema(),
            }
        )

    # ------------------------------------------------------------------
    # Audio Clips (Upload, List, Inspect, Waveform, Stream, Delete)
    # ------------------------------------------------------------------
    @app.post("/api/audio", response_model=AudioClipOut, status_code=201, tags=["Audio"])
    async def upload_audio(file: UploadFile = File(...)) -> AudioClipOut:
        """Upload an existing spoken audio file (WAV, MP3, FLAC, OGG, M4A) for processing."""
        import hashlib

        raw_name = Path(file.filename or "upload.wav").name
        ext = Path(raw_name).suffix.lower() or ".wav"
        if not re.fullmatch(r"\.[a-z0-9]{1,8}", ext):
            ext = ".bin"

        audio_id = uuid.uuid4().hex[:16]
        orig_path = cfg.originals_dir / f"{audio_id}{ext}"
        working_path = cfg.working_dir / f"{audio_id}.wav"
        raw_wav_path = cfg.working_dir / f"{audio_id}_raw.wav"

        total_bytes = 0
        hasher = hashlib.sha256()
        try:
            with orig_path.open("wb") as out_f:
                while chunk := await file.read(1024 * 256):
                    total_bytes += len(chunk)
                    if total_bytes > cfg.max_upload_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail=f"File exceeds maximum allowed size ({cfg.max_upload_bytes // (1024 * 1024)} MB).",
                        )
                    hasher.update(chunk)
                    out_f.write(chunk)

            if total_bytes == 0:
                raise HTTPException(status_code=400, detail="Uploaded file is empty.")

            meta = probe_audio(orig_path, cfg.ffprobe_path)
            transcode_to_working_wav(
                orig_path,
                working_path,
                cfg.ffmpeg_path,
                sample_rate=cfg.canonical_sample_rate,
                channels=meta.channels,
            )
            samples, sr = read_wav_float(working_path)
            write_wav_pcm16(raw_wav_path, samples, sr)

            duration_sec = round(float(samples.shape[0]) / float(sr), 4) if sr > 0 else meta.duration_sec
            channels = samples.shape[1] if samples.ndim == 2 else 1
            peaks = extract_waveform_peaks(samples, num_buckets=cfg.waveform_peaks_count)
            created_at = utc_now_iso()
            sha256_hex = hasher.hexdigest()

            with get_conn(cfg.database_path) as conn:
                conn.execute(
                    """
                    INSERT INTO audio_clips (
                        id, filename, original_format, original_path, working_path,
                        duration_sec, sample_rate, channels, file_size_bytes, sha256,
                        peaks_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        audio_id,
                        raw_name,
                        ext.lstrip("."),
                        str(orig_path),
                        str(working_path),
                        duration_sec,
                        sr,
                        channels,
                        total_bytes,
                        sha256_hex,
                        json.dumps(peaks),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
            return _row_to_audio_out(row)
        except HTTPException:
            for p in (orig_path, working_path, raw_wav_path):
                p.unlink(missing_ok=True)
            raise
        except MediaValidationError as exc:
            for p in (orig_path, working_path, raw_wav_path):
                p.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            for p in (orig_path, working_path, raw_wav_path):
                p.unlink(missing_ok=True)
            raise HTTPException(status_code=500, detail=f"Audio ingestion failed: {exc}") from exc

    @app.get("/api/audio", response_model=list[AudioClipOut], tags=["Audio"])
    def list_audio_clips() -> list[AudioClipOut]:
        with get_conn(cfg.database_path) as conn:
            rows = conn.execute("SELECT * FROM audio_clips ORDER BY created_at DESC, rowid DESC").fetchall()
        return [_row_to_audio_out(r) for r in rows]

    @app.get("/api/audio/{audio_id}", response_model=AudioClipOut, tags=["Audio"])
    def get_audio_clip(audio_id: str) -> AudioClipOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")
        return _row_to_audio_out(row)

    @app.get("/api/audio/{audio_id}/waveform", response_model=WaveformOut, tags=["Audio"])
    def get_audio_waveform(audio_id: str) -> WaveformOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")
        return WaveformOut(
            target_id=audio_id,
            kind="audio",
            duration_sec=row["duration_sec"],
            sample_rate=row["sample_rate"],
            peaks=parse_peaks(row["peaks_json"]),
        )

    @app.get("/api/audio/{audio_id}/file", tags=["Audio"])
    def get_audio_file(audio_id: str, download: bool = Query(default=False)) -> FileResponse:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")
        raw_wav = cfg.working_dir / f"{audio_id}_raw.wav"
        target_path = raw_wav if raw_wav.is_file() else Path(row["working_path"])
        if not target_path.is_file():
            raise HTTPException(status_code=404, detail="Audio file is missing on disk.")
        stem = _safe_filename_stem(row["filename"])
        headers = (
            {"Content-Disposition": f'attachment; filename="{stem}_original.wav"'} if download else None
        )
        return FileResponse(target_path, media_type="audio/wav", headers=headers)

    @app.delete("/api/audio/{audio_id}", response_model=DeleteOut, tags=["Audio"])
    def delete_audio_clip(audio_id: str) -> DeleteOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")
            render_rows = conn.execute(
                "SELECT output_path FROM renders WHERE audio_id = ?", (audio_id,)
            ).fetchall()
            conn.execute("DELETE FROM audio_clips WHERE id = ?", (audio_id,))
            conn.commit()

        for path_str in (row["original_path"], row["working_path"]):
            Path(path_str).unlink(missing_ok=True)
        (cfg.working_dir / f"{audio_id}_raw.wav").unlink(missing_ok=True)
        for r in render_rows:
            Path(r["output_path"]).unlink(missing_ok=True)
        return DeleteOut(deleted=True, id=audio_id)

    # ------------------------------------------------------------------
    # Presets (Built-in + Custom CRUD)
    # ------------------------------------------------------------------
    @app.get("/api/presets", response_model=list[PresetOut], tags=["Presets"])
    def list_presets() -> list[PresetOut]:
        with get_conn(cfg.database_path) as conn:
            rows = conn.execute(
                """
                SELECT * FROM presets
                ORDER BY is_builtin DESC,
                         CASE category
                             WHEN 'natural' THEN 1
                             WHEN 'media' THEN 2
                             WHEN 'scifi' THEN 3
                             ELSE 4
                         END,
                         created_at DESC,
                         name ASC
                """
            ).fetchall()
        return [_row_to_preset_out(r) for r in rows]

    @app.get("/api/presets/{preset_id}", response_model=PresetOut, tags=["Presets"])
    def get_preset(preset_id: str) -> PresetOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found.")
        return _row_to_preset_out(row)

    @app.post("/api/presets", response_model=PresetOut, status_code=201, tags=["Presets"])
    def create_preset(payload: PresetCreate) -> PresetOut:
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=422, detail="Preset name cannot be blank.")
        preset_id = f"custom-{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        with get_conn(cfg.database_path) as conn:
            existing = conn.execute("SELECT id FROM presets WHERE LOWER(name) = LOWER(?)", (name,)).fetchone()
            if existing:
                raise HTTPException(status_code=409, detail=f"A preset named '{name}' already exists.")
            conn.execute(
                """
                INSERT INTO presets (id, name, category, description, is_builtin, params_json, created_at, updated_at)
                VALUES (?, ?, 'custom', ?, 0, ?, ?, ?)
                """,
                (preset_id, name, payload.description.strip(), payload.params.model_dump_json(), now, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
        return _row_to_preset_out(row)

    @app.put("/api/presets/{preset_id}", response_model=PresetOut, tags=["Presets"])
    def update_preset(preset_id: str, payload: PresetUpdate) -> PresetOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found.")
            if row["is_builtin"]:
                raise HTTPException(
                    status_code=403,
                    detail="Built-in presets cannot be modified. Duplicate it into a custom preset instead.",
                )
            new_name = payload.name.strip() if payload.name is not None else row["name"]
            if not new_name:
                raise HTTPException(status_code=422, detail="Preset name cannot be blank.")
            collision = conn.execute(
                "SELECT id FROM presets WHERE LOWER(name) = LOWER(?) AND id != ?",
                (new_name, preset_id),
            ).fetchone()
            if collision:
                raise HTTPException(status_code=409, detail=f"A preset named '{new_name}' already exists.")

            new_desc = (
                payload.description.strip() if payload.description is not None else row["description"]
            )
            new_params_json = (
                payload.params.model_dump_json() if payload.params is not None else row["params_json"]
            )
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE presets
                SET name = ?, description = ?, params_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_name, new_desc, new_params_json, now, preset_id),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
        return _row_to_preset_out(updated)

    @app.post("/api/presets/{preset_id}/duplicate", response_model=PresetOut, status_code=201, tags=["Presets"])
    def duplicate_preset(preset_id: str, payload: PresetDuplicateRequest | None = None) -> PresetOut:
        with get_conn(cfg.database_path) as conn:
            src = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
            if not src:
                raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found.")

            base_name = (payload.name.strip() if payload and payload.name else f"{src['name']} (Copy)").strip()
            candidate = base_name
            suffix = 2
            while conn.execute("SELECT 1 FROM presets WHERE LOWER(name) = LOWER(?)", (candidate,)).fetchone():
                candidate = f"{base_name} {suffix}"
                suffix += 1

            new_id = f"custom-{uuid.uuid4().hex[:12]}"
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO presets (id, name, category, description, is_builtin, params_json, created_at, updated_at)
                VALUES (?, ?, 'custom', ?, 0, ?, ?, ?)
                """,
                (new_id, candidate, src["description"], src["params_json"], now, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM presets WHERE id = ?", (new_id,)).fetchone()
        return _row_to_preset_out(row)

    @app.delete("/api/presets/{preset_id}", response_model=DeleteOut, tags=["Presets"])
    def delete_preset(preset_id: str) -> DeleteOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM presets WHERE id = ?", (preset_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail=f"Preset '{preset_id}' not found.")
            if row["is_builtin"]:
                raise HTTPException(status_code=403, detail="Built-in presets cannot be deleted.")
            conn.execute("DELETE FROM presets WHERE id = ?", (preset_id,))
            conn.commit()
        return DeleteOut(deleted=True, id=preset_id)

    # ------------------------------------------------------------------
    # Processing, Render History & Lossless WAV Export
    # ------------------------------------------------------------------
    @app.post("/api/audio/{audio_id}/process", response_model=RenderOut, tags=["Processing"])
    def process_audio(audio_id: str, payload: RenderRequest) -> RenderOut:
        """Apply a preset or explicit DSP parameters to an audio clip and return the deterministic WAV render."""
        with get_conn(cfg.database_path) as conn:
            clip = conn.execute("SELECT * FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
            if not clip:
                raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")

            preset_row = None
            if payload.preset_id is not None:
                preset_row = conn.execute(
                    "SELECT * FROM presets WHERE id = ?", (payload.preset_id,)
                ).fetchone()
                if not preset_row:
                    raise HTTPException(status_code=404, detail=f"Preset '{payload.preset_id}' not found.")

            if payload.params is not None:
                resolved_params = payload.params
                resolved_preset_id = preset_row["id"] if preset_row else None
                resolved_preset_name = preset_row["name"] if preset_row else None
            elif preset_row is not None:
                resolved_params = parse_params(preset_row["params_json"])
                resolved_preset_id = preset_row["id"]
                resolved_preset_name = preset_row["name"]
            else:
                resolved_params = DspParams()
                resolved_preset_id = None
                resolved_preset_name = None

            params_hash = resolved_params.stable_hash()
            existing = conn.execute(
                """
                SELECT * FROM renders
                WHERE audio_id = ? AND params_hash = ?
                ORDER BY created_at DESC, rowid DESC LIMIT 1
                """,
                (audio_id, params_hash),
            ).fetchone()
            if existing and Path(existing["output_path"]).is_file():
                return _row_to_render_out(existing, cached=True)

        working_wav = Path(clip["working_path"])
        if not working_wav.is_file():
            raise HTTPException(status_code=404, detail="Working audio source is missing on disk.")

        render_id = uuid.uuid4().hex[:16]
        output_wav = cfg.renders_dir / f"{render_id}.wav"

        started = time.perf_counter()
        try:
            artifact = process_audio_file(
                working_wav=working_wav,
                output_wav=output_wav,
                params=resolved_params,
                ffmpeg_path=cfg.ffmpeg_path,
                sample_rate=cfg.canonical_sample_rate,
                peaks_count=cfg.waveform_peaks_count,
            )
        except MediaValidationError as exc:
            output_wav.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            output_wav.unlink(missing_ok=True)
            raise HTTPException(status_code=500, detail=f"DSP processing failed: {exc}") from exc

        elapsed_ms = int(round((time.perf_counter() - started) * 1000))
        created_at = utc_now_iso()

        with get_conn(cfg.database_path) as conn:
            conn.execute(
                """
                INSERT INTO renders (
                    id, audio_id, preset_id, preset_name, params_json, params_hash,
                    output_path, duration_sec, sample_rate, channels, file_size_bytes,
                    peaks_json, render_ms, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    render_id,
                    audio_id,
                    resolved_preset_id,
                    resolved_preset_name,
                    resolved_params.model_dump_json(),
                    params_hash,
                    str(output_wav),
                    artifact.duration_sec,
                    artifact.sample_rate,
                    artifact.channels,
                    artifact.file_size_bytes,
                    json.dumps(artifact.peaks),
                    elapsed_ms,
                    created_at,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM renders WHERE id = ?", (render_id,)).fetchone()
        return _row_to_render_out(row, cached=False)

    @app.get("/api/audio/{audio_id}/renders", response_model=list[RenderOut], tags=["Processing"])
    def list_clip_renders(audio_id: str) -> list[RenderOut]:
        with get_conn(cfg.database_path) as conn:
            clip = conn.execute("SELECT id FROM audio_clips WHERE id = ?", (audio_id,)).fetchone()
            if not clip:
                raise HTTPException(status_code=404, detail=f"Audio clip '{audio_id}' not found.")
            rows = conn.execute(
                "SELECT * FROM renders WHERE audio_id = ? ORDER BY created_at DESC, rowid DESC",
                (audio_id,),
            ).fetchall()
        return [_row_to_render_out(r, cached=True) for r in rows]

    @app.get("/api/renders/{render_id}", response_model=RenderOut, tags=["Processing"])
    def get_render(render_id: str) -> RenderOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM renders WHERE id = ?", (render_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Render '{render_id}' not found.")
        return _row_to_render_out(row, cached=True)

    @app.get("/api/renders/{render_id}/waveform", response_model=WaveformOut, tags=["Processing"])
    def get_render_waveform(render_id: str) -> WaveformOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM renders WHERE id = ?", (render_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Render '{render_id}' not found.")
        return WaveformOut(
            target_id=render_id,
            kind="render",
            duration_sec=row["duration_sec"],
            sample_rate=row["sample_rate"],
            peaks=parse_peaks(row["peaks_json"]),
        )

    @app.get("/api/renders/{render_id}/file", tags=["Processing"])
    def get_render_file(render_id: str, download: bool = Query(default=False)) -> FileResponse:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute(
                """
                SELECT r.*, a.filename AS clip_filename
                FROM renders r
                JOIN audio_clips a ON a.id = r.audio_id
                WHERE r.id = ?
                """,
                (render_id,),
            ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Render '{render_id}' not found.")
        out_path = Path(row["output_path"])
        if not out_path.is_file():
            raise HTTPException(status_code=404, detail="Rendered WAV file missing on disk.")

        stem = _safe_filename_stem(row["clip_filename"])
        tag = _safe_filename_stem(row["preset_name"] or "custom")
        headers = (
            {"Content-Disposition": f'attachment; filename="{stem}_{tag}.wav"'} if download else None
        )
        return FileResponse(out_path, media_type="audio/wav", headers=headers)

    @app.delete("/api/renders/{render_id}", response_model=DeleteOut, tags=["Processing"])
    def delete_render(render_id: str) -> DeleteOut:
        with get_conn(cfg.database_path) as conn:
            row = conn.execute("SELECT * FROM renders WHERE id = ?", (render_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail=f"Render '{render_id}' not found.")
            conn.execute("DELETE FROM renders WHERE id = ?", (render_id,))
            conn.commit()
        Path(row["output_path"]).unlink(missing_ok=True)
        return DeleteOut(deleted=True, id=render_id)

    return app


app = create_app()

