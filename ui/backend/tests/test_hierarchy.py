from __future__ import annotations

import os
import tempfile
import unittest

from fastapi.testclient import TestClient

from aid_ui.org import EDGE_RELATIONSHIPS, default_org, leader_rank_order, load_org_cache, validate_org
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
        self.assertEqual(relationships, set(EDGE_RELATIONSHIPS))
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

    def _saved_default(self):
        data = default_org()
        for node in data["nodes"]:
            if node["id"] == "role-req-guardian":
                node["x"] = 120
                node["y"] = 80
            if node["id"] == "org-aid":
                node["x"] = 40
                node["y"] = 16
        saved = self.client.put("/api/org", json={
            "nodes": data["nodes"],
            "edges": data["edges"],
            "source": "local",
        })
        self.assertEqual(saved.status_code, 200)
        return saved.json()

    def test_put_org_keeps_positions(self):
        saved = self._saved_default()
        req = next(node for node in saved["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)
        self.assertEqual(req["y"], 80.0)
        loaded = self.client.get("/api/org").json()
        req = next(node for node in loaded["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)
        self.assertEqual(req["y"], 80.0)
        self.assertEqual(loaded["source"], "local")

    def test_hierarchy_returns_local_save(self):
        self._saved_default()
        body = self.client.get("/api/hierarchy").json()
        self.assertEqual(body["source"], "local")
        req = next(node for node in body["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)
        self.assertEqual(req["parentId"], "org-aid")
        self.assertEqual(body["rankOrder"][:2], ["aid", "req-guardian"])

    def test_get_org_merges_missing_engineer_without_moving_nodes(self):
        self._saved_default()
        hired = self.client.post("/api/engineers", json={
            "id": "slice-bot",
            "name": "Slice Bot",
            "kinds": ["FNC"],
            "reportsTo": "req-guardian",
        })
        self.assertEqual(hired.status_code, 200)
        org = self.client.get("/api/org").json()
        req = next(node for node in org["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)
        self.assertEqual(req["y"], 80.0)
        hired_node = next(node for node in org["nodes"] if node.get("engineerId") == "slice-bot")
        self.assertEqual(hired_node["parentId"], "role-req-guardian")
        self.assertTrue(any(
            edge["relationship"] == "reports-to"
            and edge["source"] == hired_node["id"]
            and edge["target"] == "role-req-guardian"
            for edge in org["edges"]
        ))
        cached = load_org_cache()
        self.assertIsNotNone(cached)
        self.assertTrue(any(node.get("engineerId") == "slice-bot" for node in cached["nodes"]))

    def test_delete_hired_removes_org_node(self):
        self._saved_default()
        self.client.post("/api/engineers", json={"id": "slice-bot", "name": "Slice Bot"})
        gone = self.client.delete("/api/engineers/slice-bot")
        self.assertEqual(gone.status_code, 200)
        org = self.client.get("/api/org").json()
        self.assertFalse(any(node.get("engineerId") == "slice-bot" for node in org["nodes"]))
        req = next(node for node in org["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)

    def test_profile_reports_to_updates_saved_org(self):
        self._saved_default()
        saved = self.client.patch("/api/profiles/adept", json={"reportsTo": "req-guardian"})
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["reportsTo"], "req-guardian")
        body = self.client.get("/api/hierarchy").json()
        adept = next(node for node in body["nodes"] if node.get("engineerId") == "adept")
        self.assertEqual(adept["parentId"], "role-req-guardian")
        self.assertEqual(adept.get("x"), None)
        req = next(node for node in body["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)
        self.assertTrue(any(
            edge["relationship"] == "reports-to"
            and edge["source"] == "role-adept"
            and edge["target"] == "role-req-guardian"
            for edge in body["edges"]
        ))

    def test_profile_stages_and_deliverables_update_saved_org(self):
        self._saved_default()
        saved = self.client.patch("/api/profiles/req-guardian", json={
            "stages": ["SYS.2"],
            "deliverables": ["Scope brief proposal"],
        })
        self.assertEqual(saved.status_code, 200)
        body = self.client.get("/api/hierarchy").json()
        nodes = {node["id"]: node for node in body["nodes"]}
        owned = {
            nodes[edge["target"]]["label"]
            for edge in body["edges"]
            if edge["relationship"] == "owns-stage" and edge["source"] == "role-req-guardian"
        }
        produced = {
            nodes[edge["target"]]["label"]
            for edge in body["edges"]
            if edge["relationship"] == "produces" and edge["source"] == "role-req-guardian"
        }
        self.assertEqual(owned, {"SYS.2"})
        self.assertEqual(produced, {"Scope brief proposal"})
        req = next(node for node in body["nodes"] if node["id"] == "role-req-guardian")
        self.assertEqual(req["x"], 120.0)

    def test_validate_rejects_reporting_loop(self):
        data = default_org()
        for node in data["nodes"]:
            if node["id"] == "org-aid":
                node["parentId"] = "role-req-guardian"
        with self.assertRaises(ValueError):
            validate_org(data)


if __name__ == "__main__":
    unittest.main()
