# Free/local production provider bridge

Tunnel Walk Media supports a **zero paid AI API** workflow by using local tools and manual uploads.

## Image storyboards — ComfyUI local connection

1. Install ComfyUI on your own computer and a compatible local image model. GPU capacity is hardware-specific.
2. In Tunnel Walk Media → Production Engine → Storyboard Pipeline, click **Download local ComfyUI scene prompts**.
3. In ComfyUI, build a working text-to-image workflow using your locally installed checkpoint. Export it in **API format** to `my_comfyui_workflow_api.json`.
4. Find the positive `CLIPTextEncode` node ID in that JSON, and run:
   `python tools/comfyui_render.py tunnel-walk-storyboard-local-prompts.json --workflow-api my_comfyui_workflow_api.json --positive-node 6`
   Substitute your positive node ID for `6`.
5. The helper communicates **only with local** `http://127.0.0.1:8188`. Generated images are saved into `generated-panels`.
6. To maintain actual character likeness consistency, add approved canonical image references to your local ComfyUI workflow using an appropriate reference-conditioning technique supported by your installed nodes/model. The generic text prompt alone cannot guarantee identity.
7. Upload PNGs one at a time under the corresponding storyboard scenes using **Upload local storyboard frame · Free**. Then review/approve them in the workspace.

ComfyUI and model installations are **not** present on the hosted Netlify app or automatically installed on your personal desktop. The connector can only operate when invoked from your own computer with ComfyUI running.

## Audio — offline Windows draft narration

On a compatible Windows machine with System.Speech voices:

`powershell.exe -File tools/local_voice.ps1 -TextFile lines.txt -OutputPath voiceover.wav`

The user should verify license terms for the particular voice if the recording will be used commercially. Original human-recorded dialogue is another API-free route. Upload recordings in Assets & Animation.

## Video — FFmpeg

`python tools/assemble_episode.py /path/to/episode-assembly.json`

The browser exports the manifest. Export shot clips as numbered MP4s, put them beside it, optionally add audio, assemble locally, review the output, then upload an approved master.

## Safety

There is no cloud AI generation request or payment triggered by local scripts. Local electricity, GPU hardware, Supabase Storage transfer and other service costs may still apply. No publishing occurs until a human completes the release approval and uses YouTube Studio.

The local scripts are *operator-run tools*, not a claim that Tunnel Walk controls the user's local computer. The server-side integration accepts the results through private signed uploads and preserves provenance.
