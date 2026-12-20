# Tunnel Walk Media — Editorial Approval Center

The Production Engine now exposes an explicit owner/editor decision workflow for complete Claude screenplay jobs.

## Review actions

- **Approve and save:** transactional database operation verifies `needs_review`, `quality_status=complete`, provider natural stop, expected `END_OF_SCRIPT` marker, current episode version, and `producing` stage. Saves the generated script as `episodes.script`, increments `content_version`, records old/new script snapshots in `script_reviews`, updates the production job and writes an audit event. No public distribution, image generation or publication is triggered.
- **Request changes:** saves a mandatory editorial explanation and a review snapshot; preserves `episodes.script` unchanged. The draft job becomes `canceled` to prevent duplicate decisions.
- **Reject:** same safety characteristics as Request changes.
- **Duplicate or stale decisions:** blocked atomically by unique `script_reviews.job_id` and episode/job version guards.
- **Permission:** Edge function validates an active authenticated admin; only `owner` and `editor` may review. The RPC is executable solely by `service_role`; raw browser SQL writes are revoked and RLS enabled on the history table.
- **Review history:** authenticated admin may see prior decisions. The table is private; review history is returned through the authenticated production Edge Function.

The complete Tryout job is currently awaiting the user's decision; it was **not automatically approved** by deployment.
