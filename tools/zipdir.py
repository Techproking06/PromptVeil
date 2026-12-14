#!/usr/bin/env python3
"""Standard, battle-tested zip builder (Python stdlib only).

Usage: python tools/zipdir.py <source_dir> <archive_root_folder> <out.zip>

Writes <archive_root_folder>/<relative path> for every file under
<source_dir> — e.g. `python tools/zipdir.py ./stage promptveil-browser-guard out.zip`
produces `promptveil-browser-guard/manifest.json`, with correct local and
central headers (proper flags/method/CRC/sizes) and binary-safe handling.
"""
import os
import sys
import zipfile


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__, file=sys.stderr)
        return 2
    src, arcroot, out = sys.argv[1], sys.argv[2], sys.argv[3]
    names = []
    for root, dirs, files in os.walk(src):
        for name in files:
            full = os.path.join(root, name)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            names.append(rel)
    names.sort()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in names:
            zf.write(os.path.join(src, rel), f"{arcroot}/{rel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
