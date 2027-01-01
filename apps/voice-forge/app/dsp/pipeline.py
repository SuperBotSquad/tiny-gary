"""End-to-end deterministic audio DSP pipeline combining FFmpeg/Rubberband and NumPy DSP."""

from __future__ import annotations

import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ..schemas import DspParams
from .effects import (
    apply_convolution_reverb,
    apply_delay,
    apply_modulation,
    apply_output_gain_and_limiter,
    apply_saturation_and_bitcrush,
    apply_waver,
)
from .media import (
    MediaValidationError,
    extract_waveform_peaks,
    read_wav_float,
    write_wav_pcm16,
)


@dataclass(frozen=True)
class RenderArtifact:
    """Result produced by running the deterministic DSP pipeline."""

    output_path: Path
    duration_sec: float
    sample_rate: int
    channels: int
    file_size_bytes: int
    peaks: list[float]


def _build_ffmpeg_filter_chain(params: DspParams, sample_rate: int) -> list[str]:
    """Build deterministic FFmpeg audio filter steps for pitch, formant, speed, EQ, and bandpass."""
    filters: list[str] = []

    if params.tape_link:
        if abs(params.speed - 1.0) > 1e-4:
            filters.append(f"asetrate={sample_rate * params.speed:.8f}")
            filters.append(f"aresample={sample_rate}")
    else:
        pitch_ratio = 2.0 ** (params.pitch_semitones / 12.0)
        formant_ratio = 2.0 ** (params.formant_shift_semitones / 12.0)
        speed_ratio = params.speed

        needs_time_pitch = (
            abs(params.pitch_semitones) > 1e-4
            or abs(params.formant_shift_semitones) > 1e-4
            or abs(speed_ratio - 1.0) > 1e-4
        )
        if needs_time_pitch:
            if abs(params.formant_shift_semitones) <= 1e-4:
                formant_mode = "preserved" if params.formant_preserve else "shifted"
                filters.append(
                    f"rubberband=pitch={pitch_ratio:.8f}:tempo={speed_ratio:.8f}:formant={formant_mode}"
                )
            else:
                effective_formant = formant_ratio if params.formant_preserve else formant_ratio * pitch_ratio
                effective_formant = min(4.0, max(0.25, effective_formant))
                rb_pitch = min(8.0, max(0.125, pitch_ratio / effective_formant))
                rb_tempo = min(8.0, max(0.125, speed_ratio / effective_formant))
                filters.append(f"asetrate={sample_rate * effective_formant:.8f}")
                filters.append(f"aresample={sample_rate}")
                filters.append(
                    f"rubberband=pitch={rb_pitch:.8f}:tempo={rb_tempo:.8f}:formant=preserved"
                )

    if abs(params.eq_low_db) > 0.05:
        filters.append(f"equalizer=f=160:t=q:w=0.8:g={params.eq_low_db:.3f}")
    if abs(params.eq_mid_db) > 0.05:
        filters.append(f"equalizer=f=1400:t=q:w=1.0:g={params.eq_mid_db:.3f}")
    if abs(params.eq_high_db) > 0.05:
        filters.append(f"equalizer=f=6500:t=q:w=0.7:g={params.eq_high_db:.3f}")

    if params.bandpass_low_hz > 20.5:
        filters.append(f"highpass=f={params.bandpass_low_hz:.1f}:poles=2")
    if params.bandpass_high_hz < 19999.0:
        filters.append(f"lowpass=f={params.bandpass_high_hz:.1f}:poles=2")

    if params.de_ai_polish == "warm_studio":
        filters.extend([
            "equalizer=f=220:t=q:w=1.2:g=2.2",
            "equalizer=f=3800:t=q:w=1.8:g=-3.0",
            "equalizer=f=6200:t=q:w=2.0:g=-2.5",
            "compand=attacks=0.015:decays=0.18:points=-80/-90|-42/-47|-28/-28|0/0",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
        ])
    elif params.de_ai_polish == "deep_broadcast":
        filters.extend([
            "equalizer=f=200:t=q:w=1.1:g=3.0",
            "equalizer=f=3600:t=q:w=1.6:g=-4.0",
            "equalizer=f=6000:t=q:w=1.8:g=-3.5",
            "compand=attacks=0.012:decays=0.14:points=-80/-95|-40/-48|-26/-26|0/0",
            "acompressor=threshold=-18dB:ratio=2.2:attack=10:release=120",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
        ])

    return filters


