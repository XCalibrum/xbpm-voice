# SPDX-License-Identifier: Apache-2.0
"""XBPM Voice: dodatek do XBPM. Trasy są pod ``/api/x/voice``."""

from __future__ import annotations

from typing import Any


def create(host: Any) -> Any:
    from voice_addon.api import create_router

    return create_router(host)
