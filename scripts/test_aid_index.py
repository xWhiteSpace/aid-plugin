#!/usr/bin/env python3
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aid_index  # noqa: E402

PLUGIN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def write(path, text):
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def write_json(path, data):
    write(path, json.dumps(data, indent=2) + "\n")


def copy_defaults(root):
    os.makedirs(os.path.join(root, ".aid", "teams", "build"), exist_ok=True)
    shutil.copy(
        os.path.join(PLUGIN, "contracts", "hierarchy.default.json"),
        os.path.join(root, ".aid", "hierarchy.json"),
    )
    shutil.copy(
        os.path.join(PLUGIN, "contracts", "EngineeringStage.default.md"),
        os.path.join(root, ".aid", "EngineeringStage.md"),
    )
    shutil.copy(
        os.path.join(PLUGIN, "contracts", "OrgRules.md"),
        os.path.join(root, ".aid", "OrgRules.md"),
    )


def write_worked_example(root, blocks=True, user_link=False):
    copy_defaults(root)
    vmodel = os.path.join(root, ".vmodel")
    os.makedirs(os.path.join(vmodel, "registries"), exist_ok=True)
    os.makedirs(os.path.join(vmodel, "graph"), exist_ok=True)
    os.makedirs(os.path.join(vmodel, "proposals", "processed"), exist_ok=True)
    nodes = {
        "usr.json": {
            "USR-ACME-007": {
                "id": "USR-ACME-007", "kind": "USR", "project": "ACME",
                "title": "Sign in with email", "status": "published",
            }
        },
        "req.json": {
            "REQ-ACME-012": {
                "id": "REQ-ACME-012", "kind": "REQ", "project": "ACME",
                "title": "Email sign-in", "status": "published",
            }
        },
        "fnc.json": {
            "FNC-ACME-020": {
                "id": "FNC-ACME-020", "kind": "FNC", "project": "ACME",
                "title": "Authenticate", "status": "published",
            }
        },
        "unt.json": {
            "UNT-ACME-031": {
                "id": "UNT-ACME-031", "kind": "UNT", "project": "ACME",
                "title": "login", "status": "published",
            }
        },
        "tst.json": {
            "TST-ACME-044": {
                "id": "TST-ACME-044", "kind": "TST", "project": "ACME",
                "title": "Sign in", "status": "passed", "level": "acceptance",
            }
        },
        "evd.json": {
            "EVD-ACME-009": {
                "id": "EVD-ACME-009", "kind": "EVD", "project": "ACME",
                "title": "Sign in run", "status": "published",
                "outcome": "pass", "ran_at": "2026-12-22T10:00:00Z",
            }
        },
    }
    for name, data in nodes.items():
        write_json(os.path.join(vmodel, "registries", name), data)
    edges = [
        {"from": "REQ-ACME-012", "to": "USR-ACME-007", "type": "derives"},
        {"from": "FNC-ACME-020", "to": "REQ-ACME-012", "type": "implements"},
        {"from": "UNT-ACME-031", "to": "FNC-ACME-020", "type": "refines"},
        {"from": "UNT-ACME-031", "to": "src/login.py", "type": "coded_in"},
        {"from": "TST-ACME-044", "to": "REQ-ACME-012", "type": "verifies"},
        {"from": "EVD-ACME-009", "to": "TST-ACME-044", "type": "evidences"},
    ]
    write_json(os.path.join(vmodel, "graph", "edges.json"), edges)
    write_json(os.path.join(vmodel, "graph", "meta.json"), {"graph_version": 1, "projects": ["ACME"]})
    write(os.path.join(root, "src", "login.py"), "def login():\n    return True  # @trace UNT-ACME-031\n")
    write(os.path.join(root, "tests", "test_login.py"), "def test_login():\n    assert True  # @trace TST-ACME-044\n")
    cards = {
        "42": {
            "number": 42,
            "id": "USR-ACME-007",
            "title": "Sign in with email",
            "column": "Done",
            "stage": "SWE.3",
            "team": "build",
            "records": [
                "USR-ACME-007", "REQ-ACME-012", "FNC-ACME-020",
                "UNT-ACME-031", "TST-ACME-044", "EVD-ACME-009",
            ],
            "pr": 57,
            "blocked_by": [],
        },
        "43": {
            "number": 43,
            "title": "Reset password",
            "column": "Ready",
            "stage": "SWE.3",
            "team": "build",
            "blocked_by": [42] if blocks else [],
        },
    }
    write_json(os.path.join(vmodel, "board.json"), {
        "cards": cards,
        "issues": {"USR-ACME-007": 42},
        "status": {"42": "Done", "43": "Ready"},
        "req_parent": {"REQ-ACME-012": "USR-ACME-007"},
    })
    write_json(os.path.join(root, ".aid", "github.json"), {
        "issues": [
            {"number": 42, "title": "Sign in with email", "labels": ["stage:SWE.3", "team:build"], "column": "Done"},
            {"number": 43, "title": "Reset password", "labels": ["stage:SWE.3"], "column": "Ready",
             "blocked_by": [42] if blocks else []},
        ],
        "pulls": [
            {
                "number": 57,
                "title": "Add email sign-in",
                "body": "Closes #42",
                "state": "merged",
                "files": ["src/login.py"],
            }
        ],
    })
    if user_link:
        aid_index.add_relationship(
            root, "file:docs/login.md", "documents", "record:REQ-ACME-012",
            by="adrian", note="", at="2026-12-22T10:00:00Z",
        )
        write(os.path.join(root, "docs", "login.md"), "Sign-in notes.\n")


