from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.paths import agents_dir, engineers_dir, project_agents_dir

FRONTMATTER = re.compile(r"\A---\n(.*?)\n---\n?(.*)\Z", re.S)
KIND_HINTS = {
    "req-guardian": ["USR", "REQ"],
    "functional-specs": ["FNC"],
    "system-designer": ["CMP"],
    "unit-designer": ["UNT"],
    "adept": ["UNT"],
    "test-master": ["TST"],
    "last-boss": ["TST", "REQ"],
    "ssot-gate": ["REQ"],
    "researcher": ["USR"],
    "tools-manager": ["CMP"],
    "issue-manager": ["USR"],
}


def _fm_value(block: str, key: str) -> str:
    match = re.search(r"^%s:\s*(.*)$" % re.escape(key), block, re.M)
    if not match:
        return ""
    raw = match.group(1).strip()
    if raw in ("true", "false"):
        return raw
    if (raw.startswith('"') and raw.endswith('"')) or (raw.startswith("'") and raw.endswith("'")):
        return raw[1:-1]
    return raw


def parse_agent_markdown(text: str, source_id: str = "") -> dict[str, Any]:
    match = FRONTMATTER.match(text.strip() + ("\n" if not text.endswith("\n") else ""))
    if not match:
        body = text.strip()
        return {
            "id": source_id,
            "name": source_id,
            "description": "",
            "instructions": body,
            "readonly": False,
            "source": "plugin",
            "kinds": list(KIND_HINTS.get(source_id, [])),
        }
    fm, body = match.group(1), match.group(2).strip()
    name = _fm_value(fm, "name") or source_id
    description = _fm_value(fm, "description")
    readonly = _fm_value(fm, "readonly") == "true"
    kinds = [k for k in KIND_HINTS.get(name, KIND_HINTS.get(source_id, [])) if k in VMODEL_KINDS]
    return {
        "id": name or source_id,
        "name": _title_from_id(name or source_id),
        "description": description,
        "instructions": body,
        "readonly": readonly,
        "source": "plugin",
        "kinds": kinds,
    }


def _title_from_id(agent_id: str) -> str:
    return " ".join(part.capitalize() for part in agent_id.replace("_", "-").split("-"))


def load_plugin_agents(directory: Path | None = None) -> list[dict[str, Any]]:
    root = directory or agents_dir()
    rows: list[dict[str, Any]] = []
    if not root.is_dir():
        return rows
    for path in sorted(root.glob("*.md")):
        rec = parse_agent_markdown(path.read_text(encoding="utf-8"), path.stem)
        rec["file"] = str(path)
        rec["source"] = "plugin"
        rows.append(rec)
    return rows


def load_hired_engineers(directory: Path | None = None) -> list[dict[str, Any]]:
    root = directory or engineers_dir()
    rows: list[dict[str, Any]] = []
    if not root.is_dir():
        return rows
    for path in sorted(root.glob("*.json")):
        if path.name.endswith(".overlay.json"):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        data["id"] = data.get("id") or path.stem
        data["source"] = "hired"
        data["readonly"] = False
        data["file"] = str(path)
        kinds = [k for k in (data.get("kinds") or []) if k in VMODEL_KINDS]
        data["kinds"] = kinds
        rows.append(data)
    return rows


