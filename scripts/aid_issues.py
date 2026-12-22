#!/usr/bin/env python3
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_common import load, tst_has_passing_evidence  # noqa: E402

COLUMNS = ["Backlog", "Ready", "In progress", "In review", "Done"]
SIZES = ("tiny", "small", "standard", "large")
LARGER = {"standard", "large"}
ALLOWED_ASSOCIATIONS = {"OWNER", "MEMBER", "COLLABORATOR"}
FIELD_HEADINGS = ["What", "Why", "When", "Criteria", "How"]
CODE_STAGES = {"SWE.3"}
TEST_STAGES = {"SWE.4", "SWE.5", "SWE.6", "SYS.4", "SYS.5", "VAL.1"}
CODE_TASK_RE = re.compile(r"\b(code|implement|source)\b", re.I)
TEST_TASK_RE = re.compile(r"\b(tests?|tst)\b", re.I)
GATE_ACCEPT = "/gate-accept"
GATE_START = "/gate-start"
GATE_SUBMIT = "/gate-submit"
GATE_REVIEW = "/gate-review"
GATE_APPROVE = "/gate-approve"
GATE_ALIASES = {
    "/gate-Parent-accept": GATE_ACCEPT,
    "/gate-Parent-breakdown": GATE_ACCEPT,
    "/gate-Sub-issue-start": GATE_START,
    "/gate-Sub-issue-review-accept": GATE_SUBMIT,
    "/gate-PR-accept": GATE_APPROVE,
}
GATE_FROM = {
    GATE_ACCEPT: "Backlog",
    GATE_START: "Ready",
    GATE_SUBMIT: "In progress",
    GATE_REVIEW: "In review",
    GATE_APPROVE: "In review",
}
DEFAULT_TEAMS = {
    "requirements": ["req-guardian", "researcher"],
    "design": ["system-designer", "functional-specs", "unit-designer"],
    "build": ["adept", "tools-manager"],
    "verification": ["test-master"],
    "quality": ["last-boss"],
    "records": ["ssot-gate", "issue-manager"],
}
DEFAULT_STAGE_TEAM = {
    "SYS.1": "requirements",
    "SYS.2": "requirements",
    "SYS.3": "design",
    "SWE.1": "requirements",
    "SWE.2": "design",
    "SWE.3": "build",
    "SWE.4": "verification",
    "SWE.5": "verification",
    "SWE.6": "verification",
    "SYS.4": "verification",
    "SYS.5": "verification",
    "VAL.1": "verification",
}
MIGRATE_LOG = "sub-issue-migration.jsonl"


def product_root(root):
    root = os.path.abspath(root)
    if os.path.basename(root) == ".vmodel":
        return os.path.dirname(root)
    return root


def vmodel_root(root):
    root = os.path.abspath(root)
    if os.path.basename(root) == ".vmodel":
        return root
    return os.path.join(root, ".vmodel")


def gate_line(body):
    for raw in (body or "").splitlines():
        line = raw.strip()
        if line:
            return line
    return ""


def allowed_author(association):
    if association is None or association == "":
        return True
    return association.strip().upper() in ALLOWED_ASSOCIATIONS


def parse_gate(body):
    line = gate_line(body)
    if not line:
        return None
    parts = line.split()
    raw = parts[0]
    alias = raw in GATE_ALIASES
    token = GATE_ALIASES.get(raw, raw)
    if token not in GATE_FROM:
        return None
    rest = parts[1:]
    verdict = None
    size = None
    if rest:
        head = rest[0].lower()
        if head in ("fail", "pass"):
            verdict = head
        elif token == GATE_ACCEPT and head in SIZES:
            size = head
    if token == GATE_ACCEPT and size is None and alias:
        size = "small"
    if token in (GATE_REVIEW, GATE_APPROVE) and verdict is None:
        verdict = "pass"
    return {
        "token": token,
        "raw": raw,
        "alias": alias,
        "size": size,
        "verdict": verdict,
        "line": line,
    }


