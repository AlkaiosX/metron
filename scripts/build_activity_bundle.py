#!/usr/bin/env python3
"""Build a reproducible source-and-installer package for Metron activity capture.

Run with Python 3.9+ from any directory. No third-party packages are required.
No compiled executable, local settings, browser records or credentials are read.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import stat
import zipfile

ROOT = Path(__file__).resolve().parents[1]
STAMP = (2026, 12, 10, 0, 0, 0)
FILES = [
    'chrome-extension/activity-core.js',
    'chrome-extension/background.js',
    'chrome-extension/content.js',
    'chrome-extension/manifest.json',
    'chrome-extension/popup.css',
    'chrome-extension/popup.html',
    'chrome-extension/popup.js',
    'macos-companion/MetronActivityHost.swift',
    'macos-companion/install.command',
    'macos-companion/uninstall.command',
    'macos-companion/README.md',
    'macos-companion/protocol-smoke-test.cjs',
    'macos-companion/installer-smoke-test.cjs',
    'docs/ACTIVITY-TRACKING.md',
    'docs/ACTIVITY-PROTOCOL.md',
]


def build(output: Path) -> int:
    entries = {name: ROOT / name for name in FILES}
    entries['START-HERE-el.md'] = ROOT / 'docs/ACTIVITY-SETUP-el.md'
    manifest = json.loads(entries['chrome-extension/manifest.json'].read_text(encoding='utf-8'))
    if manifest.get('manifest_version') != 3 or manifest.get('name') != 'Metron Mini':
        raise ValueError('Unexpected extension manifest')
    for source in entries.values():
        if source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(ROOT):
            raise ValueError('Missing or unsafe source: ' + str(source))
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, source in sorted(entries.items()):
            info = zipfile.ZipInfo(name, date_time=STAMP)
            info.create_system = 3
            mode = 0o755 if name.endswith('.command') else 0o644
            info.external_attr = (stat.S_IFREG | mode) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, source.read_bytes(), compresslevel=9)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None or len(archive.infolist()) != len(entries):
            raise ValueError('Bundle verification failed')
        for name, source in entries.items():
            if archive.read(name) != source.read_bytes():
                raise ValueError('Bundle content differs: ' + name)
    return len(entries)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'downloads/metron-activity-mac.zip')
    args = parser.parse_args()
    try:
        count = build(args.output)
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        parser.exit(1, 'Build failed: ' + str(error) + '\n')
    print(f'Built {args.output} ({count} source files, {args.output.stat().st_size} bytes)')
