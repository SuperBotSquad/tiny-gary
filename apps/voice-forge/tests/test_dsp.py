"""Deterministic DSP engine tests exercising real FFmpeg/Rubberband + NumPy effects."""

from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

import numpy as np
import pytest

from app.dsp.media import check_rubberband_filter, read_wav_float, write_wav_pcm32
from app.dsp.pipeline import process_audio_file
from app.presets import BUILTIN_PRESETS
from app.schemas import DspParams


def _make_voice_like_signal(sample_rate: int = 48000, duration_sec: float = 1.2) -> np.ndarray:
    """Create a deterministic voiced harmonic pulse train + vibrato envelope for DSP testing."""
    n = int(sample_rate * duration_sec)
    t = np.arange(n, dtype=np.float64) / float(sample_rate)
    f0 = 140.0 + 18.0 * np.sin(2.0 * np.pi * 2.2 * t)
    phase = 2.0 * np.pi * np.cumsum(f0) / float(sample_rate)
    sig = (
        0.45 * np.sin(phase)
        + 0.28 * np.sin(2.0 * phase)
        + 0.16 * np.sin(3.0 * phase)
        + 0.08 * np.sin(5.0 * phase)
    )
    # Speech-like syllable amplitude envelope
    env = np.clip(np.sin(np.pi * t / duration_sec), 0.0, 1.0) * (0.6 + 0.4 * np.sin(2.0 * np.pi * 3.0 * t))
    mono = 0.5 * sig * env
    return np.column_stack([mono, mono])


@pytest.fixture()
def ffmpeg_bin() -> str:
    path = shutil.which("ffmpeg")
    assert path is not None, "ffmpeg must be installed on PATH for DSP tests"
    assert check_rubberband_filter(path), "ffmpeg build must include librubberband"
    return path


def test_passthrough_preserves_signal_cleanly(tmp_path: Path, ffmpeg_bin: str) -> None:
    src = tmp_path / "src.wav"
    out = tmp_path / "out.wav"
    signal = _make_voice_like_signal()
    write_wav_pcm32(src, signal, 48000)

    artifact = process_audio_file(src, out, DspParams(), ffmpeg_path=ffmpeg_bin)
    assert out.is_file()
    assert artifact.sample_rate == 48000
    assert artifact.channels == 2
    assert len(artifact.peaks) == 600

    out_samples, out_sr = read_wav_float(out)
    assert out_sr == 48000
    assert out_samples.shape == signal.shape
    max_diff = float(np.max(np.abs(out_samples - signal)))
    assert max_diff < 1e-4  # 16-bit quantization ceiling only


def test_dsp_is_bit_exact_deterministic(tmp_path: Path, ffmpeg_bin: str) -> None:
    src = tmp_path / "src.wav"
    out1 = tmp_path / "out1.wav"
    out2 = tmp_path / "out2.wav"
    write_wav_pcm32(src, _make_voice_like_signal(), 48000)

    params = DspParams(
        pitch_semitones=-5.0,
        formant_shift_semitones=-2.5,
        speed=0.9,
        eq_low_db=4.0,
        ring_mod_hz=38.0,
        ring_mod_mix=0.5,
        drive=0.4,
        distortion_mode="grit",
        reverb_space="cathedral",
        reverb_mix=0.35,
        reverb_decay=1.4,
        shimmer=0.3,
        delay_ms=110.0,
        delay_mix=0.2,
    )
    process_audio_file(src, out1, params, ffmpeg_path=ffmpeg_bin)
    process_audio_file(src, out2, params, ffmpeg_path=ffmpeg_bin)

    hash1 = hashlib.sha256(out1.read_bytes()).hexdigest()
    hash2 = hashlib.sha256(out2.read_bytes()).hexdigest()
    assert hash1 == hash2


def test_all_builtin_presets_render_cleanly_within_safety_ceiling(
    tmp_path: Path, ffmpeg_bin: str
) -> None:
    src = tmp_path / "src.wav"
    write_wav_pcm32(src, _make_voice_like_signal(duration_sec=0.8), 48000)

    for preset in BUILTIN_PRESETS:
        out = tmp_path / f"{preset.id}.wav"
        artifact = process_audio_file(src, out, preset.params, ffmpeg_path=ffmpeg_bin)
        assert artifact.duration_sec > 0.5
        samples, sr = read_wav_float(out)
        assert sr == 48000
        assert not np.any(np.isnan(samples)), f"NaNs in preset {preset.id}"
        peak = float(np.max(np.abs(samples)))
        assert 0.01 < peak <= 0.96, f"Unexpected peak {peak} for preset {preset.id}"


def test_speed_scaling_changes_duration_accurately(tmp_path: Path, ffmpeg_bin: str) -> None:
    src = tmp_path / "src.wav"
    out_fast = tmp_path / "fast.wav"
    out_tape = tmp_path / "tape.wav"
    write_wav_pcm32(src, _make_voice_like_signal(duration_sec=1.6), 48000)

    fast = process_audio_file(src, out_fast, DspParams(speed=2.0, tape_link=False), ffmpeg_path=ffmpeg_bin)
    tape = process_audio_file(src, out_tape, DspParams(speed=0.5, tape_link=True), ffmpeg_path=ffmpeg_bin)

    assert 0.65 <= fast.duration_sec <= 0.95
    assert 2.9 <= tape.duration_sec <= 3.5

