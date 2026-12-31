from __future__ import annotations

import json
import threading
import uuid
from pathlib import Path
from typing import Any, Iterator

from aid_ui.org import load_ai_team, load_hierarchy, save_ai_team, seed_split_charts, validate_ai_team, validate_hierarchy
from aid_ui.paths import ai_team_path, hierarchy_path, local_repo_root, project_agents_dir, workspace_graph_path
from aid_ui.runtime import (
    build_prompt,
    chat_adapter,
    complete_chat,
    iter_cursor_run,
    normalize_open_panel,
    resolve_chat_model,
    stub_reply,
)
from aid_ui.workspace import VIEW_IDS, load_graph

ENTITY_PANELS = ("ai-team", "hierarchy", "conceptual", "prototype", "digital-twin")
MOVE_WORDS = ("move", "layout", "position", "place", "drag")
CWD_ENTITY = {
    "ai-team": ".aid/ai-team.json",
    "hierarchy": ".aid/hierarchy.json",
    "conceptual": ".aid/workspace/conceptual.json",
    "prototype": ".aid/workspace/prototype.json",
    "digital-twin": ".aid/workspace/digital-twin.json",
}

_lock = threading.Lock()
_runs: dict[str, dict[str, Any]] = {}
_active_id: str | None = None


def entity_paths() -> dict[str, Path]:
    paths = {
        "ai-team": ai_team_path(),
        "hierarchy": hierarchy_path(),
    }
    for view in VIEW_IDS:
        paths[view] = workspace_graph_path(view)
    return paths


def snapshot_entities() -> dict[str, bytes | None]:
    seed_split_charts()
    snap: dict[str, bytes | None] = {}
    for key, path in entity_paths().items():
        snap[key] = path.read_bytes() if path.is_file() else None
    return snap


def restore_entity(key: str, payload: bytes | None) -> None:
    path = entity_paths()[key]
    if payload is None:
        if path.is_file():
            path.unlink()
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(payload)


def restore_closed_entities(open_panel: str, snap: dict[str, bytes | None], plan: bool) -> None:
    for key, payload in snap.items():
        if plan or key != open_panel:
            restore_entity(key, payload)


def cwd_entity_path(open_panel: str) -> Path | None:
    rel = CWD_ENTITY.get(open_panel)
    if not rel:
        return None
    return local_repo_root() / rel


def read_bytes(path: Path | None) -> bytes | None:
    if path is None or not path.is_file():
        return None
    return path.read_bytes()


def adopt_cwd_write(open_panel: str, cwd_snap: bytes | None) -> None:
    src = cwd_entity_path(open_panel)
    dest = entity_paths().get(open_panel)
    if src is None or dest is None:
        return
    if src.resolve() == dest.resolve():
        return
    after = read_bytes(src)
    if after is None or after == cwd_snap:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(after)


def seed_cwd_from_home(open_panel: str) -> None:
    src = entity_paths().get(open_panel)
    dest = cwd_entity_path(open_panel)
    if src is None or dest is None:
        return
    if src.resolve() == dest.resolve():
        return
    if not src.is_file():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(src.read_bytes())


def restore_cwd_entity(open_panel: str, cwd_snap: bytes | None) -> None:
    src = cwd_entity_path(open_panel)
    dest = entity_paths().get(open_panel)
    if src is None:
        return
    if dest is not None and src.resolve() == dest.resolve():
        return
    if cwd_snap is None:
        if src.is_file():
            src.unlink()
        return
    src.parent.mkdir(parents=True, exist_ok=True)
    src.write_bytes(cwd_snap)


def cwd_profiles_dir() -> Path:
    return local_repo_root() / ".aid" / "agents"


def profile_dirs_split() -> bool:
    return cwd_profiles_dir().resolve() != project_agents_dir().resolve()


def snapshot_profile_dir(root: Path) -> dict[str, bytes]:
    snap: dict[str, bytes] = {}
    if not root.is_dir():
        return snap
    for path in sorted(root.glob("*.json")):
        if path.is_file():
            snap[path.name] = path.read_bytes()
    return snap


