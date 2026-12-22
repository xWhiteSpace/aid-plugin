from __future__ import annotations

import json
import os
import sys
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.catalog import list_engineers
from aid_ui.paths import aid_home, plugin_root, workspace_root

SCRIPTS = plugin_root() / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))
import aid_org  # noqa: E402


def _root() -> str:
    return str(workspace_root())


def _aid() -> str:
    return str(aid_home())


def _plugin() -> str:
    return str(plugin_root())


def default_org(engineers: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    roster = engineers if engineers is not None else list_engineers()
    hierarchy = aid_org.validate_hierarchy(
        aid_org.load_default_hierarchy(_plugin()),
        _root(),
        _plugin(),
        _aid(),
    )
    chart = aid_org.hierarchy_to_chart(hierarchy, roster, aid_org.load_layout(_root(), _aid()))
    chart["source"] = "default"
    chart["unassigned"] = hierarchy.get("unassigned") or chart.get("unassigned") or []
    return chart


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
        if raw.get("teamId"):
            node["teamId"] = str(raw["teamId"])
        if ntype == "role":
            node["engineerId"] = raw.get("engineerId") or None
            node["kinds"] = [k for k in (raw.get("kinds") or []) if k in VMODEL_KINDS]
            if raw.get("leader"):
                node["leader"] = True
            if raw.get("unassigned"):
                node["unassigned"] = True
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


def chart_from_hierarchy(hierarchy: dict[str, Any], engineers: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    roster = engineers if engineers is not None else list_engineers()
    layout = aid_org.load_layout(_root(), _aid())
    chart = aid_org.hierarchy_to_chart(hierarchy, roster, layout)
    chart["source"] = hierarchy.get("source") or "file"
    chart["unassigned"] = hierarchy.get("unassigned") or []
    return chart


def load_live_hierarchy(issue_body: str | None = None) -> dict[str, Any]:
    try:
        loaded = aid_org.load_hierarchy(
            _root(),
            _plugin(),
            _aid(),
            issue_body=issue_body,
            write_import=True,
        )
    except aid_org.OrgError as exc:
        raise ValueError(str(exc)) from exc
    return chart_from_hierarchy(loaded)


def save_live_hierarchy(data: dict[str, Any]) -> dict[str, Any]:
    clean = validate_org(data)
    previous = None
    path = aid_org.hierarchy_path(_root(), _aid())
    try:
        if os.path.isfile(path):
            previous = aid_org.normalize_hierarchy(aid_org.load_json_file(path))
        hierarchy = aid_org.chart_to_hierarchy(clean, previous)
        checked = aid_org.validate_hierarchy(hierarchy, _root(), _plugin(), _aid())
        aid_org.save_hierarchy(checked, _root(), _aid())
        aid_org.save_layout(aid_org.layout_from_chart(clean), _root(), _aid())
        checked["source"] = "file"
        return chart_from_hierarchy(checked)
    except aid_org.OrgError as exc:
        raise ValueError(str(exc)) from exc


def load_org_cache() -> dict[str, Any] | None:
    path = aid_home() / "org.json"
    if not path.is_file():
        return None
    return validate_org(json.loads(path.read_text(encoding="utf-8")))
