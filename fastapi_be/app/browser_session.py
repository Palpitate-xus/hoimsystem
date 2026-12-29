"""Browser sessions shared by the portal, identity center and workstation documents."""

import re
import secrets

from fastapi import HTTPException, Request, Response

from app.config import settings

COOKIE_NAME = "hoim_session"
COOKIE_PATH = "/api/"
SESSION_SECONDS = 24 * 60 * 60


def _check_browser_source(request: Request, *, login: bool = False) -> None:
    origin = request.headers.get("origin")
    # Same-origin GET requests (including event streams) may omit Origin.
    if (login or origin is not None) and origin not in settings.cors_origins:
        raise HTTPException(403, "请求来源不受信任")
    if request.headers.get("sec-fetch-site", "same-origin") != "same-origin":
        raise HTTPException(403, "请从同一站点登录")


def new_browser_marker(request: Request) -> str | None:
    if request.headers.get("x-requested-with") != "HOIM-Web":
        return None
    _check_browser_source(request, login=True)
    return "web_" + secrets.token_hex(16)


def session_credentials(request: Request, token: str | None) -> tuple[str | None, str | None]:
    """Pair the HTTP-only credential with the marker attached by this document."""
    if not token or not token.startswith("web_"):
        return token, None
    _check_browser_source(request)
    if request.headers.get("accesstoken") != token or not re.fullmatch(r"web_[0-9a-f]{32}", token):
        raise HTTPException(401, "登录状态已变更，请重新登录")
    return request.cookies.get(COOKIE_NAME), token


def set_session_cookie(request: Request, response: Response, jwt: str | None) -> None:
    secure = settings.is_production or request.url.scheme == "https" or request.headers.get("origin", "").startswith("https://")
    response.set_cookie(
        COOKIE_NAME,
        jwt or "",
        max_age=SESSION_SECONDS if jwt else 0,
        path=COOKIE_PATH,
        httponly=True,
        secure=secure,
        samesite="strict",
    )
    response.headers["Cache-Control"] = "no-store"
