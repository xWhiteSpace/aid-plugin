from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from aid_ui.server import create_base_app
from aid_ui.workspace import (
    DEFAULT_VIEW,
    VIEW_IDS,
    apply_chat_graph,
    load_graph,
    save_graph,
    save_positions,
)


class WorkspaceGraphTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_WORKSPACE"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        os.environ.pop("AID_CURSOR_SDK_URL", None)
        os.environ.pop("AID_MODEL", None)
        os.environ.pop("CURSOR_API_KEY", None)
        self.client = TestClient(create_base_app())
        self.product = Path(self.tmp.name) / "product.py"
        self.product.write_text("VALUE = 1\n", encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)
        os.environ.pop("AID_WORKSPACE", None)

    def test_workspace_opens_digital_twin_and_lists_three_views(self):
        body = self.client.get("/api/workspace").json()
        self.assertEqual(body["defaultView"], "digital-twin")
        self.assertEqual(body["views"], ["conceptual", "prototype", "digital-twin"])
        self.assertEqual(DEFAULT_VIEW, "digital-twin")
        self.assertEqual(VIEW_IDS, ("conceptual", "prototype", "digital-twin"))
        for view in VIEW_IDS:
            self.assertEqual(body["graphs"][view]["view"], view)
            self.assertEqual(body["graphs"][view]["nodes"], [])

    def test_chat_writes_separate_graphs_and_loads_them_back(self):
        conceptual = self.client.post("/api/chat", json={
            "message": "Conceptual: kettle boils water then steam clicks the switch",
            "mode": "chat",
            "agentId": "aid",
            "workspaceView": "conceptual",
        })
        self.assertEqual(conceptual.status_code, 200)
        self.assertEqual(conceptual.json()["workspace"]["view"], "conceptual")
        proto = self.client.post("/api/chat", json={
            "message": "Prototype harness: boil cycle stays under two minutes",
            "mode": "chat",
            "agentId": "aid",
            "workspaceView": "prototype",
        })
        self.assertEqual(proto.status_code, 200)
        twin = self.client.post("/api/chat", json={
            "message": "Digital Twin: kettle product with a lid module and a handle surface",
            "mode": "chat",
            "agentId": "aid",
            "workspaceView": "digital-twin",
        })
        self.assertEqual(twin.status_code, 200)

        loaded = self.client.get("/api/workspace").json()["graphs"]
        self.assertTrue(loaded["conceptual"]["nodes"])
        self.assertTrue(loaded["prototype"]["nodes"])
        self.assertTrue(loaded["digital-twin"]["nodes"])
        self.assertTrue(all(node["type"] in ("idea", "branch", "path") for node in loaded["conceptual"]["nodes"]))
        self.assertTrue(all(node["type"] in ("harness", "fixture", "check") for node in loaded["prototype"]["nodes"]))
        self.assertTrue(all(node["type"] in ("product", "module", "surface") for node in loaded["digital-twin"]["nodes"]))
        conceptual_ids = {node["id"] for node in loaded["conceptual"]["nodes"]}
        prototype_ids = {node["id"] for node in loaded["prototype"]["nodes"]}
        twin_ids = {node["id"] for node in loaded["digital-twin"]["nodes"]}
        self.assertFalse(conceptual_ids & prototype_ids)
        self.assertFalse(conceptual_ids & twin_ids)
        self.assertFalse(prototype_ids & twin_ids)

        conceptual_file = Path(self.tmp.name) / "workspace" / "conceptual.json"
        prototype_file = Path(self.tmp.name) / "workspace" / "prototype.json"
        twin_file = Path(self.tmp.name) / "workspace" / "digital-twin.json"
        self.assertTrue(conceptual_file.is_file())
        self.assertTrue(prototype_file.is_file())
        self.assertTrue(twin_file.is_file())
        self.assertEqual(json.loads(conceptual_file.read_text(encoding="utf-8"))["view"], "conceptual")
        again = self.client.get("/api/workspace/conceptual").json()
        self.assertEqual(again["nodes"][0]["id"], loaded["conceptual"]["nodes"][0]["id"])

    def test_prototype_harness_stays_in_prototype_file(self):
        apply_chat_graph("Prototype harness checks the lid sensor", "prototype")
        proto = load_graph("prototype")
        self.assertTrue(proto["nodes"])
        self.assertTrue(all(node.get("changesProductCode") is False for node in proto["nodes"]))
        self.assertEqual(load_graph("conceptual")["nodes"], [])
        self.assertEqual(load_graph("digital-twin")["nodes"], [])
        self.assertEqual(self.product.read_text(encoding="utf-8"), "VALUE = 1\n")
        blocked = self.client.put("/api/workspace/digital-twin", json={
            "nodes": [{"id": "harness-1", "type": "harness", "label": "Lid", "x": 10, "y": 10}],
        })
        self.assertEqual(blocked.status_code, 400)

    def test_moved_nodes_autosave_without_adding_nodes(self):
        saved = save_graph("digital-twin", {
            "view": "digital-twin",
            "nodes": [
                {"id": "digital-twin-kettle", "type": "product", "label": "Kettle", "x": 20, "y": 20},
            ],
            "edges": [],
            "source": "aid",
        })
        moved = save_positions("digital-twin", [
            {"id": "digital-twin-kettle", "x": 180, "y": 240},
        ])
        self.assertEqual(moved["nodes"][0]["x"], 180.0)
        self.assertEqual(moved["nodes"][0]["y"], 240.0)
        loaded = self.client.get("/api/workspace/digital-twin").json()
        self.assertEqual(loaded["nodes"][0]["x"], 180.0)
        self.assertEqual(loaded["nodes"][0]["y"], 240.0)
        rejected = self.client.put("/api/workspace/digital-twin", json={
            "nodes": [
                {"id": "digital-twin-kettle", "x": 180, "y": 240},
                {"id": "user-placed", "type": "module", "label": "Nope", "x": 1, "y": 1},
            ],
        })
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(saved["nodes"][0]["id"], "digital-twin-kettle")

    def test_chart_command_does_not_write_digital_twin(self):
        before = load_graph("digital-twin")
        chat = self.client.post("/api/chat", json={
            "message": "connect Adept and Functional Specs",
            "mode": "chat",
            "agentId": "aid",
            "workspaceView": "digital-twin",
        })
        self.assertEqual(chat.status_code, 200)
        self.assertFalse(chat.json()["workspace"]["wrote"])
        after = load_graph("digital-twin")
        self.assertEqual(after["nodes"], before["nodes"])
        labels = [node["label"] for node in after["nodes"]]
        self.assertNotIn("connect Adept and Functional Specs", labels)
        self.assertNotIn("connect adept and functional specs", labels)

    def test_plan_mode_does_not_write_workspace_files(self):
        chat = self.client.post("/api/chat", json={
            "message": "Digital Twin: kettle product with a lid module",
            "mode": "plan",
            "agentId": "aid",
            "workspaceView": "digital-twin",
        })
        self.assertEqual(chat.status_code, 200)
        self.assertFalse(chat.json()["workspace"]["wrote"])
        self.assertEqual(load_graph("digital-twin")["nodes"], [])


if __name__ == "__main__":
    unittest.main()
