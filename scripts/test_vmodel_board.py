#!/usr/bin/env python3
import json
import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_board import (  # noqa: E402
    COLUMNS, KIND_NOTE, KIND_SYSTEM, MARKER_DASHBOARD, MARKER_NOTE,
    MARKER_SYSTEM, PHASES, cmd_event, cmd_note, cmd_trail, column_from_subs,
    desired_column, format_block, format_note, format_parent_dashboard,
    format_sub_dashboard, format_system, link_reqs, log_matches, next_column,
    plan_rows, proof_ok, read_log, req_facts, resolve_usr, sign_comment,
    skipped_stages, usr_facts, check_parent, processes_for, PROCESS_ORDER,
    gate_effect, cmd_attach, cmd_gate, cmd_setup, cmd_migrate, cmd_sync_gates,
    LANE_PROCESSES,
)
import aid_gate  # noqa: E402
import aid_issues  # noqa: E402
from vmodel_common import load  # noqa: E402

def write_min_ssot(root):
    os.makedirs(os.path.join(root, "registries"))
    os.makedirs(os.path.join(root, "graph"))
    usr = {
        "USR-KTL-001": {
            "id": "USR-KTL-001", "kind": "USR", "project": "KTL",
            "title": "Boil water", "statement": "Boil water at the press of a button.",
            "status": "published", "effort": {"lane": "tiny"},
        }
    }
    req = {
        "REQ-KTL-001": {
            "id": "REQ-KTL-001", "kind": "REQ", "project": "KTL",
            "title": "Boil water", "statement": "Pressing Start heats water until it boils.",
            "status": "published",
        }
    }
    fnc = {
        "FNC-KTL-001": {
            "id": "FNC-KTL-001", "kind": "FNC", "project": "KTL",
            "title": "Start heat", "statement": "Start heats the water.",
            "status": "published",
        }
    }
    unt = {
        "UNT-KTL-001": {
            "id": "UNT-KTL-001", "kind": "UNT", "project": "KTL",
            "title": "start_guard", "statement": "Heater runs when start is pressed.",
            "status": "published", "source_files": ["src/start_guard.py"],
        }
    }
    edges = [
        {"from": "REQ-KTL-001", "to": "USR-KTL-001", "type": "derives"},
        {"from": "FNC-KTL-001", "to": "REQ-KTL-001", "type": "implements"},
        {"from": "UNT-KTL-001", "to": "FNC-KTL-001", "type": "refines"},
        {"from": "UNT-KTL-001", "to": "src/start_guard.py", "type": "coded_in"},
    ]
    pairs = (
        ("usr.json", usr), ("req.json", req), ("fnc.json", fnc), ("unt.json", unt),
    )
    for name, data in pairs:
        with open(os.path.join(root, "registries", name), "w", encoding="utf-8") as f:
            json.dump(data, f)
    with open(os.path.join(root, "graph", "edges.json"), "w", encoding="utf-8") as f:
        json.dump(edges, f)
    with open(os.path.join(root, "graph", "meta.json"), "w", encoding="utf-8") as f:
        json.dump({"graph_version": 1, "projects": ["KTL"]}, f)
    with open(os.path.join(root, "board.json"), "w", encoding="utf-8") as f:
        json.dump({"status": {}, "sub_issues": {}, "issues": {}}, f)


class NextColumn(unittest.TestCase):
    def test_new_item_starts_backlog(self):
        self.assertEqual(next_column(None, "Done"), "Backlog")

    def test_one_step(self):
        self.assertEqual(next_column("Backlog", "In review"), "Ready")
        self.assertEqual(next_column("Ready", "Done"), "In progress")
        self.assertEqual(next_column("In progress", "In review"), "In review")

    def test_no_skip_and_no_back(self):
        self.assertEqual(next_column("In review", "Backlog"), "In review")
        self.assertEqual(next_column("Done", "Done"), "Done")
        self.assertEqual(COLUMNS[-1], "Done")


