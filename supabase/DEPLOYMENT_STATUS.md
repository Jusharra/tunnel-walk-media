# Current backend status

Supabase project: `nqvjfxsfijvrnjoqjawn`. These SQL migration filenames mirror the deployed project migration history. Do **not** reapply them to the existing project; Supabase already registered their versions.

| Version | Purpose |
|---|---|
| 20261220003834 | Initial 13-table schema |
| 20261220004639 | Published read and staff RLS |
| 20261220004646 | Protected mutations, import provenance fields |
| 20261220004717 | Explicit removal of client write grants |
| 20261220004735 | Atomic, role-gated episode review RPC |

The `admin-episodes` Edge Function is deployed and requires an authenticated user JWT. It returns 403 to users without an `admin_members` row. **No admin account exists yet**; create a user through the intended Auth sign-up process, then grant that user's UUID an `owner` row with a privileged operator action. Do not accept user-provided role claims.

Airtable import: 9 World Bible entities, 1 story arc, 4 episodes, 14 episode/entity relationships. Imported as drafts. No posts existed. Full source fields are preserved in private `metadata` or `migration_source` JSON, including text prompts and attachment references. External attachment bytes are not yet migrated to Supabase Storage. Airtable records remain unchanged.

Future: configure storage policies, admin identity, a production worker with budgets, and outbound social OAuth credentials. The `admin-episodes` deployment has not yet been tested end-to-end with an authenticated owner because no Auth user exists.
