#!/usr/bin/env python3
import json
import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aid_index  # noqa: E402
import aid_links  # noqa: E402
from test_aid_index import PLUGIN, write, write_json, write_worked_example  # noqa: E402


def read_text(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


class LinkEditTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        write_worked_example(self.root, blocks=True)
        write(os.path.join(self.root, "docs", "login.md"), "Sign-in notes.\n")
        aid_index.build_index(self.root, PLUGIN, self.root)

    def tearDown(self):
        shutil.rmtree(self.root)

    def test_create_user_link_writes_relationships(self):
        preview = aid_links.preview_save(self.root, [{
            "op": "create", "from": "file:docs/login.md", "type": "documents", "to": "record:REQ-ACME-012",
        }], PLUGIN)
        self.assertEqual(preview["writes"][0]["where"], ".aid/relationships.jsonl")
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "file:docs/login.md", "type": "documents", "to": "record:REQ-ACME-012",
        }], by="adrian", plugin_dir=PLUGIN)
        rows, _raw = aid_index.read_relationship_rows(self.root)
        self.assertEqual(rows[0]["type"], "documents")
        self.assertEqual(rows[0]["by"], "adrian")
        graph = aid_index.thread_graph(self.root, PLUGIN)
        keys = {(row["from_id"], row["type"], row["to_id"]) for row in graph["links"]}
        self.assertIn(("file:docs/login.md", "documents", "record:REQ-ACME-012"), keys)

    def test_retype_reverse_reconnect_hide_delete(self):
        shutil.rmtree(self.root)
        self.root = tempfile.mkdtemp()
        write_worked_example(self.root, blocks=False)
        write(os.path.join(self.root, "docs", "login.md"), "Sign-in notes.\n")
        aid_index.build_index(self.root, PLUGIN, self.root)
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "issue:42", "type": "relates_to", "to": "issue:43",
        }], by="adrian", plugin_dir=PLUGIN)
        aid_links.save_drafts(self.root, [{
            "op": "retype", "from": "issue:42", "type": "relates_to", "to": "issue:43", "new_type": "blocks",
        }], by="adrian", plugin_dir=PLUGIN)
        board = json.loads(read_text(os.path.join(self.root, ".vmodel", "board.json")))
        self.assertIn(42, board["cards"]["43"]["blocked_by"])
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "issue:43", "type": "relates_to", "to": "record:REQ-ACME-012",
        }], by="adrian", plugin_dir=PLUGIN)
        aid_links.save_drafts(self.root, [{
            "op": "reverse", "from": "issue:43", "type": "relates_to", "to": "record:REQ-ACME-012",
        }], by="adrian", plugin_dir=PLUGIN)
        rows, _raw = aid_index.read_relationship_rows(self.root)
        triples = {(r["from"], r["type"], r["to"]) for r in rows if r.get("op") == "add"}
        self.assertIn(("record:REQ-ACME-012", "relates_to", "issue:43"), triples)
        aid_links.save_drafts(self.root, [{
            "op": "reconnect", "from": "record:REQ-ACME-012", "type": "relates_to", "to": "issue:43",
            "new_from": "record:REQ-ACME-012", "new_to": "issue:42",
        }], by="adrian", plugin_dir=PLUGIN)
        rows, _raw = aid_index.read_relationship_rows(self.root)
        triples = {(r["from"], r["type"], r["to"]) for r in rows if r.get("op") == "add"}
        self.assertIn(("record:REQ-ACME-012", "relates_to", "issue:42"), triples)
        aid_links.save_drafts(self.root, [{
            "op": "hide", "from": "pr:57", "type": "changes", "to": "file:src/login.py",
        }], by="adrian", plugin_dir=PLUGIN)
        graph = aid_index.thread_graph(self.root, PLUGIN)
        self.assertGreaterEqual(graph["hiddenCount"], 1)
        shown = {(row["from_id"], row["type"], row["to_id"]) for row in graph["links"]}
        self.assertNotIn(("pr:57", "changes", "file:src/login.py"), shown)
        aid_links.save_drafts(self.root, [{
            "op": "delete", "from": "record:REQ-ACME-012", "type": "relates_to", "to": "issue:42",
        }], by="adrian", plugin_dir=PLUGIN)
        rows, _raw = aid_index.read_relationship_rows(self.root)
        triples = {(r["from"], r["type"], r["to"]) for r in rows if r.get("op") == "add"}
        self.assertNotIn(("record:REQ-ACME-012", "relates_to", "issue:42"), triples)

    def test_circle_refused(self):
        with self.assertRaises(aid_links.LinkError) as caught:
            aid_links.save_drafts(self.root, [{
                "op": "create", "from": "issue:43", "type": "blocks", "to": "issue:42",
            }], by="adrian", plugin_dir=PLUGIN)
        self.assertIn("circle", str(caught.exception))
        self.assertIn("#43", str(caught.exception))
        self.assertIn("#42", str(caught.exception))

    def test_wrong_type_refused(self):
        result = aid_links.check_draft(self.root, {
            "op": "create", "from": "issue:42", "type": "derives", "to": "issue:43",
        }, plugin_dir=PLUGIN)
        self.assertFalse(result["ok"])
        self.assertIn("type not allowed", result["reason"])

    def test_missing_duplicate_limit_project(self):
        missing = aid_links.check_draft(self.root, {
            "op": "create", "from": "issue:42", "type": "relates_to", "to": "issue:99",
        }, plugin_dir=PLUGIN)
        self.assertFalse(missing["ok"])
        self.assertIn("missing item", missing["reason"])
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "issue:42", "type": "relates_to", "to": "issue:43",
        }], by="adrian", plugin_dir=PLUGIN)
        dup = aid_links.check_draft(self.root, {
            "op": "create", "from": "issue:42", "type": "relates_to", "to": "issue:43",
        }, plugin_dir=PLUGIN)
        self.assertFalse(dup["ok"])
        self.assertIn("duplicate", dup["reason"])
        write_json(os.path.join(self.root, ".vmodel", "registries", "req.json"), {
            "REQ-ACME-012": {
                "id": "REQ-ACME-012", "kind": "REQ", "project": "ACME",
                "title": "Email sign-in", "status": "published",
            },
            "REQ-OTHR-001": {
                "id": "REQ-OTHR-001", "kind": "REQ", "project": "OTHR",
                "title": "Other", "status": "published",
            },
        })
        write_json(os.path.join(self.root, ".vmodel", "registries", "usr.json"), {
            "USR-ACME-007": {
                "id": "USR-ACME-007", "kind": "USR", "project": "ACME",
                "title": "Sign in with email", "status": "published",
            },
            "USR-OTHR-001": {
                "id": "USR-OTHR-001", "kind": "USR", "project": "OTHR",
                "title": "Other need", "status": "published",
            },
        })
        aid_index.build_index(self.root, PLUGIN, self.root)
        cross = aid_links.check_draft(self.root, {
            "op": "create", "from": "record:REQ-ACME-012", "type": "derives", "to": "record:USR-OTHR-001",
        }, plugin_dir=PLUGIN)
        self.assertFalse(cross["ok"])
        self.assertIn("across projects", cross["reason"])
        write_json(os.path.join(self.root, ".vmodel", "registries", "cmp.json"), {
            "CMP-ACME-001": {
                "id": "CMP-ACME-001", "kind": "CMP", "project": "ACME",
                "title": "Auth", "status": "published",
            },
            "CMP-ACME-002": {
                "id": "CMP-ACME-002", "kind": "CMP", "project": "ACME",
                "title": "Session", "status": "published",
            },
        })
        edges = json.loads(read_text(os.path.join(self.root, ".vmodel", "graph", "edges.json")))
        edges.append({"from": "FNC-ACME-020", "to": "CMP-ACME-001", "type": "allocated_to"})
        write_json(os.path.join(self.root, ".vmodel", "graph", "edges.json"), edges)
        aid_index.build_index(self.root, PLUGIN, self.root)
        limit = aid_links.check_draft(self.root, {
            "op": "create", "from": "record:FNC-ACME-020", "type": "allocated_to", "to": "record:CMP-ACME-002",
        }, plugin_dir=PLUGIN)
        self.assertFalse(limit["ok"])
        self.assertIn("limit", limit["reason"])
        cross = aid_links.check_draft(self.root, {
            "op": "create", "from": "record:REQ-ACME-012", "type": "derives", "to": "record:USR-OTHR-001",
        }, plugin_dir=PLUGIN)
        self.assertFalse(cross["ok"])
        self.assertIn("across projects", cross["reason"])

    def test_custom_type_cannot_block(self):
        with self.assertRaises(aid_links.LinkError) as caught:
            aid_links.save_custom_types(self.root, {
                "types": [{
                    "id": "x:waits",
                    "label": "blocks",
                    "reverse": "waits for",
                    "from": ["issue"],
                    "to": ["issue"],
                    "store": "github",
                    "blocks": True,
                }],
            }, PLUGIN)
        self.assertIn("cannot make work wait", str(caught.exception))
        saved = aid_links.save_custom_types(self.root, {
            "types": [{
                "id": "x:inspired-by",
                "label": "was inspired by",
                "reverse": "inspired",
                "from": ["issue", "record"],
                "to": ["file", "record"],
                "out": "0..*",
                "in": "0..*",
                "flow": "reverse",
                "look": {"colour": "yellow", "line": "dotted"},
            }],
        }, PLUGIN)
        self.assertEqual(saved["where"], ".aid/link-types.json")
        data = json.loads(read_text(aid_index.link_types_path(self.root)))
        self.assertEqual(data["types"][0]["store"], "links")
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "issue:42", "type": "x:inspired-by", "to": "file:src/login.py",
        }], by="adrian", plugin_dir=PLUGIN)
        rows, _raw = aid_index.read_relationship_rows(self.root)
        self.assertTrue(any(r["type"] == "x:inspired-by" for r in rows))
        board = json.loads(read_text(os.path.join(self.root, ".vmodel", "board.json")))
        self.assertEqual(board["cards"]["42"].get("blocked_by") or [], [])

    def test_hide_rules(self):
        for frm, typ, to in (
            ("issue:42", "in_stage", "stage:SWE.3"),
            ("issue:42", "blocks", "issue:43"),
            ("record:EVD-ACME-009", "evidences", "record:TST-ACME-044"),
        ):
            result = aid_links.check_draft(self.root, {
                "op": "hide", "from": frm, "type": typ, "to": to,
            }, plugin_dir=PLUGIN)
            self.assertFalse(result["ok"], typ)
            self.assertIn("cannot hide", result["reason"])
        ok = aid_links.check_draft(self.root, {
            "op": "hide", "from": "pr:57", "type": "changes", "to": "file:src/login.py",
        }, plugin_dir=PLUGIN)
        self.assertTrue(ok["ok"])
        worked = aid_links.check_draft(self.root, {
            "op": "delete", "from": "issue:42", "type": "delivers", "to": "record:REQ-ACME-012",
        }, plugin_dir=PLUGIN)
        self.assertFalse(worked["ok"])
        self.assertIn("Hide", worked["reason"])

    def test_save_destinations(self):
        blocks = aid_links.preview_save(self.root, [{
            "op": "create", "from": "issue:42", "type": "relates_to", "to": "file:src/login.py",
        }], PLUGIN)
        self.assertEqual(blocks["writes"][0]["where"], ".aid/relationships.jsonl")
        eng = aid_links.preview_save(self.root, [{
            "op": "create", "from": "record:TST-ACME-044", "type": "verifies", "to": "record:UNT-ACME-031",
        }], PLUGIN)
        self.assertEqual(eng["writes"][0]["store"], "proposal")
        self.assertEqual(eng["writes"][0]["where"], ".vmodel/proposals/")
        aid_links.save_drafts(self.root, [{
            "op": "create", "from": "record:TST-ACME-044", "type": "verifies", "to": "record:UNT-ACME-031",
        }], by="adrian", plugin_dir=PLUGIN)
        props = os.listdir(os.path.join(self.root, ".vmodel", "proposals"))
        link_files = [name for name in props if name.startswith("link-") and name.endswith(".json")]
        self.assertTrue(link_files)
        body = json.loads(read_text(os.path.join(self.root, ".vmodel", "proposals", link_files[0])))
        self.assertEqual(body["proposed_by"], "adrian")
        self.assertTrue(body["link_edit"])
        self.assertEqual(body["edges_add"][0]["type"], "verifies")
        registries = json.loads(read_text(os.path.join(self.root, ".vmodel", "graph", "edges.json")))
        self.assertFalse(any(
            row.get("from") == "TST-ACME-044" and row.get("to") == "UNT-ACME-031" and row.get("type") == "verifies"
            for row in registries
        ))
        user = aid_links.preview_save(self.root, [{
            "op": "delete", "from": "issue:42", "type": "blocks", "to": "issue:43",
        }], PLUGIN)
        self.assertIn("GitHub", user["writes"][0]["where"])
        aid_links.save_drafts(self.root, [{
            "op": "delete", "from": "issue:42", "type": "blocks", "to": "issue:43",
        }], by="adrian", plugin_dir=PLUGIN)
        board = json.loads(read_text(os.path.join(self.root, ".vmodel", "board.json")))
        self.assertEqual(board["cards"]["43"].get("blocked_by") or [], [])

    def test_reverse_only_when_allowed(self):
        graph = aid_links.load_graph(self.root, PLUGIN)
        derives = {
            "from_id": "record:REQ-ACME-012",
            "type": "derives",
            "to_id": "record:USR-ACME-007",
        }
        self.assertFalse(aid_links.can_reverse(graph["types"]["derives"], derives, graph["items"]))
        relates = {
            "from_id": "issue:42",
            "type": "relates_to",
            "to_id": "issue:43",
        }
        self.assertTrue(aid_links.can_reverse(graph["types"]["relates_to"], relates, graph["items"]))
        refused = aid_links.check_draft(self.root, {
            "op": "reverse",
            "from": "record:REQ-ACME-012",
            "type": "derives",
            "to": "record:USR-ACME-007",
        }, plugin_dir=PLUGIN)
        self.assertFalse(refused["ok"])
        self.assertIn("reverse", refused["reason"])


if __name__ == "__main__":
    unittest.main()