def restore_profile_dir(root: Path, snap: dict[str, bytes]) -> None:
    if root.is_dir():
        for path in root.glob("*.json"):
            if path.name not in snap:
                path.unlink()
    if not snap:
        return
    root.mkdir(parents=True, exist_ok=True)
    for name, payload in snap.items():
        (root / name).write_bytes(payload)


def seed_cwd_profiles() -> None:
    if not profile_dirs_split():
        return
    src = project_agents_dir()
    dest = cwd_profiles_dir()
    if not src.is_dir():
        return
    dest.mkdir(parents=True, exist_ok=True)
    for path in src.glob("*.json"):
        dest.joinpath(path.name).write_bytes(path.read_bytes())


def adopt_cwd_profiles() -> None:
    if not profile_dirs_split():
        return
    src = cwd_profiles_dir()
    dest = project_agents_dir()
    if not src.is_dir():
        return
    dest.mkdir(parents=True, exist_ok=True)
    for path in src.glob("*.json"):
        dest.joinpath(path.name).write_bytes(path.read_bytes())


def wants_move(message: str) -> bool:
    text = (message or "").lower()
    return any(word in text for word in MOVE_WORDS)


def keep_positions(open_panel: str, snap: dict[str, bytes | None], message: str) -> None:
    if wants_move(message):
        return
    raw = snap.get(open_panel)
    if not raw:
        return
    try:
        previous = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return
    path = entity_paths().get(open_panel)
    if path is None or not path.is_file():
        return
    try:
        current = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    old_nodes = {str(node.get("id")): node for node in previous.get("nodes") or [] if isinstance(node, dict)}
    changed = False
    for node in current.get("nodes") or []:
        if not isinstance(node, dict):
            continue
        prior = old_nodes.get(str(node.get("id")))
        if not prior:
            continue
        if "x" in prior and "y" in prior:
            if node.get("x") != prior.get("x") or node.get("y") != prior.get("y"):
                node["x"] = prior["x"]
                node["y"] = prior["y"]
                changed = True
    if changed:
        path.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")


def validate_open_entity(open_panel: str) -> None:
    if open_panel == "ai-team":
        payload = load_ai_team()
        if payload is not None:
            validate_ai_team(payload)
        return
    if open_panel == "hierarchy":
        payload = load_hierarchy()
        if payload is not None:
            validate_hierarchy(payload)
        return
    if open_panel in VIEW_IDS:
        load_graph(open_panel)


def repo_file_changed(before: dict[str, float], root: Path) -> bool:
    after = repo_mtimes(root)
    return after != before


def repo_mtimes(root: Path) -> dict[str, float]:
    stamps: dict[str, float] = {}
    skip = {".git", "node_modules", "dist", "__pycache__"}
    for path in root.rglob("*"):
        if any(part in skip for part in path.parts):
            continue
        if not path.is_file():
            continue
        try:
            stamps[str(path.relative_to(root))] = path.stat().st_mtime
        except OSError:
            continue
    return stamps


def open_payload(open_panel: str) -> dict[str, Any]:
    seed_split_charts()
    if open_panel == "ai-team":
        return {"panel": open_panel, "aiTeam": load_ai_team()}
    if open_panel == "hierarchy":
        data = load_hierarchy()
        return {"panel": open_panel, "hierarchy": data}
    if open_panel in VIEW_IDS:
        graphs = {view: load_graph(view) for view in VIEW_IDS}
        return {"panel": open_panel, "workspace": {"view": open_panel, "graph": graphs[open_panel], "graphs": graphs}}
    return {"panel": open_panel}


