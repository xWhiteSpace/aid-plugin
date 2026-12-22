#!/usr/bin/env python3
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_common import load, read_checksum  # noqa: E402
from vmodel_guard import decide  # noqa: E402
from vmodel_lint import lint  # noqa: E402
from vmodel_publish import bootstrap, publish  # noqa: E402

SCRIPTS = os.path.dirname(os.path.abspath(__file__))
GUARD = os.path.join(SCRIPTS, "vmodel_guard.py")
PUBLISH = os.path.join(SCRIPTS, "vmodel_publish.py")


def decision():
    return {
        "question": "which wording",
        "options": ["a", "b"],
        "chosen": "a",
        "reason": "clearest",
        "rejected": [{"id": "b", "why": "vague"}],
        "predicted": "readable",
        "check": "review",
    }


def effort():
    return {"lane": "tiny", "gates": 2, "use": "one press", "done_enough": "boils", "reason": "small"}


def write_proposal(root, name, body):
    path = os.path.join(root, "proposals", name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(body, f)
    return path


def run_guard(payload):
    proc = subprocess.run(
        [sys.executable, GUARD],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode, json.loads(proc.stdout)


class PublishFlow(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, ".vmodel")
        bootstrap(self.root, ["KTL"])

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_bootstrap_writes_empty_registries(self):
        nodes, edges, meta = load(self.root)
        self.assertEqual(nodes, {})
        self.assertEqual(edges, [])
        self.assertEqual(meta.get("graph_version"), 0)
        self.assertTrue(read_checksum(self.root))

    def test_publish_usr_req(self):
        write_proposal(self.root, "usr.json", {
            "action": "create",
            "kind": "USR",
            "id": "USR-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "USR-KTL-001", "kind": "USR", "project": "KTL",
                "title": "Boil", "statement": "Boil water.",
                "status": "published", "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [],
        })
        write_proposal(self.root, "req.json", {
            "action": "create",
            "kind": "REQ",
            "id": "REQ-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "REQ-KTL-001", "kind": "REQ", "project": "KTL",
                "title": "Boil", "statement": "Start boils water.",
                "status": "published", "acceptance": "boils",
                "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [{"from": "REQ-KTL-001", "to": "USR-KTL-001", "type": "derives"}],
        })
        report = publish(self.root)
        self.assertEqual(report["accepted"], ["USR-KTL-001", "REQ-KTL-001"])
        self.assertEqual(report["refused"], [])
        nodes, edges, meta = load(self.root)
        self.assertIn("USR-KTL-001", nodes)
        self.assertIn("REQ-KTL-001", nodes)
        self.assertEqual(meta.get("graph_version"), 1)
        self.assertTrue(os.path.isdir(os.path.join(self.root, "proposals", "processed")))
        self.assertTrue(read_checksum(self.root))

    def test_user_link_edit_proposal_publishes(self):
        write_proposal(self.root, "usr.json", {
            "action": "create",
            "kind": "USR",
            "id": "USR-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "USR-KTL-001", "kind": "USR", "project": "KTL",
                "title": "Boil", "statement": "Boil water.",
                "status": "published", "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [],
        })
        write_proposal(self.root, "req.json", {
            "action": "create",
            "kind": "REQ",
            "id": "REQ-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "REQ-KTL-001", "kind": "REQ", "project": "KTL",
                "title": "Boil", "statement": "Start boils water.",
                "status": "published", "acceptance": "boils",
                "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [],
        })
        first = publish(self.root)
        self.assertEqual(first["refused"], [])
        nodes, _edges, _meta = load(self.root)
        live = nodes["REQ-KTL-001"]
        write_proposal(self.root, "link.json", {
            "action": "amend",
            "kind": "REQ",
            "id": "REQ-KTL-001",
            "proposed_by": "adrian",
            "base_version": live.get("version"),
            "previous": live,
            "new_full": dict(live),
            "link_edit": True,
            "edges_add": [{"from": "REQ-KTL-001", "to": "USR-KTL-001", "type": "derives"}],
            "edges_remove": [],
        })
        report = publish(self.root)
        self.assertEqual(report["refused"], [])
        _nodes, edges, _meta = load(self.root)
        self.assertTrue(any(e.get("type") == "derives" and e.get("from") == "REQ-KTL-001" for e in edges))

    def test_existing_tree_still_publishes(self):
        registries = os.path.join(self.root, "registries")
        usr = {
            "USR-KTL-001": {
                "id": "USR-KTL-001", "kind": "USR", "project": "KTL",
                "title": "Boil", "statement": "Boil water.",
                "status": "published", "version": 1, "effort": effort(),
            }
        }
        with open(os.path.join(registries, "usr.json"), "w", encoding="utf-8") as f:
            json.dump(usr, f)
        write_proposal(self.root, "req.json", {
            "action": "create",
            "kind": "REQ",
            "id": "REQ-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "REQ-KTL-001", "kind": "REQ", "project": "KTL",
                "title": "Boil", "statement": "Start boils water.",
                "status": "published", "acceptance": "boils",
                "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [{"from": "REQ-KTL-001", "to": "USR-KTL-001", "type": "derives"}],
        })
        report = publish(self.root)
        self.assertEqual(report["refused"], [])
        nodes, _, _ = load(self.root)
        self.assertIn("USR-KTL-001", nodes)
        self.assertIn("REQ-KTL-001", nodes)

    def test_failed_evidence_cannot_pass(self):
        nodes, edges, meta = load(self.root)
        tst = {
            "TST-KTL-001": {
                "id": "TST-KTL-001", "kind": "TST", "project": "KTL",
                "title": "boil", "statement": "boils", "status": "not_run",
                "level": "acceptance", "version": 1,
            }
        }
        req = {
            "REQ-KTL-001": {
                "id": "REQ-KTL-001", "kind": "REQ", "project": "KTL",
                "title": "Boil", "statement": "Start boils water.",
                "status": "published", "version": 1, "effort": effort(),
            }
        }
        with open(os.path.join(self.root, "registries", "tst.json"), "w", encoding="utf-8") as f:
            json.dump(tst, f)
        with open(os.path.join(self.root, "registries", "req.json"), "w", encoding="utf-8") as f:
            json.dump(req, f)
        with open(os.path.join(self.root, "graph", "edges.json"), "w", encoding="utf-8") as f:
            json.dump([{"from": "TST-KTL-001", "to": "REQ-KTL-001", "type": "verifies"}], f)
        write_proposal(self.root, "evd.json", {
            "action": "create",
            "kind": "EVD",
            "id": "EVD-KTL-001",
            "proposed_by": "last-boss",
            "base_version": 0,
            "new_full": {
                "id": "EVD-KTL-001", "kind": "EVD", "project": "KTL",
                "title": "run", "statement": "failed run",
                "status": "published", "command": "false",
                "commit": "abc", "ran_at": "2026-12-22T00:00:00Z",
                "outcome": "fail", "artifact_path": "out.txt",
            },
            "edges_add": [{"from": "EVD-KTL-001", "to": "TST-KTL-001", "type": "evidences"}],
        })
        report = publish(self.root)
        self.assertEqual(report["refused"], [])
        nodes, edges, _ = load(self.root)
        self.assertEqual(nodes["TST-KTL-001"]["status"], "failed")
        live = dict(nodes["TST-KTL-001"])
        write_proposal(self.root, "pass.json", {
            "action": "amend",
            "kind": "TST",
            "id": "TST-KTL-001",
            "proposed_by": "test-master",
            "base_version": live.get("version"),
            "previous": live,
            "new_full": dict(live, status="passed"),
            "edges_add": [],
        })
        report = publish(self.root)
        self.assertTrue(report["refused"])
        nodes, _, _ = load(self.root)
        self.assertNotEqual(nodes["TST-KTL-001"]["status"], "passed")

    def test_outcome_must_be_pass_or_fail(self):
        write_proposal(self.root, "evd.json", {
            "action": "create",
            "kind": "EVD",
            "id": "EVD-KTL-001",
            "proposed_by": "last-boss",
            "base_version": 0,
            "new_full": {
                "id": "EVD-KTL-001", "kind": "EVD", "project": "KTL",
                "title": "run", "statement": "run",
                "status": "published", "outcome": "passed",
            },
            "edges_add": [],
        })
        report = publish(self.root)
        self.assertTrue(report["refused"])
        nodes, _, _ = load(self.root)
        self.assertNotIn("EVD-KTL-001", nodes)

    def test_lint_failed_evidence_is_not_a_pass(self):
        tst = {
            "TST-KTL-001": {
                "id": "TST-KTL-001", "kind": "TST", "project": "KTL",
                "title": "boil", "statement": "boils", "status": "passed",
                "level": "acceptance", "version": 1,
            }
        }
        evd = {
            "EVD-KTL-001": {
                "id": "EVD-KTL-001", "kind": "EVD", "project": "KTL",
                "title": "run", "statement": "failed", "status": "published",
                "outcome": "fail", "version": 1,
            }
        }
        with open(os.path.join(self.root, "registries", "tst.json"), "w", encoding="utf-8") as f:
            json.dump(tst, f)
        with open(os.path.join(self.root, "registries", "evd.json"), "w", encoding="utf-8") as f:
            json.dump(evd, f)
        with open(os.path.join(self.root, "graph", "edges.json"), "w", encoding="utf-8") as f:
            json.dump([{"from": "EVD-KTL-001", "to": "TST-KTL-001", "type": "evidences"}], f)
        result = lint(self.root)
        messages = [fl["message"] for fl in result["flags"] if fl["id"] == "TST-KTL-001"]
        self.assertTrue(any("outcome is pass" in m for m in messages))

    def test_cli_publishes(self):
        write_proposal(self.root, "usr.json", {
            "action": "create",
            "kind": "USR",
            "id": "USR-KTL-001",
            "proposed_by": "req-guardian",
            "base_version": 0,
            "new_full": {
                "id": "USR-KTL-001", "kind": "USR", "project": "KTL",
                "title": "Boil", "statement": "Boil water.",
                "status": "published", "effort": effort(),
            },
            "decision": decision(),
            "edges_add": [],
        })
        proc = subprocess.run(
            [sys.executable, PUBLISH, self.root],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
        nodes, _, _ = load(self.root)
        self.assertIn("USR-KTL-001", nodes)


class Guard(unittest.TestCase):
    def test_direct_write_denied(self):
        code, out = run_guard({
            "hook_event_name": "preToolUse",
            "tool_name": "Write",
            "tool_input": {"file_path": "/proj/.vmodel/registries/req.json", "content": "{}"},
            "workspace_roots": ["/proj"],
        })
        self.assertEqual(code, 0)
        self.assertEqual(out["permission"], "deny")

    def test_proposal_write_allowed(self):
        permission, _ = decide({
            "hook_event_name": "preToolUse",
            "tool_name": "Write",
            "tool_input": {"file_path": "/proj/.vmodel/proposals/req.json", "content": "{}"},
        })
        self.assertEqual(permission, "allow")

    def test_shell_redirect_denied(self):
        permission, _ = decide({
            "hook_event_name": "beforeShellExecution",
            "command": "echo {} > .vmodel/registries/req.json",
        })
        self.assertEqual(permission, "deny")

    def test_publish_script_allowed(self):
        permission, _ = decide({
            "hook_event_name": "beforeShellExecution",
            "command": "python3 scripts/vmodel_publish.py .vmodel",
        })
        self.assertEqual(permission, "allow")

    def test_delete_denied(self):
        permission, _ = decide({
            "hook_event_name": "preToolUse",
            "tool_name": "Delete",
            "tool_input": {"file_path": "/proj/.vmodel/graph/edges.json"},
        })
        self.assertEqual(permission, "deny")


if __name__ == "__main__":
    unittest.main()
