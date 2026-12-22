from __future__ import annotations

import unittest

from aid_ui.a2a import agent_card, completed_task, message_text, team_card
from aid_ui.catalog import parse_agent_markdown
from aid_ui.org import default_org, validate_org


class A2ATests(unittest.TestCase):
    def test_agent_card_skills(self):
        rec = parse_agent_markdown(
            "---\nname: req-guardian\ndescription: USR REQ\n---\nBody\n",
            "req-guardian",
        )
        card = agent_card(rec, "http://127.0.0.1:7777")
        self.assertEqual(card["protocolVersion"], "0.3.0")
        self.assertTrue(card["url"].endswith("/a2a/agents/req-guardian"))
        self.assertIn("USR", card["skills"][0]["tags"])

    def test_team_card_lists_members(self):
        card = team_card(
            [{"id": "adept", "name": "Adept"}],
            "http://127.0.0.1:7777",
        )
        self.assertEqual(card["name"], "A.I.D")
        self.assertEqual(card["additionalInterfaces"][0]["name"], "Adept")

    def test_message_text_and_task(self):
        text = message_text({"message": {"parts": [{"kind": "text", "text": "hello"}]}})
        self.assertEqual(text, "hello")
        task = completed_task("ok", "1")
        self.assertEqual(task["id"], "1")
        self.assertEqual(task["result"]["status"]["state"], "completed")


class OrgTests(unittest.TestCase):
    def test_default_org_has_roles(self):
        data = default_org()
        types = {n["type"] for n in data["nodes"]}
        self.assertIn("department", types)
        self.assertIn("role", types)
        ids = {n["id"] for n in data["nodes"]}
        self.assertIn("role-req-guardian", ids)
        self.assertIn("org-aid", ids)
        self.assertIn("dept-requirements", ids)
        self.assertIn("dept-quality", ids)
        placed = {n["engineerId"] for n in data["nodes"] if n.get("engineerId")}
        self.assertEqual(len(placed), 11)

    def test_validate_deliverable(self):
        raw = {
            "nodes": [
                {"id": "org", "type": "department", "label": "A.I.D"},
                {
                    "id": "d1",
                    "type": "deliverable",
                    "label": "Need",
                    "kind": "USR",
                    "issueNumber": 12,
                    "parentId": "org",
                },
            ]
        }
        clean = validate_org(raw)
        self.assertEqual(clean["nodes"][1]["kind"], "USR")
        with self.assertRaises(ValueError):
            validate_org({
                "nodes": [{"id": "d1", "type": "deliverable", "kind": "API", "label": "x"}]
            })

    def test_validate_keeps_chart_positions(self):
        clean = validate_org({
            "nodes": [{
                "id": "org",
                "type": "department",
                "label": "A.I.D",
                "x": 12,
                "y": 40,
                "extra": True,
            }]
        })
        self.assertEqual(clean["nodes"][0]["x"], 12.0)
        self.assertEqual(clean["nodes"][0]["y"], 40.0)
        self.assertNotIn("extra", clean["nodes"][0])


if __name__ == "__main__":
    unittest.main()
