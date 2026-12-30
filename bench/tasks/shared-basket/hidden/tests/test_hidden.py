import unittest
from shop.basket import Basket
from shop.store import Store
class H(unittest.TestCase):
    def test_separate(self):
        s = Store(); s.basket('a').add('pen'); self.assertEqual(s.basket('b').count(), 0); self.assertEqual(s.basket('a').count(), 1)
    def test_copy(self):
        b = Basket('a'); b.add('pen'); b.items().append(1); self.assertEqual(len(b.items()), 1)
    def test_deep_copy(self):
        b = Basket('a'); b.add('pen'); b.items()[0]['qty'] = 50; self.assertEqual(b.count(), 1)
