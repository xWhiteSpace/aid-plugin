from __future__ import annotations

import json
import os
import re
from typing import Any

from aid_ui.paths import aid_home, workspace_root

NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
NODE_TYPES = frozenset({"text", "file", "link", "group"})
SIDES = frozenset({"top", "right", "bottom", "left"})
ENDS = frozenset({"none", "arrow"})
COLOR_RE = re.compile(r"^(?:[1-6]|#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}))$")
NODE_SPEC = {
    "text": ("id", "type", "x", "y", "width", "height", "color", "text"),
    "file": ("id", "type", "x", "y", "width", "height", "color", "file", "subpath"),
    "link": ("id", "type", "x", "y", "width", "height", "color", "url"),
    "group": ("id", "type", "x", "y", "width", "height", "color", "label", "background", "backgroundStyle"),
}
EDGE_SPEC = (
    "id",
    "fromNode",
    "fromSide",
    "fromEnd",
    "toNode",
    "toSide",
    "toEnd",
    "color",
    "label",
)
BACKGROUND_STYLES = frozenset({"cover", "ratio", "repeat"})


class CanvasError(ValueError):
    pass


def canvases_dir() -> str:
    return os.path.join(str(aid_home()), "canvases")


def canvas_name(raw: str) -> str:
    name = (raw or "").strip()
    if name.endswith(".canvas"):
        name = name[: -len(".canvas")]
    if not NAME_RE.match(name):
        raise CanvasError("canvas name must be letters, digits, dot, dash or underscore")
    return name


def canvas_path(name: str) -> str:
    safe = canvas_name(name)
    folder = os.path.realpath(canvases_dir())
    path = os.path.realpath(os.path.join(folder, safe + ".canvas"))
    if path != folder and not path.startswith(folder + os.sep):
        raise CanvasError("canvas path refused")
    return path


