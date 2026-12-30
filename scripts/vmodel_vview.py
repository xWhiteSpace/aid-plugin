#!/usr/bin/env python3
"""Build an offline V-model debug view from a .vmodel/ SSOT tree.

Usage: python3 vmodel_vview.py .vmodel [--code <dir>] [--out path] [--serve] [--port N]
Default out: .vmodel/docs/v-view.html

--serve writes the page, then keeps a local server in this terminal and prints
http://127.0.0.1:<port>/v-view.html. Paste that URL into Safari. Leave the
terminal running. The page is still one file; the server is only how you open it.
"""
import functools
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_common import load  # noqa: E402
from vmodel_lint import collect_traces, lint, scan_code  # noqa: E402


def merge_unt_traces(traces):
    seen = set()
    out = []
    for t in traces:
        key = (t.get("file"), t.get("id"))
        if key in seen:
            continue
        seen.add(key)
        out.append(t)
    return out


def sync_coded_in_edges(root, code_dir):
    nodes, edges, meta = load(root)
    traces = merge_unt_traces(
        [t for t in collect_traces(code_dir) if t.get("kind") == "UNT"]
    ) if code_dir else []
    keep = []
    seen = set()
    for e in edges:
        if e.get("type") == "coded_in":
            continue
        key = (e.get("from"), e.get("to"), e.get("type"))
        if key in seen:
            continue
        seen.add(key)
        keep.append({"from": e.get("from"), "to": e.get("to"), "type": e.get("type")})
    for t in traces:
        if t.get("id") not in nodes:
            continue
        key = (t["id"], t["file"], "coded_in")
        if key in seen:
            continue
        seen.add(key)
        keep.append({"from": t["id"], "to": t["file"], "type": "coded_in"})
    old = {(e.get("from"), e.get("to"), e.get("type")) for e in edges}
    new = {(e["from"], e["to"], e["type"]) for e in keep}
    if old != new:
        epath = os.path.join(root, "graph", "edges.json")
        with open(epath, "w", encoding="utf-8") as f:
            json.dump(keep, f, indent=2)
            f.write("\n")
        meta["graph_version"] = int(meta.get("graph_version") or 0) + 1
        mpath = os.path.join(root, "graph", "meta.json")
        with open(mpath, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2)
            f.write("\n")
    return sum(1 for e in keep if e["type"] == "coded_in")

NODE_KEEP = (
    "id", "kind", "project", "title", "statement", "status", "level", "cases",
    "source_files", "acceptance", "who", "why", "from_cmp", "to_cmp",
    "carries_api", "implements_fnc", "rule", "inputs", "outputs", "fields",
    "slot", "tool", "priority", "type", "domain",
)
TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vview_page.html")


def slim_node(n):
    out = {}
    for k in NODE_KEEP:
        if k in n and n[k] not in (None, "", [], {}):
            out[k] = n[k]
    out.setdefault("id", n.get("id"))
    out.setdefault("kind", n.get("kind"))
    out.setdefault("project", n.get("project"))
    out.setdefault("title", n.get("title") or n.get("id"))
    out.setdefault("status", n.get("status") or "published")
    return out


def payload(root, code_dir=None):
    nodes, edges, meta = load(root)
    lint_res = lint(root)
    flags = list(lint_res.get("flags") or [])
    if code_dir is not None:
        flags.extend(scan_code(code_dir, nodes))
    all_traces = collect_traces(code_dir) if code_dir else []
    traces = merge_unt_traces([t for t in all_traces if t.get("kind") == "UNT"])
    test_traces = [t for t in all_traces if t.get("kind") == "TST"]
    projects = meta.get("projects") or sorted({
        n.get("project") for n in nodes.values() if n.get("project")
    })
    return {
        "meta": {
            "graph_version": meta.get("graph_version"),
            "source_commit": meta.get("source_commit"),
            "updated_at": meta.get("updated_at"),
            "projects": projects,
        },
        "projects": projects,
        "nodes": {nid: slim_node(n) for nid, n in nodes.items()},
        "edges": [{"from": e.get("from"), "to": e.get("to"), "type": e.get("type")}
                  for e in edges],
        "traces": traces,
        "test_traces": test_traces,
        "lint": [{"category": f.get("category"), "id": f.get("id"),
                  "message": f.get("message")} for f in flags],
    }


def write_vview(root, code_dir=None, out=None):
    if not os.path.isfile(TEMPLATE):
        raise SystemExit("missing template: %s" % TEMPLATE)
    with open(TEMPLATE, encoding="utf-8") as f:
        page = f.read()
    if code_dir:
        sync_coded_in_edges(root, code_dir)
    data = payload(root, code_dir)
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    blob = blob.replace("<", "\\u003c").replace(">", "\\u003e")
    html = page.replace("__DATA__", blob)
    if not out:
        out = os.path.join(root, "docs", "v-view.html")
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    return out, {
        "nodes": len(data["nodes"]),
        "edges": len(data["edges"]),
        "traces": len(data["traces"]),
        "test_traces": len(data.get("test_traces") or []),
        "lint": len(data["lint"]),
        "projects": data["projects"],
    }


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return


def serve_page(path, port=8765):
    """Bind 127.0.0.1 and serve the directory that holds path. Returns (httpd, url)."""
    directory = os.path.dirname(os.path.abspath(path))
    name = os.path.basename(path)
    handler = functools.partial(_QuietHandler, directory=directory)
    if port == 0:
        candidates = [0]
    else:
        candidates = [port + i for i in range(20)]
    httpd = None
    last_err = None
    for candidate in candidates:
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", candidate), handler)
            break
        except OSError as err:
            last_err = err
    if httpd is None:
        raise SystemExit("could not bind 127.0.0.1: %s" % last_err)
    host, bound = httpd.server_address
    url = "http://%s:%s/%s" % (host, bound, name)
    return httpd, url


def parse_args(argv):
    root = None
    code_dir = None
    out = None
    serve = False
    port = 8765
    i = 1
    while i < len(argv):
        a = argv[i]
        if a == "--code":
            i += 1
            if i >= len(argv):
                print("error: --code needs a directory", file=sys.stderr)
                sys.exit(2)
            code_dir = argv[i]
        elif a == "--out":
            i += 1
            if i >= len(argv):
                print("error: --out needs a path", file=sys.stderr)
                sys.exit(2)
            out = argv[i]
        elif a == "--serve":
            serve = True
        elif a == "--port":
            i += 1
            if i >= len(argv):
                print("error: --port needs a number", file=sys.stderr)
                sys.exit(2)
            try:
                port = int(argv[i])
            except ValueError:
                print("error: --port needs a number", file=sys.stderr)
                sys.exit(2)
            if port < 0 or port > 65535:
                print("error: --port out of range", file=sys.stderr)
                sys.exit(2)
        elif a.startswith("-"):
            print("unknown option: %s" % a, file=sys.stderr)
            sys.exit(2)
        else:
            root = a
        i += 1
    return root, code_dir, out, serve, port


def main():
    root, code_dir, out, serve, port = parse_args(sys.argv)
    if not root:
        print(__doc__)
        return 2
    path, summary = write_vview(root, code_dir, out)
    info = {"v_view": path, **summary}
    if serve:
        httpd, url = serve_page(path, port)
        info["serve"] = url
        print(json.dumps(info, indent=2), flush=True)
        print("Paste into Safari: %s" % url, flush=True)
        print("Leave this terminal running.", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            httpd.server_close()
            return 0
    print(json.dumps(info, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
