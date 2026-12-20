# Visual canon → storyboard production pipeline

## Live architectural path
`episodes.script` (editorially approved, immutable version lock) → `storyboard_shots` (deterministic scene extraction: HOOK + numbered scenes) → `episode_entities` / `world_entities` → `character_designs` (official `approved`) → private `media_assets` (reference image) → OpenAI `/v1/images/edits` with base64 source images → `media_assets.kind=panel` and `production_jobs` → owner/editor storyboard visual review. 

The backend never trusts user-supplied public reference URLs or character IDs. It looks up approved image assets through server-side service-role queries, downloads the original bytes from private Supabase storage, verifies that character canon is still current and uses approved image input with an image-edit call. Visual similarity is *guided*, not guaranteed. Each rendered frame remains a private draft until explicitly approved.

## Authorizations and controls
- Free `prepare` produces one storyboard brief per actual scene in the **approved** canonical script version. Version is held on every shot.
- Paid `queue_panel` requires at least one recognized visible character with an approved design, no missing detected character references, pilot episode/stage gates, and per-provider production budget estimate.
- Paid `run_panel` verifies the original scene and reference manifest have not changed, claims the job through `claim_ai_production_job`, then sends the images to OpenAI **only on explicit user action**. Paid provider attempts count toward the existing pilot and budget limits even on failure.
- The legacy `media-generation` function refuses paid image-panel requests to prevent bypassing the official reference-lock path. Legacy free prompt previews and disabled synthetic audio are retained.
- Generated image provenance includes script version, shot number, model, approved character design IDs, reference asset IDs and job ID. All panel files are held in `production-private`.
- Shot approval/rejection is owner/editor-only, audited and does not release/publish content.
- No automatic API charges, no image generation, and no episode canon changes result from deployment. All previously approved story/character records are preserved.

## Limitations
The first image request using a real approved character image and valid provider billing has **not yet been performed**. The OpenAI images/edits JSON endpoint accepts `images:[{image_url:"data:image/...;base64,..."}]` on the current GPT Image models (official API docs); actual provider model permissions and credit balance still require a controlled paid test. Scene-to-character matching uses simple name detection and may miss unnamed people or nicknames; producers must review each scene's dependencies. Future production should expand identity tagging and add automated visual similarity QA.
