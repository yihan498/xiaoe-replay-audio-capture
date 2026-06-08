from __future__ import annotations

from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request, urlopen
import argparse
import json
import re
import subprocess

import imageio_ffmpeg


def fetch_bytes(url: str, timeout: int = 60) -> bytes:
    request = Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(request, timeout=timeout) as response:
        return response.read()


def localize_playlist(m3u8_url: str, work_dir: Path, stem: str) -> tuple[Path, float, int]:
    work_dir.mkdir(parents=True, exist_ok=True)
    raw = fetch_bytes(m3u8_url).decode("utf-8")
    raw_path = work_dir / f"{stem}.m3u8"
    raw_path.write_text(raw, encoding="utf-8")

    duration = 0.0
    segments = 0
    base = m3u8_url.rsplit("/", 1)[0] + "/"
    local_lines: list[str] = []
    for line in raw.splitlines():
        if line.startswith("#EXTINF:"):
            duration += float(line.split(":", 1)[1].split(",", 1)[0])
        if line.startswith("#EXT-X-KEY:"):
            match = re.search(r'URI="([^"]+)"', line)
            if match:
                key_url = match.group(1)
                key_bytes = fetch_bytes(key_url)
                key_path = work_dir / f"{stem}.key"
                key_path.write_bytes(key_bytes)
                line = re.sub(r'URI="[^"]+"', f'URI="{key_path.name}"', line)
        elif line and not line.startswith("#"):
            segments += 1
            line = urljoin(base, line)
        local_lines.append(line)

    local_path = work_dir / f"{stem}.local.m3u8"
    local_path.write_text("\n".join(local_lines) + "\n", encoding="utf-8")
    return local_path, duration, segments


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract mono MP3 audio from an HLS playlist URL.")
    parser.add_argument("--m3u8", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--work-dir", required=True)
    parser.add_argument("--stem", required=True)
    parser.add_argument("--bitrate", default="32k")
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    local_playlist, duration, segments = localize_playlist(args.m3u8, Path(args.work_dir), args.stem)
    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-y",
        "-hide_banner",
        "-loglevel",
        "warning",
        "-protocol_whitelist",
        "file,http,https,tcp,tls,crypto",
        "-allowed_extensions",
        "ALL",
        "-i",
        str(local_playlist.resolve()),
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
    print(json.dumps({"out": str(out), "size": out.stat().st_size, "duration": duration, "segments": segments}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

