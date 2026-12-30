import unittest
from results.pager import paginate
R = list(range(25))
class H(unittest.TestCase):
    def test_last(self):
        p = paginate(R, 3); self.assertEqual((p.items, p.pages, p.has_next), (R[20:], 3, False)); self.assertTrue(paginate(R, 2).has_next)
    def test_clamp(self):
        p = paginate(R, 99); self.assertEqual((p.number, p.items), (3, R[20:])); p = paginate(R, -4); self.assertEqual((p.number, p.items), (1, R[:10]))
    def test_empty(self):
        p = paginate([], 5); self.assertEqual((p.items, p.number, p.has_next, p.has_previous), ([], 1, False, False))
