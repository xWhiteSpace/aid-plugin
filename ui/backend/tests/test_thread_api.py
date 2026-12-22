from __future__ import annotations

import os
import sys
import tempfile
import unittest

from fastapi.testclient import TestClient

from aid_ui.server import create_base_app

SCRIPTS = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "scripts"))
if SCRIPTS not in sys.path:
    sys.path.insert(0, SCRIPTS)
from test_aid_index import write_worked_example  # noqa: E402


class ThreadApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        write_worked_example(self.tmp.name, blocks=True)
        os.environ["AID_WORKSPACE"] = self.tmp.name
        os.environ["AID_HOME"] = os.path.join(self.tmp.name, ".aid")
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        self.app = create_base_app()
        self.client = TestClient(self.app, base_url="http://127.0.0.1")
        self.client.headers.update({"X-AID-Token": self.app.state.session_token})

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_WORKSPACE", None)
        os.environ.pop("AID_HOME", None)

    def test_thread_requires_token(self):
        bare = TestClient(self.app, base_url="http://127.0.0.1")
        missing = bare.get("/api/thread")
        self.assertEqual(missing.status_code, 401)

    def test_thread_lanes_and_worked_example(self):
        res = self.client.get("/api/thread")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["readOnly"])
        lane_ids = [row["id"] for row in body["lanes"]]
        self.assertEqual(lane_ids[-2:], ["shared", "none"])
        self.assertIn("SYS.1", lane_ids)
        ids = {row["id"] for row in body["items"]}
        self.assertIn("record:USR-ACME-007", ids)
        self.assertIn("record:EVD-ACME-009", ids)
        self.assertIn("issue:42", ids)
        flow = self.client.get("/api/thread/flow", params={"start": "record:USR-ACME-007"})
        self.assertEqual(flow.status_code, 200)
        lit = flow.json()["lit"]
        self.assertIn("record:REQ-ACME-012", lit)
        self.assertIn("record:EVD-ACME-009", lit)
        back = self.client.get("/api/thread/flow", params={"start": "record:EVD-ACME-009"})
        self.assertIn("record:USR-ACME-007", back.json()["lit"])

    def test_thread_is_read_only(self):
        posted = self.client.post("/api/thread", json={"from": "issue:42", "type": "relates_to", "to": "issue:43"})
        self.assertIn(posted.status_code, (404, 405, 401))
        deleted = self.client.delete("/api/thread")
        self.assertIn(deleted.status_code, (404, 405, 401))
        body = self.client.get("/api/thread").json()
        self.assertTrue(body["readOnly"])
        self.assertTrue(body["canEdit"])

    def test_save_requires_token(self):
        bare = TestClient(self.app, base_url="http://127.0.0.1")
        missing = bare.post("/api/thread/save", json={"drafts": []})
        self.assertEqual(missing.status_code, 401)

    def test_save_user_link_and_refuse_circle(self):
        write_json = __import__("json")
        docs = os.path.join(self.tmp.name, "docs")
        os.makedirs(docs, exist_ok=True)
        with open(os.path.join(docs, "login.md"), "w", encoding="utf-8") as f:
            f.write("notes\n")
        circle = self.client.post("/api/thread/preview", json={"drafts": [{
            "op": "create", "from": "issue:43", "type": "blocks", "to": "issue:42",
        }]})
        self.assertEqual(circle.status_code, 400)
        self.assertIn("circle", circle.json()["detail"])
        saved = self.client.post("/api/thread/save", json={
            "by": "adrian",
            "drafts": [{
                "op": "create", "from": "file:docs/login.md", "type": "documents", "to": "record:REQ-ACME-012",
            }],
        })
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["writes"][0]["where"], ".aid/relationships.jsonl")
        path = os.path.join(self.tmp.name, ".aid", "relationships.jsonl")
        self.assertTrue(os.path.isfile(path))
        with open(path, encoding="utf-8") as f:
            line = write_json.loads(f.readline())
        self.assertEqual(line["type"], "documents")
        graph = self.client.get("/api/thread").json()
        keys = {(row["from_id"], row["type"], row["to_id"]) for row in graph["links"]}
        self.assertIn(("file:docs/login.md", "documents", "record:REQ-ACME-012"), keys)

    def test_custom_type_cannot_block_and_hide_rules(self):
        refused = self.client.put("/api/thread/link-types", json={
            "types": [{
                "id": "x:wait",
                "label": "blocks",
                "reverse": "waits for",
                "from": ["issue"],
                "to": ["issue"],
                "store": "github",
            }],
        })
        self.assertEqual(refused.status_code, 400)
        self.assertIn("cannot make work wait", refused.json()["detail"])
        hide = self.client.post("/api/thread/preview", json={"drafts": [{
            "op": "hide", "from": "issue:42", "type": "blocks", "to": "issue:43",
        }]})
        self.assertEqual(hide.status_code, 400)
        self.assertIn("cannot hide", hide.json()["detail"])
