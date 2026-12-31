# SPDX-License-Identifier: Apache-2.0
"""Synteza mowy Supertonic 3 (``sherpa-onnx``) na serwerze mowy. Korzysta z niej dodatek Talker.

Model pobiera się na żądanie do ``<dane>/supertonic``. Tekst przychodzi gotowy do przeczytania (liczby słowami),
a ani tekst, ani nagranie nie są zapisywane."""

from __future__ import annotations

import asyncio
import hashlib
import importlib
import io
import logging
import shutil
import tarfile
import urllib.request
import wave
from collections.abc import Callable
from pathlib import Path
from typing import Any

from voice_addon.errors import DomainError

log = logging.getLogger("abpm.voice")

MODEL = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
URL = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{MODEL}.tar.bz2"
SHA256 = "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427"
VOICES = 10
STEPS = 8

#: (tekst, numer głosu, tempo, język) -> WAV
Synthesizer = Callable[[str, int, float, str], bytes]


def _download(url: str, target: Path, sha256: str) -> None:
    digest = hashlib.sha256()
    with urllib.request.urlopen(url, timeout=120) as response, target.open("wb") as out:  # noqa: S310 - stały adres
        while chunk := response.read(1 << 20):
            digest.update(chunk)
            out.write(chunk)
    if digest.hexdigest() != sha256:
        target.unlink(missing_ok=True)
        raise DomainError("voice.checksum", "Pobrany model jest uszkodzony. Spróbuj ponownie.")


def _load(model: Path) -> Synthesizer:
    sherpa = importlib.import_module("sherpa_onnx")
    numpy = importlib.import_module("numpy")
    config = sherpa.OfflineTtsConfig(
        model=sherpa.OfflineTtsModelConfig(
            supertonic=sherpa.OfflineTtsSupertonicModelConfig(
                duration_predictor=str(model / "duration_predictor.int8.onnx"),
                text_encoder=str(model / "text_encoder.int8.onnx"),
                vector_estimator=str(model / "vector_estimator.int8.onnx"),
                vocoder=str(model / "vocoder.int8.onnx"),
                tts_json=str(model / "tts.json"),
                unicode_indexer=str(model / "unicode_indexer.bin"),
                voice_style=str(model / "voice.bin"),
            ),
            num_threads=4,
            provider="cpu",
        )
    )
    engine = sherpa.OfflineTts(config)

    def synthesize(text: str, voice: int, speed: float, language: str) -> bytes:
        options = sherpa.GenerationConfig()
        options.sid = voice
        options.speed = speed
        options.num_steps = STEPS
        options.extra = {"lang": language}
        audio = engine.generate(text, options)
        if not len(audio.samples):
            raise DomainError("voice.synthesis", "Nie udało się wygenerować głosu.", status_code=502)
        pcm = (numpy.clip(numpy.asarray(audio.samples, dtype="float32"), -1.0, 1.0) * 32767).astype("<i2")
        out = io.BytesIO()
        with wave.open(out, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(audio.sample_rate)
            w.writeframes(pcm.tobytes())
        return out.getvalue()

    return synthesize


class Tts:
    def __init__(
        self,
        data_dir: Path,
        *,
        download: Callable[[str, Path, str], None] = _download,
        load: Callable[[Path], Synthesizer] = _load,
    ) -> None:
        self.root = data_dir
        self.model = data_dir / "supertonic"
        self._download = download
        self._load = load
        self._loaded: Synthesizer | None = None
        self._lock = asyncio.Lock()
        self._job: asyncio.Task[None] | None = None
        self.error = ""

    @property
    def installed(self) -> bool:
        return (self.model / "voice.bin").is_file()

    @property
    def installing(self) -> bool:
        return self._job is not None and not self._job.done()

    def status(self) -> dict[str, Any]:
        return {"installed": self.installed, "installing": self.installing, "error": self.error}

    async def install(self) -> None:
        """W tle, postęp pokazuje ``status``."""
        if self.installed or self.installing:
            return
        self.error = ""
        self._job = asyncio.create_task(self._run())

    async def wait(self) -> None:
        if self._job is not None:
            await self._job

    def _fetch(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        archive, staging = self.root / f"{MODEL}.tar.bz2", self.root / "supertonic.part"
        self._download(URL, archive, SHA256)
        shutil.rmtree(staging, ignore_errors=True)
        with tarfile.open(archive) as packed:
            packed.extractall(staging, filter="data")
        self._load(staging / MODEL)  # sprawdzenie, że się ładuje
        shutil.rmtree(self.model, ignore_errors=True)
        (staging / MODEL).rename(self.model)
        shutil.rmtree(staging, ignore_errors=True)
        archive.unlink(missing_ok=True)

    async def _run(self) -> None:
        try:
            await asyncio.to_thread(self._fetch)
        except DomainError as exc:
            self.error = exc.message
        except Exception:
            log.exception("Instalacja Supertonic nieudana")
            self.error = "Instalacja nie powiodła się (szczegóły w logu serwera)."

    def _speak(self, text: str, voice: int, speed: float, language: str) -> bytes:
        if self._loaded is None:
            self._loaded = self._load(self.model)
        return self._loaded(text, voice, speed, language)

    async def speak(self, text: str, voice: int, speed: float, language: str) -> bytes:
        if not self.installed:
            raise DomainError("voice.tts_missing", "Supertonic nie jest zainstalowany.", status_code=409)
        async with self._lock:  # jeden model w pamięci, nagrania po kolei
            return await asyncio.to_thread(self._speak, text, voice, speed, language)
