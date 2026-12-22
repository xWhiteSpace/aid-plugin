from __future__ import annotations

import base64
import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from aid_ui.org import validate_org
from aid_ui.paths import local_repo_root

HIERARCHY_MARKER = "<!-- aid-hierarchy -->"
HIERARCHY_TITLE = "[AID] Hierarchy"
DEMO_OWNER = "demo"
DEMO_REPO = "aid-plugin"
SKIP_NAMES = {".git", "node_modules", "__pycache__", "dist", ".venv", "venv", ".mypy_cache", ".pytest_cache"}
MAX_FILE_BYTES = 256 * 1024


def github_token() -> str:
    if (os.environ.get("AID_GITHUB_STUB") or "").strip() in ("1", "true", "yes"):
        return ""
    for key in ("AID_GITHUB_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"):
        value = (os.environ.get(key) or "").strip()
        if value:
            return value
    try:
        out = subprocess.check_output(
            ["gh", "auth", "token"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
        )
        return (out or "").strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def default_repo() -> tuple[str, str]:
    spec = (os.environ.get("AID_GITHUB_REPO") or "").strip()
    if spec and "/" in spec:
        owner, name = spec.split("/", 1)
        return owner, name
    try:
        out = subprocess.check_output(
            ["git", "remote", "get-url", "origin"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
        )
        owner, name = _parse_remote(out.strip())
        if owner and name:
            return owner, name
    except (OSError, subprocess.SubprocessError):
        pass
    return DEMO_OWNER, DEMO_REPO


def _parse_remote(url: str) -> tuple[str, str]:
    cleaned = re.sub(r"^git@", "ssh://git@", url)
    cleaned = cleaned.replace("ssh://git@", "https://github.com/")
    if cleaned.endswith(".git"):
        cleaned = cleaned[:-4]
    parsed = urlparse(cleaned if "://" in cleaned else "https://github.com/%s" % cleaned)
    parts = [p for p in (parsed.path or "").split("/") if p]
    if len(parts) >= 2:
        return parts[-2], parts[-1]
    return "", ""


def _client(token: str) -> httpx.Client:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "aid-plugin-ui",
    }
    if token:
        headers["Authorization"] = "Bearer %s" % token
    return httpx.Client(base_url="https://api.github.com", headers=headers, timeout=30.0)


def demo_repos() -> list[dict[str, Any]]:
    owner, name = default_repo()
    return [{
        "id": 1,
        "fullName": "%s/%s" % (owner, name),
        "owner": owner,
        "name": name,
        "description": "Stub repository. Set GITHUB_TOKEN to load live GitHub data.",
        "url": "https://github.com/%s/%s" % (owner, name),
        "stub": True,
    }]


def demo_issues() -> list[dict[str, Any]]:
    rows = [
        (1, "USR: local AID web UI", "USR", "open"),
        (2, "REQ: GitHub Issues and Projects are source of truth", "REQ", "open"),
        (3, "FNC: ribbon opens Projects, Preview, Hierarchy", "FNC", "open"),
        (4, "CMP: Agno AgentOS + A2A cards", "CMP", "open"),
        (5, "UNT: React Flow org chart", "UNT", "open"),
        (6, "TST: catalog and A2A card tests", "TST", "open"),
    ]
    owner, name = default_repo()
    out = []
    for number, title, kind, state in rows:
        out.append({
            "id": number,
            "number": number,
            "title": title,
            "state": state,
            "body": "Stub issue for the local UI.",
            "labels": [kind, "aid"],
            "kind": kind,
            "url": "https://github.com/%s/%s/issues/%d" % (owner, name, number),
            "stub": True,
        })
    return out


def demo_projects() -> list[dict[str, Any]]:
    issues = demo_issues()
    columns = {
        "Backlog": issues[:2],
        "Ready": issues[2:4],
        "In progress": issues[4:5],
        "In review": [],
        "Done": issues[5:],
    }
    return [{
        "id": "stub-board",
        "number": 1,
        "title": "A.I.D board",
        "url": "",
        "stub": True,
        "columns": [
            {"name": name, "items": [
                {"id": "i-%d" % i["number"], "title": i["title"], "issueNumber": i["number"], "kind": i.get("kind")}
                for i in cards
            ]}
            for name, cards in columns.items()
        ],
    }]


def clean_repo_path(path: str) -> str:
    raw = (path or "").replace("\\", "/").strip()
    if raw.startswith("/"):
        raise ValueError("invalid path")
    parts: list[str] = []
    for part in raw.split("/"):
        if part in ("", "."):
            continue
        if part == ".." or "\x00" in part:
            raise ValueError("invalid path")
        parts.append(part)
    return "/".join(parts)


def sort_entries(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(rows, key=lambda row: (0 if row.get("type") == "dir" else 1, str(row.get("name") or "").lower()))


def _safe_local_path(path: str) -> Path:
    root = local_repo_root()
    target = (root / path).resolve() if path else root
    if target != root and root not in target.parents:
        raise ValueError("invalid path")
    return target


def local_contents(path: str = "") -> list[dict[str, Any]]:
    target = _safe_local_path(path)
    if not target.exists():
        raise FileNotFoundError(path)
    if not target.is_dir():
        raise IsAFileError(path)
    rows = []
    for child in target.iterdir():
        if child.name in SKIP_NAMES:
            continue
        rel = child.relative_to(local_repo_root()).as_posix()
        rows.append({
            "name": child.name,
            "path": rel,
            "type": "dir" if child.is_dir() else "file",
            "size": child.stat().st_size if child.is_file() else 0,
        })
    return sort_entries(rows)


def local_file(path: str) -> dict[str, Any]:
    target = _safe_local_path(path)
    if not target.exists():
        raise FileNotFoundError(path)
    if target.is_dir():
        raise IsADirectoryError(path)
    data = target.read_bytes()
    truncated = len(data) > MAX_FILE_BYTES
    data = data[:MAX_FILE_BYTES]
    if b"\x00" in data:
        raise ValueError("binary file")
    return {
        "name": target.name,
        "path": path,
        "content": data.decode("utf-8", errors="replace"),
        "truncated": truncated,
        "stub": True,
    }


def decode_github_file(payload: dict[str, Any], path: str) -> dict[str, Any]:
    raw = payload.get("content") or ""
    encoding = payload.get("encoding") or ""
    size = int(payload.get("size") or 0)
    if encoding == "base64" and raw:
        data = base64.b64decode(raw)
    elif isinstance(raw, str):
        data = raw.encode("utf-8")
    else:
        data = b""
    truncated = size > MAX_FILE_BYTES or len(data) > MAX_FILE_BYTES
    data = data[:MAX_FILE_BYTES]
    if b"\x00" in data:
        raise ValueError("binary file")
    return {
        "name": payload.get("name") or Path(path).name,
        "path": payload.get("path") or path,
        "content": data.decode("utf-8", errors="replace"),
        "truncated": truncated,
        "stub": False,
    }


class GitHubClient:
    def __init__(self, token: str | None = None):
        self.token = token if token is not None else github_token()
        self.live = bool(self.token)

    def repos(self) -> list[dict[str, Any]]:
        if not self.live:
            return demo_repos()
        with _client(self.token) as client:
            res = client.get("/user/repos", params={"per_page": 50, "sort": "updated"})
            res.raise_for_status()
            rows = []
            for item in res.json():
                rows.append({
                    "id": item.get("id"),
                    "fullName": item.get("full_name"),
                    "owner": (item.get("owner") or {}).get("login"),
                    "name": item.get("name"),
                    "description": item.get("description") or "",
                    "url": item.get("html_url"),
                    "stub": False,
                })
            return rows

    def issues(self, owner: str, repo: str) -> list[dict[str, Any]]:
        if not self.live:
            return demo_issues()
        with _client(self.token) as client:
            res = client.get(
                "/repos/%s/%s/issues" % (owner, repo),
                params={"state": "all", "per_page": 50},
            )
            res.raise_for_status()
            rows = []
            for item in res.json():
                if item.get("pull_request"):
                    continue
                labels = [lab.get("name") if isinstance(lab, dict) else str(lab) for lab in item.get("labels") or []]
                kind = next((k for k in ("USR", "REQ", "FNC", "CMP", "UNT", "TST") if k in labels or k in (item.get("title") or "")), None)
                rows.append({
                    "id": item.get("id"),
                    "number": item.get("number"),
                    "title": item.get("title"),
                    "state": item.get("state"),
                    "body": item.get("body") or "",
                    "labels": labels,
                    "kind": kind,
                    "url": item.get("html_url"),
                    "stub": False,
                })
            return rows

    def projects(self, owner: str, repo: str) -> list[dict[str, Any]]:
        if not self.live:
            return demo_projects()
        query = """
        query($owner: String!, $name: String!) {
          repository(owner: $owner, name: $name) {
            projectsV2(first: 10) {
              nodes {
                id
                title
                number
                url
                views(first: 1) { nodes { name } }
                items(first: 50) {
                  nodes {
                    id
                    content {
                      ... on Issue { number title url state }
                    }
                    fieldValues(first: 20) {
                      nodes {
                        ... on ProjectV2ItemFieldSingleSelectValue {
                          name
                          field { ... on ProjectV2SingleSelectField { name } }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        """
        with _client(self.token) as client:
            res = client.post("/graphql", json={"query": query, "variables": {"owner": owner, "name": repo}})
            res.raise_for_status()
            payload = res.json()
            if payload.get("errors"):
                return demo_projects()
            nodes = (((payload.get("data") or {}).get("repository") or {}).get("projectsV2") or {}).get("nodes") or []
            if not nodes:
                return []
            out = []
            for project in nodes:
                columns: dict[str, list] = {
                    "Backlog": [], "Ready": [], "In progress": [], "In review": [], "Done": [], "Other": [],
                }
                for item in (project.get("items") or {}).get("nodes") or []:
                    status = "Other"
                    for fv in (item.get("fieldValues") or {}).get("nodes") or []:
                        field = (fv.get("field") or {}).get("name") or ""
                        if field.lower() in ("status", "workflow status") and fv.get("name"):
                            status = fv["name"]
                    content = item.get("content") or {}
                    title = content.get("title") or "Item"
                    number = content.get("number")
                    bucket = status if status in columns else "Other"
                    columns[bucket].append({
                        "id": item.get("id"),
                        "title": title,
                        "issueNumber": number,
                        "url": content.get("url"),
                    })
                out.append({
                    "id": project.get("id"),
                    "number": project.get("number"),
                    "title": project.get("title"),
                    "url": project.get("url"),
                    "stub": False,
                    "columns": [{"name": name, "items": items} for name, items in columns.items() if name != "Other" or items],
                })
            return out

    def contents(self, owner: str, repo: str, path: str = "") -> list[dict[str, Any]]:
        clean = clean_repo_path(path)
        if not self.live:
            return local_contents(clean)
        suffix = "/%s" % quote(clean, safe="/") if clean else ""
        with _client(self.token) as client:
            res = client.get("/repos/%s/%s/contents%s" % (owner, repo, suffix))
            if res.status_code == 404:
                raise FileNotFoundError(clean)
            res.raise_for_status()
            payload = res.json()
            if isinstance(payload, dict):
                raise IsAFileError(clean or path)
            rows = []
            for item in payload:
                kind = "dir" if item.get("type") == "dir" else "file"
                name = item.get("name") or ""
                if name in SKIP_NAMES:
                    continue
                rows.append({
                    "name": name,
                    "path": item.get("path") or name,
                    "type": kind,
                    "size": item.get("size") or 0,
                })
            return sort_entries(rows)

    def file(self, owner: str, repo: str, path: str) -> dict[str, Any]:
        clean = clean_repo_path(path)
        if not clean:
            raise IsADirectoryError(path)
        if not self.live:
            return local_file(clean)
        with _client(self.token) as client:
            res = client.get("/repos/%s/%s/contents/%s" % (owner, repo, quote(clean, safe="/")))
            if res.status_code == 404:
                raise FileNotFoundError(clean)
            res.raise_for_status()
            payload = res.json()
            if isinstance(payload, list) or payload.get("type") == "dir":
                raise IsADirectoryError(clean)
            return decode_github_file(payload, clean)

    def load_hierarchy_issue(self, owner: str, repo: str) -> dict[str, Any] | None:
        if not self.live:
            return None
        issues = self.issues(owner, repo)
        for issue in issues:
            if issue.get("title") == HIERARCHY_TITLE or HIERARCHY_MARKER in (issue.get("body") or ""):
                body = issue.get("body") or ""
                match = re.search(r"```json\n(.*)\n```", body, re.S)
                if not match:
                    return None
                data = validate_org(json.loads(match.group(1)))
                data["source"] = "github"
                data["issueNumber"] = issue.get("number")
                return data
        return None

    def save_hierarchy_issue(self, owner: str, repo: str, org: dict[str, Any]) -> dict[str, Any]:
        clean = validate_org(org)
        body = "%s\n```json\n%s\n```\n" % (HIERARCHY_MARKER, json.dumps(clean, indent=2))
        if not self.live:
            clean["source"] = "local"
            return clean
        existing = None
        for issue in self.issues(owner, repo):
            if issue.get("title") == HIERARCHY_TITLE or HIERARCHY_MARKER in (issue.get("body") or ""):
                existing = issue
                break
        with _client(self.token) as client:
            if existing:
                res = client.patch(
                    "/repos/%s/%s/issues/%s" % (owner, repo, existing["number"]),
                    json={"body": body, "title": HIERARCHY_TITLE},
                )
            else:
                res = client.post(
                    "/repos/%s/%s/issues" % (owner, repo),
                    json={"title": HIERARCHY_TITLE, "body": body, "labels": ["aid-hierarchy"]},
                )
            res.raise_for_status()
            payload = res.json()
        clean["source"] = "github"
        clean["issueNumber"] = payload.get("number")
        return clean
