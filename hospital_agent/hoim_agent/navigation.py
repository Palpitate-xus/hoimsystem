"""Project workflows onto the current account. Never treat an HTTP success as a completed business step."""

from collections import Counter, defaultdict

from .catalog import (
    CODES,
    NAMES,
    OPERATIONS,
    PRIVATE_BODIES,
    attachments,
    download,
    input_schema,
    module,
    needs_review,
    required_inputs,
)
from .gateway import Rejected
from .workflows import WORKFLOWS


def _normalize(value: str) -> str:
    return "".join(ch for ch in value.casefold() if ch.isalnum())


def _brief(code: str) -> dict:
    return {
        "operation": code,
        "tool": NAMES[code],
        "title": OPERATIONS[code]["title"],
        "module": module(code),
        "review": needs_review(code),
    }


def _summary(key: str) -> dict:
    workflow = WORKFLOWS[key]
    return {"workflow": key, "title": workflow["title"], "goal": workflow["goal"]}


def _step(key: str, number: int, allowed: frozenset) -> dict:
    step = WORKFLOWS[key]["steps"][number - 1]
    code = step["code"]
    if code not in allowed:
        return {
            "step": number,
            "handoff": True,
            "action": step["action"],
            "when": step.get("when", "必经步骤"),
            "check": "交由有权限的岗位处理，取得回执后再继续",
        }
    return {
        "step": number,
        **_brief(code),
        "required": required_inputs(code),
        **{k: v for k, v in step.items() if k != "code"},
    }


_INDEX = defaultdict(list)
for _key, _guide in WORKFLOWS.items():
    for _number, _item in enumerate(_guide["steps"], 1):
        _INDEX[_item["code"]].append((_key, _number))


class Navigator:
    def __init__(self, allowed: frozenset[str]):
        self.allowed = allowed

    def operation(self, value: str) -> str:
        code = CODES.get(value, value)
        if code not in self.allowed:
            raise Rejected("access_denied")
        return code

    def find(self, text: str = "", module_id: str = "", offset: int = 0, limit: int = 12) -> dict:
        eligible = sorted(code for code in self.allowed if not module_id or module(code) == module_id)
        terms = [_normalize(word) for word in text.split()]

        def match(*fields: str) -> bool:
            content = _normalize(" ".join(fields))
            return all(term in content for term in terms)

        keys = sorted({key for code in eligible for key, _ in _INDEX.get(code, ())})
        guides = [
            _summary(key)
            for key in keys
            if match(
                key,
                WORKFLOWS[key]["title"],
                WORKFLOWS[key]["goal"],
                *(s["action"] for s in WORKFLOWS[key]["steps"] if s["code"] in self.allowed),
            )
        ]
        hits = [
            code
            for code in eligible
            if match(code, NAMES[code], module(code), OPERATIONS[code]["title"], OPERATIONS[code]["module_label"])
        ]
        counts = Counter(module(code) for code in hits)
        labels = {module(code): OPERATIONS[code]["module_label"] for code in hits}
        return {
            "workflows": guides,
            "modules": [
                {"module": name, "title": labels[name], "count": counts[name], "workflow": f"module:{name}"}
                for name in sorted(counts)
            ],
            "total": len(hits),
            "operations": [_brief(code) for code in hits[offset : offset + limit]],
            "next_offset": offset + limit if offset + limit < len(hits) else None,
        }

    def guide(self, workflow: str) -> dict:
        if workflow.startswith("module:"):
            name = workflow.removeprefix("module:")
            choices = sorted(code for code in self.allowed if module(code) == name)
            if not choices:
                raise Rejected("workflow_unavailable")
            reads = [_brief(code) for code in choices if not needs_review(code)]
            return {
                "workflow": workflow,
                "title": OPERATIONS[choices[0]]["module_label"],
                "steps": [
                    {
                        "step": 1,
                        "action": "核对目标和当前状态",
                        "choose_read": reads,
                        "check": "选用相关查询或由负责岗位提供来源编号和最新记录",
                    },
                    {
                        "step": 2,
                        "action": "按目标选一项操作",
                        "choose_one": [_brief(code) for code in choices],
                        "check": "用 his_describe 核实必填项。需要确认时取得本次人工批准，只提交一次",
                    },
                    {
                        "step": 3,
                        "action": "核对回执",
                        "choose_read": reads,
                        "check": "按原编号复查状态，结果不明确时停下并转人工核对",
                    },
                ],
            }
        guide = WORKFLOWS.get(workflow)
        if not guide or not any(step["code"] in self.allowed for step in guide["steps"]):
            raise Rejected("workflow_unavailable")
        return {
            **_summary(workflow),
            "steps": [_step(workflow, i, self.allowed) for i in range(1, len(guide["steps"]) + 1)],
        }

    def describe(self, code: str) -> dict:
        entry = OPERATIONS[code]
        description = entry["description"]
        if code.startswith("GET /api/healthRecord/"):
            description = "查询当前登录患者本人资料，需先关联患者档案。"
        return {
            **_brief(code),
            "description": description,
            "input_schema": input_schema(code),
            "required": required_inputs(code),
            "response_type": entry["response_type"],
            "download": download(code),
            "host_body": code in PRIVATE_BODIES,
            "attachment_fields": sorted(attachments(code)),
            "host_headers": [key for key in entry["headers"]["properties"] if key.lower() == "x-integration-key"],
            **self.context(code),
        }

    def context(self, code: str, workflow: str | None = None, step: int | None = None) -> dict:
        matches = _INDEX.get(code, [])
        fallback = f"module:{module(code)}"
        if workflow == fallback:
            number = 2 if step is None else step
            if number not in (1, 2, 3) or (number != 2 and needs_review(code)):
                raise Rejected("workflow_mismatch")
            steps = self.guide(fallback)["steps"]
            current = steps[number - 1]
            return {
                "workflow": fallback,
                "current": {**_brief(code), "step": number, "action": current["action"], "check": current["check"]},
                "after_check": steps[number : number + 1],
            }
        if workflow:
            positions = [i for key, i in matches if key == workflow and step in (None, i)]
            if not positions:
                raise Rejected("workflow_mismatch")
            if len(positions) != 1:
                raise Rejected("step_required")
            number = positions[0]
            result = {"workflow": workflow, "current": _step(workflow, number, self.allowed)}
            remaining = WORKFLOWS[workflow]["steps"][number:]
            # Offer conditional branches up to and including the next unconditional step.
            candidates = []
            for i, item in enumerate(remaining, number + 1):
                candidates.append(_step(workflow, i, self.allowed))
                if not item.get("when"):
                    break
            result["after_check"] = candidates
            return result
        if step is not None:
            raise Rejected("workflow_mismatch")
        reads = [c for c in self.allowed if not needs_review(c) and module(c) == module(code)]
        path = code.split(" ")[1].split("/")
        reads.sort(key=lambda c: (-sum(a == b for a, b in zip(path, c.split(" ")[1].split("/"))), c))
        # A direct tool may be used without a workflow. Only infer a unique context.
        inferred = {}
        if len(matches) == 1:
            inferred = self.context(code, *matches[0])
        elif not matches:
            inferred = self.context(code, fallback, 2)
        return {
            **inferred,
            "module_workflow": fallback,
            "workflows": [{**_step(key, i, self.allowed), **_summary(key)} for key, i in matches],
            "related_reads": [_brief(c) for c in reads[:5]],
            "check": "核对来源编号、对象和当前状态。多个流程或步骤共用此接口时，先用 his_guide 明确对应步骤。",
        }
