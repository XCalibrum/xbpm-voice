# SPDX-License-Identifier: Apache-2.0
"""API dyktowania. Model instaluje i usuwa administrator (``settings.manage``), dyktuje każdy zalogowany.

Model działa na serwerze XBPM albo na zewnętrznym serwerze mowy (``remote``), wtedy trasy są przekazywane dalej."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from voice_addon.errors import DomainError
from voice_addon.remote import (
    CHANGE_TIMEOUT,
    STATUS_TIMEOUT,
    TRANSCRIBE_TIMEOUT,
    RemoteClient,
    RemoteSettings,
    RemoteStore,
    clean_url,
)
from voice_addon.service import DEFAULT_LANGUAGE, DEFAULT_MODEL, MAX_BYTES, MAX_SECONDS, Voice


class Settings(BaseModel):
    url: str = Field("", max_length=300)
    credential_id: str = Field("", max_length=64)


def data_root(data_dir: Path) -> Path:
    """Model zainstalowany, gdy dyktowanie było częścią XBPM (``<data>/voice``), zostaje w użyciu."""
    previous = data_dir.parents[1]
    return previous if (previous / "voice" / "installed").is_file() else data_dir


def create_router(host: Any) -> APIRouter:
    router = APIRouter(tags=["voice"])
    voice = Voice(data_root(host.data_dir))
    store = RemoteStore(host.data_dir)
    remote = RemoteClient()
    router.voice = voice  # type: ignore[attr-defined]
    router.remote = remote  # type: ignore[attr-defined]
    user = Depends(host.current_user)
    manage = Depends(host.require("settings.manage"))
    session = Depends(host.db_session)

    async def forward(
        current: RemoteSettings, method: str, path: str, *, timeout: float, **kwargs: Any
    ) -> dict[str, Any]:
        token = await host.api_key(current.credential_id) if current.credential_id else ""
        return await remote.call(method, current.url + path, token, timeout=timeout, **kwargs)

    async def current_status() -> dict[str, Any]:
        current = store.load()
        if not current.url:
            return {**voice.status(), "remote": False}
        try:
            return {**await forward(current, "GET", "/status", timeout=STATUS_TIMEOUT), "remote": True}
        except DomainError as exc:
            return {
                "installed": False,
                "active": "",
                "installing": "",
                "error": exc.message,
                "models": [],
                "max_seconds": MAX_SECONDS,
                "remote": True,
            }

    async def change(method: str, model: str) -> dict[str, Any]:
        current = store.load()
        result = await forward(current, method, "/install", params={"model": model}, timeout=CHANGE_TIMEOUT)
        return {**result, "remote": True}

    @router.get("/status")
    async def status(_: Any = user) -> dict[str, Any]:
        return await current_status()

    @router.post("/install", status_code=202)
    async def install(model: str = DEFAULT_MODEL, _: Any = manage) -> dict[str, Any]:
        """Pobiera (jeśli trzeba) i włącza wybrany model."""
        if store.load().url:
            return await change("POST", model)
        await voice.install(model)
        return await current_status()

    @router.delete("/install")
    async def remove(model: str, _: Any = manage) -> dict[str, Any]:
        if store.load().url:
            return await change("DELETE", model)
        await voice.remove(model)
        return await current_status()

    @router.post("/transcribe")
    async def transcribe(
        request: Request, language: str = DEFAULT_LANGUAGE, _: Any = user
    ) -> dict[str, str]:
        """Treść żądania to WAV 16 kHz mono PCM16. Nagranie nie jest zapisywane."""
        data = bytearray()
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_BYTES:
                raise DomainError("voice.too_long", "Nagranie jest za długie.", status_code=413)
        current = store.load()
        if not current.url:
            return {"text": await voice.transcribe(bytes(data), language)}
        result = await forward(
            current,
            "POST",
            "/transcribe",
            params={"language": language},
            content=bytes(data),
            timeout=TRANSCRIBE_TIMEOUT,
        )
        return {"text": str(result.get("text", ""))}

    async def settings_view(s: Any, actor: Any, current: RemoteSettings) -> dict[str, str]:
        name = kind = ""
        if current.credential_id and actor.can("credential.manage"):
            found = await host.api_credentials(s, actor, limit=200)
            picked = next((c for c in found["items"] if c["id"] == current.credential_id), None)
            if picked:
                name, kind = picked["name"], picked["kind"]
        return {
            "url": current.url,
            "credential_id": current.credential_id,
            "credential_name": name,
            "credential_kind": kind,
        }

    @router.get("/settings")
    async def get_settings(actor: Any = manage, s: Any = session) -> dict[str, str]:
        return await settings_view(s, actor, store.load())

    @router.put("/settings")
    async def put_settings(body: Settings, actor: Any = manage, s: Any = session) -> dict[str, str]:
        value = RemoteSettings(clean_url(body.url), body.credential_id)
        # także przy zmianie samego adresu: token poszedłby pod nowy adres
        if value.credential_id and value != store.load():
            await host.check_api_credential(s, actor, value.credential_id)
        store.save(value)
        host.record_audit(
            s,
            "settings_update",
            "settings",
            {"url": value.url, "credential_id": value.credential_id},
            actor_id=actor.user_id,
        )
        await s.commit()
        return await settings_view(s, actor, value)

    @router.get("/credential-options")
    async def credential_options(
        q: str = "",
        ids: str = "",
        limit: int = 20,
        offset: int = 0,
        actor: Any = manage,
        s: Any = session,
    ) -> dict[str, Any]:
        if ids:
            found = await host.api_credentials(s, actor, limit=200)
            items = [c for c in found["items"] if c["id"] in ids.split(",")]
            return {"items": items, "total": len(items)}
        result: dict[str, Any] = await host.api_credentials(s, actor, q, limit, offset)
        return result

    async def credential_usage(_s: Any, credential_id: str) -> list[str]:
        return ["Voice: serwer mowy"] if store.load().credential_id == credential_id else []

    router.credential_usage = credential_usage  # type: ignore[attr-defined]
    return router
