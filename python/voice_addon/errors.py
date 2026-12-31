# SPDX-License-Identifier: Apache-2.0
"""Błąd z komunikatem dla użytkownika. W XBPM to błąd platformy, w serwerze mowy (bez XBPM) własny."""

from __future__ import annotations

try:
    from app.core.errors import DomainError
except ImportError:

    class DomainError(Exception):  # type: ignore[no-redef]
        def __init__(self, code: str, message: str, status_code: int = 400) -> None:
            super().__init__(message)
            self.code, self.message, self.status_code = code, message, status_code


__all__ = ["DomainError"]
