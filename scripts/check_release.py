#!/usr/bin/env python3
"""Check release versions, locked builds and generated public contracts without changing files."""

import ast
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    version = (ROOT / "VERSION").read_text().strip()
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise SystemExit("VERSION must contain a semantic release version")
    frontend = ROOT / "vue3-new-ui"
    package = json.loads((frontend / "package.json").read_text())
    lock = json.loads((frontend / "package-lock.json").read_text())
    tree = ast.parse((ROOT / "fastapi_be/app/routers/version.py").read_text())
    backend = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == "APP_VERSION" for target in node.targets))
    versions = [backend, package["version"], lock["version"], lock["packages"][""]["version"]]
    if any(value != version for value in versions) or lock["name"] != package["name"]:
        raise SystemExit("Backend, frontend, npm lock and VERSION do not agree")
    if not re.search(r"^## \[" + re.escape(version) + r"\] - \d{4}-\d{2}-\d{2}$", (ROOT / "CHANGELOG.md").read_text(), re.MULTILINE):
        raise SystemExit("Missing dated changelog for the current release")
    for readme in ("README.md", "README.en.md"):
        if f"/badge/version-{version}-blue" not in (ROOT / readme).read_text(encoding="utf-8"):
            raise SystemExit(f"{readme}: version badge does not match VERSION")
    for manual in ("user-manual", "software-manual", "installation-guide", "ai-assistant", "ai-admin-quickstart"):
        path = ROOT / "doc" / f"{manual}.md"
        header = path.read_text(encoding="utf-8").splitlines()[:5]
        if not any(line.split(" · ")[0] == f"适用版本 {version}" for line in header):
            raise SystemExit(f"{path.name}: review the manual and update its version for {version}")
    source = json.loads((ROOT / "fastapi_be/ffmpeg-source.json").read_text())
    for name in ("Dockerfile", "Dockerfile.speech"):
        dockerfile = (ROOT / "fastapi_be" / name).read_text()
        if f"ADD --checksum=sha256:{source['sha256']} {source['url']}" not in dockerfile:
            raise SystemExit(f"{name}: audio source differs from the verified manifest")
    checks = [
        ([sys.executable, "scripts/check_docs.py"], ROOT),
        ([sys.executable, "fastapi_be/scripts/export_schema_docs.py", "--check"], ROOT),
        ([sys.executable, "fastapi_be/scripts/lock_dependencies.py"], ROOT),
        ([sys.executable, "fastapi_be/scripts/generate_rbac_matrix.py", "--check"], ROOT),
        ([sys.executable, "fastapi_be/scripts/export_mcp_catalog.py", "--check"], ROOT),
        ([sys.executable, "-m", "hoim_agent.reference", "--check"], ROOT / "hospital_agent"),
        ([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_workflows.py"], ROOT / "hospital_agent"),
        ([sys.executable, "fastapi_be/scripts/export_ai_catalog.py", "--check"], ROOT),
        (["node", "scripts/generate-element-plus-style-entry.cjs", "--check"], frontend),
        (["node", "scripts/generate-public-interface-text-pool.cjs", "--check"], frontend),
        (["npm", "run", "check:bundle"], frontend),
    ]
    for command, directory in checks:
        subprocess.run(command, cwd=directory, check=True)
    environment = os.environ.copy()
    environment.update(POSTGRES_PASSWORD="release-config-check-only", SECRET_KEY="release-config-check-only-at-least-32-characters", ALLOWED_ORIGINS="http://localhost:51891")
    subprocess.run(["docker", "compose", "-f", "docker-compose.yml", "config", "--quiet"], cwd=ROOT, env=environment, check=True)
    print(f"Release {version}: versions, dependency hashes, public contracts, bundle and Compose checked")


if __name__ == "__main__":
    main()
