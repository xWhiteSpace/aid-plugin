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
