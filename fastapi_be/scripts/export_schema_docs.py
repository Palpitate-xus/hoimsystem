"""Document the SQLAlchemy metadata used to bootstrap an empty HOIM database."""

import argparse
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
OUTPUT = BACKEND.parent / "doc" / "schema.md"


def render():
    # No database credentials, connection or schema changes are needed.
    os.environ.update(ENVIRONMENT="development", DATABASE_URL="sqlite:///:memory:", SECRET_KEY="offline-schema-docs-process-only-00000000")
    sys.path.insert(0, str(BACKEND))
    from sqlalchemy.dialects.postgresql import dialect

    from app.models import Base

    tables = sorted(Base.metadata.tables.values(), key=lambda table: table.name)
    pg = dialect()
    lines = [
        "# 数据表与字段",
        "",
        f"共 {len(tables)} 张业务表，{sum(len(t.columns) for t in tables):,} 个字段。类型按 PostgreSQL 方言展示。主键标为 PK，外键列出目标表和字段。",
        "",
        "[业务关系与迁移](databaseDoc.md) · [状态与角色](data-dictionary.md) · [生成脚本](../fastapi_be/scripts/export_schema_docs.py)",
        "",
    ]
    for table in tables:
        lines.extend([f"## {table.name}", "", "| 字段 | 类型 | 可空 | 键 |", "| --- | --- | --- | --- |"])
        for column in table.columns:
            keys = ["PK"] if column.primary_key else []
            keys.extend(f"→ {key}" for key in sorted(fk.target_fullname for fk in column.foreign_keys))
            sql_type = column.type.compile(dialect=pg)
            lines.append(f"| {column.name} | {sql_type} | {'是' if column.nullable else '否'} | {', '.join(keys)} |")
        lines.append("")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = render()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Schema docs differ. Run python fastapi_be/scripts/export_schema_docs.py")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
    print(text.splitlines()[2])


if __name__ == "__main__":
    main()
