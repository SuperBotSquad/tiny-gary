"""Pydantic schemas defining the strict UI and REST API parity contract."""

from __future__ import annotations

import hashlib
import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

DistortionMode = Literal["warm", "grit", "harsh"]
ReverbSpace = Literal["none", "small_room", "cathedral", "canyon"]
PresetCategory = Literal["natural", "media", "scifi", "custom"]
DeAiPolish = Literal["none", "warm_studio", "deep_broadcast"]


class DspParams(BaseModel):
    """Complete deterministic DSP parameter vector shared by UI and REST API."""

    model_config = ConfigDict(extra="forbid")

    # 1. Pitch & Speed
    pitch_semitones: float = Field(
        default=0.0,
        ge=-24.0,
        le=24.0,
        description="Independent pitch shift in semitones (-24 to +24). Ignored when tape_link=true.",
    )
    formant_preserve: bool = Field(
        default=True,
        description="Preserve natural vocal tract formants while pitch-shifting.",
    )
    formant_shift_semitones: float = Field(
        default=0.0,
        ge=-12.0,
        le=12.0,
        description="Independent vocal tract resonance shift in semitones (-12 deeper chest, +12 brighter).",
    )
    speed: float = Field(
        default=1.0,
        ge=0.25,
        le=3.0,
        description="Playback speed multiplier (0.25x to 3.0x).",
    )
    tape_link: bool = Field(
        default=False,
        description="Link pitch and speed together like analog tape or vinyl.",
    )

    # 2. Tone & Resonance Shaping
    eq_low_db: float = Field(
        default=0.0,
        ge=-18.0,
        le=18.0,
        description="Low warmth boost/cut around 160 Hz in dB.",
    )
    eq_mid_db: float = Field(
        default=0.0,
        ge=-18.0,
        le=18.0,
        description="Midrange presence boost/cut around 1400 Hz in dB.",
    )
    eq_high_db: float = Field(
        default=0.0,
        ge=-18.0,
        le=18.0,
        description="High air/brilliance boost/cut around 6500 Hz in dB.",
    )
    waver_depth: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Subtle aged vocal pitch/amplitude waver intensity (0 to 1).",
    )
    waver_rate_hz: float = Field(
        default=5.5,
        ge=1.0,
        le=12.0,
        description="Vocal waver modulation speed in Hz.",
    )

    # 3. Vocal Modulation
    ring_mod_hz: float = Field(
        default=0.0,
        ge=0.0,
        le=400.0,
        description="Bipolar ring-modulation carrier frequency in Hz (0 disables; 30-80 Hz for Dalek/robot).",
    )
    ring_mod_mix: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Wet/dry blend for ring modulation.",
    )
    am_rate_hz: float = Field(
        default=0.0,
        ge=0.0,
        le=120.0,
        description="Rapid amplitude modulation rate in Hz (0 disables).",
    )
    am_depth: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Amplitude modulation depth.",
    )

    # 4. Color & Saturation
    bandpass_low_hz: float = Field(
        default=20.0,
        ge=20.0,
        le=2000.0,
        description="High-pass cutoff frequency in Hz (20 = full low end).",
    )
    bandpass_high_hz: float = Field(
        default=20000.0,
        ge=1000.0,
        le=20000.0,
        description="Low-pass cutoff frequency in Hz (20000 = full treble).",
    )
    drive: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Saturation/overdrive intensity (0 to 1).",
    )
    distortion_mode: DistortionMode = Field(
        default="warm",
        description="Saturation curve: warm (tube tanh), grit (asymmetric diode), harsh (hard clip).",
    )
    bitcrush_bits: int = Field(
        default=16,
        ge=4,
        le=16,
        description="Bit-depth quantizer (16 = transparent/off; lower values add lo-fi grit).",
    )

    # 5. Acoustic Environment
    reverb_space: ReverbSpace = Field(
        default="none",
        description="Deterministic convolution reverb room profile.",
    )
    reverb_mix: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Reverb wet/dry mix.",
    )
    reverb_decay: float = Field(
        default=1.5,
        ge=0.1,
        le=6.0,
        description="Reverb decay length in seconds.",
    )
    shimmer: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Octave-up ambient shimmer blended into the reverb tail.",
    )
    delay_ms: float = Field(
        default=0.0,
        ge=0.0,
        le=1000.0,
        description="Echo/slapback delay time in milliseconds (0 disables).",
    )
    delay_feedback: float = Field(
        default=0.25,
        ge=0.0,
        le=0.85,
        description="Echo feedback amount (0 to 0.85).",
    )
    delay_mix: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Echo wet/dry mix.",
    )

    # 6. Output & De-AI Broadcast Polish
    de_ai_polish: DeAiPolish = Field(
        default="none",
        description="Optional De-AI broadcast polish curve to tame metallic vocoder shimmer and micro-reverb (none, warm_studio, deep_broadcast).",
    )
    output_gain_db: float = Field(
        default=0.0,
        ge=-24.0,
        le=12.0,
        description="Output gain trim in dB before transparent peak limiting.",
    )

    @model_validator(mode="after")
    def _validate_bandpass(self) -> DspParams:
        if self.bandpass_low_hz >= self.bandpass_high_hz:
            raise ValueError(
                f"bandpass_low_hz ({self.bandpass_low_hz}) must be strictly less than "
                f"bandpass_high_hz ({self.bandpass_high_hz})."
            )
        return self

    def stable_hash(self) -> str:
        """Return a deterministic SHA-256 hex digest of normalized DSP parameters."""
        canonical = json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class AudioClipOut(BaseModel):
    """Metadata for an uploaded audio source file."""

    id: str
    filename: str
    original_format: str
    duration_sec: float
    sample_rate: int
    channels: int
    file_size_bytes: int
    sha256: str
    created_at: str
    file_url: str
    waveform_url: str


