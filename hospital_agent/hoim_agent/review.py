"""One-use, in-memory review queue. Only the operator's local socket accepts decisions."""

import asyncio
import json
import os
import re
import stat
import sys
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

from .gateway import Rejected, audit

TTL = 300
MAX_REQUEST = 8 * 1024 * 1024
MAX_LINE = MAX_REQUEST + 64 * 1024
TICKET = r"^[0-9a-f]{32}$"
Access = tuple[frozenset[str], str, str]


def private_directory(path: Path) -> None:
    info = path.lstat()
    if not path.is_absolute() or not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise ValueError("private directory required")


@dataclass(frozen=True)
class Plan:
    code: str
    payload: bytes = field(repr=False)
    access: Access = field(repr=False)
    files: tuple[tuple[str, str], ...] = ()
    workflow: str | None = None
    step: int | None = None


@dataclass
class Pending:
    plan: Plan
    preview: bytes = field(repr=False)
    expires: float
    approved: bool = False


class Reviews:
    def __init__(self, audit_path: Path):
        self.audit_path = audit_path
        self.pending: dict[str, Pending] = {}

    def prune(self) -> None:
        for key, item in list(self.pending.items()):
            if item.expires <= time.monotonic():
                del self.pending[key]

    def prepare(self, plan: Plan, preview: dict, trace: str) -> str:
        self.prune()
        for key, item in self.pending.items():
            if item.plan == plan:
                return key
        if (
            len(self.pending) >= 16
            or sum(len(p.preview) for p in self.pending.values()) + len(plan.payload) > 32 * 1024 * 1024
        ):
            raise Rejected("review_queue_full")
        content = json.dumps({"review_id": trace, **preview}, allow_nan=False).encode()
        if len(content) >= MAX_LINE:
            raise Rejected("request_too_large")
        self.pending[trace] = Pending(plan, content, time.monotonic() + TTL)
        return trace

    def get(self, key: str) -> Pending:
        self.prune()
        if key not in self.pending:
            raise Rejected("review_unavailable")
        return self.pending[key]

    def take(self, key: str, access: Access) -> Plan:
        item = self.get(key)
        if item.plan.access != access:
            del self.pending[key]
            raise Rejected("permissions_changed")
        if not item.approved:
            raise Rejected("approval_required")
        # Consume before any network await, including on ambiguous outcomes.
        return self.pending.pop(key).plan

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            async with asyncio.timeout(TTL):
                key = (await reader.readline()).decode("ascii").strip()
                item = self.get(key)
                if item.approved:
                    raise Rejected("already_reviewed")
                writer.write(item.preview + b"\n")
                await writer.drain()
                reply = await reader.readline()
                if self.get(key) is not item or item.approved:
                    raise Rejected("already_reviewed")
                if reply == b"approve\n":
                    audit(self.audit_path, key, "operator", "approved")
                    item.approved = True
                    writer.write(b"approved\n")
                elif reply == b"reject\n":
                    del self.pending[key]
                    audit(self.audit_path, key, "operator", "rejected")
                    writer.write(b"rejected\n")
                await writer.drain()
        except (ValueError, OSError, TimeoutError, Rejected):
            pass
        finally:
            writer.close()

    @asynccontextmanager
    async def listen(self, path: Path | None):
        if path is None:
            yield
            return
        private_directory(path.parent)
        if path.exists() or path.is_symlink():
            raise ValueError("socket already in use")
        async with await asyncio.start_unix_server(self.handle, path=path, limit=128) as server:
            inode = path.lstat().st_ino
            try:
                path.chmod(0o600)
                async with asyncio.TaskGroup() as tasks:
                    cleanup = tasks.create_task(self.cleanup())
                    try:
                        yield
                    finally:
                        cleanup.cancel()
            finally:
                server.close()
                if path.exists() and path.lstat().st_ino == inode:
                    path.unlink()

    async def cleanup(self) -> None:
        while True:
            await asyncio.sleep(10)
            self.prune()


async def review(path: Path, key: str) -> int:
    private_directory(path.parent)
    reader, writer = await asyncio.open_unix_connection(path, limit=MAX_LINE)
    try:
        writer.write((key + "\n").encode())
        content = json.loads(await reader.readline())
        if content.get("review_id") != key:
            raise ValueError
        print(json.dumps(content, indent=2, ensure_ascii=False))
        decision = input("核对上方全部参数。批准请输入完整确认编号，其余输入将拒绝本次操作\n> ")
        writer.write(b"approve\n" if decision == key else b"reject\n")
        await writer.drain()
        result = await reader.readline()
        if result == b"approved\n":
            print("已批准。请在原连接调用 his_commit 提交一次。")
            return 0
        if result == b"rejected\n":
            print("已拒绝。")
            return 0
        raise ValueError
    finally:
        writer.close()


def main() -> int:
    try:
        if len(sys.argv) != 2 or not re.fullmatch(TICKET, sys.argv[1]) or not sys.stdin.isatty():
            raise ValueError
        return asyncio.run(review(Path(os.environ["HOIM_HIS_REVIEW_SOCKET"]), sys.argv[1]))
    except (KeyError, OSError, ValueError, EOFError):
        print("请在宿主终端核对确认编号、连接和有效期。", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
