from __future__ import annotations

import asyncio
import fcntl
import os
import pty
import signal
import struct
import subprocess
import termios
from typing import Any

from aid_ui.listen import host_is_loopback
from aid_ui.paths import workspace_root

PROGRAMS = ("shell", "cursor", "opencode")
CURSOR_NAMES = ("grok", "agent", "cursor-agent")
GITHUB_ENV = ("GITHUB_TOKEN", "GH_TOKEN", "AID_GITHUB_TOKEN")
WORKER_MARKERS = (
    "/.cursor-server/",
    "/.cursor/",
    "/agent-sdk/",
    "/cursor-agent-exec/",
    "/agent-worker/",
)
CURSOR_MISSING = "Cursor CLI is not installed. The Cursor app does not include it."
OPENCODE_MISSING = "OpenCode is not installed."
INSTALL_COMMAND = "curl -fsSL https://x.ai/cli/unified/install.sh | bash"
TOKEN_ENV = (
    "AID_SESSION_TOKEN",
    "AID_UI_TOKEN",
)


def terminal_bind_ok() -> bool:
    override = (os.environ.get("AID_UI_HOST") or "").strip()
    if not override:
        return True
    return host_is_loopback(override)


def default_shell() -> str:
    for candidate in ((os.environ.get("SHELL") or "").strip(), "/bin/zsh", "/bin/bash", "/bin/sh"):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return "/bin/sh"


def blocked_cli_path(path: str) -> bool:
    real = os.path.realpath(path).replace("\\", "/")
    return any(marker in real for marker in WORKER_MARKERS)


def login_path_value() -> str:
    shell = default_shell()
    try:
        out = subprocess.check_output(
            [shell, "-lc", "printenv PATH"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
        )
        value = (out or "").strip()
        if value:
            return value
    except (OSError, subprocess.SubprocessError):
        pass
    return os.environ.get("PATH") or "/usr/bin:/bin"


def find_on_login_path(name: str) -> str | None:
    if not name or "/" in name or name.startswith("."):
        return None
    for directory in login_path_value().split(os.pathsep):
        if not directory or directory == ".":
            continue
        candidate = os.path.join(directory, name)
        if not os.path.isfile(candidate) or not os.access(candidate, os.X_OK):
            continue
        if blocked_cli_path(candidate):
            continue
        return os.path.realpath(candidate)
    return None


def find_cursor_cli() -> str | None:
    for name in CURSOR_NAMES:
        found = find_on_login_path(name)
        if found:
            return found
    return None


def find_opencode() -> str | None:
    return find_on_login_path("opencode")


def cli_status() -> dict[str, Any]:
    cursor = find_cursor_cli()
    opencode = find_opencode()
    return {
        "shell": default_shell(),
        "cursor": {
            "found": bool(cursor),
            "path": cursor,
            "message": None if cursor else CURSOR_MISSING,
            "install": INSTALL_COMMAND,
        },
        "opencode": {
            "found": bool(opencode),
            "path": opencode,
            "message": None if opencode else OPENCODE_MISSING,
        },
        "bindOk": terminal_bind_ok(),
    }


def child_env(allow_github_token: bool) -> dict[str, str]:
    env = {key: value for key, value in os.environ.items()}
    if not allow_github_token:
        for key in GITHUB_ENV:
            env.pop(key, None)
    for key in TOKEN_ENV:
        env.pop(key, None)
    env["TERM"] = "xterm-256color"
    env["COLORTERM"] = "truecolor"
    return env


def argv_for(program: str) -> list[str]:
    if program not in PROGRAMS:
        raise ValueError("unknown program")
    if program == "shell":
        return [default_shell()]
    if program == "cursor":
        path = find_cursor_cli()
        if not path:
            raise FileNotFoundError(CURSOR_MISSING)
        return [path]
    path = find_opencode()
    if not path:
        raise FileNotFoundError(OPENCODE_MISSING)
    return [path]


def set_winsize(fd: int, cols: int, rows: int) -> None:
    cols = max(2, min(int(cols), 400))
    rows = max(2, min(int(rows), 200))
    packed = struct.pack("HHHH", rows, cols, 0, 0)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, packed)


class PtySession:
    def __init__(self, argv: list[str], env: dict[str, str], cols: int, rows: int) -> None:
        if not argv or any(not isinstance(part, str) or not part for part in argv):
            raise ValueError("invalid program")
        master, slave = pty.openpty()
        set_winsize(master, cols, rows)
        self.master = master
        self.proc = subprocess.Popen(
            argv,
            stdin=slave,
            stdout=slave,
            stderr=slave,
            env=env,
            cwd=str(workspace_root()),
            start_new_session=True,
            close_fds=True,
        )
        os.close(slave)
        flags = fcntl.fcntl(self.master, fcntl.F_GETFL)
        fcntl.fcntl(self.master, fcntl.F_SETFL, flags | os.O_NONBLOCK)

    def resize(self, cols: int, rows: int) -> None:
        set_winsize(self.master, cols, rows)

    def write(self, data: bytes) -> None:
        if data:
            os.write(self.master, data)

    def read(self) -> bytes | None:
        try:
            data = os.read(self.master, 4096)
        except BlockingIOError:
            return b""
        except OSError:
            return None
        if not data:
            return None
        return data

    def alive(self) -> bool:
        return self.proc.poll() is None

    def close(self) -> None:
        if self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGHUP)
            except OSError:
                self.proc.terminate()
            try:
                self.proc.wait(timeout=1)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except OSError:
                    self.proc.kill()
                try:
                    self.proc.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    pass
        try:
            os.close(self.master)
        except OSError:
            pass


class TerminalHub:
    def __init__(self) -> None:
        self.enabled = False
        self.session: PtySession | None = None
        self.lock = asyncio.Lock()

    def status(self) -> dict[str, Any]:
        payload = cli_status()
        payload["enabled"] = self.enabled
        payload["running"] = bool(self.session and self.session.alive())
        return payload

    def enable(self) -> dict[str, Any]:
        if not terminal_bind_ok():
            raise PermissionError("terminal refused")
        self.enabled = True
        return self.status()

    def disable(self) -> dict[str, Any]:
        self.enabled = False
        self.close_session()
        return self.status()

    def close_session(self) -> None:
        session = self.session
        self.session = None
        if session is not None:
            session.close()

    def start(self, program: str, cols: int, rows: int, allow_github_token: bool) -> PtySession:
        if not self.enabled:
            raise PermissionError("terminal is off")
        if not terminal_bind_ok():
            raise PermissionError("terminal refused")
        argv = argv_for(program)
        self.close_session()
        session = PtySession(argv, child_env(allow_github_token), cols, rows)
        self.session = session
        return session
