from __future__ import annotations

import os
from pathlib import Path


def plugin_root() -> Path:
    here = Path(__file__).resolve()
    return here.parents[3]


def local_repo_root() -> Path:
    workspace = workspace_root().resolve()
    if (workspace / ".git").exists():
        return workspace
    root = plugin_root().resolve()
    if (root / ".git").exists():
        return root
    return workspace if workspace.exists() else root


def agents_dir() -> Path:
    override = os.environ.get("AID_AGENTS_DIR")
    if override:
        return Path(override)
    return plugin_root() / "agents"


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


def org_cache_path() -> Path:
    return aid_home() / "org.json"


def github_token_path() -> Path:
    return aid_home() / "github-token"


def github_signed_out_path() -> Path:
    return aid_home() / "github-signed-out"


def frontend_dist() -> Path:
    return Path(__file__).resolve().parents[2] / "frontend" / "dist"
