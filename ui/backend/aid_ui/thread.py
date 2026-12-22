from __future__ import annotations

import sys
from typing import Any

from aid_ui.paths import plugin_root, workspace_root

SCRIPTS = plugin_root() / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))
import aid_index  # noqa: E402
import aid_links  # noqa: E402


def load_thread() -> dict[str, Any]:
    return aid_index.thread_graph(str(workspace_root()), str(plugin_root()))


def load_flow(start: str, hops: int = 6) -> dict[str, Any]:
    if hops < 1:
        hops = 1
    if hops > 6:
        hops = 6
    return aid_index.thread_flow(str(workspace_root()), start, hops)


def check_link(draft: dict[str, Any], existing: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return aid_links.check_draft(
        str(workspace_root()), draft, existing=existing, plugin_dir=str(plugin_root())
    )


def preview_links(drafts: list[dict[str, Any]]) -> dict[str, Any]:
    return aid_links.preview_save(str(workspace_root()), drafts, plugin_dir=str(plugin_root()))


def save_links(drafts: list[dict[str, Any]], by: str | None = None) -> dict[str, Any]:
    return aid_links.save_drafts(
        str(workspace_root()), drafts, by=by, plugin_dir=str(plugin_root())
    )


def allowed_link_types(frm: str, to: str) -> list[dict[str, Any]]:
    return aid_links.allowed_types(
        str(workspace_root()), frm, to, plugin_dir=str(plugin_root())
    )


def save_link_types(payload: dict[str, Any]) -> dict[str, Any]:
    return aid_links.save_custom_types(
        str(workspace_root()), payload, plugin_dir=str(plugin_root())
    )


def load_link_types() -> dict[str, Any]:
    return aid_links.load_custom_types(str(workspace_root()))
