class CircularDependency(Exception):
    pass


def install_order(target, needs):
    """Packages to install for target, dependencies first."""
    order = []
    done = set()
    active = set()

    def visit(name):
        if name in done:
            return
        if name in active:
            raise CircularDependency(name)
        active.add(name)
        for dep in needs.get(name, []):
            visit(dep)
        active.discard(name)
        done.add(name)
        order.append(name)

    visit(target)
    return order
