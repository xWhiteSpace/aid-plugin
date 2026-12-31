from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from aid_ui.catalog import (
    delete_engineer,
    edit_engineer,
    hire_engineer,
    list_engineers,
    parse_agent_markdown,
)
from aid_ui.profiles import save_project_profile


SAMPLE = """---
name: req-guardian
description: Owns USR and REQ.
readonly: false
---

# Req Guardian

You own USR and REQ.
"""


class CatalogTests(unittest.TestCase):
    def test_parse_frontmatter(self):
        rec = parse_agent_markdown(SAMPLE, "req-guardian")
        self.assertEqual(rec["id"], "req-guardian")
        self.assertIn("USR", rec["kinds"])
        self.assertIn("REQ", rec["kinds"])
        self.assertIn("You own USR and REQ", rec["instructions"])

    def test_plugin_agents_from_repo(self):
        rows = list_engineers()
        ids = {row["id"] for row in rows}
        self.assertIn("req-guardian", ids)
        self.assertIn("adept", ids)
        self.assertIn("last-boss", ids)
        last = next(row for row in rows if row["id"] == "last-boss")
        self.assertTrue(last["readonly"])
        adept = next(row for row in rows if row["id"] == "adept")
        self.assertEqual(adept["createdBy"], "A.I.D plugin")
        self.assertEqual(adept["model"], "grok-4.6-fast")
        self.assertEqual(adept["nodeClass"], "AI Agent")
        self.assertIn("Write code from UNT", adept["skills"])
        self.assertIn("instructionsOrgCustom", adept)
        self.assertTrue(adept["updatedAt"])

    def test_hire_edit_delete(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["AID_HOME"] = tmp
            rec = hire_engineer({
                "id": "heat-engineer",
                "name": "Heat Engineer",
                "description": "Hired",
                "instructions": "Keep water hot.",
                "instructionsOrg": "Stay within org policy.",
                "kinds": ["UNT", "NOPE"],
            })
            self.assertEqual(rec["id"], "heat-engineer")
            self.assertEqual(rec["kinds"], ["UNT"])
            self.assertEqual(rec["instructionsOrg"], "Stay within org policy.")
            self.assertEqual(rec["createdBy"], "person")
            self.assertEqual(rec["model"], "inherit-parent")
            self.assertEqual(rec["nodeClass"], "AI Agent")
            self.assertTrue(rec["skills"])
            self.assertIn("Stay within org policy.", rec["instructions"])
            path = Path(tmp) / "engineers" / "heat-engineer.json"
            self.assertTrue(path.is_file())
            edited = edit_engineer("heat-engineer", {"name": "Boil Engineer"})
            self.assertEqual(edited["name"], "Boil Engineer")
            custom = Path(tmp) / "agents" / "heat-engineer.json"
            self.assertTrue(custom.is_file())
            self.assertFalse((Path(tmp) / "engineers" / "heat-engineer.overlay.json").is_file())
            data = json.loads(custom.read_text(encoding="utf-8"))
            self.assertEqual(data["name"], "Boil Engineer")
            listed = next(row for row in list_engineers() if row["id"] == "heat-engineer")
            self.assertEqual(listed["name"], "Boil Engineer")
            delete_engineer("heat-engineer")
            self.assertFalse(path.is_file())
            self.assertFalse(custom.is_file())
            with self.assertRaises(PermissionError):
                delete_engineer("req-guardian")
            del os.environ["AID_HOME"]

    def test_plugin_profile_edit_writes_project_agent_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["AID_HOME"] = tmp
            edited = edit_engineer("adept", {"description": "Project Adept"})
            self.assertEqual(edited["description"], "Project Adept")
            custom = Path(tmp) / "agents" / "adept.json"
            self.assertTrue(custom.is_file())
            self.assertFalse((Path(tmp) / "engineers" / "adept.overlay.json").exists())
            data = json.loads(custom.read_text(encoding="utf-8"))
            self.assertEqual(data["id"], "adept")
            self.assertEqual(data["description"], "Project Adept")
            listed = next(row for row in list_engineers() if row["id"] == "adept")
            self.assertEqual(listed["description"], "Project Adept")
            del os.environ["AID_HOME"]

    def test_profile_overlay_core_objective_is_the_engineer_description(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["AID_HOME"] = tmp
            save_project_profile("adept", {
                "coreObjective": "Ship the kettle firmware.",
                "instructions": {"org": "Stay on the overlay.", "team": "Ask Adept first."},
            })
            listed = next(row for row in list_engineers() if row["id"] == "adept")
            self.assertEqual(listed["description"], "Ship the kettle firmware.")
            self.assertEqual(listed["instructionsOrg"], "Stay on the overlay.")
            self.assertEqual(listed["instructionsTeam"], "Ask Adept first.")
            custom = Path(tmp) / "agents" / "adept.json"
            self.assertTrue(custom.is_file())
            del os.environ["AID_HOME"]


if __name__ == "__main__":
    unittest.main()
