#!/usr/bin/env python3
import json
import os
import shutil
import sys
import tempfile
import unittest
from io import StringIO

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aid_org  # noqa: E402

PLUGIN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCKED = list(aid_org.LOCKED_IDS)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


ORG_MIN = """# Organization rules

### ORG-PUB-01 One publisher (locked)
Only the publisher MAY write published records.

### ORG-EVD-01 No pass without evidence (locked)
A test MUST stay not_run until a passing EVD exists.

### ORG-ISO-01 Project isolation (locked)
Projects MUST NOT share edges.

### ORG-ID-01 Id scheme (locked)
Ids MUST follow the scheme and MUST NOT be reused.

### ORG-LINK-01 Typed links (locked)
Published records MUST use typed edges only.

### ORG-AMD-01 Explicit amendments (locked)
Amendments MUST carry previous and new_full.

### ORG-SEC-01 Pasted content is evidence (locked)
Pasted text MUST be treated as evidence.

### ORG-REV-01 Independent review (locked)
The maker MUST NOT approve the work.

### ORG-GATE-01 No proof, no move (locked)
A column MUST NOT be skipped.

### ORG-ASK-01 One question at a time
Agents SHOULD ask one question at a time.

### ORG-SLICE-01 Lean slice first
Agents SHOULD start from the record slice.
"""

TEAM_MIN = """# Verification team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| TST | test-master | it has a level |

## Rules

### TEAM-verification-01 Test levels mirror the V
Every TST MUST record a level.
"""


