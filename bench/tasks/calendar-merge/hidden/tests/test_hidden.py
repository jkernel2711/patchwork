import unittest
from calendar_app.busy import merge
from calendar_app.free import free_slots
class H(unittest.TestCase):
    def test_inside(self):
        self.assertEqual(merge([(540, 720), (600, 630)]), [(540, 720)])
        self.assertEqual(free_slots([(540, 720), (600, 630)], 540, 780), [(720, 780)])
    def test_touching(self):
        self.assertEqual(merge([(0, 30), (30, 60), (61, 70)]), [(0, 60), (61, 70)])
    def test_input_unchanged(self):
        m = [(5, 6), (1, 2)]; merge(m); self.assertEqual(m, [(5, 6), (1, 2)])
