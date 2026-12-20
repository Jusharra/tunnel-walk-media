
create table if not exists public.script_reviews (
 id uuid primary key default gen_random_uuid(),
 job_id uuid not null unique references public.production_jobs(id) on delete restrict,
 episode_id uuid not null references public.episodes(id) on delete restrict,
 decision text not null check (decision in ('approved','revision_requested','rejected')),
 reviewer_id uuid not null references auth.users(id),
 review_note text,
 source_version integer not null,
 prior_script text,
 reviewed_script text not null,
 created_at timestamptz not null default now()
);
create index if not exists idx_script_reviews_episode on public.script_reviews(episode_id,created_at desc);
alter table public.script_reviews enable row level security;
revoke all on public.script_reviews from public, anon, authenticated;
grant select,insert on public.script_reviews to service_role;
create or replace function public.review_generated_script(
 p_job_id uuid,p_version integer,p_decision text,p_actor uuid,p_note text default null
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
 j public.production_jobs%rowtype;
 e public.episodes%rowtype;
 r_id uuid;
 updated_version integer;
begin
 if p_decision not in ('approved','revision_requested','rejected') then
  raise exception 'Invalid script review decision';
 end if;
 if length(coalesce(p_note,''))>2000 then raise exception 'Review note too long'; end if;
 if p_decision<>'approved' and length(trim(coalesce(p_note,'')))<10 then
  raise exception 'A reason of at least 10 characters is required for revision or rejection';
 end if;
 select * into j from public.production_jobs where id=p_job_id for update;
 if not found then raise exception 'Production job does not exist'; end if;
 if j.job_type<>'script_draft' or j.run_mode<>'anthropic_text' or j.state<>'needs_review'
    or j.output_text is null or length(trim(j.output_text))<200 then
   raise exception 'This job is not an eligible completed script draft';
 end if;
 if j.result->>'quality_status'<>'complete' or j.result->>'stop_reason'<>'end_turn'
    or right(trim(j.output_text),13)<>'END_OF_SCRIPT' then
   raise exception 'Only complete, naturally terminated scripts may be reviewed';
 end if;
 if exists (select 1 from public.script_reviews where job_id=p_job_id) then
  raise exception 'The script has already been reviewed';
 end if;
 select * into e from public.episodes where id=j.episode_id for update;
 if not found or e.content_version<>p_version or e.content_version<>j.input_version then
  raise exception 'Episode content changed since script generation; review a fresh draft';
 end if;
 if e.stage<>'producing' then raise exception 'Production approval is required'; end if;
 insert into public.script_reviews(job_id,episode_id,decision,reviewer_id,review_note,
    source_version,prior_script,reviewed_script)
 values(p_job_id,j.episode_id,p_decision,p_actor,nullif(trim(coalesce(p_note,'')),''),
    e.content_version,e.script,j.output_text)
 returning id into r_id;
 updated_version:=e.content_version;
 if p_decision='approved' then
  update public.episodes set script=j.output_text,content_version=e.content_version+1,
    updated_at=now() where id=e.id;
  updated_version:=e.content_version+1;
 end if;
 update public.production_jobs set state=case when p_decision='approved' then 'completed' else 'canceled' end,
  result=coalesce(result,'{}'::jsonb)||jsonb_build_object(
    'editorial_status',p_decision,'editorial_reviewer',p_actor,'editorial_review_id',r_id,
    'editorial_reviewed_at',now(),'needs_editorial_review',false),
  updated_at=now()
  where id=p_job_id;
 insert into public.workflow_events(episode_id,job_id,event_type,detail)
 values(j.episode_id,j.id,'script_editorial_review',
 jsonb_build_object('decision',p_decision,'actor',p_actor,
  'review_id',r_id,'source_version',e.content_version,
  'version_after',updated_version,'note',left(coalesce(p_note,''),2000)));
 return jsonb_build_object('review_id',r_id,'decision',p_decision,
  'episode_id',e.id,'content_version',updated_version,'job_id',j.id);
end
$fn$;
revoke all on function public.review_generated_script(uuid,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.review_generated_script(uuid,integer,text,uuid,text) to service_role;
