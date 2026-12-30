import unittest
from mailer.template import render, MissingVariable
class H(unittest.TestCase):
    def test_default(self):
        t = 'Hi {{ name | default: "friend" }}'; self.assertEqual(render(t, {}), 'Hi friend'); self.assertEqual(render(t, {'name': ''}), 'Hi friend'); self.assertEqual(render(t, {'name': 'Ada'}), 'Hi Ada')
    def test_escape_and_space(self):
        self.assertEqual(render('{{name|default:"a & b"}}', {}), 'a &amp; b')
    def test_zero_kept(self):
        self.assertEqual(render('{{ n | default: "none" }}', {'n': 0}), '0')
    def test_two(self):
        self.assertEqual(render('{{ a | default: "x" }}-{{ b | default: "y" }}', {}), 'x-y')
    def test_missing(self):
        with self.assertRaises(MissingVariable): render('{{ a | default: "x" }}{{ b }}', {})
