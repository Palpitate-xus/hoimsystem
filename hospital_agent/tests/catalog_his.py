"""Exercise the MCP catalog with real role policies on one disposable FastAPI instance."""

import json
import os
import subprocess
import sys
from pathlib import Path

import httpx

from check_his import AGENT, isolated_his


def setup(base, temp):
    from app.access_control import ROLE_LABELS, available_permissions
    from app.database import SessionLocal, engine
    from app.models import User
    from app.routers.user import create_access_token
    from seed_default_accounts import seed_default_accounts

    if str(engine.url) != f"sqlite:///{temp}/check.db" or not base.startswith("http://127.0.0.1:"):
        raise RuntimeError("Expected isolated loopback HIS")
    seed_default_accounts()
    with SessionLocal() as db:
        accounts = {u.user_role: create_access_token(u.username, user=u) for u in db.query(User)}
    assert accounts.keys() == ROLE_LABELS.keys()
    expected = {}
    with httpx.Client(base_url=base + "/", trust_env=False, timeout=60) as api:
        for role in ROLE_LABELS:
            auth = {"accesstoken": accounts[role]}
            current = api.get("access/me", headers=auth).raise_for_status().json()["data"]["permission_codes"]
            grants = available_permissions(role)
            if role == "super_admin":
                assert set(current) == grants
            else:
                assert not any(code.startswith("MCP ") and " /" in code for code in current)
                # Explicit role opt-in on this synthetic instance, leaving production policies untouched.
                result = api.put(
                    "access/policies/role/" + role,
                    headers={"accesstoken": accounts["super_admin"]},
                    json={"expected_version": 0, "allowed_permissions": sorted(grants)},
                ).raise_for_status()
                assert set(result.json()["data"]["effective_permissions"]) == grants
            expected[role] = sorted(code[4:] for code in grants if code.startswith("MCP ") and " /" in code)
    return accounts, expected


def main():
    report = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else None
    with isolated_his() as (base, temp):
        accounts, expected = setup(base, temp)
        result = subprocess.run(
            [str(AGENT / ".venv/bin/python"), "tests/catalog_client.py"],
            input=json.dumps({"base": base, "temp": temp, "accounts": accounts, "expected": expected}),
            capture_output=False,
            stdout=subprocess.PIPE,
            cwd=AGENT,
            env={"PATH": os.environ["PATH"]},
            timeout=2400,
            text=True,
        )
        if report:
            report.write_text(result.stdout, encoding="utf-8")
        else:
            print(result.stdout)
        return result.returncode


if __name__ == "__main__":
    sys.exit(main())
