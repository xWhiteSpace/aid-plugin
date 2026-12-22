from __future__ import annotations

import os
import tempfile
import unittest

from fastapi.testclient import TestClient

from aid_ui.server import create_base_app


class GuardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AID_HOME"] = self.tmp.name
        os.environ["AID_GITHUB_STUB"] = "1"
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.pop("GH_TOKEN", None)
        os.environ.pop("AID_GITHUB_TOKEN", None)
        self.app = create_base_app()
        self.token = self.app.state.session_token
        self.client = TestClient(self.app, base_url="http://127.0.0.1")

    def tearDown(self):
        self.tmp.cleanup()
        os.environ.pop("AID_HOME", None)

    def test_session_token_issued_on_loopback(self):
        res = self.client.get("/api/session")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["token"], self.token)
        self.assertGreaterEqual(len(self.token), 32)

    def test_api_requires_session_token(self):
        missing = self.client.get("/api/status")
        self.assertEqual(missing.status_code, 401)
        wrong = self.client.get("/api/status", headers={"X-AID-Token": "nope"})
        self.assertEqual(wrong.status_code, 401)
        ok = self.client.get("/api/status", headers={"X-AID-Token": self.token})
        self.assertEqual(ok.status_code, 200)
        self.assertIn("kinds", ok.json())

    def test_loopback_ui_origin_with_token_works(self):
        res = self.client.get(
            "/api/status",
            headers={
                "Origin": "http://127.0.0.1:7777",
                "X-AID-Token": self.token,
            },
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("access-control-allow-origin"), "http://127.0.0.1:7777")
        self.assertNotEqual(res.headers.get("access-control-allow-origin"), "*")

    def test_vite_loopback_origin_with_token_works(self):
        res = self.client.get(
            "/api/status",
            headers={
                "Origin": "http://localhost:5173",
                "X-AID-Token": self.token,
            },
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("access-control-allow-origin"), "http://localhost:5173")

    def test_cross_origin_request_is_refused(self):
        res = self.client.get(
            "/api/status",
            headers={
                "Origin": "https://evil.example",
                "X-AID-Token": self.token,
            },
        )
        self.assertEqual(res.status_code, 403)
        self.assertNotEqual(res.headers.get("access-control-allow-origin"), "*")
        self.assertNotEqual(res.headers.get("access-control-allow-origin"), "https://evil.example")
        session = self.client.get("/api/session", headers={"Origin": "https://evil.example"})
        self.assertEqual(session.status_code, 403)
        preflight = self.client.options(
            "/api/status",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "X-AID-Token",
            },
        )
        self.assertNotEqual(preflight.headers.get("access-control-allow-origin"), "*")
        self.assertNotEqual(preflight.headers.get("access-control-allow-origin"), "https://evil.example")
        self.assertNotEqual(preflight.status_code, 200)

    def test_cors_is_not_wildcard(self):
        res = self.client.get("/api/session", headers={"Origin": "http://127.0.0.1:7777"})
        self.assertEqual(res.status_code, 200)
        allowed = res.headers.get("access-control-allow-origin")
        self.assertEqual(allowed, "http://127.0.0.1:7777")
        self.assertNotEqual(allowed, "*")


if __name__ == "__main__":
    unittest.main()
