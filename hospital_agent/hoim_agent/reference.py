"""Generate the public operation inventory and workflow handbook from the executable catalog."""

import argparse
import csv
import io
from collections import defaultdict
from pathlib import Path

from .catalog import (
    NAMES,
    OPERATIONS,
    PRIVATE_BODIES,
    SELF_INFO,
    attachments,
    download,
    module,
    needs_review,
    required_inputs,
)
from .workflows import WORKFLOWS

ROOT = Path(__file__).resolve().parents[1]


def host_input(code):
    if code in PRIVATE_BODIES:
        return "账号请求体"
    if code == SELF_INFO:
        return "当前账号会话"
    if "x-integration-key" in OPERATIONS[code]["headers"]["properties"]:
        return "集成凭据"
    if fields := attachments(code):
        return "附件别名 " + "、".join(sorted(fields))
    return ""


def inventory():
    links = defaultdict(list)
    for key, flow in WORKFLOWS.items():
        for number, step in enumerate(flow["steps"], 1):
            links[step["code"]].append(f"{key} #{number}")

    stream = io.StringIO()
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(
        [
            "模块",
            "模块工作流",
            "业务操作",
            "operation",
            "独立工具名",
            "是否确认",
            "必填输入",
            "宿主输入",
            "响应类型",
            "返回文件回执",
            "专门工作流和步骤",
            "MCP 授权码",
        ]
    )
    for code in sorted(OPERATIONS, key=lambda c: (module(c), c)):
        op = OPERATIONS[code]
        writer.writerow(
            [
                op["module_label"],
                f"module:{module(code)}",
                op["title"],
                code,
                NAMES[code],
                "是" if needs_review(code) else "否",
                "、".join(required_inputs(code)),
                host_input(code),
                op["response_type"],
                "是" if download(code) else "否",
                "、".join(links[code]),
                f"MCP {code}",
            ]
        )
    return "\ufeff" + stream.getvalue()


def handbook():
    count = sum(len(item["steps"]) for item in WORKFLOWS.values())
    lines = [
        "# HIS 工作流速查",
        "",
        "[接入手册](HIS.md) · [工具目录 CSV](OPERATIONS.csv) · [权限管理](../doc/permission-management.md) · [流程定义](hoim_agent/workflows.py)",
        "",
        f"共 {len(WORKFLOWS)} 条流程、{count} 步。将流程标识传给 `his_guide`，查看本次登录账号的可用操作和交接安排。"
        "调用 `his_call` 时传入流程标识、步骤号和操作。条件列为空的步骤按顺序核对，条件列有值时先判断是否适用。",
        "",
        "| 流程 | 标识 | 步骤数 |",
        "| --- | --- | ---: |",
    ]
    for key, flow in WORKFLOWS.items():
        lines.append(f"| [{flow['title']}](#{key}) | `{key}` | {len(flow['steps'])} |")
    for key, flow in WORKFLOWS.items():
        lines.extend(
            [
                "",
                f"## {key}",
                "",
                f"**{flow['title']}**　{flow['goal']}",
                "",
                "| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |",
                "| ---: | --- | --- | --- | --- | --- |",
            ]
        )
        for number, step in enumerate(flow["steps"], 1):
            code = step["code"]
            cells = [
                str(number),
                f"{step['action']}<br>`{code}`",
                step["requires"],
                step.get("when", ""),
                step["check"],
                "需要" if needs_review(code) else "",
            ]
            lines.append("| " + " | ".join(value.replace("|", r"\|").replace("\n", " ") for value in cells) + " |")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for path, render in ((ROOT / "OPERATIONS.csv", inventory), (ROOT / "WORKFLOWS.md", handbook)):
        content = render().encode()
        if args.check:
            if not path.is_file() or path.read_bytes() != content:
                raise SystemExit(f"Update {path.name} from hospital_agent with python -m hoim_agent.reference")
        else:
            path.write_bytes(content)
    print(f"Verified {len(OPERATIONS)} operations and {len(WORKFLOWS)} workflow guides")


if __name__ == "__main__":
    main()
