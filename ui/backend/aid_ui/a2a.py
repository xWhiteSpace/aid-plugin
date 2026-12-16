from __future__ import annotations

import uuid
from typing import Any

from aid_ui import PLUGIN_VERSION, VMODEL_KINDS


def agent_card(engineer: dict[str, Any], base_url: str) -> dict[str, Any]:
    agent_id = engineer["id"]
    kinds = [k for k in (engineer.get("kinds") or []) if k in VMODEL_KINDS]
    skills = []
    if kinds:
        skills.append({
            "id": "%s-vmodel" % agent_id,
            "name": "%s V-model" % engineer.get("name") or agent_id,
            "description": engineer.get("description") or "",
            "tags": kinds,
        })
    else:
        skills.append({
            "id": "%s-role" % agent_id,
            "name": engineer.get("name") or agent_id,
            "description": engineer.get("description") or "",
            "tags": ["aid"],
        })
    url = "%s/a2a/agents/%s" % (base_url.rstrip("/"), agent_id)
    return {
        "protocolVersion": "0.3.0",
        "name": engineer.get("name") or agent_id,
        "description": engineer.get("description") or "",
        "url": url,
        "version": PLUGIN_VERSION,
        "provider": {"organization": "A.I.D", "url": base_url.rstrip("/")},
        "capabilities": {
            "streaming": False,
            "pushNotifications": False,
            "stateTransitionHistory": False,
        },
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/plain", "application/json"],
        "skills": skills,
    }


def team_card(engineers: list[dict[str, Any]], base_url: str) -> dict[str, Any]:
    skills = [{
        "id": "aid-team",
        "name": "A.I.D team",
        "description": "V-model engineer agents from agents/*.md plus hired engineers.",
        "tags": list(VMODEL_KINDS),
    }]
    return {
        "protocolVersion": "0.3.0",
        "name": "A.I.D",
        "description": "Local Agent Intake & Design team. GitHub Issues and Projects are the source of truth.",
        "url": "%s/a2a/teams/aid-team" % base_url.rstrip("/"),
        "version": PLUGIN_VERSION,
        "provider": {"organization": "A.I.D", "url": base_url.rstrip("/")},
        "capabilities": {
            "streaming": False,
            "pushNotifications": False,
            "stateTransitionHistory": False,
        },
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/plain", "application/json"],
        "skills": skills,
        "additionalInterfaces": [
            {"url": "%s/a2a/agents/%s" % (base_url.rstrip("/"), row["id"]), "name": row.get("name") or row["id"]}
            for row in engineers
        ],
    }


def jsonrpc_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


def message_text(params: dict[str, Any]) -> str:
    message = params.get("message") or params
    parts = message.get("parts") or []
    chunks = []
    for part in parts:
        if not isinstance(part, dict):
            continue
        if part.get("kind") == "text" or part.get("type") == "text":
            chunks.append(part.get("text") or "")
        elif "text" in part:
            chunks.append(str(part.get("text") or ""))
    if chunks:
        return "\n".join(chunks).strip()
    return str(message.get("text") or params.get("text") or "").strip()


def completed_task(text: str, req_id: Any = None) -> dict[str, Any]:
    task_id = str(uuid.uuid4())
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "result": {
            "id": task_id,
            "contextId": task_id,
            "status": {"state": "completed"},
            "artifacts": [{
                "artifactId": "reply",
                "parts": [{"kind": "text", "text": text}],
            }],
        },
    }
