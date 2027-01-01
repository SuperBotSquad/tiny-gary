"""Application configuration loaded from environment variables and optional .env file."""

from __future__ import annotations

import os
import shutil
from dataclasses import dataclass
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv_file(env_path: Path) -> None:
    """Populate missing environment variables from a local .env file."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def _resolve_path(raw: str, base: Path) -> Path:
    path = Path(raw)
    return path if path.is_absolute() else (base / path).resolve()


def _resolve_db_path(raw: str, base: Path) -> Path:
    cleaned = raw
    if cleaned.startswith("sqlite:///"):
        cleaned = cleaned[len("sqlite:///") :]
    return _resolve_path(cleaned, base)


@dataclass(frozen=True)
class Settings:
    """Runtime settings for Voice Forge."""

    app_root: Path
    host: str
    port: int
    storage_dir: Path
    originals_dir: Path
    working_dir: Path
    renders_dir: Path
    database_path: Path
    ffmpeg_path: str
    ffprobe_path: str
    max_upload_bytes: int
    canonical_sample_rate: int = 48000
    waveform_peaks_count: int = 600

    def ensure_dirs(self) -> None:
        """Create required storage and database directories if missing."""
        for directory in (
            self.storage_dir,
            self.originals_dir,
            self.working_dir,
            self.renders_dir,
            self.database_path.parent,
        ):
            directory.mkdir(parents=True, exist_ok=True)


def load_settings() -> Settings:
    """Build Settings from the current environment."""
    _load_dotenv_file(APP_ROOT / ".env")

    storage_dir = _resolve_path(os.getenv("STORAGE_DIR", "./storage"), APP_ROOT)
    db_raw = os.getenv("DATABASE_URL", str(storage_dir / "voice_forge.db"))
    database_path = _resolve_db_path(db_raw, APP_ROOT)

    ffmpeg_path = os.getenv("FFMPEG_PATH") or shutil.which("ffmpeg") or "ffmpeg"
    ffprobe_path = os.getenv("FFPROBE_PATH") or shutil.which("ffprobe") or "ffprobe"
    max_mb = int(os.getenv("MAX_UPLOAD_MB", "50"))

    settings = Settings(
        app_root=APP_ROOT,
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "3200")),
        storage_dir=storage_dir,
        originals_dir=storage_dir / "originals",
        working_dir=storage_dir / "working",
        renders_dir=storage_dir / "renders",
        database_path=database_path,
        ffmpeg_path=ffmpeg_path,
        ffprobe_path=ffprobe_path,
        max_upload_bytes=max_mb * 1024 * 1024,
    )
    settings.ensure_dirs()
    return settings

