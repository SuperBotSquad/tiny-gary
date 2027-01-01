"""Audio file probing, canonical WAV transcoding, and waveform peak extraction."""

from __future__ import annotations

import json
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path

import numpy as np


class MediaValidationError(ValueError):
    """Raised when an uploaded file is not a valid or supported audio recording."""


@dataclass(frozen=True)
class AudioMetadata:
    """Normalized metadata extracted from an audio file."""

    duration_sec: float
    sample_rate: int
    channels: int
    codec_name: str
    format_name: str


def probe_audio(file_path: Path, ffprobe_path: str) -> AudioMetadata:
    """Inspect an audio file with ffprobe and validate that it contains playable audio."""
    cmd = [
        ffprobe_path,
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(file_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise MediaValidationError("Could not decode audio file. Ensure it is a valid WAV, MP3, FLAC, OGG, or M4A.")

    try:
        payload = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise MediaValidationError("Failed to read audio metadata.") from exc

    streams = payload.get("streams") or []
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if not audio_stream:
        raise MediaValidationError("No audio stream found in uploaded file.")

    fmt = payload.get("format") or {}
    raw_duration = audio_stream.get("duration") or fmt.get("duration")
    try:
        duration_sec = float(raw_duration)
    except (TypeError, ValueError):
        duration_sec = 0.0

    try:
        sample_rate = int(audio_stream.get("sample_rate") or 0)
    except (TypeError, ValueError):
        sample_rate = 0

    try:
        channels = int(audio_stream.get("channels") or 0)
    except (TypeError, ValueError):
        channels = 0

    if duration_sec <= 0.0 or sample_rate <= 0 or channels <= 0:
        raise MediaValidationError("Uploaded audio file appears empty or corrupted.")

    return AudioMetadata(
        duration_sec=duration_sec,
        sample_rate=sample_rate,
        channels=channels,
        codec_name=str(audio_stream.get("codec_name") or "unknown"),
        format_name=str(fmt.get("format_name") or "unknown"),
    )


def transcode_to_working_wav(
    src_path: Path,
    dst_wav: Path,
    ffmpeg_path: str,
    sample_rate: int = 48000,
    channels: int = 2,
) -> None:
    """Decode any supported audio input into canonical 32-bit PCM WAV for deterministic DSP."""
    target_channels = 1 if channels <= 1 else 2
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_path,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src_path),
        "-vn",
        "-sn",
        "-dn",
        "-ar",
        str(sample_rate),
        "-ac",
        str(target_channels),
        "-c:a",
        "pcm_s32le",
        str(dst_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        detail = (proc.stderr or "").strip() or "FFmpeg decode failed."
        raise MediaValidationError(f"Failed to normalize audio file: {detail}")


def read_wav_float(wav_path: Path) -> tuple[np.ndarray, int]:
    """Read a 16-bit or 32-bit PCM WAV file into float64 shape (frames, channels) in [-1, 1]."""
    with wave.open(str(wav_path), "rb") as wf:
        sample_rate = wf.getframerate()
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        n_frames = wf.getnframes()
        raw_bytes = wf.readframes(n_frames)

    if sampwidth == 2:
        data = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float64) / 32768.0
    elif sampwidth == 4:
        data = np.frombuffer(raw_bytes, dtype=np.int32).astype(np.float64) / 2147483648.0
    else:
        raise MediaValidationError(f"Unsupported internal WAV bit depth ({sampwidth * 8}-bit).")

    if channels > 0 and len(data) > 0:
        data = data.reshape(-1, channels)
    else:
        data = np.zeros((0, max(1, channels)), dtype=np.float64)
    return data, sample_rate


def write_wav_pcm32(wav_path: Path, samples: np.ndarray, sample_rate: int) -> None:
    """Write float64 audio (frames, channels) to uncompressed 32-bit PCM WAV."""
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples, -1.0, 1.0)
    int_data = np.round(clipped * 2147483647.0).astype("<i4")
    channels = 1 if int_data.ndim == 1 else int_data.shape[1]
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(4)
        wf.setframerate(sample_rate)
        wf.writeframes(int_data.tobytes())


def write_wav_pcm16(wav_path: Path, samples: np.ndarray, sample_rate: int) -> None:
    """Write float64 audio (frames, channels) to lossless 16-bit PCM WAV."""
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples, -1.0, 1.0)
    int_data = np.round(clipped * 32767.0).astype("<i2")
    channels = 1 if int_data.ndim == 1 else int_data.shape[1]
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(int_data.tobytes())


def extract_waveform_peaks(samples: np.ndarray, num_buckets: int = 600) -> list[float]:
    """Compute normalized [0.0, 1.0] peak amplitude buckets across the waveform."""
    if samples.size == 0 or num_buckets <= 0:
        return [0.0] * max(1, num_buckets)

    mono_abs = np.max(np.abs(samples), axis=1) if samples.ndim == 2 else np.abs(samples)
    total = len(mono_abs)
    if total < num_buckets:
        indices = np.linspace(0, total - 1, num=num_buckets).astype(int)
        return [round(float(mono_abs[i]), 4) for i in indices]

    edges = np.linspace(0, total, num=num_buckets + 1, dtype=int)
    peaks: list[float] = []
    for idx in range(num_buckets):
        start, end = int(edges[idx]), int(edges[idx + 1])
        val = float(np.max(mono_abs[start:end])) if end > start else 0.0
        peaks.append(round(min(1.0, val), 4))
    return peaks


def check_rubberband_filter(ffmpeg_path: str) -> bool:
    """Verify whether the configured ffmpeg binary supports librubberband."""
    proc = subprocess.run(
        [ffmpeg_path, "-hide_banner", "-h", "filter=rubberband"],
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode == 0 and "rubberband" in (proc.stdout or "").lower()