class Desired(unittest.TestCase):
    def test_intake(self):
        self.assertEqual(desired_column({}), "Backlog")
        self.assertEqual(desired_column({}, event="intake"), "Backlog")

    def test_published_ready(self):
        self.assertEqual(desired_column({"published": True}), "Ready")

    def test_coding(self):
        self.assertEqual(desired_column({"published": True, "coding_started": True}),
                         "In progress")

    def test_pr_open(self):
        self.assertEqual(desired_column({"coding_started": True}, {"pr_open": True}),
                         "In review")

    def test_done_needs_merge(self):
        ssot = {"published": True, "coding_started": True, "tests_pass": True}
        self.assertEqual(desired_column(ssot, event="pr_merged"), "In progress")
        self.assertEqual(desired_column(ssot, {"pr_merged": True}), "Done")


class Subs(unittest.TestCase):
    def test_backlog_until_requirements_closed(self):
        self.assertEqual(column_from_subs({}), "Backlog")
        self.assertEqual(column_from_subs({
            "Requirements": {"state": "open"},
        }), "Backlog")

    def test_ready_when_design_closed(self):
        subs = {p: {"state": "closed", "reason": "completed"} for p in PHASES[:4]}
        for p in PHASES[4:]:
            subs[p] = {"state": "open"}
        self.assertEqual(column_from_subs(subs), "Ready")

    def test_in_progress_when_code_open_with_branch(self):
        subs = {p: {"state": "closed", "reason": "completed"} for p in PHASES[:4]}
        subs["Code"] = {"state": "open", "branch": True}
        for p in PHASES[5:]:
            subs[p] = {"state": "open"}
        self.assertEqual(column_from_subs(subs), "In progress")

    def test_done_needs_all_closed_merge_and_acceptance(self):
        subs = {p: {"state": "closed", "reason": "completed"} for p in PHASES}
        self.assertEqual(column_from_subs(subs), "In progress")
        self.assertEqual(column_from_subs(subs, {"pr_open": True}), "In review")
        self.assertEqual(column_from_subs(subs, {"pr_merged": True}), "In review")
        self.assertEqual(column_from_subs(subs, {
            "pr_merged": True, "acceptance_ok": True,
        }), "Done")

    def test_tiny_lane_skips(self):
        skip = skipped_stages({"lane": "tiny", "stages": ["USR", "REQ"]})
        self.assertIn("Functions", skip)
        self.assertIn("Unit test", skip)
        self.assertNotIn("Requirements", skip)
        self.assertNotIn("Acceptance test", skip)

    def test_empty_test_levels(self):
        skip = skipped_stages({"lane": "large"}, [{"level": "integration", "reason": "no INT"}])
        self.assertEqual(skip, ["Integration test"])


class Kettle(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, ".vmodel")
        write_min_ssot(self.root)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_ktl_001_in_progress(self):
        nodes, edges, _ = load(self.root)
        facts = req_facts(nodes, edges, "REQ-KTL-001")
        self.assertTrue(facts["published"])
        self.assertTrue(facts["coding_started"])
        self.assertFalse(facts["tests_pass"])
        self.assertFalse(facts["acceptance_ok"])
        self.assertEqual(desired_column(facts), "In progress")
        self.assertEqual(resolve_usr("REQ-KTL-001", nodes, edges), "USR-KTL-001")
        usr = usr_facts(nodes, edges, "USR-KTL-001")
        self.assertEqual(usr["reqs"], ["REQ-KTL-001"])
        self.assertEqual(usr["scope"]["Requirements"][0]["id"], "REQ-KTL-001")
        rows = {r["id"]: r for r in plan_rows(nodes, edges)}
        self.assertEqual(rows["USR-KTL-001"]["desired"], "In progress")
        self.assertEqual(rows["USR-KTL-001"]["reqs"], ["REQ-KTL-001"])
        self.assertNotIn("REQ-KTL-001", rows)
        self.assertEqual(next_column(None, rows["USR-KTL-001"]["desired"]), "Backlog")

    def test_amend_links_earlier_parent(self):
        board = {}
        link_reqs(board, "USR-KTL-001", ["REQ-KTL-001"])
        link_reqs(board, "USR-KTL-099", ["REQ-KTL-001"])
        self.assertEqual(board["req_parent"]["REQ-KTL-001"], "USR-KTL-099")
        self.assertEqual(board["amended_from"]["REQ-KTL-001"], "USR-KTL-001")


