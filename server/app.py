# SPDX-License-Identifier: Apache-2.0
"""Serwer mowy: te same modele i to samo API co dodatek Voice, na osobnej maszynie, oraz synteza Supertonic (``/tts``). Każde żądanie
poza
``/healthz`` wymaga nagłówka ``Authorization: Bearer <VOICE_TOKEN>``. Nagrania nie są zapisywane."""

from __future__ import annotations

import hmac
import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from tts import VOICES, Tts
from voice_addon.errors import DomainError
from voice_addon.service import DEFAULT_LANGUAGE, DEFAULT_MODEL, MAX_BYTES, Voice

MIN_TOKEN = 24


class Speak(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    voice: int = Field(ge=0, lt=VOICES)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    language: str = Field("pl", pattern="^[a-z]{2}$")


def create_app(voice: Voice, token: str, tts: Tts) -> FastAPI:
    if len(token) < MIN_TOKEN:
        raise RuntimeError(f"VOICE_TOKEN musi mieć co najmniej {MIN_TOKEN} znaki.")

    def authorized(request: Request) -> None:
        sent = request.headers.get("Authorization", "").encode()
        if not hmac.compare_digest(sent, f"Bearer {token}".encode()):
            raise DomainError("voice.auth", "Brak dostępu.", status_code=401)

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    api = APIRouter(dependencies=[Depends(authorized)])

    @app.exception_handler(DomainError)
    async def failed(_: Request, exc: Any) -> JSONResponse:
        return JSONResponse({"error": {"code": exc.code, "message": exc.message}}, status_code=exc.status_code)

    @app.get("/healthz")
    async def healthz() -> dict[str, bool]:
        return {"ok": True}

    @api.get("/status")
    async def status() -> dict[str, Any]:
        return voice.status()

    @api.post("/install", status_code=202)
    async def install(model: str = DEFAULT_MODEL) -> dict[str, Any]:
        await voice.install(model)
        return voice.status()

    @api.delete("/install")
    async def remove(model: str) -> dict[str, Any]:
        await voice.remove(model)
        return voice.status()

    @api.post("/transcribe")
    async def transcribe(request: Request, language: str = DEFAULT_LANGUAGE) -> dict[str, str]:
        data = bytearray()
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_BYTES:
                raise DomainError("voice.too_long", "Nagranie jest za długie.", status_code=413)
        return {"text": await voice.transcribe(bytes(data), language)}

    @api.get("/tts")
    async def tts_status() -> dict[str, Any]:
        return tts.status()

    @api.post("/tts/install", status_code=202)
    async def tts_install() -> dict[str, Any]:
        await tts.install()
        return tts.status()

    @api.post("/tts/speak")
    async def speak(body: Speak) -> Response:
        audio = await tts.speak(body.text, body.voice, body.speed, body.language)
        return Response(audio, media_type="audio/wav")

    app.include_router(api)
    return app


def app_from_env() -> FastAPI:
    data = Path(os.environ.get("VOICE_DATA", "/data"))
    # biblioteki są w obrazie, więc instalacja modelu to samo pobranie
    voice = Voice(data, install=lambda _site, _packages: None)
    return create_app(voice, os.environ.get("VOICE_TOKEN", ""), Tts(data))
