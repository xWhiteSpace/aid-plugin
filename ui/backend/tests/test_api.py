from __future__ import annotations

import os
import tempfile
import unittest

from unittest.mock import patch

from fastapi.testclient import TestClient

from aid_ui.github import GitHubClient, demo_issues, github_token, save_github_token, stored_github_token
from aid_ui.paths import local_repo_root
from aid_ui.runtime import build_prompt, chat_adapter, chat_file_tools, complete_chat, stub_reply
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
        os.environ.pop("CURSOR_API_KEY", None)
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
        self.assertFalse(body["cursorSignedIn"])
        self.assertIn("USR", body["kinds"])

    def test_engineers_and_a2a_card(self):
        rows = self.client.get("/api/engineers").json()["engineers"]
        self.assertTrue(any(r["id"] == "ssot-gate" for r in rows))
        adept = next(r for r in rows if r["id"] == "adept")
        self.assertEqual(adept["createdBy"], "A.I.D plugin")
        self.assertTrue(adept["model"])
        self.assertIsInstance(adept["tools"], list)
        self.assertIsInstance(adept["skills"], list)
        card = self.client.get("/a2a/agents/adept/.well-known/agent-card.json")
        self.assertEqual(card.status_code, 200)
        self.assertIn("/a2a/agents/adept", card.json()["url"])
        team = self.client.get("/.well-known/agent-card.json")
        self.assertEqual(team.json()["name"], "A.I.D")

    def test_github_stub_and_org(self):
        issues = self.client.get("/api/github/issues").json()
        self.assertFalse(issues["live"])
        self.assertGreaterEqual(len(issues["issues"]), 1)
        projects = self.client.get("/api/github/projects").json()
        self.assertFalse(projects["live"])
        self.assertGreaterEqual(len(projects["projects"]), 1)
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
        self.assertIn("Cursor API key", chat.json()["content"])
        self.assertNotIn("Agno", chat.json()["content"])
        self.assertNotIn("AID_MODEL", chat.json()["content"])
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

    def test_repository_contents_and_file(self):
        listing = self.client.get("/api/github/contents")
        self.assertEqual(listing.status_code, 200)
        body = listing.json()
        self.assertFalse(body["live"])
        names = [row["name"] for row in body["entries"]]
        self.assertIn("README.md", names)
        self.assertNotIn(".git", names)
        self.assertNotIn("Issues", names)
        nested = self.client.get("/api/github/contents", params={"path": "ui"})
        self.assertEqual(nested.status_code, 200)
        self.assertTrue(any(row["type"] == "dir" for row in nested.json()["entries"]))
        readme = self.client.get("/api/github/file", params={"path": "README.md"})
        self.assertEqual(readme.status_code, 200)
        self.assertIn("A.I.D", readme.json()["content"])
        blocked = self.client.get("/api/github/contents", params={"path": "../"})
        self.assertEqual(blocked.status_code, 400)
        missing = self.client.get("/api/github/file", params={"path": "no-such-file.txt"})
        self.assertEqual(missing.status_code, 404)

    def test_github_session_and_comments(self):
        session = self.client.get("/api/github/session")
        self.assertEqual(session.status_code, 200)
        self.assertFalse(session.json()["signedIn"])
        comments = self.client.get("/api/github/issues/1/comments")
        self.assertEqual(comments.status_code, 200)
        self.assertEqual(comments.json()["comments"], [])
        raw = self.client.get("/api/github/raw", params={"path": "README.md"})
        self.assertEqual(raw.status_code, 200)
        self.assertIn(b"A.I.D", raw.content)

    def test_hire_instruction_fields(self):
        hired = self.client.post("/api/engineers", json={
            "id": "field-bot",
            "name": "Field Bot",
            "instructionsOrg": "Org rule",
            "instructionsOrgCustom": "Org custom rule",
            "instructionsProj": "Proj rule",
            "instructionsTeam": "Team rule",
            "instructionsExpertise": "Known work",
            "model": "inherit-parent",
            "createdBy": "WhiteSpace",
        })
        self.assertEqual(hired.status_code, 200)
        body = hired.json()
        self.assertEqual(body["instructionsOrg"], "Org rule")
        self.assertEqual(body["instructionsOrgCustom"], "Org custom rule")
        self.assertEqual(body["instructionsExpertise"], "Known work")
        self.assertEqual(body["createdBy"], "WhiteSpace")
        self.assertEqual(body["source"], "hired")
        self.assertIn("Org rule", body["instructions"])

    def test_rotated_cli_token_replaces_saved_installation_token(self):
        os.environ.pop("AID_GITHUB_STUB", None)
        save_github_token("ghs_old")
        with patch("aid_ui.github.github_cli_token", return_value="ghs_new"):
            self.assertEqual(github_token(), "ghs_new")
        self.assertEqual(stored_github_token(), "ghs_new")

    def test_saved_personal_token_stays_when_cli_token_differs(self):
        os.environ.pop("AID_GITHUB_STUB", None)
        save_github_token("ghp_personal")
        with patch("aid_ui.github.github_cli_token", return_value="ghs_new"):
            self.assertEqual(github_token(), "ghp_personal")
        self.assertEqual(stored_github_token(), "ghp_personal")

    def test_stub_helpers(self):
        self.assertFalse(GitHubClient(token="").live)
        self.assertEqual(demo_issues()[0]["kind"], "USR")
        text = stub_reply("hello", "chat", [{"number": 2}], {"name": "Adept", "id": "adept"})
        self.assertIn("Adept", text)
        self.assertIn("#2", text)
        self.assertIn("Cursor API key", text)
        self.assertNotIn("Agno", text)
        self.assertNotIn("AID_MODEL", text)

    def test_chat_adapter_ignores_agno_model(self):
        os.environ["AID_MODEL"] = "openai:gpt-4o-mini"
        self.assertEqual(chat_adapter(), "stub")
        os.environ.pop("AID_MODEL", None)

    def test_models_signed_out_without_key(self):
        payload = self.client.get("/api/models")
        self.assertEqual(payload.status_code, 200)
        self.assertEqual(payload.json(), {"signedIn": False, "models": []})

    def test_models_lists_account_catalog_when_key_present(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        fake = type("Model", (), {"id": "composer-2.5", "display_name": "Composer 2.5"})()
        with patch("cursor_sdk.Cursor.models.list", return_value=[fake]):
            payload = self.client.get("/api/models")
        self.assertEqual(payload.status_code, 200)
        self.assertTrue(payload.json()["signedIn"])
        self.assertEqual(payload.json()["models"], [{"id": "composer-2.5", "name": "Composer 2.5"}])
        status = self.client.get("/api/status").json()
        self.assertEqual(status["chat"], "cursor-sdk")
        self.assertTrue(status["cursorSignedIn"])

    def _cursor_agent(self, text, tools_out, prompt_out, mode_out, model_out, local_out=None):
        result = type("RunResult", (), {"result": text, "status": "finished", "error_message": None})()
        block = type("Block", (), {"text": text})()
        message = type("Msg", (), {"type": "assistant", "message": type("Body", (), {"content": [block]})()})()

        class FakeRun:
            def stream(self_inner):
                yield message

            def wait(self_inner):
                return result

            def cancel(self_inner):
                return None

        class FakeAgent:
            def send(self_inner, prompt):
                prompt_out.append(prompt)
                return FakeRun()

            def close(self_inner):
                return None

        def create(options):
            tools_out.append(list(options.tools))
            mode_out.append(options.mode)
            model_out.append(options.model)
            if local_out is not None:
                local_out.append(options.local)
            return FakeAgent()

        return create

    def test_chat_uses_cursor_sdk_when_key_present(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        tools_out, prompt_out, mode_out, model_out = [], [], [], []
        local_out = []
        create = self._cursor_agent("Hello from Cursor", tools_out, prompt_out, mode_out, model_out, local_out)
        with patch("cursor_sdk.Agent.create", side_effect=create):
            chat = self.client.post("/api/chat", json={
                "message": "hi",
                "mode": "chat",
                "agentId": "adept",
                "model": "composer-2.5",
                "openPanel": "ai-team",
            })
        self.assertEqual(chat.status_code, 200)
        self.assertEqual(chat.json()["adapter"], "cursor-sdk")
        self.assertEqual(chat.json()["content"], "Hello from Cursor")
        self.assertEqual(model_out, ["composer-2.5"])
        self.assertEqual(tools_out, [["read", "grep", "glob", "ls", "edit", "shell"]])
        self.assertEqual(mode_out, ["agent"])
        self.assertEqual(str(local_out[0].cwd), str(local_repo_root()))
        self.assertEqual([str(item) for item in (local_out[0].dirs or [])], [str(local_repo_root())])
        self.assertTrue(local_out[0].sandbox_options.enabled)
        self.assertEqual(list(local_out[0].setting_sources or []), [])
        self.assertFalse(local_out[0].load_parent_rules)
        self.assertIn("Open panel: AI Team", prompt_out[0])
        self.assertIn("AI Team owns .aid/ai-team.json for members, jobs, and collaborations", prompt_out[0])
        self.assertIn(".aid/agents/<id>.json", prompt_out[0])
        self.assertIn("Stay inside this repo", prompt_out[0])
        self.assertNotIn("Ask the person and the leaders the same five questions", prompt_out[0])
        self.assertNotIn("SYS.1", prompt_out[0])
        self.assertNotIn("SUP.9", prompt_out[0])

    def test_ai_team_status_question_reads_only_the_team_file(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        tools_out, prompt_out, mode_out, model_out = [], [], [], []
        create = self._cursor_agent("A.I.D is idle.", tools_out, prompt_out, mode_out, model_out)
        with patch("cursor_sdk.Agent.create", side_effect=create):
            chat = self.client.post("/api/chat", json={
                "message": "what is A.I.D up to?",
                "mode": "chat",
                "agentId": "aid",
                "openPanel": "ai-team",
            })
        self.assertEqual(chat.status_code, 200)
        self.assertEqual(tools_out, [["read"]])
        prompt = prompt_out[0]
        self.assertIn("This message is a status question", prompt)
        self.assertIn("Read .aid/ai-team.json", prompt)
        self.assertIn("Do not glob the repo", prompt)
        self.assertIn("Do not read agents/profiles", prompt)
        self.assertIn("Live chart state:", prompt)
        self.assertNotIn("file tools and shell tools", prompt)
        built = build_prompt("who is working?", "chat", [], {"id": "aid", "name": "A.I.D"}, "ai-team")
        self.assertIn("answer from that file plus the live chart state", built)
        edit = build_prompt("connect Adept and Functional Specs", "chat", [], {"id": "aid", "name": "A.I.D"}, "ai-team")
        self.assertNotIn("This message is a status question", edit)
        self.assertIn("file tools and shell tools", edit)

    def test_ai_team_description_rewrite_may_write_the_leader_profile(self):
        rewrite = build_prompt(
            "rewrite A.I.D description",
            "chat",
            [],
            {"id": "aid", "name": "A.I.D"},
            "ai-team",
        )
        self.assertNotIn("This message is a status question", rewrite)
        self.assertIn("leader profile rewrite", rewrite)
        self.assertIn(".aid/agents/<id>.json", rewrite)
        self.assertIn("coreObjective", rewrite)
        self.assertIn("instructions.org", rewrite)
        self.assertIn("instructions.orgCustom", rewrite)
        self.assertIn("instructions.project", rewrite)
        self.assertIn("instructions.team", rewrite)
        self.assertIn("save_project_profile", rewrite)
        self.assertIn("Do not write agents/profiles/", rewrite)
        self.assertIn("name the profile file that changed", rewrite)
        self.assertIn("file tools and shell tools", rewrite)
        self.assertNotIn("Do not write files", rewrite)
        self.assertEqual(
            chat_file_tools("chat", "rewrite A.I.D description", "ai-team"),
            ("read", "grep", "glob", "ls", "edit", "shell"),
        )
        status = build_prompt("what is A.I.D up to?", "chat", [], {"id": "aid", "name": "A.I.D"}, "ai-team")
        self.assertIn("This message is a status question", status)
        self.assertIn("Do not write any file", status)
        self.assertNotIn("leader profile rewrite", status)
        mixed = build_prompt(
            "rewrite what A.I.D is up to in the description",
            "chat",
            [],
            {"id": "aid", "name": "A.I.D"},
            "ai-team",
        )
        self.assertNotIn("This message is a status question", mixed)
        self.assertIn("leader profile rewrite", mixed)
        hierarchy = build_prompt(
            "rewrite A.I.D description",
            "chat",
            [],
            {"id": "aid", "name": "A.I.D"},
            "hierarchy",
        )
        self.assertIn("Write only .aid/hierarchy.json", hierarchy)
        self.assertNotIn("leader profile rewrite", hierarchy)

    def test_plan_chat_uses_read_tools_and_does_not_write_graphs(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        tools_out, prompt_out, mode_out, model_out = [], [], [], []
        create = self._cursor_agent("1. Read the chart files.", tools_out, prompt_out, mode_out, model_out)
        with patch("cursor_sdk.Agent.create", side_effect=create):
            chat = self.client.post("/api/chat", json={
                "message": "connect Adept and Functional Specs",
                "mode": "plan",
                "agentId": "aid",
                "openPanel": "ai-team",
            })
        self.assertEqual(chat.status_code, 200)
        self.assertEqual(tools_out, [["read", "grep", "glob", "ls"]])
        self.assertEqual(mode_out, ["plan"])
        self.assertFalse(chat.json()["workspace"]["wrote"])
        self.assertEqual(chat.json()["workspace"]["graphs"]["digital-twin"]["nodes"], [])

    def test_default_model_omits_cursor_model(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        tools_out, prompt_out, mode_out, model_out = [], [], [], []
        create = self._cursor_agent("Default model reply", tools_out, prompt_out, mode_out, model_out)
        with patch("cursor_sdk.Agent.create", side_effect=create):
            reply = complete_chat("hi", "chat", [], {"id": "aid", "name": "A.I.D", "model": "inherit-parent"}, "default")
        self.assertEqual(reply["adapter"], "cursor-sdk")
        self.assertTrue(model_out[0])

    def test_chat_stream_emits_text_and_tool_events(self):
        os.environ["CURSOR_API_KEY"] = "test-key"
        result = type("RunResult", (), {"result": "Connected.", "status": "finished", "error_message": None})()
        tool = type("Tool", (), {"type": "tool_call", "name": "edit", "status": "running", "args": {"path": ".aid/ai-team.json"}})()
        block = type("Block", (), {"text": "Connected."})()
        message = type("Msg", (), {"type": "assistant", "message": type("Body", (), {"content": [block]})()})()

        class FakeRun:
            def stream(self_inner):
                yield tool
                yield message

            def wait(self_inner):
                return result

            def cancel(self_inner):
                return None

        class FakeAgent:
            def send(self_inner, prompt):
                return FakeRun()

            def close(self_inner):
                return None

        with patch("cursor_sdk.Agent.create", return_value=FakeAgent()):
            started = self.client.post("/api/chat/runs", json={
                "message": "connect Adept and Functional Specs",
                "mode": "chat",
                "agentId": "aid",
                "openPanel": "ai-team",
            })
            self.assertEqual(started.status_code, 200)
            run_id = started.json()["id"]
            events = self.client.get("/api/chat/runs/%s/events" % run_id)
        self.assertEqual(events.status_code, 200)
        body = events.text
        self.assertIn('"type": "tool"', body)
        self.assertIn(".aid/ai-team.json", body)
        self.assertIn("Connected.", body)
        self.assertIn('"type": "done"', body)


if __name__ == "__main__":
    unittest.main()
