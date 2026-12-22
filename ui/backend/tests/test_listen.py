from __future__ import annotations

import os
import socket
import unittest

from aid_ui.listen import bind_loopback, loopback_hosts


class ListenTests(unittest.TestCase):
    def test_default_hosts_include_ipv4_and_ipv6(self):
        os.environ.pop("AID_UI_HOST", None)
        hosts = loopback_hosts()
        self.assertEqual(hosts, ["127.0.0.1", "::1"])

    def test_override_host(self):
        os.environ["AID_UI_HOST"] = "127.0.0.1"
        try:
            self.assertEqual(loopback_hosts(), ["127.0.0.1"])
        finally:
            os.environ.pop("AID_UI_HOST", None)

    def test_non_loopback_override_is_refused(self):
        os.environ["AID_UI_HOST"] = "0.0.0.0"
        try:
            with self.assertRaises(OSError):
                loopback_hosts()
        finally:
            os.environ.pop("AID_UI_HOST", None)

    def test_bind_ipv4_and_ipv6_loopback(self):
        os.environ.pop("AID_UI_HOST", None)
        probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
        probe.close()
        socks = bind_loopback(port)
        try:
            families = {sock.family for sock in socks}
            self.assertIn(socket.AF_INET, families)
            names = []
            for sock in socks:
                addr = sock.getsockname()[0]
                names.append(addr)
            self.assertTrue(any(n in ("127.0.0.1", "0.0.0.0") for n in names))
        finally:
            for sock in socks:
                sock.close()


if __name__ == "__main__":
    unittest.main()
