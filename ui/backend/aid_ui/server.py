from __future__ import annotations

import asyncio
import json
import os
from typing import Any

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from aid_ui import PLUGIN_VERSION, VMODEL_KINDS
from aid_ui.a2a import agent_card, completed_task, jsonrpc_error, message_text, team_card
from aid_ui.catalog import delete_engineer, edit_engineer, get_engineer, hire_engineer, list_engineers
from aid_ui.github import GitHubClient, default_repo
from aid_ui.guard import (
    LocalGuardMiddleware,
    SecurityHeadersMiddleware,
    host_allowed,
    new_session_token,
    tokens_match,
    ui_origins,
    websocket_origin_allowed,
)
from aid_ui.org import load_live_hierarchy, save_live_hierarchy
from aid_ui.canvas import CanvasError, list_canvases, load_canvas, save_canvas
from aid_ui.paths import aid_home, frontend_dist
from aid_ui.runtime import complete_chat, status_payload, try_agentos
from aid_ui.terminal import PROGRAMS, TerminalHub
from aid_ui.thread import (
    allowed_link_types,
    check_link,
    load_flow,
    load_link_types,
    load_thread,
    preview_links,
    save_link_types,
    save_links,
)
import aid_links


class HireBody(BaseModel):
    id: str = ""
    name: str
    description: str = ""
    instructions: str = ""
    kinds: list[str] = Field(default_factory=list)
    cloneOf: str | None = None


class EditBody(BaseModel):
    name: str | None = None
    description: str | None = None
    instructions: str | None = None
    kinds: list[str] | None = None


class ChatBody(BaseModel):
    message: str
    mode: str = "chat"
    model: str | None = None
    agentId: str | None = None
    issueRefs: list[dict[str, Any]] = Field(default_factory=list)


class OrgBody(BaseModel):
    nodes: list[dict[str, Any]]
    source: str | None = None


class LinkDraftBody(BaseModel):
    drafts: list[dict[str, Any]] = Field(default_factory=list)
    draft: dict[str, Any] | None = None
    existing: list[dict[str, Any]] = Field(default_factory=list)
    by: str | None = None


class LinkTypesBody(BaseModel):
    types: list[dict[str, Any]] = Field(default_factory=list)
    look: dict[str, Any] = Field(default_factory=dict)


def public_base(request: Request) -> str:
    override = (os.environ.get("AID_PUBLIC_URL") or "").strip()
    if override:
        return override.rstrip("/")
    return str(request.base_url).rstrip("/")


