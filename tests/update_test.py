"""Tests for refreshing the bundled camera list (server.py --update), as the weekly job runs it.

    python3 -m unittest -q tests/update_test.py
"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402

CAMS = [
    {"id": "a1", "name": "1 Ave @ 14 St", "lat": 40.73, "lng": -73.98, "area": "Manhattan"},
    {"id": "b2", "name": "Atlantic Ave @ 4 Ave", "lat": 40.68, "lng": -73.98, "area": "Brooklyn"},
    {"id": "c3", "name": "Queens Blvd @ 63 Dr", "lat": 40.73, "lng": -73.86, "area": "Queens"},
]


class WriteBundle(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "cameras.js"

    def tearDown(self):
        self.dir.cleanup()

    def test_writes_new_list(self):
        self.assertTrue(server.write_bundle(CAMS, self.path))
        text = self.path.read_text(encoding="utf-8")
        self.assertIn("window.NYC_CAMERAS", text)
        for c in CAMS:
            self.assertIn(c["id"], text)

    def test_refuses_short_list(self):
        server.write_bundle(CAMS, self.path)
        before = self.path.read_bytes()
        self.assertFalse(server.write_bundle(CAMS[:2], self.path, min_count=500))
        self.assertEqual(self.path.read_bytes(), before)

    def test_unchanged_list_not_rewritten(self):
        server.write_bundle(CAMS, self.path)
        # pretend it was saved on another day: an unchanged list must keep that date
        older = self.path.read_text(encoding="utf-8").replace(server.time.strftime("%Y-%m-%d"), "2000-01-01")
        self.path.write_text(older, encoding="utf-8")
        self.assertFalse(server.write_bundle(list(CAMS), self.path))
        self.assertEqual(self.path.read_text(encoding="utf-8"), older)

    def test_changed_list_rewritten(self):
        server.write_bundle(CAMS, self.path)
        renamed = [dict(CAMS[0], name="1 Ave @ 14 Street"), *CAMS[1:]]
        self.assertTrue(server.write_bundle(renamed, self.path))
        self.assertIn("1 Ave @ 14 Street", self.path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