def load_overlays(directory: Path | None = None) -> dict[str, dict[str, Any]]:
    root = directory or engineers_dir()
    out: dict[str, dict[str, Any]] = {}
    if not root.is_dir():
        return out
    for path in root.glob("*.overlay.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        out[path.name.replace(".overlay.json", "")] = data
    return out


def load_project_profiles(directory: Path | None = None) -> dict[str, dict[str, Any]]:
    root = directory or project_agents_dir()
    out: dict[str, dict[str, Any]] = {}
    if not root.is_dir():
        return out
    for path in sorted(root.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            continue
        agent_id = str(data.get("id") or path.stem)
        data["id"] = agent_id
        data["file"] = str(path)
        out[agent_id] = data
    return out


def _merge_profile_fields(row: dict[str, Any], overlay: dict[str, Any]) -> dict[str, Any]:
    merged = dict(row)
    for key in ("name", "description", "instructions", "kinds"):
        if key in overlay and overlay[key] is not None:
            merged[key] = overlay[key]
    if merged.get("kinds"):
        merged["kinds"] = [k for k in merged["kinds"] if k in VMODEL_KINDS]
    return merged


def list_engineers(
    plugin_dir: Path | None = None,
    hired_dir: Path | None = None,
) -> list[dict[str, Any]]:
    hired_root = hired_dir or engineers_dir()
    overlays = load_overlays(hired_root)
    rows = load_plugin_agents(plugin_dir)
    by_id = {row["id"]: row for row in rows}
    for agent_id, overlay in overlays.items():
        if agent_id in by_id:
            by_id[agent_id] = _merge_profile_fields(by_id[agent_id], overlay)
    for hired in load_hired_engineers(hired_root):
        by_id[hired["id"]] = hired
    for agent_id, overlay in load_project_profiles().items():
        if agent_id in by_id:
            by_id[agent_id] = _merge_profile_fields(by_id[agent_id], overlay)
    return sorted(by_id.values(), key=lambda r: r["id"])


def get_engineer(agent_id: str) -> dict[str, Any] | None:
    for row in list_engineers():
        if row["id"] == agent_id:
            return row
    return None


def _safe_id(agent_id: str) -> str:
    cleaned = re.sub(r"[^a-z0-9-]", "-", (agent_id or "").strip().lower())
    cleaned = re.sub(r"-+", "-", cleaned).strip("-")
    if not cleaned:
        raise ValueError("id is required")
    return cleaned


def hire_engineer(payload: dict[str, Any]) -> dict[str, Any]:
    agent_id = _safe_id(str(payload.get("id") or payload.get("name") or ""))
    existing = {row["id"] for row in list_engineers()}
    if agent_id in existing:
        raise ValueError("engineer already exists")
    kinds = [k for k in (payload.get("kinds") or []) if k in VMODEL_KINDS]
    rec = {
        "id": agent_id,
        "name": (payload.get("name") or _title_from_id(agent_id)).strip(),
        "description": (payload.get("description") or "").strip(),
        "instructions": (payload.get("instructions") or "").strip(),
        "kinds": kinds,
        "source": "hired",
        "readonly": False,
        "cloneOf": payload.get("cloneOf") or None,
    }
    root = engineers_dir()
    root.mkdir(parents=True, exist_ok=True)
    path = root / ("%s.json" % agent_id)
    rec["file"] = str(path)
    path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
    return rec


def edit_engineer(agent_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    current = get_engineer(agent_id)
    if current is None:
        raise KeyError(agent_id)
    kinds = payload.get("kinds")
    if kinds is not None:
        kinds = [k for k in kinds if k in VMODEL_KINDS]
    patch = {
        "name": payload.get("name", current.get("name")),
        "description": payload.get("description", current.get("description")),
        "instructions": payload.get("instructions", current.get("instructions")),
        "kinds": kinds if kinds is not None else current.get("kinds") or [],
    }
    root = project_agents_dir()
    root.mkdir(parents=True, exist_ok=True)
    path = root / ("%s.json" % agent_id)
    stored = {
        "id": agent_id,
        "name": patch["name"],
        "description": patch["description"],
        "instructions": patch["instructions"],
        "kinds": patch["kinds"],
    }
    path.write_text(json.dumps(stored, indent=2) + "\n", encoding="utf-8")
    updated = dict(current)
    updated.update(patch)
    updated["customFile"] = str(path)
    return updated


def delete_engineer(agent_id: str) -> None:
    current = get_engineer(agent_id)
    if current is None:
        raise KeyError(agent_id)
    if current.get("source") != "hired":
        raise PermissionError("plugin engineers cannot be deleted")
    path = Path(current["file"])
    if path.is_file():
        path.unlink()
    custom = project_agents_dir() / ("%s.json" % agent_id)
    if custom.is_file():
        custom.unlink()