def _sections(body):
    found = {}
    current = None
    buf = []

    def flush():
        if current:
            found[current] = [ln.strip() for ln in buf if ln.strip()]

    for raw in (body or "").splitlines():
        line = raw.strip()
        heading = None
        if line.startswith("### "):
            heading = line[4:].strip()
        elif line.startswith("**") and line.endswith("**") and len(line) > 4:
            heading = line.strip("*").strip()
        if heading in FIELD_HEADINGS or heading == "Kind":
            flush()
            current = heading
            buf = []
            continue
        if current:
            buf.append(raw)
    flush()
    return found


def stage_catalog(root):
    try:
        from aid_org import load_default_stages, load_stages
        prod = product_root(root) if root else None
        if prod and os.path.isdir(prod):
            return load_stages(prod)
        return load_default_stages()
    except Exception:
        stages = []
        for sid, team in DEFAULT_STAGE_TEAM.items():
            stages.append({"id": sid, "teams": [team], "unused": False})
        return {"stages": stages}


def stage_ids(root=None):
    catalog = stage_catalog(root)
    return [row.get("id") for row in catalog.get("stages") or [] if row.get("id")]


def stage_team(root, stage):
    catalog = stage_catalog(root)
    for row in catalog.get("stages") or []:
        if row.get("id") == stage:
            teams = row.get("teams") or []
            if teams:
                return teams[0]
    return DEFAULT_STAGE_TEAM.get(stage)


def team_members(root):
    try:
        from aid_org import load_hierarchy
        data = load_hierarchy(product_root(root) if root else os.getcwd())
        out = {}
        for row in data.get("teams") or []:
            out[row.get("id")] = list(row.get("members") or [])
        if out:
            return out
    except Exception:
        pass
    return {k: list(v) for k, v in DEFAULT_TEAMS.items()}


def agent_team(root, signer):
    if not signer:
        return None
    if signer in ("AID", "A.I.D", "aid"):
        return "aid"
    for team, members in team_members(root).items():
        if signer in members:
            return team
    return None


def check_form(body, root=None, allowed=None):
    sections = _sections(body)
    errors = []
    kind_lines = sections.get("Kind") or []
    kind_raw = kind_lines[0] if kind_lines else ""
    if kind_raw not in ("Requirement", "Fix", "SYS.1", "SUP.9"):
        errors.append("Kind must be Requirement or Fix")
    for heading in FIELD_HEADINGS:
        lines = sections.get(heading) or []
        if not lines:
            errors.append("missing %s" % heading)
        elif len(lines) > 3:
            errors.append("%s is longer than 3 lines" % heading)
    when = (sections.get("When") or [""])[0]
    ids = stage_ids(root)
    if when and when not in ids:
        errors.append("When is not a process id")
    if allowed is not None and when and when not in allowed:
        errors.append("When is not on the process list")
    what = (sections.get("What") or [""])[0]
    kind = "SUP.9" if kind_raw in ("Fix", "SUP.9") else ("SYS.1" if kind_raw else None)
    return {
        "ok": not errors,
        "errors": errors,
        "kind": kind,
        "when": when,
        "what": what,
        "sections": sections,
    }


def cards_of(board):
    return board.setdefault("cards", {})


def card_key(issue):
    if issue is None:
        return None
    return str(issue)


def get_card(board, issue):
    key = card_key(issue)
    if not key:
        return None
    cards = board.get("cards") or {}
    if key in cards:
        return cards[key]
    issues = board.get("issues") or {}
    for name, num in issues.items():
        if str(num) == key:
            status = (board.get("status") or {}).get(name) or "Backlog"
            card = {
                "number": int(num) if str(num).isdigit() else num,
                "id": name,
                "column": status,
                "history": [status] if status in COLUMNS else ["Backlog"],
            }
            cards_of(board)[key] = card
            return card
    return None


def put_card(board, issue, **fields):
    key = card_key(issue)
    card = cards_of(board).get(key) or {
        "number": int(issue) if str(issue).isdigit() else issue,
        "column": "Backlog",
        "history": ["Backlog"],
        "blocked_by": [],
        "records": [],
        "claims": [],
    }
    card.update(fields)
    card.setdefault("column", "Backlog")
    card.setdefault("history", [card.get("column") or "Backlog"])
    card.setdefault("blocked_by", [])
    card.setdefault("records", [])
    card.setdefault("claims", [])
    cards_of(board)[key] = card
    board.setdefault("status", {})[key] = card["column"]
    if card.get("id"):
        board.setdefault("issues", {})[card["id"]] = card.get("number")
        board["status"][card["id"]] = card["column"]
    return card


