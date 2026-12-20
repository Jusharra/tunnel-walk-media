alter table public.release_packages
 add column if not exists video_specs_confirmed boolean not null default false,
 add column if not exists audio_mix_checked boolean not null default false,
 add column if not exists thumbnail_checked boolean not null default false;
create index if not exists production_artifacts_role_status on public.production_artifacts(episode_id,episode_version,role,status);