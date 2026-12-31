from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from aid_ui.chat_run import adopt_cwd_profiles, finish_run, seed_cwd_profiles, snapshot_profile_dir
from aid_ui.paths import project_agents_dir
from aid_ui.runtime import chat_file_tools


class ChatProfileWriteTests(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.cwd = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.home.name
        self.root_patch = patch("aid_ui.chat_run.local_repo_root", return_value=Path(self.cwd.name))
        self.root_patch.start()

    def tearDown(self):
        self.root_patch.stop()
        self.home.cleanup()
        self.cwd.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_rewrite_keeps_full_tools_and_status_stays_read_only(self):
        self.assertEqual(
            chat_file_tools("chat", "rewrite A.I.D description", "ai-team"),
            ("read", "grep", "glob", "ls", "edit", "shell"),
        )
        self.assertEqual(chat_file_tools("chat", "what is A.I.D up to?", "ai-team"), ("read",))

    def test_cwd_profile_write_lands_in_aid_home(self):
        home_agents = Path(self.home.name) / "agents"
        home_agents.mkdir()
        (home_agents / "aid.json").write_text('{"coreObjective": "Lead."}\n', encoding="utf-8")
        seed_cwd_profiles()
        cwd_file = Path(self.cwd.name) / ".aid" / "agents" / "aid.json"
        self.assertEqual(cwd_file.read_text(encoding="utf-8"), '{"coreObjective": "Lead."}\n')
        cwd_file.write_text('{"coreObjective": "Lead the rewrite."}\n', encoding="utf-8")
        adopt_cwd_profiles()
        saved = (project_agents_dir() / "aid.json").read_text(encoding="utf-8")
        self.assertEqual(saved, '{"coreObjective": "Lead the rewrite."}\n')

    def test_chat_finish_keeps_profile_write_and_plan_restores_it(self):
        home_agents = Path(self.home.name) / "agents"
        home_agents.mkdir()
        original = '{"coreObjective": "Lead."}\n'
        (home_agents / "aid.json").write_text(original, encoding="utf-8")
        seed_cwd_profiles()
        cwd_file = Path(self.cwd.name) / ".aid" / "agents" / "aid.json"
        chat_state = {
            "openPanel": "none",
            "mode": "chat",
            "snap": {},
            "cwdSnap": None,
            "profileSnap": snapshot_profile_dir(home_agents),
            "cwdProfileSnap": snapshot_profile_dir(Path(self.cwd.name) / ".aid" / "agents"),
            "message": "rewrite A.I.D description",
            "engineerId": "aid",
            "adapter": "stub",
            "repoStamp": {},
        }
        cwd_file.write_text('{"coreObjective": "Lead the rewrite."}\n', encoding="utf-8")
        finish_run(chat_state, "Wrote .aid/agents/aid.json")
        self.assertEqual(
            (home_agents / "aid.json").read_text(encoding="utf-8"),
            '{"coreObjective": "Lead the rewrite."}\n',
        )
        cwd_file.write_text('{"coreObjective": "Plan only."}\n', encoding="utf-8")
        plan_state = dict(chat_state)
        plan_state["mode"] = "plan"
        plan_state["profileSnap"] = {"aid.json": b'{"coreObjective": "Lead the rewrite."}\n'}
        plan_state["cwdProfileSnap"] = {"aid.json": b'{"coreObjective": "Lead the rewrite."}\n'}
        finish_run(plan_state, "Plan")
        self.assertEqual(
            (home_agents / "aid.json").read_text(encoding="utf-8"),
            '{"coreObjective": "Lead the rewrite."}\n',
        )
        self.assertEqual(cwd_file.read_text(encoding="utf-8"), '{"coreObjective": "Lead the rewrite."}\n')


if __name__ == "__main__":
    unittest.main()
