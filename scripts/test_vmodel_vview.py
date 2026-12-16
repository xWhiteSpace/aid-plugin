#!/usr/bin/env python3
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vmodel_vview import serve_page, write_vview  # noqa: E402


def empty_root():
    root = tempfile.mkdtemp()
    os.makedirs(os.path.join(root, "graph"))
    return root


class VViewServeTest(unittest.TestCase):
    def test_serve_prints_a_safari_url(self):
        root = empty_root()
        self.addCleanup(shutil.rmtree, root)
        path, summary = write_vview(root)
        self.assertTrue(path.endswith("v-view.html"))
        self.assertEqual(summary["nodes"], 0)
        with open(path, encoding="utf-8") as fh:
            page = fh.read()
        self.assertNotIn("__DATA__", page)
        self.assertIn("V-model debug view", page)
        httpd, url = serve_page(path, 0)
        self.assertTrue(url.startswith("http://127.0.0.1:"))
        self.assertTrue(url.endswith("/v-view.html"))
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(httpd.shutdown)
        self.addCleanup(httpd.server_close)
        with urllib.request.urlopen(url, timeout=5) as resp:
            body = resp.read().decode("utf-8")
            self.assertEqual(resp.status, 200)
        self.assertIn("V-model debug view", body)
        self.assertIn("vv-scene", body)

    def test_web_preview_matches_empty_ssot(self):
        root = empty_root()
        self.addCleanup(shutil.rmtree, root)
        path, _summary = write_vview(root, None, os.path.join(root, "index.html"))
        preview = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "index.html")
        with open(path, encoding="utf-8") as got, open(preview, encoding="utf-8") as expected:
            self.assertEqual(got.read(), expected.read())


if __name__ == "__main__":
    unittest.main()
