
create table if not exists public.production_artifacts (
 id uuid primary key default gen_random_uuid(),
 episode_id uuid not null references public.episodes(id) on delete restrict,
 episode_version integer not null check(episode_version>0),
 asset_id uuid unique references public.media_assets(id) on delete restrict,
 shot_id uuid references public.storyboard_shots(id) on delete restrict,
 role text not null check(role in ('scene_video','master_video','audio','thumbnail','other')),
 status text not null default 'pending_upload' check(status in ('pending_upload','review','approved','rejected')),
 mime_type text not null,
 bytes_limit bigint not null check(bytes_limit between 1024 and 262144000),
 byte_size bigint check(byte_size between 1 and 262144000),
 upload_path text not null unique,
 upload_expires_at timestamptz not null,
 name text not null default '' check(length(name)<=160),
 source text not null default 'manual' check(source in ('manual','local_ffmpeg','local_comfyui','recorded','licensed','other')),
 license_note text not null default '' check(length(license_note)<=1000),
 created_by uuid not null references auth.users(id),
 reviewed_by uuid references auth.users(id),
 review_note text,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((role='scene_video' and shot_id is not null) or (role<>'scene_video' and shot_id is null))
);
create index if not exists production_artifacts_episode_idx on public.production_artifacts(episode_id,episode_version,role,created_at desc);
alter table public.production_artifacts enable row level security;
revoke all on public.production_artifacts from public,anon,authenticated;
grant select,insert,update on public.production_artifacts to service_role;

create table if not exists public.release_packages (
 id uuid primary key default gen_random_uuid(),
 episode_id uuid not null references public.episodes(id) on delete restrict,
 episode_version integer not null check(episode_version>0),
 title text not null default '' check(length(title)<=100),
 description text not null default '' check(length(description)<=5000),
 tags text not null default '' check(length(tags)<=500),
 youtube_visibility text not null default 'private' check(youtube_visibility in ('private','unlisted','public')),
 master_artifact_id uuid references public.production_artifacts(id) on delete restrict,
 thumbnail_artifact_id uuid references public.production_artifacts(id) on delete restrict,
 music_rights_confirmed boolean not null default false,
 likeness_rights_confirmed boolean not null default false,
 captions_checked boolean not null default false,
 creator_reviewed boolean not null default false,
 qa_report jsonb not null default '{}'::jsonb,
 qa_status text not null default 'not_run' check(qa_status in ('not_run','blocked','passed')),
 qa_checked_at timestamptz,
 stage text not null default 'draft' check(stage in ('draft','review_requested','release_approved','published')),
 published_url text,
 youtube_video_id text,
 published_at timestamptz,
 created_by uuid not null references auth.users(id),
 updated_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(episode_id,episode_version)
);
create index if not exists release_packages_episode_idx on public.release_packages(episode_id,episode_version desc);
alter table public.release_packages enable row level security;
revoke all on public.release_packages from public,anon,authenticated;
grant select,insert,update on public.release_packages to service_role;

create or replace function public.approve_production_artifact(
 p_artifact_id uuid,p_actor uuid,p_decision text,p_note text default null
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare a public.production_artifacts%rowtype; e public.episodes%rowtype; s public.storyboard_shots%rowtype;
begin
 if p_decision not in ('approved','rejected') then raise exception 'Invalid artifact review';end if;
 if length(coalesce(p_note,''))>2000 or (p_decision='rejected' and length(trim(coalesce(p_note,'')))<10)
 then raise exception 'Invalid artifact review note';end if;
 select * into a from public.production_artifacts where id=p_artifact_id for update;
 if not found or a.status<>'review' or a.asset_id is null then raise exception 'Artifact is not awaiting review';end if;
 select * into e from public.episodes where id=a.episode_id for update;
 if not found or e.content_version<>a.episode_version or e.stage not in ('producing','qa') then
  raise exception 'Episode changed or is not producing';end if;
 if a.shot_id is not null then
  select * into s from public.storyboard_shots where id=a.shot_id;
  if not found or s.episode_id<>e.id or s.episode_version<>e.content_version or s.status not in ('approved','draft') then
   raise exception 'Storyboard scene is stale or does not match the episode';end if;
 end if;
 if not exists(select 1 from public.media_assets where id=a.asset_id and episode_id=e.id and status='review'
   and storage_bucket='production-private' and storage_path=a.upload_path) then
  raise exception 'Private asset awaiting review not found';end if;
 update public.production_artifacts set status=p_decision,reviewed_by=p_actor,
  review_note=nullif(trim(coalesce(p_note,'')),''),reviewed_at=now(),updated_at=now() where id=a.id;
 update public.media_assets set status=p_decision where id=a.asset_id;
 update public.release_packages set qa_status='not_run',qa_report='{}'::jsonb,qa_checked_at=null,
  updated_at=now() where episode_id=e.id and episode_version=e.content_version and stage='draft';
 insert into public.workflow_events(episode_id,event_type,detail)
 values(e.id,'production_artifact_review',jsonb_build_object('artifact_id',a.id,'actor',p_actor,
 'decision',p_decision,'role',a.role,'asset_id',a.asset_id));
 return jsonb_build_object('artifact_id',a.id,'decision',p_decision);
end $fn$;
revoke all on function public.approve_production_artifact(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.approve_production_artifact(uuid,uuid,text,text) to service_role;
