from __future__ import annotations

import os
import tempfile
import unittest

from fastapi.testclient import TestClient

from aid_ui.org import EDGE_RELATIONSHIPS, default_org, leader_rank_order, validate_org
from aid_ui.profiles import LEADER_IDS, list_profiles
from aid_ui.server import create_base_app


class HierarchyEdgeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        self.client = TestClient(create_base_app())

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_rank_order_from_profiles(self):
        data = default_org()
        order = leader_rank_order(data)
        self.assertEqual(order[0], "aid")
        self.assertEqual(order[1], "req-guardian")
        self.assertEqual(len(order), 12)
        self.assertEqual(set(order), set(LEADER_IDS))
        by_id = {node["engineerId"]: node for node in data["nodes"] if node["type"] == "role"}
        self.assertEqual(by_id["aid"]["rank"], 1)
        self.assertIsNone(by_id["aid"]["parentId"])
        self.assertEqual(by_id["req-guardian"]["rank"], 2)
        self.assertEqual(by_id["req-guardian"]["parentId"], "org-aid")
        peers = [agent_id for agent_id in LEADER_IDS if agent_id not in ("aid", "req-guardian")]
        self.assertEqual(len(peers), 10)
        for agent_id in peers:
            self.assertEqual(by_id[agent_id]["rank"], 3, agent_id)
            self.assertEqual(by_id[agent_id]["parentId"], "org-aid", agent_id)
        ranks = [by_id[agent_id]["rank"] for agent_id in order]
        self.assertEqual(ranks, [1, 2] + [3] * 10)
        labels = {node["label"] for node in data["nodes"] if node["type"] == "department"}
        self.assertFalse(labels)
        self.assertNotIn("dept-requirements", {node["id"] for node in data["nodes"]})

    def test_typed_edges(self):
        data = default_org()
        edges = data["edges"]
        relationships = {edge["relationship"] for edge in edges}
        self.assertEqual(relationships, {"reports-to", "owns-stage", "produces"})
        self.assertIn("collaborates", EDGE_RELATIONSHIPS)
        reports = [edge for edge in edges if edge["relationship"] == "reports-to"]
        self.assertEqual(len(reports), 11)
        self.assertTrue(all(edge["target"] == "org-aid" for edge in reports))
        sources = {edge["source"] for edge in reports}
        self.assertIn("role-req-guardian", sources)
        self.assertNotIn("org-aid", sources)
        owns = [edge for edge in edges if edge["relationship"] == "owns-stage"]
        produces = [edge for edge in edges if edge["relationship"] == "produces"]
        self.assertTrue(owns)
        self.assertTrue(produces)
        nodes = {node["id"]: node for node in data["nodes"]}
        req_stages = {
            nodes[edge["target"]]["label"]
            for edge in owns
            if edge["source"] == "role-req-guardian"
        }
        self.assertEqual(req_stages, {"SYS.2", "SWE.1"})
        aid_stages = {
            nodes[edge["target"]]["label"]
            for edge in owns
            if edge["source"] == "org-aid"
        }
        self.assertEqual(aid_stages, {"SYS.1", "SUP.9"})
        req_artifacts = {
            nodes[edge["target"]]["label"]
            for edge in produces
            if edge["source"] == "role-req-guardian"
        }
        self.assertEqual(req_artifacts, {"USR proposals", "REQ proposals", "Scope brief proposal"})
        profiles = {row["id"]: row for row in list_profiles()}
        for agent_id, profile in profiles.items():
            source = "org-aid" if agent_id == "aid" else "role-%s" % agent_id
            owned = {
                nodes[edge["target"]]["label"]
                for edge in owns
                if edge["source"] == source
            }
            produced = {
                nodes[edge["target"]]["label"]
                for edge in produces
                if edge["source"] == source
            }
            self.assertEqual(owned, set(profile["stages"]), agent_id)
            self.assertEqual(produced, set(profile["deliverables"]), agent_id)

    def test_validate_rejects_unknown_relationship(self):
        data = default_org()
        bad = dict(data)
        bad["edges"] = [{
            "id": "bad",
            "source": "org-aid",
            "target": "role-req-guardian",
            "relationship": "manages",
        }]
        with self.assertRaises(ValueError):
            validate_org(bad)

    def test_collaborates_edge_saves_on_ai_team_only(self):
        team = self.client.get("/api/ai-team").json()
        team["edges"] = [{
            "id": "collaborates:role-adept:role-functional-specs",
            "source": "role-adept",
            "target": "role-functional-specs",
            "relationship": "collaborates",
        }]
        saved = self.client.put("/api/ai-team", json=team)
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(any(
            edge["relationship"] == "collaborates"
            and {edge["source"], edge["target"]} == {"role-adept", "role-functional-specs"}
            for edge in saved.json()["edges"]
        ))
        moved = self.client.put("/api/ai-team", json={"nodes": saved.json()["nodes"]})
        self.assertEqual(moved.status_code, 200)
        self.assertTrue(any(edge["relationship"] == "collaborates" for edge in moved.json()["edges"]))
        hierarchy = self.client.get("/api/hierarchy").json()
        self.assertTrue(any(edge["relationship"] == "reports-to" for edge in hierarchy["edges"]))
        self.assertFalse(any(edge["relationship"] == "collaborates" for edge in hierarchy["edges"]))
        loaded = self.client.get("/api/ai-team").json()
        self.assertTrue(any(edge["relationship"] == "collaborates" for edge in loaded["edges"]))

    def test_hierarchy_write_does_not_change_ai_team(self):
        before = self.client.get("/api/ai-team").json()
        hierarchy = self.client.get("/api/hierarchy").json()
        nodes = []
        for node in hierarchy["nodes"]:
            item = dict(node)
            if item.get("engineerId") == "adept":
                item["parentId"] = "role-req-guardian"
            nodes.append(item)
        saved = self.client.put("/api/hierarchy", json={"nodes": nodes, "edges": hierarchy["edges"]})
        self.assertEqual(saved.status_code, 200)
        after = self.client.get("/api/ai-team").json()
        self.assertEqual(after["edges"], before["edges"])
        self.assertEqual(
            [node["id"] for node in after["nodes"]],
            [node["id"] for node in before["nodes"]],
        )

    def test_api_hierarchy_rank_and_edges(self):
        body = self.client.get("/api/hierarchy").json()
        self.assertEqual(body["rankOrder"][:2], ["aid", "req-guardian"])
        self.assertEqual(body["source"], "profiles")
        self.assertTrue(any(edge["relationship"] == "reports-to" for edge in body["edges"]))
        self.assertTrue(any(edge["relationship"] == "owns-stage" for edge in body["edges"]))
        self.assertTrue(any(edge["relationship"] == "produces" for edge in body["edges"]))
        org = self.client.get("/api/org").json()
        self.assertTrue(any(node["id"] == "org-aid" for node in org["nodes"]))
        self.assertTrue(any(node.get("engineerId") == "req-guardian" for node in org["nodes"]))
        self.assertFalse(any(node["type"] == "department" for node in org["nodes"]))
        self.assertTrue(org["edges"])


if __name__ == "__main__":
    unittest.main()
