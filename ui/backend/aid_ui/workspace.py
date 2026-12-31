from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from aid_ui.paths import workspace_dir, workspace_graph_path

VIEW_IDS = ("conceptual", "prototype", "digital-twin")
DEFAULT_VIEW = "digital-twin"
NODE_TYPES = {
    "conceptual": ("idea", "branch", "path"),
    "prototype": ("harness", "fixture", "check"),
    "digital-twin": ("product", "module", "surface"),
}
SLUG_RE = re.compile(r"[^a-z0-9]+")
CLAUSE_RE = re.compile(r"[\n;]+|(?:\.\s+)|(?:\s+then\s+)|(?:\s*->\s*)", re.I)
VIEW_PREFIX_RE = re.compile(
    r"^(conceptual|prototype|digital[\s-]?twin)\s*[:\-]\s*",
    re.I,
)


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _slug(value: str) -> str:
    cleaned = SLUG_RE.sub("-", (value or "").strip().lower()).strip("-")
    return (cleaned or "node")[:40]


def empty_graph(view: str) -> dict[str, Any]:
    if view not in VIEW_IDS:
        raise ValueError("unknown workspace view")
    return {"view": view, "nodes": [], "edges": [], "source": "empty"}


def validate_view(view: str) -> str:
    if view not in VIEW_IDS:
        raise ValueError("workspace view must be one of %s" % ",".join(VIEW_IDS))
    return view


def validate_graph(view: str, data: dict[str, Any]) -> dict[str, Any]:
    view = validate_view(view)
    if not isinstance(data, dict):
        raise ValueError("graph must be an object")
    if data.get("view") not in (None, view):
        raise ValueError("graph view does not match %s" % view)
    nodes = data.get("nodes")
    edges = data.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise ValueError("graph needs nodes and edges lists")
    allowed = NODE_TYPES[view]
    clean_nodes: list[dict[str, Any]] = []
    ids: list[str] = []
    for raw in nodes:
        if not isinstance(raw, dict) or not raw.get("id"):
            raise ValueError("each node needs an id")
        ntype = raw.get("type") or allowed[0]
        if ntype not in allowed:
            raise ValueError("node type %s does not belong in %s" % (ntype, view))
        if view != "prototype" and ntype in NODE_TYPES["prototype"]:
            raise ValueError("prototype harness nodes stay in the prototype file")
        if view == "prototype" and raw.get("changesProductCode"):
            raise ValueError("prototype harness nodes do not change product code")
        node: dict[str, Any] = {
            "id": str(raw["id"]),
            "type": ntype,
            "label": str(raw.get("label") or raw["id"]),
        }
        if raw.get("detail"):
            node["detail"] = str(raw["detail"])
        if view == "prototype":
            node["changesProductCode"] = False
            if raw.get("conceptualPath"):
                node["conceptualPath"] = str(raw["conceptualPath"])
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
        clean_nodes.append(node)
    idset = set(ids)
    clean_edges: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in edges:
        if not isinstance(raw, dict):
            raise ValueError("each edge must be an object")
        source = str(raw.get("source") or "")
        target = str(raw.get("target") or "")
        if not source or not target:
            raise ValueError("each edge needs a source and a target")
        if source not in idset or target not in idset:
            raise ValueError("edge endpoints must be existing nodes")
        if source == target:
            raise ValueError("edge cannot point at itself")
        edge_id = str(raw.get("id") or "%s-%s" % (source, target))
        if edge_id in seen:
            raise ValueError("duplicate edge id")
        seen.add(edge_id)
        edge = {"id": edge_id, "source": source, "target": target}
        if raw.get("label"):
            edge["label"] = str(raw["label"])
        clean_edges.append(edge)
    out: dict[str, Any] = {
        "view": view,
        "nodes": clean_nodes,
        "edges": clean_edges,
        "source": data.get("source") or "local",
    }
    saved_at = data.get("savedAt")
    if isinstance(saved_at, str) and saved_at.strip():
        out["savedAt"] = saved_at.strip()
    return out


