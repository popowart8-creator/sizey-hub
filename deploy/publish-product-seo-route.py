#!/usr/bin/env python3
"""Print a staged SIZEY inner Caddyfile. Never edit or reload it."""
import argparse
import re
import sys
from pathlib import Path

ANCHOR = r"(?m)^([ \t]+)redir @legacyProduct /\?product=\{re\.legacyProduct\.1\} 302[ \t]*$"
ROUTE = """@productPage {
    host sizey.ru
    path /
    query product=*
    method GET HEAD
}
handle @productPage {
    rewrite * /hub-api/product-html?{http.request.uri.query}
    reverse_proxy sizey-hub-api:8080
}"""


def stage(config):
    anchors = list(re.finditer(ANCHOR, config))
    if len(anchors) != 1:
        raise ValueError("Expected exactly one SIZEY legacy product rule; review the active config manually.")
    marker = anchors[0]
    indent = marker[1]
    block = "\n" + "\n".join(indent + line for line in ROUTE.splitlines())
    if re.search(r"(?m)^[ \t]*(@productPage(?:\s|$)|handle\s+@productPage(?:\s|$))", config) or "/hub-api/product-html" in config:
        if config[marker.end():].startswith(block + "\n") and config.count("/hub-api/product-html") == 1:
            return config
        raise ValueError("A product HTML route already exists but differs; compare it manually.")
    return config[:marker.end()] + block + config[marker.end():]



#!/usr/bin/env python3
"""Read-only check of public product metadata through the storefront URL."""
import argparse
import json
import re
import sys
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree


class Head(HTMLParser):
    def __init__(self, body):
        super().__init__()
        self.in_head = False
        self.capture = None
        self.titles = []
        self.canonicals = []
        self.products = []
        self.feed(body)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "head":
            self.in_head = True
        if not self.in_head:
            return
        if tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if tag == "title" or (tag == "script" and attrs.get("type") == "application/ld+json"):
            self.capture = (tag, [])

    def handle_data(self, data):
        if self.capture:
            self.capture[1].append(data)

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False
        if self.capture and tag == self.capture[0]:
            value = "".join(self.capture[1]).strip()
            self.capture = None
            if tag == "title":
                self.titles.append(value)
            else:
                obj = json.loads(value)
                if isinstance(obj, dict) and obj.get("@type") == "Product":
                    self.products.append(obj)


def request(origin, path, method="GET"):
    req = Request(origin + path, method=method, headers={"Cache-Control": "no-cache"})
    try:
        response = urlopen(req, timeout=20)
    except HTTPError as exc:
        response = exc
    with response:
        if response.geturl() != req.full_url:
            raise ValueError(f"Unexpected redirect for {path}: {response.geturl()}")
        return response.status, response.headers, response.read().decode("utf-8")


def check(origin, canonical, limit):
    def require(condition, message):
        if not condition:
            raise ValueError(message)

    status, headers, xml = request(origin, "/hub-api/sitemap.xml")
    require(status == 200 and "xml" in headers.get_content_type(), f"Sitemap is not XML (HTTP {status})")
    root = ElementTree.fromstring(xml)
    urls = [loc.text for loc in root.findall(".//{*}loc")]
    items = list(dict.fromkeys(url for url in urls if url and re.fullmatch(
        re.escape(canonical) + r"/\?product=[1-9][0-9]*", url)))
    require(len(items) >= limit, "Not enough current products in sitemap")
    status, _, homepage = request(origin, "/")
    require(status == 200, f"Homepage returned HTTP {status}")
    home = Head(homepage)
    require(len(home.titles) == 1 and not home.products, "Unexpected homepage metadata")
    for url in items[:limit]:
        query = urlsplit(url).query
        path = "/?" + query
        status, _, body = request(origin, path)
        page = Head(body)
        require(status == 200, f"{path}: HTTP {status}")
        require(len(page.titles) == 1 and page.titles[0] and page.titles != home.titles,
                f"{path}: missing or generic title")
        require(page.canonicals == [url], f"{path}: wrong or missing canonical")
        require(len(page.products) == 1 and page.products[0].get("url") == url
                and page.products[0].get("sku") == query.split("=")[1]
                and page.products[0].get("name"), f"{path}: wrong or missing Product JSON-LD")
        status, _, body = request(origin, path, "HEAD")
        require(status == 200 and not body, f"{path}: HEAD did not return HTTP 200 without a body")
        print(f"OK {url}: {page.titles[0]}")
    status, headers, _ = request(origin, "/?product=0")
    require(status == 404 and "noindex" in headers.get("X-Robots-Tag", "").lower(),
            f"Invalid product must return HTTP 404 and noindex (got HTTP {status})")



import contextlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

active = Path('/opt/sizey/hub/Caddyfile')
container = 'sizey-hub'
mounted = '/etc/caddy/Caddyfile'
def command(*argv):
    return subprocess.check_output(argv, stderr=subprocess.PIPE, timeout=35)
def read_live():
    return command('docker', 'exec', container, 'wget', '-qO-', 'http://127.0.0.1:2019/config/')
