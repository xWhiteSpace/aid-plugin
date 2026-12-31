from __future__ import annotations

import json
import re
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.catalog import list_engineers
from aid_ui.paths import ai_team_path, aid_home, hierarchy_path, org_cache_path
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


def _read_json(path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return payload if isinstance(payload, dict) else None


def _legacy_org_payload() -> dict[str, Any] | None:
    return _read_json(org_cache_path())


def _tree_edges(edges: Any) -> list[dict[str, Any]]:
    if not isinstance(edges, list):
        return []
    return [edge for edge in edges if isinstance(edge, dict) and edge.get("relationship") in TREE_RELATIONSHIPS]


def _role_nodes(nodes: Any) -> list[dict[str, Any]]:
    if not isinstance(nodes, list):
        return []
    kept = []
    for raw in nodes:
        if not isinstance(raw, dict) or raw.get("type") not in ("role", "department"):
            continue
        node = dict(raw)
        if node.get("type") == "role":
            node["parentId"] = None
        kept.append(node)
    return kept


def _stamp(clean: dict[str, Any], data: dict[str, Any], stamp: bool) -> dict[str, Any]:
    from datetime import datetime, timezone

    if stamp:
        clean["savedAt"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        clean["source"] = data.get("source") or clean.get("source") or "local"
    return clean


def _write_json(path, payload: dict[str, Any]) -> None:
    aid_home().mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def validate_hierarchy(data: dict[str, Any]) -> dict[str, Any]:
    incoming = dict(data)
    incoming["edges"] = _tree_edges(incoming.get("edges")) if incoming.get("edges") is not None else incoming.get("edges")
    clean = validate_org(incoming)
    clean["edges"] = [edge for edge in clean["edges"] if edge.get("relationship") in TREE_RELATIONSHIPS]
    return clean


def validate_ai_team(data: dict[str, Any]) -> dict[str, Any]:
    nodes = _role_nodes(data.get("nodes"))
    if not nodes:
        seeded = default_org()
        nodes = _role_nodes(seeded.get("nodes"))
    ids = {str(node["id"]) for node in nodes}
    edges = _collaborates_edges(data.get("edges"), ids)
    finished = data.get("lastFinished")
    clean_finished: dict[str, str] = {}
    if isinstance(finished, dict):
        for key, value in finished.items():
            text = str(value or "").strip()
            if text:
                clean_finished[str(key)] = text
    clean_nodes = validate_org({"nodes": nodes, "edges": []})["nodes"]
    out: dict[str, Any] = {
        "nodes": clean_nodes,
        "edges": edges,
        "source": data.get("source") or "local",
        "lastFinished": clean_finished,
    }
    saved_at = data.get("savedAt")
    if isinstance(saved_at, str) and saved_at.strip():
        out["savedAt"] = saved_at.strip()
    return out


def load_hierarchy() -> dict[str, Any] | None:
    payload = _read_json(hierarchy_path())
    if payload is None:
        return None
    return validate_hierarchy(payload)


def load_ai_team() -> dict[str, Any] | None:
    payload = _read_json(ai_team_path())
    if payload is None:
        return None
    return validate_ai_team(payload)


def save_hierarchy(data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    incoming = dict(data)
    clean = _stamp(validate_hierarchy(incoming), data, stamp)
    _write_json(hierarchy_path(), clean)
    return clean


def save_ai_team(data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    incoming = dict(data)
    cached = load_ai_team()
    if incoming.get("edges") is None and cached is not None:
        incoming["edges"] = cached.get("edges")
    if incoming.get("lastFinished") is None and cached is not None:
        incoming["lastFinished"] = cached.get("lastFinished")
    if incoming.get("nodes") is None and cached is not None:
        incoming["nodes"] = cached.get("nodes")
    clean = _stamp(validate_ai_team(incoming), data, stamp)
    _write_json(ai_team_path(), clean)
    return clean


def seed_split_charts() -> None:
    if hierarchy_path().is_file() and ai_team_path().is_file():
        return
    legacy = _legacy_org_payload()
    base = legacy if legacy is not None else default_org()
    if not hierarchy_path().is_file():
        save_hierarchy(base, stamp=False)
    if not ai_team_path().is_file():
        save_ai_team({
            "nodes": _role_nodes(base.get("nodes")),
            "edges": [edge for edge in (base.get("edges") or []) if isinstance(edge, dict) and edge.get("relationship") == "collaborates"],
            "source": base.get("source") or "local",
            "lastFinished": {},
        }, stamp=False)


def load_org_cache() -> dict[str, Any] | None:
    seed_split_charts()
    return load_hierarchy()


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


def save_org_cache(data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    seed_split_charts()
    return save_hierarchy(data, stamp=stamp)


def leader_rank_order(org: dict[str, Any] | None = None) -> list[str]:
    data = org or default_org()
    roles = [
        node for node in data.get("nodes") or []
        if node.get("type") == "role" and node.get("engineerId") in LEADER_IDS
    ]
    roles.sort(key=lambda node: (int(node.get("rank") or 99), str(node.get("engineerId") or "")))
    return [str(node["engineerId"]) for node in roles]


def resolve_org(remote: dict[str, Any] | None = None) -> dict[str, Any]:
    seed_split_charts()
    cached = load_hierarchy()
    if cached:
        return cached
    if remote:
        seeded = dict(remote)
        seeded["source"] = remote.get("source") or "github"
        return save_hierarchy(seeded, stamp=False)
    return default_org()


def resolve_ai_team() -> dict[str, Any]:
    seed_split_charts()
    cached = load_ai_team()
    if cached:
        return cached
    seeded = default_org()
    return save_ai_team({
        "nodes": _role_nodes(seeded.get("nodes")),
        "edges": [],
        "source": "profiles",
        "lastFinished": {},
    }, stamp=False)
