# Media generation services

## Architecture
- Same public website + /admin, no second Netlify application.
- Supabase Edge Function: `media-generation` (JWT verified with Supabase Auth and `admin_members` in handler).
- Database: existing `production_jobs`, `media_assets`, `workflow_events` plus private bucket `production-private`.
- Content: fictional Bay City Ironhawks canon reused from existing episodes and world bible.
- Access: private bucket, signed URLs valid for 10 minutes, no direct public media read.
- Separate manually queued and executed jobs; previews assemble text briefs at **zero external AI cost**.
- Paid output stays in `review` and never automatically publishes or alters the story bible.

## Provider integrations
- Text: existing `production-engine` function uses OpenAI Responses API; paid execution defaults off.
- Images: OpenAI Images API `/v1/images/generations` with configurable `OPENAI_IMAGE_MODEL`; one low-quality 1024×1536 PNG per job.
- Narration: OpenAI Speech API `/v1/audio/speech` with configurable `OPENAI_SPEECH_MODEL`, coral synthetic voice, MP3.
  **The legacy Speech API models are scheduled to shut down 2027-01-06**; replace with a supported modern realtime/TTS provider before production rollout.
- Video rendering: **not connected**. The old OpenAI Sora video API has shut down; do not use obsolete endpoints. Evaluate a supported licensed video provider and implement durable async job polling before enabling spend.

## Manual prerequisites to enable billed generation
1. In the user's OpenAI API account, create scoped API credentials, set actual provider billing controls, and verify model access and current price.
2. In Supabase project `nqvjfxsfijvrnjoqjawn` → Edge Functions → Secrets, add `OPENAI_API_KEY`, `OPENAI_TEXT_MODEL` and `OPENAI_IMAGE_MODEL` (for example `gpt-image-2.6-flare`). Set `OPENAI_SPEECH_MODEL` only if using a still-supported Speech model and accept its retirement deadline.
3. Confirm actual costs, then update the protected `app_settings.production_engine` JSON flags explicitly using a privileged admin operation: `ai_enabled`, `image_enabled`, `voice_enabled` as appropriate.
4. Keep production spending disabled initially; use free previews to check prompt correctness. Defaults: estimated per-job $0.50, daily $2.00, monthly $10.00; image reservation $0.15, voice $0.05. **These are estimates, not financial guarantees**. API/provider hard caps are the source of truth.
5. Never put credentials in Netlify build vars, frontend VITE_* vars, GitHub, or chat.

## QA and known limits
- Production Edge and image/media service deployed, but no billed generation occurred and no provider key was configured by this workflow.
- Authenticated media API and signed URL user journey still require a browser smoke test.
- Current job execution is synchronous (one job per click). Long image tasks can time out and should move to resumable workers before high-volume production.
- Image generation uses text-only canon and does not yet perform reference-image editing or enforce identity consistency across frames. Further visual consistency evaluation required.
- Voice disclosure is required when synthetic narration is published.
