#!/usr/bin/env python3
"""Deny direct edits of published .vmodel records. Standard library only."""
import json
import os
import re
import sys

PROTECTED_RE = re.compile(
    r"(^|/)\.vmodel/(registries/[^/]+\.json|graph/[^/]+|baselines/)"
)
ALLOW_CMD_RE = re.compile(
    r"(^|[\s/])(vmodel_publish\.py|vmodel_lint\.py|vmodel_slice\.py|"
    r"vmodel_docs\.py|vmodel_vview\.py|vmodel_board\.py)(\s|$)"
)
WRITE_HINT_RE = re.compile(
    r"(^|[\s;|&])(>|>>|tee\b|cp\b|mv\b|rm\b|dd\b|install\b|truncate\b|"
    r"sed\b|perl\b|python3?\b|ruby\b|node\b)"
)
CHAIN_RE = re.compile(r"[;|&]|\$\(|`")


def respond(permission, message=None):
    out = {"permission": permission}
    if message:
        out["user_message"] = message
        out["agent_message"] = message
    sys.stdout.write(json.dumps(out))


def norm(path):
    if not path:
        return ""
    return os.path.normpath(path).replace("\\", "/")


def is_protected(path):
    p = norm(path)
    if not p:
        return False
    if PROTECTED_RE.search("/" + p.lstrip("/")):
        name = os.path.basename(p)
        if "/registries/" in p.replace("\\", "/") and not name.endswith(".json"):
            return False
        return True
    return False


def resolve_path(path, cwd, roots):
    if not path:
        return ""
    if os.path.isabs(path):
        return path
    if cwd:
        return os.path.join(cwd, path)
    if roots:
        return os.path.join(roots[0], path)
    return path


def command_writes_protected(command):
    if not command:
        return False
    text = command.replace("\\", "/")
    if ".vmodel/" not in text and ".vmodel" not in text:
        return False
    if "vmodel_publish.py" in text and not CHAIN_RE.search(text):
        return False
    if ALLOW_CMD_RE.search(text) and not CHAIN_RE.search(text) and ">" not in text:
        if "vmodel_publish.py" in text or "vmodel_lint.py" in text:
            return False
        if not WRITE_HINT_RE.search(text):
            return False
    hits = re.findall(r"[^\s'\"]*\.vmodel/[^\s'\"]*", text)
    for hit in hits:
        cleaned = hit.strip("\"'")
        if is_protected(cleaned):
            if ">" in text or ">>" in text or WRITE_HINT_RE.search(text):
                return True
            if re.search(r"\b(cp|mv|rm|tee|dd|install|truncate)\b", text):
                return True
    if is_protected(text) and (">" in text or WRITE_HINT_RE.search(text)):
        return True
    return False


def tool_path(payload):
    tin = payload.get("tool_input") or {}
    if isinstance(tin, str):
        try:
            tin = json.loads(tin)
        except json.JSONDecodeError:
            tin = {}
    return tin.get("file_path") or tin.get("path") or payload.get("file_path") or ""


def decide(payload):
    event = payload.get("hook_event_name") or ""
    roots = payload.get("workspace_roots") or []
    cwd = payload.get("cwd") or ""
    if event == "preToolUse":
        tool = payload.get("tool_name") or ""
        tin = payload.get("tool_input") or {}
        if isinstance(tin, str):
            try:
                tin = json.loads(tin)
            except json.JSONDecodeError:
                tin = {}
        if tool in ("Write", "Delete"):
            path = resolve_path(tool_path(payload), cwd, roots)
            if is_protected(path):
                return "deny", "published .vmodel records are written only by vmodel_publish.py"
        if tool == "Shell":
            cmd = tin.get("command") or ""
            scwd = tin.get("cwd") or cwd
            if command_writes_protected(cmd):
                return "deny", "published .vmodel records are written only by vmodel_publish.py"
            if ".vmodel/" in cmd.replace("\\", "/") and scwd:
                pass
        return "allow", None
    if event == "beforeShellExecution":
        cmd = payload.get("command") or ""
        if command_writes_protected(cmd):
            return "deny", "published .vmodel records are written only by vmodel_publish.py"
        return "allow", None
    return "allow", None


def main():
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError:
        respond("deny", "published .vmodel records are written only by vmodel_publish.py")
        return 0
    permission, message = decide(payload)
    respond(permission, message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
