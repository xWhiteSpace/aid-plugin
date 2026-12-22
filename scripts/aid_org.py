#!/usr/bin/env python3
"""Read, merge and validate AID contracts and hierarchy, and print a brief.

Usage:
  python3 aid_org.py merge [--root DIR] [--team TEAM]
  python3 aid_org.py brief --agent NAME --team TEAM [--issue N] [--stage ID]
                           [--task TEXT] [--id RECORD] [--root DIR] [--code DIR]
  python3 aid_org.py check [--root DIR] [--team TEAM]
  python3 aid_org.py hierarchy check [--root DIR]
  python3 aid_org.py hierarchy import [--root DIR] [--org-file PATH] [--issue-file PATH]
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PLUGIN_DIR = os.path.dirname(SCRIPT_DIR)
SLICE_PY = os.path.join(SCRIPT_DIR, "vmodel_slice.py")

LOCKED_IDS = (
    "ORG-PUB-01",
    "ORG-EVD-01",
    "ORG-ISO-01",
    "ORG-ID-01",
    "ORG-LINK-01",
    "ORG-AMD-01",
    "ORG-SEC-01",
    "ORG-REV-01",
    "ORG-GATE-01",
)
TEAMS = (
    "requirements",
    "design",
    "build",
    "verification",
    "quality",
    "records",
)
LEVELS = ("org", "custom", "project", "team")
BRIEF_LIMIT = 500
HEAD_RE = re.compile(r"^###\s+(\S+)\s+(.+)$")
LOCKED_RE = re.compile(r"^(.*?)\s+\(locked\)\s*$")
REPLACES_RE = re.compile(r"^Replaces:\s*(\S+)\s*$")
ID_RES = {
    "org": re.compile(r"^ORG-[A-Z0-9]+-\d+$"),
    "custom": re.compile(r"^CUS-[A-Z0-9]+-\d+$"),
    "project": re.compile(r"^PRJ-[A-Z0-9]+-\d+$"),
}


class OrgError(Exception):
    pass


class Rule(object):
    def __init__(self, rid, title, body, locked, replaces, source, level):
        self.id = rid
        self.title = title
        self.body = body
        self.locked = locked
        self.replaces = replaces
        self.source = source
        self.level = level

    def heading(self):
        lock = " (locked)" if self.locked else ""
        return "### %s %s%s" % (self.id, self.title, lock)

    def text(self):
        parts = [self.heading()]
        if self.replaces:
            parts.append("Replaces: %s" % self.replaces)
        if self.body:
            parts.append(self.body)
        return "\n".join(parts)


def read_text(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def rel_source(path, root):
    if not path:
        return ""
    for base in (root, PLUGIN_DIR):
        if not base:
            continue
        try:
            rel = os.path.relpath(path, base)
        except ValueError:
            continue
        if not rel.startswith(".."):
            return rel.replace(os.sep, "/")
    return path.replace(os.sep, "/")


def parse_rules(text, source, level, team=None):
    rules = []
    lines = text.splitlines()
    i = 0
    seen = set()
    while i < len(lines):
        m = HEAD_RE.match(lines[i])
        if not m:
            i += 1
            continue
        rid = m.group(1)
        title = m.group(2).strip()
        locked = False
        lm = LOCKED_RE.match(title)
        if lm:
            title = lm.group(1).strip()
            locked = True
        i += 1
        body_lines = []
        replaces = None
        while i < len(lines):
            line = lines[i]
            if line.startswith("### ") or line.startswith("## ") or line.startswith("# "):
                break
            rm = REPLACES_RE.match(line.strip())
            if rm:
                if replaces:
                    raise OrgError("%s: %s has more than one Replaces" % (source, rid))
                replaces = rm.group(1)
            else:
                body_lines.append(line)
            i += 1
        body = "\n".join(body_lines).strip()
        check_id(rid, level, team, source)
        if rid in seen:
            raise OrgError("%s: duplicate rule %s" % (source, rid))
        seen.add(rid)
        rules.append(Rule(rid, title, body, locked, replaces, source, level))
    return rules


def check_id(rid, level, team, source):
    if level == "team":
        if not team:
            raise OrgError("%s: team id required for %s" % (source, rid))
        pat = re.compile(r"^TEAM-%s-\d+$" % re.escape(team))
        if not pat.match(rid):
            raise OrgError("%s: rule id %s must start with TEAM-%s-" % (source, rid, team))
        return
    pat = ID_RES.get(level)
    if pat and not pat.match(rid):
        prefix = {"org": "ORG-", "custom": "CUS-", "project": "PRJ-"}[level]
        raise OrgError("%s: rule id %s must start with %s" % (source, rid, prefix))


def load_rules(path, level, team=None, root=None):
    if not path or not os.path.isfile(path):
        return []
    source = rel_source(path, root)
    return parse_rules(read_text(path), source, level, team)


def first_file(paths):
    for path in paths:
        if path and os.path.isfile(path):
            return path
    return None


def contract_paths(root, team=None, plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    contracts = os.path.join(plugin_dir, "contracts")
    aid = os.path.join(root, ".aid") if root else None
    org = first_file([
        os.path.join(aid, "OrgRules.md") if aid else None,
        os.path.join(contracts, "OrgRules.md"),
    ])
    custom = first_file([
        os.path.join(aid, "CustomOrgRules.md") if aid else None,
    ])
    project = first_file([
        os.path.join(aid, "ProjectRules.md") if aid else None,
    ])
    team_path = None
    if team:
        team_path = first_file([
            os.path.join(aid, "teams", team, "TeamRules.md") if aid else None,
            os.path.join(contracts, "teams", team, "TeamRules.md"),
        ])
    return {
        "org": org,
        "custom": custom,
        "project": project,
        "team": team_path,
    }


def load_contracts(root, team=None, plugin_dir=None):
    if team and team not in TEAMS:
        known = first_file([
            os.path.join(root, ".aid", "teams", team, "TeamRules.md") if root else None,
            os.path.join(plugin_dir or PLUGIN_DIR, "contracts", "teams", team, "TeamRules.md"),
        ])
        if not known:
            raise OrgError("unknown team: %s" % team)
    paths = contract_paths(root, team, plugin_dir)
    if not paths["org"]:
        raise OrgError("OrgRules.md is missing. Stop and run /setup-aid.")
    loaded = {
        "org": load_rules(paths["org"], "org", root=root),
        "custom": load_rules(paths["custom"], "custom", root=root),
        "project": load_rules(paths["project"], "project", root=root),
        "team": load_rules(paths["team"], "team", team, root=root) if team else [],
        "paths": paths,
    }
    return loaded


def resolve_id(rid, alias):
    seen = set()
    cur = rid
    while cur in alias and alias[cur] != cur:
        if cur in seen:
            raise OrgError("replacement cycle at %s" % rid)
        seen.add(cur)
        cur = alias[cur]
    return cur


def merge_rules(loaded):
    active = {}
    alias = {}
    replaced_by = {}
    history = []
    for level in LEVELS:
        for rule in loaded.get(level) or []:
            if rule.replaces:
                if rule.replaces not in alias and rule.replaces not in active:
                    raise OrgError(
                        "%s: %s replaces unknown rule %s"
                        % (rule.source, rule.id, rule.replaces)
                    )
                current = resolve_id(rule.replaces, alias)
                target = active.get(current)
                if target is None:
                    raise OrgError(
                        "%s: %s replaces unknown rule %s"
                        % (rule.source, rule.id, rule.replaces)
                    )
                if target.locked:
                    raise OrgError(
                        "%s: %s cannot replace locked rule %s"
                        % (rule.source, rule.id, target.id)
                    )
                if rule.id in active or (rule.id in alias and alias[rule.id] != rule.id):
                    raise OrgError("%s: duplicate rule %s" % (rule.source, rule.id))
                del active[current]
                alias[current] = rule.id
                alias[rule.replaces] = rule.id
                alias[rule.id] = rule.id
                replaced_by[current] = rule.id
                replaced_by[rule.replaces] = rule.id
                active[rule.id] = rule
                history.append({
                    "id": current,
                    "source": target.source,
                    "replaced_by": rule.id,
                    "winner_source": rule.source,
                })
            else:
                if rule.id in active or rule.id in alias:
                    raise OrgError("%s: duplicate rule %s" % (rule.source, rule.id))
                active[rule.id] = rule
                alias[rule.id] = rule.id
                history.append({
                    "id": rule.id,
                    "source": rule.source,
                    "replaced_by": None,
                    "winner_source": rule.source,
                })
    still = []
    for rid in LOCKED_IDS:
        winner = resolve_id(rid, alias) if rid in alias else rid
        rule = active.get(winner)
        if rule is None or not rule.locked or winner != rid:
            still.append(rid)
    if still:
        raise OrgError("locked rules missing or unlocked: %s" % ", ".join(still))
    winners = [active[k] for k in sorted(active)]
    provenance = []
    seen_hist = set()
    for item in history:
        key = (item["id"], item["source"], item["replaced_by"])
        if key in seen_hist:
            continue
        seen_hist.add(key)
        provenance.append(item)
    return {
        "rules": winners,
        "by_id": active,
        "alias": alias,
        "replaced_by": replaced_by,
        "provenance": provenance,
        "paths": loaded.get("paths") or {},
    }


def merge_contracts(root, team=None, plugin_dir=None):
    loaded = load_contracts(root, team, plugin_dir)
    merged = merge_rules(loaded)
    merged["loaded"] = loaded
    merged["team"] = team
    return merged


def rule_block(rules):
    if not rules:
        return "(none)"
    return "\n\n".join(r.text() for r in rules)


def team_prose(path, root):
    if not path or not os.path.isfile(path):
        return "(none)"
    text = read_text(path).strip()
    return text if text else "(none)"


def slice_text(root, nid, code_dir):
    if not nid:
        return "(none)"
    vmodel = os.path.join(root, ".vmodel")
    if not os.path.isdir(vmodel):
        return "no .vmodel/ for %s" % nid
    cmd = [sys.executable, SLICE_PY, vmodel, nid]
    if code_dir:
        cmd.extend(["--code", code_dir])
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "slice failed").strip()
        raise OrgError(err)
    return proc.stdout.strip() or "(none)"


def provenance_lines(merged):
    lines = []
    for item in merged["provenance"]:
        if item["replaced_by"]:
            lines.append(
                "%s -> %s -> replaced by %s"
                % (item["id"], item["source"], item["replaced_by"])
            )
        else:
            winner = merged["alias"].get(item["id"], item["id"])
            if winner != item["id"]:
                continue
            lines.append("%s -> %s" % (item["id"], item["source"]))
    for rule in merged["rules"]:
        line = "%s -> %s" % (rule.id, rule.source)
        if line not in lines:
            lines.append(line)
    return lines or ["(none)"]


def build_brief(merged, agent, team, issue=None, stage=None, task=None, record_id=None, root=".", code_dir=None):
    locked = [r for r in merged["rules"] if r.locked]
    team_rules = [r for r in merged["rules"] if r.level == "team"]
    project_rules = [r for r in merged["rules"] if r.level == "project"]
    org_rules = [r for r in merged["rules"] if r.level in ("org", "custom")]
    task_lines = [
        "agent: %s" % agent,
        "team: %s" % (team or ""),
        "issue: %s" % (issue if issue is not None else ""),
        "stage: %s" % (stage or ""),
        "task: %s" % (task or ""),
        "record: %s" % (record_id or ""),
    ]
    team_path = (merged.get("paths") or {}).get("team")
    sections = [
        "1 Locked rules",
        rule_block(locked),
        "",
        "2 Your task",
        "\n".join(task_lines),
        "",
        "3 Your team",
        team_prose(team_path, root),
        "",
        "Team rules after replacement",
        rule_block(team_rules),
        "",
        "4 Project rules",
        rule_block(project_rules),
        "",
        "5 Organization",
        rule_block(org_rules),
        "",
        "6 Where it came from",
        "\n".join(provenance_lines(merged)),
        "",
        "7 Record slice",
        slice_text(root, record_id, code_dir),
    ]
    body = "\n".join(sections).rstrip() + "\n"
    digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
    text = "AID-BRIEF 1 sha256:%s\n%s" % (digest, body)
    nlines = text.count("\n") + (0 if text.endswith("\n") else 1)
    if nlines > BRIEF_LIMIT:
        longest = max(
            (
                ("1 Locked rules", rule_block(locked)),
                ("3 Your team", team_prose(team_path, root)),
                ("4 Project rules", rule_block(project_rules)),
                ("5 Organization", rule_block(org_rules)),
                ("7 Record slice", slice_text(root, record_id, code_dir)),
            ),
            key=lambda item: item[1].count("\n"),
        )
        raise OrgError(
            "brief is %d lines; limit is %d; longest section is %s"
            % (nlines, BRIEF_LIMIT, longest[0])
        )
    return text


def merged_report(merged):
    rows = []
    for rule in merged["rules"]:
        rows.append({
            "id": rule.id,
            "title": rule.title,
            "locked": rule.locked,
            "level": rule.level,
            "source": rule.source,
            "replaces": rule.replaces,
            "body": rule.body,
        })
    return {
        "rules": rows,
        "provenance": merged["provenance"],
        "paths": {
            k: rel_source(v, ".") if v else None
            for k, v in (merged.get("paths") or {}).items()
        },
    }


HIERARCHY_SCHEMA = "aid-hierarchy/1"
DEFAULT_HIERARCHY = os.path.join(PLUGIN_DIR, "contracts", "hierarchy.default.json")
ISSUE_JSON_RE = re.compile(r"```json\n(.*)\n```", re.S)
PLUGIN_AGENTS = (
    "req-guardian",
    "researcher",
    "system-designer",
    "functional-specs",
    "unit-designer",
    "adept",
    "tools-manager",
    "test-master",
    "last-boss",
    "ssot-gate",
    "issue-manager",
)


def default_hierarchy_path(plugin_dir=None):
    return os.path.join(plugin_dir or PLUGIN_DIR, "contracts", "hierarchy.default.json")


def hierarchy_path(root, aid_dir=None):
    base = aid_dir or os.path.join(root, ".aid")
    return os.path.join(base, "hierarchy.json")


def layout_path(root, aid_dir=None):
    base = aid_dir or os.path.join(root, ".aid")
    return os.path.join(base, "canvases", "hierarchy.layout.json")


def org_json_path(root, aid_dir=None):
    base = aid_dir or os.path.join(root, ".aid")
    return os.path.join(base, "org.json")


def load_json_file(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError) as exc:
        raise OrgError("%s: %s" % (path, exc))


def write_json_file(path, data):
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def load_default_hierarchy(plugin_dir=None):
    path = default_hierarchy_path(plugin_dir)
    if not os.path.isfile(path):
        raise OrgError("contracts/hierarchy.default.json is missing")
    data = load_json_file(path)
    return normalize_hierarchy(data)


def normalize_hierarchy(data):
    if not isinstance(data, dict):
        raise OrgError("hierarchy must be an object")
    schema = data.get("schema") or HIERARCHY_SCHEMA
    if schema != HIERARCHY_SCHEMA:
        raise OrgError("hierarchy schema must be %s" % HIERARCHY_SCHEMA)
    orch = data.get("orchestrator") or {}
    if not isinstance(orch, dict) or not orch.get("id"):
        raise OrgError("hierarchy needs orchestrator.id")
    teams_in = data.get("teams")
    if not isinstance(teams_in, list):
        raise OrgError("hierarchy.teams must be a list")
    teams = []
    for raw in teams_in:
        if not isinstance(raw, dict) or not raw.get("id"):
            raise OrgError("each team needs an id")
        members = raw.get("members")
        if members is None:
            members = []
        if not isinstance(members, list):
            raise OrgError("team %s members must be a list" % raw.get("id"))
        teams.append({
            "id": str(raw["id"]),
            "name": str(raw.get("name") or raw["id"]),
            "parent": str(raw.get("parent") or ""),
            "leader": str(raw["leader"]) if raw.get("leader") else "",
            "members": [str(m) for m in members],
        })
    out = {
        "schema": HIERARCHY_SCHEMA,
        "orchestrator": {
            "id": str(orch["id"]),
            "name": str(orch.get("name") or orch["id"]),
        },
        "teams": teams,
    }
    if isinstance(data.get("models"), dict):
        out["models"] = {str(k): str(v) for k, v in data["models"].items()}
    return out


def agent_resolves(agent_id, root, plugin_dir=None, aid_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    aid_dir = aid_dir or os.path.join(root, ".aid")
    names = (
        os.path.join(plugin_dir, "agents", "%s.md" % agent_id),
        os.path.join(root, "agents", "%s.md" % agent_id),
        os.path.join(aid_dir, "agents", "%s.md" % agent_id),
        os.path.join(aid_dir, "engineers", "%s.json" % agent_id),
        os.path.join(aid_dir, "engineers", "%s.md" % agent_id),
    )
    return any(os.path.isfile(path) for path in names)


def list_plugin_agent_ids(plugin_dir=None):
    folder = os.path.join(plugin_dir or PLUGIN_DIR, "agents")
    if not os.path.isdir(folder):
        return list(PLUGIN_AGENTS)
    ids = []
    for name in sorted(os.listdir(folder)):
        if name.endswith(".md"):
            ids.append(name[:-3])
    return ids


def list_known_agent_ids(root, plugin_dir=None, aid_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    aid_dir = aid_dir or os.path.join(root, ".aid")
    ids = set(list_plugin_agent_ids(plugin_dir))
    for folder, suffix in (
        (os.path.join(root, "agents"), ".md"),
        (os.path.join(aid_dir, "agents"), ".md"),
        (os.path.join(aid_dir, "engineers"), ".json"),
        (os.path.join(aid_dir, "engineers"), ".md"),
    ):
        if not os.path.isdir(folder):
            continue
        for name in os.listdir(folder):
            if name.endswith(".overlay.json"):
                continue
            if name.endswith(suffix):
                ids.add(name[: -len(suffix)])
    return ids


def team_parent_map(hierarchy):
    orch = hierarchy["orchestrator"]["id"]
    parents = {orch: None}
    for team in hierarchy["teams"]:
        parents[team["id"]] = team.get("parent") or None
    return parents


def reaches_orchestrator(team_id, parents, orch):
    seen = set()
    cur = team_id
    while cur:
        if cur == orch:
            return True
        if cur in seen:
            return False
        seen.add(cur)
        if cur not in parents:
            return False
        cur = parents.get(cur)
    return False


def has_cycle(parents):
    for start in parents:
        seen = set()
        cur = start
        while cur:
            if cur in seen:
                return True
            seen.add(cur)
            cur = parents.get(cur)
    return False


def parse_authority_table(text):
    rows = []
    in_auth = False
    for line in text.splitlines():
        if line.startswith("## "):
            in_auth = line.strip() == "## Authority"
            continue
        if not in_auth or not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 2:
            continue
        if cells[0].lower() == "action" or set(cells[0]) <= set("-:"):
            continue
        rows.append((cells[0], cells[1]))
    return rows


def team_rules_paths(root, plugin_dir=None, aid_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    aid_dir = aid_dir or os.path.join(root, ".aid")
    found = {}
    plugin_teams = os.path.join(plugin_dir, "contracts", "teams")
    aid_teams = os.path.join(aid_dir, "teams")
    for base in (plugin_teams, aid_teams):
        if not os.path.isdir(base):
            continue
        for name in os.listdir(base):
            path = os.path.join(base, name, "TeamRules.md")
            if os.path.isfile(path):
                found[name] = path
    return found


def check_team_rules(hierarchy, root, plugin_dir=None, aid_dir=None):
    paths = team_rules_paths(root, plugin_dir, aid_dir)
    if not paths:
        return
    publishers = []
    approve_teams = []
    for team in hierarchy["teams"]:
        path = paths.get(team["id"])
        if not path:
            continue
        for action, who in parse_authority_table(read_text(path)):
            holders = [part.strip() for part in who.split(",") if part.strip()]
            if action == "publish":
                publishers.extend(holders)
            if action == "sign:approve" and holders:
                approve_teams.append(team["id"])
    unique = []
    for holder in publishers:
        if holder not in unique:
            unique.append(holder)
    if len(unique) != 1:
        raise OrgError("exactly one agent must hold publish, found: %s" % ", ".join(unique or ["none"]))
    if len(set(approve_teams)) < 2:
        raise OrgError("at least two teams must be able to sign approve")


def validate_hierarchy(data, root=".", plugin_dir=None, aid_dir=None, check_rules=True):
    hierarchy = normalize_hierarchy(data)
    orch = hierarchy["orchestrator"]["id"]
    if orch != "aid":
        raise OrgError("orchestrator id must be aid")
    seen = {orch: "orchestrator"}
    placed = []
    parents = team_parent_map(hierarchy)
    if has_cycle(parents):
        raise OrgError("hierarchy has a cycle")
    for team in hierarchy["teams"]:
        tid = team["id"]
        if tid in seen:
            raise OrgError("duplicate id %s" % tid)
        seen[tid] = "team"
        parent = team.get("parent") or ""
        if not parent:
            raise OrgError("team %s does not reach aid" % tid)
        if parent != orch:
            if parent in parents and parent != orch:
                raise OrgError("team %s is nested under %s; version 1 allows only one level under AID" % (tid, parent))
            raise OrgError("team %s does not reach aid" % tid)
        if not reaches_orchestrator(tid, parents, orch):
            raise OrgError("team %s does not reach aid" % tid)
        leader = team.get("leader") or ""
        members = team.get("members") or []
        if not leader:
            raise OrgError("team %s has no leader" % tid)
        if members.count(leader) != 1:
            raise OrgError("team %s leader %s is not a member" % (tid, leader))
        leaders = [m for m in members if m == leader]
        if len(leaders) != 1:
            raise OrgError("team %s must have exactly one leader" % tid)
        if len(members) != len(set(members)):
            raise OrgError("team %s has duplicate members" % tid)
        for member in members:
            if member in seen:
                raise OrgError("duplicate id %s" % member)
            seen[member] = "agent"
            placed.append(member)
            if not agent_resolves(member, root, plugin_dir, aid_dir):
                raise OrgError(
                    "agent %s does not resolve to agents/%s.md, .aid/agents/%s.md, or .aid/engineers/%s"
                    % (member, member, member, member)
                )
        if leader not in members:
            raise OrgError("team %s leader %s is not a member" % (tid, leader))
    known = list_known_agent_ids(root, plugin_dir, aid_dir)
    unassigned = sorted(aid for aid in known if aid not in placed and aid != orch)
    if check_rules:
        ids = {team["id"] for team in hierarchy["teams"]}
        if set(TEAMS) <= ids:
            check_team_rules(hierarchy, root, plugin_dir, aid_dir)
    hierarchy["unassigned"] = unassigned
    return hierarchy


def placed_agents(hierarchy):
    ids = []
    for team in hierarchy.get("teams") or []:
        ids.extend(team.get("members") or [])
    return ids


def chart_root_id(nodes):
    for node in nodes:
        if node.get("id") in ("org-aid", "aid") and node.get("type") == "department":
            return node["id"]
    for node in nodes:
        if node.get("type") == "department" and not node.get("parentId"):
            return node["id"]
    return "org-aid"


def team_id_from_dept(node):
    if node.get("teamId"):
        return str(node["teamId"])
    nid = str(node.get("id") or "")
    if nid.startswith("dept-"):
        return nid[5:]
    return nid


def hierarchy_to_chart(hierarchy, engineers=None, layout=None):
    hierarchy = normalize_hierarchy(hierarchy)
    by_id = {}
    for row in engineers or []:
        by_id[row["id"]] = row
    positions = {}
    deliverables = []
    if isinstance(layout, dict):
        positions = layout.get("positions") or {}
        deliverables = layout.get("deliverables") or []
    root_id = "org-aid"
    nodes = [{
        "id": root_id,
        "type": "department",
        "label": hierarchy["orchestrator"].get("name") or "A.I.D",
        "parentId": None,
    }]
    placed = set()
    for team in hierarchy["teams"]:
        dept_id = "dept-%s" % team["id"]
        nodes.append({
            "id": dept_id,
            "type": "department",
            "label": team.get("name") or team["id"],
            "parentId": root_id,
            "teamId": team["id"],
        })
        for member in team.get("members") or []:
            row = by_id.get(member) or {"id": member, "name": member}
            node = {
                "id": "role-%s" % member,
                "type": "role",
                "label": row.get("name") or member,
                "engineerId": member,
                "parentId": dept_id,
                "kinds": list(row.get("kinds") or []),
                "leader": member == team.get("leader"),
            }
            nodes.append(node)
            placed.add(member)
    unassigned = []
    for row in engineers or []:
        if row["id"] not in placed:
            unassigned.append(row["id"])
            nodes.append({
                "id": "role-%s" % row["id"],
                "type": "role",
                "label": row.get("name") or row["id"],
                "engineerId": row["id"],
                "parentId": root_id,
                "kinds": list(row.get("kinds") or []),
                "unassigned": True,
            })
    for raw in deliverables:
        if isinstance(raw, dict) and raw.get("id"):
            nodes.append(raw)
    for node in nodes:
        pos = positions.get(node["id"]) if isinstance(positions, dict) else None
        if isinstance(pos, dict) and isinstance(pos.get("x"), (int, float)) and isinstance(pos.get("y"), (int, float)):
            node["x"] = float(pos["x"])
            node["y"] = float(pos["y"])
        elif isinstance(node.get("x"), (int, float)) and isinstance(node.get("y"), (int, float)):
            node["x"] = float(node["x"])
            node["y"] = float(node["y"])
    return {"nodes": nodes, "unassigned": unassigned}


def chart_to_hierarchy(chart, previous=None):
    nodes = chart.get("nodes") if isinstance(chart, dict) else None
    if not isinstance(nodes, list):
        raise OrgError("org.nodes must be a list")
    by_id = {}
    for raw in nodes:
        if not isinstance(raw, dict) or not raw.get("id"):
            raise OrgError("each node needs an id")
        nid = str(raw["id"])
        if nid in by_id:
            raise OrgError("duplicate id %s" % nid)
        by_id[nid] = raw
    root_id = chart_root_id(nodes)
    if root_id not in by_id:
        raise OrgError("chart is missing A.I.D")
    prev_leaders = {}
    prev_names = {}
    models = None
    if previous:
        previous = normalize_hierarchy(previous)
        models = previous.get("models")
        for team in previous["teams"]:
            prev_leaders[team["id"]] = team.get("leader")
            prev_names[team["id"]] = team.get("name")
    teams = []
    for node in nodes:
        if node.get("type") != "department" or str(node.get("id")) == root_id:
            continue
        parent = node.get("parentId")
        if parent and parent != root_id:
            parent_node = by_id.get(parent) or {}
            if parent_node.get("type") == "department":
                raise OrgError(
                    "team %s is nested under %s; version 1 allows only one level under AID"
                    % (team_id_from_dept(node), team_id_from_dept(parent_node) if parent_node else parent)
                )
            raise OrgError("team %s does not reach aid" % team_id_from_dept(node))
        if parent != root_id:
            raise OrgError("team %s does not reach aid" % team_id_from_dept(node))
        tid = team_id_from_dept(node)
        members = []
        marked = []
        for child in nodes:
            if child.get("type") != "role":
                continue
            if not role_on_team(child, node["id"], by_id, root_id):
                continue
            engineer_id = child.get("engineerId")
            if not engineer_id:
                raise OrgError("role %s needs engineerId" % child.get("id"))
            members.append(str(engineer_id))
            if child.get("leader"):
                marked.append(str(engineer_id))
        if len(marked) > 1:
            raise OrgError("team %s must have exactly one leader" % tid)
        leader = ""
        if marked:
            leader = marked[0]
        elif prev_leaders.get(tid) in members:
            leader = prev_leaders[tid]
        elif members:
            leader = members[0]
        teams.append({
            "id": tid,
            "name": str(node.get("label") or prev_names.get(tid) or tid),
            "parent": "aid",
            "leader": leader,
            "members": members,
        })
    seen_members = set()
    for team in teams:
        for member in team["members"]:
            if member in seen_members:
                raise OrgError("duplicate id %s" % member)
            seen_members.add(member)
    out = {
        "schema": HIERARCHY_SCHEMA,
        "orchestrator": {"id": "aid", "name": str(by_id[root_id].get("label") or "A.I.D")},
        "teams": teams,
    }
    if models:
        out["models"] = models
    return out


def role_on_team(role, dept_id, by_id, root_id):
    seen = set()
    cur = role.get("parentId")
    while cur:
        if cur == dept_id:
            return True
        if cur == root_id or cur in seen:
            return False
        seen.add(cur)
        parent = by_id.get(cur) or {}
        if parent.get("type") == "department":
            return False
        cur = parent.get("parentId")
    return False


def layout_from_chart(chart):
    positions = {}
    deliverables = []
    for node in chart.get("nodes") or []:
        if not isinstance(node, dict) or not node.get("id"):
            continue
        x = node.get("x")
        y = node.get("y")
        if isinstance(x, (int, float)) and isinstance(y, (int, float)) and not isinstance(x, bool) and not isinstance(y, bool):
            positions[str(node["id"])] = {"x": float(x), "y": float(y)}
        if node.get("type") == "deliverable":
            deliverables.append(node)
    return {"positions": positions, "deliverables": deliverables}


def hierarchy_from_issue_body(body):
    match = ISSUE_JSON_RE.search(body or "")
    if not match:
        raise OrgError("hierarchy issue has no json block")
    try:
        data = json.loads(match.group(1))
    except ValueError as exc:
        raise OrgError("hierarchy issue json is invalid: %s" % exc)
    if isinstance(data, dict) and data.get("schema") == HIERARCHY_SCHEMA:
        return normalize_hierarchy(data)
    if isinstance(data, dict) and isinstance(data.get("nodes"), list):
        return chart_to_hierarchy(data)
    raise OrgError("hierarchy issue json is not a chart or aid-hierarchy/1")


def import_hierarchy(root, plugin_dir=None, aid_dir=None, org_file=None, issue_file=None, issue_body=None):
    aid_dir = aid_dir or os.path.join(root, ".aid")
    data = None
    source = None
    if issue_body:
        data = hierarchy_from_issue_body(issue_body)
        source = "issue"
    elif issue_file:
        data = hierarchy_from_issue_body(read_text(issue_file))
        source = "issue"
    else:
        path = org_file or org_json_path(root, aid_dir)
        if os.path.isfile(path):
            raw = load_json_file(path)
            if isinstance(raw, dict) and raw.get("schema") == HIERARCHY_SCHEMA:
                data = normalize_hierarchy(raw)
            elif isinstance(raw, dict) and isinstance(raw.get("nodes"), list):
                data = chart_to_hierarchy(raw)
            else:
                raise OrgError("%s is not an org chart or aid-hierarchy/1" % path)
            source = "org.json"
    if data is None:
        raise OrgError("nothing to import: need .aid/org.json or a [AID] Hierarchy issue")
    checked = validate_hierarchy(data, root, plugin_dir, aid_dir)
    checked.pop("unassigned", None)
    return checked, source


def load_hierarchy(root, plugin_dir=None, aid_dir=None, issue_body=None, write_import=False):
    aid_dir = aid_dir or os.path.join(root, ".aid")
    path = hierarchy_path(root, aid_dir)
    if os.path.isfile(path):
        data = validate_hierarchy(load_json_file(path), root, plugin_dir, aid_dir)
        data["source"] = "file"
        return data
    org_path = org_json_path(root, aid_dir)
    if os.path.isfile(org_path):
        imported, source = import_hierarchy(root, plugin_dir, aid_dir, org_file=org_path)
        if write_import:
            save_hierarchy(imported, root, aid_dir)
        imported = validate_hierarchy(imported, root, plugin_dir, aid_dir)
        imported["source"] = source
        return imported
    if issue_body:
        imported, source = import_hierarchy(root, plugin_dir, aid_dir, issue_body=issue_body)
        if write_import:
            save_hierarchy(imported, root, aid_dir)
        imported = validate_hierarchy(imported, root, plugin_dir, aid_dir)
        imported["source"] = source
        return imported
    data = validate_hierarchy(load_default_hierarchy(plugin_dir), root, plugin_dir, aid_dir)
    data["source"] = "default"
    return data


def save_hierarchy(data, root, aid_dir=None):
    clean = normalize_hierarchy(data)
    clean.pop("unassigned", None)
    clean.pop("source", None)
    write_json_file(hierarchy_path(root, aid_dir), clean)
    return clean


def load_layout(root, aid_dir=None):
    path = layout_path(root, aid_dir)
    if not os.path.isfile(path):
        return {"positions": {}, "deliverables": []}
    data = load_json_file(path)
    if not isinstance(data, dict):
        raise OrgError("hierarchy layout must be an object")
    return {
        "positions": data.get("positions") or {},
        "deliverables": data.get("deliverables") or [],
    }


def save_layout(layout, root, aid_dir=None):
    write_json_file(layout_path(root, aid_dir), {
        "positions": layout.get("positions") or {},
        "deliverables": layout.get("deliverables") or [],
    })


def hierarchy_report(hierarchy):
    unassigned = hierarchy.get("unassigned") or []
    return {
        "schema": hierarchy["schema"],
        "orchestrator": hierarchy["orchestrator"],
        "teams": hierarchy["teams"],
        "unassigned": unassigned,
        "source": hierarchy.get("source"),
        "models": hierarchy.get("models"),
    }


def parse_args(argv):
    p = argparse.ArgumentParser(prog="aid_org.py")
    p.add_argument("command", choices=("merge", "brief", "check", "hierarchy"))
    p.add_argument("action", nargs="?")
    p.add_argument("--root", default=".")
    p.add_argument("--team")
    p.add_argument("--agent")
    p.add_argument("--issue", type=int)
    p.add_argument("--stage")
    p.add_argument("--task")
    p.add_argument("--id")
    p.add_argument("--code")
    p.add_argument("--plugin")
    p.add_argument("--org-file")
    p.add_argument("--issue-file")
    return p.parse_args(argv)


def hierarchy_main(args, root, plugin_dir):
    if args.action not in ("check", "import"):
        raise OrgError("hierarchy needs check or import")
    if args.action == "check":
        loaded = load_hierarchy(root, plugin_dir)
        print("ok")
        for agent_id in loaded.get("unassigned") or []:
            print("not on a team: %s" % agent_id)
        return 0
    imported, source = import_hierarchy(
        root,
        plugin_dir,
        org_file=args.org_file,
        issue_file=args.issue_file,
    )
    save_hierarchy(imported, root)
    print("imported from %s" % source)
    return 0


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    root = os.path.abspath(args.root)
    plugin_dir = os.path.abspath(args.plugin) if args.plugin else PLUGIN_DIR
    try:
        if args.command == "hierarchy":
            return hierarchy_main(args, root, plugin_dir)
        if args.command == "brief" and (not args.agent or not args.team):
            raise OrgError("brief needs --agent and --team")
        merged = merge_contracts(root, args.team, plugin_dir)
        if args.command == "check":
            print("ok")
            return 0
        if args.command == "merge":
            json.dump(merged_report(merged), sys.stdout, indent=2, ensure_ascii=False)
            sys.stdout.write("\n")
            return 0
        text = build_brief(
            merged,
            args.agent,
            args.team,
            issue=args.issue,
            stage=args.stage,
            task=args.task,
            record_id=args.id,
            root=root,
            code_dir=args.code,
        )
        sys.stdout.write(text)
        return 0
    except OrgError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
