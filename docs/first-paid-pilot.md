# The Tryout — Controlled Astra / Sunburst Production Pilot

Scope: **existing website /admin only**. No automatic releases, image/video publishing, or background workers.

Provider model IDs remain Supabase Edge Function secrets. Selected model IDs have been reported available by the owner in the provider diagnostic UI; **model listing is not proof of a successful paid generation**.

Manual controls:
1. In Episode Studio, select The Tryout and click **Approve** for its story. This transitions to story_approved.
2. Choose **Authorize production** and approve. This transitions to producing.
3. Under Production Engine, choose **The Tryout → Script draft → AI text draft**, queue and Run. Review the saved text; it does not rewrite the episode.
4. Under Media Generation, choose **The Tryout → Visual storyboard panel → AI generation**, queue and Run. Review the private JPEG panel in the asset library.
5. No approval or publishing of either asset is automatic.

Pilot allowlist and concurrency checks run in the Postgres claim function: one Astra script and one Sunburst image for The Tryout. No other paid jobs can claim execution; failed attempts also consume the allowance because providers may bill on failures. The image uses high-quality 1024×1536 JPEG output.

Estimated budget reservations: up to $0.50/job, $1.00/day, $2.00/month; script reserves $0.50 and image reserves $0.40. These are **estimates, not provider-side hard billing caps**. Verify OpenAI project billing settings separately. Voice and background automation remain off.

This pilot was activated in Supabase but no billed generation call or editorial approval has been performed by these deployment operations. All actions require authenticated owner/editor/producer checks; the owner manually approves the content.