def _as_int(value: Any, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise CanvasError("%s must be an integer" % field)
    return int(round(value))


def _color(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str) or not COLOR_RE.match(value):
        raise CanvasError("color must be a preset 1-6 or a hex value")
    return value


def _safe_relpath(value: str, field: str) -> str:
    text = (value or "").strip()
    if not text:
        raise CanvasError("%s is required" % field)
    if os.path.isabs(text):
        raise CanvasError("%s must be a relative path" % field)
    root = os.path.realpath(str(workspace_root()))
    joined = os.path.realpath(os.path.join(root, text))
    if joined != root and not joined.startswith(root + os.sep):
        raise CanvasError("%s leaves the workspace" % field)
    return text.replace("\\", "/")


def _aid_blob(raw: Any) -> dict[str, Any] | None:
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise CanvasError("aid data must be an object")
    return raw


def _extras(raw: dict[str, Any], known: tuple[str, ...]) -> dict[str, Any]:
    extra = {}
    for key, value in raw.items():
        if key in known or key == "aid":
            continue
        extra[key] = value
    return extra


def normalize_node(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise CanvasError("each node must be an object")
    node_id = raw.get("id")
    ntype = raw.get("type")
    if not isinstance(node_id, str) or not node_id:
        raise CanvasError("node id is required")
    if ntype not in NODE_TYPES:
        raise CanvasError("unknown node type")
    node: dict[str, Any] = {
        "id": node_id,
        "type": ntype,
        "x": _as_int(raw.get("x", 0), "x"),
        "y": _as_int(raw.get("y", 0), "y"),
        "width": _as_int(raw.get("width", 250), "width"),
        "height": _as_int(raw.get("height", 60), "height"),
    }
    if node["width"] < 1 or node["height"] < 1:
        raise CanvasError("node size must be positive")
    color = _color(raw.get("color"))
    if color:
        node["color"] = color
    if ntype == "text":
        text = raw.get("text")
        node["text"] = text if isinstance(text, str) else ""
    elif ntype == "file":
        node["file"] = _safe_relpath(str(raw.get("file") or ""), "file")
        subpath = raw.get("subpath")
        if subpath:
            if not isinstance(subpath, str) or not subpath.startswith("#"):
                raise CanvasError("subpath must start with #")
            node["subpath"] = subpath
    elif ntype == "link":
        url = raw.get("url")
        if not isinstance(url, str) or not url.strip():
            raise CanvasError("link node needs url")
        node["url"] = url.strip()
    else:
        if raw.get("label") is not None:
            node["label"] = str(raw.get("label"))
        if raw.get("background"):
            node["background"] = _safe_relpath(str(raw.get("background")), "background")
        style = raw.get("backgroundStyle")
        if style:
            if style not in BACKGROUND_STYLES:
                raise CanvasError("backgroundStyle must be cover, ratio or repeat")
            node["backgroundStyle"] = style
    aid = _aid_blob(raw.get("aid"))
    if aid:
        node["aid"] = aid
    node.update(_extras(raw, NODE_SPEC[ntype]))
    return node


def normalize_edge(raw: Any, node_ids: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise CanvasError("each edge must be an object")
    edge_id = raw.get("id")
    frm = raw.get("fromNode")
    to = raw.get("toNode")
    if not isinstance(edge_id, str) or not edge_id:
        raise CanvasError("edge id is required")
    if not isinstance(frm, str) or frm not in node_ids:
        raise CanvasError("edge fromNode must name a node")
    if not isinstance(to, str) or to not in node_ids:
        raise CanvasError("edge toNode must name a node")
    edge: dict[str, Any] = {"id": edge_id, "fromNode": frm, "toNode": to}
    for key in ("fromSide", "toSide"):
        value = raw.get(key)
        if value:
            if value not in SIDES:
                raise CanvasError("%s must be top, right, bottom or left" % key)
            edge[key] = value
    for key, default in (("fromEnd", "none"), ("toEnd", "arrow")):
        value = raw.get(key)
        if value:
            if value not in ENDS:
                raise CanvasError("%s must be none or arrow" % key)
            edge[key] = value
        elif key in raw and raw.get(key) is None:
            edge[key] = default
    color = _color(raw.get("color"))
    if color:
        edge["color"] = color
    if raw.get("label") is not None:
        edge["label"] = str(raw.get("label"))
    aid = _aid_blob(raw.get("aid"))
    if aid:
        edge["aid"] = aid
    edge.update(_extras(raw, EDGE_SPEC))
    return edge


def normalize_canvas(raw: Any) -> dict[str, Any]:
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise CanvasError("canvas must be an object")
    nodes_in = raw.get("nodes") or []
    edges_in = raw.get("edges") or []
    if not isinstance(nodes_in, list) or not isinstance(edges_in, list):
        raise CanvasError("nodes and edges must be arrays")
    nodes = [normalize_node(row) for row in nodes_in]
    ids = [row["id"] for row in nodes]
    if len(ids) != len(set(ids)):
        raise CanvasError("node ids must be unique")
    node_ids = set(ids)
    edges = [normalize_edge(row, node_ids) for row in edges_in]
    edge_ids = [row["id"] for row in edges]
    if len(edge_ids) != len(set(edge_ids)):
        raise CanvasError("edge ids must be unique")
    canvas: dict[str, Any] = {"nodes": nodes, "edges": edges}
    for key, value in raw.items():
        if key in ("nodes", "edges"):
            continue
        canvas[key] = value
    return canvas


def list_canvases() -> dict[str, Any]:
    folder = canvases_dir()
    names = []
    if os.path.isdir(folder):
        for entry in sorted(os.listdir(folder)):
            if entry.endswith(".canvas"):
                names.append(entry[: -len(".canvas")])
    return {"canvases": names}


def load_canvas(name: str) -> dict[str, Any]:
    path = canvas_path(name)
    if not os.path.isfile(path):
        raise FileNotFoundError(canvas_name(name))
    with open(path, encoding="utf-8") as handle:
        raw = json.load(handle)
    canvas = normalize_canvas(raw)
    canvas["name"] = canvas_name(name)
    return canvas


def save_canvas(name: str, payload: Any) -> dict[str, Any]:
    canvas = normalize_canvas(payload)
    folder = canvases_dir()
    os.makedirs(folder, exist_ok=True)
    path = canvas_path(name)
    stored = {key: value for key, value in canvas.items() if key != "name"}
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(stored, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp, path)
    canvas["name"] = canvas_name(name)
    canvas["path"] = os.path.join(".aid", "canvases", canvas["name"] + ".canvas")
    return canvas
