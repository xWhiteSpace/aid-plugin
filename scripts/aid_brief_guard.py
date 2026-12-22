#!/usr/bin/env python3
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aid_org  # noqa: E402

AID_TYPES = set(aid_org.PLUGIN_AGENTS)


def respond(permission, message=None):
    out = {"permission": permission}
    if message:
        out["user_message"] = message
        out["agent_message"] = message
    sys.stdout.write(json.dumps(out))


def workspace_root(payload):
    roots = payload.get("workspace_roots") or []
    if roots:
        return roots[0]
    return payload.get("cwd") or os.getcwd()


def is_aid_agent(payload):
    kind = (payload.get("subagent_type") or "").strip()
    if kind in AID_TYPES:
        return True
    task = payload.get("task") or ""
    if "AID-BRIEF " in task:
        return True
    for agent in AID_TYPES:
        token = "agent: %s" % agent
        if token in task:
            return True
    return False


def decide(payload):
    event = payload.get("hook_event_name") or "subagentStart"
    if event != "subagentStart":
        return "allow", None
    if not is_aid_agent(payload):
        return "allow", None
    root = workspace_root(payload)
    if aid_org.contracts_mode(root) == "off":
        return "allow", None
    task = payload.get("task") or ""
    if not aid_org.brief_hash_ok(task):
        return "deny", "AID agent needs a valid brief from scripts/aid_org.py brief"
    return "allow", None


def main():
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError:
        respond("deny", "AID agent needs a valid brief from scripts/aid_org.py brief")
        return 0
    permission, message = decide(payload)
    respond(permission, message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
