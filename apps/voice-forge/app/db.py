"""SQLite persistence layer for audio clips, presets, and deterministic renders."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from .presets import BUILTIN_PRESETS
from .schemas import DspParams


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def init_db(db_path: Path) -> None:
    """Create schema tables if needed and seed built-in presets idempotently."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS audio_clips (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                original_format TEXT NOT NULL,
                original_path TEXT NOT NULL,
                working_path TEXT NOT NULL,
                duration_sec REAL NOT NULL,
                sample_rate INTEGER NOT NULL,
                channels INTEGER NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                peaks_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS presets (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                is_builtin INTEGER NOT NULL DEFAULT 0,
                params_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS renders (
                id TEXT PRIMARY KEY,
                audio_id TEXT NOT NULL REFERENCES audio_clips(id) ON DELETE CASCADE,
                preset_id TEXT REFERENCES presets(id) ON DELETE SET NULL,
                preset_name TEXT,
                params_json TEXT NOT NULL,
                params_hash TEXT NOT NULL,
                output_path TEXT NOT NULL,
                duration_sec REAL NOT NULL,
                sample_rate INTEGER NOT NULL,
                channels INTEGER NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                peaks_json TEXT NOT NULL,
                render_ms INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_renders_lookup
                ON renders(audio_id, params_hash);
            """
        )
        now = utc_now_iso()
        for preset in BUILTIN_PRESETS:
            params_json = preset.params.model_dump_json()
            conn.execute(
                """
                INSERT INTO presets (id, name, category, description, is_builtin, params_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    category = excluded.category,
                    description = excluded.description,
                    is_builtin = 1,
                    params_json = excluded.params_json,
                    updated_at = excluded.updated_at
                """,
                (
                    preset.id,
                    preset.name,
                    preset.category,
                    preset.description,
                    params_json,
                    now,
                    now,
                ),
            )
        conn.commit()


@contextmanager
def get_conn(db_path: Path) -> Iterator[sqlite3.Connection]:
    """Open a configured SQLite connection with row factory enabled."""
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
    finally:
        conn.close()


def parse_params(params_json: str) -> DspParams:
    """Deserialize validated DspParams from JSON."""
    return DspParams.model_validate_json(params_json)


def parse_peaks(peaks_json: str) -> list[float]:
    """Deserialize peak amplitude list from JSON."""
    return [float(v) for v in json.loads(peaks_json)]

