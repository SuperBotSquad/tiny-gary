"""Built-in starter presets across Natural Character, Media/Broadcast, and Creatures/Sci-Fi."""

from __future__ import annotations

from dataclasses import dataclass

from .schemas import DspParams, PresetCategory


@dataclass(frozen=True)
class BuiltinPresetDef:
    id: str
    name: str
    category: PresetCategory
    description: str
    params: DspParams


BUILTIN_PRESETS: tuple[BuiltinPresetDef, ...] = (
    # --- Natural Character Shifts ---
    BuiltinPresetDef(
        id="builtin-deeper-mature",
        name="Deeper / Mature Voice",
        category="natural",
        description="Warm lower chest resonance with a natural pitch drop.",
        params=DspParams(
            pitch_semitones=-3.0,
            formant_preserve=True,
            formant_shift_semitones=-2.2,
            eq_low_db=4.5,
            eq_mid_db=1.0,
            eq_high_db=-1.0,
            output_gain_db=0.5,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-brighter-youthful",
        name="Brighter / Youthful Voice",
        category="natural",
        description="Lifted vocal tract resonance with airy upper presence.",
        params=DspParams(
            pitch_semitones=3.2,
            formant_preserve=True,
            formant_shift_semitones=2.4,
            eq_low_db=-2.5,
            eq_mid_db=1.5,
            eq_high_db=4.5,
            output_gain_db=0.5,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-elderly",
        name="Elderly Voice",
        category="natural",
        description="Thinned low-end, dry midrange texture, and subtle vocal waver.",
        params=DspParams(
            pitch_semitones=1.0,
            formant_preserve=True,
            formant_shift_semitones=-1.0,
            speed=0.92,
            eq_low_db=-7.5,
            eq_mid_db=3.5,
            eq_high_db=-2.0,
            waver_depth=0.38,
            waver_rate_hz=5.6,
            bandpass_low_hz=150.0,
            bandpass_high_hz=9000.0,
            output_gain_db=1.0,
        ),
    ),
    # --- Media & Broadcast ---
    BuiltinPresetDef(
        id="builtin-de-ai-deep-broadcast",
        name="De-AI Deep Warm Broadcast (Default)",
        category="media",
        description="Default De-AI polish for MiniMax/AI video dialogue: tames metallic 3.6-6 kHz shimmer, adds warm 200 Hz chest body, ducks tiny room echo, and normalizes to -16 LUFS.",
        params=DspParams(
            bandpass_low_hz=90.0,
            bandpass_high_hz=9800.0,
            de_ai_polish="deep_broadcast",
            output_gain_db=0.0,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-de-ai-warm-studio",
        name="De-AI Warm Studio Mic",
        category="media",
        description="Lighter balanced De-AI polish: preserves extra top air (11.5 kHz) while gently softening neural vocoder shimmer and between-word room echo.",
        params=DspParams(
            bandpass_low_hz=85.0,
            bandpass_high_hz=11500.0,
            de_ai_polish="warm_studio",
            output_gain_db=0.0,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-vintage-radio",
        name="Vintage Radio Announcer",
        category="media",
        description="Warm tube saturation with classic mid-century broadcast focus.",
        params=DspParams(
            eq_low_db=2.0,
            eq_mid_db=4.5,
            eq_high_db=-3.0,
            bandpass_low_hz=190.0,
            bandpass_high_hz=4800.0,
            drive=0.38,
            distortion_mode="warm",
            reverb_space="small_room",
            reverb_mix=0.08,
            reverb_decay=0.45,
            output_gain_db=1.0,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-tactical-walkie",
        name="Tactical Walkie-Talkie / Pilot",
        category="media",
        description="Tight squelched bandpass filter with crisp diode radio grit.",
        params=DspParams(
            eq_low_db=-6.0,
            eq_mid_db=6.0,
            eq_high_db=-4.0,
            bandpass_low_hz=450.0,
            bandpass_high_hz=2600.0,
            drive=0.58,
            distortion_mode="grit",
            bitcrush_bits=10,
            output_gain_db=1.5,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-public-megaphone",
        name="Public Megaphone",
        category="media",
        description="Aggressive peaked midrange horn projection with outdoor slapback echo.",
        params=DspParams(
            eq_low_db=-8.0,
            eq_mid_db=7.5,
            eq_high_db=1.0,
            bandpass_low_hz=520.0,
            bandpass_high_hz=3400.0,
            drive=0.48,
            distortion_mode="grit",
            delay_ms=115.0,
            delay_feedback=0.22,
            delay_mix=0.30,
            output_gain_db=1.5,
        ),
    ),
    # --- Creatures & Sci-Fi ---
    BuiltinPresetDef(
        id="builtin-classic-dalek",
        name="Classic Dalek / Robot",
        category="scifi",
        description="Metallic 35 Hz bipolar ring modulation with cybernetic edge.",
        params=DspParams(
            eq_low_db=-3.0,
            eq_mid_db=4.0,
            eq_high_db=2.0,
            ring_mod_hz=35.0,
            ring_mod_mix=0.82,
            am_rate_hz=18.0,
            am_depth=0.18,
            bandpass_low_hz=220.0,
            bandpass_high_hz=5800.0,
            drive=0.28,
            distortion_mode="grit",
            output_gain_db=2.0,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-deep-monster",
        name="Deep Monster / Demon",
        category="scifi",
        description="Sub-octave vocal drop, dark throat shift, heavy saturation, and cavern tail.",
        params=DspParams(
            pitch_semitones=-10.0,
            formant_preserve=True,
            formant_shift_semitones=-4.8,
            speed=0.95,
            eq_low_db=6.5,
            eq_mid_db=2.0,
            eq_high_db=-3.0,
            drive=0.65,
            distortion_mode="harsh",
            reverb_space="cathedral",
            reverb_mix=0.28,
            reverb_decay=2.2,
            output_gain_db=0.5,
        ),
    ),
    BuiltinPresetDef(
        id="builtin-ethereal-ghost",
        name="Ethereal Ghost",
        category="scifi",
        description="Long cavernous cathedral decay with haunting octave-up ambient shimmer.",
        params=DspParams(
            pitch_semitones=1.5,
            formant_preserve=True,
            speed=0.93,
            eq_low_db=-4.0,
            eq_mid_db=1.0,
            eq_high_db=4.0,
            waver_depth=0.20,
            waver_rate_hz=3.2,
            reverb_space="cathedral",
            reverb_mix=0.62,
            reverb_decay=3.8,
            shimmer=0.60,
            delay_ms=260.0,
            delay_feedback=0.35,
            delay_mix=0.22,
            output_gain_db=0.0,
        ),
    ),
)

