# Tunnel Walk Admin — first owner activation

Project: `nqvjfxsfijvrnjoqjawn`

The project currently has **no Auth users**. Do not auto-assign the first sign-up as an owner: that would permit account takeover if public registration is enabled.

## One-time setup
1. Open Supabase Dashboard → Tunnel Walk Media → Authentication → Users.
2. **Add user** using your own email. Set a strong unique password and mark the email confirmed only if you control it. Never share the password with ChatGPT.
3. In Supabase SQL Editor, run the following after replacing the placeholder with the exact email on that Auth user:

```sql
insert into public.admin_members (user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('YOUR_EMAIL_HERE')
  and email_confirmed_at is not null
on conflict (user_id) do update set role = excluded.role;
```

4. Verify one row was affected and confirm membership:

```sql
select m.role, u.email
from public.admin_members m
join auth.users u on u.id = m.user_id;
```

5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in **local** `apps/web/.env.local` (or Netlify site build environment), using **public** project URL and **publishable** key only.
6. Run `npm install`, then `npm run dev` at the repository root. Log in to the admin dashboard.

## Guardrails
- Anyone without an admin membership receives an access-denied response.
- Do not enable sign-ups for strangers for the admin tool. Configure Auth sign-up policy in the project dashboard.
- Never grant roles based on unverified user metadata or a browser-supplied claim.
- The deployed admin endpoint currently supports the GET episode list and reviews only. Production/publication automation is not enabled.
- An owner sign-in and end-to-end review test are still needed; no successful authenticated review is claimed yet.
