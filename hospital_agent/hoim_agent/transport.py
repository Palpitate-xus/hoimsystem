"""Send one validated request to the selected HOIM operation, without redirects or retries."""

import asyncio
import json
import re
from collections import defaultdict
from urllib.parse import quote

import httpx

from .bindings import FILE_LIMIT, Bindings, filtered
from .catalog import JSON, OPERATIONS, download, needs_review
from .gateway import MAX_RESPONSE_BYTES, Gateway, Rejected
from .review import Plan

_ROUTES = defaultdict(set)
for _code in OPERATIONS:
    _method, _path = _code.split()
    _ROUTES[(_method, len(_path.split("/")))].add(_path)


def route(code: str, arguments: dict) -> str:
    method, template = code.split()
    values = {}
    for name, value in arguments.get("path", {}).items():
        value = str(value)
        if not re.fullmatch(r"[\w.:@+-]{1,256}", value) or value in (".", ".."):
            raise Rejected("invalid_path")
        values[name] = value
    path = template.format(**values)
    if values:
        segments = path.split("/")
        # A parameter must never select a sibling literal route with a different grant.
        for other in _ROUTES[(method, len(segments))]:
            if other == template:
                continue
            parts = other.split("/")
            if all(x.startswith("{") or x == y for x, y in zip(parts, segments)) and any(
                x.startswith("{") and not y.startswith("{") for x, y in zip(template.split("/"), parts)
            ):
                raise Rejected("ambiguous_path")
    return quote(path, safe="/:@+-")


def _status(status: int) -> None:
    if 200 <= status < 300:
        return
    errors = {
        400: "business_rejected",
        401: "login_required",
        403: "access_denied",
        404: "record_not_found",
        409: "state_conflict",
        413: "request_too_large",
        422: "invalid_parameters",
        429: "rate_limited",
    }
    raise Rejected(errors.get(status, "upstream_rejected"))


async def _events(response: httpx.Response) -> dict:
    events, buffer, size = [], bytearray(), 0
    try:
        async with asyncio.timeout(2):
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > MAX_RESPONSE_BYTES:
                    raise Rejected("response_too_large")
                buffer.extend(chunk)
                while b"\n\n" in buffer:
                    event, _, buffer = buffer.partition(b"\n\n")
                    for line in event.splitlines():
                        if line.startswith(b"data:"):
                            events.append(filtered(json.loads(line[5:])))
                            if len(events) == 20:
                                return {"events": events}
    except TimeoutError:
        pass
    return {"events": events}


async def _receive(response: httpx.Response, code: str, bindings: Bindings) -> dict:
    expected = OPERATIONS[code]["response_type"]
    _status(response.status_code)
    if response.headers.get("content-encoding", "identity") != "identity":
        raise Rejected("unexpected_response")
    if response.status_code == 204:
        return {"status": 204}
    media = response.headers.get("content-type", "").split(";")[0].lower()
    if expected == media == "text/event-stream":
        return await _events(response)
    as_file = download(code)
    limit = FILE_LIMIT if as_file else 32 * 1024 * 1024
    data = bytearray()
    async for chunk in response.aiter_bytes():
        if len(data) + len(chunk) > limit:
            raise Rejected("response_too_large")
        data.extend(chunk)
    if as_file and media == JSON and "attachment" in response.headers.get("content-disposition", "").lower():
        return await asyncio.to_thread(bindings.store, data, media)
    if media == JSON:
        envelope = json.loads(data)
        if isinstance(envelope, dict) and type(envelope.get("code")) is int:
            _status(envelope["code"])
        if expected != JSON or as_file:
            raise Rejected("unexpected_response")
        return filtered(envelope)
    if expected == media == "text/plain":
        return {"text": data.decode("utf-8")}
    if not as_file or not media or media in {"text/html", "application/xhtml+xml"}:
        raise Rejected("unexpected_response")
    return await asyncio.to_thread(bindings.store, data, media)


async def submit(api: Gateway, bindings: Bindings, plan: Plan) -> dict:
    code = plan.code
    method = code.split()[0]
    args = json.loads(plan.payload)
    url = api.settings.base.removesuffix("/api") + route(code, args)
    headers = api.headers.copy()
    if code in bindings.keys:
        headers["x-integration-key"] = bindings.keys[code]
    if "last_event_id" in args:
        headers["Last-Event-ID"] = args["last_event_id"]
    request, files = await asyncio.to_thread(bindings.prepare, code, args, api.settings.token)
    if files != plan.files:
        raise Rejected("attachment_changed")
    try:
        async with asyncio.timeout(30):
            async with api.client.stream(method, url, headers=headers, follow_redirects=False, **request) as response:
                result = await _receive(response, code, bindings)
                json.dumps(result, allow_nan=False)
                return result
    except (httpx.HTTPError, TimeoutError):
        raise Rejected("submission_unknown" if needs_review(code) else "upstream_unavailable") from None
    except (ValueError, RecursionError):
        raise Rejected("submission_unknown" if needs_review(code) else "unexpected_response") from None
    except Rejected as exc:
        if needs_review(code) and str(exc) in {
            "upstream_rejected",
            "unexpected_response",
            "response_too_large",
            "artifact_unavailable",
        }:
            raise Rejected("submission_unknown") from None
        raise
