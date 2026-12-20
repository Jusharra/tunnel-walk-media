# Single-site deployment

Tunnel Walk Media is **one web application**, hosted as **one Netlify site**, with public pages and authenticated administration on the same origin:

- Public: `/`, `/sports`, `/originals`, `/episodes`
- Login: `/login`
- Owner/admin: `/admin`
- Backend: Supabase project `nqvjfxsfijvrnjoqjawn`, not Netlify Database.

## Provisioned Netlify site
- Site name: `tunnel-walk-media`
- Site ID: `b83218f1-a614-4bbf-9ba0-9cd98b36f5cd`
- Dashboard: https://app.netlify.com/projects/tunnel-walk-media
- Netlify serves one Vite SPA, including `/admin`.
- Build command and output path are checked in `netlify.toml`:
  - `npm run build`
  - `apps/web/dist`
- Public Supabase URL and **publishable** key are configured as Netlify environment variables (not stored in Git).
- No Supabase privileged key is needed on Netlify; server-side functions execute on Supabase.

## To connect GitHub for continuous deployment
In the Netlify dashboard for the new site, connect the existing GitHub repository
`Jusharra/tunnel-walk-media` as the deployment source and choose `main`.
GitHub authorization may require manual browser interaction. Confirm Netlify
recognizes the root `netlify.toml`, then run the first deployment.

## Access controls
The public content is available to visitors while drafts and admin data are restricted by Supabase RLS and server-side authorization. The React admin gate is **not** the security boundary by itself.

Only invite trusted Auth users; ensure each administrator has an explicit `admin_members` row. Do not create an auto-owner-on-first-signup trigger.

## Pending before release
- Verify `npm run build` in CI.
- Perform an authenticated owner sign-in, episode retrieval, and approval test.
- Verify redirects `/admin` and `/login` work after page reload.
- Add actual episode media, automated production workers and social integrations later.

## Public website releases

Publishing Studio uses the current approved MP4 and release QA. Owners and editors confirm the website premiere after Episode Studio approval. The publish_website_episode RPC checks the actor, version, package, master and storage record. The public website_catalog RPC and storage read policy expose only website releases. Playback uses one-hour signed URLs. Episode 1 keeps its existing static URL.

Select optional Instagram, Threads or YouTube drafts after preparing the package. Download the text before leaving. Post manually after verifying website playback. When sharing from Instagram to Threads, check for a successful share before publishing a second post.

This repository and its history are public. Keep drafts, private references and access-controlled collectibles out of Git and the public folder.

## Channel setup and programming

The owner opens Channels on the production domain and registers each listed callback with the corresponding developer app. Configure YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, INSTAGRAM_CLIENT_ID, INSTAGRAM_CLIENT_SECRET, THREADS_CLIENT_ID and THREADS_CLIENT_SECRET in Edge Function Secrets only. The social-connect function authenticates the owner, requires the production origin in browser CORS and stores returned credentials in Supabase Vault. Authorization saved means a grant was stored, not that it remains valid. Reconnect after expiry. Token refresh and automated posting are not enabled.

Network Studio controls public programming. Create a sport, series, league and team, then create profiles in Character Design. Use Network Studio to save an episode and attach cast before story review. The public site features the latest website release unless pinned. Use permanent, public HTTPS posters with the action on the right. Do not paste private reference URLs.
