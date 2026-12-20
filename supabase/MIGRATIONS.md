# Migration tracking
Remote Supabase project: `nqvjfxsfijvrnjoqjawn` (US West).
Remote migration version: `20261220003834_initial_tunnel_walk_backend`.

The versioned SQL file captures the existing remote DDL. Do not manually replay it against this same remote project; migration history already contains the version. Use `seed.sql` only for fresh environments, or where records are absent.

Baseline: 13 application tables with RLS **enabled but no policies**. Access remains closed to app clients pending explicit public-published-read rules, admin membership rules and service-only job actions. No credentials belong in Git.

Airtable World Bible / Story Arcs / Episodes / Posts are not yet imported. Supabase is the only intended active backend, Netlify is hosting, and GitHub is source control.
