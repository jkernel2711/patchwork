import unittest
from calendar_app.busy import merge
from calendar_app.free import free_slots


class CalendarTest(unittest.TestCase):
    def test_overlap(self):
        self.assertEqual(merge([(60, 120), (90, 150)]), [(60, 150)])

    def test_free(self):
        self.assertEqual(free_slots([(60, 120)], 0, 180), [(0, 60), (120, 180)])


if __name__ == '__main__':
    unittest.main()
