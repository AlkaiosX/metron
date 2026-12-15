#!/usr/bin/env python3
"""Build the portable Metron HTML from the current static source, without dependencies.
Run from any working directory: python3 scripts/build_offline.py
The default output is metron-offline.html in the repository root.
"""
from __future__ import annotations
import argparse
import base64
import mimetypes
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

class Attributes(HTMLParser):
    def __init__(self, text: str):
        super().__init__()
        self.attrs: dict[str, str] = {}
        self.feed(text)
    def handle_starttag(self, tag, attrs):
        self.attrs = dict(attrs)
    handle_startendtag = handle_starttag

def local_file(reference: str) -> Path:
    path = (ROOT / reference.split('?', 1)[0]).resolve()
    if not path.is_relative_to(ROOT):
        raise ValueError('Asset path escapes the repository')
    return path

def data_url(reference: str) -> str:
    path = local_file(reference)
    mime = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    return 'data:' + mime + ';base64,' + base64.b64encode(path.read_bytes()).decode('ascii')

def build() -> str:
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    def link(match):
        tag = match.group(0)
        attrs = Attributes(tag).attrs
        href, rel = attrs.get('href', ''), attrs.get('rel', '')
        if rel == 'stylesheet':
            text = local_file(href).read_text(encoding='utf-8')
            if href.split('?', 1)[0] == './static/scenery.css':
                # Resolve only the app's own scene images. No external URL fetching.
                def scene(match):
                    image = local_file('static/' + match.group(1))
                    payload = base64.b64encode(image.read_bytes()).decode('ascii')
                    return 'url("data:image/webp;base64,' + payload + '")'
                text = re.sub(r'url\("(scenery/[a-z]+\.webp)"\)', scene, text)
            return '<style>\n' + text.replace('</style', '<\\/style') + '\n</style>'
        if rel == 'manifest':
            return ''
        if rel in ('icon', 'apple-touch-icon') and href.startswith('./'):
            return tag.replace(href, data_url(href))
        return tag
    html = re.sub(r'<link\b[^>]*>', link, html, flags=re.IGNORECASE)
    def script(match):
        tag = match.group(0)
        attrs = Attributes(tag.split('>', 1)[0] + '>').attrs
        src = attrs.get('src')
        if not src:
            return tag
        text = local_file(src).read_text(encoding='utf-8')
        return '<script>\n' + text.replace('</script', '<\\/script') + '\n</script>'
    html = re.sub(r'<script\b[^>]*>[\s\S]*?</script\s*>', script, html, flags=re.IGNORECASE)
    def image(match):
        tag = match.group(0)
        src = Attributes(tag).attrs.get('src', '')
        return tag.replace(src, data_url(src)) if src.startswith('./') else tag
    html = re.sub(r'<img\b[^>]*>', image, html, flags=re.IGNORECASE)
    css = (ROOT / 'static/clarity.css').read_text(encoding='utf-8')
    js = (ROOT / 'static/clarity.js').read_text(encoding='utf-8')
    html = html.replace('</head>', '<style>\n' + css + '\n</style><script>window.MetronPortable=true;</script></head>')
    html = html.replace('</body>', '<script>\n' + js.replace('</script', '<\\/script') + '\n</script></body>')
    return html

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'metron-offline.html')
    args = parser.parse_args()
    try:
        result = build()
        args.output.write_text(result, encoding='utf-8')
    except (OSError, ValueError) as error:
        parser.exit(1, 'Build failed: ' + str(error) + '\n')
    print('Built ' + str(args.output) + ' (' + str(len(result.encode('utf-8'))) + ' bytes)')
