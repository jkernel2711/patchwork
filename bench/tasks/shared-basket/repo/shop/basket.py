class Basket:
    def __init__(self, owner, items=[]):
        self.owner = owner
        self._items = items

    def add(self, name, qty=1):
        for item in self._items:
            if item['name'] == name:
                item['qty'] += qty
                return
        self._items.append({'name': name, 'qty': qty})

    def items(self):
        return self._items

    def count(self):
        return sum(i['qty'] for i in self._items)
