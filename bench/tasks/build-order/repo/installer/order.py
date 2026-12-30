class CircularDependency(Exception):
    pass


def install_order(target, needs):
    """Packages to install for target, dependencies first."""
    order = []
    visited = set()

    def visit(name):
        if name in visited:
            raise CircularDependency(name)
        visited.add(name)
        for dep in needs.get(name, []):
            visit(dep)
        order.append(name)

    visit(target)
    return order
