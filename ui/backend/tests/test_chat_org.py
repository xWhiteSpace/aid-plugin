from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from aid_ui.org import load_org_cache, save_org_cache, validate_org
from aid_ui.org_chat import apply_chat_org, current_org, is_org_chat
from aid_ui.server import create_base_app


class ChatOrgTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        os.environ.pop("CURSOR_API_KEY", None)
        os.environ.pop("AID_CURSOR_SDK_URL", None)
        self.client = TestClient(create_base_app())
        self.org_path = Path(self.tmp.name) / "org.json"

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def _saved_with_positions(self) -> dict:
        org = current_org()
        for node in org["nodes"]:
            if node["id"] == "role-req-guardian":
                node["x"] = 180.0
                node["y"] = 96.0
            if node["id"] == "org-aid":
                node["x"] = 40.0
                node["y"] = 24.0
        return save_org_cache(org)

    def test_ordinary_question_does_not_rewrite_team(self):
        before = self._saved_with_positions()
        chat = self.client.post("/api/chat", json={
            "message": "What next?",
            "mode": "chat",
            "agentId": "aid",
        })
        self.assertEqual(chat.status_code, 200)
        self.assertNotIn("org", chat.json())
        after = load_org_cache()
        self.assertEqual(after["nodes"], before["nodes"])
        self.assertFalse(is_org_chat("What next?", before))

    def test_reports_to_command_keeps_positions(self):
        self._saved_with_positions()
        chat = self.client.post("/api/chat", json={
            "message": "Req Guardian reports to Adept",
            "mode": "chat",
            "agentId": "aid",
        })
        self.assertEqual(chat.status_code, 200)
        body = chat.json()
        self.assertIn("org", body)
        guardian = next(node for node in body["org"]["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(guardian["parentId"], "role-adept")
        self.assertEqual(guardian["x"], 180.0)
        self.assertEqual(guardian["y"], 96.0)
        saved = json.loads(self.org_path.read_text(encoding="utf-8"))
        saved_guardian = next(node for node in saved["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(saved_guardian["parentId"], "role-adept")
        self.assertEqual(saved_guardian["x"], 180.0)
        reports = [
            edge for edge in saved["edges"]
            if edge["relationship"] == "reports-to" and edge["source"] == "role-req-guardian"
        ]
        self.assertEqual(reports[0]["target"], "role-adept")

    def test_model_org_json_is_validated_and_saved(self):
        current = self._saved_with_positions()
        patched_nodes = []
        for node in current["nodes"]:
            item = dict(node)
            item.pop("x", None)
            item.pop("y", None)
            if item["id"] == "role-req-guardian":
                item["parentId"] = "role-adept"
            patched_nodes.append(item)
        reply = json.dumps({"nodes": patched_nodes, "edges": current["edges"]})
        with patch("aid_ui.server.complete_chat", return_value={
            "content": reply,
            "adapter": "stub",
            "engineerId": "aid",
        }):
            chat = self.client.post("/api/chat", json={
                "message": "Update the hierarchy so Req Guardian reports to Adept",
                "mode": "chat",
                "agentId": "aid",
            })
        self.assertEqual(chat.status_code, 200)
        guardian = next(node for node in chat.json()["org"]["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(guardian["parentId"], "role-adept")
        self.assertEqual(guardian["x"], 180.0)
        self.assertEqual(guardian["y"], 96.0)
        reports = [
            edge for edge in chat.json()["org"]["edges"]
            if edge["relationship"] == "reports-to" and edge["source"] == "role-req-guardian"
        ]
        self.assertEqual(reports[0]["target"], "role-adept")

    def test_invalid_loop_is_rejected(self):
        self._saved_with_positions()
        loop = {
            "nodes": [
                {"id": "org-aid", "type": "role", "label": "A.I.D", "parentId": "role-req-guardian"},
                {"id": "role-req-guardian", "type": "role", "label": "Req Guardian", "parentId": "org-aid"},
            ]
        }
        with self.assertRaises(ValueError):
            validate_org(loop)
        with patch("aid_ui.server.complete_chat", return_value={
            "content": json.dumps(loop),
            "adapter": "stub",
            "engineerId": "aid",
        }):
            chat = self.client.post("/api/chat", json={
                "message": "Rewrite the hierarchy",
                "mode": "chat",
                "agentId": "aid",
            })
        self.assertEqual(chat.status_code, 400)
        saved = load_org_cache()
        guardian = next(node for node in saved["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(guardian["parentId"], "org-aid")

    def test_add_department_and_rank_commands(self):
        self._saved_with_positions()
        dept = apply_chat_org("add department Quality")
        self.assertTrue(any(node["id"] == "dept-quality" for node in dept["nodes"]))
        ranked = apply_chat_org("change rank of Req Guardian to 2")
        guardian = next(node for node in ranked["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(guardian["rank"], 2)
        self.assertEqual(guardian["x"], 180.0)

    def test_org_question_does_not_save_when_no_patch(self):
        before = self._saved_with_positions()
        chat = self.client.post("/api/chat", json={
            "message": "What does the hierarchy look like?",
            "mode": "chat",
            "agentId": "aid",
        })
        self.assertEqual(chat.status_code, 200)
        self.assertNotIn("org", chat.json())
        after = load_org_cache()
        self.assertEqual(
            next(node["parentId"] for node in after["nodes"] if node["id"] == "role-req-guardian"),
            next(node["parentId"] for node in before["nodes"] if node["id"] == "role-req-guardian"),
        )


if __name__ == "__main__":
    unittest.main()
