import json, sys
from jinja2 import Environment
d = json.load(open(sys.argv[1]))
env = Environment(autoescape=True)
t = env.from_string('<div {{a}}="{{p}}">')
alpha = ''.join(chr(c) for c in range(0x21, 0x7f) if chr(c) not in '"&<>')
out = env.from_string('{{p}}').render(p=alpha)
import re
print('jinja2 escapes:', sorted(set(ch for ch in alpha if env.from_string('{{p}}').render(p=ch) != ch)), [env.from_string('{{p}}').render(p=ch) for ch in alpha if env.from_string('{{p}}').render(p=ch) != ch])
for k in ['n24/holdout', 'n96/holdout']:
    items = d[k]
    raw = sum(len('%s="%s"' % (a, p)) for a, p in items) / len(items)
    e = sum(len(t.render(a=a, p=p)) - 6 for a, p in items) / len(items)
    print(k, 'raw %.1f jinja2 %.1f' % (raw, e))
