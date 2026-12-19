"""Tests for the broken-camera check (server.py --down), as the scheduled job runs it.

    python3 -m unittest -q tests/down_test.py
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402

JPEG = b"\xff\xd8" + b"x" * 9000 + b"\xff\xd9"          # a normal-size, complete picture
JPEG2 = b"\xff\xd8" + b"y" * 9000 + b"\xff\xd9"         # the next one (NYC DOT's timestamp changes every frame)
TINY = b"\xff\xd8" + b"z" * 2000 + b"\xff\xd9"          # a garbled, blocky picture
TINY2 = b"\xff\xd8" + b"w" * 2100 + b"\xff\xd9"
CUT = b"\xff\xd8" + b"x" * 9000                          # cut off before the end marker


def pic(body, status=200, ctype="image/jpeg"):
    return {"status": status, "type": ctype, "body": body}


class Judge(unittest.TestCase):
    def test_a_changing_picture_is_fine(self):
        self.assertIsNone(server.judge(pic(JPEG), pic(JPEG2)))

    def test_the_same_picture_twice_is_frozen(self):
        self.assertEqual(server.judge(pic(JPEG), pic(JPEG)), "frozen")

    def test_no_picture_both_times(self):
        self.assertEqual(server.judge(None, None), "no picture")
        self.assertEqual(server.judge(pic(b"", status=500), pic(b"<html>", ctype="text/html")), "no picture")
        self.assertEqual(server.judge(pic(CUT), pic(CUT + b"more")), "no picture")

    def test_one_bad_answer_is_not_enough(self):
        # NYC DOT sometimes sends a cut-off picture, then a good one: not broken.
        self.assertIsNone(server.judge(pic(CUT), pic(JPEG)))
        self.assertIsNone(server.judge(None, pic(JPEG)))

    def test_tiny_both_times_is_garbled(self):
        self.assertEqual(server.judge(pic(TINY), pic(TINY2)), "garbled")
        self.assertIsNone(server.judge(pic(TINY), pic(JPEG)))

    def test_frozen_wins_over_tiny(self):
        self.assertEqual(server.judge(pic(TINY), pic(TINY)), "frozen")


class CheckDown(unittest.TestCase):
    def test_checks_every_camera_twice_with_a_wait_between(self):
        answers = {"a": [pic(JPEG), pic(JPEG2)], "b": [pic(JPEG), pic(JPEG)], "c": [None, None]}
        calls, waits = [], []

        def fetch(cid):
            calls.append(cid)
            return answers[cid][sum(1 for x in calls if x == cid) - 1]

        down = server.check_down(["a", "b", "c"], fetch=fetch, wait=waits.append, gap=60)
        self.assertEqual(down, {"b": "frozen", "c": "no picture"})
        self.assertEqual(sorted(calls), ["a", "a", "b", "b", "c", "c"])
        self.assertEqual(len(waits), 1)
        self.assertGreaterEqual(waits[0], 0)


class WriteDown(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "down.js"

    def tearDown(self):
        self.dir.cleanup()

    def read(self):
        text = self.path.read_text(encoding="utf-8")
        start = text.index("{")
        return json.loads(text[start:text.rindex("}") + 1])

    def test_writes_the_list_with_the_check_time(self):
        self.assertTrue(server.write_down({"b": "frozen"}, self.path, now=1_800_000_000))
        data = self.read()
        self.assertEqual(data["down"], {"b": "frozen"})
        self.assertEqual(data["checked"], "2027-01-15T08:00:00Z")
        self.assertIn("window.NYC_DOWN", self.path.read_text(encoding="utf-8"))

    def test_same_list_soon_after_leaves_the_file_alone(self):
        server.write_down({"b": "frozen"}, self.path, now=1_800_000_000)
        self.assertFalse(server.write_down({"b": "frozen"}, self.path, now=1_800_000_000 + 3 * 3600))
        self.assertEqual(self.read()["checked"], "2027-01-15T08:00:00Z")

    def test_same_list_after_12_hours_refreshes_the_check_time(self):
        server.write_down({"b": "frozen"}, self.path, now=1_800_000_000)
        self.assertTrue(server.write_down({"b": "frozen"}, self.path, now=1_800_000_000 + 13 * 3600))
        self.assertEqual(self.read()["checked"], "2027-01-15T21:00:00Z")

    def test_a_changed_list_is_written_at_once(self):
        server.write_down({"b": "frozen"}, self.path, now=1_800_000_000)
        self.assertTrue(server.write_down({}, self.path, now=1_800_000_000 + 60))
        self.assertEqual(self.read()["down"], {})

    def test_refuses_when_most_cameras_look_down(self):
        # A network failure on the job's side would make every camera look down: keep the old list.
        server.write_down({"b": "frozen"}, self.path, now=1_800_000_000)
        many = {str(i): "no picture" for i in range(300)}
        self.assertFalse(server.write_down(many, self.path, now=1_800_000_000 + 60, total=974))
        self.assertEqual(self.read()["down"], {"b": "frozen"})


if __name__ == "__main__":
    unittest.main()
