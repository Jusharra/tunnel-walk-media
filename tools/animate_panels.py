#!/usr/bin/env python3
"""Turn locally created storyboard PNGs into gently animated vertical MP4 clips.

No AI API, cloud endpoint or GPU required; uses locally installed FFmpeg.
This creates camera motion (Ken Burns effect), NOT articulated character motion.

Example:
  python tools/animate_panels.py tunnel-walk-storyboard-local-prompts.json \
    --panel-dir generated-panels --output-dir episode-clips
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path

def scene_duration(heading: str) -> int:
    match=re.search(r"\((\d+):(\d+)-(\d+):(\d+)\)",heading)
    if not match:
        raise ValueError(f"Scene heading lacks MM:SS-MM:SS timestamps: {heading!r}")
    a,b,c,d=map(int,match.groups())
    duration=(c*60+d)-(a*60+b)
    if duration<1 or duration>90:
        raise ValueError("Scene duration must be between 1 and 90 seconds.")
    return duration

def main() -> int:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path,help="Storyboard prompts JSON exported from Production Engine")
    parser.add_argument("--panel-dir",type=Path,default=Path("generated-panels"))
    parser.add_argument("--output-dir",type=Path,default=Path("episode-clips"))
    parser.add_argument("--dry-run",action="store_true",help="Validate inputs and print FFmpeg commands")
    parser.add_argument("--overwrite",action="store_true",help="Replace existing locally generated shots")
    args=parser.parse_args()
    data=json.loads(args.manifest.read_text(encoding="utf-8"))
    if data.get("schema_version")!=1:
        parser.error("Expected storyboard manifest schema_version=1")
    scenes=data.get("scenes")
    if not isinstance(scenes,list) or not 1<=len(scenes)<=24:
        parser.error("A storyboard manifest must contain 1-24 scenes.")
    if not args.dry_run and not shutil.which("ffmpeg"):
        parser.error("Install FFmpeg and ensure ffmpeg is on PATH.")
    output=args.output_dir.resolve()
    output.mkdir(parents=True,exist_ok=True)
    for i,scene in enumerate(scenes,1):
        name=scene.get("local_image_name")
        if not isinstance(name,str) or Path(name).name!=name or not name.lower().endswith(".png"):
            parser.error(f"Scene {i} needs a safe PNG filename.")
        image=(args.panel_dir/name).resolve()
        if not image.is_file():
            parser.error(f"Missing input storyboard image: {image}")
        seconds=scene_duration(str(scene.get("scene_title","")))
        frames=seconds*30
        target=output/f"shot-{i:02d}.mp4"
        if target.is_file() and not args.overwrite:
            print(f"Scene {i} already rendered, skipping: {target}")
            continue
        # Progressive zoom and centered crop, for an animated-comic camera movement.
        filters=(
          "scale=1080:1920:force_original_aspect_ratio=increase,"
          "crop=1080:1920,setsar=1,"
          "zoompan=z='min(zoom+0.00028,1.12)':"
          "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
          "d=1:s=1080x1920:fps=30,format=yuv420p"
        )
        cmd=["ffmpeg","-hide_banner","-y" if args.overwrite else "-n",
             "-loop","1","-framerate","30","-i",str(image),
             "-vf",filters,"-frames:v",str(frames),
             "-an","-c:v","libx264","-preset","medium","-crf","21",
             "-pix_fmt","yuv420p","-movflags","+faststart",str(target)]
        print(f"Scene {i}: {seconds}s -> {target}")
        if not args.dry_run:
            subprocess.run(cmd,check=True)
        else:
            print(" ".join(cmd))
    print("Combine the numbered clips with tools/assemble_episode.py.")
    print("Remember to add and review soundtrack, narration, readable captions and licensing.")
    return 0

if __name__=="__main__":
    raise SystemExit(main())
