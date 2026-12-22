from __future__ import annotations

import sys
from typing import Any

from aid_ui.paths import plugin_root, workspace_root

SCRIPTS = plugin_root() / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))
import aid_index  # noqa: E402


def load_thread() -> dict[str, Any]:
    return aid_index.thread_graph(str(workspace_root()), str(plugin_root()))


def load_flow(start: str, hops: int = 6) -> dict[str, Any]:
    if hops < 1:
        hops = 1
    if hops > 6:
        hops = 6
    return aid_index.thread_flow(str(workspace_root()), start, hops)
