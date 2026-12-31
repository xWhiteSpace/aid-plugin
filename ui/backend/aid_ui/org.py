from __future__ import annotations

import json
import re
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.catalog import list_engineers
from aid_ui.paths import aid_home, org_cache_path
from aid_ui.profiles import LEADER_IDS, list_profiles

EDGE_RELATIONSHIPS = ("reports-to", "owns-stage", "produces", "collaborates")
TREE_RELATIONSHIPS = ("reports-to", "owns-stage", "produces")
NODE_TYPES = ("department", "role", "deliverable", "stage", "artifact")
SLUG_RE = re.compile(r"[^a-z0-9]+")


def _slug(value: str) -> str:
    cleaned = SLUG_RE.sub("-", (value or "").strip().lower()).strip("-")
    return cleaned or "item"


def _role_id(agent_id: str) -> str:
    return "org-aid" if agent_id == "aid" else "role-%s" % agent_id


def _stage_id(agent_id: str, stage: str) -> str:
    return "stage-%s-%s" % (agent_id, _slug(stage))


def _artifact_id(agent_id: str, name: str) -> str:
    return "artifact-%s-%s" % (agent_id, _slug(name))


def _edge(relationship: str, source: str, target: str) -> dict[str, str]:
    return {
        "id": "%s:%s:%s" % (relationship, source, target),
        "source": source,
        "target": target,
        "relationship": relationship,
    }