def caddy(*argv):
    return command('docker', 'exec', container, 'caddy', *argv)
def verify():
    check('https://sizey.ru', 'https://sizey.ru', 2)
def normalize_adapted(obj, temp_config):
    # Caddy injects the loaded Caddyfile path into each file server's hide list.
    if isinstance(obj, dict):
        if obj.get('handler') == 'file_server' and isinstance(obj.get('hide'), list):
            obj['hide'] = [mounted if path == temp_config else path for path in obj['hide']]
        for item in obj.values():
            normalize_adapted(item, temp_config)
    elif isinstance(obj, list):
        for item in obj:
            normalize_adapted(item, temp_config)

def diff_keys(a, b, prefix=''):
    if a == b:
        return []
    if isinstance(a,dict) and isinstance(b,dict):
        keys = []
        for k in sorted(a.keys() | b.keys()):
            # Print field names only, not matcher values or handler settings.
            if not re.fullmatch(r'[a-zA-Z0-9_]+', k):
                k = None
            if k is None or k not in a or k not in b:
                keys.append(prefix + '.<different fields>')
            else:
                keys.extend(diff_keys(a[k], b[k], prefix + '.' + k))
        return keys[:12]
    if isinstance(a,list) and isinstance(b,list) and len(a) == len(b):
        return [key for i,(x,y) in enumerate(zip(a,b)) for key in diff_keys(x,y,prefix+'['+str(i)+']')][:12]
    return [prefix]
def write_active(value):
    with active.open('r+b') as f:
        f.write(value)
        f.truncate()
        f.flush()
        os.fsync(f.fileno())

try:
    verify()
except (OSError, ValueError):
    print('Public metadata is not ready; validating the inner route.', flush=True)
else:
    sys.exit(0)

if not active.is_file() or active.is_symlink():
    sys.exit('Expected a regular inner Caddyfile; nothing changed.')
original = active.read_bytes()
if original != command('docker', 'exec', container, 'cat', mounted):
    sys.exit('Mounted Caddyfile differs from host file; nothing changed.')
source = original.decode('utf-8')
staged = stage(source)
anchor = re.search(ANCHOR, staged)
block = '\n' + '\n'.join(anchor[1] + line for line in ROUTE.splitlines())
start = anchor.end()
without = staged[:start] + staged[start + len(block):]
live = read_live()
if not live:
    sys.exit('Cannot obtain loaded Caddy configuration; nothing changed.')
candidates = {}
with tempfile.TemporaryDirectory(prefix='sizey-seo-') as tmp:
    remote = '/tmp/' + Path(tmp).name
    command('docker','exec',container,'mkdir','-m','700',remote)
    try:
        for name, value in [('before.json',live),('before.Caddyfile',without.encode()),('after.Caddyfile',staged.encode())]:
            path = Path(tmp) / name
            path.write_bytes(value)
            command('docker','cp',str(path),container+':'+remote+'/'+name)
            candidates[name] = remote + '/' + name
        adapted = {name: json.loads(caddy('adapt','--adapter','caddyfile','--config',candidates[name]))
                   for name in ('before.Caddyfile','after.Caddyfile')}
        for name, config in adapted.items():
            normalize_adapted(config, candidates[name])
        current = json.loads(live)
        if current == adapted['after.Caddyfile']:
            sys.exit('The SEO route is already loaded. Investigate the outer proxy; nothing changed.')
        if current != adapted['before.Caddyfile']:
            print('Config differences:', ', '.join(diff_keys(current, adapted['before.Caddyfile'])), flush=True)
            sys.exit('Other active Caddy settings differ from the expected baseline; nothing changed.')
        next_config = '/'.join([remote,'after.json'])
        path = Path(tmp) / 'after.json'
        path.write_text(json.dumps(adapted['after.Caddyfile']))
        command('docker','cp',str(path),container+':'+next_config)
        caddy('validate','--config',next_config)
        if read_live() != live or active.read_bytes() != original:
            sys.exit('Config changed concurrently; nothing changed.')
        backup = Path(tmp).name + '.Caddyfile'
        backup_path = active.with_name('before-' + backup)
        with open(backup_path, 'xb', opener=lambda p, flags: os.open(p, flags, 0o600)) as f:
            f.write(original)
        attempted = touched = False
        try:
            attempted = True
            caddy('reload','--config',next_config)
            verify()
            if active.read_bytes() != original:
                raise RuntimeError('File changed concurrently; refusing to overwrite.')
            if staged.encode() != original:
                touched = True
                write_active(staged.encode())
                if command('docker','exec',container,'cat',mounted) != staged.encode():
                    raise RuntimeError('Container mount did not see the persisted file.')
            print('Product route applied and verified.')
        except BaseException:
            try:
                if touched:
                    write_active(original)
            finally:
                if attempted:
                    caddy('reload','--config',candidates['before.json'])
                    print('Original Caddy configuration reloaded.', flush=True)
            raise
    finally:
        with contextlib.suppress(Exception):
            command('docker','exec',container,'rm','-rf',remote)
