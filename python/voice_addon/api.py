# SPDX-License-Identifier: Apache-2.0
"""API dyktowania. Model instaluje i usuwa administrator (``settings.manage``), dyktuje każdy zalogowany."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request

from app.core.errors import DomainError
from voice_addon.service import MAX_BYTES, Voice


def data_root(data_dir: Path) -> Path:
    """Model zainstalowany, gdy dyktowanie było częścią XBPM (``<data>/voice``), zostaje w użyciu."""
    previous = data_dir.parents[1]
    return previous if (previous / "voice" / "installed").is_file() else data_dir


def create_router(host: Any) -> APIRouter:
    router = APIRouter(tags=["voice"])
    voice = Voice(data_root(host.data_dir))
    router.voice = voice  # type: ignore[attr-defined]
    user = Depends(host.current_user)
    manage = Depends(host.require("settings.manage"))

    @router.get("/status")
    async def status(_: Any = user) -> dict[str, Any]:
        return voice.status()

    @router.post("/install", status_code=202)
    async def install(_: Any = manage) -> dict[str, Any]:
        voice.install()
        return voice.status()

    @router.delete("/install")
    async def remove(_: Any = manage) -> dict[str, Any]:
        await voice.remove()
        return voice.status()

    @router.post("/transcribe")
    async def transcribe(request: Request, _: Any = user) -> dict[str, str]:
        """Treść żądania to WAV 16 kHz mono PCM16. Nagranie nie jest zapisywane."""
        data = bytearray()
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_BYTES:
                raise DomainError("voice.too_long", "Nagranie jest za długie.", status_code=413)
        return {"text": await voice.transcribe(bytes(data))}

    return router