def default_org(engineers: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Build one leader tree from the profile records, plus hired members."""
    profiles = list_profiles()
    roster = engineers if engineers is not None else list_engineers()
    nodes: list[dict[str, Any]] = []
    edges: list[dict[str, str]] = []
    leader_ids = {row["id"] for row in profiles}

    for profile in profiles:
        agent_id = profile["id"]
        node_id = _role_id(agent_id)
        reports_to = profile.get("reportsTo")
        parent_id = _role_id(reports_to) if reports_to else None
        nodes.append({
            "id": node_id,
            "type": "role",
            "label": profile.get("name") or agent_id,
            "engineerId": agent_id,
            "parentId": parent_id,
            "rank": int(profile.get("rank") or 99),
            "kinds": [],
        })
        if reports_to:
            edges.append(_edge("reports-to", node_id, parent_id or _role_id(reports_to)))
        for stage in profile.get("stages") or []:
            stage_node = _stage_id(agent_id, stage)
            nodes.append({
                "id": stage_node,
                "type": "stage",
                "label": stage,
                "parentId": node_id,
                "engineerId": agent_id,
            })
            edges.append(_edge("owns-stage", node_id, stage_node))
        for deliverable in profile.get("deliverables") or []:
            artifact_node = _artifact_id(agent_id, deliverable)
            nodes.append({
                "id": artifact_node,
                "type": "artifact",
                "label": deliverable,
                "parentId": node_id,
                "engineerId": agent_id,
            })
            edges.append(_edge("produces", node_id, artifact_node))

    hired = [row for row in roster if row.get("id") not in leader_ids and row.get("id") != "aid"]
    for row in hired:
        agent_id = row["id"]
        node_id = _role_id(agent_id)
        manager = row.get("cloneOf") if row.get("cloneOf") in leader_ids else "aid"
        parent_id = _role_id(manager)
        nodes.append({
            "id": node_id,
            "type": "role",
            "label": row.get("name") or agent_id,
            "engineerId": agent_id,
            "parentId": parent_id,
            "rank": 4,
            "kinds": [k for k in (row.get("kinds") or []) if k in VMODEL_KINDS],
        })
        edges.append(_edge("reports-to", node_id, parent_id))

    return {"nodes": nodes, "edges": edges, "source": "profiles"}


def _clean_edge(raw: Any, node_ids: set[str]) -> dict[str, str]:
    if not isinstance(raw, dict):
        raise ValueError("each edge must be an object")
    relationship = raw.get("relationship")
    if relationship not in EDGE_RELATIONSHIPS:
        raise ValueError("edge relationship must be one of %s" % ",".join(EDGE_RELATIONSHIPS))
    source = str(raw.get("source") or "")
    target = str(raw.get("target") or "")
    if not source or not target:
        raise ValueError("each edge needs a source and a target")
    if source not in node_ids or target not in node_ids:
        raise ValueError("edge endpoints must be existing nodes")
    if source == target:
        raise ValueError("edge cannot point at itself")
    edge_id = str(raw.get("id") or "%s:%s:%s" % (relationship, source, target))
    return {
        "id": edge_id,
        "source": source,
        "target": target,
        "relationship": relationship,
    }


def _edges_from_parents(nodes: list[dict[str, Any]]) -> list[dict[str, str]]:
    edges = []
    for node in nodes:
        parent = node.get("parentId")
        if not parent:
            continue
        if node["type"] == "stage":
            edges.append(_edge("owns-stage", parent, node["id"]))
        elif node["type"] in ("artifact", "deliverable"):
            edges.append(_edge("produces", parent, node["id"]))
        else:
            edges.append(_edge("reports-to", node["id"], parent))
    return edges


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
        if ntype not in NODE_TYPES:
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
            rank = raw.get("rank")
            if isinstance(rank, int) and not isinstance(rank, bool) and rank >= 1:
                node["rank"] = rank
        if ntype in ("stage", "artifact"):
            if raw.get("engineerId"):
                node["engineerId"] = raw.get("engineerId")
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
    raw_edges = data.get("edges")
    if raw_edges is None:
        edges = _edges_from_parents(clean)
    else:
        if not isinstance(raw_edges, list):
            raise ValueError("org.edges must be a list")
        edges = []
        seen = set()
        for raw in raw_edges:
            edge = _clean_edge(raw, idset)
            if edge["id"] in seen:
                raise ValueError("duplicate edge id")
            seen.add(edge["id"])
            edges.append(edge)
    out: dict[str, Any] = {"nodes": clean, "edges": edges, "source": data.get("source") or "local"}
    saved_at = data.get("savedAt")
    if isinstance(saved_at, str) and saved_at.strip():
        out["savedAt"] = saved_at.strip()
    return out


def load_org_cache() -> dict[str, Any] | None:
    path = org_cache_path()
    if not path.is_file():
        return None
    return validate_org(json.loads(path.read_text(encoding="utf-8")))


def _collaborates_edges(raw_edges: Any, node_ids: set[str]) -> list[dict[str, str]]:
    extras = []
    seen = set()
    if not isinstance(raw_edges, list):
        return extras
    for raw in raw_edges:
        if not isinstance(raw, dict) or raw.get("relationship") != "collaborates":
            continue
        try:
            edge = _clean_edge(raw, node_ids)
        except ValueError:
            continue
        if edge["id"] in seen:
            continue
        seen.add(edge["id"])
        extras.append(edge)
    return extras


def _cached_org_payload() -> dict[str, Any] | None:
    path = org_cache_path()
    if not path.is_file():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return payload if isinstance(payload, dict) else None


def _edges_are_collaborates_only(raw_edges: Any) -> bool:
    if not isinstance(raw_edges, list) or not raw_edges:
        return False
    return all(isinstance(edge, dict) and edge.get("relationship") == "collaborates" for edge in raw_edges)


def save_org_cache(data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    from datetime import datetime, timezone

    incoming = dict(data)
    raw_edges = incoming.get("edges")
    extras_source = None
    if raw_edges is None:
        cached = _cached_org_payload()
        extras_source = None if cached is None else cached.get("edges")
        incoming["edges"] = None
    elif _edges_are_collaborates_only(raw_edges):
        extras_source = raw_edges
        incoming["edges"] = None
    clean = validate_org(incoming)
    if extras_source is not None:
        node_ids = {node["id"] for node in clean["nodes"]}
        seen = {edge["id"] for edge in clean["edges"]}
        for edge in _collaborates_edges(extras_source, node_ids):
            if edge["id"] in seen:
                continue
            clean["edges"].append(edge)
            seen.add(edge["id"])
    if stamp:
        clean["savedAt"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        clean["source"] = data.get("source") or clean.get("source") or "local"
    path = org_cache_path()
    aid_home().mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean, indent=2) + "\n", encoding="utf-8")
    return clean


def leader_rank_order(org: dict[str, Any] | None = None) -> list[str]:
    data = org or default_org()
    roles = [
        node for node in data.get("nodes") or []
        if node.get("type") == "role" and node.get("engineerId") in LEADER_IDS
    ]
    roles.sort(key=lambda node: (int(node.get("rank") or 99), str(node.get("engineerId") or "")))
    return [str(node["engineerId"]) for node in roles]


def resolve_org(remote: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return the local saved hierarchy when it exists. A GitHub copy never replaces it."""
    cached = load_org_cache()
    if cached:
        return cached
    if remote:
        seeded = dict(remote)
        seeded["source"] = remote.get("source") or "github"
        return save_org_cache(seeded, stamp=False)
    return default_org()
