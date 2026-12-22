from __future__ import annotations

import json
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.catalog import list_engineers
from aid_ui.paths import aid_home, org_cache_path

DEPT_MAP = (
    ("dept-requirements", "Requirements", ("req-guardian",)),
    ("dept-design", "Design", ("functional-specs", "system-designer", "unit-designer")),
    ("dept-build", "Build", ("adept", "tools-manager")),
    ("dept-verify", "Verify", ("test-master", "last-boss")),
    ("dept-knowledge", "Knowledge", ("researcher", "ssot-gate")),
    ("dept-board", "Board", ("issue-manager",)),
)


def default_org(engineers: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    roster = engineers if engineers is not None else list_engineers()
    by_id = {row["id"]: row for row in roster}
    nodes: list[dict[str, Any]] = [{
        "id": "org-aid",
        "type": "department",
        "label": "A.I.D",
        "parentId": None,
    }]
    placed = set()
    for dept_id, label, member_ids in DEPT_MAP:
        members = [mid for mid in member_ids if mid in by_id]
        if not members:
            continue
        nodes.append({
            "id": dept_id,
            "type": "department",
            "label": label,
            "parentId": "org-aid",
        })
        for mid in members:
            row = by_id[mid]
            nodes.append(_role_node(row, dept_id))
            placed.add(mid)
    hired = [row for row in roster if row["id"] not in placed]
    if hired:
        nodes.append({
            "id": "dept-hired",
            "type": "department",
            "label": "Hired",
            "parentId": "org-aid",
        })
        for row in hired:
            nodes.append(_role_node(row, "dept-hired"))
    return {"nodes": nodes, "source": "default"}


def _role_node(row: dict[str, Any], parent_id: str) -> dict[str, Any]:
    return {
        "id": "role-%s" % row["id"],
        "type": "role",
        "label": row.get("name") or row["id"],
        "engineerId": row["id"],
        "parentId": parent_id,
        "kinds": [k for k in (row.get("kinds") or []) if k in VMODEL_KINDS],
    }


def validate_org(data: dict[str, Any]) -> dict[str, Any]:
    nodes = data.get("nodes")
    if not isinstance(nodes, list):
        raise ValueError("org.nodes must be a list")
    ids = []
    clean = []
    for raw in nodes:
        if not isinstance(raw, dict) or not raw.get("id"):
            raise ValueError("each node needs an id")
        ntype = raw.get("type")
        if ntype not in ("department", "role", "deliverable"):
            raise ValueError("unknown node type")
        node = {
            "id": str(raw["id"]),
            "type": ntype,
            "label": str(raw.get("label") or raw["id"]),
            "parentId": raw.get("parentId") or None,
        }
        if ntype == "role":
            node["engineerId"] = raw.get("engineerId") or None
            node["kinds"] = [k for k in (raw.get("kinds") or []) if k in VMODEL_KINDS]
        if ntype == "deliverable":
            kind = raw.get("kind")
            if kind not in VMODEL_KINDS:
                raise ValueError("deliverable kind must be one of %s" % ",".join(VMODEL_KINDS))
            node["kind"] = kind
            node["issueNumber"] = raw.get("issueNumber")
            node["issueTitle"] = raw.get("issueTitle") or ""
        x = raw.get("x")
        y = raw.get("y")
        if (
            isinstance(x, (int, float))
            and isinstance(y, (int, float))
            and not isinstance(x, bool)
            and not isinstance(y, bool)
        ):
            node["x"] = float(x)
            node["y"] = float(y)
        if node["id"] in ids:
            raise ValueError("duplicate node id")
        ids.append(node["id"])
        clean.append(node)
    idset = set(ids)
    for node in clean:
        parent = node.get("parentId")
        if parent and parent not in idset:
            raise ValueError("missing parent %s" % parent)
        if parent == node["id"]:
            raise ValueError("node cannot parent itself")
    return {"nodes": clean, "source": data.get("source") or "local"}


def load_org_cache() -> dict[str, Any] | None:
    path = org_cache_path()
    if not path.is_file():
        return None
    return validate_org(json.loads(path.read_text(encoding="utf-8")))


def save_org_cache(data: dict[str, Any]) -> dict[str, Any]:
    clean = validate_org(data)
    path = org_cache_path()
    aid_home().mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean, indent=2) + "\n", encoding="utf-8")
    return clean
