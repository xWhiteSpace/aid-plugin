from __future__ import annotations

import json
import re
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.org import _edge, _slug, default_org, load_org_cache, save_org_cache, validate_org

ORG_HINT_RE = re.compile(
    r"\b("
    r"hierarchy|org(?:anisation|anization)?(?:\s+chart)?|ai\s*team|"
    r"reports?\s+to|reports-to|reporting\s+line|"
    r"add\s+department|change\s+rank|set\s+rank|"
    r"attach(?:\s+issue)?|rewire|manager"
    r")\b",
    re.I,
)
REPORTS_RE = re.compile(
    r"^(?:please\s+)?(?:make\s+|set\s+)?(.+?)\s+reports?\s+to\s+(.+?)\s*$",
    re.I,
)
MOVE_RE = re.compile(
    r"^(?:please\s+)?(?:move|rewire|put)\s+(.+?)\s+(?:under|to|onto)\s+(.+?)\s*$",
    re.I,
)
RANK_RE = re.compile(
    r"^(?:please\s+)?(?:change|set)\s+(?:the\s+)?rank\s+(?:of\s+)?(.+?)\s+to\s+(\d+)\s*$"
    r"|^(?:please\s+)?(?:change|set)\s+(.+?)\s+rank\s+to\s+(\d+)\s*$"
    r"|^(.+?)\s+rank\s+(\d+)\s*$",
    re.I,
)
DEPT_RE = re.compile(
    r"^(?:please\s+)?add\s+department\s+(.+?)(?:\s+(?:under|to)\s+(.+))?\s*$",
    re.I,
)
ATTACH_RE = re.compile(
    r"^(?:please\s+)?attach(?:\s+issue)?\s+#?(\d+)(?:\s+(.+?))?\s+to\s+(.+?)\s*$",
    re.I,
)
HIRE_RE = re.compile(
    r"^(?:please\s+)?hire\s+(.+?)(?:\s+reports?\s+to\s+(.+))?\s*$",
    re.I,
)
FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.S)
JSON_ORG_RE = re.compile(r"\{.*\"nodes\".*\}", re.S)


def current_org() -> dict[str, Any]:
    cached = load_org_cache()
    if cached:
        return cached
    return default_org()


def parse_org_command(message: str) -> dict[str, Any] | None:
    text = (message or "").strip().strip(".")
    if not text:
        return None
    match = REPORTS_RE.match(text)
    if match:
        return {"op": "reports-to", "child": match.group(1).strip(), "parent": match.group(2).strip()}
    match = MOVE_RE.match(text)
    if match:
        return {"op": "reports-to", "child": match.group(1).strip(), "parent": match.group(2).strip()}
    match = RANK_RE.match(text)
    if match:
        groups = [item for item in match.groups() if item]
        return {"op": "rank", "child": groups[0].strip(), "rank": int(groups[1])}
    match = DEPT_RE.match(text)
    if match:
        return {
            "op": "department",
            "label": match.group(1).strip(),
            "parent": (match.group(2) or "").strip() or None,
        }
    match = ATTACH_RE.match(text)
    if match:
        return {
            "op": "attach",
            "issueNumber": int(match.group(1)),
            "title": (match.group(2) or "").strip(),
            "parent": match.group(3).strip(),
        }
    match = HIRE_RE.match(text)
    if match:
        return {
            "op": "hire",
            "label": match.group(1).strip(),
            "parent": (match.group(2) or "").strip() or None,
        }
    return None


def is_org_chat(message: str, org: dict[str, Any] | None = None) -> bool:
    text = message or ""
    if ORG_HINT_RE.search(text):
        return True
    command = parse_org_command(text)
    if not command:
        return False
    data = org or current_org()
    if command["op"] == "reports-to":
        return bool(find_node(data, command["child"]) and find_node(data, command["parent"]))
    if command["op"] == "rank":
        node = find_node(data, command["child"])
        return bool(node and node.get("type") == "role")
    if command["op"] == "attach":
        return bool(find_node(data, command["parent"]))
    if command["op"] in ("department", "hire"):
        return True
    return False


def find_node(org: dict[str, Any], needle: str) -> dict[str, Any] | None:
    raw = (needle or "").strip().strip("\"'")
    if not raw:
        return None
    lower = raw.lower()
    slug = _slug(raw)
    nodes = list(org.get("nodes") or [])
    for node in nodes:
        if str(node.get("id") or "").lower() == lower:
            return node
        if str(node.get("label") or "").lower() == lower:
            return node
        if str(node.get("engineerId") or "").lower() == lower:
            return node
    for node in nodes:
        if _slug(str(node.get("label") or "")) == slug:
            return node
        if str(node.get("id") or "").endswith(slug) and slug:
            return node
    return None


def org_payload_from_reply(reply: str | None) -> dict[str, Any] | None:
    if not reply:
        return None
    text = reply.strip()
    payload = None
    if text.startswith("{") and text.endswith("}"):
        try:
            payload = json.loads(text)
        except json.JSONDecodeError:
            payload = None
    if payload is None:
        fence = FENCE_RE.search(text)
        if fence:
            try:
                payload = json.loads(fence.group(1))
            except json.JSONDecodeError:
                payload = None
    if payload is None:
        match = JSON_ORG_RE.search(text)
        if match:
            try:
                payload = json.loads(match.group(0))
            except json.JSONDecodeError:
                payload = None
    if not isinstance(payload, dict) or "nodes" not in payload:
        return None
    return payload


def org_from_reply(reply: str | None) -> dict[str, Any] | None:
    payload = org_payload_from_reply(reply)
    if payload is None:
        return None
    return validate_org(payload)


