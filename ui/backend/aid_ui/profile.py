from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from aid_ui.paths import plugin_root, workspace_root

ROLE_SKILLS = {
    "req-guardian": ["Triage intake", "Own USR and REQ", "SYS.2 and SWE.1"],
    "functional-specs": ["Write FNC records", "Support SYS.2 and SYS.3"],
    "system-designer": ["Write CMP records", "SYS.3 and SWE.2"],
    "unit-designer": ["Write UNT designs", "SWE.3"],
    "adept": ["Write code from UNT", "Follow confirmed tools", "SWE.3"],
    "test-master": ["Write TST plans", "SWE.4 through SYS.5"],
    "last-boss": ["Challenge stage work", "Review Done"],
    "ssot-gate": ["Publish SSOT", "Check ids and edges"],
    "researcher": ["Reuse scan", "Research briefs"],
    "tools-manager": ["Propose TOL", "Confirm the stack"],
    "issue-manager": ["Board status", "Issue notes"],
}

DEFAULT_MODELS = {
    "adept": "grok-4.6-fast",
}

FRONTMATTER = re.compile(r"\A---\n.*?\n---\n?", re.S)
ROLE_LINE = re.compile(r"^([a-z0-9-]+):\s*(\S+)\s*$", re.M)
STACK_LINE = re.compile(r"^stack\s+\S+:\s*(.+)$", re.M)


def _read_text(path: Path) -> str:
    if not path.is_file():
        return ""
    try:
        return path.read_text(encoding="utf-8")
    except OSError:
        return ""


def _rule_body(text: str) -> str:
    cleaned = FRONTMATTER.sub("", text.strip(), count=1).strip()
    return cleaned


def _iso(stamp: float) -> str:
    return datetime.fromtimestamp(stamp, tz=timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _file_times(path_text: str | None) -> tuple[str, str]:
    if not path_text:
        return "", ""
    path = Path(path_text)
    if not path.is_file():
        return "", ""
    stat = path.stat()
    created = getattr(stat, "st_birthtime", None) or stat.st_ctime
    return _iso(created), _iso(stat.st_mtime)


def org_rules() -> str:
    return _rule_body(_read_text(plugin_root() / "rules" / "aid-vmodel-core.mdc"))


def org_custom_rules(root: Path | None = None) -> str:
    base = root or workspace_root()
    candidates = [
        base / ".cursor" / "rules" / "aid-org-custom.mdc",
        base / ".aid" / "org-custom.md",
        plugin_root() / "rules" / "aid-org-custom.mdc",
    ]
    rules_dir = base / ".cursor" / "rules"
    if rules_dir.is_dir():
        candidates.extend(sorted(rules_dir.glob("*org*custom*")))
    for path in candidates:
        body = _rule_body(_read_text(path))
        if body:
            return body
    return ""


def project_rules(root: Path | None = None) -> str:
    base = root or workspace_root()
    return _rule_body(_read_text(base / ".cursor" / "rules" / "aid-config.mdc"))


def team_rules(root: Path | None = None) -> str:
    base = root or workspace_root()
    return _rule_body(_read_text(base / ".aid" / "team.md"))


def config_models(root: Path | None = None) -> dict[str, str]:
    text = _read_text((root or workspace_root()) / ".cursor" / "rules" / "aid-config.mdc")
    found: dict[str, str] = {}
    for match in ROLE_LINE.finditer(text):
        found[match.group(1)] = match.group(2)
    return found


def _tol_rows(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, list):
        return [row for row in data if isinstance(row, dict)]
    if isinstance(data, dict):
        nodes = data.get("nodes")
        if isinstance(nodes, list):
            return [row for row in nodes if isinstance(row, dict)]
        return [row for row in data.values() if isinstance(row, dict)]
    return []


def confirmed_tools(root: Path | None = None) -> list[str]:
    base = root or workspace_root()
    path = base / ".vmodel" / "registries" / "tol.json"
    tools: list[str] = []
    if path.is_file():
        try:
            rows = _tol_rows(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError):
            rows = []
        for row in rows:
            if row.get("confirmed") is not True:
                continue
            slot = str(row.get("slot") or "").strip()
            tool = str(row.get("tool") or "").strip()
            version = str(row.get("tool_version") or "").strip()
            if not tool or tool == "none":
                continue
            label = " ".join(part for part in (slot, tool, version) if part and part != "unspecified")
            if label and label not in tools:
                tools.append(label)
    if tools:
        return tools
    config = _read_text(base / ".cursor" / "rules" / "aid-config.mdc")
    match = STACK_LINE.search(config)
    if not match:
        return []
    for part in match.group(1).split(";"):
        item = part.strip()
        if not item or item.endswith("=none"):
            continue
        tools.append(item.replace("=", " "))
    return tools


def role_skills(rec: dict[str, Any]) -> list[str]:
    stored = rec.get("skills")
    if isinstance(stored, list) and stored:
        return [str(item).strip() for item in stored if str(item).strip()]
    agent_id = str(rec.get("id") or "")
    if agent_id in ROLE_SKILLS:
        return list(ROLE_SKILLS[agent_id])
    skills: list[str] = []
    description = str(rec.get("description") or "").strip()
    if description:
        skills.append(description)
    for kind in rec.get("kinds") or []:
        skills.append(str(kind))
    return skills or ["Hired role"]


def agent_model(rec: dict[str, Any], models: dict[str, str] | None = None) -> str:
    stored = str(rec.get("model") or "").strip()
    if stored:
        return stored
    agent_id = str(rec.get("id") or "")
    configured = (models or config_models()).get(agent_id)
    if configured:
        return configured
    return DEFAULT_MODELS.get(agent_id, "inherit-parent")


def enrich_engineer(rec: dict[str, Any], root: Path | None = None) -> dict[str, Any]:
    base = root or workspace_root()
    out = dict(rec)
    source = "hired" if out.get("source") == "hired" else "plugin"
    out["source"] = source
    out["nodeClass"] = "AI Agent"
    out["idNumber"] = str(out.get("id") or "")
    if not str(out.get("instructionsOrg") or "").strip():
        out["instructionsOrg"] = org_rules()
    if not str(out.get("instructionsOrgCustom") or "").strip():
        out["instructionsOrgCustom"] = org_custom_rules(base)
    if not str(out.get("instructionsProj") or "").strip():
        out["instructionsProj"] = project_rules(base)
    if not str(out.get("instructionsTeam") or "").strip():
        out["instructionsTeam"] = team_rules(base)
    out["skills"] = role_skills(out)
    out["tools"] = confirmed_tools(base)
    out["model"] = agent_model(out)
    created_by = str(out.get("createdBy") or "").strip()
    if not created_by:
        created_by = "A.I.D plugin" if source == "plugin" else "person"
    out["createdBy"] = created_by
    file_created, file_updated = _file_times(str(out.get("file") or "") or None)
    out["createdAt"] = str(out.get("createdAt") or file_created)
    overlay = ""
    if source == "plugin" and out.get("id"):
        from aid_ui.paths import engineers_dir

        overlay_path = engineers_dir() / ("%s.overlay.json" % out["id"])
        if overlay_path.is_file():
            overlay = _iso(overlay_path.stat().st_mtime)
    out["updatedAt"] = str(out.get("updatedAt") or overlay or file_updated)
    picture = str(out.get("picture") or "").strip()
    out["picture"] = picture
    return out