def set_column(board, card, column):
    card["column"] = column
    history = list(card.get("history") or [])
    if not history or history[-1] != column:
        history.append(column)
    card["history"] = history
    key = card_key(card.get("number"))
    board.setdefault("status", {})[key] = column
    if card.get("id"):
        board["status"][card["id"]] = column
    cards_of(board)[key] = card
    return card


def issue_has_sub_issues(board, issue):
    card = get_card(board, issue) or {}
    if card.get("sub_issues"):
        return True
    key = card.get("id")
    subs = (board.get("sub_issues") or {}).get(key) or {}
    for rec in subs.values():
        if rec.get("number") or rec.get("state") == "open":
            return True
    parent = card_key(issue)
    for recs in (board.get("sub_issues") or {}).values():
        for rec in recs.values():
            if str(rec.get("number")) == parent:
                return True
    return False


def column_of_issue(board, issue):
    card = get_card(board, issue)
    if card:
        return card.get("column") or "Backlog"
    return (board.get("status") or {}).get(card_key(issue)) or "Backlog"


def open_blockers(board, card):
    waiting = []
    for other in card.get("blocked_by") or []:
        if column_of_issue(board, other) != "Done":
            waiting.append(other)
    me = card_key(card.get("number"))
    for src, dest in board.get("blocks") or []:
        if card_key(dest) == me and column_of_issue(board, src) != "Done":
            if src not in waiting and card_key(src) not in [card_key(x) for x in waiting]:
                waiting.append(src)
    return waiting


def confirmed_slots(root):
    path = os.path.join(vmodel_root(root), "registries", "tol.json")
    slots = {}
    if not os.path.isfile(path):
        return slots
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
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


def task_text(card):
    parts = [
        card.get("what") or "",
        card.get("how") or "",
        card.get("body") or "",
        card.get("title") or "",
    ]
    return " ".join(parts)


def needs_code(card):
    if card.get("writes_code") is True:
        return True
    if card.get("writes_code") is False:
        return False
    stage = card.get("stage") or ""
    team = card.get("team") or ""
    if stage in CODE_STAGES or team == "build":
        return True
    return bool(CODE_TASK_RE.search(task_text(card)))


def needs_tests(card):
    if card.get("writes_tests") is True:
        return True
    if card.get("writes_tests") is False:
        return False
    stage = card.get("stage") or ""
    team = card.get("team") or ""
    if stage in TEST_STAGES or team == "verification":
        return True
    return bool(TEST_TASK_RE.search(task_text(card)))


def stack_ready(root, card):
    slots = confirmed_slots(root)
    if needs_code(card) and "language" not in slots:
        return False, "stack"
    if needs_tests(card) and "test_runner" not in slots:
        return False, "stack"
    return True, None


def published_ids(root):
    nodes, _edges, _meta = load(vmodel_root(root))
    out = {}
    for nid, node in nodes.items():
        if node.get("status") in ("published", "amended"):
            out[nid] = node
    return nodes, out


def records_published(root, card):
    ids = list(card.get("records") or [])
    if not ids:
        return True
    _nodes, published = published_ids(root)
    return all(nid in published for nid in ids)


def has_published_records(root, card):
    ids = list(card.get("records") or [])
    if not ids:
        return False
    _nodes, published = published_ids(root)
    return any(nid in published for nid in ids)


def claims_proven(root, card):
    claims = list(card.get("claims") or [])
    if not claims:
        return True, []
    nodes, edges, _meta = load(vmodel_root(root))
    missing = []
    for tid in claims:
        node = nodes.get(tid) or {}
        if node.get("status") not in ("published", "amended", None) and tid not in nodes:
            missing.append(tid)
            continue
        if not tst_has_passing_evidence(nodes, edges, tid):
            missing.append(tid)
    return (not missing), missing