class Comment(unittest.TestCase):
    def test_sign(self):
        self.assertIn("— A.I.D", sign_comment("hello", "AID"))
        self.assertIn("— Issue Manager", sign_comment("moved", "issue-manager"))
        self.assertIn("— Adept", sign_comment("coded start_guard", "adept"))

    def test_block_labels(self):
        body = format_block(
            "USR-KTL-001", "Ready", "In progress", "Code",
            "adept ; Last Boss slice", "UNT-KTL-001; src/start_guard.py",
            "test-master unit tests", "abc123", "first entry")
        self.assertIn("**USR-KTL-001: Ready → In progress**", body)
        for label in ("Phase done:", "Who:", "Changed:", "Next:", "Proof:", "Back:"):
            self.assertIn("**%s**" % label, body)
        sys_body = format_system(body, "board-keeper")
        self.assertTrue(sys_body.startswith(MARKER_SYSTEM))
        self.assertIn("[system]", sys_body)
        self.assertIn("— Issue Manager", sys_body)

    def test_note_marker(self):
        body = format_note("Coded start_guard. Concern: no dry-run log.", "adept")
        self.assertTrue(body.startswith(MARKER_NOTE))
        self.assertIn("— Adept", body)
        self.assertNotIn("[system]", body)

    def test_dashboards(self):
        stages = {p: {"state": "open", "number": i + 1, "owner": "adept" if p == "Code" else "req-guardian"}
                  for i, p in enumerate(PHASES)}
        reqs = [{
            "id": "REQ-KTL-001",
            "statement": "Pressing Start heats water until it boils.",
            "stage": "Code",
            "acceptance": "TST-KTL-001",
            "proof": "abc123",
            "amended_from": None,
        }]
        parent = format_parent_dashboard(
            "USR-KTL-001", "As a kettle user I want to boil water at the press of a button so I can make tea fast.",
            "In progress", stages, "none", "2026-10-16T05:00:00Z", reqs=reqs)
        self.assertTrue(parent.startswith(MARKER_DASHBOARD))
        self.assertIn("USR-KTL-001", parent)
        self.assertIn("| REQ | Sentence | Stage | Acceptance TST | Proof | Earlier |", parent)
        self.assertIn("REQ-KTL-001", parent)
        self.assertIn("| # | Stage | Status | Owner | Proof | Issue |", parent)
        self.assertIn("Code", parent)
        sub = format_sub_dashboard(
            "Code", "#12 USR-KTL-001", "adept", "open",
            [{"id": "UNT-KTL-001", "status": "published"}],
            "abc123", "Last Boss slice", "2026-10-16T05:00:00Z")
        self.assertTrue(sub.startswith(MARKER_DASHBOARD))
        self.assertIn("**Parent:**", sub)
        self.assertIn("UNT-KTL-001 (published)", sub)

    def test_no_column_change_header(self):
        body = format_block(
            "USR-KTL-001", "Ready", "Ready", "Functions",
            "functional-specs ; SSOT Gate published", "FNC-KTL-001",
            "system-designer", "baseline g1", "first entry")
        self.assertIn("**USR-KTL-001: no column change**", body)

    def test_proof_ok(self):
        self.assertFalse(proof_ok(""))
        self.assertFalse(proof_ok("  "))
        self.assertTrue(proof_ok("abc123"))


