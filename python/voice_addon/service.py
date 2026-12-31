# SPDX-License-Identifier: Apache-2.0
"""XBPM Voice: dyktowanie po polsku (i w 24 innych językach) modelem uruchomionym na serwerze XBPM.

Modele do wyboru (``MODELS``, eksporty ONNX int8, biblioteki ``onnx-asr``, MIT, i ``sherpa-onnx``, Apache 2.0).
Dodatek instaluje administrator: biblioteki trafiają do ``<data_dir>/voice/site*`` (nie do środowiska aplikacji), każdy model do swojego
katalogu w ``<data_dir>/voice``. Plik ``installed`` wskazuje model w użyciu. Nagranie nie opuszcza serwera i nigdzie
nie jest zapisywane.
"""

from __future__ import annotations

import asyncio
import importlib
import io
import logging
import os
import shutil
import subprocess
import sys
import wave
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from voice_addon.errors import DomainError
from voice_addon import nemotron

log = logging.getLogger("abpm.voice")



@dataclass(frozen=True)
class Engine:
    site: str  # osobny katalog: pip nie nadpisze bibliotek załadowanych przez drugi silnik (Windows)
    packages: tuple[str, ...]  # pierwszy z przypiętą wersją: po nim widać, że katalog jest gotowy


ONNX_ASR = Engine("site", ("onnx-asr[cpu,hub]==0.13.0",))
SHERPA = Engine("site-sherpa", ("sherpa-onnx==2.0.4", "numpy", "huggingface_hub"))


@dataclass(frozen=True)
class Model:
    id: str
    name: str  # nazwa w onnx-asr
    label: str
    download_mb: int  # razem z bibliotekami
    folder: str
    needs_language: bool = False  # model nie rozpoznaje języka sam
    engine: Engine = ONNX_ASR


MODELS = {
    m.id: m
    for m in (
        Model("parakeet", "nemo-parakeet-tdt-0.6b-v3", "NVIDIA Parakeet TDT 0.6B v3 (CC BY 4.0)", 800, "model"),
        Model("canary", "nemo-canary-1b-v2", "NVIDIA Canary 1B v2 (CC BY 4.0)", 1200, "model-canary", True),
        Model(
            "nemotron",
            "nemotron-labs-unified-asr-0.6b",
            "NVIDIA Nemotron Unified 0.6B (OpenMDW 1.1)",
            800,
            "model-nemotron",
            True,
            SHERPA,
        ),
    )
}
DEFAULT_MODEL = "parakeet"
DEFAULT_LANGUAGE = "pl"
LANGUAGES = frozenset("bg cs da de el en es et fi fr hr hu it lt lv mt nl pl pt ro ru sk sl sv uk".split())
SAMPLE_RATE = 16_000
MAX_SECONDS = 120
MAX_BYTES = 44 + MAX_SECONDS * SAMPLE_RATE * 2 + 4096


Recognizer = Callable[[bytes, str], str]


def _pip_install(target: Path, packages: tuple[str, ...]) -> None:
    done = subprocess.run(  # noqa: S603 - stałe argumenty, żadnych danych od użytkownika
        [sys.executable, "-m", "pip", "install", "--upgrade", "--target", str(target), *packages],
        capture_output=True,
        text=True,
        errors="replace",
        timeout=1800,
    )
    if done.returncode:
        log.error("Instalacja bibliotek dyktowania nieudana: %s", done.stderr[-4000:])
        raise DomainError(
            "voice.pip",
            "Nie udało się zainstalować bibliotek (szczegóły w logu serwera).",
        )


def _load(site: Path, model_dir: Path, model: Model) -> Recognizer:
    """Rozpoznawanie próbek PCM16 modelem z ``model_dir``; katalog, którego jeszcze nie ma, jest pobierany."""
    os.environ.setdefault("ORT_DISABLE_TELEMETRY", "1")  # onnxruntime nie ma nic wysyłać
    if str(site) not in sys.path:
        sys.path.append(str(site))  # na końcu: biblioteki aplikacji mają pierwszeństwo
        importlib.invalidate_caches()
    numpy = importlib.import_module("numpy")

    def to_samples(frames: bytes) -> Any:
        return numpy.frombuffer(frames, dtype="<i2").astype("float32") / 32768.0

    if model.engine == SHERPA:
        run = nemotron.load(model_dir, SAMPLE_RATE, DEFAULT_LANGUAGE)
        return lambda frames, language: run(to_samples(frames), language)

    onnx_asr = importlib.import_module("onnx_asr")
    loaded = onnx_asr.load_model(model.name, model_dir, quantization="int8")

    def recognize(frames: bytes, language: str) -> str:
        samples = to_samples(frames)
        options = {"language": language} if model.needs_language else {}
        return str(loaded.recognize(samples, sample_rate=SAMPLE_RATE, **options))

    return recognize


def read_wav(data: bytes) -> Any:
    """Próbki z WAV 16 kHz mono PCM16 (tak nagrywa przeglądarka)."""
    try:
        with wave.open(io.BytesIO(data)) as w:
            if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (SAMPLE_RATE, 1, 2):
                raise wave.Error("format")
            frames = w.readframes(w.getnframes())
    except (wave.Error, EOFError):
        raise DomainError(
            "voice.format", "Nagranie ma zły format (WAV 16 kHz mono).", status_code=422
        ) from None
    if len(frames) > MAX_SECONDS * SAMPLE_RATE * 2:
        raise DomainError(
            "voice.too_long", f"Nagranie może mieć najwyżej {MAX_SECONDS} s.", status_code=422
        )
    return frames


