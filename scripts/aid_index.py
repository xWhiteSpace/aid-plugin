#!/usr/bin/env python3
"""Build and query the local SQLite index of AID items and links.

Usage:
  python3 aid_index.py build [--root DIR] [--code DIR] [--github PATH] [--gh]
  python3 aid_index.py rebuild [--root DIR] [--code DIR] [--github PATH] [--gh]
  python3 aid_index.py flow --start ID [--root DIR] [--hops N]
  python3 aid_index.py query --sql SQL [--root DIR]
  python3 aid_index.py dump [--root DIR]
  python3 aid_index.py add --from ID --type TYPE --to ID [--by NAME] [--note TEXT] [--root DIR]
  python3 aid_index.py hide --from ID --type TYPE --to ID [--by NAME] [--note TEXT] [--root DIR]
  python3 aid_index.py show --from ID --type TYPE --to ID [--root DIR]
  python3 aid_index.py remove --from ID --type TYPE --to ID [--root DIR]
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PLUGIN_DIR = os.path.dirname(SCRIPT_DIR)
sys.path.insert(0, SCRIPT_DIR)

from vmodel_common import ID_RE, load as load_vmodel  # noqa: E402
from vmodel_lint import collect_traces  # noqa: E402
import aid_org  # noqa: E402

SCHEMA = """
PRAGMA foreign_keys = ON;
PRAGMA user_version = 1;

CREATE TABLE source (
  ref        TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('file','github','vmodel')),
  etag       TEXT,
  sha        TEXT,
  synced_at  TEXT NOT NULL
);

CREATE TABLE item (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL CHECK (type IN
             ('agent','team','contract','stage','issue','pr','file','record','test','evidence')),
  title      TEXT NOT NULL,
  status     TEXT,
  stage      TEXT,
  team       TEXT,
  url        TEXT,
  source_ref TEXT NOT NULL REFERENCES source(ref) ON DELETE CASCADE,
  data       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  updated_at TEXT
);
CREATE INDEX item_type ON item(type, status);
CREATE INDEX item_stage ON item(stage);

CREATE TABLE link_type (
  id         TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  reverse    TEXT NOT NULL,
  from_types TEXT NOT NULL CHECK (json_valid(from_types)),
  to_types   TEXT NOT NULL CHECK (json_valid(to_types)),
  out_limit  TEXT NOT NULL,
  in_limit   TEXT NOT NULL,
  flow       TEXT NOT NULL CHECK (flow IN ('forward','reverse','none')),
  loops      INTEGER NOT NULL CHECK (loops IN (0,1)),
  store      TEXT NOT NULL,
  can_hide   INTEGER NOT NULL CHECK (can_hide IN (0,1)),
  look       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(look))
);

CREATE TABLE link (
  from_id    TEXT NOT NULL,
  type       TEXT NOT NULL REFERENCES link_type(id),
  to_id      TEXT NOT NULL,
  origin     TEXT NOT NULL CHECK (origin IN ('default','github','published','user')),
  state      TEXT NOT NULL DEFAULT 'live' CHECK (state IN ('live','proposed')),
  hidden     INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)),
  added_by   TEXT,
  added_at   TEXT,
  note       TEXT,
  source_ref TEXT NOT NULL REFERENCES source(ref) ON DELETE CASCADE,
  PRIMARY KEY (from_id, type, to_id)
);
CREATE INDEX link_to ON link(to_id, type);

CREATE TABLE event (
  id         INTEGER PRIMARY KEY,
  at         TEXT NOT NULL,
  item_id    TEXT NOT NULL,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  detail     TEXT,
  url        TEXT
);
CREATE INDEX event_item ON event(item_id, at);

CREATE VIEW shown_link AS SELECT * FROM link WHERE hidden = 0;

CREATE VIEW broken_link AS
  SELECT l.* FROM link l
  WHERE NOT EXISTS (SELECT 1 FROM item WHERE id = l.from_id)
     OR NOT EXISTS (SELECT 1 FROM item WHERE id = l.to_id);

CREATE VIEW flow_link AS
  SELECT CASE t.flow WHEN 'reverse' THEN l.to_id ELSE l.from_id END AS src,
         CASE t.flow WHEN 'reverse' THEN l.from_id ELSE l.to_id END AS dst,
         l.type
  FROM shown_link l JOIN link_type t ON t.id = l.type
  WHERE t.flow <> 'none' AND l.state = 'live';

CREATE VIEW waiting AS
  SELECT l.to_id AS issue_id, l.from_id AS waits_for
  FROM link l LEFT JOIN item b ON b.id = l.from_id
  WHERE l.type = 'blocks' AND COALESCE(b.status, '') <> 'Done';

CREATE VIEW startable AS
  SELECT i.* FROM item i
  WHERE i.type = 'issue' AND i.status = 'Ready'
    AND NOT EXISTS (SELECT 1 FROM waiting w WHERE w.issue_id = i.id);

CREATE VIEW test_result AS
  SELECT t.id AS test_id, json_extract(t.data, '$.level') AS level,
         (SELECT json_extract(e.data, '$.outcome')
          FROM link l JOIN item e ON e.id = l.from_id
          WHERE l.type = 'evidences' AND l.state = 'live' AND l.to_id = t.id
          ORDER BY json_extract(e.data, '$.ran_at') DESC LIMIT 1) AS outcome
  FROM item t WHERE t.type = 'test' AND COALESCE(t.status, '') <> 'retired';

CREATE VIEW requirement_status AS
  SELECT r.id,
         CASE
           WHEN SUM(x.outcome = 'fail') > 0 THEN 'failing'
           WHEN SUM(x.level = 'acceptance') > 0
            AND SUM(COALESCE(x.outcome, '') = 'pass') = COUNT(x.test_id) THEN 'proven'
           ELSE 'not proven'
         END AS proof
  FROM item r
  LEFT JOIN link v ON v.type = 'verifies' AND v.state = 'live' AND v.to_id = r.id
  LEFT JOIN test_result x ON x.test_id = v.from_id
  WHERE r.type = 'record' AND r.id LIKE 'record:REQ-%'
  GROUP BY r.id;
