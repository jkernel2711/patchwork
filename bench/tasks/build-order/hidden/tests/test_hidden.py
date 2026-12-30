import unittest
from installer.order import install_order, CircularDependency
class H(unittest.TestCase):
    def test_diamond(self):
        self.assertEqual(install_order('app', {'app': ['web', 'db'], 'web': ['core'], 'db': ['core']}), ['core', 'web', 'db', 'app'])
    def test_deep_circle(self):
        with self.assertRaises(CircularDependency): install_order('a', {'a': ['x', 'b'], 'b': ['x', 'c'], 'c': ['b']})
    def test_self(self):
        with self.assertRaises(CircularDependency): install_order('a', {'a': ['a']})