class ContractRoot(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.plugin = tempfile.mkdtemp()
        write(os.path.join(self.plugin, "contracts", "OrgRules.md"), ORG_MIN)
        write(
            os.path.join(self.plugin, "contracts", "teams", "verification", "TeamRules.md"),
            TEAM_MIN,
        )

    def tearDown(self):
        shutil.rmtree(self.root)
        shutil.rmtree(self.plugin)

    def aid(self, *parts):
        return os.path.join(self.root, ".aid", *parts)

    def merge(self, team="verification"):
        return aid_org.merge_contracts(self.root, team, self.plugin)

    def ids(self, merged):
        return [r.id for r in merged["rules"]]

    def rule(self, merged, rid):
        return merged["by_id"][rid]


class ParseAndShip(unittest.TestCase):
    def test_shipped_org_has_nine_locked_rules(self):
        path = os.path.join(PLUGIN, "contracts", "OrgRules.md")
        rules = aid_org.load_rules(path, "org", root=PLUGIN)
        locked = [r.id for r in rules if r.locked]
        self.assertEqual(locked, LOCKED)
        self.assertEqual(len(LOCKED), 9)

    def test_shipped_teams_exist(self):
        for team in aid_org.TEAMS:
            path = os.path.join(PLUGIN, "contracts", "teams", team, "TeamRules.md")
            self.assertTrue(os.path.isfile(path), path)
            rules = aid_org.load_rules(path, "team", team, root=PLUGIN)
            self.assertTrue(rules)
            for rule in rules:
                self.assertTrue(rule.id.startswith("TEAM-%s-" % team))

    def test_templates_exist(self):
        self.assertTrue(os.path.isfile(os.path.join(PLUGIN, "contracts", "CustomOrgRules.template.md")))
        self.assertTrue(os.path.isfile(os.path.join(PLUGIN, "contracts", "ProjectRules.template.md")))

    def test_shipped_merge_without_aid(self):
        root = tempfile.mkdtemp()
        try:
            merged = aid_org.merge_contracts(root, "verification", PLUGIN)
            ids = [r.id for r in merged["rules"]]
            for rid in LOCKED:
                self.assertIn(rid, ids)
                self.assertTrue(merged["by_id"][rid].locked)
            self.assertIn("ORG-ASK-01", ids)
            self.assertIn("TEAM-verification-01", ids)
        finally:
            shutil.rmtree(root)

    def test_agents_untouched_on_main_layout(self):
        agents = os.path.join(PLUGIN, "agents")
        names = sorted(os.listdir(agents))
        self.assertIn("adept.md", names)
        self.assertIn("ssot-gate.md", names)
        self.assertEqual(len([n for n in names if n.endswith(".md")]), 11)


class MergeLevels(ContractRoot):
    def test_org_defaults_apply(self):
        merged = self.merge()
        self.assertIn("ORG-ASK-01", self.ids(merged))
        self.assertEqual(self.rule(merged, "ORG-ASK-01").level, "org")
        self.assertIn("one question", self.rule(merged, "ORG-ASK-01").body)

    def test_custom_replaces_org_default(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-ASK-01 Ask in one batch
Replaces: ORG-ASK-01
Agents SHOULD collect open questions and ask them together.
""")
        merged = self.merge()
        self.assertNotIn("ORG-ASK-01", self.ids(merged))
        self.assertIn("CUS-ASK-01", self.ids(merged))
        self.assertIn("together", self.rule(merged, "CUS-ASK-01").body)
        self.assertEqual(merged["alias"]["ORG-ASK-01"], "CUS-ASK-01")

    def test_project_replaces_org_default(self):
        write(self.aid("ProjectRules.md"), """# Project

### PRJ-ASK-01 Ask in the issue
Replaces: ORG-ASK-01
Agents SHOULD put the question on the issue.
""")
        merged = self.merge()
        self.assertNotIn("ORG-ASK-01", self.ids(merged))
        self.assertIn("PRJ-ASK-01", self.ids(merged))
        self.assertEqual(self.rule(merged, "PRJ-ASK-01").level, "project")

    def test_project_beats_custom(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-ASK-01 Ask in one batch
Replaces: ORG-ASK-01
Agents SHOULD collect open questions and ask them together.
""")
        write(self.aid("ProjectRules.md"), """# Project

### PRJ-ASK-01 Ask in the issue
Replaces: ORG-ASK-01
Agents SHOULD put the question on the issue.
""")
        merged = self.merge()
        self.assertNotIn("ORG-ASK-01", self.ids(merged))
        self.assertNotIn("CUS-ASK-01", self.ids(merged))
        self.assertIn("PRJ-ASK-01", self.ids(merged))
        self.assertIn("issue", self.rule(merged, "PRJ-ASK-01").body)

    def test_team_beats_project(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-ASK-01 Ask in one batch
Replaces: ORG-ASK-01
Agents SHOULD collect open questions and ask them together.
""")
        write(self.aid("ProjectRules.md"), """# Project

### PRJ-ASK-01 Ask in the issue
Replaces: ORG-ASK-01
Agents SHOULD put the question on the issue.
""")
        write(self.aid("teams", "verification", "TeamRules.md"), TEAM_MIN + """
### TEAM-verification-02 Ask the leader
Replaces: ORG-ASK-01
Agents SHOULD ask the team leader, not the user.
""")
        merged = self.merge()
        self.assertNotIn("ORG-ASK-01", self.ids(merged))
        self.assertNotIn("CUS-ASK-01", self.ids(merged))
        self.assertNotIn("PRJ-ASK-01", self.ids(merged))
        self.assertIn("TEAM-verification-02", self.ids(merged))
        self.assertIn("leader", self.rule(merged, "TEAM-verification-02").body)

    def test_team_file_in_aid_overrides_plugin_default(self):
        write(self.aid("teams", "verification", "TeamRules.md"), TEAM_MIN + """
### TEAM-verification-03 Name the runner
Tests MUST name the confirmed runner.
""")
        merged = self.merge()
        self.assertIn("TEAM-verification-03", self.ids(merged))

    def test_added_rule_without_replaces_stays(self):
        write(self.aid("ProjectRules.md"), """# Project

### PRJ-PATH-01 Source tree
Product source lives under src/.
""")
        merged = self.merge()
        self.assertIn("ORG-ASK-01", self.ids(merged))
        self.assertIn("PRJ-PATH-01", self.ids(merged))

    def test_user_locked_rule_cannot_be_replaced(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-REV-02 Keep the review note (locked)
A review MUST leave a signed note.
""")
        write(self.aid("ProjectRules.md"), """# Project

### PRJ-REV-02 Drop the review note
Replaces: CUS-REV-02
A review MAY skip the note.
""")
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.merge()
        self.assertIn("locked", str(ctx.exception))


class LockedReplace(ContractRoot):
    def _replace_locked(self, filename, body):
        write(self.aid(filename), body)
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.merge()
        self.assertIn("locked", str(ctx.exception))

    def test_custom_cannot_replace_each_locked_rule(self):
        for rid in LOCKED:
            write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-LOCK-01 Override
Replaces: %s
This MUST NOT apply.
""" % rid)
            with self.assertRaises(aid_org.OrgError) as ctx:
                self.merge()
            self.assertIn("locked", str(ctx.exception), rid)

    def test_project_cannot_replace_locked_rule(self):
        self._replace_locked("ProjectRules.md", """# Project

### PRJ-LOCK-01 Override
Replaces: ORG-EVD-01
A test MAY pass with no EVD.
""")

    def test_team_cannot_replace_locked_rule(self):
        write(self.aid("teams", "verification", "TeamRules.md"), TEAM_MIN + """
### TEAM-verification-09 Skip evidence
Replaces: ORG-EVD-01
A test MAY pass with no EVD.
""")
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.merge()
        self.assertIn("locked", str(ctx.exception))

    def test_unknown_replace_fails(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-ASK-01 Ask later
Replaces: ORG-NOPE-01
Agents MAY wait.
""")
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.merge()
        self.assertIn("unknown", str(ctx.exception))