class EventLog(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, ".vmodel")
        write_min_ssot(self.root)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_no_proof_no_move(self):
        out = cmd_event(self.root, "intake", "REQ-KTL-001", payload={"phase": "Requirements"})
        self.assertEqual(out.get("blocked"), "no proof")
        self.assertEqual(read_log(self.root), [])
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f).get("status"), {})

    def test_event_writes_block_and_log(self):
        out = cmd_event(self.root, "intake", "REQ-KTL-001", payload={
            "phase": "Requirements",
            "who": "req-guardian ; intake",
            "changed": "USR-KTL-001, REQ-KTL-001",
            "next": "ssot-gate Gate 1",
            "proof": "proposal USR-KTL-001",
        })
        self.assertTrue(out.get("moved"))
        self.assertEqual(out.get("id"), "USR-KTL-001")
        self.assertEqual(out.get("next"), "Backlog")
        self.assertIn("**USR-KTL-001: (new) → Backlog**", out["comment"])
        self.assertIn(MARKER_SYSTEM, out["comment"])
        self.assertIn("[system]", out["comment"])
        log = read_log(self.root)
        self.assertGreaterEqual(len(log), 1)
        self.assertTrue(all((r.get("kind") or KIND_SYSTEM) == KIND_SYSTEM for r in log))
        self.assertTrue(all(r.get("usr") == "USR-KTL-001" for r in log))
        self.assertTrue(all("REQ-KTL-001" in (r.get("reqs") or []) for r in log))
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        self.assertEqual(board.get("sub_issues") or {}, {})
        self.assertEqual(board["req_parent"]["REQ-KTL-001"], "USR-KTL-001")
        phase = cmd_event(self.root, "phase", "REQ-KTL-001", payload={
            "phase": "Functions",
            "who": "functional-specs ; SSOT Gate published",
            "changed": "FNC-KTL-001",
            "next": "system-designer",
            "proof": "baseline 2026-10-16-g1",
        })
        self.assertFalse(phase.get("moved"))
        self.assertIn("no column change", phase["comment"])
        trail = cmd_trail(self.root, "REQ-KTL-001", kind=KIND_SYSTEM)
        self.assertEqual(trail["usr"], "USR-KTL-001")
        self.assertGreaterEqual(len(trail["rendered"]), 2)
        note = cmd_note(self.root, "s1", "Minted USR and REQ for boil.", "req-guardian",
                        req_id="REQ-KTL-001", stage="Requirements", gh=False)
        self.assertIn(MARKER_NOTE, note["body"])
        self.assertIn("— Req Guardian", note["body"])
        self.assertEqual(note["usr"], "USR-KTL-001")
        sys_only = cmd_trail(self.root, "USR-KTL-001", kind=KIND_SYSTEM)
        notes_only = cmd_trail(self.root, "REQ-KTL-001", kind=KIND_NOTE)
        self.assertTrue(all(MARKER_SYSTEM in b for b in sys_only["rendered"]))
        self.assertTrue(all(MARKER_NOTE in b for b in notes_only["rendered"]))
        self.assertEqual(len(notes_only["entries"]), 1)


GOOD = """### Kind
Requirement

### What
Boil water

### Why
A person making tea

### When
SWE.3

### Criteria
Water boils then heat stops

### How
One button starts a timed heat
"""


