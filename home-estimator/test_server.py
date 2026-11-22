"""Run with: python3 -m unittest test_server -v   (no API key or network needed)"""
import json
import os
import threading
import types
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

os.environ["ANTHROPIC_API_KEY"] = "test-key"
import server  # noqa: E402


def fake_response(payload, stop_reason="end_turn"):
    block = types.SimpleNamespace(type="text", text=payload if isinstance(payload, str) else json.dumps(payload))
    return types.SimpleNamespace(stop_reason=stop_reason, content=[block])


class FakeClient:
    def __init__(self, response):
        self.calls = []
        outer = self
        class Messages:
            def create(self, **kw):
                outer.calls.append(kw)
                return response
        self.beta = types.SimpleNamespace(messages=Messages())


GOOD = {
    "summary": "Paint and floor one bedroom.",
    "items": [
        {"project_id": "paint-interior", "tier": "standard", "quantity": 352, "label": "Bedroom", "reasoning": "2x(12+10)x8"},
        {"project_id": "not-a-project", "tier": "standard", "quantity": 5, "label": "x", "reasoning": ""},
        {"project_id": "doors", "tier": "gold", "quantity": 1, "label": "x", "reasoning": ""},
        {"project_id": "doors", "tier": "budget", "quantity": -2, "label": "x", "reasoning": ""},
    ],
    "assumptions": ["Standard finishes"], "unsupported": ["Plumbing"], "questions": [],
}


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.base = f"http://127.0.0.1:{cls.httpd.server_port}"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def setUp(self):
        server._hits.clear()
        self.fake = FakeClient(fake_response(GOOD))
        server._client = self.fake

    def post(self, body, headers=None):
        req = urllib.request.Request(self.base + "/api/suggest", data=body if isinstance(body, bytes) else json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_suggest_drops_invalid_items(self):
        status, data = self.post({"description": "paint my bedroom", "tier": "premium"})
        self.assertEqual(status, 200)
        self.assertEqual(len(data["items"]), 1)
        self.assertEqual(data["items"][0]["projectId"], "paint-interior")
        self.assertEqual(data["items"][0]["quantity"], 352)
        call = self.fake.calls[0]
        self.assertEqual(call["model"], server.MODEL)
        self.assertIn("Default quality tier: premium", call["messages"][0]["content"])
        enum = call["output_config"]["format"]["schema"]["properties"]["items"]["items"]["properties"]["project_id"]["enum"]
        self.assertIn("paint-interior", enum)

    def test_input_validation(self):
        self.assertEqual(self.post({"description": "  "})[0], 400)
        self.assertEqual(self.post({"nope": 1})[0], 400)
        self.assertEqual(self.post(b"not json")[0], 400)
        self.assertEqual(self.post({"description": "x" * 2001})[0], 400)
        self.assertEqual(self.fake.calls, [])

    def test_cross_origin_rejected(self):
        status, _ = self.post({"description": "hi"}, {"Origin": "https://evil.example"})
        self.assertEqual(status, 403)
        self.assertEqual(self.fake.calls, [])

    def test_rate_limit(self):
        codes = [self.post({"description": "paint"})[0] for _ in range(server.RATE_LIMIT + 1)]
        self.assertEqual(codes[:-1], [200] * server.RATE_LIMIT)
        self.assertEqual(codes[-1], 429)

    def test_refusal_and_bad_output(self):
        server._client = FakeClient(fake_response("{}", stop_reason="refusal"))
        self.assertEqual(self.post({"description": "paint"})[0], 422)
        server._client = FakeClient(fake_response("not json"))
        self.assertEqual(self.post({"description": "paint"})[0], 502)

    def test_status_and_static_whitelist(self):
        with urllib.request.urlopen(self.base + "/api/status") as r:
            self.assertEqual(json.loads(r.read())["ai"], True)
        for path in ("/server.py", "/test.js", "/../server.py", "/catalog.json"):
            with self.assertRaises(urllib.error.HTTPError) as cm:
                urllib.request.urlopen(self.base + path)
            self.assertEqual(cm.exception.code, 404)
        with urllib.request.urlopen(self.base + "/") as r:
            self.assertIn(b"Home Improvement Estimator", r.read())


if __name__ == "__main__":
    unittest.main()
