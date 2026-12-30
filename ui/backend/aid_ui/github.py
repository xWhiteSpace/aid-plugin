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
from aid_ui.paths import aid_home, github_signed_out_path, github_token_path, local_repo_root

HIERARCHY_MARKER = "<!-- aid-hierarchy -->"
HIERARCHY_TITLE = "[AID] Hierarchy"
DEMO_OWNER = "demo"
DEMO_REPO = "aid-plugin"
SKIP_NAMES = {".git", "node_modules", "__pycache__", "dist", ".venv", "venv", ".mypy_cache", ".pytest_cache"}
MAX_FILE_BYTES = 256 * 1024


class IsAFileError(Exception):
    pass


def stored_github_token() -> str:
    path = github_token_path()
    if not path.is_file():
        return ""
    return path.read_text(encoding="utf-8").strip()


def save_github_token(token: str) -> None:
    root = aid_home()
    root.mkdir(parents=True, exist_ok=True)
    path = github_token_path()
    path.write_text(token.strip() + "\n", encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass


def clear_github_token() -> None:
    path = github_token_path()
    if path.is_file():
        path.unlink()
    root = aid_home()
    root.mkdir(parents=True, exist_ok=True)
    github_signed_out_path().write_text("1\n", encoding="utf-8")


def mark_github_signed_in() -> None:
    path = github_signed_out_path()
    if path.is_file():
        path.unlink()


def github_signed_out() -> bool:
    return github_signed_out_path().is_file()


def github_client_id() -> str:
    for key in ("AID_GITHUB_CLIENT_ID", "GITHUB_CLIENT_ID"):
        value = (os.environ.get(key) or "").strip()
        if value:
            return value
    return ""


def github_cli_token() -> str:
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


def github_token() -> str:
    if (os.environ.get("AID_GITHUB_STUB") or "").strip() in ("1", "true", "yes"):
        return ""
    if github_signed_out():
        return ""
    stored = stored_github_token()
    if stored:
        # Sign-in can save a GitHub CLI installation token. Those rotate, and the saved copy then gets 401.
        if stored.startswith("ghs_"):
            fresh = github_cli_token()
            if fresh and fresh != stored:
                save_github_token(fresh)
                return fresh
        return stored
    for key in ("AID_GITHUB_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"):
        value = (os.environ.get(key) or "").strip()
        if value:
            return value
    return github_cli_token()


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


def current_repo() -> list[dict[str, Any]]:
    owner, name = default_repo()
    return [{
        "id": 1,
        "fullName": "%s/%s" % (owner, name),
        "owner": owner,
        "name": name,
        "description": "",
        "url": "https://github.com/%s/%s" % (owner, name),
        "stub": False,
    }]


def demo_repos() -> list[dict[str, Any]]:
    owner, name = default_repo()
    return [{
        "id": 1,
        "fullName": "%s/%s" % (owner, name),
        "owner": owner,
        "name": name,
        "description": "Local repository. Sign in with GitHub to load your repositories.",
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
            "body": "Local issue for the UI.",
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


def content_type_for(path: str) -> str:
    lower = path.lower()
    if lower.endswith(".png"):
        return "image/png"
    if lower.endswith(".jpg") or lower.endswith(".jpeg"):
        return "image/jpeg"
    if lower.endswith(".gif"):
        return "image/gif"
    if lower.endswith(".webp"):
        return "image/webp"
    if lower.endswith(".svg"):
        return "image/svg+xml"
    return "application/octet-stream"


def decode_github_bytes(payload: dict[str, Any]) -> bytes:
    raw = payload.get("content") or ""
    encoding = payload.get("encoding") or ""
    if encoding == "base64" and raw:
        return base64.b64decode(raw)
    if isinstance(raw, str):
        return raw.encode("utf-8")
    return b""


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

    def user(self) -> dict[str, Any] | None:
        if not self.live:
            return None
        with _client(self.token) as client:
            res = client.get("/user")
            if res.status_code < 400:
                item = res.json()
                return {
                    "login": item.get("login"),
                    "name": item.get("name") or item.get("login"),
                    "avatar": item.get("avatar_url"),
                }
        return None

    def _repo_row(self, item: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": item.get("id"),
            "fullName": item.get("full_name"),
            "owner": (item.get("owner") or {}).get("login"),
            "name": item.get("name"),
            "description": item.get("description") or "",
            "url": item.get("html_url"),
            "stub": False,
        }

    def _paginate(self, client: httpx.Client, path: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        query = dict(params or {})
        query["per_page"] = 100
        for page in range(1, 21):
            query["page"] = page
            res = client.get(path, params=query)
            if res.status_code >= 400:
                break
            batch = res.json()
            if not isinstance(batch, list) or not batch:
                break
            rows.extend(batch)
            if len(batch) < 100:
                break
        return rows

    def repos(self) -> list[dict[str, Any]]:
        if (os.environ.get("AID_GITHUB_STUB") or "").strip() in ("1", "true", "yes"):
            return demo_repos()
        try:
            return self._collect_repos()
        except (httpx.HTTPError, ValueError, TypeError, OSError):
            return current_repo()

    def _collect_repos(self) -> list[dict[str, Any]]:
        found: dict[str, dict[str, Any]] = {}

        def add(item: dict[str, Any]) -> None:
            row = self._repo_row(item)
            key = str(row.get("fullName") or "")
            if key:
                found[key] = row

        owner, name = default_repo()
        with _client(self.token) as client:
            if self.live:
                for item in self._paginate(
                    client,
                    "/user/repos",
                    {"sort": "updated", "affiliation": "owner,collaborator,organization_member"},
                ):
                    add(item)
                for org in self._paginate(client, "/user/orgs"):
                    login = org.get("login")
                    if login:
                        for item in self._paginate(client, "/orgs/%s/repos" % login, {"sort": "updated"}):
                            add(item)
                inst = client.get("/installation/repositories", params={"per_page": 100})
                if inst.status_code < 400:
                    payload = inst.json()
                    for item in payload.get("repositories") or []:
                        add(item)
            for item in self._paginate(client, "/users/%s/repos" % owner, {"sort": "updated", "type": "owner"}):
                add(item)
            for item in self._paginate(client, "/orgs/%s/repos" % owner, {"sort": "updated"}):
                add(item)
            current_key = "%s/%s" % (owner, name)
            if current_key not in found:
                current = client.get("/repos/%s/%s" % (owner, name))
                if current.status_code < 400:
                    add(current.json())
        rows = sorted(found.values(), key=lambda row: str(row.get("fullName") or "").lower())
        return rows or demo_repos()

    def issues(self, owner: str, repo: str) -> list[dict[str, Any]]:
        if not self.live:
            return demo_issues()
        try:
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
        except (httpx.HTTPError, ValueError, TypeError, OSError):
            return demo_issues()

    def issue_comments(self, owner: str, repo: str, number: int) -> list[dict[str, Any]]:
        if not self.live:
            return []
        try:
            with _client(self.token) as client:
                res = client.get(
                    "/repos/%s/%s/issues/%s/comments" % (owner, repo, number),
                    params={"per_page": 50},
                )
                if res.status_code >= 400:
                    return []
                rows = []
                for item in res.json():
                    user = item.get("user") or {}
                    rows.append({
                        "id": item.get("id"),
                        "author": user.get("login") or "",
                        "body": item.get("body") or "",
                        "createdAt": item.get("created_at") or "",
                    })
                return rows
        except (httpx.HTTPError, ValueError, TypeError, OSError):
            return []

    def _graphql(self, client: httpx.Client, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        res = client.post("/graphql", json={"query": query, "variables": variables})
        res.raise_for_status()
        payload = res.json()
        return payload.get("data") or {}

    def _project_nodes(self, client: httpx.Client, query: str, variables: dict[str, Any], path: tuple[str, ...]) -> list[dict[str, Any]]:
        nodes: list[dict[str, Any]] = []
        cursor = None
        for _ in range(10):
            data = self._graphql(client, query, {**variables, "cursor": cursor})
            current: Any = data
            for key in path:
                current = (current or {}).get(key) if isinstance(current, dict) else None
            connection = current or {}
            nodes.extend(connection.get("nodes") or [])
            page = connection.get("pageInfo") or {}
            if not page.get("hasNextPage"):
                break
            cursor = page.get("endCursor")
            if not cursor:
                break
        return nodes

    def _project_row(self, project: dict[str, Any]) -> dict[str, Any]:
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
        return {
            "id": project.get("id"),
            "number": project.get("number"),
            "title": project.get("title"),
            "url": project.get("url"),
            "stub": False,
            "columns": [{"name": name, "items": items} for name, items in columns.items() if name != "Other" or items],
        }

    def projects(self, owner: str, repo: str) -> list[dict[str, Any]]:
        if not self.live:
            return demo_projects()
        item_fields = """
          id
          title
          number
          url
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
        """
        repo_query = """
        query($owner: String!, $name: String!, $cursor: String) {
          repository(owner: $owner, name: $name) {
            projectsV2(first: 50, after: $cursor) {
              pageInfo { hasNextPage endCursor }
              nodes { %s }
            }
          }
        }
        """ % item_fields
        owner_query = """
        query($owner: String!, $cursor: String) {
          repositoryOwner(login: $owner) {
            ... on User {
              projectsV2(first: 50, after: $cursor) {
                pageInfo { hasNextPage endCursor }
                nodes { %s }
              }
            }
            ... on Organization {
              projectsV2(first: 50, after: $cursor) {
                pageInfo { hasNextPage endCursor }
                nodes { %s }
              }
            }
          }
        }
        """ % (item_fields, item_fields)
        found: dict[str, dict[str, Any]] = {}
        try:
            with _client(self.token) as client:
                for project in self._project_nodes(client, repo_query, {"owner": owner, "name": repo}, ("repository", "projectsV2")):
                    if project.get("id"):
                        found[str(project["id"])] = project
                for project in self._project_nodes(client, owner_query, {"owner": owner}, ("repositoryOwner", "projectsV2")):
                    if project.get("id"):
                        found[str(project["id"])] = project
        except (httpx.HTTPError, ValueError, TypeError, OSError):
            return demo_projects()
        rows = [self._project_row(project) for project in found.values()]
        rows.sort(key=lambda row: str(row.get("title") or "").lower())
        return rows

    def contents(self, owner: str, repo: str, path: str = "") -> list[dict[str, Any]]:
        clean = clean_repo_path(path)
        if not self.live:
            return local_contents(clean)
        suffix = "/%s" % quote(clean, safe="/") if clean else ""
        try:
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
        except (FileNotFoundError, IsAFileError, ValueError):
            raise
        except (httpx.HTTPError, TypeError, OSError):
            return local_contents(clean)

    def file(self, owner: str, repo: str, path: str) -> dict[str, Any]:
        clean = clean_repo_path(path)
        if not clean:
            raise IsADirectoryError(path)
        if not self.live:
            return local_file(clean)
        try:
            with _client(self.token) as client:
                res = client.get("/repos/%s/%s/contents/%s" % (owner, repo, quote(clean, safe="/")))
                if res.status_code == 404:
                    raise FileNotFoundError(clean)
                res.raise_for_status()
                payload = res.json()
                if isinstance(payload, list) or payload.get("type") == "dir":
                    raise IsADirectoryError(clean)
                return decode_github_file(payload, clean)
        except (FileNotFoundError, IsADirectoryError, ValueError):
            raise
        except (httpx.HTTPError, TypeError, OSError):
            return local_file(clean)

    def raw_file(self, owner: str, repo: str, path: str) -> tuple[bytes, str]:
        clean = clean_repo_path(path)
        if not clean:
            raise IsADirectoryError(path)
        if not self.live:
            target = _safe_local_path(clean)
            if not target.exists():
                raise FileNotFoundError(clean)
            if target.is_dir():
                raise IsADirectoryError(clean)
            return target.read_bytes()[:MAX_FILE_BYTES], content_type_for(clean)
        try:
            with _client(self.token) as client:
                res = client.get("/repos/%s/%s/contents/%s" % (owner, repo, quote(clean, safe="/")))
                if res.status_code == 404:
                    raise FileNotFoundError(clean)
                res.raise_for_status()
                payload = res.json()
                if isinstance(payload, list) or payload.get("type") == "dir":
                    raise IsADirectoryError(clean)
                return decode_github_bytes(payload)[:MAX_FILE_BYTES], content_type_for(clean)
        except (FileNotFoundError, IsADirectoryError, ValueError):
            raise
        except (httpx.HTTPError, TypeError, OSError):
            target = _safe_local_path(clean)
            if not target.exists():
                raise FileNotFoundError(clean)
            if target.is_dir():
                raise IsADirectoryError(clean)
            return target.read_bytes()[:MAX_FILE_BYTES], content_type_for(clean)

    def load_hierarchy_issue(self, owner: str, repo: str) -> dict[str, Any] | None:
        if not self.live:
            return None
        try:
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
        except (httpx.HTTPError, ValueError, TypeError, OSError, json.JSONDecodeError):
            return None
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


def start_device_login() -> dict[str, Any]:
    client_id = github_client_id()
    if not client_id:
        token = ""
        try:
            token = subprocess.check_output(
                ["gh", "auth", "token"],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=5,
            ).strip()
        except (OSError, subprocess.SubprocessError):
            token = ""
        if not token:
            raise RuntimeError("GitHub sign-in needs AID_GITHUB_CLIENT_ID or an existing GitHub CLI login")
        save_github_token(token)
        mark_github_signed_in()
        user = GitHubClient(token=token).user()
        if not user:
            clear_github_token()
            raise RuntimeError("GitHub sign-in failed")
        return {"signedIn": True, "user": user}
    with httpx.Client(timeout=30.0, headers={"Accept": "application/json"}) as client:
        res = client.post(
            "https://github.com/login/device/code",
            data={"client_id": client_id, "scope": "repo read:org"},
        )
        res.raise_for_status()
        payload = res.json()
    return {
        "signedIn": False,
        "deviceCode": payload.get("device_code"),
        "userCode": payload.get("user_code"),
        "verificationUri": payload.get("verification_uri") or "https://github.com/login/device",
        "interval": payload.get("interval") or 5,
    }


def poll_device_login(device_code: str) -> dict[str, Any]:
    client_id = github_client_id()
    if not client_id or not device_code:
        raise RuntimeError("GitHub sign-in is not waiting")
    with httpx.Client(timeout=30.0, headers={"Accept": "application/json"}) as client:
        res = client.post(
            "https://github.com/login/oauth/access_token",
            data={
                "client_id": client_id,
                "device_code": device_code,
                "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            },
        )
        res.raise_for_status()
        payload = res.json()
    if payload.get("error") in ("authorization_pending", "slow_down"):
        return {"signedIn": False, "pending": True}
    token = (payload.get("access_token") or "").strip()
    if not token:
        raise RuntimeError(payload.get("error_description") or payload.get("error") or "GitHub sign-in failed")
    save_github_token(token)
    mark_github_signed_in()
    user = GitHubClient(token=token).user()
    return {"signedIn": True, "user": user}
