import re

UNITS = {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}


def parse_duration(text):
    """Seconds in a duration such as '45s', '1h30m' or '2d 4h'."""
    if not re.fullmatch(r'\s*(\d+[smhd]\s*)+', text):
        raise ValueError(f'Cannot read duration: {text!r}')
    return sum(int(n) * UNITS[u] for n, u in re.findall(r'(\d+)([smhd])', text))
