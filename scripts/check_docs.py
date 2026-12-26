"""Check Markdown links, project counts and documented API routes offline."""

import json
import re
import subprocess
import sys
from collections import Counter
from functools import cache
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r"""(?:\]\(\s*<?|(?:src|href)=["'])([^)\s"'<>]+)""")
HEADING = re.compile(r"^#{1,6}\s+(.+?)\s*$")


@cache
def lines(path):
    result = []
    fence = None
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        marker = re.match(r"^\s*(```+|~~~+)", line)
        if marker:
            if not fence:
                fence = marker[1]
            elif marker[1].startswith(fence):
                fence = None
        elif not fence:
            result.append((number, line))
    return result


@cache
def anchors(path):
    ids = set()
    counts = Counter()
    for _, line in lines(path):
        ids.update(re.findall(r'<(?:a|h[1-6])\s+(?:name|id)="([^"]+)"', line))
        match = HEADING.match(line)
        if match:
            label = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", match[1])
            slug = re.sub(r"[^\w -]", "", label.lower()).replace(" ", "-")
            ids.add(f"{slug}-{counts[slug]}" if counts[slug] else slug)
            counts[slug] += 1
    return ids


def check_counts(files, rows):
    app = ROOT / "fastapi_be/app"
    views = ROOT / "vue3-new-ui/src/views"
    expected = {
        ("后端路由模块", "Backend Router Modules"): len({r["module"] for r in rows}),
        ("API 接口", "API Endpoints"): len(rows),
        ("数据库表定义", "Database Table Definitions"): sum(
            len(re.findall(r"^\s*__tablename__\s*=", p.read_text(encoding="utf-8"), re.M))
            for p in files if p.is_relative_to(app) and p.suffix == ".py"
        ),
        ("前端页面", "Frontend Pages"): sum(1 for p in files if p.is_relative_to(views) and p.suffix == ".vue"),
    }
    failures = 0
    for lang, name in enumerate(("README.md", "README.en.md")):
        table = dict(re.findall(r"^\| ([^|]+) \| \*\*([\d,]+)\*\*", (ROOT / name).read_text(encoding="utf-8"), re.M))
        for labels, value in expected.items():
            if table.get(labels[lang], "").replace(",", "") != str(value):
                print(f"{name}: expected {labels[lang]} = {value}")
                failures += 1
    return failures


def check_routes(rows):
    routes = {(row["method"], row["path"]) for row in rows}
    failures = checked = 0
    for source in [ROOT / "doc/apiDoc.md", *sorted((ROOT / "doc/flowcharts").glob("*.md"))]:
        for number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
            if source.name == "apiDoc.md":
                pairs = re.findall(r"\|\s*(/[\w./{}-]+)\s*\|\s*(GET|POST|PUT|PATCH|DELETE)\s*\|", line)
                references = [(method, path) for path, method in pairs]
                references.extend(re.findall(r"\b(GET|POST|PUT|PATCH|DELETE)\s+`(/api/[\w./{}-]+)`", line))
            else:
                references = re.findall(r"\b(GET|POST|PUT|PATCH|DELETE)\s+(/[\w./{}-]+)", line)
            for method, path in references:
                checked += 1
                full_path = "/api/" + path.removeprefix("/api/").lstrip("/")
                if (method, full_path) not in routes:
                    print(f"{source.relative_to(ROOT)}:{number}: unknown endpoint {method} {full_path}")
                    failures += 1
    print(f"Checked {checked} route references, {failures} unresolved")
    return failures


def check():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    files = {ROOT / name for name in tracked if name and (ROOT / name).is_file()}
    targets = files | {parent for path in files for parent in path.parents if parent.is_relative_to(ROOT)}
    docs = sorted(path for path in files if path.suffix.lower() == ".md")
    checked = failures = 0
    for source in docs:
        for number, line in lines(source):
            for value in LINK.findall(re.sub(r"`[^`]*`", "", line)):
                url = urlsplit(value)
                if url.scheme or url.netloc:
                    continue
                base = ROOT if url.path.startswith("/") else source.parent
                path = (base / unquote(url.path).lstrip("/")).resolve() if url.path else source
                checked += 1
                if path not in targets or (
                    url.fragment and path.suffix == ".md" and unquote(url.fragment) not in anchors(path)
                ):
                    failures += 1
                    print(f"{source.relative_to(ROOT)}:{number}: {value}")
    print(f"Checked {checked} local references in {len(docs)} Markdown files, {failures} unresolved")
    rows = json.loads((ROOT / "fastapi_be/rbac_matrix.json").read_text(encoding="utf-8"))
    failures += check_counts(files, rows)
    failures += check_routes(rows)
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(check())
