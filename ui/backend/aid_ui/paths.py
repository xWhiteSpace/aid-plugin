from __future__ import annotations

import os
from pathlib import Path


def plugin_root() -> Path:
    here = Path(__file__).resolve()
    return here.parents[3]


def agents_dir() -> Path:
    override = os.environ.get("AID_AGENTS_DIR")
    if override:
        return Path(override)
    return plugin_root() / "agents"


def profiles_dir() -> Path:
    override = os.environ.get("AID_PROFILES_DIR")
    if override:
        return Path(override)
    return agents_dir() / "profiles"


def workspace_root() -> Path:
    override = os.environ.get("AID_WORKSPACE")
    if override:
        return Path(override)
    return Path.cwd()


def aid_home() -> Path:
    override = os.environ.get("AID_HOME")
    if override:
        return Path(override)
    return workspace_root() / ".aid"


def engineers_dir() -> Path:
    return aid_home() / "engineers"


def project_agents_dir() -> Path:
    return aid_home() / "agents"


def org_cache_path() -> Path:
    return aid_home() / "org.json"


def workspace_dir() -> Path:
    return aid_home() / "workspace"


def workspace_graph_path(view: str) -> Path:
    return workspace_dir() / ("%s.json" % view)


def frontend_dist() -> Path:
    return Path(__file__).resolve().parents[2] / "frontend" / "dist"
