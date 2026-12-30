import unittest
from shop.basket import Basket


class BasketTest(unittest.TestCase):
    def test_add(self):
        b = Basket('ada', [])
        b.add('pen')
        b.add('pen', 2)
        self.assertEqual(b.count(), 3)
        self.assertEqual(b.items(), [{'name': 'pen', 'qty': 3}])
