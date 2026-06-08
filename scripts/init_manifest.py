from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import argparse
import json
import re


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def sanitize(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|]', " ", name)).strip()[:140]


def expected_audio_name(item: dict) -> str:
    return f"{str(item.get('sort_c', '')).zfill(2)}. {sanitize(item.get('resource_title', 'untitled'))}.mp3"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", required=True)
    parser.add_argument("--audio-dir", required=True)
    parser.add_argument("--course", required=True)
    parser.add_argument("--part", required=True)
    args = parser.parse_args()

    catalog_path = Path(args.catalog)
    audio_dir = Path(args.audio_dir)
    audio_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = audio_dir / "_manifest.json"

    data = json.loads(catalog_path.read_text(encoding="utf-8"))
    catalog = data["data"]["list"]
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {
            "version_note": f"{now_iso()} v01: Incremental Xiaoe replay audio capture manifest keyed by resource_id.",
            "course": args.course,
            "part": args.part,
            "created_at": now_iso(),
            "updated_at": now_iso(),
            "items": {},
        }

    items = manifest.setdefault("items", {})
    for item in catalog:
        rid = item["resource_id"]
        existing = items.get(rid, {})
        audio_name = existing.get("audio_file") or expected_audio_name(item)
        audio_path = audio_dir / audio_name
        status = existing.get("status", "pending")
        if audio_path.exists() and audio_path.stat().st_size > 0:
            status = "done"
        items[rid] = {
            **existing,
            "resource_id": rid,
            "sort_c": item.get("sort_c"),
            "title": item.get("resource_title"),
            "resource_type": item.get("resource_type"),
            "jump_url": item.get("jump_url"),
            "audio_file": audio_name,
            "status": status,
            "last_seen_at": now_iso(),
            "file_size": audio_path.stat().st_size if audio_path.exists() else existing.get("file_size", 0),
        }
        if status == "done":
            items[rid].setdefault("completed_at", now_iso())

    values = list(items.values())
    manifest["updated_at"] = now_iso()
    manifest["source_catalog"] = str(catalog_path)
    manifest["total_seen"] = len(catalog)
    manifest["total_done"] = sum(1 for item in values if item.get("status") == "done")
    manifest["total_pending"] = sum(1 for item in values if item.get("status") not in ("done", "source_unavailable", "no_audio_stream"))
    manifest["total_source_unavailable"] = sum(1 for item in values if item.get("status") == "source_unavailable")
    manifest["total_no_audio_stream"] = sum(1 for item in values if item.get("status") == "no_audio_stream")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "manifest": str(manifest_path),
        "seen": manifest["total_seen"],
        "done": manifest["total_done"],
        "pending": manifest["total_pending"],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