def larger_job(card):
    return (card.get("size") or "") in LARGER


def review_ok(card):
    if not larger_job(card):
        return True
    return card.get("review") == "pass"


def skipped_column(card):
    history = [c for c in (card.get("history") or []) if c in COLUMNS]
    if not history:
        return True
    want = ["Backlog", "Ready", "In progress", "In review"]
    seen = []
    for col in history:
        if col == "In progress" and seen and seen[-1] == "In review":
            seen.append(col)
            continue
        if col not in seen:
            seen.append(col)
    for i, col in enumerate(want):
        if col not in seen:
            return True
        if i and want[i - 1] not in seen[: seen.index(col) + 1]:
            return True
    return False


def approve_signer_ok(root, card, signer):
    work_team = card.get("team")
    signer_team = agent_team(root, signer)
    if not signer_team or signer_team == work_team:
        return False
    if work_team == "verification":
        return signer_team == "quality" and signer in (team_members(root).get("quality") or [])
    return signer == "test-master" or signer_team == "verification"


def start_signer_ok(root, card, signer):
    return agent_team(root, signer) == card.get("team")


def accept_signer_ok(signer):
    return signer in ("AID", "A.I.D", "aid")


def review_signer_ok(root, signer):
    return agent_team(root, signer) == "quality"


def form_complete(card, root):
    body = card.get("body") or ""
    if not body:
        return bool(card.get("stage") and card.get("team") and card.get("form_ok"))
    checked = check_form(body, root=root)
    return checked.get("ok")


def refuse(reason, token=None, **extra):
    out = {"moved": False, "reason": reason}
    if token:
        out["token"] = token
    out.update(extra)
    return out


def apply_gate(root, board, body, signer, issue, association=None):
    if not allowed_author(association):
        return refuse("stranger", ignored=True)
    parsed = parse_gate(body)
    if not parsed:
        return refuse("not a gate")
    token = parsed["token"]
    card = get_card(board, issue)
    if card is None:
        return refuse("unknown issue", token=token)
    if parsed.get("alias") and issue_has_sub_issues(board, issue):
        return refuse("alias needs a flat issue", token=token)
    column = card.get("column") or "Backlog"
    need = GATE_FROM[token]
    if column != need:
        return refuse("column", token=token, column=column)
    if token == GATE_ACCEPT:
        if not accept_signer_ok(signer):
            return refuse("signer", token=token)
        if not parsed.get("size"):
            return refuse("size", token=token)
        if not form_complete(card, root):
            return refuse("form", token=token)
        if not card.get("stage"):
            return refuse("stage", token=token)
        team = card.get("team") or stage_team(root, card.get("stage"))
        if not team:
            return refuse("team", token=token)
        card["team"] = team
        card["size"] = parsed["size"]
        set_column(board, card, "Ready")
        return {"moved": True, "token": token, "to": "Ready", "column": "Ready",
                "size": card["size"], "issue": card.get("number")}
    if token == GATE_START:
        if not start_signer_ok(root, card, signer):
            return refuse("signer", token=token)
        waiting = open_blockers(board, card)
        if waiting:
            return refuse("blocked", token=token, blocked_by=waiting)
        ok, why = stack_ready(root, card)
        if not ok:
            return refuse(why, token=token)
        set_column(board, card, "In progress")
        return {"moved": True, "token": token, "to": "In progress",
                "column": "In progress", "issue": card.get("number")}
    if token == GATE_SUBMIT:
        if not start_signer_ok(root, card, signer):
            return refuse("signer", token=token)
        if not card.get("pr") and not has_published_records(root, card):
            return refuse("submit", token=token)
        set_column(board, card, "In review")
        return {"moved": True, "token": token, "to": "In review",
                "column": "In review", "issue": card.get("number")}
    if token == GATE_REVIEW:
        if not review_signer_ok(root, signer):
            return refuse("signer", token=token)
        if agent_team(root, signer) == card.get("team"):
            return refuse("own work", token=token)
        if card.get("open_defects"):
            parsed["verdict"] = "fail"
        if parsed.get("verdict") == "fail":
            card["review"] = "fail"
            set_column(board, card, "In progress")
            return {"moved": True, "token": token, "fail": True, "to": "In progress",
                    "column": "In progress", "issue": card.get("number")}
        card["review"] = "pass"
        return {"moved": False, "token": token, "review": "pass",
                "column": "In review", "issue": card.get("number")}
    if token == GATE_APPROVE:
        if not approve_signer_ok(root, card, signer):
            if agent_team(root, signer) == card.get("team"):
                return refuse("own work", token=token)
            return refuse("signer", token=token)
        if card.get("open_defects"):
            parsed["verdict"] = "fail"
        if parsed.get("verdict") == "fail":
            card["approve"] = "fail"
            set_column(board, card, "In progress")
            return {"moved": True, "token": token, "fail": True, "to": "In progress",
                    "column": "In progress", "issue": card.get("number")}
        if not review_ok(card):
            return refuse("review", token=token)
        proven, missing = claims_proven(root, card)
        if not proven:
            return refuse("evidence", token=token, missing=missing)
        if not records_published(root, card):
            return refuse("records", token=token)
        if card.get("pr") and not card.get("pr_merged"):
            card["approve"] = "pass"
            card["merge"] = True
            return {"moved": False, "token": token, "merge": True,
                    "column": "In review", "issue": card.get("number")}
        if skipped_column(card):
            return refuse("column", token=token)
        card["approve"] = "pass"
        card["approved_by"] = signer
        set_column(board, card, "Done")
        done = done_state(root, board, card)
        if not done.get("ok"):
            set_column(board, card, "In review")
            card["approve"] = None
            return refuse(done.get("reason") or "done", token=token, done=done)
        return {"moved": True, "token": token, "to": "Done", "column": "Done",
                "issue": card.get("number"), "done": done}
    return refuse("not a gate")


