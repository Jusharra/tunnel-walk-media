# Claude 400 — Diagnostic correction (2026-12-19 PST)

Tunnel Walk script job `cbfdf12f-cd48-43f6-b8b1-9e2672a9a4f0` failed with Anthropic HTTP 400 `invalid_request_error`. Model listing confirmed its existence, but the former handler discarded `error.message`, so the exact cause was unavailable. This does not establish the source was the model or parameters: Anthropic also documents 400 when organization/workspace spend limits are reached.

Changes:
- Preserve the Anthropic error's **sanitized** `error.message` in admin-visible job error details (<=300 chars persisted). Do not log raw secrets or prompts.
- On authenticated provider-health GET, query Anthropic's free `POST /v1/messages/count_tokens` endpoint with the configured model, system message, `output_config.effort`, and example user message. Show success/validation failure without generating a script.
- A successful token count validates basic request structure, **not billing limits, output generation, or the full episode payload**. If it fails, the returned error text usually identifies malformed fields or account restrictions.
- Previous failed provider jobs are left unchanged; no paid retries are made. Existing cumulative reservation caps remain in force. Do not change budgets to force a new attempt without owner confirmation.

Official Anthropic API docs: `https://platform.claude.com/docs/en/build-with-claude/token-counting` and `https://platform.claude.com/docs/en/api/errors`.
