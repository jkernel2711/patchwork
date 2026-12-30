import html
import re

TAG = re.compile(r'\{\{\s*(\w+)\s*(?:\|\s*default:\s*"([^"]*)"\s*)?\}\}')


class MissingVariable(KeyError):
    pass


def render(template, values):
    def fill(match):
        name, fallback = match.groups()
        value = values.get(name)
        if fallback is not None and (value is None or value == ''):
            value = fallback
        elif name not in values:
            raise MissingVariable(name)
        return html.escape(str(value))

    return TAG.sub(fill, template)