def keep_positions(incoming: dict[str, Any], current: dict[str, Any]) -> dict[str, Any]:
    known = {node["id"]: node for node in current.get("nodes") or []}
    nodes = []
    for raw in incoming.get("nodes") or []:
        node = dict(raw)
        old = known.get(node.get("id"))
        if old and "x" not in node and "y" not in node and "x" in old and "y" in old:
            node["x"] = old["x"]
            node["y"] = old["y"]
        nodes.append(node)
    out = dict(incoming)
    out["nodes"] = nodes
    return out


def _replace_parent_edge(org: dict[str, Any], child: dict[str, Any]) -> None:
    child_id = child["id"]
    parent_id = child.get("parentId")
    kept = []
    for edge in org.get("edges") or []:
        relationship = edge.get("relationship")
        if relationship == "reports-to" and edge.get("source") == child_id:
            continue
        if relationship == "owns-stage" and edge.get("target") == child_id:
            continue
        if relationship == "produces" and edge.get("target") == child_id:
            continue
        kept.append(edge)
    if parent_id:
        ntype = child.get("type")
        if ntype == "stage":
            kept.append(_edge("owns-stage", parent_id, child_id))
        elif ntype in ("artifact", "deliverable"):
            kept.append(_edge("produces", parent_id, child_id))
        else:
            kept.append(_edge("reports-to", child_id, parent_id))
    org["edges"] = kept


def apply_org_command(
    org: dict[str, Any],
    command: dict[str, Any],
    issue_refs: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    data = {
        "nodes": [dict(node) for node in org.get("nodes") or []],
        "edges": [dict(edge) for edge in org.get("edges") or []],
        "source": org.get("source") or "local",
    }
    op = command.get("op")
    if op == "reports-to":
        child = find_node(data, str(command.get("child") or ""))
        parent = find_node(data, str(command.get("parent") or ""))
        if not child or not parent or child["id"] == parent["id"]:
            return None
        child["parentId"] = parent["id"]
        data["nodes"] = [child if node["id"] == child["id"] else node for node in data["nodes"]]
        _replace_parent_edge(data, child)
        return data
    if op == "rank":
        child = find_node(data, str(command.get("child") or ""))
        rank = command.get("rank")
        if not child or child.get("type") != "role" or not isinstance(rank, int) or rank < 1:
            return None
        child["rank"] = rank
        data["nodes"] = [child if node["id"] == child["id"] else node for node in data["nodes"]]
        return data
    if op == "department":
        label = str(command.get("label") or "").strip()
        if not label:
            return None
        parent = find_node(data, str(command.get("parent") or "")) if command.get("parent") else find_node(data, "A.I.D")
        node_id = "dept-%s" % _slug(label)
        if any(node["id"] == node_id for node in data["nodes"]):
            return None
        node = {
            "id": node_id,
            "type": "department",
            "label": label,
            "parentId": parent["id"] if parent else None,
        }
        data["nodes"].append(node)
        _replace_parent_edge(data, node)
        return data
    if op == "attach":
        parent = find_node(data, str(command.get("parent") or ""))
        number = command.get("issueNumber")
        if not parent or not isinstance(number, int):
            return None
        title = str(command.get("title") or "").strip()
        kind = "USR"
        for ref in issue_refs or []:
            if ref.get("number") == number:
                title = title or str(ref.get("title") or "")
                if ref.get("kind") in VMODEL_KINDS:
                    kind = str(ref.get("kind"))
                break
        node_id = "del-%s" % number
        existing = next((node for node in data["nodes"] if node["id"] == node_id), None)
        node = existing or {
            "id": node_id,
            "type": "deliverable",
            "label": title or ("Issue #%s" % number),
            "kind": kind,
            "issueNumber": number,
            "issueTitle": title,
        }
        node["parentId"] = parent["id"]
        node["kind"] = node.get("kind") or kind
        node["issueNumber"] = number
        node["issueTitle"] = title or node.get("issueTitle") or ""
        if title:
            node["label"] = title
        if existing:
            data["nodes"] = [node if item["id"] == node_id else item for item in data["nodes"]]
        else:
            data["nodes"].append(node)
        _replace_parent_edge(data, node)
        return data
    if op == "hire":
        label = str(command.get("label") or "").strip()
        if not label:
            return None
        existing = find_node(data, label)
        parent = find_node(data, str(command.get("parent") or "")) if command.get("parent") else find_node(data, "A.I.D")
        if existing:
            if existing.get("type") != "role" or not parent:
                return None
            existing["parentId"] = parent["id"]
            data["nodes"] = [existing if node["id"] == existing["id"] else node for node in data["nodes"]]
            _replace_parent_edge(data, existing)
            return data
        engineer_id = _slug(label)
        node = {
            "id": "role-%s" % engineer_id,
            "type": "role",
            "label": label,
            "engineerId": engineer_id,
            "parentId": parent["id"] if parent else None,
            "rank": 4,
            "kinds": [],
        }
        if any(item["id"] == node["id"] for item in data["nodes"]):
            return None
        data["nodes"].append(node)
        _replace_parent_edge(data, node)
        return data
    return None


def apply_chat_org(
    message: str,
    reply: str | None = None,
    issue_refs: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    current = current_org()
    if not is_org_chat(message, current):
        return None
    payload = org_payload_from_reply(reply)
    patched = None
    if payload and payload.get("nodes"):
        patched = keep_positions(validate_org(payload), current)
        for node in patched.get("nodes") or []:
            _replace_parent_edge(patched, node)
    else:
        command = parse_org_command(message)
        if command:
            patched = apply_org_command(current, command, issue_refs)
    if not patched:
        return None
    clean = validate_org(patched)
    return save_org_cache(clean)
