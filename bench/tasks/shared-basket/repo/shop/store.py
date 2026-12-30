from .basket import Basket


class Store:
    def __init__(self):
        self._baskets = {}

    def basket(self, owner):
        if owner not in self._baskets:
            self._baskets[owner] = Basket(owner)
        return self._baskets[owner]