def index_links(root):
    conn = sqlite3.connect(aid_index.cache_path(root))
    try:
        rows = conn.execute(
            "SELECT from_id, type, to_id, origin, hidden FROM link ORDER BY from_id, type, to_id"
        ).fetchall()
    finally:
        conn.close()
    return rows


def index_items(root):
    conn = sqlite3.connect(aid_index.cache_path(root))
    try:
        rows = conn.execute("SELECT id, type, status FROM item ORDER BY id").fetchall()
    finally:
        conn.close()
    return rows


class IndexBuild(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.root)

    def test_builtin_types_include_plan_groups(self):
        types = aid_index.load_builtin_types(PLUGIN)
        ids = [row["id"] for row in types]
        for needed in (
            "leads", "member_of", "reports_to", "governs", "default_team",
            "in_stage", "assigned_to", "blocks", "closes", "changes", "delivers",
            "derives", "implements", "allocated_to", "integrates_with", "depends_on",
            "refines", "verifies", "evidences", "uses", "supersedes",
            "coded_in", "tested_in", "documents", "relates_to",
        ):
            self.assertIn(needed, ids)
        write_worked_example(self.root)
        aid_index.build_index(self.root, PLUGIN, self.root)
        conn = sqlite3.connect(aid_index.cache_path(self.root))
        try:
            stored = [row[0] for row in conn.execute("SELECT id FROM link_type")]
            tables = [row[0] for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
            )]
        finally:
            conn.close()
        for needed in ids:
            self.assertIn(needed, stored)
        for table in ("source", "item", "link_type", "link", "event"):
            self.assertIn(table, tables)

    def test_rebuild_same_result(self):
        write_worked_example(self.root, user_link=True)
        aid_index.build_index(self.root, PLUGIN, self.root)
        first_items = index_items(self.root)
        first_links = index_links(self.root)
        aid_index.delete_index(self.root)
        self.assertFalse(os.path.isfile(aid_index.cache_path(self.root)))
        aid_index.build_index(self.root, PLUGIN, self.root)
        self.assertEqual(index_items(self.root), first_items)
        self.assertEqual(index_links(self.root), first_links)

    def test_user_links_survive_rebuild(self):
        write_worked_example(self.root, user_link=True)
        aid_index.build_index(self.root, PLUGIN, self.root)
        links = index_links(self.root)
        self.assertIn(
            ("file:docs/login.md", "documents", "record:REQ-ACME-012", "user", 0),
            links,
        )
        aid_index.delete_index(self.root)
        aid_index.build_index(self.root, PLUGIN, self.root)
        links = index_links(self.root)
        self.assertIn(
            ("file:docs/login.md", "documents", "record:REQ-ACME-012", "user", 0),
            links,
        )
        rows, _raw = aid_index.read_relationship_rows(self.root)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["type"], "documents")

    def test_merge_friendly_lines(self):
        write_worked_example(self.root)
        aid_index.add_relationship(
            self.root, "file:docs/a.md", "documents", "record:REQ-ACME-012",
            by="ann", at="2026-12-22T10:00:00Z", note="",
        )
        _rows, raw_before = aid_index.read_relationship_rows(self.root)
        aid_index.add_relationship(
            self.root, "issue:42", "relates_to", "issue:43",
            by="bob", at="2026-12-22T11:00:00Z", note="",
        )
        rows, raw_after = aid_index.read_relationship_rows(self.root)
        keys = [(r["from"], r["type"], r["to"]) for r in rows]
        self.assertEqual(keys, sorted(keys))
        self.assertIn(raw_before[0], raw_after)
        left = list(raw_before)
        right = list(raw_before)
        left.append(aid_index.format_rel_line({
            "op": "add", "from": "file:docs/a.md", "type": "documents",
            "to": "record:UNT-ACME-031", "by": "ann", "at": "2026-12-22T12:00:00Z", "note": "",
        }))
        right.append(aid_index.format_rel_line({
            "op": "add", "from": "issue:43", "type": "relates_to",
            "to": "record:REQ-ACME-012", "by": "bob", "at": "2026-12-22T12:01:00Z", "note": "",
        }))
        merged = []
        seen = set()
        for line in left + right:
            if line in seen:
                continue
            seen.add(line)
            merged.append(line)
        parsed = [json.loads(line) for line in merged]
        parsed.sort(key=aid_index.rel_sort_key)
        merged_keys = [(r["from"], r["type"], r["to"]) for r in parsed]
        self.assertEqual(merged_keys, sorted(merged_keys))
        self.assertEqual(len(parsed), 3)
        self.assertIn(raw_before[0], merged)

    def test_no_automatic_blocks_link(self):
        write_worked_example(self.root, blocks=False)
        aid_index.build_index(self.root, PLUGIN, self.root)
        blocks = [row for row in index_links(self.root) if row[1] == "blocks"]
        self.assertEqual(blocks, [])
        path = aid_index.relationships_path(self.root)
        if os.path.isfile(path):
            with open(path, encoding="utf-8") as f:
                text = f.read()
            self.assertNotIn("blocks", text)
        with open(os.path.join(self.root, ".vmodel", "board.json"), encoding="utf-8") as f:
            board = json.load(f)
        self.assertEqual(board["cards"]["43"].get("blocked_by"), [])
        self.assertFalse(board.get("blocks"))

    def test_worked_example_path(self):
        write_worked_example(self.root, blocks=True)
        aid_index.build_index(self.root, PLUGIN, self.root)
        lit = set(aid_index.flow_ids(self.root, "record:USR-ACME-007"))
        for needed in (
            "record:USR-ACME-007",
            "record:REQ-ACME-012",
            "record:FNC-ACME-020",
            "record:UNT-ACME-031",
            "file:src/login.py",
            "record:TST-ACME-044",
            "file:tests/test_login.py",
            "record:EVD-ACME-009",
        ):
            self.assertIn(needed, lit)
        conn = sqlite3.connect(aid_index.cache_path(self.root))
        try:
            proof = conn.execute(
                "SELECT proof FROM requirement_status WHERE id = 'record:REQ-ACME-012'"
            ).fetchone()
            blocks = conn.execute(
                "SELECT from_id, to_id, origin FROM link WHERE type = 'blocks'"
            ).fetchall()
            closes = conn.execute(
                "SELECT from_id, to_id FROM link WHERE type = 'closes'"
            ).fetchall()
            tested = conn.execute(
                "SELECT from_id, to_id FROM link WHERE type = 'tested_in'"
            ).fetchall()
        finally:
            conn.close()
        self.assertEqual(proof[0], "proven")
        self.assertEqual(blocks, [("issue:42", "issue:43", "github")])
        self.assertIn(("pr:57", "issue:42"), closes)
        self.assertIn(("record:TST-ACME-044", "file:tests/test_login.py"), tested)

    def test_thread_lanes_and_flow(self):
        write_worked_example(self.root, blocks=True)
        graph = aid_index.thread_graph(self.root, PLUGIN)
        lane_ids = [row["id"] for row in graph["lanes"]]
        self.assertEqual(lane_ids[-2:], ["shared", "none"])
        self.assertIn("SYS.1", lane_ids)
        self.assertIn("SWE.3", lane_ids)
        by_id = {row["id"]: row for row in graph["items"]}
        self.assertEqual(by_id["issue:42"]["lane"], "SWE.3")
        self.assertEqual(by_id["record:USR-ACME-007"]["lane"], "SYS.1")
        self.assertEqual(by_id["record:REQ-ACME-012"]["lane"], "SWE.1")
        self.assertEqual(by_id["record:UNT-ACME-031"]["lane"], "SWE.3")
        self.assertEqual(by_id["record:TST-ACME-044"]["lane"], "VAL.1")
        self.assertEqual(by_id["record:EVD-ACME-009"]["lane"], "VAL.1")
        self.assertEqual(by_id["file:src/login.py"]["lane"], "SWE.3")
        self.assertTrue(graph["readOnly"])
        flow = aid_index.thread_flow(self.root, "record:USR-ACME-007")
        for needed in (
            "record:REQ-ACME-012",
            "record:FNC-ACME-020",
            "record:UNT-ACME-031",
            "record:TST-ACME-044",
            "record:EVD-ACME-009",
        ):
            self.assertIn(needed, flow["lit"])
        back = aid_index.thread_flow(self.root, "record:EVD-ACME-009")
        self.assertIn("record:USR-ACME-007", back["lit"])

    def test_hide_survives_rebuild(self):
        write_worked_example(self.root)
        aid_index.hide_relationship(
            self.root, "pr:57", "changes", "file:src/login.py",
            by="adrian", at="2026-12-22T10:01:00Z", note="noise",
        )
        aid_index.build_index(self.root, PLUGIN, self.root)
        links = {(r[0], r[1], r[2]): r for r in index_links(self.root)}
        hidden = links[("pr:57", "changes", "file:src/login.py")]
        self.assertEqual(hidden[4], 1)
        aid_index.delete_index(self.root)
        aid_index.build_index(self.root, PLUGIN, self.root)
        links = {(r[0], r[1], r[2]): r for r in index_links(self.root)}
        self.assertEqual(links[("pr:57", "changes", "file:src/login.py")][4], 1)


if __name__ == "__main__":
    unittest.main()
