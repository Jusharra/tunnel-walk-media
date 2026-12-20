#!/usr/bin/env python3
"""Offline FFmpeg compositor for Tunnel Walk Media. No API calls or uploads.

Usage: python tools/assemble_episode.py path/to/episode-assembly.json
Input clip files should be in the same directory as the manifest, with names
shot-01.mp4, shot-02.mp4, etc. (or the local_file names in the manifest).
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

def run(args: list[str]) -> None:
    print("+", " ".join(args))
    subprocess.run(args, check=True)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path, help="Override output master path")
    parser.add_argument("--keep-intermediate", action="store_true")
    args = parser.parse_args()
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        parser.error("FFmpeg and ffprobe must be installed and available on PATH.")
    manifest_path = args.manifest.resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema_version") != 1:
        parser.error("Unsupported manifest schema version.")
    clips = manifest.get("clips")
    if not isinstance(clips, list) or not 1 <= len(clips) <= 24:
        parser.error("Manifest needs 1-24 numbered scenes.")
    root = manifest_path.parent
    output = (args.output or (root / "episode-master.mp4")).resolve()
    temp = root / ".tunnel-walk-encode"
    temp.mkdir(exist_ok=True)
    concat_file = temp / "concat.txt"
    intermediates: list[Path] = []
    try:
        for i, scene in enumerate(clips, 1):
            if not isinstance(scene, dict):
                parser.error(f"Scene {i} is not an object.")
            name = scene.get("local_file")
            if not isinstance(name, str) or Path(name).name != name or not name.endswith(".mp4"):
                parser.error(f"Scene {i} must have a safe local .mp4 filename.")
            source = (root / name).resolve()
            if not source.is_file():
                parser.error(f"Missing scene {i}: {source}. Download or render that clip first.")
            prepared = temp / f"shot-{i:02d}.mp4"
            run([
                "ffmpeg", "-hide_banner", "-y", "-i", str(source),
                "-map", "0:v:0", "-an",
                "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,"
                       "pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p",
                "-c:v", "libx264", "-preset", "medium", "-crf", "21",
                "-movflags", "+faststart", str(prepared)
            ])
            intermediates.append(prepared)
        # Only relative files created by this script enter the concat demuxer.
        concat_file.write_text("".join(f"file '{p.name}'\n" for p in intermediates), encoding="utf-8")
        joined = temp / "joined.mp4"
        run(["ffmpeg", "-hide_banner", "-y", "-f", "concat", "-safe", "0",
             "-i", str(concat_file), "-c", "copy", str(joined)])
        audio = manifest.get("optional_audio")
        audio_file: Path | None = None
        if isinstance(audio, dict) and isinstance(audio.get("local_file"), str):
            audio_name = audio["local_file"]
            if Path(audio_name).name != audio_name:
                parser.error("Unsafe audio filename in manifest.")
            potential = (root / audio_name).resolve()
            if potential.is_file():
                audio_file = potential
            else:
                print(f"Optional audio not present ({audio_name}); master will be silent.", file=sys.stderr)
        if audio_file:
            run(["ffmpeg", "-hide_banner", "-y", "-i", str(joined), "-i", str(audio_file),
                 "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
                 "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(output)])
        else:
            # YouTube accepts the result but add voice/music before final approval.
            run(["ffmpeg", "-hide_banner", "-y", "-i", str(joined),
                 "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                 "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac",
                 "-b:a", "128k", "-shortest", "-movflags", "+faststart", str(output)])
        run(["ffprobe", "-v", "error", "-show_entries",
             "format=duration,size:stream=codec_name,width,height,r_frame_rate",
             "-of", "json", str(output)])
        print(f"Master created: {output}")
        print("Review captions, licenses, audio mix, runtime and visual continuity manually.")
    finally:
        if not args.keep_intermediate:
            shutil.rmtree(temp, ignore_errors=True)
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