def load_graph(view: str) -> dict[str, Any]:
    view = validate_view(view)
    path = workspace_graph_path(view)
    if not path.is_file():
        return empty_graph(view)
    return validate_graph(view, json.loads(path.read_text(encoding="utf-8")))


def save_graph(view: str, data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    clean = validate_graph(view, data)
    if stamp:
        clean["savedAt"] = _now()
        clean["source"] = data.get("source") or clean.get("source") or "local"
    path = workspace_graph_path(view)
    workspace_dir().mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean, indent=2) + "\n", encoding="utf-8")
    return clean


def load_all_graphs() -> dict[str, Any]:
    return {
        "defaultView": DEFAULT_VIEW,
        "views": list(VIEW_IDS),
        "graphs": {view: load_graph(view) for view in VIEW_IDS},
    }


def save_positions(view: str, nodes: list[dict[str, Any]]) -> dict[str, Any]:
    """Keep A.I.D's nodes and edges. Only dragged positions change."""
    current = load_graph(view)
    by_id = {node["id"]: dict(node) for node in current["nodes"]}
    if not isinstance(nodes, list):
        raise ValueError("nodes must be a list")
    incoming_ids = []
    for raw in nodes:
        if not isinstance(raw, dict) or not raw.get("id"):
            raise ValueError("each node needs an id")
        node_id = str(raw["id"])
        incoming_ids.append(node_id)
        if node_id not in by_id:
            raise ValueError("the user does not place nodes; A.I.D writes the graph")
        x = raw.get("x")
        y = raw.get("y")
        if (
            isinstance(x, (int, float))
            and isinstance(y, (int, float))
            and not isinstance(x, bool)
            and not isinstance(y, bool)
        ):
            by_id[node_id]["x"] = float(x)
            by_id[node_id]["y"] = float(y)
    if set(incoming_ids) != set(by_id):
        raise ValueError("position save must keep the same nodes")
    current["nodes"] = [by_id[node["id"]] for node in current["nodes"]]
    current["source"] = current.get("source") or "local"
    return save_graph(view, current)


def detect_view(message: str, requested: str | None = None) -> str:
    text = (message or "").lower()
    if "prototype" in text or "harness" in text:
        return "prototype"
    if "digital twin" in text or "digital-twin" in text:
        return "digital-twin"
    if "conceptual" in text:
        return "conceptual"
    if requested in VIEW_IDS:
        return requested
    return DEFAULT_VIEW


def _clauses(message: str) -> list[str]:
    text = VIEW_PREFIX_RE.sub("", (message or "").strip())
    parts = [part.strip(" .") for part in CLAUSE_RE.split(text) if part and part.strip(" .")]
    return parts or [text or "Untitled"]


def _node_type(view: str, index: int, clause: str, had_nodes: bool) -> str:
    lower = clause.lower()
    if view == "conceptual":
        if "branch" in lower or " or " in lower:
            return "branch"
        if index == 0 and not had_nodes:
            return "idea"
        return "path"
    if view == "prototype":
        if "fixture" in lower:
            return "fixture"
        if "check" in lower or "assert" in lower:
            return "check"
        return "harness"
    if index == 0 and not had_nodes:
        return "product"
    if "screen" in lower or "surface" in lower or "page" in lower:
        return "surface"
    return "module"


def _edge_label(view: str) -> str:
    if view == "conceptual":
        return "path"
    if view == "prototype":
        return "covers"
    return "contains"


