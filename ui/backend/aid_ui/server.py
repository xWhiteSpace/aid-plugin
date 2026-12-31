from __future__ import annotations

import os
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from aid_ui import PLUGIN_VERSION, VMODEL_KINDS
from aid_ui.a2a import agent_card, completed_task, jsonrpc_error, message_text, team_card
from aid_ui.catalog import delete_engineer, edit_engineer, get_engineer, hire_engineer, list_engineers
from aid_ui.github import (
    GitHubClient,
    IsAFileError,
    clear_github_token,
    default_repo,
    poll_device_login,
    start_device_login,
)
from aid_ui.chat_run import isolated_complete, start_run, stop_run, stream_events
from aid_ui.org import (
    leader_rank_order,
    load_org_cache,
    resolve_ai_team,
    resolve_org,
    save_ai_team,
    save_org_cache,
)
from aid_ui.paths import frontend_dist
from aid_ui.profiles import get_profile, list_profiles, save_project_profile
from aid_ui.runtime import complete_chat, cursor_models_payload, status_payload, try_agentos
from aid_ui.workspace import load_all_graphs, load_graph, save_positions


class HireBody(BaseModel):
    id: str = ""
    name: str
    description: str = ""
    instructions: str = ""
    instructionsOrg: str = ""
    instructionsOrgCustom: str = ""
    instructionsProj: str = ""
    instructionsTeam: str = ""
    instructionsExpertise: str = ""
    kinds: list[str] = Field(default_factory=list)
    cloneOf: str | None = None
    model: str = "inherit-parent"
    picture: str = ""
    createdBy: str = ""
    skills: list[str] = Field(default_factory=list)


class EditBody(BaseModel):
    name: str | None = None
    description: str | None = None
    instructions: str | None = None
    instructionsOrg: str | None = None
    instructionsOrgCustom: str | None = None
    instructionsProj: str | None = None
    instructionsTeam: str | None = None
    instructionsExpertise: str | None = None
    kinds: list[str] | None = None
    model: str | None = None
    picture: str | None = None
    skills: list[str] | None = None


class ChatBody(BaseModel):
    message: str
    mode: str = "chat"
    model: str | None = None
    agentId: str | None = None
    issueRefs: list[dict[str, Any]] = Field(default_factory=list)
    workspaceView: str | None = None
    openPanel: str | None = None


class OrgBody(BaseModel):
    nodes: list[dict[str, Any]]
    edges: list[dict[str, Any]] | None = None
    source: str | None = None


class ProfileBody(BaseModel):
    name: str | None = None
    picture: str | None = None
    roleProfile: str | None = None
    coreObjective: str | None = None
    instructions: dict[str, Any] | None = None
    lifetime: dict[str, Any] | None = None
    createdBy: str | None = None
    responsibilities: list[str] | None = None
    deliverables: list[str] | None = None
    rank: int | None = None
    reportsTo: str | None = None
    stages: list[str] | None = None
    promptFile: str | None = None


class WorkspaceMoveBody(BaseModel):
    nodes: list[dict[str, Any]]


def public_base(request: Request) -> str:
    override = (os.environ.get("AID_PUBLIC_URL") or "").strip()
    if override:
        return override.rstrip("/")
    return str(request.base_url).rstrip("/")


