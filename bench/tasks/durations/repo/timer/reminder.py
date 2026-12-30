from .duration import parse_duration


def due_at(now, delay):
    return now + parse_duration(delay)
