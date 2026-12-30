UNITS = {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}


def parse_duration(text):
    """Seconds in a duration such as '45s' or '2h'."""
    return int(text[:-1]) * UNITS[text[-1]]
