"""Deterministic NumPy digital signal processing effects."""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from ..schemas import DistortionMode, ReverbSpace

_IR_SEEDS: dict[ReverbSpace, int] = {
    "none": 0,
    "small_room": 42,
    "cathedral": 137,
    "canyon": 909,
}


def apply_waver(
    samples: np.ndarray,
    sample_rate: int,
    depth: float,
    rate_hz: float,
) -> np.ndarray:
    """Apply subtle deterministic pitch vibrato and amplitude tremble for aged/waver texture."""
    if depth <= 1e-4 or samples.shape[0] < 4:
        return samples

    n_frames, n_channels = samples.shape
    t = np.arange(n_frames, dtype=np.float64) / float(sample_rate)
    base_idx = np.arange(n_frames, dtype=np.float64)

    max_excursion = depth * 0.0022 * sample_rate
    pitch_lfo = 0.5 + 0.5 * np.sin(2.0 * np.pi * rate_hz * t)
    read_idx = np.clip(base_idx - max_excursion * pitch_lfo, 0.0, float(n_frames - 1))

    out = np.empty_like(samples)
    for ch in range(n_channels):
        out[:, ch] = np.interp(read_idx, base_idx, samples[:, ch])

    amp_trem = 1.0 - (depth * 0.14) * (0.5 + 0.5 * np.sin(2.0 * np.pi * (rate_hz * 1.13) * t + 0.7))
    return out * amp_trem[:, None]


def apply_modulation(
    samples: np.ndarray,
    sample_rate: int,
    ring_mod_hz: float,
    ring_mod_mix: float,
    am_rate_hz: float,
    am_depth: float,
) -> np.ndarray:
    """Apply bipolar ring modulation and/or rapid unipolar amplitude modulation."""
    out = samples
    n_frames = out.shape[0]
    if n_frames == 0:
        return out

    needs_t = (ring_mod_hz > 0.0 and ring_mod_mix > 0.0) or (am_rate_hz > 0.0 and am_depth > 0.0)
    if not needs_t:
        return out

    t = np.arange(n_frames, dtype=np.float64) / float(sample_rate)

    if ring_mod_hz > 0.0 and ring_mod_mix > 0.0:
        carrier = np.sin(2.0 * np.pi * ring_mod_hz * t)[:, None]
        ring_wet = out * carrier
        out = (1.0 - ring_mod_mix) * out + ring_mod_mix * ring_wet

    if am_rate_hz > 0.0 and am_depth > 0.0:
        am_mod = (1.0 - am_depth) + am_depth * 0.5 * (1.0 + np.sin(2.0 * np.pi * am_rate_hz * t))
        out = out * am_mod[:, None]

    return out


def apply_saturation_and_bitcrush(
    samples: np.ndarray,
    drive: float,
    mode: DistortionMode,
    bitcrush_bits: int,
) -> np.ndarray:
    """Apply waveshaper saturation/overdrive and optional bit-depth reduction."""
    out = samples
    if out.shape[0] == 0:
        return out

    if drive > 1e-4:
        pre_gain = 1.0 + drive * 9.0
        if mode == "warm":
            norm = np.tanh(pre_gain)
            shaped = np.tanh(pre_gain * out) / norm
        elif mode == "grit":
            bias = 0.14 * drive
            dc_offset = np.tanh(bias)
            shaped = (np.tanh(pre_gain * 1.2 * out + bias) - dc_offset) / np.tanh(pre_gain * 1.2 + bias)
        else:  # "harsh"
            threshold = max(0.35, 0.92 - 0.45 * drive)
            hard = np.clip(pre_gain * 1.25 * out, -threshold, threshold) / threshold
            soft = np.tanh(pre_gain * out) / np.tanh(pre_gain)
            shaped = 0.65 * hard + 0.35 * soft

        # Preserve reasonable perceived loudness parity against the dry signal
        in_rms = float(np.sqrt(np.mean(out * out)) + 1e-9)
        out_rms = float(np.sqrt(np.mean(shaped * shaped)) + 1e-9)
        makeup = min(1.8, max(0.55, in_rms / out_rms))
        out = shaped * makeup

    if bitcrush_bits < 16:
        levels = float(2 ** (bitcrush_bits - 1))
        out = np.round(out * levels) / levels

    return out


def apply_delay(
    samples: np.ndarray,
    sample_rate: int,
    delay_ms: float,
    feedback: float,
    mix: float,
) -> np.ndarray:
    """Apply vectorized sample-accurate feedback echo/slapback delay."""
    if delay_ms <= 0.0 or mix <= 1e-4 or samples.shape[0] == 0:
        return samples

    delay_samples = max(1, int(round(delay_ms * sample_rate / 1000.0)))
    n_frames = samples.shape[0]
    if delay_samples >= n_frames:
        return samples

    wet = np.zeros_like(samples)
    for start in range(delay_samples, n_frames, delay_samples):
        end = min(start + delay_samples, n_frames)
        src_start = start - delay_samples
        span = end - start
        wet[start:end] = (
            samples[src_start : src_start + span] + feedback * wet[src_start : src_start + span]
        )

    return (1.0 - mix) * samples + mix * wet


