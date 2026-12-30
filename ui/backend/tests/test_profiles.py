from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from aid_ui.catalog import list_engineers
from aid_ui.paths import plugin_root
from aid_ui.profiles import (
    LEADER_IDS,
    get_profile,
    list_profiles,
    rank_order,
    save_project_profile,
)


REQUIRED_FIELDS = (
    "id",
    "name",
    "picture",
    "roleProfile",
    "coreObjective",
    "instructions",
    "lifetime",
    "createdBy",
    "responsibilities",
    "deliverables",
    "rank",
    "reportsTo",
    "stages",
)


class ProfileSsotTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_twelve_plugin_profiles_exist(self):
        root = plugin_root() / "agents" / "profiles"
        files = sorted(path.stem for path in root.glob("*.json"))
        self.assertEqual(files, sorted(LEADER_IDS))
        self.assertEqual(len(LEADER_IDS), 12)
        rows = list_profiles()
        self.assertEqual([row["id"] for row in rows], list(rank_order()))
        self.assertEqual(len(rows), 12)
        for row in rows:
            for field in REQUIRED_FIELDS:
                self.assertIn(field, row, row["id"])
            instructions = row["instructions"]
            for key in ("org", "orgCustom", "project", "team"):
                self.assertIn(key, instructions, row["id"])
                self.assertIsInstance(instructions[key], str)
            lifetime = row["lifetime"]
            self.assertTrue(lifetime["createdAt"])
            self.assertTrue(lifetime["updatedAt"])
            self.assertIs(lifetime["active"], True)
            self.assertTrue(row["roleProfile"])
            self.assertTrue(row["coreObjective"])
            self.assertTrue(row["createdBy"])
            self.assertIsInstance(row["responsibilities"], list)
            self.assertGreaterEqual(len(row["responsibilities"]), 1)
            self.assertIsInstance(row["deliverables"], list)
            self.assertGreaterEqual(len(row["deliverables"]), 1)
            self.assertIsInstance(row["stages"], list)
            self.assertEqual(row["source"], "plugin")
            self.assertFalse(row["customized"])

    def test_rank_order(self):
        rows = list_profiles()
        by_id = {row["id"]: row for row in rows}
        self.assertEqual(rank_order()[0], "aid")
        self.assertEqual(rank_order()[1], "req-guardian")
        self.assertEqual(by_id["aid"]["rank"], 1)
        self.assertIsNone(by_id["aid"]["reportsTo"])
        self.assertEqual(by_id["req-guardian"]["rank"], 2)
        self.assertEqual(by_id["req-guardian"]["reportsTo"], "aid")
        peers = [agent_id for agent_id in LEADER_IDS if agent_id not in ("aid", "req-guardian")]
        self.assertEqual(len(peers), 10)
        for agent_id in peers:
            self.assertEqual(by_id[agent_id]["rank"], 3, agent_id)
            self.assertEqual(by_id[agent_id]["reportsTo"], "aid", agent_id)
        ranks = [row["rank"] for row in rows]
        self.assertEqual(ranks, sorted(ranks))
        self.assertEqual(ranks[:2], [1, 2])
        self.assertTrue(all(rank == 3 for rank in ranks[2:]))

    def test_markdown_stays_the_cursor_prompt(self):
        agents = plugin_root() / "agents"
        markdown_ids = sorted(path.stem for path in agents.glob("*.md"))
        self.assertEqual(
            markdown_ids,
            sorted(agent_id for agent_id in LEADER_IDS if agent_id != "aid"),
        )
        self.assertFalse((agents / "aid.md").is_file())
        engineers = {row["id"] for row in list_engineers()}
        self.assertNotIn("aid", engineers)
        for agent_id in markdown_ids:
            profile = get_profile(agent_id)
            self.assertIsNotNone(profile)
            self.assertEqual(profile["promptFile"], "agents/%s.md" % agent_id)
            self.assertTrue((plugin_root() / profile["promptFile"]).is_file())

    def test_project_customization_overlays_plugin_default(self):
        plugin_path = plugin_root() / "agents" / "profiles" / "adept.json"
        before = plugin_path.read_text(encoding="utf-8")
        saved = save_project_profile("adept", {
            "name": "Adept Custom",
            "instructions": {"project": "Use the kettle repo.", "orgCustom": "No extra tools."},
            "picture": "adept.png",
        })
        self.assertEqual(saved["name"], "Adept Custom")
        self.assertEqual(saved["picture"], "adept.png")
        self.assertEqual(saved["instructions"]["project"], "Use the kettle repo.")
        self.assertEqual(saved["instructions"]["orgCustom"], "No extra tools.")
        self.assertEqual(saved["instructions"]["org"], json.loads(before)["instructions"]["org"])
        self.assertEqual(saved["rank"], 3)
        self.assertEqual(saved["reportsTo"], "aid")
        self.assertTrue(saved["customized"])
        custom_path = Path(self.tmp.name) / "agents" / "adept.json"
        self.assertTrue(custom_path.is_file())
        stored = json.loads(custom_path.read_text(encoding="utf-8"))
        self.assertEqual(stored["name"], "Adept Custom")
        self.assertEqual(plugin_path.read_text(encoding="utf-8"), before)
        reloaded = get_profile("adept")
        self.assertEqual(reloaded["name"], "Adept Custom")
        self.assertEqual(reloaded["coreObjective"], json.loads(before)["coreObjective"])


if __name__ == "__main__":
    unittest.main()
