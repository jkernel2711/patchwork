import unittest
from mailer.template import render, MissingVariable


class TemplateTest(unittest.TestCase):
    def test_fill(self):
        self.assertEqual(render('Hi {{ name }}!', {'name': '<Ada>'}), 'Hi &lt;Ada&gt;!')

    def test_missing(self):
        with self.assertRaises(MissingVariable):
            render('{{ name }}', {})
