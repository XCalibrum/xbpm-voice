# SPDX-License-Identifier: Apache-2.0
"""Zewnętrzny serwer mowy (katalog ``server`` w repozytorium). XBPM pośredniczy: przeglądarka rozmawia tylko z XBPM,
token serwera mowy nie wychodzi poza serwer XBPM."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx

from voice_addon.errors import DomainError

STATUS_TIMEOUT = 5.0
CHANGE_TIMEOUT = 120.0  # usunięcie albo włączenie modelu czeka na trwające rozpoznawanie
TRANSCRIBE_TIMEOUT = 180.0


@dataclass(frozen=True)
class RemoteSettings:
    url: str = ""  # pusty: model działa na serwerze XBPM
    credential_id: str = ""


def clean_url(url: str) -> str:
    url = url.strip().rstrip("/")
    if not url:
        return ""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        raise DomainError("voice.url", "Podaj adres http albo https, bez loginu i hasła.", status_code=422)
    if parts.query or parts.fragment:
        raise DomainError("voice.url", "Adres nie może mieć parametrów.", status_code=422)
    return url


class RemoteStore:
    def __init__(self, data_dir: Path) -> None:
        self.path = data_dir / "voice" / "remote.json"

    def load(self) -> RemoteSettings:
        try:
            return RemoteSettings(**json.loads(self.path.read_text(encoding="utf-8")))
        except FileNotFoundError:
            return RemoteSettings()

    def save(self, value: RemoteSettings) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(asdict(value)), encoding="utf-8")


class RemoteClient:
    def __init__(self) -> None:
        self.transport: httpx.AsyncBaseTransport | None = None  # testy

    async def call(
        self,
        method: str,
        url: str,
        token: str,
        *,
        timeout: float,
        params: dict[str, str] | None = None,
        content: bytes | None = None,
    ) -> dict[str, Any]:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        if content is not None:
            headers["Content-Type"] = "audio/wav"
        try:
            async with httpx.AsyncClient(
                timeout=timeout, trust_env=False, follow_redirects=False, transport=self.transport
            ) as client:
                response = await client.request(method, url, params=params, content=content, headers=headers)
            data = response.json()
        except (httpx.HTTPError, ValueError):
            raise DomainError("voice.remote", "Serwer mowy nie odpowiada.", status_code=502) from None
        if response.status_code == 401:  # nie przekazujemy 401: przeglądarka wylogowałaby użytkownika
            raise DomainError("voice.remote_auth", "Serwer mowy odrzucił token.", status_code=502)
        if not response.is_success:
            error = data.get("error") if isinstance(data, dict) else None
            if isinstance(error, dict) and error.get("code") and error.get("message"):
                raise DomainError(str(error["code"]), str(error["message"]), status_code=response.status_code)
            raise DomainError("voice.remote", "Serwer mowy zwrócił błąd.", status_code=502)
        if not isinstance(data, dict):
            raise DomainError("voice.remote", "Serwer mowy zwrócił błąd.", status_code=502)
        return data