def finish_run(state: dict[str, Any], text: str, error: str | None = None) -> dict[str, Any]:
    open_panel = state["openPanel"]
    plan = state["mode"] == "plan"
    try:
        if plan:
            restore_cwd_entity(open_panel, state.get("cwdSnap"))
            restore_profile_dir(project_agents_dir(), state.get("profileSnap") or {})
            if profile_dirs_split():
                restore_profile_dir(cwd_profiles_dir(), state.get("cwdProfileSnap") or {})
        else:
            adopt_cwd_write(open_panel, state.get("cwdSnap"))
            adopt_cwd_profiles()
            keep_positions(open_panel, state["snap"], state["message"])
            validate_open_entity(open_panel)
        restore_closed_entities(open_panel, state["snap"], plan)
        if not plan and state.get("adapter") == "cursor-sdk" and open_panel == "ai-team" and text:
            team = load_ai_team() or {"nodes": [], "edges": [], "lastFinished": {}}
            finished = dict(team.get("lastFinished") or {})
            finished[str(state["engineerId"])] = text.strip().splitlines()[0][:160]
            team["lastFinished"] = finished
            save_ai_team(team)
    except (OSError, ValueError, json.JSONDecodeError):
        restore_closed_entities(open_panel, state["snap"], True)
        restore_profile_dir(project_agents_dir(), state.get("profileSnap") or {})
        if profile_dirs_split():
            restore_profile_dir(cwd_profiles_dir(), state.get("cwdProfileSnap") or {})
        error = error or "The open entity stayed on the last good file."
    root = local_repo_root()
    changed = False if plan else repo_file_changed(state["repoStamp"], root)
    wrote = False
    if not plan and open_panel in ENTITY_PANELS:
        path = entity_paths()[open_panel]
        after = path.read_bytes() if path.is_file() else None
        wrote = after != state["snap"].get(open_panel)
    payload = {
        "type": "done",
        "text": text,
        "error": error,
        "adapter": state["adapter"],
        "engineerId": state["engineerId"],
        "openPanel": open_panel,
        "repoChanged": changed,
        "wrote": wrote,
    }
    payload.update(open_payload(open_panel) if open_panel in ENTITY_PANELS else {"panel": open_panel})
    return payload


def active_run() -> dict[str, Any] | None:
    with _lock:
        if _active_id and _active_id in _runs:
            return _runs[_active_id]
        return None


def get_run(run_id: str) -> dict[str, Any] | None:
    with _lock:
        return _runs.get(run_id)


def stop_run(run_id: str | None = None) -> dict[str, Any]:
    with _lock:
        target = run_id or _active_id
        state = _runs.get(target or "")
        if not state:
            return {"ok": False, "reason": "no run"}
        state["stop"] = True
        handle = state.get("handle")
    cancel = getattr(handle, "cancel", None)
    if callable(cancel):
        try:
            cancel()
        except Exception:
            pass
    return {"ok": True, "id": state["id"]}


def start_run(
    message: str,
    mode: str,
    refs: list[dict[str, Any]],
    engineer: dict[str, Any],
    model: str | None,
    open_panel: str | None,
    workspace_view: str | None = None,
) -> dict[str, Any]:
    global _active_id
    panel = normalize_open_panel(open_panel, workspace_view)
    with _lock:
        if _active_id and _runs.get(_active_id, {}).get("live"):
            raise RuntimeError("A chat run is already working. Stop it or wait.")
        seed_cwd_from_home(panel)
        seed_cwd_profiles()
        run_id = uuid.uuid4().hex
        state = {
            "id": run_id,
            "live": True,
            "stop": False,
            "message": message,
            "mode": mode,
            "refs": refs,
            "engineer": engineer,
            "engineerId": engineer.get("id") or "aid",
            "model": model,
            "openPanel": panel,
            "adapter": chat_adapter(),
            "events": [],
            "snap": snapshot_entities(),
            "cwdSnap": read_bytes(cwd_entity_path(panel)),
            "profileSnap": snapshot_profile_dir(project_agents_dir()),
            "cwdProfileSnap": snapshot_profile_dir(cwd_profiles_dir()),
            "repoStamp": repo_mtimes(local_repo_root()),
            "handle": None,
        }
        _runs[run_id] = state
        _active_id = run_id
    thread = threading.Thread(target=_drive_run, args=(run_id,), daemon=True)
    thread.start()
    return {"id": run_id, "openPanel": panel, "engineerId": state["engineerId"]}


def _push(state: dict[str, Any], event: dict[str, Any]) -> None:
    state["events"].append(event)