def done_state(root, board, card):
    reasons = []
    if skipped_column(card) and card.get("column") != "Done":
        reasons.append("skipped")
    history = card.get("history") or []
    for col in ("Backlog", "Ready", "In progress", "In review"):
        if col not in history:
            reasons.append("skipped")
            break
    work_team = card.get("team")
    approver = card.get("approved_by")
    if not approver or agent_team(root, approver) == work_team:
        reasons.append("approve")
    proven, missing = claims_proven(root, card)
    if not proven:
        reasons.append("evidence")
    if not records_published(root, card):
        reasons.append("records")
    if card.get("pr") and not card.get("pr_merged"):
        reasons.append("merge")
    return {
        "ok": not reasons,
        "reasons": reasons,
        "missing": missing if not proven else [],
        "proven_requirement": False,
    }


def finish_merge(root, board, issue, signer):
    card = get_card(board, issue)
    if not card:
        return refuse("unknown issue")
    if card.get("approve") != "pass" or not card.get("merge"):
        return refuse("approve")
    card["pr_merged"] = True
    card["approved_by"] = signer or card.get("approved_by")
    set_column(board, card, "Done")
    done = done_state(root, board, card)
    if not done.get("ok"):
        set_column(board, card, "In review")
        return refuse(done.get("reason") or "done", done=done)
    return {"moved": True, "to": "Done", "column": "Done", "issue": card.get("number")}


def migrate_log_path(root):
    return os.path.join(vmodel_root(root), MIGRATE_LOG)


def read_migrate_log(root):
    path = migrate_log_path(root)
    if not os.path.isfile(path):
        return []
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def append_migrate_log(root, row):
    path = migrate_log_path(root)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(row, sort_keys=True) + "\n")


def sub_issue_rows(board):
    rows = []
    issues = board.get("issues") or {}
    parents = {}
    for name, num in issues.items():
        parents[name] = num
    for rec in (board.get("cards") or {}).values():
        if rec.get("id") and rec.get("number") is not None:
            parents[rec.get("id")] = rec.get("number")
        if rec.get("number") is not None:
            parents[str(rec.get("number"))] = rec.get("number")
    for parent_id, subs in (board.get("sub_issues") or {}).items():
        parent_num = parents.get(parent_id) or parent_id
        for stage, rec in (subs or {}).items():
            num = rec.get("number")
            if num in (None, "example"):
                continue
            state = rec.get("state") or "open"
            rows.append({
                "parent": parent_id,
                "parent_number": parent_num,
                "stage": stage,
                "number": num,
                "state": state,
                "title": rec.get("title"),
            })
    return rows


