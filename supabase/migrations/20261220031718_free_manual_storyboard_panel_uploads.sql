create table if not exists public.storyboard_manual_uploads(
 id uuid primary key default gen_random_uuid(),
 shot_id uuid not null unique references public.storyboard_shots(id) on delete restrict,
 episode_id uuid not null references public.episodes(id) on delete restrict,
 mime_type text not null check(mime_type in ('image/png','image/jpeg','image/webp')),
 size_bytes bigint not null check(size_bytes between 512 and 5000000),
 storage_path text not null unique,
 status text not null default 'pending' check(status in ('pending','completed')),
 asset_id uuid unique references public.media_assets(id) on delete restrict,
 requested_by uuid not null references auth.users(id),
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
alter table public.storyboard_manual_uploads enable row level security;
revoke all on public.storyboard_manual_uploads from public,anon,authenticated;
grant select,insert,update on public.storyboard_manual_uploads to service_role;