def _drive_run(run_id: str) -> None:
    global _active_id
    state = _runs[run_id]
    text = ""
    error = None
    try:
        _push(state, {
            "type": "start",
            "engineerId": state["engineerId"],
            "openPanel": state["openPanel"],
            "mode": state["mode"],
        })
        adapter = chat_adapter()
        chosen = resolve_chat_model(state["model"], state["engineer"])
        if adapter == "cursor-sdk":
            prompt = build_prompt(state["message"], state["mode"], state["refs"], state["engineer"], state["openPanel"])
            holder: dict[str, Any] = {}
            for event in iter_cursor_run(
                prompt,
                chosen,
                state["mode"],
                holder,
                state["message"],
                state["openPanel"],
            ):
                state["handle"] = holder.get("handle")
                if state.get("stop"):
                    error = "Stopped."
                    break
                if event.get("type") == "text":
                    text += str(event.get("text") or "")
                    _push(state, event)
                elif event.get("type") == "tool":
                    _push(state, event)
                elif event.get("type") == "error":
                    error = str(event.get("text") or "Cursor chat failed.")
                    _push(state, event)
                    break
                elif event.get("type") == "done":
                    text = str(event.get("text") or text)
        else:
            reply = stub_reply(state["message"], state["mode"], state["refs"], state["engineer"])
            text = reply
            _push(state, {"type": "text", "text": reply})
        done = finish_run(state, text, error)
        _push(state, done)
    except Exception as exc:
        restore_closed_entities(state["openPanel"], state["snap"], True)
        restore_profile_dir(project_agents_dir(), state.get("profileSnap") or {})
        if profile_dirs_split():
            restore_profile_dir(cwd_profiles_dir(), state.get("cwdProfileSnap") or {})
        _push(state, {"type": "error", "text": "Chat failed: %s" % exc})
        _push(state, finish_run(state, text, "Chat failed: %s" % exc))
    finally:
        state["live"] = False
        with _lock:
            if _active_id == run_id:
                _active_id = None


def stream_events(run_id: str) -> Iterator[str]:
    state = get_run(run_id)
    if state is None:
        yield "data: %s\n\n" % json.dumps({"type": "error", "text": "run not found"})
        return
    index = 0
    while True:
        events = state["events"]
        while index < len(events):
            event = events[index]
            index += 1
            yield "data: %s\n\n" % json.dumps(event)
            if event.get("type") == "done":
                return
        if not state.get("live") and index >= len(state["events"]):
            return
        threading.Event().wait(0.05)


def isolated_complete(
    message: str,
    mode: str,
    refs: list[dict[str, Any]],
    engineer: dict[str, Any],
    model: str | None,
    open_panel: str | None,
    workspace_view: str | None = None,
) -> dict[str, Any]:
    panel = normalize_open_panel(open_panel, workspace_view)
    seed_cwd_from_home(panel)
    seed_cwd_profiles()
    snap = snapshot_entities()
    stamp = repo_mtimes(local_repo_root())
    cwd_snap = read_bytes(cwd_entity_path(panel))
    profile_snap = snapshot_profile_dir(project_agents_dir())
    cwd_profile_snap = snapshot_profile_dir(cwd_profiles_dir())
    result = complete_chat(message, mode, refs, engineer, model, panel)
    state = {
        "openPanel": panel,
        "mode": mode,
        "snap": snap,
        "cwdSnap": cwd_snap,
        "profileSnap": profile_snap,
        "cwdProfileSnap": cwd_profile_snap,
        "message": message,
        "engineerId": engineer.get("id") or "aid",
        "adapter": result.get("adapter"),
        "repoStamp": stamp,
    }
    done = finish_run(state, str(result.get("content") or ""))
    result["content"] = done.get("text") or result.get("content") or ""
    result["openPanel"] = panel
    result["aiTeam"] = done.get("aiTeam")
    result["hierarchy"] = done.get("hierarchy")
    result["workspace"] = done.get("workspace") or {
        "view": panel if panel in VIEW_IDS else "digital-twin",
        "graph": load_graph(panel if panel in VIEW_IDS else "digital-twin"),
        "graphs": {view: load_graph(view) for view in VIEW_IDS},
        "wrote": False,
    }
    if "wrote" not in result["workspace"]:
        result["workspace"]["wrote"] = bool(done.get("wrote") and panel in VIEW_IDS)
    result["repoChanged"] = done.get("repoChanged")
    result["wrote"] = done.get("wrote")
    result["org"] = done.get("hierarchy")
    return result