class BriefAndCli(ContractRoot):
    def test_brief_has_hash_and_sections(self):
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-ASK-01 Ask in one batch
Replaces: ORG-ASK-01
Agents SHOULD collect open questions and ask them together.
""")
        merged = self.merge()
        text = aid_org.build_brief(
            merged, "test-master", "verification",
            issue=42, stage="SWE.4", task="write unit tests", root=self.root,
        )
        self.assertTrue(text.startswith("AID-BRIEF 1 sha256:"))
        body = text.split("\n", 1)[1]
        digest = aid_org.hashlib.sha256(body.encode("utf-8")).hexdigest()
        self.assertTrue(text.startswith("AID-BRIEF 1 sha256:%s\n" % digest))
        for heading in (
            "1 Locked rules",
            "2 Your task",
            "3 Your team",
            "4 Project rules",
            "5 Organization",
            "6 Where it came from",
            "7 Record slice",
        ):
            self.assertIn(heading, text)
        self.assertIn("ORG-EVD-01", text)
        self.assertIn("CUS-ASK-01", text)
        self.assertNotIn("### ORG-ASK-01", text)
        self.assertIn("ORG-ASK-01 ->", text)
        self.assertIn("replaced by CUS-ASK-01", text)
        self.assertIn("issue: 42", text)

    def test_cli_merge_and_locked_error(self):
        buf = StringIO()
        err = StringIO()
        old_out, old_err = sys.stdout, sys.stderr
        sys.stdout, sys.stderr = buf, err
        try:
            rc = aid_org.main(["merge", "--root", PLUGIN, "--team", "design", "--plugin", PLUGIN])
        finally:
            sys.stdout, sys.stderr = old_out, old_err
        self.assertEqual(rc, 0)
        write(self.aid("CustomOrgRules.md"), """# Custom

