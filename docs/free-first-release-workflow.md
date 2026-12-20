# Tunnel Walk Media — Free-first, end-to-end production

## Goal

Finish Episode 1 **The Tryout** using existing editorial-approved screenplay, local or manually produced video/audio, and manual YouTube Studio publication. **No paid AI generation is required** for this route. The platform records private asset approvals, human QA and release authorization.

## Implemented admin routes

- **Character Design**: visual canon, upload and approve reference art.
- **Production Engine**: existing text/prompt generation and approved-scene storyboard drafting.
- **Assets & Animation**: private direct uploads of scene clips, approved master videos, audio, thumbnails; optional FFmpeg local assembly manifest; asset approval & provenance.
- **Publishing Center**: select an approved master and optional thumbnail, enter YouTube title/description/tags, complete rights/quality attestations, run free QA, request explicit release approval, download master, open YouTube Studio and record the real published URL.

## Offline assembly

1. Produce or upload scene videos yourself, using animation software, local ComfyUI, Blender, a phone/camera, or editor.
2. For the six episode shots, export one MP4 per shot as `shot-01.mp4` ... `shot-06.mp4`.
3. In Assets & Animation, download the JSON assembly manifest.
4. Download the scene files from the private asset library. Rename the files to match the manifest and put them beside it.
5. On your computer with FFmpeg + ffprobe installed, from the cloned repository, run:
   `python tools/assemble_episode.py /path/to/episode-assembly.json`
6. Optional audio in the manifest can be a `audio.wav` file placed beside the manifest. The tool scales/pads to 1080×1920, 30fps H.264 with AAC audio and writes `episode-master.mp4`. Inspect it in a player.
7. Upload and approve the master MP4 in Assets & Animation. Create a thumbnail by upload if desired.
8. In Publishing Center, save metadata, manually verify all QA attestations, run QA and resolve blockers.
9. Request release approval; in Episode Studio, approve the release. This **does not** upload to YouTube.
10. Upload in YouTube Studio manually (start Private for the first test) and record its actual YouTube link in Publishing Center.

The private Supabase Storage service may impose file size, transfer or monthly billing limits. Larger files may require chunked/resumable upload infrastructure. Actual video encode fidelity is not machine-validated by the cloud; the QA form explicitly records human checks.

## Governance, security and idempotency

Only authorized `admin_members` may access the new Edge Function. Owners/editors review production assets, package metadata, QA and releases. Producers can upload. Direct browser table writes are revoked and RLS is active; manual uploads use short-lived signed upload tokens and server validation before finalization. Assets are review-required. Scripts remain version-locked. Package QA is invalidated if reviewed assets or release metadata change. Before publication, the episode must reach `release_approved` through existing Editorial Review; a guarded database function then records the real video URL and marks it published. All state changes have `workflow_events` audit records.

No YouTube OAuth keys or paid image/model keys need to be added to use this workflow. YouTube channel login occurs only in Google's YouTube Studio. The app does not automate upload, verify the external video really exists, fetch a YouTube video, or make any false claims that content is already published.

## Known follow-on integration tests

- Signed-upload round trip with an actual local MP4 under the configured Supabase Storage file-size cap.
- Review and save a master asset; run QA blocked→passed transitions.
- Verify existing Episode Studio release approval and actual YouTube URL recording after the owner completes the upload.
- Validate FFmpeg assembly using actual local clips in the user's own desktop environment. This cloud backend cannot execute files on the user's desktop.
