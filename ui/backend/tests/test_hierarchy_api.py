from __future__ import annotations

import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from aid_ui.server import create_base_app


PLUGIN_AGENTS = {
    "adept",
    "functional-specs",
    "issue-manager",
    "last-boss",
    "req-guardian",
    "researcher",
    "ssot-gate",
    "system-designer",
    "test-master",
    "tools-manager",
    "unit-designer",
}


def old_org():
    return {
        "nodes": [
            {"id": "org-aid", "type": "department", "label": "A.I.D"},
            {"id": "dept-build", "type": "department", "label": "Build", "parentId": "org-aid"},
            {"id": "role-adept", "type": "role", "label": "Adept", "engineerId": "adept", "parentId": "dept-build", "leader": True},
            {"id": "role-tools-manager", "type": "role", "label": "Tools Manager", "engineerId": "tools-manager", "parentId": "dept-build"},
            {"id": "dept-requirements", "type": "department", "label": "Requirements", "parentId": "org-aid"},
            {"id": "role-req-guardian", "type": "role", "label": "Req Guardian", "engineerId": "req-guardian", "parentId": "dept-requirements", "leader": True},
            {"id": "role-researcher", "type": "role", "label": "Researcher", "engineerId": "researcher", "parentId": "dept-requirements"},
            {"id": "dept-design", "type": "department", "label": "Design", "parentId": "org-aid"},
            {"id": "role-system-designer", "type": "role", "label": "System Designer", "engineerId": "system-designer", "parentId": "dept-design", "leader": True},
            {"id": "role-functional-specs", "type": "role", "label": "Functional Specs", "engineerId": "functional-specs", "parentId": "dept-design"},
            {"id": "role-unit-designer", "type": "role", "label": "Unit Designer", "engineerId": "unit-designer", "parentId": "dept-design"},
            {"id": "dept-verification", "type": "department", "label": "Verification", "parentId": "org-aid"},
            {"id": "role-test-master", "type": "role", "label": "Test Master", "engineerId": "test-master", "parentId": "dept-verification", "leader": True},
            {"id": "dept-quality", "type": "department", "label": "Quality", "parentId": "org-aid"},
            {"id": "role-last-boss", "type": "role", "label": "Last Boss", "engineerId": "last-boss", "parentId": "dept-quality", "leader": True},
            {"id": "dept-records", "type": "department", "label": "Records", "parentId": "org-aid"},
            {"id": "role-ssot-gate", "type": "role", "label": "Ssot Gate", "engineerId": "ssot-gate", "parentId": "dept-records", "leader": True},
            {"id": "role-issue-manager", "type": "role", "label": "Issue Manager", "engineerId": "issue-manager", "parentId": "dept-records"},
        ]
    }


class HierarchyApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        self.app = create_base_app()
        self.client = TestClient(self.app, base_url="http://127.0.0.1")
        self.client.headers.update({"X-AID-Token": self.app.state.session_token})

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_get_default_places_eleven_agents(self):
        res = self.client.get("/api/org")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        placed = {n["engineerId"] for n in body["nodes"] if n.get("engineerId")}
        self.assertEqual(placed, PLUGIN_AGENTS)
        teams = {n["id"] for n in body["nodes"] if n["type"] == "department"}
        self.assertTrue({"dept-requirements", "dept-design", "dept-build", "dept-verification", "dept-quality", "dept-records"} <= teams)

    def test_put_writes_hierarchy_json(self):
        org = self.client.get("/api/org").json()
        nodes = org["nodes"]
        for node in nodes:
            if node["id"] == "role-adept":
                node["x"] = 80
                node["y"] = 120
        saved = self.client.put("/api/org", json={"nodes": nodes})
        self.assertEqual(saved.status_code, 200)
        path = os.path.join(self.tmp.name, "hierarchy.json")
        self.assertTrue(os.path.isfile(path))
        with open(path, encoding="utf-8") as handle:
            data = json.loads(handle.read())
        self.assertEqual(data["schema"], "aid-hierarchy/1")
        self.assertEqual(data["orchestrator"]["id"], "aid")
        with open(os.path.join(self.tmp.name, "canvases", "hierarchy.layout.json"), encoding="utf-8") as handle:
            layout = json.loads(handle.read())
        self.assertEqual(layout["positions"]["role-adept"]["x"], 80.0)

    def test_put_refuses_leaderless_team(self):
        org = self.client.get("/api/org").json()
        nodes = []
        for node in org["nodes"]:
            if node.get("engineerId") == "test-master":
                continue
            nodes.append(node)
        res = self.client.put("/api/org", json={"nodes": nodes})
        self.assertEqual(res.status_code, 400)
        self.assertIn("leader", res.json()["detail"].lower())

    def test_put_refuses_nested_team(self):
        org = self.client.get("/api/org").json()
        nodes = org["nodes"]
        for node in nodes:
            if node["id"] == "dept-quality":
                node["parentId"] = "dept-verification"
        res = self.client.put("/api/org", json={"nodes": nodes})
        self.assertEqual(res.status_code, 400)
        self.assertIn("nested", res.json()["detail"].lower())

    def test_get_reads_file_without_github_issue(self):
        org = self.client.get("/api/org").json()
        self.client.put("/api/org", json={"nodes": org["nodes"]})
        with patch("aid_ui.github.GitHubClient.load_hierarchy_issue_body") as mocked:
            mocked.side_effect = AssertionError("hierarchy issue must not be required")
            res = self.client.get("/api/org")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["source"], "file")
        mocked.assert_not_called()

    def test_import_from_org_json(self):
        with open(os.path.join(self.tmp.name, "org.json"), "w", encoding="utf-8") as f:
            json.dump(old_org(), f)
        res = self.client.get("/api/org")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["source"], "org.json")
        self.assertTrue(os.path.isfile(os.path.join(self.tmp.name, "hierarchy.json")))
        placed = {n["engineerId"] for n in res.json()["nodes"] if n.get("engineerId")}
        self.assertEqual(placed, PLUGIN_AGENTS)

    def test_hired_engineer_in_engineers_dir_loads(self):
        hired_dir = os.path.join(self.tmp.name, "engineers")
        os.makedirs(hired_dir, exist_ok=True)
        with open(os.path.join(hired_dir, "slice-bot.json"), "w", encoding="utf-8") as f:
            json.dump({"id": "slice-bot", "name": "Slice Bot", "kinds": []}, f)
        org = self.client.get("/api/org").json()
        nodes = org["nodes"]
        found = False
        for node in nodes:
            if node.get("engineerId") == "slice-bot":
                node["parentId"] = "dept-build"
                found = True
        self.assertTrue(found)
        saved = self.client.put("/api/org", json={"nodes": nodes})
        self.assertEqual(saved.status_code, 200, saved.text)
        again = self.client.get("/api/org").json()
        placed = next(n for n in again["nodes"] if n.get("engineerId") == "slice-bot")
        self.assertEqual(placed["parentId"], "dept-build")


if __name__ == "__main__":
    unittest.main()
