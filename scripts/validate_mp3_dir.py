from __future__ import annotations

from pathlib import Path
import argparse
import json
import subprocess

import imageio_ffmpeg


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio-dir", required=True)
    args = parser.parse_args()

    audio_dir = Path(args.audio_dir)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    results = []
    for mp3 in sorted(audio_dir.glob("*.mp3")):
        if mp3.stat().st_size <= 0:
            results.append({"file": mp3.name, "ok": False, "size": mp3.stat().st_size, "error": "empty file"})
            continue
        cmd = [ffmpeg, "-v", "error", "-i", str(mp3.resolve()), "-f", "null", "-"]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        results.append({
            "file": mp3.name,
            "ok": proc.returncode == 0,
            "size": mp3.stat().st_size,
            "error": (proc.stderr or "").strip(),
        })
    out = audio_dir / "_validation.json"
    out.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    bad = [r for r in results if not r["ok"]]
    print(json.dumps({"checked": len(results), "bad": len(bad), "validation": str(out)}, ensure_ascii=False))
    if bad:
        print(json.dumps(bad, ensure_ascii=False, indent=2))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

