from __future__ import annotations

import json
import re
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.catalog import list_engineers
from aid_ui.paths import aid_home, org_cache_path
from aid_ui.profiles import LEADER_IDS, list_profiles

EDGE_RELATIONSHIPS = ("reports-to", "owns-stage", "produces")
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
    by_id = {}
    for node in clean:
        parent = node.get("parentId")
        if parent and parent not in idset:
            raise ValueError("missing parent %s" % parent)
        if parent == node["id"]:
            raise ValueError("node cannot parent itself")
        by_id[node["id"]] = node
    for node in clean:
        seen: set[str] = set()
        current = node["id"]
        while current:
            if current in seen:
                raise ValueError("org contains a reporting loop")
            seen.add(current)
            current = (by_id.get(current) or {}).get("parentId")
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


def save_org_cache(data: dict[str, Any], stamp: bool = True) -> dict[str, Any]:
    from datetime import datetime, timezone

    clean = validate_org(data)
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


def _nodes_by_id(nodes: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {str(node["id"]): node for node in nodes}


def _role_for_engineer(nodes: list[dict[str, Any]], agent_id: str) -> dict[str, Any] | None:
    wanted = _role_id(agent_id)
    for node in nodes:
        if node.get("engineerId") == agent_id and node.get("type") in ("role", "department"):
            return node
        if node.get("id") == wanted:
            return node
    return None


def _unique_id(nodes: list[dict[str, Any]], base: str) -> str:
    ids = {node["id"] for node in nodes}
    if base not in ids:
        return base
    index = 2
    while "%s-%s" % (base, index) in ids:
        index += 1
    return "%s-%s" % (base, index)


def _manager_id(row: dict[str, Any], leader_ids: set[str]) -> str:
    reports_to = row.get("reportsTo")
    if isinstance(reports_to, str) and reports_to.strip():
        return reports_to.strip()
    clone_of = row.get("cloneOf")
    if clone_of in leader_ids:
        return str(clone_of)
    return "aid"


def _ensure_role(
    nodes: list[dict[str, Any]],
    agent_id: str,
    label: str,
    parent_id: str | None,
    rank: int,
    kinds: list[str] | None = None,
) -> dict[str, Any]:
    existing = _role_for_engineer(nodes, agent_id)
    if existing:
        return existing
    node = {
        "id": _unique_id(nodes, _role_id(agent_id)),
        "type": "role",
        "label": label or agent_id,
        "engineerId": agent_id,
        "parentId": parent_id,
        "rank": rank,
        "kinds": list(kinds or []),
    }
    nodes.append(node)
    return node


def _owned_children(
    nodes: list[dict[str, Any]],
    parent_id: str,
    agent_id: str,
    ntype: str,
) -> list[dict[str, Any]]:
    return [
        node for node in nodes
        if node.get("type") == ntype
        and node.get("parentId") == parent_id
        and (not node.get("engineerId") or node.get("engineerId") == agent_id)
    ]


def _sync_owned_children(
    nodes: list[dict[str, Any]],
    parent: dict[str, Any],
    agent_id: str,
    ntype: str,
    labels: list[str],
    id_for,
) -> bool:
    existing = _owned_children(nodes, parent["id"], agent_id, ntype)
    by_label = {str(node.get("label") or ""): node for node in existing}
    keep: set[str] = set()
    changed = False
    for label in labels:
        current = by_label.get(label)
        if current:
            keep.add(current["id"])
            continue
        node_id = _unique_id(nodes, id_for(agent_id, label))
        nodes.append({
            "id": node_id,
            "type": ntype,
            "label": label,
            "parentId": parent["id"],
            "engineerId": agent_id,
        })
        keep.add(node_id)
        changed = True
    drop = {node["id"] for node in existing if node["id"] not in keep}
    if drop:
        nodes[:] = [node for node in nodes if node["id"] not in drop]
        changed = True
    return changed


def _drop_role_tree(nodes: list[dict[str, Any]], role_id: str) -> list[dict[str, Any]]:
    drop = {role_id}
    changed = True
    while changed:
        changed = False
        for node in nodes:
            if node["id"] in drop:
                continue
            if node.get("parentId") in drop and node.get("type") in ("stage", "artifact", "deliverable"):
                drop.add(node["id"])
                changed = True
    kept = []
    fallback = "org-aid" if any(node["id"] == "org-aid" for node in nodes) else None
    for node in nodes:
        if node["id"] in drop:
            continue
        if node.get("parentId") in drop:
            node = dict(node)
            node["parentId"] = fallback if fallback and fallback != node["id"] else None
        kept.append(node)
    return kept


def _org_changed(before: dict[str, Any], after: dict[str, Any]) -> bool:
    return (
        json.dumps(before.get("nodes"), sort_keys=True) != json.dumps(after.get("nodes"), sort_keys=True)
        or json.dumps(before.get("edges"), sort_keys=True) != json.dumps(after.get("edges"), sort_keys=True)
    )


def merge_roster_into_org(
    data: dict[str, Any],
    engineers: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Add missing roster roles and drop deleted hired roles. Placed nodes keep x/y and parentId."""
    clean = validate_org(data)
    nodes = [dict(node) for node in clean["nodes"]]
    profiles = list_profiles()
    roster = engineers if engineers is not None else list_engineers()
    leader_ids = {row["id"] for row in profiles}
    hired_ids = {
        row["id"] for row in roster
        if row.get("id") not in leader_ids and row.get("id") != "aid"
    }
    live_ids = leader_ids | hired_ids | {"aid"}

    stale_roles = [
        node["id"]
        for node in nodes
        if node.get("type") == "role" and node.get("engineerId") and node.get("engineerId") not in live_ids
    ]
    for role_id in stale_roles:
        nodes = _drop_role_tree(nodes, role_id)

    present = {
        node.get("engineerId")
        for node in nodes
        if node.get("type") == "role" and node.get("engineerId")
    }
    by_id = _nodes_by_id(nodes)

    def parent_for(manager: str | None) -> str | None:
        if not manager:
            return None
        role = _role_for_engineer(nodes, manager)
        if role:
            return role["id"]
        wanted = _role_id(manager)
        return wanted if wanted in by_id else ("org-aid" if "org-aid" in by_id or _role_for_engineer(nodes, "aid") else None)

    for profile in profiles:
        agent_id = profile["id"]
        if agent_id in present:
            continue
        reports_to = profile.get("reportsTo")
        parent_id = parent_for(reports_to) if reports_to else None
        role = _ensure_role(
            nodes,
            agent_id,
            profile.get("name") or agent_id,
            parent_id,
            int(profile.get("rank") or 99),
        )
        present.add(agent_id)
        by_id = _nodes_by_id(nodes)
        for stage in profile.get("stages") or []:
            nodes.append({
                "id": _unique_id(nodes, _stage_id(agent_id, stage)),
                "type": "stage",
                "label": stage,
                "parentId": role["id"],
                "engineerId": agent_id,
            })
        for deliverable in profile.get("deliverables") or []:
            nodes.append({
                "id": _unique_id(nodes, _artifact_id(agent_id, deliverable)),
                "type": "artifact",
                "label": deliverable,
                "parentId": role["id"],
                "engineerId": agent_id,
            })

    for row in roster:
        agent_id = row.get("id")
        if not agent_id or agent_id in leader_ids or agent_id == "aid" or agent_id in present:
            continue
        parent_id = parent_for(_manager_id(row, leader_ids))
        _ensure_role(
            nodes,
            agent_id,
            row.get("name") or agent_id,
            parent_id,
            4,
            [k for k in (row.get("kinds") or []) if k in VMODEL_KINDS],
        )
        present.add(agent_id)

    idset = {node["id"] for node in nodes}
    edges = [
        edge for edge in clean.get("edges") or []
        if edge.get("source") in idset and edge.get("target") in idset
    ]
    seen = {(edge["relationship"], edge["source"], edge["target"]) for edge in edges}
    for edge in _edges_from_parents(nodes):
        key = (edge["relationship"], edge["source"], edge["target"])
        if key not in seen:
            edges.append(edge)
            seen.add(key)

    merged = {
        "nodes": nodes,
        "edges": edges,
        "source": clean.get("source") or "local",
    }
    if clean.get("savedAt"):
        merged["savedAt"] = clean["savedAt"]
    return validate_org(merged)


def _merge_saved(data: dict[str, Any]) -> dict[str, Any]:
    merged = merge_roster_into_org(data)
    if _org_changed(data, merged):
        return save_org_cache(merged)
    return merged


def load_current_org(remote: dict[str, Any] | None = None) -> dict[str, Any]:
    """Saved tree wins. Missing roster members are merged in without moving placed nodes."""
    cached = load_org_cache()
    if cached:
        return _merge_saved(cached)
    if remote:
        seeded = resolve_org(remote)
        return _merge_saved(seeded)
    return default_org()


def saved_hierarchy() -> dict[str, Any]:
    data = load_current_org()
    payload = dict(data)
    payload["rankOrder"] = leader_rank_order(data)
    return payload


def add_engineer_to_saved_org(engineer: dict[str, Any]) -> dict[str, Any] | None:
    cached = load_org_cache()
    if not cached:
        return None
    merged = merge_roster_into_org(cached)
    role = _role_for_engineer(merged["nodes"], engineer["id"])
    if role is None:
        return save_org_cache(merged)
    leader_ids = {row["id"] for row in list_profiles()}
    manager = _manager_id(engineer, leader_ids)
    parent = _role_for_engineer(merged["nodes"], manager)
    parent_id = parent["id"] if parent else _role_id(manager)
    if role.get("parentId") != parent_id and parent_id != role["id"]:
        nodes = [dict(node) for node in merged["nodes"]]
        for node in nodes:
            if node["id"] == role["id"]:
                node["parentId"] = parent_id
        merged = validate_org({
            "nodes": nodes,
            "edges": _edges_from_parents(nodes),
            "source": merged.get("source") or "local",
        })
    return save_org_cache(merged)


def remove_engineer_from_saved_org(agent_id: str) -> dict[str, Any] | None:
    cached = load_org_cache()
    if not cached:
        return None
    role = _role_for_engineer(cached["nodes"], agent_id)
    if role is None:
        return _merge_saved(cached)
    nodes = _drop_role_tree([dict(node) for node in cached["nodes"]], role["id"])
    saved = save_org_cache({
        "nodes": nodes,
        "edges": _edges_from_parents(nodes),
        "source": cached.get("source") or "local",
    })
    return _merge_saved(saved)


def sync_profile_to_saved_org(profile: dict[str, Any]) -> dict[str, Any] | None:
    cached = load_org_cache()
    if not cached:
        return None
    merged = merge_roster_into_org(cached)
    nodes = [dict(node) for node in merged["nodes"]]
    agent_id = profile["id"]
    role = _role_for_engineer(nodes, agent_id)
    if role is None:
        return save_org_cache(merged)
    role["label"] = profile.get("name") or role.get("label") or agent_id
    rank = profile.get("rank")
    if isinstance(rank, int) and not isinstance(rank, bool) and rank >= 1:
        role["rank"] = rank
    reports_to = profile.get("reportsTo")
    if reports_to:
        parent = _role_for_engineer(nodes, reports_to)
        if parent is None:
            raise ValueError("reportsTo must name a role on the saved org")
        if parent["id"] == role["id"]:
            raise ValueError("profile cannot report to itself")
        role["parentId"] = parent["id"]
    else:
        role["parentId"] = None
    _sync_owned_children(nodes, role, agent_id, "stage", list(profile.get("stages") or []), _stage_id)
    _sync_owned_children(nodes, role, agent_id, "artifact", list(profile.get("deliverables") or []), _artifact_id)
    return save_org_cache({
        "nodes": nodes,
        "edges": _edges_from_parents(nodes),
        "source": merged.get("source") or "local",
    })
