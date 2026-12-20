# Character Design Studio — architecture and operator guide

## Scope
The Character Design Studio is an authenticated admin page linked to existing `world_entities` fictional characters, including Marcus Reed, Coach Della Price, Nana June, Tre Vance and Lenny.

### Capabilities
- Read existing character reference sheet, visual look notes, prompt snippet, role and canonical revision.
- Save owner/editor-approved changes to visual canon with full before/after snapshots in `character_profile_revisions`, optimistic version lock and audit event.
- Create free, immutable character design briefs for model sheet, portrait, expressions or wardrobe. Prompt contains existing canon and optional user art direction, stored by design version.
- Upload PNG/JPEG/WebP references <=5 MB via authenticated Edge Function, binary signature and size validation. Store privately in Supabase `production-private` bucket, index in `media_assets`, issue ten-minute signed preview links.
- Review designs: approve one active canonical visual reference per character; reject/request changes with mandatory explanation. Approval is atomic via service-role-only RPC `review_character_design`, supersedes previous design, updates `world_entities.metadata.approved_character_design_id` and `approved_character_asset_id`, and increments canonical version.
- Preserve old designs and assets for history; no automatic deletion. All changes are logged via `workflow_events`.
- Optional Sunburst paid image pilot: owner explicitly authorizes at most one `character_sheet` image job, estimated $0.40, raising app daily estimate from $1.50 to $1.90 and keeping monthly estimate $2.00. These are estimates, not provider billing hard limits. Queue is free; separately clicking Run invokes OpenAI image generation. Allowed only for a character linked to approved Episode 1 and enforced by the existing atomic budget-claim RPC. Output is private and review-required. Failed attempts still count toward pilot quota/budget reserve.
- Canon version checks prevent approval or paid rendering of drafts based on outdated character profiles.

### Security and billing
Only authenticated `admin_members` can use the Edge Function. Owners/editors may change canon or approve/reject designs; producers may create briefs/upload/queue/run. No direct `anon`/`authenticated` table grants; new tables are RLS enabled and service-role-only. The OpenAI API key and Supabase service role stay server-side. Never authorize paid runs automatically.

### Limits / next integration
A character's approved image is identified in metadata as a **private source asset**. Storyboard and video generation must consume approved image bytes as image references through a supported provider endpoint before claiming visual identity *lock*; textual prompt consistency alone is not a guarantee. The next foundation module is cross-episode visual continuity and storyboard reference-image consumption.

No image generated, canon altered, or spending authorization recorded by this deployment.
