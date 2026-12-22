#!/usr/bin/env python3
"""Publish .vmodel records. The only writer of registries, graph and baselines.

Usage:
  python3 vmodel_publish.py .vmodel [--code DIR] [--bootstrap] [proposal.json ...]
"""
import datetime
import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_common import (  # noqa: E402
    EDGE_TYPES, EVD_OUTCOMES, ID_RE, KINDS, TST_LEVELS, load, project_of,
    write_checksum,
)
from vmodel_lint import lint  # noqa: E402
from vmodel_vview import sync_coded_in_edges, write_vview  # noqa: E402

FALLBACK_OWNERS = {
    "USR": "req-guardian",
    "REQ": "req-guardian",
    "FNC": "functional-specs",
    "API": "functional-specs",
    "CMP": "system-designer",
    "INT": "system-designer",
    "UNT": "unit-designer",
    "TST": "test-master",
    "EVD": "last-boss",
    "RSH": "researcher",
    "STD": "researcher",
    "VOC": "researcher",
    "TOL": "tools-manager",
}
OWNERS = dict(FALLBACK_OWNERS)
OUTPUT_KIND = {
    "USR": "USR",
    "REQ": "REQ",
    "FNC": "FNC",
    "API": "API",
    "CMP": "CMP",
    "INT": "INT",
    "UNT": "UNT",
    "TST": "TST",
    "EVD": "EVD",
    "RSH": "RSH",
    "STD": "STD",
    "VOC": "VOC",
    "TOL": "TOL",
    "published records": None,
    "board": None,
    "code": None,
    "UI": None,
}
DECISION_KINDS = {"USR", "REQ", "FNC", "API", "CMP", "INT", "UNT", "TOL"}
PASS_STATUSES = {"passed", "verified", "accepted"}


def plugin_dir():
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def parse_outputs_table(text):
    rows = []
    in_table = False
    for line in text.splitlines():
        if line.startswith("## "):
            in_table = line.strip() == "## Outputs"
            continue
        if not in_table or not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 2:
            continue
        if cells[0].lower() == "output" or set(cells[0]) <= set("-:"):
            continue
        rows.append((cells[0], cells[1]))
    return rows


def load_owners(product_root=None):
    owners = dict(FALLBACK_OWNERS)
    folders = [os.path.join(plugin_dir(), "contracts", "teams")]
    if product_root:
        folders.append(os.path.join(product_root, ".aid", "teams"))
    found = False
    for base in folders:
        if not os.path.isdir(base):
            continue
        for name in sorted(os.listdir(base)):
            path = os.path.join(base, name, "TeamRules.md")
            if not os.path.isfile(path):
                continue
            with open(path, encoding="utf-8") as f:
                text = f.read()
            for output, maker in parse_outputs_table(text):
                kind = OUTPUT_KIND.get(output, output if output in FALLBACK_OWNERS else None)
                if not kind:
                    continue
                owners[kind] = maker.split(",")[0].strip()
                found = True
    if not found:
        return dict(FALLBACK_OWNERS)
    return owners


def impacted_ids(edges, changed):
    changed = set(changed or [])
    hit = set()
    for edge in edges:
        src, dst = edge.get("from"), edge.get("to")
        if src in changed and dst:
            hit.add(dst)
        if dst in changed and src:
            hit.add(src)
    return sorted(hit - changed)


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def dump_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def bootstrap(root, projects=None):
    os.makedirs(os.path.join(root, "registries"), exist_ok=True)
    os.makedirs(os.path.join(root, "graph"), exist_ok=True)
    os.makedirs(os.path.join(root, "proposals", "processed"), exist_ok=True)
    os.makedirs(os.path.join(root, "baselines"), exist_ok=True)
    os.makedirs(os.path.join(root, "lint"), exist_ok=True)
    os.makedirs(os.path.join(root, "docs"), exist_ok=True)
    for kind in KINDS:
        path = os.path.join(root, "registries", kind.lower() + ".json")
        if not os.path.exists(path):
            dump_json(path, {})
    epath = os.path.join(root, "graph", "edges.json")
    if not os.path.exists(epath):
        dump_json(epath, [])
    mpath = os.path.join(root, "graph", "meta.json")
    if not os.path.exists(mpath):
        dump_json(mpath, {
            "graph_version": 0,
            "projects": list(projects or []),
            "source_commit": None,
            "updated_at": now_iso(),
        })
    write_checksum(root)


