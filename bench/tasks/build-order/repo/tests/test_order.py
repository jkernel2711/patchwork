import unittest
from installer.order import install_order, CircularDependency
from installer.plan import plan


class OrderTest(unittest.TestCase):
    def test_chain(self):
        self.assertEqual(install_order('a', {'a': ['b'], 'b': ['c']}), ['c', 'b', 'a'])

    def test_circle(self):
        with self.assertRaises(CircularDependency):
            install_order('a', {'a': ['b'], 'b': ['a']})

    def test_plan(self):
        self.assertEqual(plan('a', {'a': ['b']}, installed=['b']), ['a'])
