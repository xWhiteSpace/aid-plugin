#!/usr/bin/env python3
import json
import os
import re
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PLUGIN_DIR = os.path.dirname(SCRIPT_DIR)
sys.path.insert(0, SCRIPT_DIR)

import aid_index  # noqa: E402
from vmodel_common import ID_RE, load as load_vmodel  # noqa: E402

TEAM_STRUCTURE = frozenset({"leads", "member_of", "reports_to"})
CANNOT_HIDE = TEAM_STRUCTURE | frozenset({"in_stage", "blocks", "evidences"})
WORKED_OUT = frozenset({"derived", "code"})
LIMIT_RE = re.compile(r"^(?:(\d+)\.\.(\d+|\*)|(\d+))$")
CUSTOM_ID = re.compile(r"^x:[a-z0-9][a-z0-9._-]*$")


class LinkError(Exception):
    pass


def user_name(explicit=None):
    if explicit:
        return str(explicit)
    env = (os.environ.get("AID_USER") or "").strip()
    if env:
        return env
    try:
        out = subprocess.check_output(
            ["git", "config", "user.name"],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        name = (out or "").strip()
        if name:
            return name
    except (OSError, subprocess.CalledProcessError):
        pass
    return "user"


def parse_limit(text):
    raw = str(text or "0..*")
    match = LIMIT_RE.match(raw)
    if not match:
        return 0, None
    if match.group(3) is not None:
        n = int(match.group(3))
        return n, n
    low = int(match.group(1))
    high = None if match.group(2) == "*" else int(match.group(2))
    return low, high


def parse_json_list(raw):
    if isinstance(raw, list):
        return raw
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except ValueError:
        return []
    return data if isinstance(data, list) else []


def record_raw(item_id):
    if item_id and str(item_id).startswith("record:"):
        return str(item_id)[7:]
    return str(item_id or "")


def project_of_item(item):
    if not item:
        return None
    raw = record_raw(item.get("id"))
    match = ID_RE.match(raw)
    if match:
        return match.group(2)
    data = item.get("data")
    if isinstance(data, str):
        data = aid_index.parse_item_data(data)
    if isinstance(data, dict) and data.get("project"):
        return data.get("project")
    return None


def load_graph(root, plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    root = aid_index.product_root(root)
    aid_index.build_index(root, plugin_dir, root)
    conn = aid_index.connect_index(root)
    try:
        items = [dict(row) for row in conn.execute(
            "SELECT id, type, title, status, stage, team, data FROM item"
        )]
        links = [dict(row) for row in conn.execute(
            "SELECT from_id, type, to_id, origin, state, hidden FROM link"
        )]
        types = [dict(row) for row in conn.execute(
            "SELECT id, label, reverse, from_types, to_types, out_limit, in_limit, flow, loops, store, can_hide, look FROM link_type"
        )]
    finally:
        conn.close()
    for item in items:
        item["data"] = aid_index.parse_item_data(item.get("data"))
    type_map = {}
    for spec in types:
        spec["from"] = parse_json_list(spec.get("from_types"))
        spec["to"] = parse_json_list(spec.get("to_types"))
        spec["look"] = aid_index.parse_item_data(spec.get("look"))
        type_map[spec["id"]] = spec
    return {
        "root": root,
        "plugin_dir": plugin_dir,
        "items": {row["id"]: row for row in items},
        "links": links,
        "types": type_map,
    }


def type_allows_item(spec, ends, item):
    if not spec or not item:
        return False
    return aid_index.type_allows(spec, ends, item.get("id"), item.get("type"))


def stored_ends(spec, a, b, items):
    left = items.get(a)
    right = items.get(b)
    if type_allows_item(spec, spec.get("from"), left) and type_allows_item(spec, spec.get("to"), right):
        return a, b
    if type_allows_item(spec, spec.get("from"), right) and type_allows_item(spec, spec.get("to"), left):
        return b, a
    return None


def can_reverse(spec, link, items):
    if not spec or not link:
        return False
    swapped = stored_ends(spec, link.get("to_id"), link.get("from_id"), items)
    if not swapped:
        return False
    return swapped == (link.get("to_id"), link.get("from_id"))


def link_key(frm, typ, to):
    return (frm, typ, to)


def find_link(links, frm, typ, to):
    for row in links:
        if row.get("from_id") == frm and row.get("type") == typ and row.get("to_id") == to:
            return row
    return None


def count_out(links, frm, typ, skip=None):
    n = 0
    for row in links:
        if skip and link_key(row.get("from_id"), row.get("type"), row.get("to_id")) == skip:
            continue
        if row.get("from_id") == frm and row.get("type") == typ:
            n += 1
    return n


def count_in(links, to, typ, skip=None):
    n = 0
    for row in links:
        if skip and link_key(row.get("from_id"), row.get("type"), row.get("to_id")) == skip:
            continue
        if row.get("to_id") == to and row.get("type") == typ:
            n += 1
    return n


def circle_path(links, typ, frm, to, skip=None):
    adj = {}
    for row in links:
        if row.get("type") != typ:
            continue
        if skip and link_key(row.get("from_id"), row.get("type"), row.get("to_id")) == skip:
            continue
        adj.setdefault(row.get("from_id"), []).append(row.get("to_id"))
    adj.setdefault(frm, []).append(to)
    stack = [(to, [frm, to])]
    seen = set()
    while stack:
        node, path = stack.pop()
        if node == frm:
            return path
        if node in seen:
            continue
        seen.add(node)
        for nxt in adj.get(node) or []:
            stack.append((nxt, path + [nxt]))
    return None


def hide_allowed(spec, typ):
    if typ in CANNOT_HIDE:
        return False
    if not spec:
        return False
    return bool(spec.get("can_hide"))


def delete_allowed(spec, link):
    if not spec or not link:
        return False
    store = spec.get("store")
    if store in WORKED_OUT:
        return False
    if store == "derived":
        return False
    origin = link.get("origin")
    if origin in ("default",) and store not in ("links", "github", "proposal", "hierarchy", "stages"):
        return False
    if store == "links":
        return origin == "user" or str(link.get("type") or "").startswith("x:") or link.get("type") in ("relates_to", "documents")
    return store in ("github", "proposal", "hierarchy", "stages", "links")


def check_create(graph, frm, typ, to, skip=None, links=None):
    items = graph["items"]
    types = graph["types"]
    links = graph["links"] if links is None else links
    spec = types.get(typ)
    if not spec:
        raise LinkError("type not allowed: %s" % typ)
    if typ == "blocks" and str(typ).startswith("x:"):
        raise LinkError("a custom type cannot make work wait")
    if str(typ).startswith("x:") and spec.get("store") != "links":
        raise LinkError("a custom type cannot make work wait")
    left = items.get(frm)
    right = items.get(to)
    if not left:
        raise LinkError("missing item: %s" % frm)
    if not right:
        raise LinkError("missing item: %s" % to)
    if frm == to:
        raise LinkError("duplicate: a link cannot join an item to itself")
    if not type_allows_item(spec, spec.get("from"), left) or not type_allows_item(spec, spec.get("to"), right):
        raise LinkError("type not allowed: %s cannot join %s to %s" % (typ, frm, to))
    if find_link(links, frm, typ, to) and not (skip and skip == link_key(frm, typ, to)):
        raise LinkError("duplicate: %s %s %s already exists" % (frm, typ, to))
    _low_out, high_out = parse_limit(spec.get("out_limit"))
    _low_in, high_in = parse_limit(spec.get("in_limit"))
    if high_out is not None and count_out(links, frm, typ, skip=skip) >= high_out:
        raise LinkError("limit: %s already has %s outgoing %s" % (frm, high_out, typ))
    if high_in is not None and count_in(links, to, typ, skip=skip) >= high_in:
        raise LinkError("limit: %s already has %s incoming %s" % (to, high_in, typ))
    if not spec.get("loops"):
        path = circle_path(links, typ, frm, to, skip=skip)
        if path:
            if typ == "blocks":
                shown = [p.replace("issue:", "#") for p in path]
                raise LinkError("circle: %s" % " blocks ".join(shown))
            raise LinkError("circle: %s" % " → ".join(path))
    proj_a = project_of_item(left)
    proj_b = project_of_item(right)
    if proj_a and proj_b and proj_a != proj_b:
        raise LinkError("link across projects: %s and %s" % (proj_a, proj_b))
    warning = None
    if typ == "blocks" and (right.get("status") or "") == "In progress":
        warning = "the waiting issue is already In progress"
    return warning


def apply_drafts(graph, drafts):
    links = [dict(row) for row in graph["links"]]
    writes = []
    warnings = []
    items = graph["items"]
    types = graph["types"]
    for draft in drafts or []:
        op = draft.get("op")
        frm = draft.get("from") or draft.get("from_id")
        typ = draft.get("type")
        to = draft.get("to") or draft.get("to_id")
        if op == "create":
            warning = check_create(graph, frm, typ, to, links=links)
            if warning:
                warnings.append(warning)
            spec = types[typ]
            links.append({
                "from_id": frm, "type": typ, "to_id": to,
                "origin": "user", "state": "draft", "hidden": 0,
            })
            writes.append(write_row("add", frm, typ, to, spec))
        elif op == "delete":
            link = find_link(links, frm, typ, to)
            spec = types.get(typ)
            if not link:
                raise LinkError("missing item: link %s %s %s" % (frm, typ, to))
            if not delete_allowed(spec, link):
                raise LinkError("worked-out link: only Hide is offered")
            links = [row for row in links if link_key(row.get("from_id"), row.get("type"), row.get("to_id")) != link_key(frm, typ, to)]
            writes.append(write_row("remove", frm, typ, to, spec))
        elif op == "hide":
            spec = types.get(typ)
            if not hide_allowed(spec, typ):
                raise LinkError("cannot hide %s" % typ)
            link = find_link(links, frm, typ, to)
            if not link:
                raise LinkError("missing item: link %s %s %s" % (frm, typ, to))
            link["hidden"] = 1
            writes.append({
                "action": "hide",
                "from": frm,
                "type": typ,
                "to": to,
                "where": ".aid/relationships.jsonl",
            })
        elif op == "show":
            link = find_link(links, frm, typ, to)
            if link:
                link["hidden"] = 0
            writes.append({
                "action": "show",
                "from": frm,
                "type": typ,
                "to": to,
                "where": ".aid/relationships.jsonl",
            })
        elif op == "retype":
            new_type = draft.get("new_type") or draft.get("newType")
            link = find_link(links, frm, typ, to)
            spec = types.get(typ)
            if not link:
                raise LinkError("missing item: link %s %s %s" % (frm, typ, to))
            if spec and spec.get("store") in WORKED_OUT:
                raise LinkError("worked-out link: only Hide is offered")
            links = [row for row in links if link_key(row.get("from_id"), row.get("type"), row.get("to_id")) != link_key(frm, typ, to)]
            ends = stored_ends(types.get(new_type) or {}, frm, to, items)
            if not ends:
                raise LinkError("type not allowed: %s cannot join %s to %s" % (new_type, frm, to))
            warning = check_create(graph, ends[0], new_type, ends[1], links=links)
            if warning:
                warnings.append(warning)
            new_spec = types[new_type]
            links.append({
                "from_id": ends[0], "type": new_type, "to_id": ends[1],
                "origin": "user", "state": "draft", "hidden": 0,
            })
            writes.append(write_row("remove", frm, typ, to, spec))
            writes.append(write_row("add", ends[0], new_type, ends[1], new_spec))
        elif op == "reverse":
            link = find_link(links, frm, typ, to)
            spec = types.get(typ)
            if not link:
                raise LinkError("missing item: link %s %s %s" % (frm, typ, to))
            if spec and spec.get("store") in WORKED_OUT:
                raise LinkError("worked-out link: only Hide is offered")
            if not can_reverse(spec, link, items):
                raise LinkError("reverse is not allowed for %s" % typ)
            links = [row for row in links if link_key(row.get("from_id"), row.get("type"), row.get("to_id")) != link_key(frm, typ, to)]
            warning = check_create(graph, to, typ, frm, links=links)
            if warning:
                warnings.append(warning)
            links.append({
                "from_id": to, "type": typ, "to_id": frm,
                "origin": "user", "state": "draft", "hidden": 0,
            })
            writes.append(write_row("remove", frm, typ, to, spec))
            writes.append(write_row("add", to, typ, frm, spec))
        elif op == "reconnect":
            new_from = draft.get("new_from") or draft.get("newFrom") or frm
            new_to = draft.get("new_to") or draft.get("newTo") or to
            link = find_link(links, frm, typ, to)
            spec = types.get(typ)
            if not link:
                raise LinkError("missing item: link %s %s %s" % (frm, typ, to))
            if spec and spec.get("store") in WORKED_OUT:
                raise LinkError("worked-out link: only Hide is offered")
            links = [row for row in links if link_key(row.get("from_id"), row.get("type"), row.get("to_id")) != link_key(frm, typ, to)]
            ends = stored_ends(spec, new_from, new_to, items)
            if not ends:
                raise LinkError("type not allowed: %s cannot join %s to %s" % (typ, new_from, new_to))
            warning = check_create(graph, ends[0], typ, ends[1], links=links)
            if warning:
                warnings.append(warning)
            links.append({
                "from_id": ends[0], "type": typ, "to_id": ends[1],
                "origin": "user", "state": "draft", "hidden": 0,
            })
            writes.append(write_row("remove", frm, typ, to, spec))
            writes.append(write_row("add", ends[0], typ, ends[1], spec))
        else:
            raise LinkError("unknown edit: %s" % op)
    return {"links": links, "writes": writes, "warnings": warnings}


def write_row(action, frm, typ, to, spec):
    store = (spec or {}).get("store") or "links"
    where = destination(store, frm, typ, to)
    return {
        "action": action,
        "from": frm,
        "type": typ,
        "to": to,
        "store": store,
        "where": where,
    }


def destination(store, frm, typ, to):
    if store == "links":
        return ".aid/relationships.jsonl"
    if store == "github":
        if typ == "blocks":
            return "GitHub blocked by on %s" % to
        if typ == "in_stage":
            return "GitHub label stage on %s" % frm
        if typ == "assigned_to":
            return "GitHub label team on %s" % frm
        if typ == "closes":
            return "GitHub pull request text on %s" % frm
        return "GitHub"
    if store == "proposal":
        return ".vmodel/proposals/"
    if store == "hierarchy":
        return ".aid/hierarchy.json"
    if store == "stages":
        return ".aid/EngineeringStage.md"
    if store == "code":
        return "trace tag in the code"
    return store


def preview_save(root, drafts, plugin_dir=None):
    graph = load_graph(root, plugin_dir)
    result = apply_drafts(graph, drafts)
    return {"writes": result["writes"], "warnings": result["warnings"]}


def check_draft(root, draft, existing=None, plugin_dir=None):
    graph = load_graph(root, plugin_dir)
    drafts = list(existing or []) + [draft]
    try:
        result = apply_drafts(graph, drafts)
    except LinkError as exc:
        return {"ok": False, "reason": str(exc)}
    return {"ok": True, "reason": None, "warnings": result["warnings"], "writes": result["writes"]}


def allowed_types(root, a, b, plugin_dir=None):
    graph = load_graph(root, plugin_dir)
    items = graph["items"]
    if a not in items:
        raise LinkError("missing item: %s" % a)
    if b not in items:
        raise LinkError("missing item: %s" % b)
    out = []
    for spec in graph["types"].values():
        store = spec.get("store")
        if store in ("derived", "code"):
            continue
        ends = stored_ends(spec, a, b, items)
        if not ends:
            continue
        try:
            check_create(graph, ends[0], spec["id"], ends[1])
        except LinkError:
            continue
        out.append({
            "id": spec["id"],
            "label": spec.get("label"),
            "from": ends[0],
            "to": ends[1],
            "store": store,
        })
    return out


def read_json(path, default):
    if not os.path.isfile(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data):
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def issue_num(item_id):
    text = str(item_id or "")
    if text.startswith("issue:"):
        text = text[6:]
    return text


def load_board(root):
    path = os.path.join(aid_index.vmodel_dir(root), "board.json")
    data = read_json(path, {})
    return data if isinstance(data, dict) else {}


def save_board(root, board):
    path = os.path.join(aid_index.vmodel_dir(root), "board.json")
    write_json(path, board)


def load_github(root):
    path = os.path.join(aid_index.aid_dir(root), "github.json")
    data = read_json(path, {"issues": [], "pulls": []})
    if not isinstance(data, dict):
        return {"issues": [], "pulls": []}
    data.setdefault("issues", [])
    data.setdefault("pulls", [])
    return data


def save_github(root, snap):
    path = os.path.join(aid_index.aid_dir(root), "github.json")
    write_json(path, snap)


def github_issue(snap, number):
    for issue in snap.get("issues") or []:
        if str(issue.get("number")) == str(number):
            return issue
    issue = {"number": int(number) if str(number).isdigit() else number, "labels": []}
    snap.setdefault("issues", []).append(issue)
    return issue


def set_label(issue, prefix, value):
    labels = []
    for item in issue.get("labels") or []:
        name = item.get("name") if isinstance(item, dict) else str(item)
        if name.startswith(prefix):
            continue
        labels.append(item)
    if value:
        labels.append("%s%s" % (prefix, value))
    issue["labels"] = labels


def apply_github(root, action, frm, typ, to):
    board = load_board(root)
    snap = load_github(root)
    cards = board.setdefault("cards", {})
    if typ == "blocks":
        dest = issue_num(to)
        src = issue_num(frm)
        card = cards.setdefault(str(dest), {"number": int(dest) if str(dest).isdigit() else dest, "blocked_by": []})
        blocked = [str(x) for x in (card.get("blocked_by") or [])]
        if action == "add" and str(src) not in blocked:
            blocked.append(int(src) if str(src).isdigit() else src)
        if action == "remove":
            blocked = [x for x in blocked if str(x) != str(src)]
        card["blocked_by"] = [int(x) if str(x).isdigit() else x for x in blocked]
        cards[str(dest)] = card
        issue = github_issue(snap, dest)
        issue["blocked_by"] = list(card["blocked_by"])
    elif typ == "in_stage":
        num = issue_num(frm)
        stage = str(to).replace("stage:", "") if action == "add" else None
        card = cards.setdefault(str(num), {"number": int(num) if str(num).isdigit() else num})
        if action == "add":
            card["stage"] = stage
        elif card.get("stage") == str(to).replace("stage:", ""):
            card["stage"] = None
        issue = github_issue(snap, num)
        set_label(issue, "stage:", stage if action == "add" else None)
        if action == "add":
            issue["stage"] = stage
    elif typ == "assigned_to":
        num = issue_num(frm)
        team = str(to).replace("team:", "") if action == "add" else None
        card = cards.setdefault(str(num), {"number": int(num) if str(num).isdigit() else num})
        if action == "add":
            card["team"] = team
        issue = github_issue(snap, num)
        set_label(issue, "team:", team if action == "add" else None)
        if action == "add":
            issue["team"] = team
    elif typ == "closes":
        pr_num = str(frm).replace("pr:", "")
        issue_n = issue_num(to)
        pulls = snap.setdefault("pulls", [])
        pr = None
        for row in pulls:
            if str(row.get("number")) == str(pr_num):
                pr = row
                break
        if pr is None:
            pr = {"number": int(pr_num) if str(pr_num).isdigit() else pr_num, "body": "", "files": []}
            pulls.append(pr)
        body = pr.get("body") or ""
        token = "Closes #%s" % issue_n
        if action == "add" and token not in body:
            pr["body"] = (body + "\n" + token).strip()
        if action == "remove":
            pr["body"] = re.sub(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#%s\b" % re.escape(str(issue_n)), "", body, flags=re.I).strip()
        card_key = str(issue_n)
        if card_key in cards:
            if action == "add":
                cards[card_key]["pr"] = int(pr_num) if str(pr_num).isdigit() else pr_num
            elif str(cards[card_key].get("pr")) == str(pr_num):
                cards[card_key]["pr"] = None
    save_board(root, board)
    save_github(root, snap)


def live_node(root, item_id):
    raw = record_raw(item_id)
    vroot = aid_index.vmodel_dir(root)
    if not os.path.isdir(vroot):
        return None, None
    nodes, _edges, _meta = load_vmodel(vroot)
    node = nodes.get(raw)
    return raw, node


def write_proposal(root, action, frm, typ, to, by):
    target = frm if str(frm).startswith("record:") else to
    raw, node = live_node(root, target)
    if not raw or not node:
        other = to if target == frm else frm
        raw, node = live_node(root, other)
    if not raw or not node:
        raise LinkError("missing item: %s" % target)
    kind = node.get("kind")
    edge_from = record_raw(frm) if str(frm).startswith("record:") else frm
    edge_to = record_raw(to) if str(to).startswith("record:") else (to[5:] if str(to).startswith("file:") else to)
    body = {
        "action": "amend",
        "kind": kind,
        "id": raw,
        "proposed_by": by,
        "base_version": node.get("version"),
        "previous": node,
        "new_full": dict(node),
        "link_edit": True,
        "edges_add": [],
        "edges_remove": [],
    }
    edge = {"from": edge_from, "to": edge_to, "type": typ}
    if action == "add":
        body["edges_add"] = [edge]
    else:
        body["edges_remove"] = [edge]
    folder = os.path.join(aid_index.vmodel_dir(root), "proposals")
    os.makedirs(folder, exist_ok=True)
    stamp = aid_index.now_iso().replace(":", "").replace("-", "")
    name = "link-%s-%s-%s.json" % (stamp, typ, raw)
    path = os.path.join(folder, name)
    n = 1
    while os.path.exists(path):
        path = os.path.join(folder, "link-%s-%s-%s-%s.json" % (stamp, typ, raw, n))
        n += 1
    write_json(path, body)
    return path


def apply_hierarchy(root, action, frm, typ, to):
    path = os.path.join(aid_index.aid_dir(root), "hierarchy.json")
    data = read_json(path, None)
    if not isinstance(data, dict):
        raise LinkError("missing item: hierarchy.json")
    agent = str(frm).replace("agent:", "") if str(frm).startswith("agent:") else str(to).replace("agent:", "")
    team_id = str(to).replace("team:", "") if str(to).startswith("team:") else str(frm).replace("team:", "")
    for team in data.get("teams") or []:
        if team.get("id") != team_id:
            continue
        members = list(team.get("members") or [])
        if typ == "leads":
            if action == "add":
                team["leader"] = agent
                if agent not in members:
                    members.append(agent)
            elif team.get("leader") == agent:
                team["leader"] = members[0] if members else ""
        elif typ == "member_of":
            if action == "add" and agent not in members:
                members.append(agent)
            if action == "remove":
                members = [m for m in members if m != agent]
        elif typ == "reports_to":
            if action == "add":
                team["parent"] = str(to).replace("agent:", "")
        team["members"] = members
    write_json(path, data)


def apply_stages(root, action, frm, typ, to):
    path = os.path.join(aid_index.aid_dir(root), "EngineeringStage.md")
    if not os.path.isfile(path):
        raise LinkError("missing item: EngineeringStage.md")
    stage = str(frm).replace("stage:", "")
    team = str(to).replace("team:", "")
    with open(path, encoding="utf-8") as f:
        lines = f.read().splitlines()
    out = []
    for line in lines:
        if line.startswith("|") and stage in line.split("|")[1]:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) >= 3 and cells[0] == stage:
                teams = [t.strip() for t in cells[2].split(",") if t.strip()]
                if action == "add" and team not in teams:
                    teams.append(team)
                if action == "remove":
                    teams = [t for t in teams if t != team]
                cells[2] = ", ".join(teams)
                line = "| " + " | ".join(cells) + " |"
        out.append(line)
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")


def apply_write(root, row, by):
    action = row.get("action")
    frm = row.get("from")
    typ = row.get("type")
    to = row.get("to")
    store = row.get("store")
    if action == "hide":
        aid_index.hide_relationship(root, frm, typ, to, by=by)
        return
    if action == "show":
        aid_index.show_relationship(root, frm, typ, to)
        return
    if store == "links":
        if action == "add":
            aid_index.add_relationship(root, frm, typ, to, by=by)
        elif action == "remove":
            aid_index.remove_relationship(root, frm, typ, to)
        return
    if store == "github":
        apply_github(root, action, frm, typ, to)
        return
    if store == "proposal":
        write_proposal(root, action, frm, typ, to, by)
        return
    if store == "hierarchy":
        apply_hierarchy(root, action, frm, typ, to)
        return
    if store == "stages":
        apply_stages(root, action, frm, typ, to)
        return
    raise LinkError("cannot write %s links" % store)


def save_drafts(root, drafts, by=None, plugin_dir=None):
    graph = load_graph(root, plugin_dir)
    result = apply_drafts(graph, drafts)
    actor = user_name(by)
    written = []
    for row in result["writes"]:
        apply_write(root, row, actor)
        written.append(row)
    aid_index.build_index(root, plugin_dir or PLUGIN_DIR, root)
    return {"ok": True, "writes": written, "warnings": result["warnings"], "by": actor}


def validate_custom_type(spec, existing_ids):
    tid = spec.get("id") or ""
    if not CUSTOM_ID.match(tid):
        raise LinkError("custom type id must start with x:")
    if tid in existing_ids and not str(tid).startswith("x:"):
        raise LinkError("type not allowed: %s" % tid)
    if spec.get("blocks") or spec.get("wait") or spec.get("makes_work_wait"):
        raise LinkError("a custom type cannot make work wait")
    store = spec.get("store") or "links"
    if store != "links":
        raise LinkError("a custom type cannot make work wait")
    if tid == "x:blocks" or spec.get("label") == "blocks":
        raise LinkError("a custom type cannot make work wait")
    if not spec.get("label") or not spec.get("reverse"):
        raise LinkError("custom type needs wording both ways")
    if not spec.get("from") or not spec.get("to"):
        raise LinkError("custom type needs what it may join")
    return {
        "id": tid,
        "label": spec.get("label"),
        "reverse": spec.get("reverse"),
        "from": list(spec.get("from") or ["*"]),
        "to": list(spec.get("to") or ["*"]),
        "out": spec.get("out") or "0..*",
        "in": spec.get("in") or "0..*",
        "flow": spec.get("flow") or "none",
        "loops": bool(spec.get("loops")),
        "store": "links",
        "hide": True if spec.get("hide") is None else bool(spec.get("hide")),
        "look": spec.get("look") or {"colour": spec.get("colour") or "yellow", "line": spec.get("line") or "dotted"},
    }


def save_custom_types(root, payload, plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    builtin = {row["id"] for row in aid_index.load_builtin_types(plugin_dir)}
    current, look = aid_index.load_custom_types(root)
    incoming = payload.get("types") if isinstance(payload, dict) else payload
    if incoming is None:
        incoming = current
    look_over = payload.get("look") if isinstance(payload, dict) and "look" in payload else look
    graph = load_graph(root, plugin_dir)
    used = {}
    for link in graph["links"]:
        used.setdefault(link.get("type"), []).append(link)
    kept_ids = set()
    packed = []
    for spec in incoming or []:
        row = validate_custom_type(spec, builtin)
        packed.append(row)
        kept_ids.add(row["id"])
    for old in current:
        oid = old.get("id")
        if oid and oid not in kept_ids and used.get(oid):
            raise LinkError("a type in use cannot be deleted")
    for tid, over in (look_over or {}).items():
        if tid not in builtin and not str(tid).startswith("x:"):
            raise LinkError("type not allowed: %s" % tid)
        if not isinstance(over, dict):
            raise LinkError("look must be a colour and line")
    path = aid_index.link_types_path(root)
    write_json(path, {"types": packed, "look": look_over or {}})
    aid_index.build_index(root, plugin_dir, root)
    return {"ok": True, "types": packed, "look": look_over or {}, "where": ".aid/link-types.json"}


def load_custom_types(root):
    types, look = aid_index.load_custom_types(root)
    return {"types": types, "look": look}