class ParentForm(unittest.TestCase):
    def test_five_fields_pass(self):
        out = check_parent(GOOD, allowed=["SWE.3", "SWE.4"])
        self.assertTrue(out["ok"])
        self.assertEqual(out["kind"], "SYS.1")

    def test_missing_heading(self):
        body = GOOD.replace("### Why\nA person making tea\n", "")
        out = check_parent(body)
        self.assertFalse(out["ok"])
        self.assertIn("missing Why", out["errors"])

    def test_fourth_line(self):
        body = GOOD.replace("### What\nBoil water\n", "### What\nBoil water\nline two\nline three\nline four\n")
        out = check_parent(body)
        self.assertFalse(out["ok"])
        self.assertTrue(any("What" in e for e in out["errors"]))

    def test_when_outside_ten(self):
        body = GOOD.replace("SWE.3", "tomorrow")
        out = check_parent(body)
        self.assertFalse(out["ok"])
        self.assertIn("When is not a process id", out["errors"])

    def test_when_not_on_list(self):
        out = check_parent(GOOD, allowed=["SWE.4"])
        self.assertFalse(out["ok"])
        self.assertIn("When is not on the process list", out["errors"])

    def test_lanes(self):
        self.assertEqual(processes_for("tiny"), ["SWE.3", "SWE.4"])
        self.assertEqual(processes_for("large"), PROCESS_ORDER)
        self.assertEqual(len(LANE_PROCESSES["large"]), 10)

    def test_requirement_and_fix(self):
        tmp = tempfile.mkdtemp()
        root = os.path.join(tmp, ".vmodel")
        os.makedirs(root)
        with open(os.path.join(root, "board.json"), "w", encoding="utf-8") as f:
            json.dump({"nwo": "me/app"}, f)
        req = cmd_attach(root, 12, "USR-APP-001", "Requirement",
                         ["SWE.3"], what="Boil water")
        self.assertEqual(req["kind"], "SYS.1")
        self.assertEqual(req["stage"], "SWE.3")
        self.assertEqual(req["title"], "USR-APP-001 · Boil water")
        with open(os.path.join(root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        self.assertFalse(board.get("sub_issues"))
        self.assertEqual(board["cards"]["12"]["column"], "Backlog")
        fix = cmd_attach(root, 13, "USR-APP-002", "Fix",
                         ["SWE.3"], what="Heat never stops")
        self.assertEqual(fix["kind"], "SUP.9")
        self.assertTrue(fix["title"].startswith("SUP.9 ·"))
        shutil.rmtree(tmp)

    def test_gate_token(self):
        self.assertFalse(gate_effect("please start", "AID", "Backlog")["moved"])
        accept = gate_effect("/gate-accept small", "AID", "Backlog")
        self.assertTrue(accept["moved"])
        self.assertEqual(accept["to"], "Ready")
        leave = gate_effect("/gate-Parent-breakdown\nSWE.3 SWE.4", "AID", "Backlog")
        self.assertTrue(leave["moved"])
        self.assertEqual(leave["to"], "Ready")
        wrong = gate_effect("/gate-accept small", "adept", "Backlog")
        self.assertFalse(wrong["moved"])

    def test_accept_leaves_backlog(self):
        tmp = tempfile.mkdtemp()
        root = os.path.join(tmp, ".vmodel")
        os.makedirs(root)
        with open(os.path.join(root, "board.json"), "w", encoding="utf-8") as f:
            json.dump({"issues": {}, "nwo": "me/app"}, f)
        cmd_attach(root, 12, "USR-APP-001", "Requirement", ["SYS.2"], what="Boil water",
                   body=GOOD)
        out = cmd_gate(root, "/gate-accept small", signer="AID", issue=12)
        self.assertTrue(out["moved"])
        self.assertEqual(out["column"], "Ready")
        with open(os.path.join(root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        self.assertEqual(board["cards"]["12"]["column"], "Ready")
        self.assertFalse(board.get("sub_issues"))
        noted = cmd_note(root, 12, "Need is written.", "req-guardian", gh=False)
        self.assertFalse(noted["moved"])
        shutil.rmtree(tmp)


class KanbanSetup(unittest.TestCase):
    def _runner(self, calls):
        def runner(argv, stderr=None):
            calls.append(argv)
            joined = " ".join(argv)
            if "view" in argv and "repo" in argv:
                return json.dumps({
                    "owner": {"login": "me"}, "name": "app", "nameWithOwner": "me/app",
                })
            if "createProjectV2" in joined:
                return json.dumps({"data": {"createProjectV2": {"projectV2": {
                    "id": "PVT_1", "number": 3, "url": "https://example"}}}})
            if "repository(owner:" in joined:
                return json.dumps({"data": {"repository": {"id": "R_1", "owner": {"id": "O_1"}}}})
            if "groupByFields" in joined:
                return json.dumps({"data": {"node": {
                    "fields": {"nodes": [{"id": "F_1", "name": "Status", "options": [
                        {"id": "o", "name": "Backlog"}]}]},
                    "views": {"nodes": [{"id": "V_1", "name": "View 1", "layout": "TABLE_LAYOUT",
                                         "groupByFields": {"nodes": [{"name": "Status"}]}}]},
                }}})
            if "updateProjectV2View" in joined:
                return json.dumps({"data": {"updateProjectV2View": {"projectV2View": {
                    "id": "V_1", "name": "Board", "layout": "BOARD_LAYOUT"}}}})
            if "updateProjectV2Field" in joined:
                return json.dumps({"data": {"updateProjectV2Field": {"projectV2Field": {
                    "id": "F_1", "name": "Workflow Status",
                    "options": [{"id": "a", "name": c} for c in COLUMNS]}}}})
            return json.dumps({"data": {}})
        return runner

    def test_create_sends_graphql(self):
        tmp = tempfile.mkdtemp()
        root = os.path.join(tmp, ".vmodel")
        os.makedirs(root)
        calls = []
        out = cmd_setup(root, runner=self._runner(calls))
        blob = "\n".join(" ".join(c) for c in calls)
        self.assertIn("createProjectV2", blob)
        self.assertIn("Workflow Status", blob)
        self.assertIn("BOARD_LAYOUT", blob)
        self.assertTrue(out["created"])
        self.assertEqual(out["field"], "Workflow Status")
        self.assertFalse(out["grouped_by_workflow_status"])
        self.assertTrue(os.path.isfile(os.path.join(tmp, ".github", "ISSUE_TEMPLATE", "aid-request.yml")))
        self.assertTrue(os.path.isfile(os.path.join(tmp, ".github", "workflows", "aid-gates.yml")))
        self.assertTrue(os.path.isfile(os.path.join(tmp, ".github", "aid-gate.py")))
        with open(os.path.join(tmp, ".github", "workflows", "aid-gates.yml"), encoding="utf-8") as f:
            workflow = f.read()
        self.assertIn(".github/aid-gate.py", workflow)
        self.assertIn("--issue", workflow)
        self.assertIn("author_association", workflow)
        shutil.rmtree(tmp)

    def test_existing_project_does_not_create(self):
        tmp = tempfile.mkdtemp()
        root = os.path.join(tmp, ".vmodel")
        os.makedirs(root)
        with open(os.path.join(root, "board.json"), "w", encoding="utf-8") as f:
            json.dump({"project_id": "PVT_9", "project_number": 9}, f)
        calls = []
        out = cmd_setup(root, runner=self._runner(calls))
        self.assertTrue(out["already"])
        self.assertFalse(out["created"])
        self.assertEqual(calls, [])
        shutil.rmtree(tmp)


def write_published(root, records):
    os.makedirs(os.path.join(root, "registries"), exist_ok=True)
    os.makedirs(os.path.join(root, "graph"), exist_ok=True)
    by_kind = {}
    for nid, node in records.items():
        by_kind.setdefault(node["kind"].lower() + ".json", {})[nid] = node
    for name, data in by_kind.items():
        with open(os.path.join(root, "registries", name), "w", encoding="utf-8") as f:
            json.dump(data, f)
    edges = []
    for nid, node in records.items():
        if node.get("kind") == "EVD":
            for tst in node.get("evidences") or []:
                edges.append({"from": nid, "to": tst, "type": "evidences"})
    with open(os.path.join(root, "graph", "edges.json"), "w", encoding="utf-8") as f:
        json.dump(edges, f)


class FlatIssues(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, ".vmodel")
        os.makedirs(self.root)
        write_published(self.root, {
            "USR-APP-001": {
                "id": "USR-APP-001", "kind": "USR", "project": "APP",
                "title": "Boil water", "status": "published",
                "effort": {"lane": "small"},
            },
            "REQ-APP-001": {
                "id": "REQ-APP-001", "kind": "REQ", "project": "APP",
                "title": "Boil water", "status": "published",
            },
        })
        with open(os.path.join(self.root, "board.json"), "w", encoding="utf-8") as f:
            json.dump({"issues": {}, "status": {}, "cards": {}}, f)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def card(self, issue=12, **fields):
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        base = {
            "number": issue,
            "id": "USR-APP-001",
            "column": "Backlog",
            "history": ["Backlog"],
            "stage": "SYS.2",
            "team": "requirements",
            "body": GOOD.replace("SWE.3", "SYS.2"),
            "form_ok": True,
            "records": ["REQ-APP-001"],
            "claims": [],
            "blocked_by": [],
            "writes_code": False,
            "writes_tests": False,
        }
        base.update(fields)
        board.setdefault("cards", {})[str(issue)] = base
        board.setdefault("issues", {})["USR-APP-001"] = issue
        board.setdefault("status", {})[str(issue)] = base["column"]
        with open(os.path.join(self.root, "board.json"), "w", encoding="utf-8") as f:
            json.dump(board, f)
        return base

    def column(self, issue=12):
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        return board["cards"][str(issue)]["column"]

    def test_backlog_to_done(self):
        self.card()
        self.assertTrue(cmd_gate(self.root, "/gate-accept small", signer="AID", issue=12)["moved"])
        self.assertEqual(self.column(), "Ready")
        started = cmd_gate(self.root, "/gate-start", signer="req-guardian", issue=12)
        self.assertTrue(started["moved"])
        self.assertEqual(self.column(), "In progress")
        submitted = cmd_gate(self.root, "/gate-submit", signer="req-guardian", issue=12)
        self.assertTrue(submitted["moved"])
        self.assertEqual(self.column(), "In review")
        approved = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertTrue(approved["moved"])
        self.assertEqual(self.column(), "Done")
        self.assertTrue(approved.get("done", {}).get("ok"))
        self.assertFalse(approved.get("done", {}).get("proven_requirement"))

    def test_no_links_can_start(self):
        self.card(column="Ready", history=["Backlog", "Ready"], blocked_by=[])
        out = cmd_gate(self.root, "/gate-start", signer="req-guardian", issue=12)
        self.assertTrue(out["moved"])
        self.assertEqual(self.column(), "In progress")

    def test_blocked_cannot_start(self):
        self.card(issue=11, id="USR-APP-000", column="In progress",
                  history=["Backlog", "Ready", "In progress"])
        self.card(column="Ready", history=["Backlog", "Ready"], blocked_by=[11])
        out = cmd_gate(self.root, "/gate-start", signer="req-guardian", issue=12)
        self.assertFalse(out["moved"])
        self.assertEqual(out.get("reason"), "blocked")
        self.assertEqual(self.column(), "Ready")

    def test_team_cannot_approve_own_work(self):
        self.card(column="In review",
                  history=["Backlog", "Ready", "In progress", "In review"],
                  size="small")
        own = cmd_gate(self.root, "/gate-approve", signer="req-guardian", issue=12)
        self.assertFalse(own["moved"])
        self.assertEqual(own.get("reason"), "own work")
        self.card(stage="SWE.4", team="verification",
                  column="In review",
                  history=["Backlog", "Ready", "In progress", "In review"],
                  size="small", writes_tests=False)
        maker = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertFalse(maker["moved"])
        self.assertIn(maker.get("reason"), ("own work", "signer"))
        quality = cmd_gate(self.root, "/gate-approve", signer="last-boss", issue=12)
        self.assertTrue(quality["moved"])
        self.assertEqual(self.column(), "Done")

    def test_skipped_column_refused(self):
        self.card()
        skip = cmd_gate(self.root, "/gate-start", signer="req-guardian", issue=12)
        self.assertFalse(skip["moved"])
        self.assertEqual(skip.get("reason"), "column")
        self.assertEqual(self.column(), "Backlog")
        jump = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertFalse(jump["moved"])
        self.assertEqual(jump.get("reason"), "column")

    def test_stranger_comment_ignored(self):
        self.card()
        out = cmd_gate(self.root, "/gate-accept small", signer="AID", issue=12,
                       association="NONE")
        self.assertTrue(out.get("ignored"))
        self.assertFalse(out.get("moved"))
        self.assertEqual(self.column(), "Backlog")
        recorded = aid_gate.apply_comment(
            self.tmp, 12, "/gate-accept small", "CONTRIBUTOR", author="stranger")
        self.assertTrue(recorded.get("ignored"))
        owner = aid_gate.apply_comment(
            self.tmp, 12, "/gate-accept small", "OWNER", author="owner")
        self.assertFalse(owner.get("ignored"))
        self.assertTrue(owner.get("recorded"))
        self.assertEqual(owner.get("issue"), 12)

    def test_migration_dry_run(self):
        board = {
            "issues": {"USR-APP-001": 12},
            "cards": {"12": {"number": 12, "id": "USR-APP-001", "column": "In progress"}},
            "sub_issues": {
                "USR-APP-001": {
                    "SWE.3": {"number": 44, "state": "open", "title": "code"},
                    "SWE.4": {"number": 45, "state": "closed", "title": "unit test"},
                }
            },
        }
        with open(os.path.join(self.root, "board.json"), "w", encoding="utf-8") as f:
            json.dump(board, f)
        out = cmd_migrate(self.root)
        self.assertTrue(out["dry_run"])
        actions = {row["number"]: row["action"] for row in out["actions"]}
        self.assertEqual(actions[44], "promote")
        self.assertEqual(actions[45], "leave")
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            after = json.load(f)
        self.assertNotIn("44", after.get("cards") or {})
        self.assertFalse(os.path.isfile(os.path.join(self.root, "sub-issue-migration.jsonl")))
        applied = cmd_migrate(self.root, apply=True)
        self.assertFalse(applied["dry_run"])
        self.assertEqual(applied["applied"][0]["number"], 44)
        undone = cmd_migrate(self.root, undo=True)
        self.assertTrue(undone["undone"])
        self.assertIn(44, undone["restored"])

    def test_larger_job_needs_review(self):
        self.card()
        cmd_gate(self.root, "/gate-accept standard", signer="AID", issue=12)
        cmd_gate(self.root, "/gate-start", signer="req-guardian", issue=12)
        cmd_gate(self.root, "/gate-submit", signer="req-guardian", issue=12)
        missing = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertFalse(missing["moved"])
        self.assertEqual(missing.get("reason"), "review")
        reviewed = cmd_gate(self.root, "/gate-review pass", signer="last-boss", issue=12)
        self.assertEqual(reviewed.get("review"), "pass")
        approved = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertTrue(approved["moved"])
        self.assertEqual(self.column(), "Done")

    def test_gate_sync_moves_authorized_comment(self):
        self.card()
        with open(os.path.join(self.root, "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        board["nwo"] = "acme/app"
        with open(os.path.join(self.root, "board.json"), "w", encoding="utf-8") as f:
            json.dump(board, f)

        def runner(args, stderr=None):
            payload = [
                {
                    "id": 1,
                    "body": "/gate-accept small\n\n— A.I.D",
                    "author_association": "NONE",
                    "user": {"login": "stranger"},
                },
                {
                    "id": 2,
                    "body": "/gate-accept small\n\n— A.I.D",
                    "author_association": "OWNER",
                    "user": {"login": "owner"},
                },
            ]
            return json.dumps(payload).encode("utf-8")

        out = cmd_sync_gates(self.root, issue=12, runner=runner)
        self.assertEqual(out["ignored"][0]["reason"], "stranger")
        self.assertTrue(out["applied"][0]["moved"])
        self.assertEqual(self.column(), "Ready")
        again = cmd_sync_gates(self.root, issue=12, runner=runner)
        self.assertEqual(again["applied"], [])

    def test_claimed_pass_needs_evidence(self):
        write_published(self.root, {
            "REQ-APP-001": {
                "id": "REQ-APP-001", "kind": "REQ", "project": "APP",
                "title": "Boil water", "status": "published",
            },
            "TST-APP-001": {
                "id": "TST-APP-001", "kind": "TST", "project": "APP",
                "title": "Boil", "status": "published", "level": "acceptance",
            },
        })
        self.card(column="In review",
                  history=["Backlog", "Ready", "In progress", "In review"],
                  size="small", claims=["TST-APP-001"])
        refused = cmd_gate(self.root, "/gate-approve", signer="test-master", issue=12)
        self.assertFalse(refused["moved"])
        self.assertEqual(refused.get("reason"), "evidence")


if __name__ == "__main__":
    unittest.main()
