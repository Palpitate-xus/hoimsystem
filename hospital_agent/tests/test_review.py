import asyncio
import json
import tempfile
import time
import unittest
from pathlib import Path

from hoim_agent.gateway import Rejected
from hoim_agent.review import Plan, Reviews


class SocketReviewTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name) / "operator.sock"
        self.audit = Path(root.name) / "audit"
        self.queue = Reviews(self.audit)
        self.access = (frozenset({"A"}), "1", "assigned")
        self.plan = Plan("POST /api/test", b"{}", self.access)
        self.key = self.queue.prepare(self.plan, {"operation": self.plan.code}, "a" * 32)

    async def decide(self, approved):
        reader, writer = await asyncio.open_unix_connection(self.path)
        writer.write((self.key + "\n").encode())
        self.assertEqual(json.loads(await reader.readline())["operation"], self.plan.code)
        writer.write(b"approve\n" if approved else b"reject\n")
        self.assertEqual(await reader.readline(), b"approved\n" if approved else b"rejected\n")
        writer.close()
        await writer.wait_closed()

    async def test_only_operator_can_approve_then_consume_once(self):
        self.assertEqual(self.queue.prepare(self.plan, {}, "b" * 32), self.key)
        with self.assertRaisesRegex(Rejected, "approval_required"):
            self.queue.take(self.key, self.access)
        async with self.queue.listen(self.path):
            self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
            await self.decide(True)
        self.assertFalse(self.path.exists())
        self.assertEqual(self.queue.take(self.key, self.access), self.plan)
        with self.assertRaisesRegex(Rejected, "review_unavailable"):
            self.queue.take(self.key, self.access)
        self.assertEqual(json.loads(self.audit.read_text())["outcome"], "approved")

    async def test_rejection_removes_review(self):
        async with self.queue.listen(self.path):
            await self.decide(False)
        self.assertFalse(self.queue.pending)

    async def test_expiry_and_permissions_invalidate_plan(self):
        self.queue.get(self.key).expires = time.monotonic() - 1
        with self.assertRaisesRegex(Rejected, "review_unavailable"):
            self.queue.get(self.key)
        self.queue.prepare(self.plan, {}, self.key)
        with self.assertRaisesRegex(Rejected, "permissions_changed"):
            self.queue.take(self.key, (frozenset({"A"}), "2", "assigned"))
        self.assertFalse(self.queue.pending)
