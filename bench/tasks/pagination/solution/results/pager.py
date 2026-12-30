class Page:
    def __init__(self, items, number, pages, total):
        self.items = items
        self.number = number
        self.pages = pages
        self.total = total

    @property
    def has_next(self):
        return self.number < self.pages

    @property
    def has_previous(self):
        return self.number > 1


def paginate(rows, number=1, size=10):
    if size < 1:
        raise ValueError('size must be at least 1')
    total = len(rows)
    pages = max(1, -(-total // size))
    number = min(max(number, 1), pages)
    start = (number - 1) * size
    return Page(rows[start:start + size], number, pages, total)
