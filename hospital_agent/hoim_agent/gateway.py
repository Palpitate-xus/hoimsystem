"""Upstream authentication, host-only settings, bounded responses and audit."""

import asyncio
import json
import os
import re
import stat
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

import httpx

IDENTIFIER = r"^[a-zA-Z0-9_-]{1,64}$"
MAX_RESPONSE_BYTES = 4 * 1024 * 1024


class Rejected(Exception):
    """Only server-defined reason codes may be returned to an MCP caller."""


def api_base(raw: str) -> str:
    if not raw.isascii() or not raw.isprintable() or any(c in raw for c in " %@\\?#"):
        raise ValueError
    url = urlsplit(raw)
    if url.scheme not in ("http", "https") or not url.hostname or url.path not in ("/api", "/api/"):
        raise ValueError
    if url.scheme == "http" and url.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise ValueError
    normalized = httpx.URL(raw)
    if normalized.host != url.hostname or normalized.port == 0 or url.port == 0:
        raise ValueError
    return raw.rstrip("/")


@dataclass(frozen=True)
class Settings:
    base: str
    token: str = field(repr=False)
    audit_path: Path
    allowed: frozenset[str]
    encounter: tuple[int, str] | None = None
    watch: bool = False

    @classmethod
    def load(cls, tools: set[str]) -> "Settings":
        base = api_base(os.environ["HOIM_API_BASE"])
        token = os.environ["HOIM_ACCESS_TOKEN"]
        audit = Path(os.environ["HOIM_AUDIT_FILE"])
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,8192}", token) or not audit.is_absolute():
            raise ValueError
        names = os.environ.get("HOIM_TOOLS")
        allowed = frozenset(tools if names is None else (name.strip() for name in names.split(",")))
        if not allowed <= tools:
            raise ValueError
        encounter = None
        if "HOIM_SUMMARY_PATIENT_ID" in os.environ or "HOIM_SUMMARY_ENCOUNTER_REF" in os.environ:
            patient = int(os.environ["HOIM_SUMMARY_PATIENT_ID"])
            ref = os.environ["HOIM_SUMMARY_ENCOUNTER_REF"]
            if patient <= 0 or not re.fullmatch(IDENTIFIER, ref):
                raise ValueError
            encounter = (patient, ref)
        return cls(base, token, audit, allowed, encounter, watch=os.environ.get("HOIM_WATCH") == "1")


def audit(path: Path, request_id: str, tool: str, outcome: str) -> None:
    """Record only known tool names and opaque request IDs. Refuse unsafe log destinations."""
    event = {"at": datetime.now(UTC).isoformat(), "request_id": request_id, "tool": tool, "outcome": outcome}
    line = (json.dumps(event) + "\n").encode()
    try:
        fd = os.open(path, os.O_APPEND | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
                raise Rejected("audit_unavailable")
            if os.write(fd, line) != len(line):
                raise Rejected("audit_unavailable")
            os.fsync(fd)
        finally:
            os.close(fd)
    except OSError:
        raise Rejected("audit_unavailable") from None


def check_status(status: int) -> None:
    if status == 401:
        raise Rejected("login_required")
    if status == 403:
        raise Rejected("access_denied")
    if status == 429:
        raise Rejected("rate_limited")
    if status != 200:
        raise Rejected("upstream_rejected")


class Gateway:
    """One request chain per MCP operation, with a shared server-generated trace ID."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient, request_id: str):
        self.settings = settings
        self.client = client
        self.headers = {
            "accesstoken": settings.token,
            "x-request-id": request_id,
            "accept-encoding": "identity",
        }

    async def request(self, path: str, *, params: dict | None = None, draft: dict | None = None) -> dict:
        # All callers use constant routes. Only a validated summary run ID can form a path segment.
        method = "GET" if draft is None else "POST"
        try:
            async with asyncio.timeout(12):
                async with self.client.stream(
                    method, self.settings.base + path, params=params, headers=self.headers, json=draft
                ) as response:
                    check_status(response.status_code)
                    if response.headers.get("content-encoding", "identity") != "identity":
                        raise Rejected("unexpected_response")
                    body = bytearray()
                    async for block in response.aiter_bytes():
                        if len(body) + len(block) > MAX_RESPONSE_BYTES:
                            raise Rejected("response_too_large")
                        body.extend(block)
            data = json.loads(body)
        except (httpx.HTTPError, TimeoutError):
            # An ambiguous POST outcome must never trigger automatic resubmission.
            raise Rejected("submission_unknown" if draft is not None else "upstream_unavailable") from None
        except (ValueError, RecursionError):
            raise Rejected("unexpected_response") from None
        if not isinstance(data, dict) or type(data.get("code")) is not int:
            raise Rejected("unexpected_response")
        check_status(data["code"])
        return data

    async def permissions(self) -> tuple[frozenset[str], str, str]:
        data = (await self.request("/access/me")).get("data")
        codes = data.get("permission_codes") if isinstance(data, dict) else None
        if not isinstance(codes, list) or any(not isinstance(code, str) for code in codes):
            raise Rejected("access_denied")
        version, scope = data.get("version", ""), data.get("data_scope", "")
        if self.settings.watch and (
            not isinstance(version, str) or not version or scope not in ("existing", "assigned")
        ):
            raise Rejected("access_denied")
        return frozenset(codes), version, scope
