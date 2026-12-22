from __future__ import annotations

import hmac
import os
import secrets
from urllib.parse import urlparse

from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Receive, Scope, Send
from starlette.websockets import WebSocket

TOKEN_HEADER = "x-aid-token"
SESSION_PATH = "/api/session"
LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: http: https:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'self' blob: http: https:; "
    "frame-src 'self' blob: http: https:; "
    "base-uri 'self'; "
    "form-action 'self'"
)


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


def origin_allowed_for_host(origin: str, request_host: str) -> bool:
    if origin in ui_origins():
        return True
    parsed = urlparse(origin)
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if host not in LOOPBACK_HOSTS:
        return False
    origin_hostport = parsed.netloc.lower()
    return origin_hostport == (request_host or "").lower()


def origin_allowed(origin: str, request: Request) -> bool:
    return origin_allowed_for_host(origin, request.headers.get("host") or "")


def websocket_origin_allowed(websocket: WebSocket) -> bool:
    origin = websocket.headers.get("origin")
    if not origin:
        return True
    return origin_allowed_for_host(origin, websocket.headers.get("host") or "")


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
        if scope["type"] == "websocket":
            if self._deny_websocket(scope):
                await send({"type": "websocket.close", "code": 4403})
                return
            await self.app(scope, receive, send)
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope, receive)
        denied = self._deny(request)
        if denied is not None:
            await denied(scope, receive, send)
            return
        await self.app(scope, receive, send)

    def _deny_websocket(self, scope: Scope) -> bool:
        headers = {key.decode("latin1"): value.decode("latin1") for key, value in scope.get("headers") or []}
        host = headers.get("host") or ""
        if host and not host_allowed(host):
            return True
        origin = headers.get("origin")
        if origin and not origin_allowed_for_host(origin, host):
            return True
        query = (scope.get("query_string") or b"").decode("latin1")
        if "token=" in query:
            return True
        return False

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


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: dict) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
            await send(message)

        await self.app(scope, receive, send_with_headers)
