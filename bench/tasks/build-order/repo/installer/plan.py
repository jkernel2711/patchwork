from .order import install_order


def plan(target, needs, installed=()):
    return [p for p in install_order(target, needs) if p not in installed]
