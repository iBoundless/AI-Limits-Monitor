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
