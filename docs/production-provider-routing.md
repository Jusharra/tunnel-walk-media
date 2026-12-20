# AI production routing — Claude for storytelling, OpenAI Sunburst for visuals

Based on the shared Dream and Hustle workflow: **storywriting and reference sheet prompts → storyboard still image → video animation**.

## Configuration (already placed by the owner in Supabase secrets)
- `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` — Claude Opus 5.5 script development.
- `OPENAI_API_KEY` and `OPENAI_IMAGE_MODEL` — GPT Image 2.6 Sunburst still image generation.
- `OPENAI_TEXT_MODEL` remains available for separate engineering use and diagnostics; it is no longer used by the story script job.
- `XAI_VIDEO_MODEL` is reported as configured/not configured by provider-health but no video rendering adapter is active. Do not queue video renders.
- Speech remains disabled.

## Workflow
- `production-engine` now queues `anthropic_text` instead of `openai_text` for paid text. Existing OpenAI failure rows are kept unchanged.
- Calls Anthropic Messages API `/v1/messages` with `anthropic-version: 2026-10-21` and `output_config.effort=low`, timeout 105 seconds (Supabase request maximum 150 seconds). If timeout occurs, it may still be billable — no automatic retry.
- Output is stored as `needs_review` in `production_jobs`, not copied into canonical episode scripts or published.
- The one-time pilot remains scoped to The Tryout in `producing` stage, one Claude script attempt per provider. Both prior failed OpenAI attempts are still auditable and not retried.
- Client UI exposes the Anthropic model availability diagnostic. Model listing is not proof of credit availability.
- A successful image model listing does not confirm endpoint parameter compatibility; verify via a single guarded generation test before wider use.
- Budget counters reserve estimated spend by current providers and will need provider usage/billing reconciliation before production expansion. No background workers or autopublishing.

Do not store keys in GitHub, browser environment variables, or public site files.
