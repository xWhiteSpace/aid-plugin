#!/usr/bin/env python3
"""Read, merge and validate AID contracts and print a brief.

Usage:
  python3 aid_org.py merge [--root DIR] [--team TEAM]
  python3 aid_org.py brief --agent NAME --team TEAM [--issue N] [--stage ID]
                           [--task TEXT] [--id RECORD] [--root DIR] [--code DIR]
  python3 aid_org.py check [--root DIR] [--team TEAM]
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


def parse_args(argv):
    p = argparse.ArgumentParser(prog="aid_org.py")
    p.add_argument("command", choices=("merge", "brief", "check"))
    p.add_argument("--root", default=".")
    p.add_argument("--team")
    p.add_argument("--agent")
    p.add_argument("--issue", type=int)
    p.add_argument("--stage")
    p.add_argument("--task")
    p.add_argument("--id")
    p.add_argument("--code")
    p.add_argument("--plugin")
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    root = os.path.abspath(args.root)
    plugin_dir = os.path.abspath(args.plugin) if args.plugin else PLUGIN_DIR
    try:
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
