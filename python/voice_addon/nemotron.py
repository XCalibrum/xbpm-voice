# SPDX-License-Identifier: Apache-2.0
"""NVIDIA Nemotron Unified ASR 0.6B przez ``sherpa-onnx``.

Model pochodzi od NVIDIA (OpenMDW 1.1), eksport ONNX int8 od społeczności (``pisar``), w przypiętej rewizji.
sherpa-onnx nie ma wejścia na język, więc wybiera się go, wpisując w plik enkodera jeden z wektorów z ``bias.bin``.
``langs.txt`` to położenie tego miejsca w pliku, a po nim pary „język numer wektora”.
"""

from __future__ import annotations

import importlib
import os
from collections.abc import Callable
from pathlib import Path
from typing import Any

REPO = "pisar/nemotron-unified-asr-0.6b-sherpa-onnx"
REVISION = "7691099b36bdb2978117a78834442435e55d59f3"
BIAS_BYTES = 2048 * 4  # float32


def set_language(model_dir: Path, language: str) -> None:
    """Ustawia w enkoderze język rozpoznawania (nieznany → model rozpoznaje sam)."""
    offset, *pairs = (model_dir / "langs.txt").read_text(encoding="utf-8").split()
    index = dict(zip(pairs[::2], map(int, pairs[1::2]), strict=True))
    number = index.get(language, index["auto"])
    bias = (model_dir / "bias.bin").read_bytes()[number * BIAS_BYTES : (number + 1) * BIAS_BYTES]
    encoder = model_dir / "encoder.onnx"
    if len(bias) != BIAS_BYTES or int(offset) + BIAS_BYTES > encoder.stat().st_size:
        raise ValueError("Pliki modelu nie pasują do siebie (bias.bin, langs.txt, encoder.onnx).")
    with encoder.open("r+b") as f:
        f.seek(int(offset))
        f.write(bias)


def load(model_dir: Path, sample_rate: int, language: str) -> Callable[[Any, str], str]:
    """Rozpoznawanie próbek float32; katalog, którego jeszcze nie ma, jest pobierany."""
    sherpa = importlib.import_module("sherpa_onnx")
    if not (model_dir / "tokens.txt").is_file():
        hub = importlib.import_module("huggingface_hub")
        hub.snapshot_download(REPO, revision=REVISION, local_dir=model_dir)

    def build(lang: str) -> Any:
        set_language(model_dir, lang)
        return sherpa.OfflineRecognizer.from_transducer(
            encoder=str(model_dir / "encoder.onnx"),
            decoder=str(model_dir / "decoder.onnx"),
            joiner=str(model_dir / "joiner.onnx"),
            tokens=str(model_dir / "tokens.txt"),
            num_threads=min(8, os.cpu_count() or 1),
            feature_dim=128,
            model_type="nemo_transducer",
        )

    current, recognizer = language, build(language)

    def recognize(samples: Any, lang: str) -> str:
        nonlocal current, recognizer
        if lang != current:  # inny język = model wczytany od nowa (kilka sekund)
            recognizer = None
            current, recognizer = lang, build(lang)
        stream = recognizer.create_stream()
        stream.accept_waveform(sample_rate, samples)
        recognizer.decode_stream(stream)
        return str(stream.result.text)

    return recognize