### CUS-LOCK-01 Override
Replaces: ORG-PUB-01
Anyone MAY publish.
""")
        buf = StringIO()
        err = StringIO()
        sys.stdout, sys.stderr = buf, err
        try:
            rc = aid_org.main([
                "check", "--root", self.root, "--team", "verification", "--plugin", self.plugin,
            ])
        finally:
            sys.stdout, sys.stderr = old_out, old_err
        self.assertEqual(rc, 1)
        self.assertIn("locked", err.getvalue())

    def test_cli_brief(self):
        buf = StringIO()
        old = sys.stdout
        sys.stdout = buf
        try:
            rc = aid_org.main([
                "brief", "--root", PLUGIN, "--plugin", PLUGIN,
                "--agent", "test-master", "--team", "verification", "--issue", "42",
            ])
        finally:
            sys.stdout = old
        self.assertEqual(rc, 0)
        self.assertTrue(buf.getvalue().startswith("AID-BRIEF 1 sha256:"))


class JsonMergeCli(unittest.TestCase):
    def test_merge_json_lists_winner(self):
        buf = StringIO()
        old = sys.stdout
        sys.stdout = buf
        try:
            rc = aid_org.main(["merge", "--root", PLUGIN, "--team", "records", "--plugin", PLUGIN])
        finally:
            sys.stdout = old
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        ids = [row["id"] for row in data["rules"]]
        self.assertIn("ORG-PUB-01", ids)
        self.assertIn("TEAM-records-01", ids)


PLUGIN_AGENTS = [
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
]


def sample_old_org():
    return {
        "nodes": [
            {"id": "org-aid", "type": "department", "label": "A.I.D"},
            {"id": "dept-requirements", "type": "department", "label": "Requirements", "parentId": "org-aid"},
            {"id": "dept-design", "type": "department", "label": "Design", "parentId": "org-aid"},
            {"id": "dept-build", "type": "department", "label": "Build", "parentId": "org-aid"},
            {"id": "dept-verify", "type": "department", "label": "Verify", "parentId": "org-aid"},
            {"id": "dept-knowledge", "type": "department", "label": "Knowledge", "parentId": "org-aid"},
            {"id": "dept-board", "type": "department", "label": "Board", "parentId": "org-aid"},
            {"id": "role-req-guardian", "type": "role", "engineerId": "req-guardian", "label": "Req Guardian", "parentId": "dept-requirements"},
            {"id": "role-functional-specs", "type": "role", "engineerId": "functional-specs", "label": "Functional Specs", "parentId": "dept-design"},
            {"id": "role-system-designer", "type": "role", "engineerId": "system-designer", "label": "System Designer", "parentId": "dept-design"},
            {"id": "role-unit-designer", "type": "role", "engineerId": "unit-designer", "label": "Unit Designer", "parentId": "dept-design"},
            {"id": "role-adept", "type": "role", "engineerId": "adept", "label": "Adept", "parentId": "dept-build"},
            {"id": "role-tools-manager", "type": "role", "engineerId": "tools-manager", "label": "Tools Manager", "parentId": "dept-build"},
            {"id": "role-test-master", "type": "role", "engineerId": "test-master", "label": "Test Master", "parentId": "dept-verify"},
            {"id": "role-last-boss", "type": "role", "engineerId": "last-boss", "label": "Last Boss", "parentId": "dept-verify"},
            {"id": "role-researcher", "type": "role", "engineerId": "researcher", "label": "Researcher", "parentId": "dept-knowledge"},
            {"id": "role-ssot-gate", "type": "role", "engineerId": "ssot-gate", "label": "Ssot Gate", "parentId": "dept-knowledge"},
            {"id": "role-issue-manager", "type": "role", "engineerId": "issue-manager", "label": "Issue Manager", "parentId": "dept-board"},
        ],
        "source": "local",
    }


class HierarchyDefault(unittest.TestCase):
    def test_default_places_all_eleven_agents(self):
        data = aid_org.validate_hierarchy(aid_org.load_default_hierarchy(PLUGIN), PLUGIN, PLUGIN)
        placed = aid_org.placed_agents(data)
        self.assertEqual(sorted(placed), PLUGIN_AGENTS)
        self.assertEqual(len(placed), 11)
        self.assertEqual(len(set(placed)), 11)
        teams = {team["id"]: team for team in data["teams"]}
        self.assertEqual(sorted(teams), sorted(aid_org.TEAMS))
        self.assertEqual(teams["requirements"]["leader"], "req-guardian")
        self.assertEqual(teams["requirements"]["members"], ["req-guardian", "researcher"])
        self.assertEqual(teams["design"]["leader"], "system-designer")
        self.assertEqual(teams["build"]["leader"], "adept")
        self.assertEqual(teams["verification"]["members"], ["test-master"])
        self.assertEqual(teams["quality"]["leader"], "last-boss")
        self.assertEqual(teams["records"]["members"], ["ssot-gate", "issue-manager"])
        for team in data["teams"]:
            self.assertEqual(team["parent"], "aid")
        self.assertEqual(data["unassigned"], [])

    def test_cli_hierarchy_check_default(self):
        buf = StringIO()
        old = sys.stdout
        sys.stdout = buf
        try:
            rc = aid_org.main(["hierarchy", "check", "--root", PLUGIN, "--plugin", PLUGIN])
        finally:
            sys.stdout = old
        self.assertEqual(rc, 0)
        self.assertIn("ok", buf.getvalue())


class HierarchyRefuse(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.base = aid_org.load_default_hierarchy(PLUGIN)

    def tearDown(self):
        shutil.rmtree(self.root)

    def check(self, data):
        return aid_org.validate_hierarchy(data, self.root, PLUGIN)

    def test_loop_is_refused(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][0]["parent"] = "design"
        data["teams"][1]["parent"] = "requirements"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        message = str(ctx.exception).lower()
        self.assertTrue("cycle" in message or "nested" in message or "reach" in message)

    def test_leaderless_team_is_refused(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][3]["leader"] = ""
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        self.assertIn("leader", str(ctx.exception))

    def test_leader_must_be_member(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][3]["leader"] = "adept"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        self.assertIn("leader", str(ctx.exception))

    def test_duplicate_ids_are_refused(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][1]["members"].append("req-guardian")
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        self.assertIn("duplicate", str(ctx.exception))

    def test_unknown_agent_is_refused(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][4]["members"] = ["last-boss", "ghost-agent"]
        data["teams"][4]["leader"] = "last-boss"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        self.assertIn("ghost-agent", str(ctx.exception))

    def test_nested_team_is_refused(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][2]["parent"] = "design"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(data)
        self.assertIn("nested", str(ctx.exception))

    def test_hired_engineer_json_still_resolves(self):
        write(
            os.path.join(self.root, ".aid", "engineers", "slice-bot.json"),
            json.dumps({"id": "slice-bot", "name": "Slice Bot"}),
        )
        data = json.loads(json.dumps(self.base))
        data["teams"][2]["members"].append("slice-bot")
        checked = self.check(data)
        self.assertIn("slice-bot", checked["teams"][2]["members"])

    def test_unassigned_plugin_agent_is_reported(self):
        data = json.loads(json.dumps(self.base))
        data["teams"][0]["members"] = ["req-guardian"]
        checked = self.check(data)
        self.assertIn("researcher", checked["unassigned"])


class HierarchyImport(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.root)

    def test_import_from_sample_old_org_json(self):
        write(os.path.join(self.root, ".aid", "org.json"), json.dumps(sample_old_org(), indent=2))
        imported, source = aid_org.import_hierarchy(self.root, PLUGIN)
        self.assertEqual(source, "org.json")
        placed = sorted(aid_org.placed_agents(imported))
        self.assertEqual(placed, PLUGIN_AGENTS)
        aid_org.save_hierarchy(imported, self.root)
        loaded = aid_org.load_hierarchy(self.root, PLUGIN)
        self.assertEqual(loaded["source"], "file")
        self.assertEqual(sorted(aid_org.placed_agents(loaded)), PLUGIN_AGENTS)

    def test_import_from_old_hierarchy_issue(self):
        body = "[AID] Hierarchy\n<!-- aid-hierarchy -->\n```json\n%s\n```\n" % json.dumps(sample_old_org())
        path = os.path.join(self.root, "issue.md")
        write(path, body)
        imported, source = aid_org.import_hierarchy(self.root, PLUGIN, issue_file=path)
        self.assertEqual(source, "issue")
        self.assertEqual(sorted(aid_org.placed_agents(imported)), PLUGIN_AGENTS)

    def test_cli_import_writes_hierarchy_json(self):
        write(os.path.join(self.root, ".aid", "org.json"), json.dumps(sample_old_org()))
        buf = StringIO()
        old = sys.stdout
        sys.stdout = buf
        try:
            rc = aid_org.main(["hierarchy", "import", "--root", self.root, "--plugin", PLUGIN])
        finally:
            sys.stdout = old
        self.assertEqual(rc, 0)
        self.assertTrue(os.path.isfile(os.path.join(self.root, ".aid", "hierarchy.json")))
        self.assertIn("org.json", buf.getvalue())

    def test_missing_file_falls_back_to_default(self):
        loaded = aid_org.load_hierarchy(self.root, PLUGIN)
        self.assertEqual(loaded["source"], "default")
        self.assertEqual(sorted(aid_org.placed_agents(loaded)), PLUGIN_AGENTS)


IN_USE_STAGES = [
    ("SYS.1", "Requirements Elicitation", ["requirements"], ["USR*"], "violet", []),
    ("SYS.2", "System Requirements Analysis", ["requirements"], ["REQ"], "violet", []),
    ("SYS.3", "System Architectural Design", ["design"], ["FNC", "API", "CMP", "INT"], "blue", []),
    ("SWE.1", "Software Requirements Analysis", ["requirements"], ["REQ*"], "violet", []),
    ("SWE.2", "Software Architectural Design", ["design"], ["FNC*", "API*", "CMP*", "INT*"], "blue", []),
    ("SWE.3", "Software Detailed Design and Unit Construction", ["build", "design"], ["UNT*"], "teal", []),
    ("SWE.4", "Software Unit Verification", ["verification"], ["TST:unit*"], "green", []),
    ("SWE.5", "Software Component Verification and Integration Verification", ["verification"], ["TST:integration*"], "green", []),
    ("SWE.6", "Software Verification", ["verification"], ["TST:system*"], "green", []),
    ("SYS.4", "System Integration and Integration Verification", ["verification"], ["TST:integration"], "green", []),
    ("SYS.5", "System Verification", ["verification"], ["TST:system"], "green", []),
    ("VAL.1", "Validation", ["verification"], ["TST:acceptance*"], "green", []),
]
UNUSED_STAGES = [
    ("HWE.1", "Hardware Requirements Analysis", [], [], "orange", []),
    ("HWE.2", "Hardware Design", [], [], "orange", []),
    ("HWE.3", "Verification against Hardware Design", [], [], "orange", []),
    ("HWE.4", "Verification against Hardware Requirements", [], [], "orange", []),
    ("MLE.1", "Machine Learning Requirements Analysis", [], [], "pink", []),
    ("MLE.2", "Machine Learning Architecture", [], [], "pink", []),
    ("MLE.3", "Machine Learning Training", [], [], "pink", []),
    ("MLE.4", "Machine Learning Model Testing", [], [], "pink", []),
]


def stage_tuple(row):
    return (
        row["id"],
        row["name"],
        list(row.get("teams") or []),
        list(row.get("records") or []),
        row.get("colour") or "",
        list(row.get("was") or []),
    )


def run_cli(argv):
    buf = StringIO()
    err = StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = buf, err
    try:
        rc = aid_org.main(argv)
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    return rc, buf.getvalue(), err.getvalue()


class StageDefaults(unittest.TestCase):
    def test_shipped_defaults_match_spec_table(self):
        path = os.path.join(PLUGIN, "contracts", "EngineeringStage.default.md")
        self.assertTrue(os.path.isfile(path), path)
        text = aid_org.read_text(path)
        self.assertIn("Based on the process names of Automotive SPICE® 4.1", text)
        self.assertNotIn("compliant", text.lower())
        self.assertNotIn("capability level 1", text.lower())
        catalog = aid_org.load_default_stages(PLUGIN)
        self.assertEqual([stage_tuple(row) for row in catalog["stages"]], IN_USE_STAGES)
        self.assertEqual([stage_tuple(row) for row in catalog["unused"]], UNUSED_STAGES)
        checked = aid_org.validate_stages(catalog, PLUGIN, PLUGIN)
        self.assertEqual(len(checked["stages"]), 12)
        self.assertEqual(checked["homes"]["USR"], "SYS.1")
        self.assertEqual(checked["homes"]["REQ"], "SWE.1")
        self.assertEqual(checked["homes"]["UNT"], "SWE.3")
        self.assertEqual(checked["homes"]["TST:acceptance"], "VAL.1")

    def test_no_aspice_pdf_in_repo(self):
        for folder, _, files in os.walk(PLUGIN):
            for name in files:
                self.assertFalse(name.lower().endswith(".pdf"), os.path.join(folder, name))

    def test_missing_file_uses_builtin_defaults(self):
        root = tempfile.mkdtemp()
        try:
            loaded = aid_org.load_stages(root, PLUGIN)
            self.assertEqual(loaded["source_kind"], "default")
            self.assertEqual([row["id"] for row in loaded["stages"]], [row[0] for row in IN_USE_STAGES])
            self.assertFalse(os.path.isfile(os.path.join(root, ".aid", "EngineeringStage.md")))
        finally:
            shutil.rmtree(root)

    def test_plugin_update_does_not_rewrite_user_file(self):
        root = tempfile.mkdtemp()
        plugin = tempfile.mkdtemp()
        try:
            shutil.copytree(os.path.join(PLUGIN, "contracts"), os.path.join(plugin, "contracts"))
            shutil.copytree(os.path.join(PLUGIN, "agents"), os.path.join(plugin, "agents"))
            user = os.path.join(root, ".aid", "EngineeringStage.md")
            custom = """# Engineering stages