def create_base_app() -> FastAPI:
    app = FastAPI(title="A.I.D local UI", version=PLUGIN_VERSION)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def gh() -> GitHubClient:
        return GitHubClient()

    def repo_pair(owner: str | None, repo: str | None) -> tuple[str, str]:
        if owner and repo:
            return owner, repo
        return default_repo()

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "version": PLUGIN_VERSION}

    @app.get("/api/status")
    def status() -> dict[str, Any]:
        client = gh()
        payload = status_payload(client.live)
        owner, name = default_repo()
        payload["repo"] = {"owner": owner, "name": name}
        payload["kinds"] = list(VMODEL_KINDS)
        payload["version"] = PLUGIN_VERSION
        return payload

    @app.get("/api/models")
    def models() -> dict[str, Any]:
        return cursor_models_payload()

    @app.get("/api/engineers")
    def engineers() -> dict[str, Any]:
        return {"engineers": list_engineers()}

    @app.get("/api/profiles")
    def profiles() -> dict[str, Any]:
        return {"profiles": list_profiles()}

    @app.get("/api/profiles/{agent_id}")
    def profile(agent_id: str) -> dict[str, Any]:
        rec = get_profile(agent_id)
        if rec is None:
            raise HTTPException(404, "profile not found")
        return rec

    @app.patch("/api/profiles/{agent_id}")
    def edit_profile(agent_id: str, body: ProfileBody) -> dict[str, Any]:
        try:
            return save_project_profile(agent_id, body.model_dump(exclude_unset=True))
        except KeyError as exc:
            raise HTTPException(404, "profile not found") from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/engineers")
    def hire(body: HireBody) -> dict[str, Any]:
        try:
            rec = hire_engineer(body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return rec

    @app.patch("/api/engineers/{agent_id}")
    def edit(agent_id: str, body: EditBody) -> dict[str, Any]:
        try:
            return edit_engineer(agent_id, body.model_dump(exclude_unset=True))
        except KeyError as exc:
            raise HTTPException(404, "engineer not found") from exc

    @app.delete("/api/engineers/{agent_id}")
    def remove(agent_id: str) -> dict[str, Any]:
        try:
            delete_engineer(agent_id)
        except KeyError as exc:
            raise HTTPException(404, "engineer not found") from exc
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        return {"ok": True, "id": agent_id}

    @app.get("/api/github/session")
    def github_session() -> dict[str, Any]:
        client = gh()
        user = client.user() if client.live else None
        return {"signedIn": bool(user), "user": user}

    @app.post("/api/github/login")
    def github_login() -> dict[str, Any]:
        try:
            return start_device_login()
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/github/login/poll")
    def github_login_poll(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return poll_device_login(str(payload.get("deviceCode") or ""))
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/github/logout")
    def github_logout() -> dict[str, Any]:
        clear_github_token()
        return {"signedIn": False}

    @app.get("/api/github/repos")
    def repos() -> dict[str, Any]:
        client = gh()
        return {"live": client.live, "repos": client.repos()}

    @app.get("/api/github/issues")
    def issues(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        return {"live": client.live, "owner": o, "repo": r, "issues": client.issues(o, r)}

    @app.get("/api/github/issues/{number}/comments")
    def issue_comments(number: int, owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        return {"live": client.live, "comments": client.issue_comments(o, r, number)}

    @app.get("/api/github/projects")
    def projects(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        return {"live": client.live, "owner": o, "repo": r, "projects": client.projects(o, r)}

    @app.get("/api/github/contents")
    def contents(owner: str | None = None, repo: str | None = None, path: str = "") -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        try:
            entries = client.contents(o, r, path)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(404, "path not found") from exc
        except IsAFileError as exc:
            raise HTTPException(400, "path is a file") from exc
        return {"live": client.live, "owner": o, "repo": r, "path": path, "entries": entries}

    @app.get("/api/github/file")
    def repo_file(path: str, owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        try:
            payload = client.file(o, r, path)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(404, "file not found") from exc
        except IsADirectoryError as exc:
            raise HTTPException(400, "path is a directory") from exc
        return {"live": client.live, "owner": o, "repo": r, **payload}

    @app.get("/api/github/raw")
    def repo_raw(path: str, owner: str | None = None, repo: str | None = None) -> Response:
        client = gh()
        o, r = repo_pair(owner, repo)
        try:
            data, media = client.raw_file(o, r, path)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(404, "file not found") from exc
        except IsADirectoryError as exc:
            raise HTTPException(400, "path is a directory") from exc
        return Response(content=data, media_type=media)

    @app.get("/api/hierarchy")
    def get_hierarchy() -> dict[str, Any]:
        data = resolve_org()
        data["rankOrder"] = leader_rank_order(data)
        return data

    @app.put("/api/hierarchy")
    def put_hierarchy(body: OrgBody) -> dict[str, Any]:
        try:
            saved = save_org_cache(body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        saved["rankOrder"] = leader_rank_order(saved)
        return saved

    @app.get("/api/ai-team")
    def get_ai_team() -> dict[str, Any]:
        return resolve_ai_team()

    @app.put("/api/ai-team")
    def put_ai_team(body: OrgBody) -> dict[str, Any]:
        try:
            return save_ai_team(body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/org")
    def get_org(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        cached = load_org_cache()
        if cached:
            return {"live": client.live, **cached}
        try:
            remote = client.load_hierarchy_issue(o, r) if client.live else None
        except Exception:
            remote = None
        data = resolve_org(remote)
        return {"live": client.live, **data}

    @app.put("/api/org")
    def put_org(body: OrgBody, owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        try:
            saved = save_org_cache(body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        if client.live:
            try:
                remote = client.save_hierarchy_issue(o, r, saved)
                if remote.get("issueNumber") is not None:
                    saved["issueNumber"] = remote.get("issueNumber")
            except Exception as exc:
                saved["githubError"] = str(exc)
        return {"live": client.live, **saved}

    def chat_engineer(agent_id: str | None) -> dict[str, Any]:
        engineer = get_engineer(agent_id or "aid")
        if engineer is None:
            profile = get_profile(agent_id or "aid") or get_profile("aid")
            if profile:
                engineer = {
                    "id": profile["id"],
                    "name": profile.get("name") or profile["id"],
                    "description": profile.get("coreObjective") or profile.get("roleProfile") or "",
                    "coreObjective": profile.get("coreObjective") or "",
                    "kinds": list(VMODEL_KINDS),
                }
            else:
                engineer = {
                    "id": "aid",
                    "name": "A.I.D",
                    "description": "Coordinate the user's AI team.",
                    "kinds": list(VMODEL_KINDS),
                }
        return engineer

    @app.post("/api/chat")
    def chat(body: ChatBody) -> dict[str, Any]:
        engineer = chat_engineer(body.agentId)
        mode = body.mode if body.mode in ("chat", "plan") else "chat"
        try:
            return isolated_complete(
                body.message,
                mode,
                body.issueRefs,
                engineer,
                body.model,
                body.openPanel,
                body.workspaceView,
            )
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/chat/runs")
    def chat_start(body: ChatBody) -> dict[str, Any]:
        engineer = chat_engineer(body.agentId)
        mode = body.mode if body.mode in ("chat", "plan") else "chat"
        try:
            return start_run(
                body.message,
                mode,
                body.issueRefs,
                engineer,
                body.model,
                body.openPanel,
                body.workspaceView,
            )
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.get("/api/chat/runs/{run_id}/events")
    def chat_events(run_id: str) -> StreamingResponse:
        return StreamingResponse(stream_events(run_id), media_type="text/event-stream")

    @app.post("/api/chat/runs/{run_id}/stop")
    def chat_stop(run_id: str) -> dict[str, Any]:
        return stop_run(run_id)

    @app.post("/api/chat/stop")
    def chat_stop_active() -> dict[str, Any]:
        return stop_run()

    @app.get("/api/workspace")
    def get_workspace() -> dict[str, Any]:
        return load_all_graphs()

    @app.get("/api/workspace/{view}")
    def get_workspace_graph(view: str) -> dict[str, Any]:
        try:
            return load_graph(view)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.put("/api/workspace/{view}")
    def put_workspace_graph(view: str, body: WorkspaceMoveBody) -> dict[str, Any]:
        try:
            return save_positions(view, body.nodes)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/.well-known/agent-card.json")
    def well_known(request: Request) -> dict[str, Any]:
        return team_card(list_engineers(), public_base(request))

    @app.get("/a2a/teams/aid-team/.well-known/agent-card.json")
    def team_well_known(request: Request) -> dict[str, Any]:
        return team_card(list_engineers(), public_base(request))

    @app.get("/a2a/agents/{agent_id}/.well-known/agent-card.json")
    def agent_well_known(agent_id: str, request: Request) -> dict[str, Any]:
        engineer = get_engineer(agent_id)
        if engineer is None:
            raise HTTPException(404, "agent not found")
        return agent_card(engineer, public_base(request))

    @app.post("/a2a/agents/{agent_id}")
    def a2a_send(agent_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        req_id = payload.get("id")
        method = payload.get("method") or ""
        engineer = get_engineer(agent_id)
        if engineer is None:
            return jsonrpc_error(req_id, -32004, "agent not found")
        if method not in ("SendMessage", "message/send", "tasks/send"):
            return jsonrpc_error(req_id, -32601, "method not found")
        params = payload.get("params") or {}
        text = message_text(params if isinstance(params, dict) else {})
        result = complete_chat(text, "chat", [], engineer, None, "ai-team")
        return completed_task(result["content"], req_id)

    @app.post("/a2a/teams/aid-team")
    def a2a_team(payload: dict[str, Any]) -> dict[str, Any]:
        req_id = payload.get("id")
        method = payload.get("method") or ""
        if method not in ("SendMessage", "message/send", "tasks/send"):
            return jsonrpc_error(req_id, -32601, "method not found")
        params = payload.get("params") or {}
        text = message_text(params if isinstance(params, dict) else {})
        engineer = get_engineer("req-guardian") or {
            "id": "aid-team",
            "name": "A.I.D",
            "instructions": "Coordinate the A.I.D team.",
        }
        result = complete_chat(text, "chat", [], engineer, None, "ai-team")
        return completed_task(result["content"], req_id)

    dist = frontend_dist()
    index = dist / "index.html"
    assets = dist / "assets"

    @app.get("/")
    @app.get("/aid-ui")
    def spa_index() -> Any:
        if index.is_file():
            return FileResponse(index)
        return HTMLResponse(
            "<!doctype html><html><body><p>A.I.D UI is not built. "
            "Run <code>npm install && npm run build</code> in <code>ui/frontend</code> "
            "or <code>npm run dev</code> on port 5173.</p></body></html>"
        )

    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")
    return app


def create_app() -> FastAPI:
    app = create_base_app()
    return try_agentos(app)


app = create_app()


def main() -> None:
    from aid_ui.listen import run_uvicorn
    port = int(os.environ.get("AID_UI_PORT", "7777"))
    run_uvicorn("aid_ui.server:app", port)


if __name__ == "__main__":
    main()