class WaveformOut(BaseModel):
    """Normalized amplitude peaks for visual waveform rendering and API inspection."""

    target_id: str
    kind: Literal["audio", "render"]
    duration_sec: float
    sample_rate: int
    peaks: list[float]


class PresetBase(BaseModel):
    """Fields shared when creating a preset."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=80, description="Display name of the preset.")
    category: PresetCategory = Field(default="custom", description="Preset category bucket.")
    description: str = Field(default="", max_length=300, description="Short summary of the vocal character.")
    params: DspParams = Field(default_factory=DspParams, description="Full DSP parameter vector.")


class PresetCreate(PresetBase):
    """Payload to create a custom preset."""

    category: Literal["custom"] = "custom"


class PresetUpdate(BaseModel):
    """Payload to update or rename an existing custom preset."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    params: DspParams | None = None


class PresetDuplicateRequest(BaseModel):
    """Optional override when duplicating a built-in or custom preset."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)


class PresetOut(BaseModel):
    """Persisted preset record."""

    id: str
    name: str
    category: PresetCategory
    description: str
    is_builtin: bool
    params: DspParams
    created_at: str
    updated_at: str


class RenderRequest(BaseModel):
    """Request body to process an uploaded audio clip via preset and/or explicit DSP params."""

    model_config = ConfigDict(extra="forbid")

    preset_id: str | None = Field(
        default=None,
        description="Optional preset ID. If params is omitted, uses the preset's parameters.",
    )
    params: DspParams | None = Field(
        default=None,
        description="Explicit DSP parameters. Overrides preset_id parameters if both are provided.",
    )


class RenderOut(BaseModel):
    """Result metadata and URLs for a deterministic processed WAV render."""

    id: str
    audio_id: str
    preset_id: str | None
    preset_name: str | None
    params: DspParams
    params_hash: str
    duration_sec: float
    sample_rate: int
    channels: int
    file_size_bytes: int
    render_ms: int
    cached: bool
    created_at: str
    file_url: str
    download_url: str
    waveform_url: str


class HealthOut(BaseModel):
    """Service health and DSP capability report."""

    status: Literal["ok"]
    app: str
    version: str
    ffmpeg_available: bool
    rubberband_available: bool
    presets_count: int
    audio_clips_count: int


class DeleteOut(BaseModel):
    """Confirmation payload for delete endpoints."""

    deleted: bool
    id: str

