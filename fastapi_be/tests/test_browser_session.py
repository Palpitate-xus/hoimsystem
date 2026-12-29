"""Same-origin portal, station and IAM clients share one browser session."""

import pytest

from app.browser_session import COOKIE_NAME, SESSION_SECONDS
from app.config import settings

pytestmark = pytest.mark.asyncio
LOGIN = {"username": "super01", "password": "123456"}


async def sign_in(client, user=LOGIN):
    response = await client.post(
        "/api/login", json=user,
        headers={"X-Requested-With": "HOIM-Web", "Origin": settings.cors_origins[0], "Sec-Fetch-Site": "same-origin"},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    cookie = response.headers["set-cookie"]
    assert all(field in cookie for field in ("HttpOnly", "SameSite=strict", "Path=/api/", f"Max-Age={SESSION_SECONDS}"))
    marker = response.json()["data"]["accesstoken"]
    assert marker.startswith("web_")
    assert client.cookies[COOKIE_NAME] not in response.text
    return {"accesstoken": marker}


async def test_portal_session_covers_identity_permissions_and_events(async_client, seed_data):
    headers = await sign_in(async_client)
    profile = await async_client.post("/api/userInfo", json=headers, headers=headers)
    assert profile.json()["data"]["username"] == LOGIN["username"]
    for path in ("access/me", "events/recent", "user/getList?include_status=true"):
        assert (await async_client.get("/api/" + path, headers=headers)).status_code == 200
    response = await async_client.post("/api/logout", headers=headers)
    assert response.status_code == 200
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert COOKIE_NAME not in async_client.cookies
    assert (await async_client.get("/api/access/me", headers=headers)).status_code == 401


async def test_each_document_needs_the_matching_cookie_and_marker(async_client, seed_data):
    old = await sign_in(async_client)
    assert (await async_client.get("/api/access/me")).status_code == 401
    assert (await async_client.post("/api/userInfo", json=old)).status_code == 401
    new = await sign_in(async_client, {"username": "admin", "password": "admin123"})
    assert new != old
    assert (await async_client.get("/api/access/me", headers=old)).status_code == 401
    assert (await async_client.post("/api/userInfo", headers=new, json=old)).status_code == 401
    assert (await async_client.get("/api/access/me", headers=new)).status_code == 200
    async_client.cookies.clear()
    assert (await async_client.get("/api/access/me", headers=new)).status_code == 401


async def test_explicit_browser_login_requires_the_portal_origin(async_client, seed_data, monkeypatch):
    headers = {"X-Requested-With": "HOIM-Web"}
    assert (await async_client.post("/api/login", json=LOGIN, headers=headers)).status_code == 403
    monkeypatch.setattr(settings, "ALLOWED_ORIGINS", "https://portal.example")
    headers.update({"Origin": settings.cors_origins[0], "Sec-Fetch-Site": "same-site"})
    assert (await async_client.post("/api/login", json=LOGIN, headers=headers)).status_code == 403
    headers["Sec-Fetch-Site"] = "same-origin"
    response = await async_client.post("/api/login", json=LOGIN, headers=headers)
    assert "Secure" in response.headers["set-cookie"]


async def test_native_login_stays_independent_and_logout_revokes_both(async_client, seed_data):
    web = await sign_in(async_client)
    session = async_client.cookies[COOKIE_NAME]
    native = await async_client.post("/api/login", json=LOGIN)
    assert "set-cookie" not in native.headers
    token = native.json()["data"]
    assert (await async_client.post("/api/userInfo", json=token)).status_code == 200
    assert (await async_client.get("/api/access/me", headers={"accesstoken": session})).status_code == 401
    assert (await async_client.post("/api/logout", headers=token)).status_code == 200
    assert (await async_client.get("/api/access/me", headers=web)).status_code == 401
