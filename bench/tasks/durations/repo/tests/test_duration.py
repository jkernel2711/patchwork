import unittest
from timer.duration import parse_duration
from timer.reminder import due_at


class DurationTest(unittest.TestCase):
    def test_single(self):
        self.assertEqual(parse_duration('90m'), 5400)
        self.assertEqual(due_at(100, '45s'), 145)
