from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from aid_ui import VMODEL_KINDS
from aid_ui.paths import agents_dir, engineers_dir, project_agents_dir
from aid_ui.profile import enrich_engineer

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
            "instructionsOrg": "",
            "instructionsOrgCustom": "",
            "instructionsProj": "",
            "instructionsTeam": "",
            "instructionsExpertise": body,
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
        "instructionsOrg": "",
        "instructionsOrgCustom": "",
        "instructionsProj": "",
        "instructionsTeam": "",
        "instructionsExpertise": body,
        "readonly": readonly,
        "source": "plugin",
        "kinds": kinds,
    }


INSTRUCTION_FIELDS = (
    ("instructionsOrg", "Organization"),
    ("instructionsOrgCustom", "Organization custom"),
    ("instructionsProj", "Project"),
    ("instructionsTeam", "Team"),
    ("instructionsExpertise", "Expertise"),
)


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def joined_instructions(rec: dict[str, Any]) -> str:
    parts = []
    for key, label in INSTRUCTION_FIELDS:
        value = str(rec.get(key) or "").strip()
        if value:
            parts.append("%s\n%s" % (label, value))
    if parts:
        return "\n\n".join(parts)
    return str(rec.get("instructions") or "").strip()


def instruction_fields(payload: dict[str, Any], current: dict[str, Any] | None = None) -> dict[str, str]:
    current = current or {}
    fields = {}
    for key, _label in INSTRUCTION_FIELDS:
        if key in payload and payload[key] is not None:
            fields[key] = str(payload[key]).strip()
        else:
            fields[key] = str(current.get(key) or "").strip()
    if not fields["instructionsExpertise"]:
        legacy = payload.get("instructions") if payload.get("instructions") is not None else current.get("instructions")
        if legacy:
            fields["instructionsExpertise"] = str(legacy).strip()
    return fields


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
        if not any(data.get(key) for key, _label in INSTRUCTION_FIELDS):
            data["instructionsExpertise"] = data.get("instructions") or ""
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
    for key in (
        "name",
        "description",
        "instructions",
        "instructionsOrg",
        "instructionsOrgCustom",
        "instructionsProj",
        "instructionsTeam",
        "instructionsExpertise",
        "kinds",
        "model",
        "picture",
        "skills",
        "createdBy",
    ):
        if key in overlay and overlay[key] is not None:
            merged[key] = overlay[key]
    if overlay.get("coreObjective") is not None and overlay.get("description") is None:
        merged["description"] = overlay["coreObjective"]
    instructions = overlay.get("instructions")
    if isinstance(instructions, dict):
        mapped = (
            ("org", "instructionsOrg"),
            ("orgCustom", "instructionsOrgCustom"),
            ("project", "instructionsProj"),
            ("team", "instructionsTeam"),
        )
        for src, dest in mapped:
            if instructions.get(src) is not None and overlay.get(dest) is None:
                merged[dest] = instructions[src]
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
            merged = dict(by_id[agent_id])
            for key in ("name", "description", "instructions", "instructionsOrg", "instructionsOrgCustom", "instructionsProj", "instructionsTeam", "instructionsExpertise", "kinds", "model", "picture", "skills", "createdBy"):
                if key in overlay and overlay[key] is not None:
                    merged[key] = overlay[key]
            if merged.get("kinds"):
                merged["kinds"] = [k for k in merged["kinds"] if k in VMODEL_KINDS]
            by_id[agent_id] = merged
    for hired in load_hired_engineers(hired_root):
        by_id[hired["id"]] = hired
    for agent_id, overlay in load_project_profiles().items():
        if agent_id in by_id:
            by_id[agent_id] = _merge_profile_fields(by_id[agent_id], overlay)
    return sorted((enrich_engineer(row) for row in by_id.values()), key=lambda r: r["id"])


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
    fields = instruction_fields(payload)
    rec = {
        "id": agent_id,
        "name": (payload.get("name") or _title_from_id(agent_id)).strip(),
        "description": (payload.get("description") or "").strip(),
        "instructions": joined_instructions(fields),
        **fields,
        "kinds": kinds,
        "source": "hired",
        "readonly": False,
        "cloneOf": payload.get("cloneOf") or None,
        "model": str(payload.get("model") or "inherit-parent").strip() or "inherit-parent",
        "picture": str(payload.get("picture") or "").strip(),
        "createdBy": str(payload.get("createdBy") or "person").strip() or "person",
        "createdAt": _now(),
        "updatedAt": _now(),
    }
    if isinstance(payload.get("skills"), list):
        rec["skills"] = [str(item).strip() for item in payload["skills"] if str(item).strip()]
    root = engineers_dir()
    root.mkdir(parents=True, exist_ok=True)
    path = root / ("%s.json" % agent_id)
    rec["file"] = str(path)
    path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
    return enrich_engineer(rec)


def edit_engineer(agent_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    current = get_engineer(agent_id)
    if current is None:
        raise KeyError(agent_id)
    kinds = payload.get("kinds")
    if kinds is not None:
        kinds = [k for k in kinds if k in VMODEL_KINDS]
    fields = instruction_fields(payload, current)
    patch = {
        "name": payload.get("name", current.get("name")),
        "description": payload.get("description", current.get("description")),
        "instructions": joined_instructions(fields),
        **fields,
        "kinds": kinds if kinds is not None else current.get("kinds") or [],
        "updatedAt": _now(),
    }
    if payload.get("model") is not None:
        patch["model"] = str(payload.get("model") or "").strip() or current.get("model") or "inherit-parent"
    if payload.get("picture") is not None:
        patch["picture"] = str(payload.get("picture") or "").strip()
    if isinstance(payload.get("skills"), list):
        patch["skills"] = [str(item).strip() for item in payload["skills"] if str(item).strip()]
    root = engineers_dir()
    root.mkdir(parents=True, exist_ok=True)
    project_root = project_agents_dir()
    project_root.mkdir(parents=True, exist_ok=True)
    project_path = project_root / ("%s.json" % agent_id)
    if current.get("source") == "hired":
        merged = dict(current)
        merged.update(patch)
        merged["id"] = agent_id
        merged["source"] = "hired"
        merged["readonly"] = False
        path = Path(current.get("file") or (root / ("%s.json" % agent_id)))
        merged["file"] = str(path)
        path.write_text(json.dumps(merged, indent=2) + "\n", encoding="utf-8")
        project_path.write_text(json.dumps(merged, indent=2) + "\n", encoding="utf-8")
        return enrich_engineer(merged)
    saved = dict(current)
    saved.update(patch)
    saved["id"] = agent_id
    project_path.write_text(json.dumps(saved, indent=2) + "\n", encoding="utf-8")
    updated = dict(current)
    updated.update(patch)
    return enrich_engineer(updated)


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
