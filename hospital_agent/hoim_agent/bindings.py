"""Operator-owned inputs and output artifacts. MCP callers never supply local paths or credentials."""

import hashlib
import json
import mimetypes
import os
import re
import stat
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from .catalog import ATTACHMENT, INLINE, OPERATIONS, PRIVATE_BODIES, SELF_INFO, attachments
from .gateway import Rejected
from .review import private_directory

FILE_LIMIT = 64 * 1024 * 1024
SECRET = re.compile(
    r"password|passwd|^(?:access|auth|refresh|session|bearer|lease|id)?token$|secret|^apikey|integrationkey|privatekey|authorization$|cookie$",
    re.I,
)


def secret(key: str) -> bool:
    return bool(SECRET.search(re.sub("[^a-zA-Z]", "", key)))


def filtered(data):
    if isinstance(data, list):
        return [filtered(value) for value in data]
    if isinstance(data, dict):
        return {key: filtered(value) for key, value in data.items() if not secret(key)}
    return data


def _mapping(name: str) -> dict:
    values = json.loads(os.environ.get(name, "{}"))
    if not isinstance(values, dict):
        raise ValueError(name)
    return values


@dataclass(frozen=True)
class Bindings:
    accounts: dict = field(default_factory=dict, repr=False)
    keys: dict = field(default_factory=dict, repr=False)
    uploads: dict = field(default_factory=dict, repr=False)
    downloads: Path | None = None

    @classmethod
    def load(cls):
        accounts = _mapping("HOIM_HIS_PRIVATE_BODIES")
        if not accounts.keys() <= PRIVATE_BODIES or any(not isinstance(v, dict) for v in accounts.values()):
            raise ValueError
        keys = _mapping("HOIM_HIS_INTEGRATION_KEYS")
        for key, value in keys.items():
            if (
                key not in OPERATIONS
                or "x-integration-key" not in OPERATIONS[key]["headers"]["properties"]
                or not isinstance(value, str)
                or not re.fullmatch(r"[!-~]{1,4096}", value)
            ):
                raise ValueError
        uploads = _mapping("HOIM_HIS_ATTACHMENTS")
        for alias, path in uploads.items():
            if not re.fullmatch(ATTACHMENT, alias) or not isinstance(path, str) or not Path(path).is_absolute():
                raise ValueError
        out = os.environ.get("HOIM_HIS_DOWNLOADS")
        if out is not None:
            private_directory(Path(out))
        return cls(accounts, keys, uploads, Path(out) if out else None)

    def check(self, code: str):
        if code in PRIVATE_BODIES and code not in self.accounts:
            raise Rejected("host_body_required")
        if "x-integration-key" in OPERATIONS[code]["headers"]["properties"] and code not in self.keys:
            raise Rejected("host_key_required")
        if OPERATIONS[code]["response_type"] not in INLINE and not self.downloads:
            raise Rejected("download_directory_required")

    def prepare(self, code: str, args: dict, token: str) -> tuple[dict, tuple]:
        self.check(code)
        if filtered(args) != args:
            raise Rejected("host_credentials_only")
        body = args.get("body")
        if code in PRIVATE_BODIES:
            body = self.accounts[code]
        if code == SELF_INFO:
            body = {"accesstoken": token}
        params = {k: v for k, v in args.get("query", {}).items() if v is not None}
        request = {"params": params}
        if not attachments(code):
            if body is not None:
                request["json"] = body
            return request, ()

        files, digests = {}, []
        values = body.copy()
        remaining = FILE_LIMIT
        for key in sorted(attachments(code)):
            alias = values.pop(key, None)
            if alias not in self.uploads:
                raise Rejected("attachment_unavailable")
            try:
                descriptor = os.open(self.uploads[alias], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
                with os.fdopen(descriptor, "rb") as stream:
                    if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                        raise Rejected("attachment_unavailable")
                    data = stream.read(remaining + 1)
            except OSError:
                raise Rejected("attachment_unavailable") from None
            remaining -= len(data)
            if remaining < 0:
                raise Rejected("request_too_large")
            digests.append((key, hashlib.sha256(data).hexdigest()))
            files[key] = (alias, data, mimetypes.guess_type(alias)[0] or "application/octet-stream")
        request.update(files=files, data={k: v for k, v in values.items() if v is not None})
        return request, tuple(digests)

    def store(self, data: bytes, media: str) -> dict:
        if not self.downloads:
            raise Rejected("download_directory_required")
        artifact = uuid.uuid4().hex
        path = self.downloads / artifact
        try:
            private_directory(self.downloads)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(fd, "wb") as stream:
                stream.write(data)
        except (OSError, ValueError):
            raise Rejected("artifact_unavailable") from None
        return {
            "artifact": artifact,
            "bytes": len(data),
            "media_type": media,
            "sha256": hashlib.sha256(data).hexdigest(),
        }
