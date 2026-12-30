from __future__ import annotations

import json
import re
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from aid_ui.paths import profiles_dir, project_agents_dir

LEADER_IDS = (
    "aid",
    "req-guardian",
    "functional-specs",
    "system-designer",
    "unit-designer",
    "adept",
    "test-master",
    "last-boss",
    "researcher",
    "ssot-gate",
    "tools-manager",
    "issue-manager",
)

INSTRUCTION_KEYS = ("org", "orgCustom", "project", "team")
LIFETIME_KEYS = ("createdAt", "updatedAt", "active")
PROFILE_KEYS = (
    "id",
    "name",
    "picture",
    "roleProfile",
    "coreObjective",
    "instructions",
    "lifetime",
    "createdBy",
    "responsibilities",
    "deliverables",
    "rank",
    "reportsTo",
    "stages",
    "promptFile",
)
CUSTOM_KEYS = tuple(key for key in PROFILE_KEYS if key != "id")
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _safe_id(agent_id: str) -> str:
    cleaned = (agent_id or "").strip().lower()
    if not ID_RE.match(cleaned):
        raise ValueError("id is required")
    return cleaned


def _as_str(value: Any, field: str) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError("%s must be a string" % field)
    return value


def _as_str_list(value: Any, field: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise ValueError("%s must be a list of strings" % field)
    return [item for item in value]


def _as_rank(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("rank must be an integer")
    if value < 1:
        raise ValueError("rank must be at least 1")
    return value


def validate_profile(data: dict[str, Any], source_id: str = "") -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError("profile must be an object")
    agent_id = _safe_id(str(data.get("id") or source_id))
    instructions = data.get("instructions") or {}
    if not isinstance(instructions, dict):
        raise ValueError("instructions must be an object")
    lifetime = data.get("lifetime") or {}
    if not isinstance(lifetime, dict):
        raise ValueError("lifetime must be an object")
    reports_to = data.get("reportsTo")
    if reports_to in ("", None):
        reports_to = None
    elif not isinstance(reports_to, str):
        raise ValueError("reportsTo must be a string or null")
    else:
        reports_to = _safe_id(reports_to)
        if reports_to == agent_id:
            raise ValueError("profile cannot report to itself")
    prompt = data.get("promptFile")
    if prompt in ("", None):
        prompt = None
    elif not isinstance(prompt, str):
        raise ValueError("promptFile must be a string or null")
    active = lifetime.get("active", True)
    if not isinstance(active, bool):
        raise ValueError("lifetime.active must be a boolean")
    rec = {
        "id": agent_id,
        "name": _as_str(data.get("name") or agent_id, "name").strip() or agent_id,
        "picture": _as_str(data.get("picture"), "picture"),
        "roleProfile": _as_str(data.get("roleProfile"), "roleProfile"),
        "coreObjective": _as_str(data.get("coreObjective"), "coreObjective"),
        "instructions": {key: _as_str(instructions.get(key), "instructions.%s" % key) for key in INSTRUCTION_KEYS},
        "lifetime": {
            "createdAt": _as_str(lifetime.get("createdAt"), "lifetime.createdAt"),
            "updatedAt": _as_str(lifetime.get("updatedAt"), "lifetime.updatedAt"),
            "active": active,
        },
        "createdBy": _as_str(data.get("createdBy"), "createdBy"),
        "responsibilities": _as_str_list(data.get("responsibilities"), "responsibilities"),
        "deliverables": _as_str_list(data.get("deliverables"), "deliverables"),
        "rank": _as_rank(data.get("rank")),
        "reportsTo": reports_to,
        "stages": _as_str_list(data.get("stages"), "stages"),
        "promptFile": prompt,
    }
    return rec


def _read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def load_plugin_profile(agent_id: str, directory: Path | None = None) -> dict[str, Any] | None:
    root = directory or profiles_dir()
    path = root / ("%s.json" % _safe_id(agent_id))
    if not path.is_file():
        return None
    rec = validate_profile(_read_json(path), path.stem)
    rec["source"] = "plugin"
    rec["file"] = str(path)
    rec["customized"] = False
    return rec


def load_plugin_profiles(directory: Path | None = None) -> list[dict[str, Any]]:
    root = directory or profiles_dir()
    rows: list[dict[str, Any]] = []
    if not root.is_dir():
        return rows
    for path in sorted(root.glob("*.json")):
        rec = validate_profile(_read_json(path), path.stem)
        rec["source"] = "plugin"
        rec["file"] = str(path)
        rec["customized"] = False
        rows.append(rec)
    return rows


def load_project_overlay(agent_id: str, directory: Path | None = None) -> dict[str, Any] | None:
    root = directory or project_agents_dir()
    path = root / ("%s.json" % _safe_id(agent_id))
    if not path.is_file():
        return None
    data = _read_json(path)
    if not isinstance(data, dict):
        raise ValueError("project profile must be an object")
    return data


def merge_profile(base: dict[str, Any], overlay: dict[str, Any] | None) -> dict[str, Any]:
    merged = deepcopy(base)
    if not overlay:
        return merged
    for key in CUSTOM_KEYS:
        if key not in overlay or overlay[key] is None:
            continue
        if key == "instructions":
            patch = overlay[key]
            if not isinstance(patch, dict):
                raise ValueError("instructions must be an object")
            current = dict(merged.get("instructions") or {})
            for inst_key in INSTRUCTION_KEYS:
                if inst_key in patch and patch[inst_key] is not None:
                    current[inst_key] = patch[inst_key]
            merged["instructions"] = current
            continue
        if key == "lifetime":
            patch = overlay[key]
            if not isinstance(patch, dict):
                raise ValueError("lifetime must be an object")
            current = dict(merged.get("lifetime") or {})
            for life_key in LIFETIME_KEYS:
                if life_key in patch and patch[life_key] is not None:
                    current[life_key] = patch[life_key]
            merged["lifetime"] = current
            continue
        merged[key] = overlay[key]
    clean = validate_profile(merged, merged.get("id") or "")
    clean["source"] = "project" if overlay else base.get("source") or "plugin"
    clean["file"] = base.get("file")
    clean["customized"] = True
    if overlay.get("file"):
        clean["customFile"] = overlay.get("file")
    return clean


def _sort_key(row: dict[str, Any]) -> tuple[int, str]:
    return (int(row.get("rank") or 99), str(row.get("id") or ""))


def list_profiles(
    plugin_dir: Path | None = None,
    project_dir: Path | None = None,
) -> list[dict[str, Any]]:
    project_root = project_dir or project_agents_dir()
    rows = []
    for base in load_plugin_profiles(plugin_dir):
        overlay = load_project_overlay(base["id"], project_root)
        if overlay is not None:
            overlay = dict(overlay)
            overlay["file"] = str(project_root / ("%s.json" % base["id"]))
            rec = merge_profile(base, overlay)
        else:
            rec = dict(base)
        rows.append(rec)
    return sorted(rows, key=_sort_key)


def get_profile(
    agent_id: str,
    plugin_dir: Path | None = None,
    project_dir: Path | None = None,
) -> dict[str, Any] | None:
    wanted = _safe_id(agent_id)
    for row in list_profiles(plugin_dir, project_dir):
        if row["id"] == wanted:
            return row
    return None


def rank_order(
    plugin_dir: Path | None = None,
    project_dir: Path | None = None,
) -> list[str]:
    return [row["id"] for row in list_profiles(plugin_dir, project_dir)]


def save_project_profile(agent_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    current = get_profile(agent_id)
    if current is None:
        raise KeyError(agent_id)
    overlay = load_project_overlay(agent_id) or {}
    patch: dict[str, Any] = {}
    for key in CUSTOM_KEYS:
        if key not in payload:
            continue
        if payload[key] is None and key != "reportsTo":
            continue
        patch[key] = payload[key]
    if "instructions" in patch and not isinstance(patch["instructions"], dict):
        raise ValueError("instructions must be an object")
    if "lifetime" in patch and not isinstance(patch["lifetime"], dict):
        raise ValueError("lifetime must be an object")
    merged_overlay = dict(overlay)
    for key, value in patch.items():
        if key in ("instructions", "lifetime") and isinstance(merged_overlay.get(key), dict) and isinstance(value, dict):
            nested = dict(merged_overlay[key])
            nested.update(value)
            merged_overlay[key] = nested
        else:
            merged_overlay[key] = value
    lifetime = dict(merged_overlay.get("lifetime") or current.get("lifetime") or {})
    lifetime["updatedAt"] = _now()
    if "createdAt" not in lifetime or not lifetime.get("createdAt"):
        lifetime["createdAt"] = (current.get("lifetime") or {}).get("createdAt") or lifetime["updatedAt"]
    if "active" not in lifetime:
        lifetime["active"] = (current.get("lifetime") or {}).get("active", True)
    merged_overlay["lifetime"] = lifetime
    base = load_plugin_profile(current["id"])
    if base is None:
        raise KeyError(agent_id)
    preview = merge_profile(base, merged_overlay)
    root = project_agents_dir()
    root.mkdir(parents=True, exist_ok=True)
    path = root / ("%s.json" % current["id"])
    stored = {key: preview[key] for key in CUSTOM_KEYS}
    path.write_text(json.dumps(stored, indent=2) + "\n", encoding="utf-8")
    saved = get_profile(agent_id)
    if saved is None:
        raise KeyError(agent_id)
    from aid_ui.org import sync_profile_to_saved_org
    sync_profile_to_saved_org(saved)
    return saved
