from __future__ import annotations

import os
import tempfile
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from aid_ui.github import GitHubClient, demo_issues
from aid_ui.runtime import stub_reply
from aid_ui.server import create_base_app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        os.environ.pop("AID_CURSOR_SDK_URL", None)
        os.environ.pop("AID_MODEL", None)
        self.client = TestClient(create_base_app())

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_health_and_status(self):
        home = self.client.get("/")
        self.assertEqual(home.status_code, 200)
        aid_ui = self.client.get("/aid-ui")
        self.assertEqual(aid_ui.status_code, 200)
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        status = self.client.get("/api/status")
        body = status.json()
        self.assertEqual(body["jointjsPlus"], False)
        self.assertEqual(body["controlPlanePro"], False)
        self.assertEqual(body["chat"], "stub")
        self.assertIn("USR", body["kinds"])

    def test_engineers_and_a2a_card(self):
        rows = self.client.get("/api/engineers").json()["engineers"]
        self.assertTrue(any(r["id"] == "ssot-gate" for r in rows))
        card = self.client.get("/a2a/agents/adept/.well-known/agent-card.json")
        self.assertEqual(card.status_code, 200)
        self.assertIn("/a2a/agents/adept", card.json()["url"])
        team = self.client.get("/.well-known/agent-card.json")
        self.assertEqual(team.json()["name"], "A.I.D")

    def test_github_stub_and_org(self):
        issues = self.client.get("/api/github/issues").json()
        self.assertFalse(issues["live"])
        self.assertGreaterEqual(len(issues["issues"]), 1)
        org = self.client.get("/api/org").json()
        self.assertTrue(any(n["type"] == "role" for n in org["nodes"]))
        payload = {
            "nodes": [
                {"id": "org-aid", "type": "department", "label": "A.I.D"},
                {
                    "id": "del-1",
                    "type": "deliverable",
                    "label": "USR UI",
                    "kind": "USR",
                    "issueNumber": 1,
                    "parentId": "org-aid",
                },
            ]
        }
        saved = self.client.put("/api/org", json=payload)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["nodes"][1]["kind"], "USR")

    def test_hire_and_chat_and_a2a_rpc(self):
        hired = self.client.post("/api/engineers", json={
            "id": "slice-bot",
            "name": "Slice Bot",
            "instructions": "Stay lean.",
            "kinds": ["FNC"],
        })
        self.assertEqual(hired.status_code, 200)
        chat = self.client.post("/api/chat", json={
            "message": "What next?",
            "mode": "plan",
            "agentId": "slice-bot",
            "issueRefs": [{"number": 1, "title": "USR UI", "kind": "USR"}],
        })
        self.assertEqual(chat.status_code, 200)
        self.assertEqual(chat.json()["adapter"], "stub")
        self.assertIn("#1", chat.json()["content"])
        rpc = self.client.post("/a2a/agents/slice-bot", json={
            "jsonrpc": "2.0",
            "id": "9",
            "method": "SendMessage",
            "params": {"message": {"parts": [{"kind": "text", "text": "hi"}]}},
        })
        self.assertEqual(rpc.json()["result"]["status"]["state"], "completed")
        blocked = self.client.delete("/api/engineers/adept")
        self.assertEqual(blocked.status_code, 403)
        gone = self.client.delete("/api/engineers/slice-bot")
        self.assertEqual(gone.status_code, 200)

    def test_stub_helpers(self):
        self.assertFalse(GitHubClient(token="").live)
        self.assertEqual(demo_issues()[0]["kind"], "USR")
        text = stub_reply("hello", "chat", [{"number": 2}], {"name": "Adept", "id": "adept"})
        self.assertIn("Adept", text)
        self.assertIn("#2", text)

    def test_github_repos_forbidden_returns_current_repo(self):
        os.environ.pop("AID_GITHUB_STUB", None)
        os.environ["AID_GITHUB_REPO"] = "xWhiteSpace/aid-plugin"

        class ForbiddenResponse:
            def raise_for_status(self) -> None:
                request = httpx.Request("GET", "https://api.github.com/user/repos")
                response = httpx.Response(403, request=request)
                raise httpx.HTTPStatusError("403 Forbidden", request=request, response=response)

            def json(self) -> dict[str, str]:
                return {"message": "Resource not accessible by integration"}

        class ForbiddenClient:
            def __enter__(self) -> "ForbiddenClient":
                return self

            def __exit__(self, *args: object) -> bool:
                return False

            def get(self, *args: object, **kwargs: object) -> ForbiddenResponse:
                return ForbiddenResponse()

        try:
            with patch("aid_ui.github.github_token", return_value="ghs_test"), patch(
                "aid_ui.github._client", return_value=ForbiddenClient()
            ):
                client = TestClient(create_base_app())
                res = client.get("/api/github/repos")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertTrue(body["live"])
            self.assertEqual(len(body["repos"]), 1)
            self.assertEqual(body["repos"][0]["fullName"], "xWhiteSpace/aid-plugin")
            self.assertEqual(body["repos"][0]["owner"], "xWhiteSpace")
            self.assertEqual(body["repos"][0]["name"], "aid-plugin")
            self.assertFalse(body["repos"][0]["stub"])
        finally:
            os.environ["AID_GITHUB_STUB"] = "1"
            os.environ.pop("AID_GITHUB_REPO", None)


if __name__ == "__main__":
    unittest.main()