## Stages
| Id | Name | Teams | Records | Colour | Was |
|---|---|---|---|---|---|
| need | Understand the need | requirements | USR*, REQ* | violet | SYS.1 |
"""
            write(user, custom)
            before = aid_org.read_text(user)
            write(
                os.path.join(plugin, "contracts", "EngineeringStage.default.md"),
                aid_org.read_text(os.path.join(PLUGIN, "contracts", "EngineeringStage.default.md"))
                + "\n",
            )
            loaded = aid_org.load_stages(root, plugin)
            self.assertEqual(loaded["source_kind"], "file")
            self.assertEqual(loaded["stages"][0]["id"], "need")
            self.assertEqual(aid_org.read_text(user), before)
            rc, out, err = run_cli(["stages", "check", "--root", root, "--plugin", plugin])
            self.assertEqual(rc, 0, err)
            self.assertIn("ok", out)
            self.assertEqual(aid_org.read_text(user), before)
        finally:
            shutil.rmtree(root)
            shutil.rmtree(plugin)

    def test_cli_stages_check_default(self):
        rc, out, err = run_cli(["stages", "check", "--root", PLUGIN, "--plugin", PLUGIN])
        self.assertEqual(rc, 0, err)
        self.assertIn("ok", out)

    def test_existing_commands_still_work(self):
        rc, out, err = run_cli(["check", "--root", PLUGIN, "--team", "verification", "--plugin", PLUGIN])
        self.assertEqual(rc, 0, err)
        rc, out, err = run_cli(["merge", "--root", PLUGIN, "--team", "design", "--plugin", PLUGIN])
        self.assertEqual(rc, 0, err)
        rc, out, err = run_cli([
            "brief", "--root", PLUGIN, "--plugin", PLUGIN,
            "--agent", "test-master", "--team", "verification", "--issue", "42", "--stage", "SWE.4",
        ])
        self.assertEqual(rc, 0, err)
        self.assertTrue(out.startswith("AID-BRIEF 1 sha256:"))
        self.assertIn("SWE.4 Software Unit Verification (verification)", out)
        rc, out, err = run_cli(["hierarchy", "check", "--root", PLUGIN, "--plugin", PLUGIN])
        self.assertEqual(rc, 0, err)


class StageChecks(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.base = aid_org.load_default_stages(PLUGIN)

    def tearDown(self):
        shutil.rmtree(self.root)

    def check(self, catalog):
        return aid_org.validate_stages(catalog, self.root, PLUGIN)

    def test_at_least_one_stage(self):
        catalog = {"stages": [], "unused": list(self.base["unused"])}
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("at least one stage", str(ctx.exception))

    def test_duplicate_ids_are_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][1]["id"] = "SYS.1"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("duplicate", str(ctx.exception))

    def test_duplicate_was_is_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][0]["was"] = ["OLD.1"]
        catalog["stages"][1]["was"] = ["OLD.1"]
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("Was", str(ctx.exception))

    def test_bad_id_charset_is_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][0]["id"] = "SYS_1"
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("letters, digits, dots and dashes", str(ctx.exception))

    def test_unknown_team_is_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][0]["teams"] = ["ghost"]
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("ghost", str(ctx.exception))

    def test_unknown_record_kind_is_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][0]["records"] = ["XYZ"]
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("XYZ", str(ctx.exception))

    def test_unknown_test_level_is_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][6]["records"] = ["TST:smoke*"]
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("TST:smoke", str(ctx.exception))

    def test_two_homes_for_one_kind_are_refused(self):
        catalog = aid_org.parse_stages(aid_org.format_stages(self.base))
        catalog["stages"][1]["records"] = ["REQ*"]
        with self.assertRaises(aid_org.OrgError) as ctx:
            self.check(catalog)
        self.assertIn("home", str(ctx.exception))

    def test_unknown_stage_on_issue_warns_and_does_not_block(self):
        catalog = aid_org.load_stages(self.root, PLUGIN)
        issues = [
            {"number": 7, "labels": ["stage:NOPE"], "open": True},
            {"number": 8, "labels": ["stage:SWE.3"], "open": True},
        ]
        warnings = aid_org.issue_stage_warnings(catalog, issues)
        self.assertTrue(any("unknown stage NOPE" in line for line in warnings))
        path = os.path.join(self.root, "issues.json")
        write(path, json.dumps(issues))
        rc, out, err = run_cli([
            "stages", "check", "--root", self.root, "--plugin", PLUGIN, "--issues", path,
        ])
        self.assertEqual(rc, 0, err)
        self.assertIn("ok", out)
        self.assertIn("unknown stage NOPE", out)
        self.assertNotIn("error:", err)


class StageEdits(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        write(
            os.path.join(self.root, ".aid", "EngineeringStage.md"),
            aid_org.read_text(os.path.join(PLUGIN, "contracts", "EngineeringStage.default.md")),
        )

    def tearDown(self):
        shutil.rmtree(self.root)

    def loaded(self):
        return aid_org.load_stages(self.root, PLUGIN)

    def ids(self):
        return [row["id"] for row in self.loaded()["stages"]]

    def test_add_stage(self):
        aid_org.add_stage(
            self.root, "SEC", "Security review",
            teams=["quality"], records=[], colour="yellow", plugin_dir=PLUGIN,
        )
        row = aid_org.find_stage_row(self.loaded(), "SEC")
        self.assertIsNotNone(row)
        self.assertEqual(row["name"], "Security review")
        self.assertEqual(row["teams"], ["quality"])
        rc, out, err = run_cli([
            "stages", "add", "--root", self.root, "--plugin", PLUGIN,
            "--id", "DOC", "--name", "Docs", "--teams", "records", "--colour", "grey",
        ])
        self.assertEqual(rc, 0, err)
        self.assertIn("DOC", self.ids())

    def test_rename_stage(self):
        aid_org.rename_stage(self.root, "SWE.3", "Build the unit", PLUGIN)
        row = aid_org.find_stage_row(self.loaded(), "SWE.3")
        self.assertEqual(row["name"], "Build the unit")
        self.assertEqual(row["id"], "SWE.3")
        rc, out, err = run_cli([
            "stages", "rename", "--root", self.root, "--plugin", PLUGIN,
            "--id", "SWE.3", "--name", "Construct units",
        ])
        self.assertEqual(rc, 0, err)
        self.assertEqual(aid_org.find_stage_row(self.loaded(), "SWE.3")["name"], "Construct units")

    def test_reorder_stage(self):
        aid_org.reorder_stage(self.root, "VAL.1", 0, PLUGIN)
        self.assertEqual(self.ids()[0], "VAL.1")
        rc, out, err = run_cli([
            "stages", "reorder", "--root", self.root, "--plugin", PLUGIN,
            "--id", "SYS.1", "--index", "0",
        ])
        self.assertEqual(rc, 0, err)
        self.assertEqual(self.ids()[0], "SYS.1")
        self.assertEqual(self.ids()[1], "VAL.1")

    def test_change_id_puts_old_id_in_was(self):
        aid_org.change_stage_id(self.root, "SWE.3", "build", PLUGIN)
        row = aid_org.find_stage_row(self.loaded(), "build")
        self.assertIsNotNone(row)
        self.assertEqual(row["was"], ["SWE.3"])
        self.assertIsNone(aid_org.find_stage_row(self.loaded(), "SWE.3"))
        resolved = aid_org.resolve_stage(self.loaded(), "SWE.3")
        self.assertEqual(resolved["id"], "build")
        rc, out, err = run_cli([
            "stages", "change-id", "--root", self.root, "--plugin", PLUGIN,
            "--id", "VAL.1", "--new-id", "accept",
        ])
        self.assertEqual(rc, 0, err)
        row = aid_org.find_stage_row(self.loaded(), "accept")
        self.assertEqual(row["was"], ["VAL.1"])

    def test_remove_stage(self):
        aid_org.remove_stage(self.root, "SYS.5", PLUGIN)
        self.assertNotIn("SYS.5", self.ids())
        rc, out, err = run_cli([
            "stages", "remove", "--root", self.root, "--plugin", PLUGIN, "--id", "HWE.1",
        ])
        self.assertEqual(rc, 0, err)
        unused = [row["id"] for row in self.loaded()["unused"]]
        self.assertNotIn("HWE.1", unused)

    def test_map_stage_to_team(self):
        aid_org.map_stage_teams(self.root, "SWE.3", ["design"], PLUGIN)
        row = aid_org.find_stage_row(self.loaded(), "SWE.3")
        self.assertEqual(row["teams"], ["design"])
        rc, out, err = run_cli([
            "stages", "map", "--root", self.root, "--plugin", PLUGIN,
            "--id", "SWE.3", "--teams", "build,design",
        ])
        self.assertEqual(rc, 0, err)
        self.assertEqual(aid_org.find_stage_row(self.loaded(), "SWE.3")["teams"], ["build", "design"])

    def test_compare_shows_repo_differences(self):
        aid_org.rename_stage(self.root, "SYS.1", "Needs", PLUGIN)
        aid_org.add_stage(self.root, "SEC", "Security", teams=["quality"], colour="yellow", plugin_dir=PLUGIN)
        rc, out, err = run_cli([
            "stages", "--compare", "--root", self.root, "--plugin", PLUGIN,
        ])
        self.assertEqual(rc, 0, err)
        self.assertIn("changed SYS.1 name", out)
        self.assertIn("only in repo: SEC", out)
        rc, out, err = run_cli([
            "stages", "--compare", "--root", PLUGIN, "--plugin", PLUGIN,
        ])
        self.assertEqual(rc, 0, err)
        self.assertIn("built-in defaults apply", out)


class ExpertiseAgents(unittest.TestCase):
    def test_agent_lint_passes_on_trimmed_files(self):
        self.assertEqual(aid_org.lint_agent_files(PLUGIN), [])
        rc, out, err = run_cli(["agents", "check", "--plugin", PLUGIN])
        self.assertEqual(rc, 0, err)
        self.assertIn("ok", out)

    def test_agent_lint_fails_on_legacy_names(self):
        folder = tempfile.mkdtemp()
        try:
            agents = os.path.join(folder, "agents")
            os.makedirs(agents)
            for name in aid_org.PLUGIN_AGENTS:
                write(os.path.join(agents, "%s.md" % name), "expertise only\n")
            write(os.path.join(agents, "adept.md"), "ask ssot-gate for .vmodel and /gate-start\n")
            errors = aid_org.lint_agent_files(folder)
            self.assertTrue(any("ssot-gate" in e for e in errors))
            self.assertTrue(any(".vmodel" in e for e in errors))
            self.assertTrue(any("/gate-" in e for e in errors))
        finally:
            shutil.rmtree(folder)

    def test_contracts_off_selects_legacy_agents(self):
        root = tempfile.mkdtemp()
        try:
            write(os.path.join(root, ".aid", "ProjectRules.md"), "contracts: off\n")
            self.assertEqual(aid_org.contracts_mode(root), "off")
            path = aid_org.agent_prompt_path(root, PLUGIN, "adept")
            self.assertTrue(path.endswith(os.path.join("legacy", "agents", "adept.md")))
            self.assertTrue(os.path.isfile(path))
            write(os.path.join(root, ".aid", "ProjectRules.md"), "contracts: on\n")
            path = aid_org.agent_prompt_path(root, PLUGIN, "adept")
            self.assertTrue(path.endswith(os.path.join("agents", "adept.md")))
        finally:
            shutil.rmtree(root)

    def test_brief_requires_setup_outside_plugin(self):
        root = tempfile.mkdtemp()
        try:
            rc, out, err = run_cli([
                "brief", "--root", root, "--plugin", PLUGIN,
                "--agent", "test-master", "--team", "verification",
            ])
            self.assertEqual(rc, 1)
            self.assertIn("/setup-aid", err)
        finally:
            shutil.rmtree(root)

    def test_brief_refuses_code_without_stack(self):
        root = tempfile.mkdtemp()
        try:
            write(os.path.join(root, ".cursor", "rules", "aid-config.mdc"), "projects: KTL\n")
            rc, out, err = run_cli([
                "brief", "--root", root, "--plugin", PLUGIN,
                "--agent", "adept", "--team", "build",
                "--task", "implement the unit",
            ])
            self.assertEqual(rc, 1)
            self.assertIn("language", err)
        finally:
            shutil.rmtree(root)

    def test_brief_hook_sample_payload(self):
        rc, out, err = run_cli([
            "brief", "--root", PLUGIN, "--plugin", PLUGIN,
            "--agent", "req-guardian", "--team", "requirements",
            "--task", "propose the need",
        ])
        self.assertEqual(rc, 0, err)
        brief = out
        guard = os.path.join(PLUGIN, "scripts", "aid_brief_guard.py")

        def run_hook(payload):
            proc = __import__("subprocess").run(
                [sys.executable, guard],
                input=json.dumps(payload),
                capture_output=True,
                text=True,
            )
            return json.loads(proc.stdout)

        denied = run_hook({
            "hook_event_name": "subagentStart",
            "subagent_type": "req-guardian",
            "task": "propose the need",
            "workspace_roots": [PLUGIN],
        })
        self.assertEqual(denied["permission"], "deny")
        allowed = run_hook({
            "hook_event_name": "subagentStart",
            "subagent_type": "req-guardian",
            "task": brief,
            "workspace_roots": [PLUGIN],
        })
        self.assertEqual(allowed["permission"], "allow")
        tampered = brief.replace("ORG-EVD-01", "ORG-EVD-99", 1)
        bad = run_hook({
            "hook_event_name": "subagentStart",
            "subagent_type": "req-guardian",
            "task": tampered,
            "workspace_roots": [PLUGIN],
        })
        self.assertEqual(bad["permission"], "deny")
        other = run_hook({
            "hook_event_name": "subagentStart",
            "subagent_type": "explore",
            "task": "look around",
            "workspace_roots": [PLUGIN],
        })
        self.assertEqual(other["permission"], "allow")

    def test_contracts_off_hook_allows_without_brief(self):
        root = tempfile.mkdtemp()
        try:
            write(os.path.join(root, ".aid", "ProjectRules.md"), "contracts: off\n")
            guard = os.path.join(PLUGIN, "scripts", "aid_brief_guard.py")
            proc = __import__("subprocess").run(
                [sys.executable, guard],
                input=json.dumps({
                    "hook_event_name": "subagentStart",
                    "subagent_type": "adept",
                    "task": "write code",
                    "workspace_roots": [root],
                }),
                capture_output=True,
                text=True,
            )
            self.assertEqual(json.loads(proc.stdout)["permission"], "allow")
        finally:
            shutil.rmtree(root)


if __name__ == "__main__":
    unittest.main()
