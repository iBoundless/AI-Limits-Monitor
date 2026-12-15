import subprocess
import unittest
from unittest.mock import patch
from audit import probe


class ProbeTests(unittest.TestCase):
    @patch("audit.subprocess.run")
    def test_isolate_failures(self, run):
        run.side_effect = FileNotFoundError()
        self.assertEqual(probe(["missing"]), ("missing", None))
        run.side_effect = subprocess.TimeoutExpired(["test"], 15)
        self.assertEqual(probe(["test"]), ("timeout", None))
        run.side_effect = None
        for code, text in [(1, "SECRET"), (0, "invalid"), (0, '"SECRET"')]:
            run.return_value = subprocess.CompletedProcess([], code, text, "SECRET")
            self.assertEqual(probe(["test"]), ("error", None))
        run.return_value = subprocess.CompletedProcess([], 0, "{}", "")
        self.assertEqual(probe(["test"]), ("ok", {}))


class QuotaTests(unittest.TestCase):
    def test_percent(self):
        from audit import remaining
        for value in [None, -1, 101, True, "50"]:
            self.assertIsNone(remaining(value))
        self.assertEqual(remaining(100), 0)
        self.assertEqual(remaining(26), 74)

    def test_windows(self):
        from audit import window_key as key
        self.assertNotEqual(key("a","u","p","5h"), key("a","u","p","7d"))
        self.assertNotEqual(key("a","u","","5h"), key("b","u","","5h"))
        self.assertNotEqual(key("a","","p","5h"), key("b","","p","5h"))
        self.assertEqual(key("a","u","p","5h"), key("b","u","p","5h"))
