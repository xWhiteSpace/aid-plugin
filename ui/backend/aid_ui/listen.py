from __future__ import annotations

import os
import socket
from typing import Iterable

LOOPBACK_BIND = frozenset({"localhost", "127.0.0.1", "::1"})


def host_is_loopback(host: str) -> bool:
    value = (host or "").strip().lower()
    if value.startswith("[") and value.endswith("]"):
        value = value[1:-1]
    if value.count(":") == 1 and not value.startswith(":"):
        value = value.split(":", 1)[0]
    return value in LOOPBACK_BIND


def loopback_hosts() -> list[str]:
    override = (os.environ.get("AID_UI_HOST") or "").strip()
    if override:
        if not host_is_loopback(override):
            raise OSError("AID_UI_HOST must be loopback")
        host = override[1:-1] if override.startswith("[") and override.endswith("]") else override
        return [host]
    return ["127.0.0.1", "::1"]


def bind_loopback(port: int, hosts: Iterable[str] | None = None) -> list[socket.socket]:
    socks: list[socket.socket] = []
    for host in list(hosts if hosts is not None else loopback_hosts()):
        family = socket.AF_INET6 if ":" in host else socket.AF_INET
        address: tuple = (host, port, 0, 0) if family == socket.AF_INET6 else (host, port)
        sock = socket.socket(family, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if family == socket.AF_INET6:
            sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        try:
            sock.bind(address)
            sock.listen(2048)
            sock.set_inheritable(True)
            socks.append(sock)
        except OSError:
            sock.close()
    if not socks:
        raise OSError("could not bind loopback on %s" % (list(hosts) if hosts is not None else loopback_hosts(),))
    return socks


def run_uvicorn(app: str, port: int) -> None:
    from uvicorn import Config, Server
    hosts = loopback_hosts()
    config = Config(app, host=hosts[0], port=port, log_level="info")
    server = Server(config)
    sockets = bind_loopback(port, hosts)
    server.run(sockets=sockets)
