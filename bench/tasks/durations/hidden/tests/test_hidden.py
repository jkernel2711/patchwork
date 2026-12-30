import unittest
from timer.duration import parse_duration as p
class H(unittest.TestCase):
    def test_combined(self):
        self.assertEqual(p('1h30m'), 5400); self.assertEqual(p('2d 4h'), 187200); self.assertEqual(p(' 1h  5s '), 3605)
    def test_bad(self):
        for t in ['', '  ', '1h30', '5x', 'h', '1h foo', 'abc1h', '-5m']:
            with self.subTest(t), self.assertRaises(ValueError): p(t)
