import unittest
from results.pager import paginate


class PagerTest(unittest.TestCase):
    def test_even(self):
        p = paginate(list(range(20)), 2)
        self.assertEqual(p.items, list(range(10, 20)))
        self.assertEqual(p.pages, 2)
        self.assertFalse(p.has_next)

    def test_bad_size(self):
        with self.assertRaises(ValueError):
            paginate([], size=0)