def next_number(nodes, kind, project):
    highest = 0
    prefix = "%s-%s-" % (kind, project)
    for nid in nodes:
        if not nid.startswith(prefix):
            continue
        m = ID_RE.match(nid)
        if m:
            highest = max(highest, int(m.group(3)))
    return highest + 1


def proposal_paths(root, extra):
    paths = []
    for p in extra:
        paths.append(p)
    pdir = os.path.join(root, "proposals")
    if os.path.isdir(pdir):
        for name in sorted(os.listdir(pdir)):
            if name.endswith(".json"):
                paths.append(os.path.join(pdir, name))
    seen = set()
    out = []
    for p in paths:
        ap = os.path.abspath(p)
        if ap in seen:
            continue
        seen.add(ap)
        out.append(p)
    return out


def load_proposal(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError("proposal is not an object")
    return data


def edge_key(e):
    return (e.get("from"), e.get("to"), e.get("type"))


def node_project_ok(nid, node):
    m = ID_RE.match(nid or "")
    if not m:
        return False
    if node.get("id") and node.get("id") != nid:
        return False
    if node.get("kind") and node.get("kind") != m.group(1):
        return False
    if node.get("project") and node.get("project") != m.group(2):
        return False
    return True


def decision_ok(proposal, kind, action):
    if action == "retire":
        return True, None
    if kind not in DECISION_KINDS:
        return True, None
    dec = proposal.get("decision")
    if not isinstance(dec, dict):
        return False, "create/amend needs a decision"
    options = dec.get("options") or []
    if not isinstance(options, list) or len(options) < 2:
        return False, "decision needs at least two options"
    return True, None


def effort_ok(node, kind, action):
    if action == "retire" or kind not in ("USR", "REQ"):
        return True, None
    effort = node.get("effort")
    if not isinstance(effort, dict) or not effort.get("lane"):
        return False, "USR/REQ needs effort"
    return True, None


def check_edges(edges, nodes, batch_ids):
    known = set(nodes) | set(batch_ids)
    for e in edges:
        if e.get("type") not in EDGE_TYPES:
            return "unknown edge type %r" % e.get("type")
        src, dst = e.get("from"), e.get("to")
        if e.get("type") == "coded_in":
            if src not in known:
                return "coded_in from %s missing" % src
            if not dst:
                return "coded_in missing file path"
            continue
        if src not in known or dst not in known:
            return "edge endpoint missing"
        if project_of(src) != project_of(dst):
            return "cross-project edge"
        if e.get("type") == "uses":
            tgt = nodes.get(dst)
            if not tgt or tgt.get("kind") != "TOL":
                return "uses edge must point at a TOL"
    return None


def apply_status_from_evidence(nodes, edges):
    for nid, node in list(nodes.items()):
        if node.get("kind") != "TST" or node.get("status") == "retired":
            continue
        outcomes = []
        for eid in [e["from"] for e in edges if e.get("to") == nid and e.get("type") == "evidences"]:
            evd = nodes.get(eid) or {}
            if evd.get("kind") == "EVD":
                outcomes.append(evd.get("outcome"))
        if "fail" in outcomes:
            node["status"] = "failed"
        elif "pass" in outcomes:
            node["status"] = "passed"
        elif node.get("status") in PASS_STATUSES:
            node["status"] = "not_run"


def validate_proposal(proposal, nodes, edges, batch_nodes, reserved_ids):
    action = proposal.get("action")
    kind = proposal.get("kind")
    nid = proposal.get("id")
    author = proposal.get("proposed_by")
    if action not in ("create", "amend", "retire"):
        return "unknown action"
    if kind not in KINDS:
        return "unknown kind"
    link_edit = bool(proposal.get("link_edit"))
    if link_edit:
        if action != "amend":
            return "link edit must amend"
        if not author:
            return "proposed_by required"
    elif OWNERS.get(kind) != author:
        return "author %s does not own %s" % (author, kind)
    m = ID_RE.match(nid or "")
    if not m or m.group(1) != kind:
        return "id does not match {KIND}-{PROJECT}-NNN"
    project = m.group(2)
    new_full = proposal.get("new_full") or {}
    if action != "retire":
        if not node_project_ok(nid, new_full):
            return "new_full id/kind/project mismatch"
        new_full = dict(new_full)
        new_full["id"] = nid
        new_full["kind"] = kind
        new_full["project"] = project
    live = nodes.get(nid) or batch_nodes.get(nid)
    if action == "create":
        if nid in nodes or nid in reserved_ids:
            return "id already used"
        expect = next_number(dict(list(nodes.items()) + list(batch_nodes.items())), kind, project)
        if int(m.group(3)) != expect:
            return "id is not the next free number"
        if kind == "TST" and (new_full.get("status") or "not_run") != "not_run":
            return "new TST status must be not_run"
        if kind == "TST" and new_full.get("level") not in TST_LEVELS:
            return "TST needs a level"
        if kind == "EVD" and new_full.get("outcome") not in EVD_OUTCOMES:
            return "EVD outcome must be pass or fail"
        ok, err = effort_ok(new_full, kind, action)
        if not ok:
            return err
        ok, err = decision_ok(proposal, kind, action)
        if not ok:
            return err
        if new_full.get("status") in PASS_STATUSES:
            return "cannot publish a pass without passing evidence"
    elif action in ("amend", "retire"):
        if not live:
            return "amend/retire target is not published"
        if live.get("status") == "retired" and action == "amend":
            return "retired id cannot be amended"
        if proposal.get("base_version") != live.get("version"):
            return "base_version does not match live version"
        previous = proposal.get("previous")
        if previous != live:
            return "previous does not match the live node"
        if action == "amend" and proposal.get("link_edit"):
            pass
        elif action == "amend":
            if kind == "TST" and new_full.get("level") not in TST_LEVELS:
                return "TST needs a level"
            if kind == "EVD" and new_full.get("outcome") not in EVD_OUTCOMES:
                return "EVD outcome must be pass or fail"
            ok, err = effort_ok(new_full, kind, action)
            if not ok:
                return err
            ok, err = decision_ok(proposal, kind, action)
            if not ok:
                return err
            if kind == "TST" and new_full.get("status") in PASS_STATUSES:
                merged_nodes = dict(nodes)
                merged_nodes.update(batch_nodes)
                merged_edges = list(edges) + list(proposal.get("edges_add") or [])
                passing = False
                for e in merged_edges:
                    if e.get("to") == nid and e.get("type") == "evidences":
                        evd = merged_nodes.get(e.get("from")) or {}
                        if evd.get("outcome") == "pass":
                            passing = True
                if not passing:
                    return "cannot mark passed without EVD outcome pass"
    add = proposal.get("edges_add") or []
    batch_ids = set(batch_nodes) | {nid}
    err = check_edges(add, dict(list(nodes.items()) + list(batch_nodes.items())), batch_ids)
    if err:
        return err
    return None


def write_registries(root, nodes):
    by = {k: {} for k in KINDS}
    for nid, node in nodes.items():
        by[node["kind"]][nid] = node
    for kind in KINDS:
        dump_json(os.path.join(root, "registries", kind.lower() + ".json"), by[kind])


def write_baseline(root, version, accepted, refused):
    day = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    path = os.path.join(root, "baselines", "%s-g%s.md" % (day, version))
    lines = ["# Baseline g%s" % version, ""]
    lines.append("## Added")
    for item in accepted:
        if item["action"] == "create":
            lines.append("- %s by %s" % (item["id"], item["proposed_by"]))
    lines.append("")
    lines.append("## Amended")
    for item in accepted:
        if item["action"] == "amend":
            lines.append("- %s by %s" % (item["id"], item["proposed_by"]))
            lines.append("  previous: %s" % json.dumps(item.get("previous"), sort_keys=True))
            lines.append("  new: %s" % json.dumps(item.get("new_full"), sort_keys=True))
    lines.append("")
    lines.append("## Retired")
    for item in accepted:
        if item["action"] == "retire":
            lines.append("- %s by %s" % (item["id"], item["proposed_by"]))
    lines.append("")
    lines.append("## Refused")
    for item in refused:
        lines.append("- %s: %s" % (item.get("id") or item.get("path"), item.get("reason")))
    lines.append("")
    lines.append("## Decisions")
    for item in accepted:
        dec = item.get("decision")
        if not dec:
            continue
        lines.append("- %s: %s" % (item["id"], dec.get("chosen") or ""))
        lines.append("  reason: %s" % (dec.get("reason") or ""))
        lines.append("  rejected: %s" % json.dumps(dec.get("rejected") or []))
        lines.append("  predicted: %s" % (dec.get("predicted") or ""))
        lines.append("  check: %s" % (dec.get("check") or ""))
        effort = (item.get("new_full") or {}).get("effort") or (dec.get("effort") if isinstance(dec, dict) else None)
        if effort:
            lines.append("  effort: %s" % json.dumps(effort, sort_keys=True))
    empty = []
    for item in accepted:
        extra = item.get("empty_test_levels")
        if extra:
            empty.append((item["id"], extra))
    if empty:
        lines.append("")
        lines.append("## Empty test levels")
        for nid, extra in empty:
            lines.append("- %s: %s" % (nid, json.dumps(extra)))
    lines.append("")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    return path


def publish(root, code_dir=None, extras=None, do_bootstrap=False):
    global OWNERS
    product_root = os.path.dirname(os.path.abspath(root))
    OWNERS = load_owners(product_root)
    if do_bootstrap or not os.path.isdir(root):
        bootstrap(root)
    elif not os.path.exists(os.path.join(root, "graph", "meta.json")):
        bootstrap(root)
    nodes, edges, meta = load(root)
    edges = [dict(e) for e in edges]
    paths = proposal_paths(root, extras or [])
    accepted = []
    refused = []
    batch_nodes = {}
    reserved = set()
    pending_edges_add = []
    pending_edges_remove = []
    processed_files = []

    loaded = []
    for path in paths:
        try:
            loaded.append((path, load_proposal(path), None))
        except (OSError, ValueError, json.JSONDecodeError) as e:
            refused.append({"path": path, "id": None, "reason": str(e)})

    pending = list(loaded)
    while pending:
        progressed = False
        still = []
        for path, proposal, _ in pending:
            reason = validate_proposal(proposal, nodes, edges, batch_nodes, reserved)
            if reason:
                still.append((path, proposal, reason))
                continue
            action = proposal["action"]
            nid = proposal["id"]
            kind = proposal["kind"]
            if action == "create":
                node = dict(proposal.get("new_full") or {})
                node["id"] = nid
                node["kind"] = kind
                node["project"] = project_of(nid)
                node.setdefault("version", 1)
                node.setdefault("status", "not_run" if kind == "TST" else "published")
                node.setdefault("created_at", now_iso())
                node["updated_at"] = now_iso()
                node["proposed_by"] = proposal.get("proposed_by")
                batch_nodes[nid] = node
                reserved.add(nid)
            elif action == "amend":
                live = dict(nodes.get(nid) or batch_nodes.get(nid))
                node = dict(proposal.get("new_full") or {})
                node["id"] = nid
                node["kind"] = kind
                node["project"] = project_of(nid)
                node["version"] = int(live.get("version") or 1) + 1
                node.setdefault("created_at", live.get("created_at") or now_iso())
                node["updated_at"] = now_iso()
                node["proposed_by"] = proposal.get("proposed_by")
                batch_nodes[nid] = node
                reserved.add(nid)
            else:
                live = dict(nodes.get(nid) or batch_nodes.get(nid))
                live["status"] = "retired"
                live["version"] = int(live.get("version") or 1) + 1
                live["updated_at"] = now_iso()
                batch_nodes[nid] = live
                reserved.add(nid)
            pending_edges_add.extend(proposal.get("edges_add") or [])
            pending_edges_remove.extend(proposal.get("edges_remove") or [])
            accepted.append(proposal)
            processed_files.append(path)
            progressed = True
        if not progressed:
            for path, proposal, reason in still:
                refused.append({
                    "path": path,
                    "id": proposal.get("id"),
                    "reason": reason,
                    "proposed_by": proposal.get("proposed_by"),
                })
                processed_files.append(path)
            break
        pending = still

    nodes.update(batch_nodes)
    remove_keys = {edge_key(e) for e in pending_edges_remove}
    kept = []
    seen = set()
    for e in edges:
        key = edge_key(e)
        if key in remove_keys or key in seen:
            continue
        seen.add(key)
        kept.append({"from": e.get("from"), "to": e.get("to"), "type": e.get("type")})
    for e in pending_edges_add:
        key = edge_key(e)
        if key in seen:
            continue
        seen.add(key)
        kept.append({"from": e.get("from"), "to": e.get("to"), "type": e.get("type")})
    edges = kept
    apply_status_from_evidence(nodes, edges)

    for nid, node in nodes.items():
        if node.get("kind") == "TST" and node.get("status") in PASS_STATUSES:
            if not any(
                (nodes.get(e["from"]) or {}).get("outcome") == "pass"
                for e in edges if e.get("to") == nid and e.get("type") == "evidences"
            ):
                node["status"] = "not_run"

    projects = sorted({n.get("project") for n in nodes.values() if n.get("project")})
    meta = dict(meta)
    if accepted:
        meta["graph_version"] = int(meta.get("graph_version") or 0) + 1
    else:
        meta["graph_version"] = int(meta.get("graph_version") or 0)
    meta["projects"] = projects or meta.get("projects") or []
    meta["updated_at"] = now_iso()

    write_registries(root, nodes)
    dump_json(os.path.join(root, "graph", "edges.json"), edges)
    dump_json(os.path.join(root, "graph", "meta.json"), meta)
    if code_dir:
        synced = sync_coded_in_edges(root, code_dir)
        old = {(e.get("from"), e.get("to"), e.get("type")) for e in edges}
        new = {(e.get("from"), e.get("to"), e.get("type")) for e in synced}
        if old != new:
            edges = synced
            if not accepted:
                meta["graph_version"] = int(meta.get("graph_version") or 0) + 1
            dump_json(os.path.join(root, "graph", "edges.json"), edges)
            dump_json(os.path.join(root, "graph", "meta.json"), meta)
        nodes, edges, meta = load(root)
    write_checksum(root)

    lint_res = lint(root)
    os.makedirs(os.path.join(root, "lint"), exist_ok=True)
    dump_json(os.path.join(root, "lint", "latest.json"), {
        "total": lint_res["total"],
        "by_category": lint_res["by_category"],
        "flags": lint_res["flags"],
    })
    vview_path = None
    try:
        vview_path, _ = write_vview(root, code_dir)
    except SystemExit:
        vview_path = None

    baseline = None
    if accepted or refused:
        baseline = write_baseline(root, meta.get("graph_version"), accepted, refused)

    processed_dir = os.path.join(root, "proposals", "processed")
    os.makedirs(processed_dir, exist_ok=True)
    for path in processed_files:
        if not os.path.isfile(path):
            continue
        dest = os.path.join(processed_dir, os.path.basename(path))
        if os.path.abspath(path) != os.path.abspath(dest):
            if os.path.exists(dest):
                dest = os.path.join(processed_dir, now_iso().replace(":", "") + "-" + os.path.basename(path))
            shutil.move(path, dest)

    report = {
        "accepted": [p.get("id") for p in accepted],
        "refused": refused,
        "graph_version": meta.get("graph_version"),
        "checksum": read_checksum_safe(root),
        "lint_total": lint_res["total"],
        "lint_flags": lint_res["flags"],
        "baseline": baseline,
        "v_view": vview_path,
        "impact": impacted_ids(edges, [p.get("id") for p in accepted]),
    }
    return report


def read_checksum_safe(root):
    path = os.path.join(root, "graph", "checksum.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f).get("sha256")


def parse_args(argv):
    root = None
    code_dir = None
    bootstrap_flag = False
    extras = []
    i = 1
    while i < len(argv):
        a = argv[i]
        if a == "--code":
            i += 1
            if i >= len(argv):
                print("error: --code needs a directory", file=sys.stderr)
                sys.exit(2)
            code_dir = argv[i]
        elif a == "--bootstrap":
            bootstrap_flag = True
        elif a.startswith("-"):
            print("unknown option: %s" % a, file=sys.stderr)
            sys.exit(2)
        elif root is None:
            root = a
        else:
            extras.append(a)
        i += 1
    return root, code_dir, bootstrap_flag, extras


def main():
    root, code_dir, bootstrap_flag, extras = parse_args(sys.argv)
    if not root:
        print(__doc__)
        return 2
    report = publish(root, code_dir=code_dir, extras=extras, do_bootstrap=bootstrap_flag)
    print(json.dumps(report, indent=2))
    if report["lint_total"] == 0:
        print("Lint: no flags.")
    else:
        print("Lint: %d flag(s)" % report["lint_total"])
        for fl in report["lint_flags"]:
            print("  [%s] %s: %s" % (fl["category"], fl["id"], fl["message"]))
    if report.get("v_view"):
        print(report["v_view"])
    impact = report.get("impact") or []
    if impact:
        print("Impact: %s" % ", ".join(impact))
    else:
        print("Impact: none")
    return 0 if not report["refused"] else 1


if __name__ == "__main__":
    sys.exit(main())