def _lowpass_1pole(signal: np.ndarray, alpha: float) -> np.ndarray:
    """Simple deterministic 1-pole damping filter for natural room absorption."""
    out = np.empty_like(signal)
    acc = 0.0
    one_minus = 1.0 - alpha
    for i in range(len(signal)):
        acc = one_minus * signal[i] + alpha * acc
        out[i] = acc
    return out


@lru_cache(maxsize=32)
def _build_impulse_response_cached(
    space: ReverbSpace,
    sample_rate: int,
    decay_key: float,
) -> np.ndarray:
    """Generate and cache a deterministic, immutable room impulse response."""
    if space == "none":
        arr = np.array([1.0], dtype=np.float64)
        arr.setflags(write=False)
        return arr

    rng = np.random.default_rng(_IR_SEEDS[space])
    effective_decay = decay_key if space != "small_room" else min(decay_key, 1.8)
    ir_len = max(int(0.15 * sample_rate), int(round(effective_decay * sample_rate)))
    t = np.arange(ir_len, dtype=np.float64) / float(sample_rate)

    noise = rng.standard_normal(ir_len)
    if space == "small_room":
        env = np.exp(-6.9 * t / max(0.1, effective_decay))
        ir = noise * env
        for tap_ms, gain in ((7.0, 0.65), (14.0, 0.45), (23.0, 0.30), (34.0, 0.18)):
            idx = int(round(tap_ms * sample_rate / 1000.0))
            if idx < ir_len:
                ir[idx] += gain
        ir = _lowpass_1pole(ir, 0.62)
    elif space == "cathedral":
        attack_samples = max(1, int(0.035 * sample_rate))
        attack = np.ones(ir_len, dtype=np.float64)
        attack[:attack_samples] = np.linspace(0.0, 1.0, attack_samples)
        env = attack * np.exp(-6.2 * t / max(0.2, effective_decay))
        ir = noise * env
        for tap_ms, gain in ((19.0, 0.40), (41.0, 0.34), (73.0, 0.25), (112.0, 0.18)):
            idx = int(round(tap_ms * sample_rate / 1000.0))
            if idx < ir_len:
                ir[idx] += gain
        ir = _lowpass_1pole(ir, 0.72)
    else:  # "canyon"
        env = np.exp(-5.0 * t / max(0.3, effective_decay)) * 0.45
        ir = noise * env
        for tap_ms, gain in ((85.0, 0.72), (175.0, 0.54), (290.0, 0.38), (430.0, 0.25), (610.0, 0.15)):
            idx = int(round(tap_ms * sample_rate / 1000.0))
            if idx < ir_len:
                ir[idx] += gain
        ir = _lowpass_1pole(ir, 0.55)

    energy = float(np.sqrt(np.sum(ir * ir)) + 1e-12)
    normalized = ir / energy
    normalized.setflags(write=False)
    return normalized


def build_impulse_response(
    space: ReverbSpace,
    sample_rate: int,
    decay_sec: float,
) -> np.ndarray:
    """Return a deterministic impulse response for the requested acoustic space."""
    return _build_impulse_response_cached(space, sample_rate, round(float(decay_sec), 3))


def apply_convolution_reverb(
    samples: np.ndarray,
    sample_rate: int,
    space: ReverbSpace,
    mix: float,
    decay_sec: float,
    shimmer: float,
    shimmer_samples: np.ndarray | None = None,
) -> np.ndarray:
    """Convolve audio with a deterministic acoustic IR and optional octave-up shimmer exciter."""
    if space == "none" or mix <= 1e-4 or samples.shape[0] == 0:
        return samples

    ir = build_impulse_response(space, sample_rate, decay_sec)
    exciter = samples
    if shimmer > 1e-4 and shimmer_samples is not None and shimmer_samples.shape[0] > 0:
        n_frames = samples.shape[0]
        aligned = np.zeros_like(samples)
        copy_len = min(n_frames, shimmer_samples.shape[0])
        aligned[:copy_len] = shimmer_samples[:copy_len, : samples.shape[1]]
        shimmer_weight = 0.65 * shimmer
        exciter = (1.0 - 0.35 * shimmer) * samples + shimmer_weight * aligned

    n_sig = exciter.shape[0]
    n_ir = ir.shape[0]
    n_fft = 1 << (n_sig + n_ir - 2).bit_length()
    ir_fft = np.fft.rfft(ir, n=n_fft)

    wet = np.empty_like(samples)
    for ch in range(samples.shape[1]):
        sig_fft = np.fft.rfft(exciter[:, ch], n=n_fft)
        conv = np.fft.irfft(sig_fft * ir_fft, n=n_fft)
        wet[:, ch] = conv[:n_sig]

    return (1.0 - mix) * samples + mix * wet


def apply_output_gain_and_limiter(samples: np.ndarray, output_gain_db: float) -> np.ndarray:
    """Apply master dB gain trim followed by a transparent soft-knee peak limiter at -0.5 dBFS."""
    if samples.size == 0:
        return samples

    out = samples
    if abs(output_gain_db) > 1e-4:
        out = out * (10.0 ** (output_gain_db / 20.0))

    threshold = 0.85
    ceiling = 0.944  # -0.5 dBFS
    headroom = ceiling - threshold
    abs_val = np.abs(out)
    over = abs_val > threshold
    if np.any(over):
        excess = abs_val[over] - threshold
        compressed = threshold + headroom * np.tanh(excess / headroom)
        out = out.copy()
        out[over] = np.sign(out[over]) * compressed
    return out
