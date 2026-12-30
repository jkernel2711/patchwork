import html
import re

TAG = re.compile(r'\{\{\s*(\w+)\s*\}\}')


class MissingVariable(KeyError):
    pass


def render(template, values):
    def fill(match):
        name = match.group(1)
        if name not in values:
            raise MissingVariable(name)
        return html.escape(str(values[name]))

    return TAG.sub(fill, template)
