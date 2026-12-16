"""CI check verifying 8-language i18n key parity for both frontend and backend locale files."""

from __future__ import annotations

import json
import sys
from pathlib import Path

LOCALES = ("en", "hi", "mr", "ta", "te", "bn", "gu", "pa")
REPO_ROOT = Path(__file__).resolve().parents[1]


def flatten(data: dict, prefix: str = "") -> dict[str, object]:
    out: dict[str, object] = {}
    for key, value in data.items():
        if key == "_reviewed":
            continue
        full = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict):
            out.update(flatten(value, full))
        else:
            out[full] = value
    return out


def verify_dir(label: str, directory: Path) -> bool:
    en_file = directory / "en.json"
    if not en_file.is_file():
        print(f"[FAIL] {label}: missing {en_file}")
        return False
    en_keys = flatten(json.loads(en_file.read_text(encoding="utf-8")))
    ok = True
    for code in LOCALES:
        target = directory / f"{code}.json"
        if not target.is_file():
            print(f"[FAIL] {label}: missing {target.name}")
            ok = False
            continue
        keys = flatten(json.loads(target.read_text(encoding="utf-8")))
        missing = sorted(set(en_keys) - set(keys))
        extra = sorted(set(keys) - set(en_keys))
        empty = sorted(k for k, v in keys.items() if not isinstance(v, str) or not v.strip())
        if missing:
            print(f"[FAIL] {label}/{code}.json missing keys: {missing}")
            ok = False
        if extra:
            print(f"[FAIL] {label}/{code}.json extra keys: {extra}")
            ok = False
        if empty:
            print(f"[FAIL] {label}/{code}.json empty/invalid keys: {empty}")
            ok = False
    if ok:
        print(f"[OK]   {label}: {len(LOCALES)} locales verified ({len(en_keys)} keys each).")
    return ok


def main() -> int:
    fe_ok = verify_dir("frontend/messages", REPO_ROOT / "frontend" / "messages")
    be_ok = verify_dir("backend/app/core/locales", REPO_ROOT / "backend" / "app" / "core" / "locales")
    return 0 if (fe_ok and be_ok) else 1


if __name__ == "__main__":
    raise SystemExit(main())
