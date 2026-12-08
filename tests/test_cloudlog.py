import http.client
import json
import threading
import unittest
from datetime import date

import cloudlog


class AdifExportTests(unittest.TestCase):
    def test_adif_preserves_unicode_length_and_omits_empty_fields(self):
        rows = [
            {"CALL": "N0ABC", "QSO_DATE": "20261208", "TIME_ON": "001203",
             "COMMENT": "서울 QSO", "BAND": "", "FREQ": None},
            {"CALL": "N0XYZ", "MODE": "CW"},
        ]
        output = cloudlog.build_adif(rows)

        self.assertIn("<CALL:5>N0ABC", output)
        self.assertIn("<QSO_DATE:8>20261208", output)
        self.assertIn("<TIME_ON:6>001203", output)
        self.assertIn("<COMMENT:6>서울 QSO", output)
        self.assertNotIn("<BAND:", output)
        self.assertNotIn("<FREQ:", output)
        self.assertEqual(output.upper().count("<EOR>"), 2)
        self.assertLess(output.index("N0ABC"), output.index("N0XYZ"))


class QueryTests(unittest.TestCase):
    def test_one_day_inclusive_range(self):
        result = cloudlog.validate_query({"stationId": "12", "start": "2024-02-29", "end": "2024-02-29"})
        self.assertEqual(result, (12, date(2024, 2, 29), date(2024, 2, 29)))

    def test_invalid_station_and_date_ranges(self):
        query = {"stationId": 1, "start": "2026-01-01", "end": "2026-12-08"}
        for change in [
            {"stationId": 0}, {"stationId": -1}, {"stationId": "HQ"}, {"stationId": True},
            {"start": "2026-02-29"}, {"end": "12/8/2026"}, {"end": "2025-12-31"},
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                cloudlog.validate_query({**query, **change})


class BridgeHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = cloudlog.make_server(None, port=0)
        cls.addClassCleanup(cls.server.server_close)
        host, port = cls.server.server_address[:2]
        if host != "127.0.0.1":
            raise AssertionError("Bridge should bind to the loopback interface")
        cls.port = port
        cls.origin = f"http://127.0.0.1:{port}"
        worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        worker.start()
        cls.addClassCleanup(worker.join, 5)
        cls.addClassCleanup(cls.server.shutdown)

    def request(self, method, path, *, headers=None, payload=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            request_headers = dict(headers or {})
            body = None
            if payload is not None:
                request_headers["Content-Type"] = "application/json"
                body = json.dumps(payload).encode("utf-8")
            connection.request(method, path, body=body, headers=request_headers)
            response = connection.getresponse()
            return response.status, response.getheader("Content-Type", ""), response.read()
        finally:
            connection.close()

    def test_status_does_not_need_a_database(self):
        status, content_type, body = self.request("GET", "/api/cloudlog/status")
        self.assertEqual(status, 200)
        self.assertIn("application/json", content_type)
        self.assertIs(json.loads(body)["available"], True)

    def test_local_api_rejects_untrusted_web_requests(self):
        for headers in [
            {"Host": "other.example"}, {"Origin": "https://other.example"},
            {"Sec-Fetch-Site": "cross-site"},
        ]:
            with self.subTest(headers=headers):
                status, content_type, _ = self.request("GET", "/api/cloudlog/status", headers=headers)
                self.assertEqual(status, 403)
                self.assertIn("application/json", content_type)

    def test_post_needs_matching_origin_and_valid_filters(self):
        route = "/api/cloudlog/contacts"
        for headers, expected in [
            ({}, 403),
            ({"Origin": "https://other.example"}, 403),
            ({"Origin": self.origin}, 400),
        ]:
            with self.subTest(headers=headers):
                status, content_type, _ = self.request("POST", route, headers=headers, payload={})
                self.assertEqual(status, expected)
                self.assertIn("application/json", content_type)

    def test_serves_only_app_assets(self):
        status, _, _ = self.request("GET", "/sheet.js")
        self.assertEqual(status, 200)
        for path in ["/cloudlog.py", "/.env", "/.git/config", "/tests/test_cloudlog.py"]:
            with self.subTest(path=path):
                status, _, _ = self.request("GET", path)
                self.assertIn(status, (403, 404))


if __name__ == "__main__":
    unittest.main()