def graph_from_chat(view: str, message: str, existing: dict[str, Any] | None = None) -> dict[str, Any]:
    view = validate_view(view)
    current = existing or empty_graph(view)
    nodes = [dict(node) for node in current.get("nodes") or []]
    edges = [dict(edge) for edge in current.get("edges") or []]
    existing_ids = {node["id"] for node in nodes}
    had_nodes = bool(nodes)
    created: list[dict[str, Any]] = []
    start = len(nodes)
    conceptual_path = None
    if view == "prototype":
        conceptual = load_graph("conceptual")
        if conceptual["nodes"]:
            conceptual_path = conceptual["nodes"][-1]["id"]
    for index, clause in enumerate(_clauses(message)):
        base = _slug(clause)
        node_id = "%s-%s" % (view, base)
        suffix = 2
        while node_id in existing_ids:
            node_id = "%s-%s-%s" % (view, base, suffix)
            suffix += 1
        existing_ids.add(node_id)
        node: dict[str, Any] = {
            "id": node_id,
            "type": _node_type(view, index, clause, had_nodes),
            "label": clause[:80],
            "detail": clause,
            "x": 48.0 + (index * 220.0),
            "y": 48.0 + ((start % 4) * 96.0),
        }
        if view == "prototype":
            node["changesProductCode"] = False
            if conceptual_path:
                node["conceptualPath"] = conceptual_path
        nodes.append(node)
        created.append(node)
    chain = ([nodes[start - 1]] if start else []) + created
    labels = {edge["id"] for edge in edges}
    for left, right in zip(chain, chain[1:]):
        edge_id = "%s-%s" % (left["id"], right["id"])
        if edge_id in labels:
            continue
        edges.append({
            "id": edge_id,
            "source": left["id"],
            "target": right["id"],
            "label": _edge_label(view),
        })
        labels.add(edge_id)
    return {"view": view, "nodes": nodes, "edges": edges, "source": "aid"}


def _graph_from_reply(view: str, reply: str | None) -> dict[str, Any] | None:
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
        match = re.search(r"\{.*\"nodes\".*\"edges\".*\}", text, re.S)
        if match:
            try:
                payload = json.loads(match.group(0))
            except json.JSONDecodeError:
                payload = None
    if not isinstance(payload, dict) or "nodes" not in payload:
        return None
    payload = dict(payload)
    payload["view"] = view
    payload["source"] = "aid"
    try:
        return validate_graph(view, payload)
    except ValueError:
        return None


GRAPH_WRITE_RE = re.compile(r"\b(conceptual|prototype|digital[\s-]?twin|harness)\b", re.I)


def should_write_development_graph(message: str) -> bool:
    return bool(GRAPH_WRITE_RE.search(message or ""))


def current_workspace_payload(view: str) -> dict[str, Any]:
    graphs = {item: load_graph(item) for item in VIEW_IDS}
    return {"view": view, "graph": graphs[view], "graphs": graphs, "wrote": False}


def apply_chat_graph(
    message: str,
    requested_view: str | None = None,
    reply: str | None = None,
    mode: str = "chat",
) -> dict[str, Any]:
    view = detect_view(message, requested_view)
    if mode == "plan" or not should_write_development_graph(message):
        parsed = None if mode == "plan" else _graph_from_reply(view, reply)
        if not parsed or not parsed["nodes"]:
            return current_workspace_payload(view)
    existing = load_graph(view)
    parsed = _graph_from_reply(view, reply)
    if parsed and parsed["nodes"]:
        known = {node["id"] for node in existing["nodes"]}
        merged_nodes = [dict(node) for node in existing["nodes"]]
        for node in parsed["nodes"]:
            if node["id"] in known:
                merged_nodes = [node if item["id"] == node["id"] else item for item in merged_nodes]
            else:
                merged_nodes.append(node)
                known.add(node["id"])
        merged_edges = [dict(edge) for edge in existing["edges"]]
        edge_ids = {edge["id"] for edge in merged_edges}
        for edge in parsed["edges"]:
            if edge["id"] not in edge_ids:
                merged_edges.append(edge)
                edge_ids.add(edge["id"])
        graph = {"view": view, "nodes": merged_nodes, "edges": merged_edges, "source": "aid"}
    else:
        graph = graph_from_chat(view, message, existing)
    saved = save_graph(view, graph)
    return {"view": view, "graph": saved, "graphs": {item: load_graph(item) for item in VIEW_IDS}, "wrote": True}
