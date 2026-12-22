from __future__ import annotations

import hmac
import os
import secrets
from urllib.parse import urlparse

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Receive, Scope, Send

TOKEN_HEADER = "x-aid-token"
SESSION_PATH = "/api/session"
LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def ui_port() -> str:
    return (os.environ.get("AID_UI_PORT") or "7777").strip() or "7777"


def ui_origins() -> list[str]:
    port = ui_port()
    origins: list[str] = []
    for host in ("localhost", "127.0.0.1", "[::1]"):
        origins.append("http://%s:%s" % (host, port))
        origins.append("http://%s:5173" % host)
        if port in ("80", "443"):
            origins.append("http://%s" % host)
    return origins


def host_name(host_header: str) -> str:
    value = (host_header or "").strip().lower()
    if value.startswith("["):
        end = value.find("]")
        if end != -1:
            return value[1:end]
    if value.count(":") == 1:
        return value.split(":", 1)[0]
    return value


def host_allowed(host_header: str) -> bool:
    return host_name(host_header) in LOOPBACK_HOSTS


def origin_allowed(origin: str, request: Request) -> bool:
    if origin in ui_origins():
        return True
    parsed = urlparse(origin)
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if host not in LOOPBACK_HOSTS:
        return False
    request_host = request.headers.get("host") or ""
    origin_hostport = parsed.netloc.lower()
    return origin_hostport == request_host.lower()


def tokens_match(got: str, expected: str) -> bool:
    if not got or not expected or len(got) != len(expected):
        return False
    return hmac.compare_digest(got, expected)


def request_token(request: Request) -> str:
    header = request.headers.get(TOKEN_HEADER) or ""
    if header:
        return header
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return ""


class LocalGuardMiddleware:
    def __init__(self, app: ASGIApp, token: str) -> None:
        self.app = app
        self.token = token

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope, receive)
        denied = self._deny(request)
        if denied is not None:
            await denied(scope, receive, send)
            return
        await self.app(scope, receive, send)

    def _deny(self, request: Request) -> Response | None:
        host = request.headers.get("host") or ""
        if host and not host_allowed(host):
            return JSONResponse({"detail": "host refused"}, status_code=403)
        origin = request.headers.get("origin")
        if origin and not origin_allowed(origin, request):
            return JSONResponse({"detail": "cross-origin refused"}, status_code=403)
        path = request.url.path
        if path.startswith("/api/") and path != SESSION_PATH:
            if not tokens_match(request_token(request), self.token):
                return JSONResponse({"detail": "session token required"}, status_code=401)
        return None