"""

FLOW_SQL = """
WITH RECURSIVE down(id, depth) AS (
  SELECT :start, 0
  UNION
  SELECT l.dst, d.depth + 1 FROM flow_link l JOIN down d ON l.src = d.id WHERE d.depth < :hops
)
SELECT DISTINCT id FROM down
"""

UP_SQL = """
WITH RECURSIVE up(id, depth) AS (
  SELECT :start, 0
  UNION
  SELECT l.src, u.depth + 1 FROM flow_link l JOIN up u ON l.dst = u.id WHERE u.depth < :hops
)
SELECT DISTINCT id FROM up
"""

REL_KEYS = ("op", "from", "type", "to", "by", "at", "note")
CLOSE_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b",
    re.I,
)
LOOKS = {
    "leads": {"colour": "#b39ddb", "line": "solid"},
    "member_of": {"colour": "#b39ddb", "line": "solid"},
    "reports_to": {"colour": "#b39ddb", "line": "solid"},
    "governs": {"colour": "#b39ddb", "line": "solid"},
    "default_team": {"colour": "#b39ddb", "line": "solid"},
    "in_stage": {"colour": "#6cb6ff", "line": "solid"},
    "assigned_to": {"colour": "#6cb6ff", "line": "solid"},
    "blocks": {"colour": "#ff6b6b", "line": "solid"},
    "closes": {"colour": "#6cb6ff", "line": "solid"},
    "changes": {"colour": "#6cb6ff", "line": "solid"},
    "delivers": {"colour": "#6cb6ff", "line": "solid"},
    "derives": {"colour": "#4fd1c5", "line": "solid"},
    "implements": {"colour": "#4fd1c5", "line": "solid"},
    "allocated_to": {"colour": "#4fd1c5", "line": "solid"},
    "integrates_with": {"colour": "#4fd1c5", "line": "solid"},
    "depends_on": {"colour": "#4fd1c5", "line": "solid"},
    "refines": {"colour": "#4fd1c5", "line": "solid"},
    "verifies": {"colour": "#4fd1c5", "line": "solid"},
    "evidences": {"colour": "#57d38c", "line": "solid"},
    "uses": {"colour": "#4fd1c5", "line": "solid"},
    "supersedes": {"colour": "#4fd1c5", "line": "solid"},
    "coded_in": {"colour": "#ffa657", "line": "solid"},
    "tested_in": {"colour": "#ffa657", "line": "solid"},
    "documents": {"colour": "#a0a7b4", "line": "dotted"},
    "relates_to": {"colour": "#a0a7b4", "line": "dotted"},
}
SKIP_WALK = {".git", "node_modules", ".vmodel", "__pycache__", ".venv", "venv", ".aid"}
ORIGIN_RANK = {"default": 0, "published": 1, "github": 2, "user": 3}


class IndexError_(Exception):
    pass


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def product_root(root):
    root = os.path.abspath(root)
    if os.path.basename(root) == ".vmodel":
        return os.path.dirname(root)
    return root


def aid_dir(root):
    return os.path.join(product_root(root), ".aid")


def vmodel_dir(root):
    return os.path.join(product_root(root), ".vmodel")


def cache_path(root):
    return os.path.join(aid_dir(root), "cache", "index.sqlite")


def relationships_path(root):
    return os.path.join(aid_dir(root), "relationships.jsonl")


def link_types_path(root):
    return os.path.join(aid_dir(root), "link-types.json")


def default_types_path(plugin_dir=None):
    return os.path.join(plugin_dir or PLUGIN_DIR, "contracts", "relationships.default.json")


def sha_bytes(data):
    return hashlib.sha256(data).hexdigest()


def sha_file(path):
    if not path or not os.path.isfile(path):
        return None
    with open(path, "rb") as f:
        return sha_bytes(f.read())


def read_json(path, default=None):
    if not path or not os.path.isfile(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def record_item_id(nid):
    if not nid:
        return nid
    if nid.startswith("record:") or nid.startswith("file:") or ":" in nid.split("/")[0]:
        if nid.startswith(("agent:", "team:", "contract:", "stage:", "issue:", "pr:", "file:", "record:")):
            return nid
    if ID_RE.match(nid):
        return "record:" + nid
    return "file:" + nid.replace("\\", "/")


def item_kind_for_record(nid, node=None):
    kind = None
    if node:
        kind = node.get("kind")
    if not kind and nid:
        raw = nid[7:] if nid.startswith("record:") else nid
        m = ID_RE.match(raw)
        if m:
            kind = m.group(1)
    if kind == "TST":
        return "test"
    if kind == "EVD":
        return "evidence"
    return "record"


def record_token(item_id, item_type):
    if item_type == "test":
        return "test"
    if item_type == "evidence":
        return "evidence"
    if item_type == "record" and item_id.startswith("record:"):
        raw = item_id[7:]
        m = ID_RE.match(raw)
        if m:
            return "record:" + m.group(1)
        return "record"
    return item_type


def type_allows(spec, ends, item_id, item_type):
    token = record_token(item_id, item_type)
    for allowed in ends or []:
        if allowed == "*":
            return True
        if allowed == token or allowed == item_type:
            return True
        if allowed == "record" and item_type in ("record", "test", "evidence"):
            return True
    return False


def rel_sort_key(row):
    return (row.get("from") or "", row.get("type") or "", row.get("to") or "", row.get("op") or "")


def format_rel_line(row):
    out = {}
    for key in REL_KEYS:
        if key in row and row[key] is not None:
            out[key] = row[key]
    for key, value in row.items():
        if key not in out:
            out[key] = value
    return json.dumps(out, ensure_ascii=False, separators=(",", ":"))


def read_relationship_rows(root):
    path = relationships_path(root)
    rows = []
    raw = []
    if not os.path.isfile(path):
        return rows, raw
    with open(path, encoding="utf-8") as f:
        for line in f:
            text = line.rstrip("\n")
            if not text.strip():
                continue
            raw.append(text)
            rows.append(json.loads(text))
    return rows, raw


def write_relationship_rows(root, rows, kept_raw=None):
    path = relationships_path(root)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    packed = []
    raw_map = {}
    if kept_raw:
        for text in kept_raw:
            try:
                item = json.loads(text)
            except ValueError:
                continue
            raw_map[rel_sort_key(item) + (text,)] = text
            raw_map[rel_sort_key(item)] = text
    ordered = sorted(rows, key=rel_sort_key)
    lines = []
    for row in ordered:
        key = rel_sort_key(row)
        original = None
        if kept_raw:
            original = raw_map.get(key)
        if original is not None:
            try:
                parsed = json.loads(original)
            except ValueError:
                parsed = None
            if parsed == row:
                lines.append(original)
                continue
        lines.append(format_rel_line(row))
        packed.append(row)
    with open(path, "w", encoding="utf-8") as f:
        for line in lines:
            f.write(line + "\n")
    return path


def same_link(row, frm, typ, to, op=None):
    if row.get("from") != frm or row.get("type") != typ or row.get("to") != to:
        return False
    if op and row.get("op") != op:
        return False
    return True


def add_relationship(root, frm, typ, to, by=None, note=None, at=None):
    rows, raw = read_relationship_rows(root)
    for row in rows:
        if same_link(row, frm, typ, to, "add"):
            return row
    item = {"op": "add", "from": frm, "type": typ, "to": to}
    if by:
        item["by"] = by
    item["at"] = at or now_iso()
    if note is not None:
        item["note"] = note
    rows.append(item)
    write_relationship_rows(root, rows, kept_raw=raw)
    return item


def hide_relationship(root, frm, typ, to, by=None, note=None, at=None):
    rows, raw = read_relationship_rows(root)
    for row in rows:
        if same_link(row, frm, typ, to, "hide"):
            return row
    item = {"op": "hide", "from": frm, "type": typ, "to": to}
    if by:
        item["by"] = by
    item["at"] = at or now_iso()
    if note is not None:
        item["note"] = note
    rows.append(item)
    write_relationship_rows(root, rows, kept_raw=raw)
    return item


def show_relationship(root, frm, typ, to):
    rows, raw = read_relationship_rows(root)
    keep = []
    keep_raw = []
    for row, text in zip(rows, raw):
        if same_link(row, frm, typ, to, "hide"):
            continue
        keep.append(row)
        keep_raw.append(text)
    write_relationship_rows(root, keep, kept_raw=keep_raw)
    return True


def remove_relationship(root, frm, typ, to):
    rows, raw = read_relationship_rows(root)
    keep = []
    keep_raw = []
    for row, text in zip(rows, raw):
        if same_link(row, frm, typ, to, "add"):
            continue
        keep.append(row)
        keep_raw.append(text)
    write_relationship_rows(root, keep, kept_raw=keep_raw)
    return True


def load_builtin_types(plugin_dir=None):
    path = default_types_path(plugin_dir)
    data = read_json(path, [])
    if not isinstance(data, list):
        raise IndexError_("relationships.default.json must be a list")
    return data


def load_custom_types(root):
    data = read_json(link_types_path(root), {}) or {}
    if not isinstance(data, dict):
        return [], {}
    types = data.get("types") or []
    look = data.get("look") or {}
    return types, look


def type_row(spec, look_over=None):
    tid = spec.get("id")
    look = dict(LOOKS.get(tid) or spec.get("look") or {})
    if look_over and tid in look_over:
        look.update(look_over[tid] or {})
    if spec.get("look"):
        look.update(spec.get("look") or {})
    loops = spec.get("loops")
    hide = spec.get("hide")
    if "can_hide" in spec:
        hide = spec.get("can_hide")
    return {
        "id": tid,
        "label": spec.get("label") or tid,
        "reverse": spec.get("reverse") or spec.get("label") or tid,
        "from_types": json.dumps(spec.get("from") or spec.get("from_types") or ["*"]),
        "to_types": json.dumps(spec.get("to") or spec.get("to_types") or ["*"]),
        "out_limit": spec.get("out") or spec.get("out_limit") or "0..*",
        "in_limit": spec.get("in") or spec.get("in_limit") or "0..*",
        "flow": spec.get("flow") or "none",
        "loops": 1 if loops else 0,
        "store": spec.get("store") or "links",
        "can_hide": 1 if hide else 0,
        "look": json.dumps(look, ensure_ascii=False),
    }


def git_files(root):
    try:
        out = subprocess.check_output(
            ["git", "-C", root, "ls-files"],
            stderr=subprocess.DEVNULL,
        )
        names = [line.strip() for line in out.decode("utf-8").splitlines() if line.strip()]
        if names:
            return names
    except (OSError, subprocess.CalledProcessError):
        pass
    found = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_WALK]
        for name in filenames:
            rel = os.path.relpath(os.path.join(dirpath, name), root).replace("\\", "/")
            found.append(rel)
    return found


def git_sha(root):
    try:
        out = subprocess.check_output(
            ["git", "-C", root, "rev-parse", "HEAD"],
            stderr=subprocess.DEVNULL,
        )
        return out.decode("utf-8").strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def load_board(root):
    path = os.path.join(vmodel_dir(root), "board.json")
    data = read_json(path, {}) or {}
    if not isinstance(data, dict):
        return {}
    return data


def load_github_snapshot(root, github_path=None, use_gh=False):
    snap = {"issues": [], "pulls": []}
    path = github_path or os.path.join(aid_dir(root), "github.json")
    data = read_json(path, None)
    if isinstance(data, dict):
        snap["issues"] = list(data.get("issues") or [])
        snap["pulls"] = list(data.get("pulls") or data.get("prs") or [])
    elif isinstance(data, list):
        snap["issues"] = data
    if use_gh:
        fetched = fetch_gh(root)
        if fetched.get("issues"):
            snap["issues"] = fetched["issues"]
        if fetched.get("pulls"):
            snap["pulls"] = fetched["pulls"]
    return snap


def fetch_gh(root):
    out = {"issues": [], "pulls": []}
    try:
        raw = subprocess.check_output(
            ["gh", "issue", "list", "--state", "all", "--limit", "200",
             "--json", "number,title,state,labels,body"],
            cwd=root, stderr=subprocess.DEVNULL,
        )
        out["issues"] = json.loads(raw.decode("utf-8"))
    except (OSError, subprocess.CalledProcessError, ValueError):
        pass
    try:
        raw = subprocess.check_output(
            ["gh", "pr", "list", "--state", "all", "--limit", "200",
             "--json", "number,title,state,body,files"],
            cwd=root, stderr=subprocess.DEVNULL,
        )
        pulls = json.loads(raw.decode("utf-8"))
        for pr in pulls:
            files = []
            for item in pr.get("files") or []:
                if isinstance(item, dict):
                    files.append(item.get("path") or item.get("file") or "")
                else:
                    files.append(str(item))
            pr["files"] = [f for f in files if f]
        out["pulls"] = pulls
    except (OSError, subprocess.CalledProcessError, ValueError):
        pass
    return out


def issue_number(value):
    if value is None:
        return None
    text = str(value)
    if text.startswith("issue:"):
        text = text[6:]
    if text.isdigit():
        return int(text)
    return text


def card_map(board):
    cards = {}
    for key, card in (board.get("cards") or {}).items():
        num = card.get("number", key)
        cards[str(num)] = card
    for name, num in (board.get("issues") or {}).items():
        key = str(num)
        if key not in cards:
            status = (board.get("status") or {}).get(name) or (board.get("status") or {}).get(key) or "Backlog"
            cards[key] = {
                "number": num,
                "id": name,
                "title": name,
                "column": status,
            }
    return cards


def label_names(issue):
    names = []
    for item in issue.get("labels") or []:
        if isinstance(item, dict):
            name = item.get("name") or item.get("id") or ""
        else:
            name = str(item)
        if name:
            names.append(name)
    return names


def stage_from_labels(labels):
    found = [n[6:] for n in labels if n.startswith("stage:")]
    return found[0] if found else None


def team_from_labels(labels):
    found = [n[5:] for n in labels if n.startswith("team:")]
    return found[0] if found else None


class Builder(object):
    def __init__(self, root, plugin_dir=None, code_dir=None, github_path=None, use_gh=False):
        self.root = product_root(root)
        self.plugin_dir = plugin_dir or PLUGIN_DIR
        self.code_dir = code_dir or self.root
        self.github_path = github_path
        self.use_gh = use_gh
        self.sources = {}
        self.items = {}
        self.links = {}
        self.types = {}
        self.events = []
        self.synced_at = now_iso()

    def add_source(self, ref, kind, path=None, sha=None, etag=None):
        if ref in self.sources:
            return ref
        digest = sha or (sha_file(path) if path else None)
        self.sources[ref] = {
            "ref": ref,
            "kind": kind,
            "etag": etag,
            "sha": digest,
            "synced_at": self.synced_at,
        }
        return ref

    def add_item(self, iid, itype, title, source_ref, status=None, stage=None,
                 team=None, url=None, data=None, updated_at=None):
        if not iid:
            return
        prev = self.items.get(iid)
        payload = {
            "id": iid,
            "type": itype,
            "title": title or iid,
            "status": status,
            "stage": stage,
            "team": team,
            "url": url,
            "source_ref": source_ref,
            "data": json.dumps(data or {}, ensure_ascii=False, sort_keys=True),
            "updated_at": updated_at,
        }
        if prev:
            for key in ("status", "stage", "team", "url", "updated_at"):
                if not payload[key] and prev.get(key):
                    payload[key] = prev[key]
            if payload["title"] == iid and prev.get("title"):
                payload["title"] = prev["title"]
        self.items[iid] = payload

    def add_link(self, frm, typ, to, origin, source_ref, state="live",
                 added_by=None, added_at=None, note=None):
        if not frm or not typ or not to or frm == to:
            return
        if typ == "blocks" and origin not in ("github", "user"):
            return
        key = (frm, typ, to)
        prev = self.links.get(key)
        row = {
            "from_id": frm,
            "type": typ,
            "to_id": to,
            "origin": origin,
            "state": state,
            "hidden": 0,
            "added_by": added_by,
            "added_at": added_at,
            "note": note,
            "source_ref": source_ref,
        }
        if prev:
            if ORIGIN_RANK.get(origin, 0) < ORIGIN_RANK.get(prev["origin"], 0):
                return
            if prev["state"] == "live" and state == "proposed":
                return
        self.links[key] = row

    def add_event(self, at, item_id, actor, action, detail=None, url=None):
        self.events.append({
            "at": at or self.synced_at,
            "item_id": item_id,
            "actor": actor or "aid",
            "action": action,
            "detail": detail,
            "url": url,
        })

    def load_types(self):
        custom, look_over = load_custom_types(self.root)
        src = self.add_source(
            "file:contracts/relationships.default.json",
            "file",
            default_types_path(self.plugin_dir),
        )
        for spec in load_builtin_types(self.plugin_dir):
            row = type_row(spec, look_over)
            self.types[row["id"]] = row
        custom_src = None
        if custom:
            custom_src = self.add_source(
                "file:.aid/link-types.json",
                "file",
                link_types_path(self.root),
            )
        for spec in custom:
            tid = spec.get("id") or ""
            if not tid.startswith("x:"):
                continue
            spec = dict(spec)
            spec.setdefault("store", "links")
            spec.setdefault("hide", True)
            spec.setdefault("flow", "none")
            row = type_row(spec, look_over)
            self.types[row["id"]] = row
        return src, custom_src

    def load_org(self):
        hier_src = self.add_source(
            "file:.aid/hierarchy.json",
            "file",
            os.path.join(aid_dir(self.root), "hierarchy.json"),
        )
        try:
            hierarchy = aid_org.load_hierarchy(self.root, self.plugin_dir)
        except Exception:
            hierarchy = aid_org.load_default_hierarchy(self.plugin_dir)
        orch = (hierarchy.get("orchestrator") or {}).get("id") or "aid"
        orch_name = (hierarchy.get("orchestrator") or {}).get("name") or "A.I.D"
        self.add_item("agent:" + orch, "agent", orch_name, hier_src, data={"role": "orchestrator"})
        models = hierarchy.get("models") or {}
        for team in hierarchy.get("teams") or []:
            tid = team.get("id")
            self.add_item("team:" + tid, "team", team.get("name") or tid, hier_src,
                          data={"leader": team.get("leader"), "members": team.get("members") or []})
            parent = team.get("parent") or orch
            self.add_link("team:" + tid, "reports_to", "agent:" + parent, "default", hier_src)
            leader = team.get("leader")
            if leader:
                self.add_item("agent:" + leader, "agent", leader, hier_src,
                              data={"model": models.get(leader)})
                self.add_link("agent:" + leader, "leads", "team:" + tid, "default", hier_src)
            for member in team.get("members") or []:
                self.add_item("agent:" + member, "agent", member, hier_src,
                              data={"model": models.get(member)})
                self.add_link("agent:" + member, "member_of", "team:" + tid, "default", hier_src)
        stage_src = self.add_source(
            "file:.aid/EngineeringStage.md",
            "file",
            os.path.join(aid_dir(self.root), "EngineeringStage.md"),
        )
        try:
            catalog = aid_org.load_stages(self.root, self.plugin_dir)
        except Exception:
            catalog = aid_org.load_default_stages(self.plugin_dir)
        for row in (catalog.get("stages") or []) + (catalog.get("unused") or []):
            sid = row.get("id")
            self.add_item("stage:" + sid, "stage", row.get("name") or sid, stage_src,
                          data={"teams": row.get("teams") or [], "records": row.get("records") or []})
            for team in row.get("teams") or []:
                self.add_link("stage:" + sid, "default_team", "team:" + team, "default", stage_src)
        self.load_contracts(orch)
        return hierarchy, catalog

    def load_contracts(self, orch):
        aid = aid_dir(self.root)
        files = []
        for name in ("OrgRules.md", "CustomOrgRules.md", "ProjectRules.md"):
            path = os.path.join(aid, name)
            if os.path.isfile(path):
                files.append((name, path, "agent:" + orch))
            else:
                plugin_path = os.path.join(self.plugin_dir, "contracts", name)
                if name == "OrgRules.md" and os.path.isfile(plugin_path):
                    files.append((name, plugin_path, "agent:" + orch))
        teams_root = os.path.join(aid, "teams")
        if not os.path.isdir(teams_root):
            teams_root = os.path.join(self.plugin_dir, "contracts", "teams")
        if os.path.isdir(teams_root):
            for team in sorted(os.listdir(teams_root)):
                path = os.path.join(teams_root, team, "TeamRules.md")
                if os.path.isfile(path):
                    files.append(("teams/%s/TeamRules.md" % team, path, "team:" + team))
        for name, path, target in files:
            src = self.add_source("file:.aid/" + name if path.startswith(aid) else "file:contracts/" + name,
                                  "file", path)
            cid = "contract:" + os.path.basename(name) if "/" not in name else "contract:" + name
            if name.startswith("teams/"):
                cid = "contract:" + name
            self.add_item(cid, "contract", os.path.basename(name), src)
            self.add_link(cid, "governs", target, "default", src)

    def load_records(self):
        vroot = vmodel_dir(self.root)
        src = self.add_source("vmodel:registries", "vmodel", os.path.join(vroot, "graph", "edges.json"))
        self.add_source("vmodel:edges", "vmodel", os.path.join(vroot, "graph", "edges.json"))
        if not os.path.isdir(vroot):
            return {}, []
        nodes, edges, meta = load_vmodel(vroot)
        for nid, node in nodes.items():
            iid = "record:" + nid
            itype = item_kind_for_record(nid, node)
            data = dict(node)
            self.add_item(
                iid, itype, node.get("title") or nid, src,
                status=node.get("status"),
                data=data,
                updated_at=node.get("updated_at"),
            )
        for edge in edges:
            etype = edge.get("type")
            if etype == "linked_from":
                etype = "derives"
            frm = record_item_id(edge.get("from"))
            to = record_item_id(edge.get("to"))
            if etype == "coded_in":
                to = "file:" + str(edge.get("to") or "").replace("\\", "/")
                self.add_item(to, "file", edge.get("to"), src)
            self.add_link(frm, etype, to, "published", "vmodel:edges")
        return nodes, edges

    def load_proposals(self):
        pdir = os.path.join(vmodel_dir(self.root), "proposals")
        if not os.path.isdir(pdir):
            return
        src = self.add_source("vmodel:proposals", "vmodel", pdir)
        for name in sorted(os.listdir(pdir)):
            if not name.endswith(".json"):
                continue
            path = os.path.join(pdir, name)
            data = read_json(path, {}) or {}
            issue = data.get("issue")
            nid = data.get("id")
            if issue and nid:
                self.add_link("issue:%s" % issue_number(issue), "delivers", "record:" + nid,
                              "published", src, state="proposed")
            for edge in data.get("edges_add") or []:
                etype = edge.get("type")
                if etype == "linked_from":
                    etype = "derives"
                frm = record_item_id(edge.get("from"))
                to = record_item_id(edge.get("to"))
                if etype == "coded_in":
                    to = "file:" + str(edge.get("to") or "").replace("\\", "/")
                self.add_link(frm, etype, to, "published", src, state="proposed")
            for edge in data.get("edges_remove") or []:
                etype = edge.get("type")
                if etype == "linked_from":
                    etype = "derives"
                frm = record_item_id(edge.get("from"))
                to = record_item_id(edge.get("to"))
                key = (frm, etype, to)
                link = self.links.get(key)
                if link:
                    link["state"] = "proposed"
                    link["note"] = "remove"
        processed = os.path.join(pdir, "processed")
        if os.path.isdir(processed):
            psrc = self.add_source("vmodel:proposals/processed", "vmodel", processed)
            for name in sorted(os.listdir(processed)):
                if not name.endswith(".json"):
                    continue
                data = read_json(os.path.join(processed, name), {}) or {}
                issue = data.get("issue")
                nid = data.get("id")
                if issue and nid:
                    self.add_link("issue:%s" % issue_number(issue), "delivers", "record:" + nid,
                                  "published", psrc)

    def load_code(self, nodes):
        src = self.add_source("file:git", "file", sha=git_sha(self.root))
        for rel in git_files(self.root):
            if rel.startswith(".aid/cache/"):
                continue
            self.add_item("file:" + rel, "file", rel, src)
        traces = collect_traces(self.code_dir) if self.code_dir else []
        tsrc = self.add_source("file:code", "file", self.code_dir)
        for hit in traces:
            path = "file:" + hit.get("file")
            self.add_item(path, "file", hit.get("file"), tsrc)
            nid = hit.get("id")
            if hit.get("kind") == "UNT":
                self.add_link("record:" + nid, "coded_in", path, "published", tsrc)
            elif hit.get("kind") == "TST":
                self.add_link("record:" + nid, "tested_in", path, "published", tsrc)

    def load_issues(self, catalog):
        board = load_board(self.root)
        snap = load_github_snapshot(self.root, self.github_path, self.use_gh)
        bsrc = self.add_source(
            "github:board",
            "github",
            os.path.join(vmodel_dir(self.root), "board.json"),
        )
        gsrc = self.add_source("github:snapshot", "github", self.github_path or os.path.join(aid_dir(self.root), "github.json"))
        cards = card_map(board)
        issues = {}
        for issue in snap.get("issues") or []:
            num = issue_number(issue.get("number"))
            if num is None:
                continue
            issues[str(num)] = dict(issue)
        for key, card in cards.items():
            row = issues.get(str(key), {})
            merged = dict(row)
            merged.update({k: v for k, v in card.items() if v not in (None, "", [])})
            issues[str(key)] = merged
        stage_team = {}
        for row in catalog.get("stages") or []:
            teams = row.get("teams") or []
            if teams:
                stage_team[row.get("id")] = teams[0]
        for key, issue in issues.items():
            labels = label_names(issue)
            stage = issue.get("stage") or stage_from_labels(labels)
            team = issue.get("team") or team_from_labels(labels) or stage_team.get(stage)
            status = issue.get("column") or issue.get("status") or "Backlog"
            if str(issue.get("state") or "").lower() == "closed" and status != "Done":
                status = issue.get("column") or status
            title = issue.get("title") or issue.get("what") or ("#%s" % key)
            src = gsrc if key in {str(issue_number(i.get("number"))) for i in snap.get("issues") or []} else bsrc
            self.add_item("issue:%s" % key, "issue", title, src, status=status, stage=stage, team=team,
                          url=issue.get("url"), data=issue)
            if stage:
                self.add_item("stage:" + stage, "stage", stage, src)
                self.add_link("issue:%s" % key, "in_stage", "stage:" + stage, "github", src)
            if team:
                self.add_item("team:" + team, "team", team, src)
                origin = "github" if (issue.get("team") or team_from_labels(labels)) else "default"
                self.add_link("issue:%s" % key, "assigned_to", "team:" + team, origin, src)
            for rec in issue.get("records") or []:
                self.add_link("issue:%s" % key, "delivers", record_item_id(rec), "published", bsrc)
            rec_id = issue.get("id")
            if rec_id and ID_RE.match(str(rec_id)):
                self.add_link("issue:%s" % key, "delivers", "record:" + rec_id, "published", bsrc)
            pr = issue.get("pr")
            if pr:
                self.add_item("pr:%s" % pr, "pr", "PR #%s" % pr, src)
                self.add_link("pr:%s" % pr, "closes", "issue:%s" % key, "github", src)
        self.load_blocks(board, issues, cards, bsrc, gsrc, snap)
        self.load_delivers_from_board(board, bsrc)
        self.load_pulls(snap, issues, gsrc, bsrc)
        return board, issues

    def load_blocks(self, board, issues, cards, bsrc, gsrc, snap):
        seen = set()
        for key, card in cards.items():
            dest = "issue:%s" % key
            for other in card.get("blocked_by") or []:
                src_id = "issue:%s" % issue_number(other)
                pair = (src_id, dest)
                if pair in seen:
                    continue
                seen.add(pair)
                self.add_item(src_id, "issue", src_id, bsrc)
                self.add_link(src_id, "blocks", dest, "github", bsrc)
        for src, dest in board.get("blocks") or []:
            a = "issue:%s" % issue_number(src)
            b = "issue:%s" % issue_number(dest)
            if (a, b) in seen:
                continue
            seen.add((a, b))
            self.add_link(a, "blocks", b, "github", bsrc)
        for issue in snap.get("issues") or []:
            dest = "issue:%s" % issue_number(issue.get("number"))
            blocked = issue.get("blocked_by") or issue.get("blockedBy") or []
            for other in blocked:
                if isinstance(other, dict):
                    other = other.get("number") or other.get("id")
                src_id = "issue:%s" % issue_number(other)
                if (src_id, dest) in seen:
                    continue
                seen.add((src_id, dest))
                self.add_link(src_id, "blocks", dest, "github", gsrc)

    def load_delivers_from_board(self, board, bsrc):
        issues = board.get("issues") or {}
        req_parent = board.get("req_parent") or {}
        for usr, issue in issues.items():
            if ID_RE.match(str(usr)):
                self.add_link("issue:%s" % issue_number(issue), "delivers", "record:" + usr, "published", bsrc)
        for req, usr in req_parent.items():
            issue = issues.get(usr)
            if issue is None:
                continue
            self.add_link("issue:%s" % issue_number(issue), "delivers", record_item_id(req), "published", bsrc)
        parents = board.get("parents") or {}
        for usr, info in parents.items():
            issue = (info or {}).get("issue") or issues.get(usr)
            if issue is None:
                continue
            if ID_RE.match(str(usr)):
                self.add_link("issue:%s" % issue_number(issue), "delivers", "record:" + usr, "published", bsrc)

    def load_pulls(self, snap, issues, gsrc, bsrc):
        for pr in snap.get("pulls") or []:
            num = pr.get("number")
            if num is None:
                continue
            pid = "pr:%s" % num
            self.add_item(pid, "pr", pr.get("title") or ("PR #%s" % num), gsrc,
                          status=pr.get("state"), url=pr.get("url"), data=pr)
            body = pr.get("body") or ""
            for match in CLOSE_RE.finditer(body):
                iid = "issue:%s" % match.group(1)
                self.add_item(iid, "issue", iid, gsrc)
                self.add_link(pid, "closes", iid, "github", gsrc)
            for path in pr.get("files") or []:
                if isinstance(path, dict):
                    path = path.get("path") or path.get("file")
                if not path:
                    continue
                fid = "file:" + str(path).replace("\\", "/")
                self.add_item(fid, "file", path, gsrc)
                self.add_link(pid, "changes", fid, "default", gsrc)

    def load_user_links(self):
        path = relationships_path(self.root)
        src = self.add_source("file:.aid/relationships.jsonl", "file", path)
        rows, _raw = read_relationship_rows(self.root)
        hides = []
        for row in rows:
            op = row.get("op") or "add"
            frm = row.get("from")
            typ = row.get("type")
            to = row.get("to")
            if op == "hide":
                hides.append(row)
                continue
            if op != "add":
                continue
            spec = self.types.get(typ)
            if not spec or spec.get("store") != "links":
                continue
            self.ensure_endpoint(frm, src)
            self.ensure_endpoint(to, src)
            self.add_link(frm, typ, to, "user", src, added_by=row.get("by"),
                          added_at=row.get("at"), note=row.get("note"))
            self.add_event(row.get("at"), frm, row.get("by") or "user", "link-add",
                           json.dumps({"type": typ, "to": to}, ensure_ascii=False))
        for row in hides:
            key = (row.get("from"), row.get("type"), row.get("to"))
            link = self.links.get(key)
            spec = self.types.get(row.get("type"))
            if link and spec and spec.get("can_hide"):
                link["hidden"] = 1
            self.add_event(row.get("at"), row.get("from"), row.get("by") or "user", "link-hide",
                           json.dumps({"type": row.get("type"), "to": row.get("to")}, ensure_ascii=False))

    def ensure_endpoint(self, iid, src):
        if not iid or iid in self.items:
            return
        if iid.startswith("file:"):
            self.add_item(iid, "file", iid[5:], src)
        elif iid.startswith("issue:"):
            self.add_item(iid, "issue", iid, src)
        elif iid.startswith("pr:"):
            self.add_item(iid, "pr", iid, src)
        elif iid.startswith("record:"):
            self.add_item(iid, item_kind_for_record(iid), iid[7:], src)
        elif iid.startswith("agent:"):
            self.add_item(iid, "agent", iid[6:], src)
        elif iid.startswith("team:"):
            self.add_item(iid, "team", iid[5:], src)
        elif iid.startswith("stage:"):
            self.add_item(iid, "stage", iid[6:], src)
        elif iid.startswith("contract:"):
            self.add_item(iid, "contract", iid[9:], src)

    def load_events(self, board):
        log_path = os.path.join(vmodel_dir(self.root), "board-log.jsonl")
        if os.path.isfile(log_path):
            self.add_source("vmodel:board-log", "vmodel", log_path)
            with open(log_path, encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        row = json.loads(line)
                    except ValueError:
                        continue
                    item = row.get("id") or row.get("issue") or row.get("usr") or ""
                    if str(item).isdigit():
                        item_id = "issue:%s" % item
                    elif ID_RE.match(str(item)):
                        item_id = "record:" + item
                    else:
                        item_id = str(item)
                    self.add_event(
                        row.get("at") or row.get("time") or self.synced_at,
                        item_id,
                        row.get("signer") or row.get("who") or "aid",
                        row.get("event") or row.get("kind") or "log",
                        row.get("text") or row.get("detail"),
                    )
        base = os.path.join(vmodel_dir(self.root), "baselines")
        if os.path.isdir(base):
            self.add_source("vmodel:baselines", "vmodel", base)
            for name in sorted(os.listdir(base)):
                self.add_event(self.synced_at, "record:baseline", "ssot-gate", "publish", name)

    def build(self):
        self.load_types()
        _hierarchy, catalog = self.load_org()
        nodes, _edges = self.load_records()
        self.load_proposals()
        self.load_code(nodes)
        board, _issues = self.load_issues(catalog)
        self.load_user_links()
        self.load_events(board)
        return self

    def write(self, path):
        folder = os.path.dirname(path)
        os.makedirs(folder, exist_ok=True)
        tmp = path + ".tmp"
        if os.path.exists(tmp):
            os.remove(tmp)
        conn = sqlite3.connect(tmp)
        try:
            conn.execute("PRAGMA foreign_keys = ON")
            conn.executescript(SCHEMA)
            conn.execute("PRAGMA journal_mode = WAL")
            for row in self.sources.values():
                conn.execute(
                    "INSERT INTO source(ref, kind, etag, sha, synced_at) VALUES (?,?,?,?,?)",
                    (row["ref"], row["kind"], row["etag"], row["sha"], row["synced_at"]),
                )
            for row in self.types.values():
                conn.execute(
                    "INSERT INTO link_type(id, label, reverse, from_types, to_types, out_limit, in_limit, flow, loops, store, can_hide, look) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                    (row["id"], row["label"], row["reverse"], row["from_types"], row["to_types"],
                     row["out_limit"], row["in_limit"], row["flow"], row["loops"], row["store"],
                     row["can_hide"], row["look"]),
                )
            for row in self.items.values():
                if row["source_ref"] not in self.sources:
                    self.add_source(row["source_ref"], "file")
                    src = self.sources[row["source_ref"]]
                    conn.execute(
                        "INSERT OR IGNORE INTO source(ref, kind, etag, sha, synced_at) VALUES (?,?,?,?,?)",
                        (src["ref"], src["kind"], src["etag"], src["sha"], src["synced_at"]),
                    )
                conn.execute(
                    "INSERT INTO item(id, type, title, status, stage, team, url, source_ref, data, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (row["id"], row["type"], row["title"], row["status"], row["stage"], row["team"],
                     row["url"], row["source_ref"], row["data"], row["updated_at"]),
                )
            for row in self.links.values():
                if row["type"] not in self.types:
                    continue
                if row["source_ref"] not in self.sources:
                    self.add_source(row["source_ref"], "file")
                    src = self.sources[row["source_ref"]]
                    conn.execute(
                        "INSERT OR IGNORE INTO source(ref, kind, etag, sha, synced_at) VALUES (?,?,?,?,?)",
                        (src["ref"], src["kind"], src["etag"], src["sha"], src["synced_at"]),
                    )
                conn.execute(
                    "INSERT INTO link(from_id, type, to_id, origin, state, hidden, added_by, added_at, note, source_ref) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (row["from_id"], row["type"], row["to_id"], row["origin"], row["state"],
                     row["hidden"], row["added_by"], row["added_at"], row["note"], row["source_ref"]),
                )
            events = sorted(self.events, key=lambda e: (e["at"] or "", e["item_id"] or "", e["action"] or ""))
            for row in events:
                conn.execute(
                    "INSERT INTO event(at, item_id, actor, action, detail, url) VALUES (?,?,?,?,?,?)",
                    (row["at"], row["item_id"], row["actor"], row["action"], row["detail"], row["url"]),
                )
            conn.commit()
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        finally:
            conn.close()
        replace_db(tmp, path)
        return path


def replace_db(tmp, path):
    for extra in (path, path + "-wal", path + "-shm"):
        if os.path.exists(extra):
            os.remove(extra)
    os.replace(tmp, path)
    for extra in (tmp + "-wal", tmp + "-shm"):
        if os.path.exists(extra):
            os.remove(extra)


def delete_index(root):
    path = cache_path(root)
    for extra in (path, path + "-wal", path + "-shm", path + ".tmp"):
        if os.path.exists(extra):
            os.remove(extra)


def build_index(root, plugin_dir=None, code_dir=None, github_path=None, use_gh=False):
    builder = Builder(root, plugin_dir, code_dir, github_path, use_gh)
    builder.build()
    return builder.write(cache_path(root))


def connect_index(root):
    path = cache_path(root)
    if not os.path.isfile(path):
        build_index(root)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def flow_ids(root, start, hops=6):
    conn = connect_index(root)
    try:
        down = [row[0] for row in conn.execute(FLOW_SQL, {"start": start, "hops": hops})]
        up = [row[0] for row in conn.execute(UP_SQL, {"start": start, "hops": hops})]
    finally:
        conn.close()
    seen = []
    for iid in down + up:
        if iid not in seen:
            seen.append(iid)
    return seen


def dump_index(root):
    conn = connect_index(root)
    try:
        items = [dict(row) for row in conn.execute("SELECT id, type, title, status, stage, team FROM item ORDER BY id")]
        links = [dict(row) for row in conn.execute(
            "SELECT from_id, type, to_id, origin, state, hidden FROM link ORDER BY from_id, type, to_id"
        )]
        types = [row[0] for row in conn.execute("SELECT id FROM link_type ORDER BY id")]
    finally:
        conn.close()
    return {"items": items, "links": links, "types": types}


THREAD_TYPES = ("issue", "pr", "file", "record", "test", "evidence")
SHARED_KINDS = ("RSH", "TOL", "STD", "VOC")
LANE_SHARED = "shared"
LANE_NONE = "none"


def parse_item_data(raw):
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def stage_alias_map(catalog):
    alias = {}
    for row in (catalog.get("stages") or []) + (catalog.get("unused") or []):
        sid = row.get("id")
        if not sid:
            continue
        alias[sid] = sid
        for old in row.get("was") or []:
            alias[old] = sid
    return alias


def record_kind_level(item):
    data = parse_item_data(item.get("data"))
    kind = data.get("kind")
    level = data.get("level")
    iid = item.get("id") or ""
    raw = iid[7:] if iid.startswith("record:") else iid
    match = ID_RE.match(raw) if raw else None
    if not kind and match:
        kind = match.group(1)
    return kind, level, data


def home_stage_for(item, homes):
    kind, level, _data = record_kind_level(item)
    if item.get("type") == "test" or kind == "TST":
        if level:
            return homes.get("TST:%s" % level)
        return None
    if kind:
        return homes.get(kind)
    return None


def delivering_stage(item_id, links, items, alias, known):
    for link in links:
        if link.get("type") != "delivers" or link.get("to_id") != item_id:
            continue
        issue = items.get(link.get("from_id"))
        if not issue:
            continue
        stage = alias.get(issue.get("stage") or "", issue.get("stage"))
        if stage in known:
            return stage
    return None


def assign_thread_lanes(items, links, catalog):
    homes = catalog.get("homes") or {}
    known = set(row.get("id") for row in catalog.get("stages") or [] if row.get("id"))
    alias = stage_alias_map(catalog)
    by_id = {row["id"]: row for row in items}
    lanes = {}
    for item in items:
        iid = item["id"]
        itype = item.get("type")
        if itype == "issue":
            raw = item.get("stage")
            mapped = alias.get(raw, raw) if raw else None
            if mapped in known:
                lanes[iid] = mapped
            else:
                lanes[iid] = LANE_NONE
            continue
        if itype in ("record", "test"):
            home = home_stage_for(item, homes)
            if home in known:
                lanes[iid] = home
                continue
            delivered = delivering_stage(iid, links, by_id, alias, known)
            if delivered:
                lanes[iid] = delivered
                continue
            kind, _level, _data = record_kind_level(item)
            lanes[iid] = LANE_SHARED if kind in SHARED_KINDS else LANE_NONE
            continue
        lanes[iid] = None
    for item in items:
        if item.get("type") != "evidence":
            continue
        lane = None
        for link in links:
            if link.get("type") == "evidences" and link.get("from_id") == item["id"]:
                lane = lanes.get(link.get("to_id"))
                if lane:
                    break
        lanes[item["id"]] = lane or LANE_SHARED
    for item in items:
        if item.get("type") != "pr":
            continue
        lane = None
        for link in links:
            if link.get("type") == "closes" and link.get("from_id") == item["id"]:
                issue = by_id.get(link.get("to_id"))
                if not issue:
                    continue
                raw = issue.get("stage")
                mapped = alias.get(raw, raw) if raw else None
                if mapped in known:
                    lane = mapped
                    break
                lane = LANE_NONE
        lanes[item["id"]] = lane or LANE_NONE
    for item in items:
        if item.get("type") != "file":
            continue
        lane = None
        for link in links:
            if link.get("type") in ("coded_in", "tested_in") and link.get("to_id") == item["id"]:
                lane = lanes.get(link.get("from_id"))
                if lane:
                    break
        if not lane:
            for link in links:
                if link.get("type") == "changes" and link.get("to_id") == item["id"]:
                    lane = lanes.get(link.get("from_id"))
                    if lane:
                        break
        lanes[item["id"]] = lane or LANE_SHARED
    for item in items:
        if lanes.get(item["id"]) is None:
            lanes[item["id"]] = LANE_SHARED
    return lanes


def thread_lanes(catalog):
    rows = []
    for row in catalog.get("stages") or []:
        rows.append({
            "id": row.get("id"),
            "name": row.get("name") or row.get("id"),
            "colour": row.get("colour") or "grey",
        })
    rows.append({"id": LANE_SHARED, "name": "Shared", "colour": "grey"})
    rows.append({"id": LANE_NONE, "name": "No stage", "colour": "grey"})
    return rows


def thread_graph(root, plugin_dir=None):
    plugin_dir = plugin_dir or PLUGIN_DIR
    root = product_root(root)
    build_index(root, plugin_dir, root)
    try:
        catalog = aid_org.load_stages(root, plugin_dir)
    except Exception:
        catalog = aid_org.load_default_stages(plugin_dir)
        catalog["homes"] = catalog.get("homes") or {}
    conn = connect_index(root)
    try:
        items = [dict(row) for row in conn.execute(
            "SELECT id, type, title, status, stage, team, url, data, updated_at FROM item ORDER BY id"
        )]
        links = [dict(row) for row in conn.execute(
            "SELECT from_id, type, to_id, origin, state, hidden, added_by, added_at, note FROM link ORDER BY from_id, type, to_id"
        )]
        types = [dict(row) for row in conn.execute(
            "SELECT id, label, reverse, from_types, to_types, out_limit, in_limit, flow, loops, store, can_hide, look FROM link_type ORDER BY id"
        )]
        proof = {row["id"]: row["proof"] for row in conn.execute("SELECT id, proof FROM requirement_status")}
        results = {row["test_id"]: dict(row) for row in conn.execute("SELECT test_id, level, outcome FROM test_result")}
        waiting = {}
        for row in conn.execute("SELECT issue_id, waits_for FROM waiting"):
            waiting.setdefault(row["issue_id"], []).append(row["waits_for"])
        events = [dict(row) for row in conn.execute(
            "SELECT at, item_id, actor, action, detail, url FROM event ORDER BY at, id"
        )]
    finally:
        conn.close()
    for item in items:
        item["data"] = parse_item_data(item.get("data"))
    lanes = assign_thread_lanes(items, links, catalog)
    linked_files = set()
    for link in links:
        if link.get("hidden"):
            continue
        for end in (link.get("from_id"), link.get("to_id")):
            if end and str(end).startswith("file:"):
                linked_files.add(end)
    visible = []
    visible_ids = set()
    events_by = {}
    for event in events:
        events_by.setdefault(event.get("item_id"), []).append(event)
    for item in items:
        if item.get("type") not in THREAD_TYPES:
            continue
        if item.get("type") == "file" and item["id"] not in linked_files:
            continue
        row = dict(item)
        row["lane"] = lanes.get(item["id"]) or LANE_NONE
        row["proof"] = proof.get(item["id"])
        row["waiting"] = waiting.get(item["id"]) or []
        result = results.get(item["id"])
        if result:
            row["result"] = result.get("outcome") or "not run"
            if result.get("level") and not row["data"].get("level"):
                row["data"]["level"] = result.get("level")
        elif item.get("type") == "test":
            row["result"] = "not run"
        row["history"] = events_by.get(item["id"]) or []
        if item.get("type") == "issue" and item.get("stage") and lanes.get(item["id"]) == LANE_NONE:
            row["stage_warning"] = True
        visible.append(row)
        visible_ids.add(item["id"])
    type_by = {row["id"]: row for row in types}
    shown = []
    for link in links:
        if link.get("hidden"):
            continue
        if link.get("from_id") not in visible_ids or link.get("to_id") not in visible_ids:
            continue
        spec = type_by.get(link.get("type")) or {}
        packed = dict(link)
        packed["label"] = spec.get("label") or link.get("type")
        packed["reverse"] = spec.get("reverse") or spec.get("label") or link.get("type")
        packed["flow"] = spec.get("flow") or "none"
        packed["store"] = spec.get("store")
        packed["look"] = parse_item_data(spec.get("look"))
        packed["waiting"] = False
        if link.get("type") == "blocks":
            packed["waiting"] = bool(waiting.get(link.get("to_id")))
        if link.get("type") == "evidences":
            evd = next((row for row in visible if row["id"] == link.get("from_id")), None)
            outcome = ((evd or {}).get("data") or {}).get("outcome")
            packed["look"] = dict(packed["look"] or {})
            packed["look"]["colour"] = "#ff6b6b" if outcome == "fail" else "#57d38c"
            packed["outcome"] = outcome
        shown.append(packed)
    packed_types = []
    for spec in types:
        packed_types.append({
            "id": spec["id"],
            "label": spec["label"],
            "reverse": spec["reverse"],
            "flow": spec["flow"],
            "store": spec["store"],
            "look": parse_item_data(spec.get("look")),
            "from": json.loads(spec["from_types"]) if isinstance(spec.get("from_types"), str) else (spec.get("from_types") or []),
            "to": json.loads(spec["to_types"]) if isinstance(spec.get("to_types"), str) else (spec.get("to_types") or []),
            "out": spec.get("out_limit"),
            "in": spec.get("in_limit"),
            "loops": bool(spec.get("loops")),
            "can_hide": bool(spec.get("can_hide")),
        })
    hidden_links = []
    hidden_count = 0
    for link in links:
        if not link.get("hidden"):
            continue
        hidden_count += 1
        if link.get("from_id") not in visible_ids or link.get("to_id") not in visible_ids:
            continue
        spec = type_by.get(link.get("type")) or {}
        packed = dict(link)
        packed["label"] = spec.get("label") or link.get("type")
        packed["reverse"] = spec.get("reverse") or spec.get("label") or link.get("type")
        packed["flow"] = spec.get("flow") or "none"
        packed["store"] = spec.get("store")
        packed["look"] = parse_item_data(spec.get("look"))
        packed["waiting"] = False
        hidden_links.append(packed)
    custom_types, custom_look = load_custom_types(root)
    return {
        "lanes": thread_lanes(catalog),
        "items": visible,
        "links": shown,
        "hiddenLinks": hidden_links,
        "hiddenCount": hidden_count,
        "types": packed_types,
        "customTypes": custom_types,
        "look": custom_look,
        "readOnly": True,
        "canEdit": True,
    }


def thread_flow(root, start, hops=6):
    root = product_root(root)
    if not os.path.isfile(cache_path(root)):
        build_index(root)
    conn = connect_index(root)
    try:
        down = [row[0] for row in conn.execute(FLOW_SQL, {"start": start, "hops": hops})]
        up = [row[0] for row in conn.execute(UP_SQL, {"start": start, "hops": hops})]
    finally:
        conn.close()
    upstream = [iid for iid in up if iid != start]
    downstream = [iid for iid in down if iid != start]
    lit = []
    for iid in [start] + upstream + downstream:
        if iid not in lit:
            lit.append(iid)
    return {"start": start, "hops": hops, "upstream": upstream, "downstream": downstream, "lit": lit}


def parse_args(argv):
    p = argparse.ArgumentParser(prog="aid_index.py")
    p.add_argument("command", choices=("build", "rebuild", "flow", "query", "dump", "add", "hide", "show", "remove"))
    p.add_argument("--root", default=".")
    p.add_argument("--code")
    p.add_argument("--github")
    p.add_argument("--gh", action="store_true")
    p.add_argument("--plugin")
    p.add_argument("--start")
    p.add_argument("--hops", type=int, default=6)
    p.add_argument("--sql")
    p.add_argument("--from", dest="frm")
    p.add_argument("--type")
    p.add_argument("--to")
    p.add_argument("--by")
    p.add_argument("--note")
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    root = product_root(args.root)
    plugin = os.path.abspath(args.plugin) if args.plugin else PLUGIN_DIR
    try:
        if args.command in ("build", "rebuild"):
            if args.command == "rebuild":
                delete_index(root)
            path = build_index(root, plugin, args.code, args.github, args.gh)
            print(path)
            return 0
        if args.command == "flow":
            if not args.start:
                raise IndexError_("flow needs --start")
            for iid in flow_ids(root, args.start, args.hops):
                print(iid)
            return 0
        if args.command == "dump":
            json.dump(dump_index(root), sys.stdout, indent=2, ensure_ascii=False)
            sys.stdout.write("\n")
            return 0
        if args.command == "query":
            if not args.sql:
                raise IndexError_("query needs --sql")
            conn = connect_index(root)
            try:
                cur = conn.execute(args.sql)
                rows = cur.fetchall()
                for row in rows:
                    print(json.dumps(dict(row) if isinstance(row, sqlite3.Row) else list(row), ensure_ascii=False))
            finally:
                conn.close()
            return 0
        if args.command == "add":
            if not (args.frm and args.type and args.to):
                raise IndexError_("add needs --from --type --to")
            add_relationship(root, args.frm, args.type, args.to, by=args.by, note=args.note)
            return 0
        if args.command == "hide":
            if not (args.frm and args.type and args.to):
                raise IndexError_("hide needs --from --type --to")
            hide_relationship(root, args.frm, args.type, args.to, by=args.by, note=args.note)
            return 0
        if args.command == "show":
            if not (args.frm and args.type and args.to):
                raise IndexError_("show needs --from --type --to")
            show_relationship(root, args.frm, args.type, args.to)
            return 0
        if args.command == "remove":
            if not (args.frm and args.type and args.to):
                raise IndexError_("remove needs --from --type --to")
            remove_relationship(root, args.frm, args.type, args.to)
            return 0
        raise IndexError_("unknown command")
    except IndexError_ as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
