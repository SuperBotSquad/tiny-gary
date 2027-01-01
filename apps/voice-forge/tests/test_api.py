"""Integration tests verifying 100% UI/REST API parity, presets CRUD, and bit-exact WAV export."""

from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.dsp.media import write_wav_pcm16
from app.main import create_app


def _build_test_settings(tmp_path: Path) -> Settings:
    storage = tmp_path / "storage"
    ffmpeg_path = shutil.which("ffmpeg") or "ffmpeg"
    ffprobe_path = shutil.which("ffprobe") or "ffprobe"
    return Settings(
        app_root=tmp_path,
        host="127.0.0.1",
        port=3299,
        storage_dir=storage,
        originals_dir=storage / "originals",
        working_dir=storage / "working",
        renders_dir=storage / "renders",
        database_path=storage / "voice_forge_test.db",
        ffmpeg_path=ffmpeg_path,
        ffprobe_path=ffprobe_path,
        max_upload_bytes=10 * 1024 * 1024,
    )


def _create_sample_wav(path: Path, freq_hz: float = 180.0, duration_sec: float = 0.8) -> None:
    sr = 44100
    n = int(sr * duration_sec)
    t = np.arange(n, dtype=np.float64) / float(sr)
    wave_sig = 0.45 * np.sin(2.0 * np.pi * freq_hz * t) + 0.2 * np.sin(4.0 * np.pi * freq_hz * t)
    stereo = np.column_stack([wave_sig, wave_sig])
    write_wav_pcm16(path, stereo, sr)


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app(_build_test_settings(tmp_path))
    return TestClient(app)


def test_health_openapi_and_light_ui_served(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["ffmpeg_available"] is True
    assert body["rubberband_available"] is True
    assert body["presets_count"] == 11

    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    paths = openapi.json()["paths"]
    assert "/api/audio" in paths
    assert "/api/presets" in paths
    assert "/api/audio/{audio_id}/process" in paths
    assert "/api/renders/{render_id}/file" in paths

    ui = client.get("/")
    assert ui.status_code == 200
    assert "Voice Forge" in ui.text
    assert "microphone" not in ui.text.lower()
    assert "getUserMedia" not in ui.text


def test_invalid_audio_upload_rejected_cleanly(client: TestClient) -> None:
    resp = client.post(
        "/api/audio",
        files={"file": ("not_audio.txt", b"hello world text", "text/plain")},
    )
    assert resp.status_code == 400


def test_acceptance_end_to_end_preset_slider_and_agent_fidelity_parity(
    client: TestClient, tmp_path: Path
) -> None:
    # 1. Upload spoken audio sample
    wav_path = tmp_path / "line1.wav"
    _create_sample_wav(wav_path)
    with wav_path.open("rb") as f:
        upload = client.post("/api/audio", files={"file": ("line1.wav", f, "audio/wav")})
    assert upload.status_code == 201
    clip = upload.json()
    audio_id = clip["id"]
    assert clip["sample_rate"] == 48000
    assert clip["duration_sec"] > 0.7

    # Inspect raw waveform & raw file
    wf_raw = client.get(f"/api/audio/{audio_id}/waveform")
    assert wf_raw.status_code == 200
    assert len(wf_raw.json()["peaks"]) == 600
    raw_file = client.get(f"/api/audio/{audio_id}/file")
    assert raw_file.status_code == 200
    assert raw_file.content[:4] == b"RIFF"

    # 2. Apply built-in "Deep Monster / Demon" preset
    monster_resp = client.post(
        f"/api/audio/{audio_id}/process",
        json={"preset_id": "builtin-deep-monster"},
    )
    assert monster_resp.status_code == 200
    monster_render = monster_resp.json()
    assert monster_render["cached"] is False
    monster_wav = client.get(monster_render["download_url"])
    assert monster_wav.status_code == 200
    assert "attachment;" in monster_wav.headers.get("content-disposition", "")
    assert monster_wav.content[:4] == b"RIFF"

    # 3. Create custom preset with manual sliders (Acceptance #2)
    custom_params = {
        "pitch_semitones": -4.5,
        "formant_preserve": True,
        "formant_shift_semitones": -1.5,
        "speed": 0.92,
        "tape_link": False,
        "eq_low_db": 3.0,
        "eq_mid_db": 2.0,
        "eq_high_db": -1.0,
        "waver_depth": 0.15,
        "waver_rate_hz": 5.0,
        "ring_mod_hz": 0.0,
        "ring_mod_mix": 0.0,
        "am_rate_hz": 0.0,
        "am_depth": 0.0,
        "bandpass_low_hz": 120.0,
        "bandpass_high_hz": 8000.0,
        "drive": 0.25,
        "distortion_mode": "warm",
        "bitcrush_bits": 16,
        "reverb_space": "small_room",
        "reverb_mix": 0.22,
        "reverb_decay": 1.1,
        "shimmer": 0.0,
        "delay_ms": 0.0,
        "delay_feedback": 0.25,
        "delay_mix": 0.0,
        "output_gain_db": 0.0,
    }
    created_preset = client.post(
        "/api/presets",
        json={
            "name": "Noir Detective",
            "category": "custom",
            "description": "Low smoky narration with tight room ambience",
            "params": custom_params,
        },
    )
    assert created_preset.status_code == 201
    preset_id = created_preset.json()["id"]

    # Process as UI user using explicit params
    ui_render = client.post(
        f"/api/audio/{audio_id}/process",
        json={"params": custom_params},
    ).json()
    ui_bytes = client.get(ui_render["file_url"]).content

    # Process as external agent uploading a fresh copy & invoking that saved preset (Acceptance #3)
    with wav_path.open("rb") as f:
        agent_clip = client.post("/api/audio", files={"file": ("agent_line1.wav", f, "audio/wav")}).json()
    agent_render = client.post(
        f"/api/audio/{agent_clip['id']}/process",
        json={"preset_id": preset_id},
    ).json()
    agent_bytes = client.get(agent_render["file_url"]).content

    assert hashlib.sha256(ui_bytes).hexdigest() == hashlib.sha256(agent_bytes).hexdigest()

    # Built-in preset cannot be mutated/deleted; custom preset can be updated, duplicated, deleted
    assert client.put("/api/presets/builtin-deep-monster", json={"name": "Hacked"}).status_code == 403
    assert client.delete("/api/presets/builtin-deep-monster").status_code == 403

    cloned = client.post(f"/api/presets/{preset_id}/duplicate", json={})
    assert cloned.status_code == 201
    cloned_id = cloned.json()["id"]
    assert client.put(f"/api/presets/{cloned_id}", json={"name": "Noir Detective v2"}).status_code == 200
    assert client.delete(f"/api/presets/{cloned_id}").status_code == 200

    # Render history & cascade deletion
    history = client.get(f"/api/audio/{audio_id}/renders")
    assert history.status_code == 200
    assert len(history.json()) >= 2

    del_clip = client.delete(f"/api/audio/{audio_id}")
    assert del_clip.status_code == 200
    assert client.get(f"/api/audio/{audio_id}").status_code == 404

