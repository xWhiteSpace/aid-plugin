from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from aid_ui.github import GitHubClient, demo_issues
from aid_ui.org import load_org_cache, resolve_org, save_org_cache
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

    def test_leader_profiles_and_rank_order(self):
        rows = self.client.get("/api/profiles").json()["profiles"]
        self.assertEqual(len(rows), 12)
        self.assertEqual(rows[0]["id"], "aid")
        self.assertEqual(rows[0]["rank"], 1)
        self.assertEqual(rows[1]["id"], "req-guardian")
        self.assertEqual(rows[1]["rank"], 2)
        self.assertTrue(all(row["rank"] == 3 and row["reportsTo"] == "aid" for row in rows[2:]))
        aid = self.client.get("/api/profiles/aid")
        self.assertEqual(aid.status_code, 200)
        self.assertEqual(aid.json()["name"], "A.I.D")
        missing = self.client.get("/api/profiles/nobody")
        self.assertEqual(missing.status_code, 404)
        patched = self.client.patch("/api/profiles/researcher", json={
            "coreObjective": "Cite the kettle sources.",
        })
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["coreObjective"], "Cite the kettle sources.")
        self.assertEqual(patched.json()["rank"], 3)

    def test_github_stub_and_org(self):
        issues = self.client.get("/api/github/issues").json()
        self.assertFalse(issues["live"])
        self.assertGreaterEqual(len(issues["issues"]), 1)
        org = self.client.get("/api/org").json()
        self.assertTrue(any(n["type"] == "role" for n in org["nodes"]))
        self.assertTrue(org.get("edges"))
        payload = {
            "nodes": [
                {"id": "org-aid", "type": "role", "label": "A.I.D", "engineerId": "aid", "rank": 1},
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
        self.assertTrue(any(edge["relationship"] == "produces" for edge in saved.json()["edges"]))
        loaded = self.client.get("/api/org").json()
        self.assertEqual(loaded["nodes"][1]["id"], "del-1")

    def test_local_hierarchy_wins_over_stale_github(self):
        local = {
            "nodes": [
                {"id": "org-aid", "type": "department", "label": "A.I.D", "x": 40, "y": 16},
                {
                    "id": "role-adept",
                    "type": "role",
                    "label": "Adept",
                    "parentId": "org-aid",
                    "engineerId": "adept",
                    "x": 180,
                    "y": 220,
                },
            ],
            "source": "local",
        }
        save_org_cache(local)
        stale = {
            "nodes": [
                {"id": "org-aid", "type": "department", "label": "A.I.D", "x": 0, "y": 0},
                {
                    "id": "role-adept",
                    "type": "role",
                    "label": "Adept",
                    "parentId": "org-aid",
                    "engineerId": "adept",
                    "x": 8,
                    "y": 8,
                },
            ],
            "source": "github",
        }

        class LiveGitHub:
            live = True

            def load_hierarchy_issue(self, owner, repo):
                raise AssertionError("GitHub reload must not run when a local save exists")

            def save_hierarchy_issue(self, owner, repo, org):
                return org

        with patch("aid_ui.server.GitHubClient", return_value=LiveGitHub()):
            client = TestClient(create_base_app())
            body = client.get("/api/org").json()
        adept = next(node for node in body["nodes"] if node["id"] == "role-adept")
        self.assertEqual(adept["x"], 180.0)
        self.assertEqual(adept["y"], 220.0)
        cached = load_org_cache()
        self.assertIsNotNone(cached)
        kept = next(node for node in cached["nodes"] if node["id"] == "role-adept")
        self.assertEqual(kept["x"], 180.0)
        self.assertEqual(kept["y"], 220.0)
        resolved = resolve_org(stale)
        resolved_adept = next(node for node in resolved["nodes"] if node["id"] == "role-adept")
        self.assertEqual(resolved_adept["x"], 180.0)
        self.assertEqual(resolved_adept["y"], 220.0)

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
        edited = self.client.patch("/api/engineers/adept", json={"description": "Autosaved Adept"})
        self.assertEqual(edited.status_code, 200)
        custom = Path(self.tmp.name) / "agents" / "adept.json"
        self.assertTrue(custom.is_file())
        self.assertEqual(json.loads(custom.read_text(encoding="utf-8"))["description"], "Autosaved Adept")
        self.assertFalse((Path(self.tmp.name) / "engineers" / "adept.overlay.json").exists())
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
