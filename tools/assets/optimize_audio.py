#!/usr/bin/env python3
"""Re-encode public game audio at a mobile-friendly MP3 bitrate.

Original files are copied to a caller-selected backup directory before any
replacement. Existing backups are never overwritten. Attached cover art and
metadata are retained. A file is replaced only when duration stays within
0.25s and the output is smaller.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def duration(path: Path) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        check=True,
        capture_output=True,
        text=True,
    )
    return float(json.loads(result.stdout)["format"]["duration"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT / "client/public/music")
    parser.add_argument("--backup", type=Path, required=True, help="directory for reversible copies of originals")
    parser.add_argument("--bitrate", default="192k", help="target MP3 audio bitrate (default: 192k)")
    args = parser.parse_args()
    root = args.root.resolve()
    backup = args.backup.resolve()
    files = sorted(root.rglob("*.mp3"))
    original_total = 0
    optimized_total = 0
    converted = 0

    for source in files:
        relative = source.relative_to(root)
        backup_path = backup / relative
        backup_path.parent.mkdir(parents=True, exist_ok=True)
        if not backup_path.exists():
            shutil.copy2(source, backup_path)
        original_size = source.stat().st_size
        original_total += original_size
        original_duration = duration(source)
        fd, raw_temp = tempfile.mkstemp(prefix=f".{source.stem}.", suffix=".mp3", dir=source.parent)
        os.close(fd)
        temporary = Path(raw_temp)
        try:
            subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
                    "-map", "0", "-map_metadata", "0", "-c:a", "libmp3lame", "-b:a", args.bitrate,
                    "-c:v", "copy", str(temporary),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            optimized_duration = duration(temporary)
            if abs(original_duration - optimized_duration) > 0.25:
                raise RuntimeError(f"duration changed by {optimized_duration - original_duration:.3f}s")
            optimized_size = temporary.stat().st_size
            if optimized_size < original_size:
                os.replace(temporary, source)
                converted += 1
            else:
                optimized_size = original_size
            optimized_total += optimized_size
            print(f"{relative}: {original_size:,} -> {optimized_size:,} bytes, {original_duration:.2f}s")
        finally:
            temporary.unlink(missing_ok=True)

    saved = original_total - optimized_total
    print(f"converted {converted}/{len(files)} files; saved {saved:,} bytes ({saved / max(1, original_total):.1%}); originals: {backup}")


if __name__ == "__main__":
    main()
