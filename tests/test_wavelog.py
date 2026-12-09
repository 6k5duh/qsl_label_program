import http.client
from threading import Thread
import unittest

import wavelog


class LocalWorkspaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = wavelog.make_server(port=0)
        cls.addClassCleanup(cls.server.server_close)
        worker = Thread(target=cls.server.serve_forever, daemon=True)
        worker.start()
        cls.addClassCleanup(worker.join, 5)
        cls.addClassCleanup(cls.server.shutdown)

    def get(self, path, headers=None):
        host, port = self.server.server_address
        self.assertEqual(host, "127.0.0.1")
        conn = http.client.HTTPConnection(host, port, timeout=3)
        try:
            conn.request("GET", path, headers=headers or {})
            response = conn.getresponse()
            return response.status, response.getheader("Content-Security-Policy"), response.read()
        finally:
            conn.close()

    def test_workspace_exposes_new_integration(self):
        status, policy, html = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn("connect-src https://wavelog.ymsh.synology.me;", policy)
        self.assertIn(b'wavelog-api.js', html)
        for path in ("wavelog-ui.js", "wavelog-api.js", "wavelog.css"):
            self.assertEqual(self.get("/" + path)[0], 200)

    def test_serves_only_workspace_files(self):
        self.assertEqual(self.get("/wavelog.py")[0], 404)
        self.assertEqual(self.get("/.git/config")[0], 404)
        self.assertEqual(self.get("/", {"Host": "example.org"})[0], 403)