def _run_ffmpeg_stage(
    src_wav: Path,
    dst_wav: Path,
    filters: list[str],
    ffmpeg_path: str,
    sample_rate: int,
) -> None:
    """Execute FFmpeg filter chain into a 32-bit PCM intermediate WAV."""
    cmd = [
        ffmpeg_path,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src_wav),
        "-af",
        ",".join(filters),
        "-ar",
        str(sample_rate),
        "-c:a",
        "pcm_s32le",
        str(dst_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        detail = (proc.stderr or "").strip() or "FFmpeg processing failed."
        raise MediaValidationError(f"DSP filter error: {detail}")


def _compute_tail_pad_samples(params: DspParams, sample_rate: int) -> int:
    """Determine silence padding needed so delay echoes and reverb tails decay naturally."""
    tail_sec = 0.0
    if params.delay_ms > 0.0 and params.delay_mix > 1e-4:
        echo_sec = (params.delay_ms / 1000.0) * (1.0 + 4.0 * params.delay_feedback)
        tail_sec = max(tail_sec, echo_sec)
    if params.reverb_space != "none" and params.reverb_mix > 1e-4:
        tail_sec = max(tail_sec, params.reverb_decay)
    return int(round(min(4.5, tail_sec) * sample_rate))


def _trim_silence_tail(samples: np.ndarray, min_frames: int, sample_rate: int) -> np.ndarray:
    """Trim padded silence once tail decays below -72 dBFS while preserving all dry content."""
    if samples.shape[0] <= min_frames:
        return samples
    threshold = 2.5e-4  # ~ -72 dBFS
    env = np.max(np.abs(samples[min_frames:]), axis=1)
    active = np.where(env > threshold)[0]
    if active.size == 0:
        keep_extra = int(0.05 * sample_rate)
        return samples[: min(samples.shape[0], min_frames + keep_extra)]
    last_active = int(active[-1]) + 1
    fade_pad = int(0.04 * sample_rate)
    end = min(samples.shape[0], min_frames + last_active + fade_pad)
    return samples[:end]


def process_audio_file(
    working_wav: Path,
    output_wav: Path,
    params: DspParams,
    ffmpeg_path: str,
    sample_rate: int = 48000,
    peaks_count: int = 600,
) -> RenderArtifact:
    """Run the complete deterministic DSP pipeline on a canonical working WAV."""
    filters = _build_ffmpeg_filter_chain(params, sample_rate)
    needs_shimmer = (
        params.reverb_space != "none"
        and params.reverb_mix > 1e-4
        and params.shimmer > 1e-4
    )

    with tempfile.TemporaryDirectory(prefix="vf_dsp_") as tmp_dir:
        tmp = Path(tmp_dir)
        stage1_wav = working_wav
        if filters:
            stage1_wav = tmp / "stage1.wav"
            _run_ffmpeg_stage(working_wav, stage1_wav, filters, ffmpeg_path, sample_rate)

        samples, sr = read_wav_float(stage1_wav)
        dry_frames = samples.shape[0]

        samples = apply_waver(samples, sr, params.waver_depth, params.waver_rate_hz)
        samples = apply_modulation(
            samples,
            sr,
            params.ring_mod_hz,
            params.ring_mod_mix,
            params.am_rate_hz,
            params.am_depth,
        )
        samples = apply_saturation_and_bitcrush(
            samples,
            params.drive,
            params.distortion_mode,
            params.bitcrush_bits,
        )

        shimmer_samples: np.ndarray | None = None
        if needs_shimmer:
            shimmer_wav = tmp / "shimmer_oct.wav"
            # Generate octave-up harmonic exciter directly from the Stage 1 signal
            _run_ffmpeg_stage(
                stage1_wav,
                shimmer_wav,
                ["rubberband=pitch=2.0:tempo=1.0:formant=preserved", "highpass=f=320:poles=2"],
                ffmpeg_path,
                sr,
            )
            shimmer_raw, _ = read_wav_float(shimmer_wav)
            shimmer_samples = apply_waver(shimmer_raw, sr, params.waver_depth, params.waver_rate_hz)

        pad_samples = _compute_tail_pad_samples(params, sr)
        if pad_samples > 0 and dry_frames > 0:
            pad_block = np.zeros((pad_samples, samples.shape[1]), dtype=np.float64)
            samples = np.vstack([samples, pad_block])
            if shimmer_samples is not None:
                shim_pad = np.zeros((pad_samples, shimmer_samples.shape[1]), dtype=np.float64)
                shimmer_samples = np.vstack([shimmer_samples, shim_pad])

        samples = apply_delay(samples, sr, params.delay_ms, params.delay_feedback, params.delay_mix)
        samples = apply_convolution_reverb(
            samples,
            sr,
            params.reverb_space,
            params.reverb_mix,
            params.reverb_decay,
            params.shimmer,
            shimmer_samples=shimmer_samples,
        )
        if pad_samples > 0:
            samples = _trim_silence_tail(samples, dry_frames, sr)

        samples = apply_output_gain_and_limiter(samples, params.output_gain_db)
        write_wav_pcm16(output_wav, samples, sr)

    peaks = extract_waveform_peaks(samples, num_buckets=peaks_count)
    duration_sec = round(float(samples.shape[0]) / float(sr), 4) if sr > 0 else 0.0
    file_size = output_wav.stat().st_size
    channels = samples.shape[1] if samples.ndim == 2 else 1

    return RenderArtifact(
        output_path=output_wav,
        duration_sec=duration_sec,
        sample_rate=sr,
        channels=channels,
        file_size_bytes=file_size,
        peaks=peaks,
    )

