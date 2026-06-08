from __future__ import annotations

from pathlib import Path
import argparse
import json
import subprocess
import sys


def get_ffmpeg() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--bitrate", default="32k")
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        get_ffmpeg(),
        "-y",
        "-hide_banner",
        "-loglevel",
        "warning",
        "-i",
        args.url,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        args.bitrate,
        str(out.resolve()),
    ]
    subprocess.run(cmd, check=True)
    print(json.dumps({"out": str(out), "size": out.stat().st_size}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

