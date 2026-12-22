from __future__ import annotations

import os
import tempfile
import time
import unittest

from fastapi.testclient import TestClient

from aid_ui.guard import CONTENT_SECURITY_POLICY
from aid_ui.server import create_base_app
from aid_ui.terminal import (
    CURSOR_MISSING,
    blocked_cli_path,
    child_env,
    find_on_login_path,
)


class TerminalTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ["GITHUB_TOKEN"] = "secret-token"
        os.environ.pop("AID_UI_HOST", None)
        self.app = create_base_app()
        self.token = self.app.state.session_token
        self.client = TestClient(self.app, base_url="http://127.0.0.1")
        self.auth = {"X-AID-Token": self.token}
        self.ws_headers = {"Host": "127.0.0.1", "Origin": "http://127.0.0.1:7777"}

    def tearDown(self):
        self.app.state.terminal.disable()
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("AID_UI_HOST", None)

    def test_terminal_off_by_default(self):
        status = self.client.get("/api/terminal", headers=self.auth)
        self.assertEqual(status.status_code, 200)
        self.assertFalse(status.json()["enabled"])
        denied = self.client.get("/api/terminal")
        self.assertEqual(denied.status_code, 401)

    def test_csp_has_no_third_party_scripts(self):
        res = self.client.get("/")
        csp = res.headers.get("content-security-policy") or ""
        self.assertEqual(csp, CONTENT_SECURITY_POLICY)
        self.assertIn("script-src 'self'", csp)
        self.assertNotIn("script-src *", csp)
        self.assertNotIn("cdn.", csp)

    def test_cross_origin_terminal_status_refused(self):
        res = self.client.get(
            "/api/terminal",
            headers={"Origin": "https://evil.example", "X-AID-Token": self.token},
        )
        self.assertEqual(res.status_code, 403)

    def test_missing_cli_messages(self):
        body = self.client.get("/api/terminal", headers=self.auth).json()
        if not body["cursor"]["found"]:
            self.assertEqual(body["cursor"]["message"], CURSOR_MISSING)
        if not body["opencode"]["found"]:
            self.assertEqual(body["opencode"]["message"], "OpenCode is not installed.")
        self.assertTrue(body["shell"])

    def test_cross_origin_websocket_refused(self):
        with self.assertRaises(Exception):
            with self.client.websocket_connect(
                "/api/terminal/ws",
                headers={"Host": "127.0.0.1", "Origin": "https://evil.example"},
            ):
                pass

    def test_websocket_needs_enable_and_first_message_token(self):
        with self.assertRaises(Exception):
            with self.client.websocket_connect("/api/terminal/ws?token=" + self.token, headers=self.ws_headers):
                pass
        with self.client.websocket_connect("/api/terminal/ws", headers=self.ws_headers) as ws:
            ws.send_json({"token": self.token, "program": "shell", "cols": 80, "rows": 24})
            with self.assertRaises(Exception):
                ws.receive_bytes()

    def test_shell_works_without_ai_cli(self):
        enabled = self.client.post("/api/terminal/enable", headers=self.auth)
        self.assertEqual(enabled.status_code, 200)
        self.assertTrue(enabled.json()["enabled"])
        with self.client.websocket_connect("/api/terminal/ws", headers=self.ws_headers) as ws:
            ws.send_json(
                {
                    "token": self.token,
                    "program": "shell",
                    "cols": 80,
                    "rows": 24,
                    "allowGithubToken": False,
                }
            )
            ws.send_text("printf 'aid-term-ok\\n'\n")
            seen = ""
            deadline = time.time() + 5
            while time.time() < deadline and "aid-term-ok" not in seen:
                try:
                    chunk = ws.receive_bytes()
                except Exception:
                    break
                seen += chunk.decode("utf-8", "replace")
            self.assertIn("aid-term-ok", seen)
        self.client.post("/api/terminal/disable", headers=self.auth)
        self.assertFalse(self.app.state.terminal.enabled)
        self.assertIsNone(self.app.state.terminal.session)

    def test_unknown_program_refused(self):
        self.client.post("/api/terminal/enable", headers=self.auth)
        with self.client.websocket_connect("/api/terminal/ws", headers=self.ws_headers) as ws:
            ws.send_json({"token": self.token, "program": "rm -rf /", "cols": 80, "rows": 24})
            with self.assertRaises(Exception):
                ws.receive_bytes()

    def test_non_loopback_host_refuses_terminal(self):
        os.environ["AID_UI_HOST"] = "0.0.0.0"
        res = self.client.post("/api/terminal/enable", headers=self.auth)
        self.assertEqual(res.status_code, 403)

    def test_github_token_stripped_unless_allowed(self):
        stripped = child_env(False)
        self.assertNotIn("GITHUB_TOKEN", stripped)
        kept = child_env(True)
        self.assertEqual(kept.get("GITHUB_TOKEN"), "secret-token")

    def test_worker_cli_copy_is_blocked(self):
        self.assertTrue(blocked_cli_path("/home/ubuntu/.cursor-server/bin/x/grok"))
        self.assertTrue(blocked_cli_path("/home/ubuntu/.cursor/bin/cursor-agent"))
        self.assertIsNone(find_on_login_path("../grok"))


if __name__ == "__main__":
    unittest.main()
