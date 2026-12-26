# SPDX-License-Identifier: Apache-2.0
"""Paczka do instalacji w XBPM: ``python scripts/pack.py`` → ``dist/xbpm-voice.zip``."""

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = ["addon.json", "LICENSE", "NOTICE", "README.md", "README.pl.md"]
TREES = [("python", "*.py"), ("web", "*.js")]


def main() -> None:
    version = json.loads((ROOT / "addon.json").read_text(encoding="utf-8"))["version"]
    target = ROOT / "dist" / "xbpm-voice.zip"
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:
            archive.write(ROOT / name, name)
        for folder, pattern in TREES:
            for path in sorted((ROOT / folder).rglob(pattern)):
                archive.write(path, path.relative_to(ROOT).as_posix())
    print(f"{target} (wersja {version})")


if __name__ == "__main__":
    main()
