# SPDX-License-Identifier: Apache-2.0
"""Dodatek w XBPM: instalacja paczki, pobranie (udawanego) modelu i rozpoznawanie.

Uruchomienie z katalogu ``backend`` XBPM, po ``npm run pack`` tutaj:
``.venv/Scripts/python -m pytest ../../xbpm-voice/tests/test_in_xbpm.py -c pyproject.toml --rootdir=. -p tests.fixtures``
"""

from __future__ import annotations

import io
import sys
import wave
from pathlib import Path

import pytest

pytest.importorskip("modules.addons", reason="test działa tylko w środowisku XBPM")

PACKAGE = Path(__file__).resolve().parents[1] / "dist" / "xbpm-voice.zip"


#: tak wysyła przeglądarka: bez tego XBPM bierze bajty za tekst
WAV = {"Content-Type": "audio/wav"}


def _recognize(frames: bytes, language: str) -> str:
    return f" {len(frames) // 2} próbek "


async def _fake(client, settings, tmp_path: Path, *, fail: bool = False):
    """Instaluje paczkę i podmienia pobieranie bibliotek i modelu."""
    settings.data_dir = str(tmp_path / "var")
    r = await client.post("/api/addons/upload", content=PACKAGE.read_bytes())
    assert r.status_code == 200, r.text
    assert r.json()["layer"] is True

    def load(_site: Path, model_dir: Path, _model: object):  # type: ignore[no-untyped-def]
        if fail:
            raise RuntimeError("brak sieci")
        model_dir.mkdir(parents=True, exist_ok=True)
        return _recognize

    voice = client._transport.app.state.addons.load("voice").router.voice
    voice._install, voice._load = (lambda site, packages: None), load
    return voice


def _wav(seconds: float = 0.1, rate: int = 16_000) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b"\x00\x00" * int(rate * seconds))
    return out.getvalue()


async def test_install_then_transcribe_then_remove(client, settings, tmp_path):
    voice = await _fake(client, settings, tmp_path)
    assert (await client.get("/api/x/voice/status")).json()["installed"] is False
    r = await client.post("/api/x/voice/transcribe", content=_wav(), headers=WAV)
    assert r.status_code == 409, r.text

    assert (await client.post("/api/x/voice/install")).status_code == 202
    await voice.wait()
    assert (await client.get("/api/x/voice/status")).json()["installed"] is True

    r = await client.post("/api/x/voice/transcribe", content=_wav(), headers=WAV)
    assert r.json() == {"text": "1600 próbek"}

    # drugi model: po pobraniu w użyciu, po usunięciu wraca pierwszy
    assert (await client.post("/api/x/voice/install?model=canary")).status_code == 202
    await voice.wait()
    assert (await client.get("/api/x/voice/status")).json()["active"] == "canary"
    r = await client.delete("/api/x/voice/install?model=canary")
    assert r.json()["active"] == "parakeet"

    await client.post("/api/x/voice/install?model=nemotron")
    await voice.wait()
    assert (await client.get("/api/x/voice/status")).json()["active"] == "nemotron"
    assert (await client.delete("/api/x/voice/install?model=nemotron")).json()["active"] == "parakeet"

    r = await client.delete("/api/x/voice/install?model=parakeet")
    assert r.json()["installed"] is False
    assert not (voice.root / "model").exists()


async def test_wrong_format_and_too_long_recording(client, settings, tmp_path):
    voice = await _fake(client, settings, tmp_path)
    await client.post("/api/x/voice/install")
    await voice.wait()
    assert (await client.post("/api/x/voice/transcribe", content=b"abc", headers=WAV)).status_code == 422
    assert (await client.post("/api/x/voice/transcribe", content=_wav(rate=8000), headers=WAV)).status_code == 422
    assert (await client.post("/api/x/voice/transcribe", content=_wav(seconds=121), headers=WAV)).status_code in (
        413,
        422,
    )


async def test_failed_install_reports_error(client, settings, tmp_path):
    voice = await _fake(client, settings, tmp_path, fail=True)
    await client.post("/api/x/voice/install")
    await voice.wait()
    status = (await client.get("/api/x/voice/status")).json()
    assert status["installed"] is False and status["error"]
