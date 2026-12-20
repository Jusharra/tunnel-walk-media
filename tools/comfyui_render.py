#!/usr/bin/env python3
"""Render Tunnel Walk Media storyboard prompts with your LOCAL ComfyUI server.

No cloud AI APIs, credentials or automatic publishing are used.
Requires ComfyUI running at http://127.0.0.1:8188 and a working API-format workflow
with the required models/nodes already installed on your own computer.

Usage:
  python tools/comfyui_render.py tunnel-walk-storyboard-local-prompts.json \
    --workflow-api my_comfyui_workflow_api.json --positive-node 6
"""
from __future__ import annotations

import argparse
import copy
import json
import pathlib
import random
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

def get_json(url: str):
    with urllib.request.urlopen(url, timeout=20) as resp:
        return json.load(resp)

def post_json(url: str, payload: object):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data,
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=pathlib.Path, help="Local storyboard prompt JSON exported from Tunnel Walk")
    parser.add_argument("--workflow-api", type=pathlib.Path, required=True,
        help="ComfyUI workflow saved in API format, NOT the UI graph format")
    parser.add_argument("--positive-node", required=True,
        help="Node id of your positive CLIPTextEncode node")
    parser.add_argument("--endpoint", default="http://127.0.0.1:8188")
    parser.add_argument("--output-dir", type=pathlib.Path, default=pathlib.Path("generated-panels"))
    parser.add_argument("--seed-node", help="Optional KSampler node id")
    parser.add_argument("--timeout-seconds", type=int, default=600)
    args = parser.parse_args()

    url=urllib.parse.urlparse(args.endpoint)
    if url.scheme!="http" or url.hostname not in ("127.0.0.1","localhost") or url.username or url.password:
        parser.error("Only local http://127.0.0.1 or http://localhost ComfyUI endpoints are allowed.")
    base=args.endpoint.rstrip("/")
    if args.timeout_seconds<30 or args.timeout_seconds>3600:
        parser.error("Timeout must be between 30 and 3600 seconds.")
    project=json.loads(args.manifest.read_text(encoding="utf-8"))
    scenes=project.get("scenes")
    if not isinstance(scenes,list) or not 1<=len(scenes)<=24:
        parser.error("Expected 1-24 scene prompts.")
    workflow=json.loads(args.workflow_api.read_text(encoding="utf-8"))
    if not isinstance(workflow,dict) or args.positive_node not in workflow:
        parser.error("Positive text node was not found in API workflow.")
    node=workflow[args.positive_node]
    if node.get("class_type")!="CLIPTextEncode" or not isinstance(node.get("inputs"),dict):
        parser.error("Positive node must be a CLIPTextEncode with inputs.text.")
    if args.seed_node is not None and args.seed_node not in workflow:
        parser.error("Seed node not found.")
    output=args.output_dir.resolve()
    output.mkdir(parents=True,exist_ok=True)
    # Confirm server is available before submitting anything.
    status=get_json(base+"/system_stats")
    print("Connected to local ComfyUI:",bool(status))
    for i,scene in enumerate(scenes,1):
        name=scene.get("local_image_name","")
        if not isinstance(name,str) or pathlib.Path(name).name!=name or not name.endswith(".png"):
            parser.error(f"Scene {i} has unsafe or missing output filename.")
        prompt=scene.get("prompt")
        if not isinstance(prompt,str) or len(prompt)<40 or len(prompt)>12000:
            parser.error(f"Scene {i} prompt is missing or invalid.")
        target=output/name
        if target.exists():
            print("Already exists, skipping:",target)
            continue
        flow=copy.deepcopy(workflow)
        flow[args.positive_node]["inputs"]["text"]=prompt
        if args.seed_node:
            seed_inputs=flow[args.seed_node].get("inputs",{})
            if "seed" not in seed_inputs:
                parser.error(f"Seed node {args.seed_node} does not expose inputs.seed.")
            seed_inputs["seed"]=random.randint(0,2**48-1)
        queued=post_json(base+"/prompt",{"prompt":flow,"client_id":str(uuid.uuid4())})
        pid=queued.get("prompt_id")
        if not pid:
            raise RuntimeError("ComfyUI declined the prompt: "+str(queued)[:700])
        print(f"Scene {i}/{len(scenes)} submitted to local ComfyUI; ID {pid}")
        deadline=time.monotonic()+args.timeout_seconds
        images=[]
        while time.monotonic()<deadline:
            hist=get_json(base+"/history/"+urllib.parse.quote(str(pid)))
            record=hist.get(pid) if isinstance(hist,dict) else None
            if record:
                if record.get("status",{}).get("status_str")=="error":
                    raise RuntimeError("ComfyUI generation failed: "+str(record["status"])[:800])
                for out in record.get("outputs",{}).values():
                    images.extend(out.get("images",[]))
                if images:
                    break
            time.sleep(2)
        if not images:
            raise RuntimeError(f"No image was returned for scene {i}; check local ComfyUI queue/history.")
        image=images[0]
        params=urllib.parse.urlencode({
          "filename":image["filename"],
          "subfolder":image.get("subfolder",""),
          "type":image.get("type","output")
        })
        with urllib.request.urlopen(base+"/view?"+params,timeout=60) as resp:
            result=resp.read(20_000_001)
        if len(result)>20_000_000 or not result.startswith(b"\x89PNG\r\n\x1a\n"):
            raise RuntimeError("Unexpected or oversized ComfyUI output; expected PNG.")
        target.write_bytes(result)
        print("Saved:",target)
    print("Done. Upload and review each scene image in Tunnel Walk Media's Storyboard Pipeline.")
    print("Canonical identity: load approved character image references into the ComfyUI workflow")
    print("(e.g. via IP-Adapter or equivalent local reference conditioning); text prompts alone do not lock faces.")
    return 0

if __name__=="__main__":
    raise SystemExit(main())
