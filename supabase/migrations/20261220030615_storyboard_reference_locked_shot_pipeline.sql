
create table if not exists public.storyboard_shots (
 id uuid primary key default gen_random_uuid(),
 episode_id uuid not null references public.episodes(id) on delete restrict,
 episode_version integer not null check(episode_version>0),
 shot_number integer not null check(shot_number between 1 and 24),
 scene_key text not null check(length(scene_key) between 2 and 60),
 scene_title text not null check(length(scene_title) between 3 and 200),
 script_excerpt text not null check(length(script_excerpt) between 20 and 7000),
 prompt_text text not null check(length(prompt_text) between 40 and 12000),
 status text not null default 'draft' check(status in ('draft','queued','needs_review','approved','rejected','stale')),
 reference_manifest jsonb not null default '[]'::jsonb check(jsonb_typeof(reference_manifest)='array'),
 missing_references jsonb not null default '[]'::jsonb check(jsonb_typeof(missing_references)='array'),
 asset_id uuid unique references public.media_assets(id) on delete restrict,
 job_id uuid unique references public.production_jobs(id) on delete restrict,
 reviewer_id uuid references auth.users(id),
 review_note text,
 reviewed_at timestamptz,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(episode_id,episode_version,shot_number)
);
create index if not exists idx_storyboard_shots_episode on public.storyboard_shots(episode_id,episode_version,shot_number);
alter table public.storyboard_shots enable row level security;
revoke all on public.storyboard_shots from public,anon,authenticated;
grant select,insert,update on public.storyboard_shots to service_role;

create or replace function public.review_storyboard_shot(
 p_shot_id uuid,p_actor uuid,p_decision text,p_note text default null
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare sh public.storyboard_shots%rowtype; ep public.episodes%rowtype;
begin
 if p_decision not in ('approved','rejected') then raise exception 'Invalid storyboard decision';end if;
 if length(coalesce(p_note,''))>2000 or (p_decision='rejected' and length(trim(coalesce(p_note,'')))<10) then
  raise exception 'Review note is invalid';end if;
 select * into sh from public.storyboard_shots where id=p_shot_id for update;
 if not found or sh.status<>'needs_review' or sh.asset_id is null then
  raise exception 'Shot is not eligible for visual review';end if;
 select * into ep from public.episodes where id=sh.episode_id for update;
 if not found or ep.content_version<>sh.episode_version or ep.stage not in ('producing','qa') then
  raise exception 'Storyboard source episode has changed';end if;
 if not exists(select 1 from public.media_assets where id=sh.asset_id and kind='panel' and
    episode_id=sh.episode_id and status='review') then
  raise exception 'Private storyboard image awaiting review was not found';end if;
 update public.storyboard_shots set status=p_decision,reviewer_id=p_actor,
  review_note=nullif(trim(coalesce(p_note,'')),''),
  reviewed_at=now(),updated_at=now() where id=sh.id;
 update public.media_assets set status=case when p_decision='approved' then 'approved' else 'rejected' end
  where id=sh.asset_id;
 insert into public.workflow_events(episode_id,job_id,event_type,detail)
 values(sh.episode_id,sh.job_id,'storyboard_shot_review',
  jsonb_build_object('actor',p_actor,'decision',p_decision,'shot_id',sh.id,
   'shot_number',sh.shot_number,'asset_id',sh.asset_id,
   'reference_manifest',sh.reference_manifest,'note',left(coalesce(p_note,''),2000)));
 return jsonb_build_object('shot_id',sh.id,'decision',p_decision,'asset_id',sh.asset_id);
end $fn$;
revoke all on function public.review_storyboard_shot(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_storyboard_shot(uuid,uuid,text,text) to service_role;