class Voice:
    def __init__(
        self,
        data_dir: Path,
        *,
        install: Callable[[Path, tuple[str, ...]], None] = _pip_install,
        load: Callable[[Path, Path, Model], Recognizer] = _load,
    ) -> None:
        self.root = data_dir / "voice"
        self._install = install
        self._load = load
        self._loaded: Recognizer | None = None
        self._lock = asyncio.Lock()
        self._job: asyncio.Task[None] | None = None
        self._job_model = ""
        self.error = ""

    def model_dir(self, model: Model) -> Path:
        return self.root / model.folder

    def site(self, model: Model) -> Path:
        return self.root / model.engine.site

    @property
    def active(self) -> Model | None:
        """Model w użyciu albo ``None``, gdy dyktowanie nie jest zainstalowane."""
        try:
            name = (self.root / "installed").read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            return None
        return next((m for m in MODELS.values() if m.name == name), None)

    @property
    def installing(self) -> bool:
        return self._job is not None and not self._job.done()

    def status(self) -> dict[str, Any]:
        active = self.active
        return {
            "installed": active is not None,
            "active": active.id if active else "",
            "installing": self._job_model if self.installing else "",
            "error": self.error,
            "models": [
                {
                    "id": m.id,
                    "label": m.label,
                    "download_mb": m.download_mb,
                    "downloaded": self.model_dir(m).is_dir(),
                }
                for m in MODELS.values()
            ],
            "max_seconds": MAX_SECONDS,
        }

    def _find(self, model_id: str) -> Model:
        if model_id not in MODELS:
            raise DomainError("voice.model", "Nie ma takiego modelu.", status_code=422)
        return MODELS[model_id]

    def _idle(self) -> None:
        if self.installing:
            raise DomainError("voice.busy", "Instalacja jeszcze trwa.", status_code=409)

    def _activate(self, model: Model) -> None:
        (self.root / "installed").write_text(model.name, encoding="utf-8")
        self._loaded = None

    async def install(self, model_id: str = DEFAULT_MODEL) -> None:
        """Włącza model. Brakujący jest pobierany w tle (postęp pokazuje ``status``), do tego czasu działa poprzedni."""
        model = self._find(model_id)
        self._idle()
        self.error = ""
        if self.model_dir(model).is_dir():
            async with self._lock:
                self._activate(model)
            return
        self._job_model = model.id
        self._job = asyncio.create_task(self._run_install(model))

    async def wait(self) -> None:
        if self._job is not None:
            await self._job

    def _download(self, model: Model) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        # raz załadowanych bibliotek nie da się nadpisać w działającym procesie (Windows)
        name, version = model.engine.packages[0].split("==")
        site = self.site(model)
        if not (site / f"{name.split('[')[0].replace('-', '_')}-{version}.dist-info").is_dir():
            self._install(site, model.engine.packages)
        staging = self.root / f"{model.folder}.part"
        shutil.rmtree(staging, ignore_errors=True)
        self._load(site, staging, model)  # pobiera model i sprawdza, że się ładuje
        shutil.rmtree(self.model_dir(model), ignore_errors=True)
        staging.rename(self.model_dir(model))

    async def _run_install(self, model: Model) -> None:
        try:
            await asyncio.to_thread(self._download, model)
            async with self._lock:
                self._activate(model)
        except DomainError as exc:
            self.error = exc.message
        except Exception:
            log.exception("Instalacja dyktowania nieudana")
            self.error = "Instalacja nie powiodła się (szczegóły w logu serwera)."

    async def remove(self, model_id: str) -> None:
        """Kasuje model. Po usunięciu modelu w użyciu włącza się inny pobrany, jeśli jest."""
        model = self._find(model_id)
        self._idle()
        async with self._lock:
            if self.active == model:
                rest = [m for m in MODELS.values() if m != model and self.model_dir(m).is_dir()]
                if rest:
                    self._activate(rest[0])
                else:
                    (self.root / "installed").unlink(missing_ok=True)
                    self._loaded = None
            # biblioteki zostają: załadowanych plików nie da się usunąć z działającego procesu (Windows)
            await asyncio.to_thread(shutil.rmtree, self.model_dir(model), True)

    def _recognize(self, model: Model, frames: bytes, language: str) -> str:
        if self._loaded is None:
            self._loaded = self._load(self.site(model), self.model_dir(model), model)
        return self._loaded(frames, language).strip()

    async def transcribe(self, data: bytes, language: str = DEFAULT_LANGUAGE) -> str:
        if self.active is None:
            raise DomainError(
                "voice.missing", "Dyktowanie nie jest zainstalowane.", status_code=409
            )
        frames = read_wav(data)
        if not frames:
            return ""
        if language not in LANGUAGES:
            language = DEFAULT_LANGUAGE
        async with self._lock:  # jeden model w pamięci, nagrania po kolei
            model = self.active
            if model is None:
                return ""
            return await asyncio.to_thread(self._recognize, model, frames, language)
