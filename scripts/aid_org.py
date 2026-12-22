#!/usr/bin/env python3
"""Read, merge and validate AID contracts, hierarchy and stages, and print a brief.

Usage:
  python3 aid_org.py merge [--root DIR] [--team TEAM]
  python3 aid_org.py brief --agent NAME --team TEAM [--issue N] [--stage ID]
                           [--task TEXT] [--id RECORD] [--root DIR] [--code DIR]
  python3 aid_org.py check [--root DIR] [--team TEAM]
  python3 aid_org.py hierarchy check [--root DIR]
  python3 aid_org.py hierarchy import [--root DIR] [--org-file PATH] [--issue-file PATH]
  python3 aid_org.py stages [--root DIR] [--compare] [--issues PATH]
  python3 aid_org.py stages check [--root DIR] [--issues PATH]
  python3 aid_org.py stages add --id ID --name NAME [--teams LIST] [--records LIST]
                               [--colour NAME] [--was LIST] [--index N]
  python3 aid_org.py stages rename --id ID --name NAME
  python3 aid_org.py stages reorder --id ID --index N
  python3 aid_org.py stages change-id --id ID --new-id ID
  python3 aid_org.py stages remove --id ID
  python3 aid_org.py stages map --id ID --teams LIST
  python3 aid_org.py agents check [--plugin DIR]
  python3 aid_org.py agents path --agent NAME [--root DIR]
  python3 aid_org.py contracts [--root DIR]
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


def config_path(root):
    return os.path.join(root, ".cursor", "rules", "aid-config.mdc")


def require_setup(root, plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    if os.path.abspath(root) == os.path.abspath(plugin_dir):
        return
    if not os.path.isfile(config_path(root)):
        raise OrgError("aid-config.mdc is missing. Stop and run /setup-aid.")


def contracts_mode(root):
    paths = [
        os.path.join(root, ".aid", "ProjectRules.md"),
        config_path(root),
        os.path.join(root, ".aid", "CustomOrgRules.md"),
    ]
    for path in paths:
        if not os.path.isfile(path):
            continue
        match = CONTRACTS_RE.search(read_text(path))
        if match:
            return match.group(1).lower()
    return "on"


def agent_prompt_path(root, plugin_dir, agent):
    plugin_dir = plugin_dir or PLUGIN_DIR
    if contracts_mode(root) == "off":
        return os.path.join(plugin_dir, "legacy", "agents", "%s.md" % agent)
    return os.path.join(plugin_dir, "agents", "%s.md" % agent)


def confirmed_tol_slots(root):
    path = os.path.join(root, ".vmodel", "registries", "tol.json")
    slots = {}
    if not os.path.isfile(path):
        return slots
    try:
        data = json.loads(read_text(path))
    except ValueError:
        return slots
    if not isinstance(data, dict):
        return slots
    for node in data.values():
        if not isinstance(node, dict):
            continue
        if node.get("status") == "retired":
            continue
        if node.get("confirmed") is True and node.get("slot"):
            slots[node.get("slot")] = node
    return slots


def require_stack_for_task(root, agent, task):
    text = task or ""
    need_code = bool(CODE_TASK_RE.search(text)) or (agent == "adept" and bool(text))
    need_test = bool(TEST_TASK_RE.search(text)) or (agent == "test-master" and bool(text))
    if not need_code and not need_test:
        return
    if not os.path.isdir(os.path.join(root, ".vmodel")) and not os.path.isfile(config_path(root)):
        return
    slots = confirmed_tol_slots(root)
    if need_code and "language" not in slots:
        raise OrgError("code task needs a confirmed language slot")
    if need_test and "test_runner" not in slots:
        raise OrgError("test task needs a confirmed test_runner slot")


def team_roster_text(root, plugin_dir, team, agent):
    try:
        loaded = load_hierarchy(root, plugin_dir)
    except OrgError:
        return ""
    for row in loaded.get("teams") or []:
        if row.get("id") != team:
            continue
        members = row.get("members") or []
        return "leader: %s\nmembers: %s\nagent: %s" % (
            row.get("leader") or "",
            ", ".join(members),
            agent or "",
        )
    return ""


def lint_agent_files(plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    folder = os.path.join(plugin_dir, "agents")
    errors = []
    if not os.path.isdir(folder):
        raise OrgError("agents/ is missing")
    names = sorted(n for n in os.listdir(folder) if n.endswith(".md"))
    if len(names) != 11:
        errors.append("expected 11 agent files, found %d" % len(names))
    for name in names:
        agent = name[:-3]
        text = read_text(os.path.join(folder, name))
        if ".vmodel" in text:
            errors.append("%s names a .vmodel path" % name)
        if "/gate-" in text:
            errors.append("%s names a /gate- token" % name)
        for other, pattern in AGENT_NAME_RES.items():
            if other == agent:
                continue
            if pattern.search(text):
                errors.append("%s names agent %s" % (name, other))
    return errors


def extract_brief(text):
    if not text:
        return None
    idx = text.find("AID-BRIEF 1 sha256:")
    if idx < 0:
        return None
    block = text[idx:]
    if not block.endswith("\n"):
        block += "\n"
    return block


def brief_hash_ok(text):
    block = extract_brief(text)
    if not block or "\n" not in block:
        return False
    header, body = block.split("\n", 1)
    digest = header.split("sha256:", 1)[-1].strip()
    actual = hashlib.sha256(body.encode("utf-8")).hexdigest()
    return bool(digest) and digest == actual and "1 Locked rules" in body


def build_brief(merged, agent, team, issue=None, stage=None, task=None, record_id=None, root=".", code_dir=None, plugin_dir=None):
    require_stack_for_task(root, agent, task)
    locked = [r for r in merged["rules"] if r.locked]
    team_rules = [r for r in merged["rules"] if r.level == "team"]
    project_rules = [r for r in merged["rules"] if r.level == "project"]
    org_rules = [r for r in merged["rules"] if r.level in ("org", "custom")]
    task_lines = [
        "agent: %s" % agent,
        "team: %s" % (team or ""),
        "issue: %s" % (issue if issue is not None else ""),
        "stage: %s" % stage_brief_text(root, plugin_dir, stage),
        "task: %s" % (task or ""),
        "record: %s" % (record_id or ""),
    ]
    team_path = (merged.get("paths") or {}).get("team")
    roster = team_roster_text(root, plugin_dir, team, agent)
    team_block = team_prose(team_path, root)
    if roster:
        team_block = roster + "\n\n" + team_block
    sections = [
        "1 Locked rules",
        rule_block(locked),
        "",
        "2 Your task",
        "\n".join(task_lines),
        "",
        "3 Your team",
        team_block,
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
CONTRACTS_RE = re.compile(r"(?im)^\s*contracts:\s*(on|off)\s*$")
CODE_TASK_RE = re.compile(r"\b(code|implement|source)\b", re.I)
TEST_TASK_RE = re.compile(r"\b(tests?|tst)\b", re.I)
AGENT_NAME_RES = {
    "adept": re.compile(r"\badept\b", re.I),
    "functional-specs": re.compile(r"\bfunctional[- ]specs\b", re.I),
    "issue-manager": re.compile(r"\bissue[- ]manager\b", re.I),
    "last-boss": re.compile(r"\blast[- ]boss\b", re.I),
    "req-guardian": re.compile(r"\breq[- ]guardian\b", re.I),
    "researcher": re.compile(r"\bresearcher\b", re.I),
    "ssot-gate": re.compile(r"\bssot[- ]gate\b", re.I),
    "system-designer": re.compile(r"\bsystem[- ]designer\b", re.I),
    "test-master": re.compile(r"\btest[- ]master\b|\btest engineer\b", re.I),
    "tools-manager": re.compile(r"\btools[- ]manager\b", re.I),
    "unit-designer": re.compile(r"\bunit[- ]designer\b", re.I),
}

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


STAGE_ID_RE = re.compile(r"^[A-Za-z0-9.-]+$")
RECORD_KINDS = (
    "USR", "REQ", "FNC", "API", "CMP", "INT", "UNT", "TST",
    "TOL", "RSH", "STD", "VOC", "EVD",
)
TEST_LEVELS = ("unit", "integration", "system", "acceptance")
STAGE_COLOURS = (
    "violet", "blue", "teal", "green", "orange", "pink", "yellow", "grey",
)
RECORD_TOKEN_RE = re.compile(
    r"^(USR|REQ|FNC|API|CMP|INT|UNT|TST|TOL|RSH|STD|VOC|EVD)"
    r"(?::(unit|integration|system|acceptance))?(\*)?$"
)


def default_stages_path(plugin_dir=None):
    return os.path.join(plugin_dir or PLUGIN_DIR, "contracts", "EngineeringStage.default.md")


def stages_path(root, aid_dir=None):
    base = aid_dir or os.path.join(root, ".aid")
    return os.path.join(base, "EngineeringStage.md")


def split_csv(text):
    if not text:
        return []
    return [part.strip() for part in text.split(",") if part.strip()]


def join_csv(items):
    return ", ".join(items or [])


def split_md_row(line):
    text = line.strip()
    if text.startswith("|"):
        text = text[1:]
    if text.endswith("|"):
        text = text[:-1]
    return [cell.strip() for cell in text.split("|")]


def is_md_separator(cells):
    if not cells:
        return False
    for cell in cells:
        body = cell.replace(":", "").replace("-", "").strip()
        if body or "-" not in cell:
            return False
    return True


def parse_stage_row(cells, source, unused):
    if len(cells) < 6:
        raise OrgError("%s: stage row needs Id, Name, Teams, Records, Colour, Was" % source)
    sid = cells[0]
    if not sid:
        raise OrgError("%s: stage id is empty" % source)
    return {
        "id": sid,
        "name": cells[1],
        "teams": split_csv(cells[2]),
        "records": split_csv(cells[3]),
        "colour": cells[4],
        "was": split_csv(cells[5]),
        "unused": unused,
    }


def parse_stages(text, source="EngineeringStage.md"):
    stages = []
    unused = []
    descriptions = {}
    section = None
    header_seen = False
    for raw in (text or "").splitlines():
        line = raw.rstrip()
        if line.startswith("## "):
            title = line[3:].strip().lower()
            if title == "stages":
                section = "stages"
            elif title == "not in use":
                section = "unused"
            elif title == "descriptions":
                section = "descriptions"
            else:
                section = None
            header_seen = False
            continue
        if section == "descriptions":
            if ":" in line and not line.startswith("#"):
                key, value = line.split(":", 1)
                key = key.strip()
                if key:
                    descriptions[key] = value.strip()
            continue
        if section not in ("stages", "unused"):
            continue
        if not line.startswith("|"):
            continue
        cells = split_md_row(line)
        if not header_seen:
            header_seen = True
            continue
        if is_md_separator(cells):
            continue
        row = parse_stage_row(cells, source, section == "unused")
        if section == "unused":
            unused.append(row)
        else:
            stages.append(row)
    return {
        "stages": stages,
        "unused": unused,
        "descriptions": descriptions,
        "text": text,
        "source": source,
    }


def format_stage_row(row):
    return "| %s | %s | %s | %s | %s | %s |" % (
        row.get("id") or "",
        row.get("name") or "",
        join_csv(row.get("teams")),
        join_csv(row.get("records")),
        row.get("colour") or "",
        join_csv(row.get("was")),
    )


def format_stages(catalog):
    lines = [
        "# Engineering stages",
        "",
        "Based on the process names of Automotive SPICE® 4.1. Rows are in display order.",
        "Work may start in any stage at any time.",
        "These defaults use only those process ids and names. They are not a claim of compliance or of a capability level.",
        "Source: https://vda-qmc.de/wp-content/uploads/2026/09/Automotive-SPICE-PAM-v41.pdf",
        "",
        "## Stages",
        "| Id | Name | Teams | Records | Colour | Was |",
        "|---|---|---|---|---|---|",
    ]
    for row in catalog.get("stages") or []:
        lines.append(format_stage_row(row))
    lines.extend([
        "",
        "## Not in use",
        "Move a row up to use it.",
        "| Id | Name | Teams | Records | Colour | Was |",
        "|---|---|---|---|---|---|",
    ])
    for row in catalog.get("unused") or []:
        lines.append(format_stage_row(row))
    descriptions = catalog.get("descriptions") or {}
    if descriptions:
        lines.extend(["", "## Descriptions"])
        for row in (catalog.get("stages") or []) + (catalog.get("unused") or []):
            text = descriptions.get(row["id"])
            if text:
                lines.append("%s: %s" % (row["id"], text))
        for key in descriptions:
            known = set(row["id"] for row in (catalog.get("stages") or []) + (catalog.get("unused") or []))
            if key not in known:
                lines.append("%s: %s" % (key, descriptions[key]))
    lines.append("")
    return "\n".join(lines)


def record_home_key(token):
    match = RECORD_TOKEN_RE.match(token)
    if not match:
        return None
    kind, level, home = match.group(1), match.group(2), match.group(3)
    if kind == "TST":
        if not level:
            return None
        key = "TST:%s" % level
    else:
        if level:
            return None
        key = kind
    if home:
        return key
    return None


def record_kind_ok(token):
    match = RECORD_TOKEN_RE.match(token)
    if not match:
        return False
    kind, level = match.group(1), match.group(2)
    if kind == "TST":
        return level in TEST_LEVELS
    return level is None


def all_stage_rows(catalog):
    return list(catalog.get("stages") or []) + list(catalog.get("unused") or [])


def find_stage_row(catalog, sid):
    for row in all_stage_rows(catalog):
        if row["id"] == sid:
            return row
    return None


def resolve_stage(catalog, token):
    if not token:
        return None
    value = token
    if value.startswith("stage:"):
        value = value[6:]
    for row in catalog.get("stages") or []:
        if row["id"] == value or value in (row.get("was") or []):
            return row
    return None


def hierarchy_team_ids(root, plugin_dir=None, aid_dir=None):
    loaded = load_hierarchy(root, plugin_dir, aid_dir)
    return [team["id"] for team in loaded.get("teams") or []]


def validate_stages(catalog, root=".", plugin_dir=None, aid_dir=None):
    stages = catalog.get("stages") or []
    unused = catalog.get("unused") or []
    if not stages:
        raise OrgError("at least one stage is required")
    seen_ids = {}
    seen_was = {}
    homes = {}
    teams = set(hierarchy_team_ids(root, plugin_dir, aid_dir))
    for row in stages + unused:
        sid = row.get("id") or ""
        if not STAGE_ID_RE.match(sid):
            raise OrgError("stage id %s must use letters, digits, dots and dashes" % sid)
        if sid in seen_ids:
            raise OrgError("duplicate stage id %s" % sid)
        if sid in seen_was:
            raise OrgError("stage id %s is already a Was value" % sid)
        seen_ids[sid] = row
        colour = row.get("colour") or ""
        if colour and colour not in STAGE_COLOURS:
            raise OrgError("unknown colour %s on %s" % (colour, sid))
        for team in row.get("teams") or []:
            if team not in teams:
                raise OrgError("unknown team %s on stage %s" % (team, sid))
        for token in row.get("records") or []:
            if not record_kind_ok(token):
                raise OrgError("unknown record %s on stage %s" % (token, sid))
            home = record_home_key(token)
            if home:
                if home in homes:
                    raise OrgError("record %s has more than one home" % home)
                homes[home] = sid
        for old in row.get("was") or []:
            if not STAGE_ID_RE.match(old):
                raise OrgError("Was value %s must use letters, digits, dots and dashes" % old)
            if old in seen_ids:
                raise OrgError("Was value %s is already a stage id" % old)
            if old in seen_was:
                raise OrgError("duplicate Was value %s" % old)
            seen_was[old] = sid
    catalog["homes"] = homes
    return catalog


def load_default_stages(plugin_dir=None):
    path = default_stages_path(plugin_dir)
    if not os.path.isfile(path):
        raise OrgError("contracts/EngineeringStage.default.md is missing")
    return parse_stages(read_text(path), rel_source(path, plugin_dir or PLUGIN_DIR))


def load_stages(root, plugin_dir=None, aid_dir=None):
    aid_dir = aid_dir or os.path.join(root, ".aid")
    path = stages_path(root, aid_dir)
    if os.path.isfile(path):
        catalog = parse_stages(read_text(path), rel_source(path, root))
        catalog["source_kind"] = "file"
        catalog["path"] = path
    else:
        catalog = load_default_stages(plugin_dir)
        catalog["source_kind"] = "default"
        catalog["path"] = default_stages_path(plugin_dir)
    return validate_stages(catalog, root, plugin_dir, aid_dir)


def write_text(path, text):
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def save_stages(catalog, root, aid_dir=None):
    path = stages_path(root, aid_dir)
    write_text(path, format_stages(catalog))
    return path


def editable_stages(root, plugin_dir=None, aid_dir=None):
    catalog = load_stages(root, plugin_dir, aid_dir)
    catalog["stages"] = [dict(row) for row in catalog.get("stages") or []]
    catalog["unused"] = [dict(row) for row in catalog.get("unused") or []]
    catalog["descriptions"] = dict(catalog.get("descriptions") or {})
    return catalog


def commit_stages(catalog, root, plugin_dir=None, aid_dir=None):
    validate_stages(catalog, root, plugin_dir, aid_dir)
    save_stages(catalog, root, aid_dir)
    return load_stages(root, plugin_dir, aid_dir)


def add_stage(root, sid, name, teams=None, records=None, colour="", was=None, index=None, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    if find_stage_row(catalog, sid):
        raise OrgError("duplicate stage id %s" % sid)
    row = {
        "id": sid,
        "name": name or sid,
        "teams": list(teams or []),
        "records": list(records or []),
        "colour": colour or "",
        "was": list(was or []),
        "unused": False,
    }
    stages = catalog["stages"]
    if index is None or index >= len(stages):
        stages.append(row)
    else:
        if index < 0:
            raise OrgError("stage index must be >= 0")
        stages.insert(index, row)
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def rename_stage(root, sid, name, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    row = find_stage_row(catalog, sid)
    if not row:
        raise OrgError("unknown stage %s" % sid)
    row["name"] = name
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def reorder_stage(root, sid, index, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    stages = catalog["stages"]
    pos = None
    for i, row in enumerate(stages):
        if row["id"] == sid:
            pos = i
            break
    if pos is None:
        raise OrgError("unknown stage %s" % sid)
    if index < 0 or index >= len(stages):
        raise OrgError("stage index out of range")
    row = stages.pop(pos)
    stages.insert(index, row)
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def change_stage_id(root, sid, new_id, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    row = find_stage_row(catalog, sid)
    if not row:
        raise OrgError("unknown stage %s" % sid)
    if not STAGE_ID_RE.match(new_id or ""):
        raise OrgError("stage id %s must use letters, digits, dots and dashes" % new_id)
    if new_id != sid and find_stage_row(catalog, new_id):
        raise OrgError("duplicate stage id %s" % new_id)
    was = list(row.get("was") or [])
    if sid not in was:
        was.insert(0, sid)
    if new_id in was:
        was = [item for item in was if item != new_id]
    descriptions = catalog.get("descriptions") or {}
    if sid in descriptions and new_id not in descriptions:
        descriptions[new_id] = descriptions.pop(sid)
    row["id"] = new_id
    row["was"] = was
    catalog["descriptions"] = descriptions
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def remove_stage(root, sid, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    before = len(catalog["stages"]) + len(catalog["unused"])
    catalog["stages"] = [row for row in catalog["stages"] if row["id"] != sid]
    catalog["unused"] = [row for row in catalog["unused"] if row["id"] != sid]
    after = len(catalog["stages"]) + len(catalog["unused"])
    if after == before:
        raise OrgError("unknown stage %s" % sid)
    catalog.get("descriptions", {}).pop(sid, None)
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def map_stage_teams(root, sid, teams, plugin_dir=None, aid_dir=None):
    catalog = editable_stages(root, plugin_dir, aid_dir)
    row = find_stage_row(catalog, sid)
    if not row:
        raise OrgError("unknown stage %s" % sid)
    row["teams"] = list(teams or [])
    return commit_stages(catalog, root, plugin_dir, aid_dir)


def compare_stages(default, repo):
    left = {}
    right = {}
    left_order = []
    right_order = []
    for row in all_stage_rows(default):
        left[row["id"]] = row
        left_order.append(row["id"])
    for row in all_stage_rows(repo):
        right[row["id"]] = row
        right_order.append(row["id"])
    lines = []
    for sid in left_order:
        if sid not in right:
            lines.append("only in defaults: %s" % sid)
    for sid in right_order:
        if sid not in left:
            lines.append("only in repo: %s" % sid)
    for sid in left_order:
        if sid not in right:
            continue
        a = left[sid]
        b = right[sid]
        if (a.get("name") or "") != (b.get("name") or ""):
            lines.append("changed %s name: %s -> %s" % (sid, a.get("name") or "", b.get("name") or ""))
        if list(a.get("teams") or []) != list(b.get("teams") or []):
            lines.append("changed %s teams: %s -> %s" % (sid, join_csv(a.get("teams")), join_csv(b.get("teams"))))
        if list(a.get("records") or []) != list(b.get("records") or []):
            lines.append("changed %s records: %s -> %s" % (sid, join_csv(a.get("records")), join_csv(b.get("records"))))
        if (a.get("colour") or "") != (b.get("colour") or ""):
            lines.append("changed %s colour: %s -> %s" % (sid, a.get("colour") or "", b.get("colour") or ""))
        if list(a.get("was") or []) != list(b.get("was") or []):
            lines.append("changed %s was: %s -> %s" % (sid, join_csv(a.get("was")), join_csv(b.get("was"))))
        if bool(a.get("unused")) != bool(b.get("unused")):
            lines.append("changed %s section" % sid)
    if left_order != right_order and set(left_order) == set(right_order):
        lines.append("order differs")
    elif [sid for sid in left_order if sid in right] != [sid for sid in right_order if sid in left]:
        if "order differs" not in lines:
            lines.append("order differs")
    return lines


def issue_labels(issue):
    labels = issue.get("labels") if isinstance(issue, dict) else None
    names = []
    for item in labels or []:
        if isinstance(item, dict):
            name = item.get("name") or item.get("id") or ""
        else:
            name = str(item)
        if name:
            names.append(name)
    return names


def issue_is_open(issue):
    if not isinstance(issue, dict):
        return True
    if "open" in issue:
        return bool(issue.get("open"))
    state = str(issue.get("state") or "open").lower()
    return state != "closed"


def issue_stage_warnings(catalog, issues):
    warnings = []
    for issue in issues or []:
        if not issue_is_open(issue):
            continue
        number = issue.get("number") if isinstance(issue, dict) else None
        label = "#%s" % number if number is not None else "issue"
        stages = [name for name in issue_labels(issue) if name.startswith("stage:")]
        if len(stages) != 1:
            warnings.append("%s: expected exactly one stage: label" % label)
            if not stages:
                continue
        for name in stages:
            token = name[6:]
            if not resolve_stage(catalog, token):
                warnings.append("%s: unknown stage %s" % (label, token))
    return warnings


def load_issues_file(path):
    data = load_json_file(path)
    if isinstance(data, dict) and isinstance(data.get("issues"), list):
        return data["issues"]
    if isinstance(data, list):
        return data
    raise OrgError("%s: issues must be a list" % path)


def stage_brief_text(root, plugin_dir, stage):
    if not stage:
        return ""
    try:
        catalog = load_stages(root, plugin_dir)
    except OrgError:
        return stage
    row = resolve_stage(catalog, stage)
    if not row:
        return stage
    team = (row.get("teams") or [""])[0]
    if team:
        return "%s %s (%s)" % (row["id"], row.get("name") or "", team)
    return "%s %s" % (row["id"], row.get("name") or "")


def parse_args(argv):
    p = argparse.ArgumentParser(prog="aid_org.py")
    p.add_argument("command", choices=("merge", "brief", "check", "hierarchy", "stages", "agents", "contracts"))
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
    p.add_argument("--compare", action="store_true")
    p.add_argument("--issues")
    p.add_argument("--name")
    p.add_argument("--new-id")
    p.add_argument("--teams")
    p.add_argument("--records")
    p.add_argument("--colour")
    p.add_argument("--was")
    p.add_argument("--index", type=int)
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


def print_stage_warnings(catalog, issues_path):
    if not issues_path:
        return
    warnings = issue_stage_warnings(catalog, load_issues_file(issues_path))
    for line in warnings:
        print("warning: %s" % line)


def stages_main(args, root, plugin_dir):
    action = args.action or "check"
    if args.compare:
        default = validate_stages(load_default_stages(plugin_dir), root, plugin_dir)
        path = stages_path(root)
        if os.path.isfile(path):
            repo = load_stages(root, plugin_dir)
            print("defaults: %s" % rel_source(default_stages_path(plugin_dir), plugin_dir))
            print("repo: %s" % rel_source(path, root))
            lines = compare_stages(default, repo)
            if not lines:
                print("same")
            else:
                for line in lines:
                    print(line)
        else:
            print("repo file missing; built-in defaults apply")
        return 0
    if action in (None, "check"):
        catalog = load_stages(root, plugin_dir)
        print("ok")
        print_stage_warnings(catalog, args.issues)
        return 0
    if action == "add":
        if not args.id or not args.name:
            raise OrgError("stages add needs --id and --name")
        add_stage(
            root,
            args.id,
            args.name,
            teams=split_csv(args.teams),
            records=split_csv(args.records),
            colour=args.colour or "",
            was=split_csv(args.was),
            index=args.index,
            plugin_dir=plugin_dir,
        )
        print("ok")
        return 0
    if action == "rename":
        if not args.id or args.name is None:
            raise OrgError("stages rename needs --id and --name")
        rename_stage(root, args.id, args.name, plugin_dir)
        print("ok")
        return 0
    if action == "reorder":
        if not args.id or args.index is None:
            raise OrgError("stages reorder needs --id and --index")
        reorder_stage(root, args.id, args.index, plugin_dir)
        print("ok")
        return 0
    if action == "change-id":
        if not args.id or not args.new_id:
            raise OrgError("stages change-id needs --id and --new-id")
        change_stage_id(root, args.id, args.new_id, plugin_dir)
        print("ok")
        return 0
    if action == "remove":
        if not args.id:
            raise OrgError("stages remove needs --id")
        remove_stage(root, args.id, plugin_dir)
        print("ok")
        return 0
    if action == "map":
        if not args.id or args.teams is None:
            raise OrgError("stages map needs --id and --teams")
        map_stage_teams(root, args.id, split_csv(args.teams), plugin_dir)
        print("ok")
        return 0
    raise OrgError("unknown stages action %s" % action)


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    root = os.path.abspath(args.root)
    plugin_dir = os.path.abspath(args.plugin) if args.plugin else PLUGIN_DIR
    try:
        if args.command == "hierarchy":
            return hierarchy_main(args, root, plugin_dir)
        if args.command == "stages":
            return stages_main(args, root, plugin_dir)
        if args.command == "contracts":
            print(contracts_mode(root))
            return 0
        if args.command == "agents":
            action = args.action or "check"
            if action == "check":
                errors = lint_agent_files(plugin_dir)
                if errors:
                    for line in errors:
                        print(line, file=sys.stderr)
                    return 1
                print("ok")
                return 0
            if action == "path":
                if not args.agent:
                    raise OrgError("agents path needs --agent")
                path = agent_prompt_path(root, plugin_dir, args.agent)
                if not os.path.isfile(path):
                    raise OrgError("agent file missing: %s" % path)
                print(path)
                return 0
            raise OrgError("unknown agents action %s" % action)
        if args.command == "brief" and (not args.agent or not args.team):
            raise OrgError("brief needs --agent and --team")
        if args.command == "brief":
            require_setup(root, plugin_dir)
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
            plugin_dir=plugin_dir,
        )
        sys.stdout.write(text)
        return 0
    except OrgError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
