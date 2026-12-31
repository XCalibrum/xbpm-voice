# SPDX-License-Identifier: Apache-2.0
"""Dodatek w XBPM: instalacja paczki, pobranie (udawanego) modelu i rozpoznawanie.

Uruchomienie z katalogu ``backend`` XBPM, po ``npm run pack`` tutaj:
``.venv/Scripts/python -m pytest ../../xbpm-voice/tests/test_in_xbpm.py -c pyproject.toml --rootdir=. -p tests.fixtures``
"""

from __future__ import annotations

import importlib.util
import io
import sys
import tarfile
import wave
from pathlib import Path

import httpx
import pytest

pytest.importorskip("modules.addons", reason="test działa tylko w środowisku XBPM")

SERVER = Path(__file__).resolve().parents[1] / "server" / "app.py"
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


async def test_remote_speech_server(client, settings, tmp_path):
    """XBPM przekazuje instalację i rozpoznawanie na serwer mowy z ``server/app.py``."""
    local = await _fake(client, settings, tmp_path)
    remote_router = client._transport.app.state.addons.load("voice").router

    def load(_site: Path, model_dir: Path, _model: object):  # type: ignore[no-untyped-def]
        model_dir.mkdir(parents=True, exist_ok=True)
        return lambda frames, language: f"zdalnie {language}"

    from voice_addon.service import Voice

    sys.path.append(str(SERVER.parent))  # ``app.py`` importuje sąsiedni ``tts.py``, jak w obrazie
    spec = importlib.util.spec_from_file_location("voice_server", SERVER)
    assert spec and spec.loader
    server = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(server)
    voice = Voice(tmp_path / "speech", install=lambda site, packages: None, load=load)
    token = "t" * 32
    remote_router.remote.transport = httpx.ASGITransport(app=server.create_app(voice, token, server.Tts(tmp_path / "tts")))

    r = await client.put("/api/x/voice/settings", json={"url": "ftp://speech"})
    assert r.status_code == 422, r.text

    # bez tokenu serwer mowy odmawia, ale XBPM nie odpowiada 401
    await client.put("/api/x/voice/settings", json={"url": "http://speech:8765/"})
    status = (await client.get("/api/x/voice/status")).json()
    assert status["remote"] is True and status["installed"] is False and status["error"]
    assert (await client.post("/api/x/voice/install")).status_code == 502

    r = await client.post("/api/credentials", json={"name": "Mowa", "kind": "bearer", "secret": {"token": token}})
    assert r.status_code in (200, 201), r.text
    credential = r.json()["id"]
    r = await client.put("/api/x/voice/settings", json={"url": "http://speech:8765", "credential_id": credential})
    assert r.json()["credential_name"] == "Mowa", r.text
    assert (await client.delete(f"/api/credentials/{credential}")).status_code == 409

    assert (await client.post("/api/x/voice/install")).status_code == 202
    await voice.wait()
    assert (await client.get("/api/x/voice/status")).json()["installed"] is True
    r = await client.post("/api/x/voice/transcribe?language=de", content=_wav(), headers=WAV)
    assert r.json() == {"text": "zdalnie de"}, r.text
    r = await client.post("/api/x/voice/transcribe", content=b"abc", headers=WAV)
    assert r.status_code == 422 and r.json()["error"]["code"] == "voice.format", r.text
    assert local.active is None

    # po wyczyszczeniu adresu znów model na serwerze XBPM
    await client.put("/api/x/voice/settings", json={"url": ""})
    assert (await client.get("/api/x/voice/status")).json()["remote"] is False


async def test_speech_server_synthesis(tmp_path):
    """``/tts``: instalacja na żądanie i synteza, tylko z tokenem."""
    sys.path += [str(SERVER.parents[1] / "python"), str(SERVER.parent)]
    spec = importlib.util.spec_from_file_location("voice_server", SERVER)  # „app” to też pakiet XBPM
    assert spec and spec.loader
    server = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(server)
    from tts import MODEL
    from voice_addon.service import Voice

    def download(_url: str, target: Path, _sha: str) -> None:
        source = target.parent / "src"
        source.mkdir()
        (source / "voice.bin").write_bytes(b"x")
        with tarfile.open(target, "w:bz2") as packed:
            packed.add(source, MODEL)

    def load(_model: Path):  # type: ignore[no-untyped-def]
        return lambda text, voice, speed, language: f"RIFF {voice} {language} {text}".encode()

    tts = server.Tts(tmp_path / "tts", download=download, load=load)
    token = "t" * 32
    app = server.create_app(Voice(tmp_path / "speech"), token, tts)
    body = {"text": "dzień dobry", "voice": 7, "speed": 1.0, "language": "pl"}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://speech") as client:
        assert (await client.post("/tts/speak", json=body)).status_code == 401
        client.headers["Authorization"] = f"Bearer {token}"
        r = await client.post("/tts/speak", json=body)
        assert r.status_code == 409 and r.json()["error"]["code"] == "voice.tts_missing", r.text
        assert (await client.post("/tts/install")).status_code == 202
        await tts.wait()
        assert (await client.get("/tts")).json() == {"installed": True, "installing": False, "error": ""}
        assert (await client.post("/tts/speak", json=body)).content == "RIFF 7 pl dzień dobry".encode()
        assert (await client.post("/tts/speak", json={**body, "voice": 10})).status_code == 422