def create_base_app() -> FastAPI:
    app = FastAPI(title="A.I.D local UI", version=PLUGIN_VERSION)
    token = new_session_token()
    app.state.session_token = token
    app.state.terminal = TerminalHub()

    app.add_middleware(LocalGuardMiddleware, token=token)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ui_origins(),
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-AID-Token"],
    )
    app.add_middleware(SecurityHeadersMiddleware)

    def gh() -> GitHubClient:
        return GitHubClient()

    def repo_pair(owner: str | None, repo: str | None) -> tuple[str, str]:
        if owner and repo:
            return owner, repo
        return default_repo()

    @app.get("/api/session")
    def session(request: Request) -> dict[str, str]:
        return {"token": request.app.state.session_token}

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

    @app.get("/api/engineers")
    def engineers() -> dict[str, Any]:
        return {"engineers": list_engineers()}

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

    @app.get("/api/github/repos")
    def repos() -> dict[str, Any]:
        client = gh()
        return {"live": client.live, "repos": client.repos()}

    @app.get("/api/github/issues")
    def issues(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        return {"live": client.live, "owner": o, "repo": r, "issues": client.issues(o, r)}

    @app.get("/api/github/projects")
    def projects(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        return {"live": client.live, "owner": o, "repo": r, "projects": client.projects(o, r)}

    @app.get("/api/org")
    def get_org(owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        o, r = repo_pair(owner, repo)
        issue_body = None
        hierarchy_file = aid_home() / "hierarchy.json"
        if not hierarchy_file.is_file() and client.live:
            issue_body = client.load_hierarchy_issue_body(o, r)
        try:
            data = load_live_hierarchy(issue_body)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return {"live": client.live, **data}

    @app.put("/api/org")
    def put_org(body: OrgBody, owner: str | None = None, repo: str | None = None) -> dict[str, Any]:
        client = gh()
        try:
            saved = save_live_hierarchy(body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return {"live": client.live, **saved}

    @app.get("/api/thread")
    def thread() -> dict[str, Any]:
        try:
            return load_thread()
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/thread/flow")
    def thread_flow(start: str, hops: int = 6) -> dict[str, Any]:
        if not start:
            raise HTTPException(400, "start is required")
        try:
            return load_flow(start, hops)
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/thread/check")
    def thread_check(body: LinkDraftBody) -> dict[str, Any]:
        draft = body.draft or (body.drafts[0] if body.drafts else None)
        if not draft:
            raise HTTPException(400, "draft is required")
        try:
            result = check_link(draft, body.existing)
        except aid_links.LinkError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc
        if not result.get("ok"):
            raise HTTPException(400, result.get("reason") or "refused")
        return result

    @app.post("/api/thread/preview")
    def thread_preview(body: LinkDraftBody) -> dict[str, Any]:
        try:
            return preview_links(body.drafts)
        except aid_links.LinkError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/thread/save")
    def thread_save(body: LinkDraftBody) -> dict[str, Any]:
        try:
            return save_links(body.drafts, body.by)
        except aid_links.LinkError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/thread/allowed")
    def thread_allowed(frm: str, to: str) -> dict[str, Any]:
        try:
            return {"types": allowed_link_types(frm, to)}
        except aid_links.LinkError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/thread/link-types")
    def thread_link_types() -> dict[str, Any]:
        return load_link_types()

    @app.put("/api/thread/link-types")
    def thread_put_link_types(body: LinkTypesBody) -> dict[str, Any]:
        try:
            return save_link_types(body.model_dump())
        except aid_links.LinkError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/canvases")
    def canvases() -> dict[str, Any]:
        return list_canvases()

    @app.get("/api/canvases/{name}")
    def get_canvas(name: str) -> dict[str, Any]:
        try:
            return load_canvas(name)
        except FileNotFoundError as exc:
            raise HTTPException(404, "canvas not found") from exc
        except CanvasError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.put("/api/canvases/{name}")
    def put_canvas(name: str, body: dict[str, Any]) -> dict[str, Any]:
        try:
            return save_canvas(name, body)
        except CanvasError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/terminal")
    def terminal_status(request: Request) -> dict[str, Any]:
        return request.app.state.terminal.status()

    @app.post("/api/terminal/enable")
    def terminal_enable(request: Request) -> dict[str, Any]:
        try:
            return request.app.state.terminal.enable()
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc

    @app.post("/api/terminal/disable")
    def terminal_disable(request: Request) -> dict[str, Any]:
        return request.app.state.terminal.disable()

    @app.websocket("/api/terminal/ws")
    async def terminal_ws(websocket: WebSocket) -> None:
        host = websocket.headers.get("host") or ""
        if host and not host_allowed(host):
            await websocket.close(code=4403)
            return
        if not websocket_origin_allowed(websocket):
            await websocket.close(code=4403)
            return
        if websocket.query_params.get("token"):
            await websocket.close(code=4403)
            return
        await websocket.accept()
        hub: TerminalHub = websocket.app.state.terminal
        session = None
        try:
            first = await websocket.receive_json()
        except Exception:
            await websocket.close(code=4401)
            return
        if not isinstance(first, dict) or not tokens_match(str(first.get("token") or ""), websocket.app.state.session_token):
            await websocket.close(code=4401)
            return
        program = str(first.get("program") or "shell")
        if program not in PROGRAMS:
            await websocket.close(code=4400)
            return
        cols = int(first.get("cols") or 80)
        rows = int(first.get("rows") or 24)
        allow_github = bool(first.get("allowGithubToken"))
        try:
            async with hub.lock:
                session = hub.start(program, cols, rows, allow_github)
        except PermissionError:
            await websocket.close(code=4403)
            return
        except FileNotFoundError as exc:
            await websocket.send_json({"type": "missing", "message": str(exc)})
            await websocket.close(code=4404)
            return
        except ValueError:
            await websocket.close(code=4400)
            return

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[bytes | None] = asyncio.Queue()

        def on_read() -> None:
            if session is None:
                queue.put_nowait(None)
                return
            queue.put_nowait(session.read())

        async def pump_out() -> None:
            while True:
                data = await queue.get()
                if data is None:
                    break
                if data:
                    await websocket.send_bytes(data)

        loop.add_reader(session.master, on_read)
        pump = asyncio.create_task(pump_out())
        try:
            while True:
                message = await websocket.receive()
                if message.get("type") == "websocket.disconnect":
                    break
                if message.get("bytes") is not None:
                    session.write(message["bytes"])
                elif message.get("text"):
                    text = message["text"]
                    try:
                        payload = json.loads(text)
                    except ValueError:
                        payload = None
                    if isinstance(payload, dict) and payload.get("type") == "resize":
                        session.resize(int(payload.get("cols") or cols), int(payload.get("rows") or rows))
                    else:
                        session.write(text.encode("utf-8"))
                if not session.alive() and queue.empty():
                    break
        except WebSocketDisconnect:
            pass
        finally:
            pump.cancel()
            try:
                loop.remove_reader(session.master)
            except Exception:
                pass
            async with hub.lock:
                if hub.session is session:
                    hub.close_session()
                elif session is not None:
                    session.close()

    @app.post("/api/chat")
    def chat(body: ChatBody) -> dict[str, Any]:
        engineer = get_engineer(body.agentId or "req-guardian") or {
            "id": "aid",
            "name": "A.I.D",
            "instructions": "You are the A.I.D team coordinator.",
            "kinds": list(VMODEL_KINDS),
        }
        mode = body.mode if body.mode in ("chat", "plan") else "chat"
        return complete_chat(body.message, mode, body.issueRefs, engineer, body.model)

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
        result = complete_chat(text, "chat", [], engineer, None)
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
        result = complete_chat(text, "chat", [], engineer, None)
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