def plan_migration(board):
    actions = []
    for row in sub_issue_rows(board):
        if row.get("state") == "closed":
            actions.append({
                "action": "leave",
                "number": row["number"],
                "parent": row["parent_number"],
                "reason": "closed",
            })
            continue
        actions.append({
            "action": "promote",
            "number": row["number"],
            "parent": row["parent_number"],
            "relates_to": row["parent_number"],
            "stage": row.get("stage"),
            "title": row.get("title"),
        })
    return actions


def relates_path(root):
    return os.path.join(product_root(root), ".aid", "relationships.jsonl")


def append_relates(root, child, parent):
    path = relates_path(root)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    row = {
        "op": "add",
        "from": "issue:%s" % child,
        "type": "relates_to",
        "to": "issue:%s" % parent,
    }
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(row, sort_keys=True) + "\n")
    return row


def migrate(root, board, apply=False, undo=False):
    if undo:
        return undo_migration(root, board)
    actions = plan_migration(board)
    out = {"dry_run": not apply, "actions": actions, "applied": []}
    if not apply:
        return out
    for item in actions:
        if item.get("action") != "promote":
            append_migrate_log(root, dict(item, applied=False))
            continue
        child = item["number"]
        parent = item["parent"]
        card = put_card(
            board, child,
            title=item.get("title"),
            stage=item.get("stage"),
            column=column_of_issue(board, child),
            relates_to=parent,
            promoted_from=parent,
        )
        rel = append_relates(root, child, parent)
        parent_key = None
        for name, num in (board.get("issues") or {}).items():
            if str(num) == str(parent) or name == str(parent):
                parent_key = name
                break
        if parent_key:
            subs = (board.get("sub_issues") or {}).get(parent_key) or {}
            for stage, rec in list(subs.items()):
                if str(rec.get("number")) == str(child):
                    rec["promoted"] = True
                    rec["state"] = rec.get("state") or "open"
        log_row = dict(item, applied=True, relates=rel, card=card.get("number"))
        append_migrate_log(root, log_row)
        out["applied"].append(log_row)
    out["dry_run"] = False
    return out


def undo_migration(root, board):
    rows = read_migrate_log(root)
    restored = []
    path = relates_path(root)
    keep = []
    drop = set()
    for row in rows:
        if row.get("applied") and row.get("action") == "promote":
            drop.add(("issue:%s" % row.get("number"), "issue:%s" % row.get("parent")))
            cards = board.get("cards") or {}
            cards.pop(card_key(row.get("number")), None)
            restored.append(row.get("number"))
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                item = json.loads(line)
                key = (item.get("from"), item.get("to"))
                if item.get("type") == "relates_to" and key in drop:
                    continue
                keep.append(item)
        with open(path, "w", encoding="utf-8") as f:
            for item in keep:
                f.write(json.dumps(item, sort_keys=True) + "\n")
    append_migrate_log(root, {"action": "undo", "restored": restored})
    return {"undone": True, "restored": restored}


def attach_card(board, issue, usr_id, kind, what, body, stage, team, root):
    stage = stage or None
    team = team or (stage_team(root, stage) if stage else None)
    card = put_card(
        board, issue,
        id=usr_id,
        kind=kind,
        title=what,
        what=what,
        body=body,
        stage=stage,
        team=team,
        column="Backlog",
        history=["Backlog"],
        form_ok=True,
    )
    if usr_id:
        board.setdefault("issues", {})[str(usr_id)] = issue
        board.setdefault("status", {}).setdefault(str(usr_id), "Backlog")
        board.setdefault("parents", {})[usr_id] = {
            "kind": kind, "title": what, "issue": issue, "stage": stage, "team": team,
        }
    board.setdefault("status", {})[card_key(issue)] = "Backlog"
    return card
