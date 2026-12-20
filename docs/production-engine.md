# Production Engine v1

One website at /admin, one Supabase backend. Production function: production-engine.

Owner/editor/producer may queue and execute jobs. Supported task kinds: script draft, storyboard, video direction and continuity review. Free creative brief mode assembles a usable prompt from an episode, world bible and arc; it is not model generated. Each job persists output and status without modifying canonical episode data or publishing.

Optional paid OpenAI Responses API mode is deployed but DISABLED by default. To enable later, set OPENAI_API_KEY and OPENAI_TEXT_MODEL securely in Supabase secrets (not Git or Netlify), verify provider-side billing caps, and explicitly enable app_settings production_engine.ai_enabled with privileged SQL. Estimated SQL spending reservations are not true provider billing limits. No video or image rendering or automated publishing is configured.

Next: owner browser test, real media adapters, editor approval of production artifacts, actual provider cost reconciliation, asynchronous workers with retries.
